// Part 1: the cost model, the same sums as roadsense/src/rslabels/decision.py (test_site.py compares the two).
(() => {
  const root = typeof window === 'undefined' ? globalThis : window;
  const D = root.DATA, M = D.model, [LEVELS, HALVES, DRAWS, COLS] = M.shape;
  const unpack = (text, falling) => {
    const raw = atob(text), out = new Float64Array(LEVELS * HALVES * DRAWS * COLS);
    let at = 0;
    const next = () => { const b = raw.charCodeAt(at >> 1); return at++ % 2 ? b & 15 : b >> 4; };
    for (let row = 0; row < out.length; row += COLS) {
      for (let c = 0, sum = 0; c < COLS; c++) {
        let shift = 1, b;
        do { b = next(); sum += (b & 7) * shift; shift *= 8; } while (b > 7);
        out[row + (falling ? COLS - 1 - c : c)] = sum;
      }
    }
    return out;
  };
  const cache = {};
  const counts = (scope) => (cache[scope] ??= { missed: unpack(M.scopes[scope].missed, false), wrong: unpack(M.scopes[scope].false_alarms, true) });
  const quantile = (values, q, nearest) => {
    const s = [...values].sort((a, b) => a - b), at = q * (s.length - 1), lo = Math.floor(at);
    return nearest ? s[Math.round(at)] : s[lo] + (at - lo) * ((s[lo + 1] ?? s[lo]) - s[lo]);
  };
  const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
  const argmin = (v) => v.reduce((b, x, i) => (x < v[b] ? i : b), 0);
  const between = (x, xs, ys) => {
    if (x <= xs[0]) return ys[0];
    const i = xs.findIndex((v) => v >= x);
    return i < 0 ? ys[ys.length - 1] : ys[i - 1] + ((x - xs[i - 1]) / (xs[i] - xs[i - 1])) * (ys[i] - ys[i - 1]);
  };

  /** Cost of each tested budget. The threshold is picked on one half of the photos and paid for on the other. */
  function recommend({ price, miss, alarm, photos, scope }) {
    const { missed, wrong } = counts(scope), part = M.scopes[scope], names = [...M.thresholds, null];
    const sd = between(Math.log(miss / alarm), M.ratios.map(Math.log), part.seed_sd);
    const clean = [], total = [], budgets = [];
    for (let l = 0; l < LEVELS; l++) {
      const picks = [], band = M.thresholds.map(() => []);
      clean.push([]); total.push([]);
      for (let r = 0; r < DRAWS; r++) {
        const half = [0, 1].map((h) => { const o = ((l * HALVES + h) * DRAWS + r) * COLS; return names.map((_, t) => missed[o + t] * miss + wrong[o + t] * alarm); });
        const pick = half.map(argmin);
        picks.push(...pick);
        const c = price * M.labels[l] + (photos / 1000) * ((half[0][pick[1]] + half[1][pick[0]]) / 2);
        clean[l].push(c);
        total[l].push(c + (photos / 1000) * miss * sd * M.seed_z[r][l]);
        band.forEach((b, t) => b.push((half[0][t] + half[1][t]) / 2));
      }
      const point = names.map((_, t) => part.point_missed[l][t] * miss + part.point_false_alarms[l][t] * alarm), t = argmin(point);
      budgets.push({ labels: M.labels[l], longer: M.longer[l], cost: mean(clean[l]), threshold: names[t], range: [0.1, 0.9].map((q) => names[quantile(picks, q, true)]),
        missed: part.point_missed[l][t], alarms: part.point_false_alarms[l][t], point, low: band.map((b) => quantile(b, 0.025)), high: band.map((b) => quantile(b, 0.975)), wins: 0 });
    }
    for (let r = 0; r < DRAWS; r++) budgets[argmin(total.map((v) => v[r]))].wins += 1 / DRAWS;
    budgets.forEach((b, l) => { const s = total[l].map((v, r) => total[0][r] - v); b.saving = budgets[0].cost - b.cost; b.ci = [quantile(s, 0.025), quantile(s, 0.975)]; });
    const best = argmin(budgets.map((b) => b.cost));
    const leads = budgets.map((b, l) => { const d = total[l].map((v, r) => v - total[best][r]); return { rival: b, lead: b.cost - budgets[best].cost, lo: quantile(d, 0.025), hi: quantile(d, 0.975) }; }).filter((_, l) => l !== best);
    const closest = leads.reduce((a, b) => (b.lo < a.lo ? b : a)); // clear: the interval against every other option stays above zero
    return { budgets, best, closest, clear: closest.lo > 0, boxes: part.boxes };
  }
  root.RoadModel = { recommend };
  if (typeof document === 'undefined') return;

  // Part 2: the page.
  const $ = (id) => document.getElementById(id);
  const num = (digits) => (v) => v.toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace('-', '−');
  const FORMATS = { n: num(0), d2: num(2), d3: num(3), s3: (v) => (v > 0 ? '+' : '') + num(3)(v), pct: (v) => `${num(0)(v * 100)}%`, points: (v) => num(0)(v * 100), usd: (v) => `${v < 0 ? '−' : ''}$${num(0)(Math.abs(v))}`, price: (v) => `$${num(2)(v)}` };
  const signed = (v) => (v > 0 ? '+' : '') + num(3)(v);
  const money = (v) => { const a = Math.abs(v), s = v < 0 && a >= 0.5 ? '−$' : '$'; return a >= 1e6 ? `${s}${num(1)(a / 1e6)}m` : a >= 1e4 ? `${s}${num(0)(a / 1e3)}k` : a >= 1e3 ? `${s}${num(1)(a / 1e3)}k` : s + num(0)(a); };
  document.querySelectorAll('[data-n]').forEach((el) => {
    const v = el.dataset.n.split('.').reduce((o, k) => o?.[k], D);
    if (v == null) throw new Error(`No number for ${el.dataset.n}`);
    el.textContent = FORMATS[el.dataset.f ?? 'n'](v);
  });

  const { tally } = RoadMarks, whole = num(0), slim = () => innerWidth <= 760, calm = matchMedia('(prefers-reduced-motion: reduce)');
  const span = (ci, f) => `${f(ci[0])} to ${f(ci[1])}`;
  const cells = (body, rows) => { body.replaceChildren(); rows.forEach((r) => { const tr = body.insertRow(); r.forEach((x) => { tr.insertCell().textContent = x; }); }); };
  const paused = (button, scene, on) => { scene.setPaused(on); button.setAttribute('aria-pressed', on); button.textContent = on ? 'Play' : 'Pause'; button.hidden = scene.calm; };
  const fill = (p, c) => { $(`${p}-found`).textContent = whole(c.found); $(`${p}-missed`).textContent = whole(c.missed); $(`${p}-false`).textContent = whole(c.alarms); };
  /** Buttons of which one is on; each may own a box that is shown with it. */
  function choose(host, options, picked) {
    const buttons = options.map(([key, text]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.addEventListener('click', () => pick(key)); host.append(b); return b; });
    const pick = (key) => { options.forEach(([k, , box], i) => { buttons[i].setAttribute('aria-pressed', String(k === key)); if (box) $(box).hidden = k !== key; }); picked(key); };
    return pick;
  }

  /** Values with their 95% intervals. The same marks move from one chart to the next. */
  function dotChart(box) {
    const NS = 'http://www.w3.org/2000/svg', make = (parent, tag, attrs = {}, text) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (text != null) n.textContent = text; parent.append(n); return n; };
    const svg = make(box, 'svg', { role: 'group' }), back = make(svg, 'g'), pool = []; let o = null, now = [], raf = 0;
    const place = () => {
      const w = box.clientWidth, h = box.clientHeight, small = w < 560, left = small ? 104 : 190, right = small ? 74 : 110, foot = 46, all = o.rows.flatMap((r) => [r.lo, r.hi, r.value]).concat(0);
      let lo = Math.min(...all), hi = Math.max(...all); const pad = (hi - lo) * 0.05; if (lo < 0) lo -= pad; hi += pad;
      const raw = (hi - lo) / (small ? 3 : 6), p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].find((k) => k * p >= raw) * p, x = (v) => left + ((v - lo) / (hi - lo)) * (w - left - right), row = (h - foot - 8) / o.rows.length;
      return { w, h, left, right, foot, lo, hi, step, x, goal: o.rows.map((r, i) => ({ y: 8 + (i + 0.5) * row, a: x(r.lo), v: x(r.value), b: x(r.hi) })) };
    };
    const put = () => now.forEach((q, i) => { const g = pool[i]; g.line.setAttribute('x1', q.a); g.line.setAttribute('x2', q.b); g.line.setAttribute('y1', q.y); g.line.setAttribute('y2', q.y); g.dot.setAttribute('cx', q.v); g.dot.setAttribute('cy', q.y); g.name.setAttribute('y', q.y + 5); g.value.setAttribute('x', q.b + 12); g.value.setAttribute('y', q.y + 6); });
    const draw = (move) => {
      if (!o || !box.clientWidth) return; const P = place(), end = P.h - P.foot; svg.setAttribute('aria-label', o.label); back.replaceChildren();
      for (let v = Math.ceil(P.lo / P.step - 1e-9) * P.step; v <= P.hi; v += P.step) { make(back, 'line', { class: Math.abs(v) < P.step / 1e3 ? 'zero' : 'grid', x1: P.x(v), x2: P.x(v), y1: 4, y2: end }); make(back, 'text', { x: P.x(v), y: end + 18, 'text-anchor': 'middle' }, o.format(Math.abs(v) < P.step / 1e3 ? 0 : v)); }
      make(back, 'text', { x: P.w / 2, y: P.h - 5, 'text-anchor': 'middle' }, o.axis);
      while (pool.length < o.rows.length) { const g = make(svg, 'g', { role: 'img' }); pool.push({ g, line: make(g, 'line', { class: 'ci' }), dot: make(g, 'circle', { r: 10 }), name: make(g, 'text', { class: 'name', x: 12 }), value: make(g, 'text', { class: 'value' }) }); }
      pool.forEach((g, i) => { const r = o.rows[i]; g.g.style.display = r ? '' : 'none'; if (!r) return; g.g.setAttribute('class', r.hot ? 'hot' : ''); g.g.setAttribute('aria-label', `${r.label}: ${o.format(r.value)}, 95% interval ${span([r.lo, r.hi], o.format)}`); g.name.textContent = r.label; g.value.textContent = o.format(r.value); });
      const from = P.goal.map((q, i) => now[i] ?? { ...q, a: q.v, b: q.v }); cancelAnimationFrame(raf);
      if (!move || calm.matches) { now = P.goal; return put(); }
      let t0 = 0; const step = (t) => { t0 ||= t; const k = Math.min(1, (t - t0) / 480), e = 1 - (1 - k) ** 3; now = P.goal.map((q, i) => Object.fromEntries(Object.keys(q).map((key) => [key, from[i][key] + (q[key] - from[i][key]) * e]))); put(); if (k < 1 && box.clientWidth) raf = requestAnimationFrame(step); }; raf = requestAnimationFrame(step);
    };
    let w = 0, h = 0; new ResizeObserver(() => { if (box.clientWidth && (box.clientWidth !== w || box.clientHeight !== h)) { w = box.clientWidth; h = box.clientHeight; draw(!now.length); } }).observe(box);
    return (next) => { o = next; draw(true); };
  }

  // ---- the views; each is built when it is first opened ----
  const BUILD = {
    road() { // each stone is one option at its cheapest threshold for the example costs
      const cheapest = (l) => argmin(M.scopes.all.point_missed[l].map((m, t) => m * D.story.medium.ratio + M.scopes.all.point_false_alarms[l][t]));
      const options = M.labels.map((labels, l) => { const column = cheapest(l), longer = M.longer[l]; return { labels, longer, column, steps: longer ? D.road.control_steps : D.levels[l].steps, ...tally(D, l, column, 'all') }; });
      const night = new RoadScene($('night'), $('window'), D, { onCount: (c) => fill('t', c), onSettle: () => setTimeout(() => next(), 1500) });
      const along = RoadMarks.makeMarks(D).filter((m) => m.kind === 1).length;
      $('t-marked').textContent = whole(options[0].marked); $('k-pot').textContent = whole(options[0].potholes); $('k-along').textContent = whole(along); $('k-all').textContent = whole(options[0].marked - options[0].potholes - along);
      let tour = [1, 2, 3, 4];
      options.forEach((o, i) => {
        const label = document.createElement('label'), input = document.createElement('input'), big = document.createElement('b'), steps = document.createElement('span');
        Object.assign(input, { type: 'radio', name: 'stone', value: i }); big.textContent = o.labels ? whole(o.labels) : 'None'; steps.textContent = o.longer ? `longer ${whole(o.steps)}` : o.steps ? `${whole(o.steps)} steps` : 'no steps';
        label.append(input, steps, big); $('stones').append(label);
        input.addEventListener('click', () => { tour = []; }); // also when it is the one already lit: the visitor has taken over
        input.addEventListener('change', () => { tour = []; go(i); $('spoken').textContent = `${o.labels ? whole(o.labels) : 'No'} local labels${o.longer ? ' trained longer' : ''}: ${whole(o.found)} of ${whole(o.marked)} marked damages found, ${whole(o.missed)} missed, ${whole(o.alarms)} false alarms.`; });
      });
      cells($('road-table'), options.map((o) => [(o.labels ? whole(o.labels) : 'None') + (o.longer ? ', longer' : ''), o.steps ? whole(o.steps) : 'none', num(2)(M.thresholds[o.column]), whole(o.potholesFound), whole(o.cracksFound), whole(o.missed), whole(o.alarms)]));
      const go = (i, seconds) => { $('stones').querySelectorAll('input')[i].checked = true; night.show(options[i], seconds); paused($('pause'), night, false); };
      const next = () => { if (tour.length && !night.calm && !night.paused && !night.moving) go(tour.shift(), 2.4); };
      if (night.calm) { tour = []; go(4, 0); } else { go(0, 0); night.openLow(); setTimeout(next, 2600); }
      $('pause').addEventListener('click', () => { paused($('pause'), night, !night.paused); if (!night.paused && !night.moving) next(); });
      $('ride').hidden = !night.gl;
      $('ride').addEventListener('click', () => { const on = $('ride').getAttribute('aria-pressed') !== 'true'; $('ride').setAttribute('aria-pressed', on); $('ride').textContent = on ? 'Whole road' : 'Ride along'; night.setRide(on); });
    },

    buy() {
      const PRICES = [0.05, 0.1, 0.2, 0.3, 0.5, 0.75, 1, 1.5, 2, 3, 5], WORSE = [1, 2, 3, 5, 7, 10, 15, 20, 30, 50, 100];
      const start = D.story.medium, name = (b) => (b.labels === 0 ? 'None' : num(0)(b.labels) + (b.longer ? ', longer' : '')), spoken = (b) => (b.labels === 0 ? 'buying no labels' : `${num(0)(b.labels)} labels${b.longer ? ' trained longer' : ''}`), at = (t) => (t == null ? 'flag nothing' : num(2)(t));
      $('price').max = PRICES.length - 1; $('worse').max = WORSE.length - 1;
      $('price').value = PRICES.indexOf(start.price); $('worse').value = WORSE.indexOf(start.ratio); $('photos').value = start.photos;
      const bold = (text) => { const b = document.createElement('strong'); b.textContent = text; return b; };
      const stage = new RoadScene($('stage'), $('stage-window'), D, { onCount: (c) => fill('s', c) }), savings = dotChart($('saving'));
      $('stage-pause').addEventListener('click', () => paused($('stage-pause'), stage, !stage.paused));
      /** The lead with its interval, against a post at zero: does the interval cross it? */
      const leadBar = ({ lead, lo, hi }, clear) => {
        const a = Math.min(lo, 0), b = Math.max(hi, 0), x = (v) => 12 + ((v - a) / (b - a || 1)) * 276, at = x(0), c = clear ? 'var(--s1)' : 'var(--s2)';
        $('lead-bar').setAttribute('viewBox', '0 0 300 62');
        $('lead-bar').innerHTML = `<rect x="${x(lo)}" y="10" width="${x(hi) - x(lo)}" height="20" rx="3" fill="${c}" opacity=".32"/><path d="M${x(lo)} 7V33M${x(hi)} 7V33" stroke="${c}" stroke-width="3"/><circle cx="${x(lead)}" cy="20" r="8" fill="${c}"/><path d="M${at} 2V40" stroke="#fff" stroke-width="2" stroke-dasharray="4 3"/><text x="${at < 60 ? 2 : at > 240 ? 298 : at}" y="56" text-anchor="${at < 60 ? 'start' : at > 240 ? 'end' : 'middle'}">$0, no difference</text>`;
      };
      let lines = null;
      const curve = () => { if (lines && $('threshold').clientHeight) lines(); };
      new ResizeObserver(curve).observe($('threshold'));

      function update() {
        const price = PRICES[$('price').value], ratio = WORSE[$('worse').value], photos = +$('photos').value, scope = $('scope').value;
        const thing = scope === 'pothole' ? 'pothole' : 'pothole or crack', things = scope === 'pothole' ? 'potholes' : 'potholes and cracks';
        const model = recommend({ price, miss: ratio, alarm: 1, photos, scope }), { clear, closest, boxes } = model, top = model.budgets[model.best];
        const budgets = [...model.budgets].sort((a, b) => a.labels - b.labels || a.longer - b.longer);
        $('price-out').textContent = FORMATS.price(price); $('price').setAttribute('aria-valuetext', FORMATS.price(price));
        $('worse-out').textContent = ratio === 1 ? 'equally bad' : `${ratio} times as bad`; $('worse').setAttribute('aria-valuetext', $('worse-out').textContent);

        const words = spoken(top), cap1 = words[0].toUpperCase() + words.slice(1), single = top.longer || top.labels === Math.max(...M.labels) ? ' One training run, possibly lucky.' : '';
        if (clear) $('result').replaceChildren(bold(`${cap1} cost least.`), single);
        else $('result').replaceChildren(bold('No clear winner.'), `${cap1} cost least on average.${single}`);
        const ci = span([closest.lo, closest.hi], money);
        $('lead-by').textContent = money(closest.lead); $('lead-over').textContent = `lead over ${spoken(closest.rival)}, 95% interval ${ci}`;
        leadBar(closest, clear); $('lead-bar').setAttribute('aria-label', `The interval ${clear ? 'stays above zero' : 'includes zero, which means no difference'}.`);
        $('result-more').textContent = `${clear ? `${cap1} cost least at your settings, in ${FORMATS.pct(top.wins)} of resamples.` : `No clear winner at your settings; ${words} had the lowest average cost.`} The lead over ${spoken(closest.rival)} is ${FORMATS.usd(closest.lead)}, 95% interval ${span([closest.lo, closest.hi], FORMATS.usd)}.${single} ${top.threshold == null ? 'At these costs the detector is not worth using: flagging nothing is cheaper.'
          : `Flag a ${thing} when the detector's score is ${at(top.threshold)} or more${top.range[0] === top.range[1] ? '' : ` (plausible range ${at(top.range[0])} to ${at(top.range[1])})`}. It would still miss ${num(0)(top.missed)} of ${num(0)(boxes)} ${things} per 1,000 photos and raise ${num(0)(top.alarms)} false alarm${Math.round(top.alarms) === 1 ? '' : 's'}.`}`;

        const column = top.threshold == null ? COLS - 1 : M.thresholds.indexOf(top.threshold);
        stage.show(tally(D, model.best, column, scope), 2.4); paused($('stage-pause'), stage, false);
        savings({ label: 'Simulated saving against buying no labels', axis: 'US dollars for the whole survey, with 95% interval', format: money, rows: budgets.slice(1).map((b) => ({ label: name(b), value: b.saving, lo: b.ci[0], hi: b.ci[1], hot: b === top })) });
        cells($('budgets'), budgets.map((b) => [name(b) + (b === top ? ' (lowest cost)' : ''), FORMATS.usd(b.saving), b.labels ? span(b.ci, FORMATS.usd) : '', FORMATS.pct(b.wins), b.threshold == null ? at(null) : `${at(b.threshold)} (${at(b.range[0])} to ${at(b.range[1])})`, num(0)(b.missed), num(0)(b.alarms)]));

        const nothing = top.point[COLS - 1], cap = nothing * 1.6, shown = M.thresholds.map((_, t) => t).filter((t) => top.high[t] <= cap), pick = (v) => shown.map((t) => v[t]);
        $('threshold-title').textContent = top.threshold == null ? 'No score threshold beats flagging nothing' : `With ${top.labels ? spoken(top) : 'no labels'}, errors cost least at a score of ${at(top.threshold)}`;
        lines = () => { Charts.lines($('threshold'), { label: 'Simulated cost of errors by score threshold', axisX: 'Flag when the score is at least', x: pick(M.thresholds), formatX: num(2), format: money, domain: [0, cap], height: Math.max(120, $('threshold').clientHeight - 44),
          mark: top.threshold == null ? null : shown.indexOf(M.thresholds.indexOf(top.threshold)), ref: { value: nothing, name: 'flag nothing and miss everything' },
          series: [{ name: 'Cost of misses and false alarms per 1,000 photos', values: pick(top.point), lo: pick(top.low), hi: pick(top.high), slot: 1 }] });
          const t = $('threshold').querySelector('details'); $('threshold-table').replaceChildren(t.querySelector('table')); t.remove(); };
        curve(); if (!$('threshold-table').children.length) lines();
      }
      for (const id of ['price', 'worse', 'photos', 'scope']) $(id).addEventListener('input', update);
      choose($('buy-switch'), [['road', 'The road', 'stage'], ['saving', 'Savings', 'saving-box'], ['cost', slim() ? 'Threshold' : 'Best threshold', 'threshold-box']], () => {})('road');
      update();
    },

    cheapest() { Lab.mount($('lab-bench'), 'bench', panel('cheapest')); },
    labels() {
      const track = document.createElement('div'), canvas = document.createElement('canvas'); track.className = 'track'; canvas.setAttribute('role', 'img'); track.append(canvas);
      const race = Race.mount(canvas, track, D, { d2: num(2), d3: num(3), n: whole });
      Lab.mount($('lab-knobs'), 'knobs', panel('labels'), { race: { box: track, play: race.play } });
    },
    damage() { Lab.mount($('lab-share'), 'share', panel('damage')); },

    method() {
      art();
      const scores = dotChart($('scores')), CHARTS = {
        budget: { title: 'Scores rose with every larger label budget', note: 'More training came with more labels, so this shows both together.', axis: 'Detection score, with 95% interval (1 is perfect)', format: num(2), rows: D.levels.map((l) => ({ label: l.labels ? `${whole(l.labels)} labels` : 'No labels', value: l.mean, lo: l.ci_total[0], hi: l.ci_total[1], hot: true })) },
        kinds: { title: 'Potholes improved less than alligator cracking', note: 'From no local labels to 5,100. Labels and training time mixed.', axis: 'Gain in detection score, with 95% interval', format: num(2), rows: D.classes.map((c) => ({ label: slim() ? c.name.replace('Alligator cracking', 'Alligator').replace('Crack along road', 'Long crack') : c.name, value: c.delta, lo: c.ci_total[0], hi: c.ci_total[1], hot: true })) },
        people: { title: 'Even people do not always agree on damage', note: 'Pairs of look-alike photos. In looser pairs the roads may truly differ.', axis: 'Share of pairs with the same answer, with 95% interval', format: FORMATS.pct, rows: D.consistency.map((c) => ({ label: slim() ? c.band : `Similarity ${c.band}`, value: c.agreement, lo: c.agreement_ci[0], hi: c.agreement_ci[1], hot: true })) },
      };
      const chart = choose($('score-switch'), [['budget', slim() ? 'By labels' : 'By label budget'], ['kinds', slim() ? 'By damage' : 'By damage type'], ['people', slim() ? 'Agreement' : 'Human agreement']], (k) => { $('score-title').textContent = CHARTS[k].title; $('score-note').textContent = CHARTS[k].note; scores({ label: CHARTS[k].title, ...CHARTS[k] }); });
      chart('budget');
      choose($('method-switch'), [['steps', slim() ? 'Steps' : 'The steps', 'page-steps'], ['scores', slim() ? 'Scores' : 'The scores', 'page-scores'], ['limits', slim() ? 'Limits' : 'What this cannot tell you', 'page-limits'], ['next', slim() ? 'Next' : 'What I would do next', 'page-next']], () => {})('steps');
      cells($('runs'), D.levels.map((l) => [whole(l.labels), l.steps ? whole(l.steps) : 'none', l.runs, num(2)(l.mean), span(l.ci_total, num(2))]));
      cells($('kinds'), D.classes.map((c) => [c.name, signed(c.delta), span(c.ci_total, num(3))]));
      $('sql').textContent = D.sql;
    },
  };

  /** Five small drawings for the five steps; where they show an amount, it is the saved one. */
  function art() {
    const Y = 'var(--s1)', I = 'var(--s2)', S = 'var(--soft)', put = (id, parts) => { $(id).innerHTML = parts.map((p, i) => `<g class="in" style="animation-delay:${Math.round((i / parts.length) * 700)}ms">${p}</g>`).join(''); };
    const tick = (x, y, k = 1) => `<path d="M${x} ${y}l${4 * k} ${4 * k}l${8 * k} ${-9 * k}" fill="none" stroke="${Y}" stroke-width="3"/>`;
    put('art-plan', [`<rect x="25" y="8" width="70" height="86" rx="4" fill="none" stroke="${S}" stroke-width="2"/><rect x="46" y="2" width="28" height="12" rx="3" fill="${S}"/>`, ...[0, 1, 2].map((i) => `${tick(34, 34 + i * 20)}<path d="M54 ${32 + i * 20}h30" stroke="${S}" stroke-width="3"/>`)]);
    put('art-check', Array.from({ length: D.gate.runs }, (_, i) => { const x = 14 + (i % 4) * 26, y = 14 + Math.floor(i / 4) * 30; return `<circle cx="${x + 7}" cy="${y + 6}" r="11" fill="none" stroke="${S}" stroke-width="1.5"/>${tick(x + 1, y + 6, 0.95)}`; }));
    const leak = Math.round(D.leak.above_060 * 100); put('art-leak', Array.from({ length: 10 }, (_, r) => Array.from({ length: 10 }, (_, c) => { const i = r * 10 + c; return `<rect x="${12 + c * 9.8}" y="${1 + r * 9.8}" width="7.6" height="7.6" fill="${i < leak ? Y : 'none'}" stroke="${i < leak ? Y : S}" stroke-width="1"/>`; }).join('')));
    put('art-groups', [[30, 28, 4], [84, 24, 3], [24, 74, 2], [66, 66, 5], [104, 74, 3]].map(([x, y, n], k) => `<circle cx="${x}" cy="${y}" r="19" fill="none" stroke="${k % 2 ? S : Y}" stroke-width="2" stroke-dasharray="4 3"/>` + Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.283; return `<rect x="${(x + Math.cos(a) * 9 - 4).toFixed(1)}" y="${(y + Math.sin(a) * 9 - 3).toFixed(1)}" width="8" height="6" fill="${k % 2 ? S : Y}"/>`; }).join('')));
    put('art-halves', [`<path d="M56 10A40 40 0 0 0 56 90Z" fill="${Y}"/>`, `<path d="M64 10A40 40 0 0 1 64 90Z" fill="none" stroke="${I}" stroke-width="3"/>`, `<path d="M40 50H82M74 42l9 8l-9 8" fill="none" stroke="#fff" stroke-width="3"/>`]);
  }

  // ---- one view at a time ----
  const NAMES = Object.keys(BUILD), links = [...$('nav').querySelectorAll('a')], built = new Set(), title = document.title, panel = (name) => document.querySelector(`[data-for="${name}"]`);
  let here = null, timer = 0;
  const lamp = () => { const a = links[NAMES.indexOf(here)]; $('lamp').style.width = `${a.offsetWidth}px`; $('lamp').style.transform = `translateX(${a.offsetLeft}px)`; };
  const settle = () => { clearTimeout(timer); for (const n of NAMES) { const v = $(`view-${n}`); v.hidden = n !== here; v.inert = false; v.classList.remove('enter', 'back'); } $('beam').className = ''; };
  function open(name) {
    if (name === here) return; const was = here, first = !was, back = NAMES.indexOf(name) < NAMES.indexOf(was); if (!first) settle(); here = name;
    if ($('more').open) $('more').close();
    const view = $(`view-${name}`); view.hidden = false;
    links.forEach((a, i) => (NAMES[i] === name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'))); lamp();
    document.title = first && name === 'road' ? title : `${links[NAMES.indexOf(name)].firstElementChild.textContent} | ${title}`;
    if (!built.has(name)) { built.add(name); BUILD[name](); }
    if (first || calm.matches) settle();
    else { $(`view-${was}`).inert = true; view.classList.add('enter'); view.classList.toggle('back', back); $('beam').className = back ? 'go back' : 'go'; timer = setTimeout(settle, 460); }
    if (!first) $(`h-${name}`).focus({ preventScroll: true });
  }
  const follow = () => { const name = location.hash.slice(1); open(NAMES.includes(name) ? name : 'road'); };
  addEventListener('hashchange', follow); addEventListener('resize', lamp); document.fonts?.ready.then(lamp);
  addEventListener('keydown', (e) => { // arrows turn the page unless a control has the focus
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || $('more').open || e.target.closest?.('a, button, input, select, [tabindex="0"]')) return;
    const to = NAMES[NAMES.indexOf(here) + d]; if (to) { e.preventDefault(); location.hash = to; }
  });
  follow();

  // ---- the details panel ----
  document.querySelectorAll('[data-more]').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('[data-for]').forEach((p) => { p.hidden = p.dataset.for !== b.dataset.more; });
    $('more').showModal(); $('scroller').scrollTop = 0; $('more-title').focus();
  }));
  $('more-close').addEventListener('click', () => $('more').close());
  $('more').addEventListener('click', (e) => { if (e.target === $('more')) $('more').close(); });
})();
