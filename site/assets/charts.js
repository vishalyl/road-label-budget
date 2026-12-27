// Two small, dependency-free charts with hover, keyboard and a table view. Text is always set as textContent.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const colour = (slot) => (slot ? `var(--s${slot})` : 'var(--muted-mark)');
  const make = (parent, tag, attrs = {}, text) => {
    const el = ['svg', 'g', 'path', 'line', 'rect', 'circle', 'text'].includes(tag) ? document.createElementNS(NS, tag) : document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (text !== undefined) el.textContent = text;
    parent.append(el);
    return el;
  };
  const plain = (v) => (v == null ? '–' : v.toLocaleString('en-GB', { maximumFractionDigits: 2 }));
  const ticks = (lo, hi, n) => {
    const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].find((s) => s * p >= raw) * p, out = [];
    for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) out.push(+v.toPrecision(12));
    return out;
  };
  const range = (values, zero) => {
    let lo = Math.min(...values), hi = Math.max(...values);
    if (zero) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
    if (lo === hi) hi = lo + 1;
    const pad = (hi - lo) * 0.06;
    return [zero && lo === 0 ? 0 : lo - pad, zero && hi === 0 ? 0 : hi + pad];
  };
  const table = (el, head, rows) => {
    const box = make(el, 'details');
    make(box, 'summary', {}, 'Show the numbers as a table');
    const t = make(make(box, 'div', { class: 'scroll' }), 'table');
    const h = make(make(t, 'thead'), 'tr');
    head.forEach((x) => make(h, 'th', { scope: 'col' }, x));
    const b = make(t, 'tbody');
    rows.forEach((r) => { const tr = make(b, 'tr'); r.forEach((x) => make(tr, 'td', {}, x)); });
  };
  const interval = (fmt, lo, hi) => (lo == null || hi == null ? '' : `${fmt(lo)} to ${fmt(hi)}`);
  // Redraws on resize. Calling a chart again on the same element replaces it and keeps an open table open.
  const mount = (el, o, draw, tabulate) => {
    const open = el.querySelector('details')?.open;
    el.__watch?.disconnect();
    el.replaceChildren();
    const plot = make(el, 'div', { class: 'plot' });
    let width = 0;
    el.__watch = new ResizeObserver(() => { const w = plot.clientWidth; if (w && w !== width) { width = w; plot.replaceChildren(); draw(plot, w); } });
    el.__watch.observe(plot);
    tabulate();
    if (open) el.querySelector('details').open = true;
  };
  const tipFor = (plot) => {
    const tip = make(plot, 'div', { class: 'tip', role: 'status', hidden: '' });
    return { hide: () => { tip.hidden = true; }, show: (x, y, title, lines) => {
      tip.replaceChildren(); make(tip, 'div', {}, title);
      lines.forEach(([value, name]) => { const d = make(tip, 'div'); make(d, 'b', {}, value); d.append(` ${name}`); });
      tip.hidden = false;
      tip.style.left = `${Math.max(0, Math.min(plot.clientWidth - tip.offsetWidth, x + 14))}px`;
      tip.style.top = `${Math.max(0, y - tip.offsetHeight - 10)}px`;
    } };
  };

  /** Horizontal bars or, with dots: true, points; optional lo/hi interval. rows: {label, value, lo, hi, slot, note} */
  function bars(el, o) {
    const fmt = o.format ?? plain;
    mount(el, o, (plot, w) => {
      const left = Math.min(w * 0.42, o.labelWidth ?? 190), row = 38, top = 6, h = top + o.rows.length * row + 40, right = 64;
      const [lo, hi] = range([...o.rows.flatMap((r) => [r.value, r.lo, r.hi]), o.ref?.value].filter((v) => v != null), !o.dots || o.zero);
      const x = (v) => left + ((v - lo) / (hi - lo)) * (w - left - right), end = h - 40;
      const svg = make(plot, 'svg', { height: h, role: 'group', 'aria-label': o.label }), tip = tipFor(plot);
      for (const t of ticks(lo, hi, w < 520 ? 3 : 5)) { make(svg, 'line', { x1: x(t), x2: x(t), y1: top, y2: end, stroke: 'var(--grid)' }); make(svg, 'text', { x: x(t), y: end + 17, 'text-anchor': 'middle' }, fmt(t)); }
      make(svg, 'text', { x: (left + w - right) / 2, y: h - 4, 'text-anchor': 'middle' }, o.axis);
      if (lo < 0 && hi > 0) make(svg, 'line', { x1: x(0), x2: x(0), y1: top, y2: end, stroke: 'var(--soft)' });
      if (o.ref) make(svg, 'line', { x1: x(o.ref.value), x2: x(o.ref.value), y1: top, y2: end, stroke: 'var(--soft)', 'stroke-width': 1.5, 'stroke-dasharray': '6 4' });
      o.rows.forEach((r, i) => {
        const y = top + i * row + row / 2, zero = x(Math.max(lo, Math.min(hi, 0))), g = make(svg, 'g', { tabindex: 0, role: 'img', 'aria-label': `${r.label}: ${fmt(r.value)} ${interval(fmt, r.lo, r.hi)}` });
        make(g, 'rect', { x: 0, y: y - row / 2, width: w, height: row, fill: 'transparent' });
        const name = make(g, 'text', { x: left - 12, y: y + 5, 'text-anchor': 'end' }, r.label);
        while (name.getComputedTextLength() > left - 14 && name.textContent.length > 4) name.textContent = `${name.textContent.slice(0, -2).trimEnd()}…`;
        if (r.value == null) return void make(g, 'text', { x: left + 6, y: y + 5 }, 'no data');
        if (o.dots) make(g, 'circle', { cx: x(r.value), cy: y, r: 6, fill: colour(r.slot ?? 1), stroke: 'var(--surface)', 'stroke-width': 2 });
        else make(g, 'rect', { x: Math.min(zero, x(r.value)), y: y - 9, width: Math.max(1, Math.abs(x(r.value) - zero)), height: 18, rx: 3, fill: colour(r.slot ?? 1) });
        if (r.lo != null) make(g, 'line', { x1: x(r.lo), x2: x(r.hi), y1: y, y2: y, stroke: 'var(--ink)', 'stroke-width': 1.5 });
        make(g, 'text', { x: Math.max(x(r.value), r.hi != null ? x(r.hi) : 0) + 9, y: y + 5, class: 'v' }, fmt(r.value));
        const show = () => tip.show(x(r.value), y, r.label, [[fmt(r.value), o.axis], ...(r.lo != null ? [[interval(fmt, r.lo, r.hi), '95% interval']] : []), ...(r.note ? [['', r.note]] : [])]);
        g.addEventListener('pointerenter', show); g.addEventListener('focus', show); g.addEventListener('pointerleave', tip.hide); g.addEventListener('blur', tip.hide);
      });
    }, () => {
      if (o.ref) make(el, 'p', { class: 'note' }, `Dashed line: ${o.ref.name}, ${fmt(o.ref.value)}.`);
      table(el, [o.rowName ?? 'Group', o.axis, '95% interval'], o.rows.map((r) => [r.label, fmt(r.value), interval(fmt, r.lo, r.hi)]));
    });
  }

  /** Lines with optional interval bands. x: numbers or labels; series: {name, values, lo, hi, slot}; mark: index with a vertical line; ref: {value, name} */
  function lines(el, o) {
    const fmt = o.format ?? plain, fx = o.formatX ?? String, numeric = o.x.every((v) => typeof v === 'number');
    mount(el, o, (plot, w) => {
      const left = 58, right = 16, top = 12, h = o.height ?? 300, end = h - 46;
      const [lo, hi] = o.domain ?? range([...o.series.flatMap((s) => [...s.values, ...(s.lo ?? []), ...(s.hi ?? [])]), o.ref?.value].filter((v) => v != null), o.zero);
      const xs = numeric ? o.x : o.x.map((_, i) => i), x0 = xs[0], x1 = xs[xs.length - 1];
      const x = (v) => left + ((v - x0) / (x1 - x0 || 1)) * (w - left - right), y = (v) => top + ((hi - v) / (hi - lo)) * (end - top);
      const svg = make(plot, 'svg', { height: h, tabindex: 0, role: 'img', 'aria-label': `${o.label}. Use the arrow keys to read values.` }), tip = tipFor(plot);
      for (const t of ticks(lo, hi, 5)) { make(svg, 'line', { x1: left, x2: w - right, y1: y(t), y2: y(t), stroke: 'var(--grid)' }); make(svg, 'text', { x: left - 9, y: y(t) + 4, 'text-anchor': 'end' }, fmt(t)); }
      const many = w < 520 ? 4 : 7, shown = numeric ? ticks(x0, x1, many) : xs.filter((i) => i % Math.ceil(xs.length / many) === 0);
      for (const t of shown) make(svg, 'text', { x: x(t), y: end + 19, 'text-anchor': 'middle' }, fx(numeric ? t : o.x[t]));
      make(svg, 'text', { x: (left + w - right) / 2, y: h - 5, 'text-anchor': 'middle' }, o.axisX);
      if (o.ref) make(svg, 'line', { x1: left, x2: w - right, y1: y(o.ref.value), y2: y(o.ref.value), stroke: 'var(--soft)', 'stroke-width': 1.5, 'stroke-dasharray': '6 4' });
      const path = (values) => { let pen = false; return values.map((v, i) => { if (v == null) { pen = false; return ''; } const c = `${pen ? 'L' : 'M'}${x(xs[i])},${y(v)}`; pen = true; return c; }).join(''); };
      o.series.forEach((s, k) => {
        const c = colour(s.slot === undefined ? k + 1 : s.slot);
        if (s.lo) { const ok = xs.map((_, i) => i).filter((i) => s.lo[i] != null && s.hi[i] != null); make(svg, 'path', { d: `M${ok.map((i) => `${x(xs[i])},${y(s.hi[i])}`).join('L')}L${ok.reverse().map((i) => `${x(xs[i])},${y(s.lo[i])}`).join('L')}Z`, fill: c, opacity: 0.13 }); }
        make(svg, 'path', { d: path(s.values), fill: 'none', stroke: c, 'stroke-width': 2, 'stroke-linejoin': 'round' });
        if (xs.length <= 12) s.values.forEach((v, i) => v != null && make(svg, 'circle', { cx: x(xs[i]), cy: y(v), r: 4.5, fill: c, stroke: 'var(--surface)', 'stroke-width': 2 }));
      });
      if (o.mark != null) make(svg, 'line', { x1: x(xs[o.mark]), x2: x(xs[o.mark]), y1: top, y2: end, stroke: 'var(--ink)', 'stroke-width': 1.5 });
      const cross = make(svg, 'line', { y1: top, y2: end, stroke: 'var(--soft)', visibility: 'hidden' });
      let at = o.mark ?? 0;
      const read = (i) => { at = Math.max(0, Math.min(xs.length - 1, i)); const px = x(xs[at]); cross.setAttribute('x1', px); cross.setAttribute('x2', px); cross.setAttribute('visibility', 'visible');
        tip.show(px, top + 80, `${o.axisX}: ${fx(o.x[at])}`, o.series.map((s) => [fmt(s.values[at]) + (s.lo && s.lo[at] != null ? ` (${interval(fmt, s.lo[at], s.hi[at])})` : ''), s.name])); };
      const hide = () => { tip.hide(); cross.setAttribute('visibility', 'hidden'); };
      const nearest = (e) => { const px = e.clientX - svg.getBoundingClientRect().left; return xs.reduce((b, v, i) => (Math.abs(x(v) - px) < Math.abs(x(xs[b]) - px) ? i : b), 0); };
      svg.addEventListener('pointermove', (e) => read(nearest(e))); svg.addEventListener('pointerdown', (e) => { read(nearest(e)); o.onPick?.(at); });
      svg.addEventListener('pointerleave', hide); svg.addEventListener('focus', () => read(at)); svg.addEventListener('blur', hide);
      svg.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); read(at + d); } if (e.key === 'Enter' && o.onPick) { o.onPick(at); el.querySelector('.plot svg')?.focus(); } });
    }, () => {
      if (o.series.length > 1) { const box = make(el, 'div', { class: 'legend' }); el.prepend(box); o.series.forEach((s, k) => { const item = make(box, 'span'); make(item, 'i', { style: `background:${colour(s.slot === undefined ? k + 1 : s.slot)}` }); item.append(s.name); }); }
      if (o.ref) make(el, 'p', { class: 'note' }, `Dashed line: ${o.ref.name}, ${fmt(o.ref.value)}.`);
      table(el, [o.axisX, ...o.series.map((s) => s.name)], o.x.map((v, i) => [fx(v), ...o.series.map((s) => fmt(s.values[i]) + (s.lo && s.lo[i] != null ? ` (${interval(fmt, s.lo[i], s.hi[i])})` : ''))]));
    });
  }
  window.Charts = { bars, lines, format: plain };
})();
