// The lab: three things to play with, all drawn from saved results (lab_data.js, written by build_lab.py).
// Part 1 is plain arithmetic and runs in node too (test_lab.py compares it with roadsense/results). Part 2 draws.
(() => {
  const root = typeof window === 'undefined' ? globalThis : window;
  const D = root.LAB_DATA;

  // ---- Part 1: arithmetic ----
  const runs = D.knobs.runs, bench = D.bench, share = D.share;
  const LABELS = [50, 200, 1000, 5100], STEPS = [69, 104, 207, 622];
  const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const argmin = (v) => v.reduce((b, x, i) => (x < v[b] ? i : b), 0);
  const cell = (l, s) => runs.filter((r) => r.labels === l && r.steps === s);
  /** The pairs of values nobody ran. */
  const empties = LABELS.flatMap((l) => STEPS.map((s) => ({ labels: l, steps: s }))).filter((c) => !cell(c.labels, c.steps).length);
  /** Measured pairs that differ from (l, s) in one knob only. */
  const fair = (l, s) => ({ sameSteps: LABELS.filter((x) => x !== l && cell(x, s).length), sameLabels: STEPS.filter((x) => x !== s && cell(l, x).length) });
  /** Counts per 1,000 photos and modelled cost at threshold number c; the last one flags nothing. */
  const tally = (c, ratio) => {
    const marked = Math.round(bench.marked), missed = Math.round(bench.missed[c]);
    const missedCost = bench.missed[c] * ratio, alarmCost = bench.alarms[c];
    return { marked, missed, found: marked - missed, alarms: Math.round(bench.alarms[c]), missedCost, alarmCost, cost: missedCost + alarmCost };
  };
  const costs = (ratio) => bench.missed.map((_, c) => tally(c, ratio).cost);
  const cheapest = (ratio) => argmin(costs(ratio));

  const OWN = 40; // the slider stop that means "the share as it is" (39.9% of all 1,200 test photos)
  /** 200 trials: error rates from one half of the photos, estimate on the other half reweighted to a true share. */
  const trials = (det, percent, abroad) => {
    const [tp, dam, tn, sound] = det.all, [a, b, c, d] = det.cal;
    return a.map((_, i) => {
      const hit = (tp - a[i]) / (dam - b[i]), clean = (tn - c[i]) / (sound - d[i]);
      const truth = percent === OWN ? (dam - b[i]) / (dam - b[i] + sound - d[i]) : percent / 100;
      const raw = truth * hit + (1 - truth) * (1 - clean);
      const s = abroad ? share.abroad.sensitivity : a[i] / b[i], sp = abroad ? share.abroad.specificity : c[i] / d[i];
      return { truth, raw, corrected: clamp((raw + sp - 1) / (s + sp - 1)) };
    });
  };
  const summary = (t) => ({ truth: mean(t.map((x) => x.truth)), raw: mean(t.map((x) => x.raw)), corrected: mean(t.map((x) => x.corrected)),
    errorRaw: mean(t.map((x) => Math.abs(x.raw - x.truth))), errorCorrected: mean(t.map((x) => Math.abs(x.corrected - x.truth))) });
  /** Average 95% range of one corrected estimate. */
  const range = (det, percent, abroad) => (abroad ? (percent === OWN ? share.abroad.india_corrected_ci : null)
    : percent === OWN ? det.own : [det.low[percent - 5], det.high[percent - 5]]);
  /** Whole photos out of 1,000: missed, found, wrongly flagged, rightly left alone. */
  const thousand = (det, percent) => {
    const [tp, dam, tn, sound] = det.all, damaged = Math.round(1000 * (percent === OWN ? dam / (dam + sound) : percent / 100));
    const found = Math.round((damaged * tp) / dam), wrong = Math.round((1000 - damaged) * (1 - tn / sound));
    return { missed: damaged - found, found, wrong, fine: 1000 - damaged - wrong, damaged, flagged: found + wrong };
  };
  /** The shares, in whole percent, at which the raw count has the smaller average error. */
  const rawBetter = (det, abroad) => {
    const v = []; for (let p = 5; p <= 95; p++) { const s = summary(trials(det, p, abroad)); if (s.errorRaw < s.errorCorrected) v.push(p); }
    return v.length ? [v[0], v[v.length - 1]] : null;
  };
  const model = { runs, empties, fair, tally, costs, cheapest, trials, summary, range, thousand, rawBetter };
  root.Lab = { model };
  if (typeof document === 'undefined') return;

  // ---- Part 2: shared tools ----
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const C = { found: '#ffbf3d', missed: '#a9bac8', wrong: '#ff7a66', raw: '#79bcff', fixed: '#5fe0b0', text: '#f1f2ee', soft: '#b4bcc3', line: '#39424a', floor: '#15181b' };
  const FONT = 'system-ui, "Segoe UI", sans-serif', HEAD = 'Bricolage, system-ui, sans-serif';
  const whole = (x) => Math.round(x).toLocaleString('en-US'), usd = (x) => `$${whole(x)}`, d2 = (x) => x.toFixed(2), d3 = (x) => x.toFixed(3);
  const minus = (x) => x.replace('-', '\u2212'), signed = (x) => (x < 0 ? '\u2212' : '+') + Math.abs(x).toFixed(3);
  const pct = (x) => `${Math.round(x * 100)}%`, pts = (x) => (x * 100).toFixed(1);
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) if (k === 'html') n.innerHTML = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
    n.append(...kids.filter((x) => x != null)); return n;
  };
  const svg = (tag, attrs = {}, ...kids) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); n.append(...kids); return n; };
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const table = (title, heads, rows) => el('div', {}, el('h3', {}, title), el('div', { class: 'scroll', tabindex: 0, role: 'region', 'aria-label': title },
    el('table', {}, el('thead', {}, el('tr', {}, ...heads.map((h) => el('th', { scope: 'col' }, h)))), el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', {}, String(c)))))))));
  /** Buttons of which one is on. */
  const choice = (label, options, pick) => {
    const buttons = options.map(([value, text]) => el('button', { type: 'button', 'aria-pressed': 'false', onclick: () => pick(value) }, text));
    const box = el('div', { class: 'lab-choice', role: 'group', 'aria-label': label }, ...buttons);
    box.set = (value) => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === value)));
    return box;
  };

  /** A box that draws only while on screen and while something moves. paint(dt, now) returns true to go on. */
  class Stage {
    constructor(box, { paint, layout }) {
      this.box = box; this.paint = paint; this.layout = layout; this.on = false; this.frame = 0; this.last = 0; this.seen = false;
      new ResizeObserver(() => this.measure()).observe(box);
      new IntersectionObserver((news) => { const e = news[news.length - 1]; /* several can arrive at once: the last one holds */ this.on = e.isIntersecting; if (e.intersectionRatio > 0.3) this.arrive(); if (this.on) this.kick(); }, { threshold: [0, 0.35] }).observe(box);
    }
    measure() {
      const r = this.box.getBoundingClientRect(), dpr = Math.min(2, root.devicePixelRatio || 1);
      if (!r.width) return;
      this.w = r.width; this.h = r.height; this.dpr = dpr; this.layout(this.w, this.h, dpr); this.ready = true; this.kick();
    }
    arrive() { if (!this.seen) { this.seen = true; this.born = performance.now(); this.onarrive?.(); this.kick(); } }
    kick() {
      if (this.frame || !this.on || !this.ready) return;
      this.frame = requestAnimationFrame((now) => {
        this.frame = 0; const dt = this.last && now - this.last < 100 ? now - this.last : 16; this.last = now;
        if (this.paint(dt, now)) this.kick(); else this.last = 0;
      });
    }
  }
  const flat = (box, paint, sized) => { // a stage with one 2D canvas
    const canvas = el('canvas', { 'aria-hidden': 'true' }), g = canvas.getContext('2d'); box.prepend(canvas);
    const s = new Stage(box, { layout: (w, h, dpr) => { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); sized?.(w, h); },
      paint: (dt, now) => { g.setTransform(s.dpr, 0, 0, s.dpr, 0, 0); g.clearRect(0, 0, s.w, s.h); return paint(g, s.w, s.h, dt, now); } });
    return s;
  };
  /** Moves numbers in `now` toward `goal`; true while any is still on its way. */
  const follow = (now, goal, dt, tau = 130) => {
    const k = still.matches ? 1 : 1 - Math.exp(-dt / tau); let moving = false;
    for (const key in goal) { const gap = goal[key] - now[key]; if (Math.abs(gap) > 0.0004 * (Math.abs(goal[key]) + 0.2)) { now[key] += gap * k; moving = true; } else now[key] = goal[key]; }
    return moving;
  };
  /** The page never scrolls, so a drag in any direction is ours. */
  const drag = (box, { start, move, tap, hover, leave }) => {
    let from = null;
    box.addEventListener('pointerdown', (e) => { if (e.button) return; const r = box.getBoundingClientRect(); from = { x: e.clientX, y: e.clientY, far: false, id: e.pointerId }; start?.(e.clientX - r.left, e.clientY - r.top, e); });
    box.addEventListener('pointermove', (e) => {
      const r = box.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (!from) { if (e.pointerType === 'mouse') hover?.(x, y); return; }
      if (!from.far && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 6) { from.far = true; box.setPointerCapture(from.id); }
      if (from.far) move?.(e.clientX - from.x, e.clientY - from.y, x, y, e);
    });
    box.addEventListener('pointerup', (e) => { const r = box.getBoundingClientRect(); if (from && !from.far) tap?.(e.clientX - r.left, e.clientY - r.top); from = null; });
    box.addEventListener('pointercancel', () => { from = null; });
    box.addEventListener('pointerleave', () => { if (!from) leave?.(); });
  };
  const write = (g, text, x, y, { size = 13, weight = 500, color = C.text, align = 'left', base = 'middle', face = FONT, halo = C.floor, max } = {}) => {
    g.font = `${weight} ${size}px ${face}`; g.textAlign = align; g.textBaseline = base;
    if (halo) { g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = halo; g.strokeText(text, x, y, max); }
    g.fillStyle = color; g.fillText(text, x, y, max);
  };
  const halo = (rgb) => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), a = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [at, o] of [[0, 0.8], [0.1, 0.46], [0.22, 0.22], [0.4, 0.09], [0.65, 0.025], [1, 0]]) a.addColorStop(at, `rgba(${rgb},${o})`); g.fillStyle = a; g.fillRect(0, 0, 128, 128); return c; };
  /** One playable piece that fills its box, and what goes behind the Details button. */
  const piece = (id, parts, ...more) => ({ art: el('div', { class: `lab-piece lab-${id}` }, ...parts), more });

  // ---- 1. Two knobs, one question ----
  function knobsPiece({ race } = {}) {
    const box = el('div', { class: 'lab-stage lab-map', tabindex: 0, role: 'group', 'aria-label': 'Map of all training runs. Left and right arrow keys step through it.' });
    const say = el('p', { class: 'lab-say', 'aria-live': 'polite' }), place = el('span', { class: 'lab-place' });
    const PAIRS = D.knobs.pairs, order = [1, 0, 2]; // labels only, training only, both
    const FIRST = [[200, 622], [5100, 207]]; // what I would run next
    const holes = [...FIRST.map(([l, s]) => empties.find((c) => c.labels === l && c.steps === s)), ...empties.filter((c) => !FIRST.some(([l, s]) => c.labels === l && c.steps === s))];
    const state = { mode: 'walk', at: { walk: 0, pair: 0, race: 0, holes: 0 }, flat: false, hover: null };
    let wide = 13.5, tall = 1.3; // score heights are stretched more on a narrow screen; the scale goes with them
    const X = (l) => (l ? (Math.log(l / 50) / Math.log(5100 / 50)) * wide : -2.5), Z = (s) => (s ? (Math.log(s / 69) / Math.log(622 / 69)) * 8.4 : -2), Y = (v) => (v / 0.3) * 5.6 * tall;
    const spots = runs.map((r) => { const mates = cell(r.labels, r.steps), i = mates.indexOf(r), n = mates.length, a = (i / n) * Math.PI * 2 + 0.6, k = n > 1 ? 0.36 : 0; return { r, get x() { return X(r.labels) + Math.cos(a) * k * 1.3; }, z: Z(r.steps) + Math.sin(a) * k, get top() { return Y(r.score); } }; });
    const spot = (name) => spots.find((s) => s.r.run === name);
    const VIEWS = { walk: { yaw: -0.5, pitch: 0.46 }, pair: { yaw: -0.16, pitch: 0.2 }, holes: { yaw: -0.38, pitch: 0.8 } };
    const edgeX = () => wide + 0.9, titleAt = () => (stage.w < 560 ? [X(330), 0, -4.8] : [X(470), 0, -3.6]);
    const ALL = { x0: -3.1, x1: 14.4, z0: -2.6, z1: 9.2, near: 0 }, NEAR = { x0: 1.5, x1: 11, z0: 0.6, z1: 5, near: 1 };
    const VIEWS_SMALL = { walk: { yaw: -0.42, pitch: 0.62 }, pair: { yaw: -0.16, pitch: 0.2 }, holes: { yaw: -0.3, pitch: 0.95 } };
    const pairSpots = [...new Set(PAIRS.flatMap((p) => [p.a, p.b]))].map(spot);
    const frame = [() => [[-3.1, 0, -2.6], [edgeX(), 0, -2.6], [edgeX(), 0, 9.2], [-3.1, 0, 9.2], [-3.1, Y(0.3), 9.2], titleAt(), ...spots.map((s) => [s.x, s.top, s.z])], () => pairSpots.flatMap((s) => [-1, 1].flatMap((d) => [[s.x + d, -0.5, s.z], [s.x + d, Y(0.236), s.z]]))];
    const cam = { ...VIEWS.walk, ...ALL }, goal = { ...cam }, dim = { others: 1, holes: 0.5 }, dimGoal = { ...dim };
    const amber = halo('255,176,46'), white = halo('255,244,214'), blue = halo('121,188,255');
    let shots = [], pads = [], P = null;

    const paint = (g, w, h, dt, now) => {
      const moving = follow(cam, goal, dt, 190) | follow(dim, dimGoal, dt, 140);
      const grown = still.matches ? 9 : stage.seen ? (now - stage.born) / 1000 : 0;
      const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), far = 34;
      const mx = (cam.x0 + cam.x1) / 2, mz = (cam.z0 + cam.z1) / 2;
      const view = (x, y, z) => { const a = x - mx, b = z - mz, c = a * cy - b * sy, e = a * sy + b * cy, k = far / (far + e * cp - y * sp); return [c * k, -(y * cp + e * sp) * k, k]; };
      const span = frame.map((f) => f().map((q) => view(...q)).reduce((m, v) => [Math.min(m[0], v[0]), Math.max(m[1], v[0]), Math.min(m[2], v[1]), Math.max(m[3], v[1])], [1e9, -1e9, 1e9, -1e9]));
      const [l, r, t, b] = span[0].map((v, i) => v + (span[1][i] - v) * cam.near); // fit what matters into the stage from any angle
      const small = w < 560, padX = small ? 34 : 80, padT = small ? 56 : 80, padB = small ? 34 : 30, S = Math.min((w - padX * 2) / (r - l), (h - padT - padB) / (b - t));
      const ox = w / 2 - ((l + r) / 2) * S, oy = padT + (h - padT - padB) / 2 - ((t + b) / 2) * S;
      P = (x, y, z) => { const v = view(x, y, z); return [ox + v[0] * S, oy + v[1] * S, v[2] * S]; };
      const path = (pts, close) => { g.beginPath(); pts.forEach((p, i) => { const q = P(...p); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); if (close) g.closePath(); };
      const size = 14;

      // the slab
      path([[-3.1, 0, -2.6], [edgeX(), 0, -2.6], [edgeX(), 0, 9.2], [-3.1, 0, 9.2]], true);
      const sheen = g.createLinearGradient(0, oy + t * S, 0, oy + b * S); sheen.addColorStop(0, '#23282d'); sheen.addColorStop(1, '#1b1f23'); g.fillStyle = sheen; g.fill(); g.strokeStyle = '#4a545d'; g.lineWidth = 1; g.stroke();
      g.strokeStyle = '#48525b'; for (const v of LABELS) { path([[X(v), 0, -0.75], [X(v), 0, 9.2]]); g.stroke(); } for (const v of STEPS) { path([[-0.8, 0, Z(v)], [edgeX(), 0, Z(v)]]); g.stroke(); }

      // score scale: a post at the back corner
      const seenHeight = Math.min(1, cp * 1.6);
      if (seenHeight > 0.25 && state.mode !== 'pair') { g.globalAlpha = (seenHeight - 0.25) / 0.75; path([[-3.1, 0, 9.2], [-3.1, Y(0.3), 9.2]]); g.lineWidth = 1; g.strokeStyle = '#6a757f'; g.stroke();
        for (const v of [0.1, 0.2, 0.3]) { path([[-3.1, Y(v), 9.2], [edgeX(), Y(v), 9.2]]); g.lineWidth = 1; g.strokeStyle = '#333b42'; g.stroke(); const q = P(-3.1, Y(v), 9.2); write(g, v.toFixed(1), q[0] - 7, q[1], { size: 14, color: C.soft, align: 'right' }); }
        const q = P(-3.1, Y(0.3), 9.2); write(g, 'score', q[0] - 7, q[1] - 16, { size: 14, color: C.soft, align: small ? 'left' : 'right' }); g.globalAlpha = 1; }

      // the route: no labels, then the five budgets in order
      path([[X(0), 0, Z(0)], ...[[50, 69], [200, 104], [1000, 207], [5100, 622]].map(([a, c]) => [X(a), 0, Z(c)])]);
      g.strokeStyle = C.found; g.globalAlpha = 0.35 + 0.4 * dim.others; g.lineWidth = small ? 2 : 3; g.setLineDash([12, 9]); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;

      // never run
      pads = [];
      const hole = state.mode === 'holes' ? holes[state.at.holes] : null;
      if (hole) { // which runs it could fairly be compared with
        const f = fair(hole.labels, hole.steps), from = [X(hole.labels), 0.02, Z(hole.steps)];
        const link = (to, color, dash) => { path([from, to]); g.strokeStyle = color; g.lineWidth = 4; g.setLineDash(dash); g.stroke(); g.setLineDash([]); const q = P(...to), s = q[2] * 2.2; g.drawImage(blue, q[0] - s / 2, q[1] - s / 2, s, s); };
        f.sameSteps.forEach((l2) => link([X(l2), 0.02, Z(hole.steps)], C.raw, [])); f.sameLabels.forEach((s2) => link([X(hole.labels), 0.02, Z(s2)], C.fixed, [9, 6]));
      }
      for (const c of empties) {
        const x = X(c.labels), z = Z(c.steps), k = small ? 0.68 : 0.55, hot = c === hole || c === state.hover, first = FIRST.findIndex(([a, s]) => a === c.labels && s === c.steps);
        path([[x - k, 0, z - k], [x + k, 0, z - k], [x + k, 0, z + k], [x - k, 0, z + k]], true);
        g.globalAlpha = hot ? 1 : clamp(dim.holes + 0.15); g.fillStyle = hot ? '#050607' : '#0b0d0f'; g.fill(); g.setLineDash(hot ? [] : [4, 4]); g.lineWidth = hot ? 2.5 : 1.3; g.strokeStyle = hot ? '#ffffff' : '#87939d'; g.stroke(); g.setLineDash([]);
        const q = P(x, 0, z); pads.push({ c, x: q[0], y: q[1], r: Math.max(16, q[2] * 0.5) });
        if (state.mode === 'holes') write(g, first >= 0 ? `${small ? '' : 'next '}${first + 1}` : '?', q[0], q[1], { size, weight: 700, align: 'center', color: first >= 0 ? C.found : C.soft, halo: '#0b0d0f' });
        g.globalAlpha = 1;
      }
      // the runs, far ones first
      const pair = state.mode === 'pair' ? PAIRS[order[state.at.pair]] : null, chosen = state.mode === 'walk' ? spots[state.at.walk] : null;
      const lit = (s) => (pair ? s.r.run === pair.a || s.r.run === pair.b : true);
      const depth = (s) => -(s.x * sy + s.z * cy);
      shots = []; let growing = false; g.lineCap = 'round';
      for (const s of [...spots].sort((a, c) => depth(a) - depth(c))) {
        const i = spots.indexOf(s), t0 = clamp((grown - i * 0.09) / 0.75), rise = 1 - (1 - t0) ** 3; if (t0 < 1) growing = true;
        const a = P(s.x, 0, s.z), q = P(s.x, s.top * rise, s.z), on = s === chosen, hot = s.r === state.hover, o = lit(s) ? 1 : dim.others, thick = Math.max(3, a[2] * (on ? 0.17 : 0.12));
        g.globalAlpha = o; g.globalCompositeOperation = 'lighter';
        const pool = a[2] * 2.3; g.save(); g.translate(a[0], a[1]); g.scale(1, Math.max(0.12, sp)); g.drawImage(amber, -pool / 2, -pool / 2, pool, pool); g.restore();
        if (Math.abs(a[1] - q[1]) > 2) {
          const beam = g.createLinearGradient(a[0], a[1], q[0], q[1]); beam.addColorStop(0, 'rgba(255,150,30,.25)'); beam.addColorStop(1, on ? '#fff3d0' : C.found);
          g.strokeStyle = beam; g.lineWidth = thick * 3; g.globalAlpha = o * 0.2; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(q[0], q[1]); g.stroke();
          g.globalCompositeOperation = 'source-over'; g.globalAlpha = o; g.lineWidth = thick; if (s.r.own_guesses) g.setLineDash([2, thick * 1.7]); g.stroke(); g.setLineDash([]);
        }
        g.globalCompositeOperation = 'lighter'; const glow = q[2] * (0.9 + s.r.score * 9) * (on || hot ? 1.35 : 1); g.drawImage(on ? white : amber, q[0] - glow / 2, q[1] - glow / 2, glow, glow);
        g.globalCompositeOperation = 'source-over'; g.beginPath(); g.arc(q[0], q[1], Math.max(3.5, q[2] * (0.09 + s.r.score * 0.75)), 0, 7);
        g.fillStyle = s.r.own_guesses ? C.floor : on || hot ? '#fffaf0' : '#ffd685'; g.fill(); g.lineWidth = 2; g.strokeStyle = on || hot ? '#ffffff' : C.found; g.stroke();
        if (on) { g.beginPath(); g.arc(q[0], q[1], q[2] * 0.42 + 7, 0, 7); g.lineWidth = 1.5; g.stroke(); }
        g.globalAlpha = 1; shots.push({ s, x: q[0], y: q[1], r: q[2] * (0.09 + s.r.score * 0.75), bx: a[0], by: a[1], o });
      }
      g.lineCap = 'butt';

      if (pair) { // the beam between the two, and how far the gap could really go
        const a = spot(pair.a), c = spot(pair.b), pa = P(a.x, a.top, a.z), pc = P(c.x, c.top, c.z), lo = P(c.x, a.top + Y(pair.ci_total[0]), c.z), hi = P(c.x, a.top + Y(pair.ci_total[1]), c.z);
        g.beginPath(); g.moveTo(pa[0], pa[1]); g.lineTo(pc[0], pc[1]); g.strokeStyle = '#fff'; g.lineWidth = 2; g.setLineDash([6, 5]); g.stroke(); g.setLineDash([]);
        const k = small ? 13 : 20; g.fillStyle = 'rgba(121,188,255,.26)'; g.fillRect(lo[0] - k, hi[1], k * 2, lo[1] - hi[1]); g.strokeStyle = C.raw; g.lineWidth = 2.5; for (const e of [lo, hi]) { g.beginPath(); g.moveTo(e[0] - k, e[1]); g.lineTo(e[0] + k, e[1]); g.stroke(); }
        write(g, signed(pair.delta), (pa[0] + pc[0]) / 2, (pa[1] + pc[1]) / 2 - (small ? 26 : 38), { size: small ? 30 : 48, weight: 750, align: 'center', face: HEAD });
        write(g, signed(pair.ci_total[1]), hi[0], hi[1] - 13, { size, align: 'center', color: C.raw, weight: 650 }); write(g, signed(pair.ci_total[0]), lo[0] + k + 7, lo[1], { size, color: C.raw, weight: 650 });
        for (const [s, q] of [[a, pa], [c, pc]]) { const f = P(s.x, 0, s.z), room = Math.max(0, 134 - Math.abs(pa[0] - pc[0])) / 2; f[0] += (q[0] < (pa[0] + pc[0]) / 2 ? -1 : 1) * room; /* keep the two names apart */ write(g, `${whole(s.r.labels)} labels`, f[0], f[1] + 16, { size, weight: 700, align: 'center' }); write(g, `${s.r.steps} steps, ${d3(s.r.score)}`, f[0], f[1] + 33, { size, align: 'center', color: C.soft }); }
      } else {
        const edge = (text, x, z, dx, dy, align, strong) => { const q = P(x, 0, z); write(g, text, q[0] + dx, q[1] + dy, { size, align, color: strong ? C.text : C.soft, weight: strong ? 700 : 500 }); };
        const at = chosen ? chosen.r : hole;
        for (const v of LABELS) edge(whole(v), X(v), -2.6, 0, 14, 'center', at?.labels === v); edge('0', X(0), -2.6, 0, 14, 'center', at?.labels === 0);
        for (const v of STEPS) edge(whole(v), edgeX(), Z(v), 9, 2, 'left', at?.steps === v);
        const q = P(...titleAt()); write(g, 'local labels \u2192', q[0], q[1] + (small ? 16 : 12), { size, align: 'center', weight: 650 });
        const e = P(edgeX(), 0, 9.2); write(g, small ? 'steps' : 'training steps', Math.min(e[0] + (small ? 16 : 40), w - (small ? 6 : 52)), e[1] - 14, { size, align: small ? 'right' : 'center', weight: 650 });
        // one score per measured pair, or the chosen run's own
        for (const m of [[0, 0], [50, 69], [200, 104], [200, 207], [1000, 207], [5100, 622]]) {
          const here = shots.filter((s) => s.s.r.labels === m[0] && s.s.r.steps === m[1]), mine = here.find((s) => s.s === chosen) ?? here.reduce((u, v) => (v.s.r.score > u.s.r.score ? v : u));
          if (grown > 1.2) write(g, d3(mine.s.r.score), mine.x, mine.y - (mine.s === chosen ? Math.max(30, mine.r + 22) : mine.r + (small ? 11 : 13)), { size: mine.s === chosen ? (small ? 18 : 24) : 14, weight: mine.s === chosen ? 750 : 600, align: 'center', face: mine.s === chosen ? HEAD : FONT, color: mine.s === chosen ? '#fff' : '#ffd685' });
        }
      }
      return moving || growing || grown < 1.3;
    };
    const stage = flat(box, paint, (w, h) => { const t = w < 560 ? 2 : 1.3, across = w < 560 ? 10 : clamp((8.2 * w) / h, 13.5, 25); if (t !== tall || across !== wide || !stage.placed) { tall = t; wide = across; /* a wide screen gets a wider map */ ALL.x1 = wide + 0.9; Object.assign(NEAR, { x0: X(200) - 1.4, x1: X(1000) + 1.5 }); aim(); Object.assign(cam, goal); stage.placed = true; } });

    const times = (a, b) => `${(b / a).toFixed(1).replace('.0', '')} times`;
    const tell = () => {
      const i = state.at[state.mode];
      if (state.mode === 'walk') {
        const r = runs[i], n = cell(r.labels, r.steps).length, prev = [...runs.slice(0, i)].reverse().find((x) => x.labels !== r.labels || x.steps !== r.steps);
        let why;
        if (!r.labels) why = `The starting point: trained abroad for ${whole(D.knobs.abroad_steps)} steps, never on local photos.`;
        else if (r.own_guesses) why = 'Dotted because it also learned from its own guesses on unlabelled photos. I leave it out of the fair pair.';
        else if (r.labels === 200 && r.steps === 207) why = 'Same 200 photos as the first 200-label run, trained twice as long. Only one knob moved here.';
        else if (prev.labels === 0) why = 'Both knobs moved at once, so I cannot say which one did the work.';
        else { const back = runs.filter((x) => x.labels < r.labels && x.labels).pop(), base = cell(back.labels, STEPS.find((s) => cell(back.labels, s).length))[0];
          why = `Against the ${whole(back.labels)}-label budget: ${times(base.labels, r.labels)} the labels, but also ${times(base.steps, r.steps)} the training. Both knobs moved.`; }
        say.innerHTML = `<strong>${r.labels ? `${whole(r.labels)} labels, ${r.steps} steps` : 'No local labels'}: score ${d3(r.score)}</strong> ${why}${n > 1 && !r.own_guesses && !(r.labels === 200 && r.steps === 207) ? ` One of ${n} runs with these settings.` : ''}`;
        place.textContent = `Run ${i + 1} of ${runs.length}`;
      } else if (state.mode === 'pair') {
        const p = PAIRS[order[i]], ci = `95% interval ${minus(d3(p.ci_total[0]))} to ${d3(p.ci_total[1])}`;
        say.innerHTML = [`<strong>Five times the labels, same training: ${signed(p.delta)}</strong> ${ci}. One run against one run, so I cannot tell.`,
          `<strong>Twice the training, same 200 photos: ${signed(p.delta)}</strong> ${ci}. Bigger than labels alone, but no change is still possible.`,
          `<strong>Both knobs at once: ${signed(p.delta)}</strong> ${ci}. About the same as training alone. One run each.`][i];
        place.textContent = `Pair ${i + 1} of ${order.length}`;
      } else if (state.mode === 'race') {
        const p = PAIRS[1]; say.innerHTML = `<strong>A level finish: ${signed(p.delta)}</strong> 95% interval ${minus(d3(p.ci_total[0]))} to ${d3(p.ci_total[1])}, the hatched stretch. One run each, so I cannot tell labels from no change.`;
      } else {
        const c = holes[i], f = fair(c.labels, c.steps), list = (v, one) => `${v.map(whole).join(' and ')} ${one}`;
        const extra = i === 0 ? ' It needs no new labels, so I would run this first.' : i === 1 ? ' It would show the largest budget without the extra training.' : '';
        say.innerHTML = `<strong>${whole(c.labels)} labels, ${c.steps} steps: never run, so no score</strong> It would compare ${[f.sameSteps.length && `<b class="lab-blue">labels alone</b> with ${list(f.sameSteps, 'labels')}`, f.sameLabels.length && `<b class="lab-mint">training alone</b> with ${list(f.sameLabels, 'steps')}`].filter(Boolean).join(' and ')}.${extra}`;
        place.textContent = `Gap ${i + 1} of ${holes.length}`;
      }
    };
    const show = (mode, i = state.at[mode]) => {
      const n = { walk: runs.length, pair: order.length, race: 1, holes: holes.length }[mode], turn = mode !== state.mode, racing = mode === 'race';
      state.mode = mode; state.at[mode] = (i + n) % n; modes.set(mode);
      box.hidden = steps.hidden = racing; if (race) { race.box.hidden = again.hidden = !racing; }
      if (racing) { tell(); race.play(); return; }
      if (turn) aim();
      Object.assign(dimGoal, { others: mode === 'pair' ? 0.16 : 1, holes: mode === 'holes' ? 1 : mode === 'pair' ? 0.15 : 0.5 });
      tell(); stage.kick();
    };
    const aim = () => { const pair = state.mode === 'pair'; Object.assign(goal, state.flat && !pair ? { yaw: 0, pitch: 1.5 } : (stage.w < 560 ? VIEWS_SMALL : VIEWS)[state.mode], pair ? NEAR : ALL); flatButton.disabled = pair; flatButton.setAttribute('aria-pressed', String(state.flat && !pair)); stage.kick(); };
    const modes = choice('What to look at', [['walk', 'Walk the runs'], ['pair', 'The fair pair'], ...(race ? [['race', 'Race them']] : []), ['holes', 'What is missing']], (m) => show(m));
    const step = (d) => show(state.mode, state.at[state.mode] + d);
    const flatButton = el('button', { type: 'button', 'aria-pressed': 'false', onclick: () => { state.flat = !state.flat; aim(); } }, 'See it from above');
    const hit = (x, y) => {
      let best = null, near = 20;
      for (const q of shots) { if (q.o < 0.5) continue; const dx = q.bx - q.x, dy = q.by - q.y, k = clamp(((x - q.x) * dx + (y - q.y) * dy) / (dx * dx + dy * dy || 1)), m = Math.hypot(x - q.x - dx * k, y - q.y - dy * k) + k * 6; if (m < near) { near = m; best = { run: q.s.r }; } }
      if (!best && state.mode !== 'pair') for (const p of pads) if (Math.hypot(x - p.x, (y - p.y) * 1.3) < p.r) best = { hole: p.c };
      return best;
    };
    let turnFrom = null;
    drag(box, {
      start: () => { turnFrom = { yaw: goal.yaw, pitch: goal.pitch }; },
      move: (dx, dy, x, y, e) => { goal.yaw = clamp(turnFrom.yaw - dx * 0.006, -1.15, 0.75); if (e) goal.pitch = clamp(turnFrom.pitch + dy * 0.005, 0.12, 1.5); stage.kick(); },
      tap: (x, y) => { const p = hit(x, y); if (p?.run) show('walk', runs.indexOf(p.run)); else if (p?.hole) show('holes', holes.indexOf(p.hole)); },
      hover: (x, y) => { const p = hit(x, y), now = p?.run ?? p?.hole ?? null; box.style.cursor = now ? 'pointer' : 'grab'; if (now !== state.hover) { state.hover = now; stage.kick(); } },
      leave: () => { if (state.hover) { state.hover = null; stage.kick(); } },
    });
    box.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); step(d); } });
    const steps = el('div', { class: 'lab-row' }, el('button', { type: 'button', onclick: () => step(-1), 'aria-label': 'Previous' }, '\u2190'), place, el('button', { type: 'button', onclick: () => step(1), 'aria-label': 'Next' }, '\u2192'), flatButton);
    const again = el('button', { type: 'button', hidden: true, onclick: () => race.play() }, 'Race again');
    if (race) race.box.hidden = true;
    const out = piece('knobs', [modes, box, race?.box, el('div', { class: 'lab-foot' }, el('div', { class: 'lab-row' }, steps, still.matches ? null : again), say)],
      el('p', {}, `Each light is one training run that exists: ${runs.length} in all. Taller means a better detection score. The dark squares are combinations I never ran, so they have no score. Drag to turn the map. Tap a light or a dark square to read it.`),
      el('p', {}, `Both axes are on a log scale, and runs with the same settings stand side by side. Over the ${runs.length - 1} runs with local labels, labels and steps rise together (correlation of the logs ${d2(D.knobs.together)}). ${LABELS.length * STEPS.length - empties.length} of ${LABELS.length * STEPS.length} combinations have a run.`),
      el('h3', {}, 'The fair pair and the race'),
      el('p', {}, 'Both start from the same run: 200 labelled photos. One keeps those photos and trains twice as long. The other gets 1,000 photos and that same longer training. The blue band on the map and the hatched stretch on the race track are the same 95% interval, counting test photos and the luck of a training run.'),
      el('p', {}, 'All three 95% intervals include zero once the luck of a training run is counted. Counting only the choice of test photos, the gain from training is clear and the gain from labels is not. Doubling the training moved the score about as much as doing both; five times the labels at equal training barely moved it. There is no such check at 5,100 labels.'),
      table('Three pairs', ['What changed', 'Change in score', '95% interval'], [['More labels, same 207 steps', PAIRS[1]], ['More training, same 200 photos', PAIRS[0]], ['Both', PAIRS[2]]].map(([t, p]) => [t, signed(p.delta), `${minus(d3(p.ci_total[0]))} to ${d3(p.ci_total[1])}`])),
      table('All runs', ['Local labels', 'Local training steps', 'Score (mAP50)', 'Note'], runs.map((r) => [whole(r.labels), r.steps, d3(r.score), r.own_guesses ? 'also learned from its own guesses' : r.labels ? '' : `trained abroad for ${whole(D.knobs.abroad_steps)} steps`])));
    modes.set('walk'); tell();
    return out;
  }

  // ---- 2. The threshold bench ----
  function benchPiece() {
    const LAST = bench.thresholds.length, N0 = Math.round(bench.marked), N = N0 + Math.round(Math.max(...bench.alarms)), START = bench.thresholds.indexOf(0.7);
    const state = { c: START, ratio: 10, seen: {}, open: {} };
    const name = (c) => (c === LAST ? 'flag nothing' : d2(bench.thresholds[c]));
    const box = el('div', { class: 'lab-stage lab-trays', role: 'img', 'aria-label': 'Three trays of grains: damage found, damage missed and false alarms. The counts are written below each tray.' });
    const trays = ['found', 'missed', 'wrong'].map((k) => el('div', { class: `lab-tray lab-${k}` })); box.append(...trays);
    const big = {}, counts = el('div', { class: 'lab-counts' }, ...[['found', 'damage found'], ['missed', 'damage missed'], ['wrong', 'false alarms']].map(([k, t]) => el('div', { class: `lab-${k}` }, big[k] = el('b', {}), el('span', {}, el('i', { class: 'lab-key' }), t))));

    // which threshold each damage grain is lost at: straight from the saved counts
    const lost = new Int32Array(N0); { let i = N0 - 1; for (let c = 0; c <= LAST; c++) { const m = Math.round(bench.missed[c]); while (N0 - 1 - i < m && i >= 0) lost[i--] = c; } }
    const x0 = new Float32Array(N), y0 = new Float32Array(N), x1 = new Float32Array(N).fill(-99), y1 = new Float32Array(N).fill(-99), t0 = new Float64Array(N), dur = new Float32Array(N).fill(1), way = new Uint8Array(N); // way 1: hop, 2: pour in, 3: drain
    const kindFrom = new Uint8Array(N).fill(2), kindTo = new Uint8Array(N).fill(2), out = new Float32Array(N * 3), rnd = Float32Array.from({ length: N }, (_, i) => { const s = Math.sin(i * 12.9898) * 43758.5453; return s - Math.floor(s); });
    let W = 0, H = 0, dpr = 1, rects = [], pitch = 8, pitchTo = 8, active = N0, until = 0, gl = null, g2 = null, prog, buf, uni;
    let canvas = el('canvas', { 'aria-hidden': 'true' }); box.append(canvas);

    const start = () => {
      gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true });
      if (!gl) { g2 = canvas.getContext('2d'); return; }
      const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
      prog = gl.createProgram();
      gl.attachShader(prog, make(gl.VERTEX_SHADER, 'attribute vec3 a;uniform vec2 r;uniform mediump float s;varying float k;void main(){k=a.z;gl_Position=vec4(a.x/r.x*2.-1.,1.-a.y/r.y*2.,0,1);gl_PointSize=s;}'));
      gl.attachShader(prog, make(gl.FRAGMENT_SHADER, `precision mediump float;varying float k;uniform mediump float s;void main(){float tone=.8+fract(k)*.6;vec2 p=gl_PointCoord*2.-1.;float r=length(p),e=2.5/s,a=1.;vec3 c;
        float lit=.72+.42*dot(p,vec2(-.45,-.7));float spot=smoothstep(.5,.0,length(p-vec2(-.3,-.38)));
        if(k<1.){c=vec3(1.,.75,.24);if(s>5.){a=smoothstep(1.,1.-e,r);c=c*lit+spot*.45;}}
        else if(k<2.){c=vec3(.66,.73,.78);if(s>5.){float ring=smoothstep(1.,1.-e,r)*smoothstep(.55-e,.55,r);float body=smoothstep(1.,1.-e,r);a=max(ring,body*.16);}else{c*=.85;}}
        else{c=vec3(1.,.48,.4);if(s>5.){float d=abs(p.x)+abs(p.y);a=smoothstep(1.05,1.05-e*1.3,d);c*=p.x+p.y<0.?1.08:.8;}}
        gl_FragColor=vec4(min(c*tone,1.)*a,a);}`));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) { const c = canvas.cloneNode(); canvas.replaceWith(c); canvas = c; gl = null; g2 = c.getContext('2d'); return; }
      gl.useProgram(prog); buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, out.byteLength, gl.DYNAMIC_DRAW);
      const at = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 3, gl.FLOAT, false, 0, 0);
      uni = { r: gl.getUniformLocation(prog, 'r'), s: gl.getUniformLocation(prog, 's') }; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    };
    start();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); prog = null; }); canvas.addEventListener('webglcontextrestored', () => { start(); stage.kick(); });

    /** Seat number n in tray t: rows of nested grains from the floor up. */
    const seat = (t, n) => { const r = rects[t], cols = Math.max(1, Math.floor(r.w / pitchTo - 0.5)), row = Math.floor(n / cols), left = (r.w - (cols + 0.5) * pitchTo) / 2; const loose = pitchTo * dpr < 4 ? pitchTo * 0.9 : 0; // too small to draw as balls: loosen them into sand
      return [r.x + left + ((n % cols) + 0.5 + (row % 2) / 2) * pitchTo + (rnd[n] - 0.5) * loose, r.y + r.h - (row * 0.88 + 0.5) * pitchTo - (rnd[(n * 7) % N] - 0.5) * loose]; };
    /** The largest grain that lets the fullest tray hold everything; all three trays always use the same one. */
    const fit = (n) => { const r = rects[0]; let s = Math.min(15, r.w / 9); const full = () => Math.ceil(n / Math.max(1, Math.floor(r.w / s - 0.5))) * 0.88 * s > r.h * 0.94; while (s > 0.5 && full()) s *= 0.985; return s; };
    const pour = (jump) => {
      if (!W || !stage.seen) return;
      const now = performance.now(), t = tally(state.c, state.ratio), quick = jump || still.matches; pitchTo = fit(Math.max(t.found, t.missed, t.alarms));
      const old = active; active = Math.max(old, N0 + t.alarms); until = now;
      for (let i = 0; i < active; i++) {
        const damage = i < N0, has = i - N0 < t.alarms, kind = damage ? (lost[i] <= state.c ? 1 : 0) : 2, was = x1[i] > -50;
        const [x, y] = damage ? (kind ? seat(1, N0 - 1 - i) : seat(0, i)) : has ? seat(2, i - N0) : [x1[i], H + 30];
        if (!damage && !has && (!was || way[i] === 3)) continue;
        if (Math.abs(x - x1[i]) + Math.abs(y - y1[i]) < 0.01) continue;
        const fresh = !was || (way[i] === 3 && has);
        x0[i] = fresh ? x + (rnd[i] - 0.5) * 18 : out[i * 3]; y0[i] = fresh ? -10 - rnd[i] * 40 : out[i * 3 + 1]; x1[i] = x; y1[i] = y;
        way[i] = fresh ? 2 : !damage && !has ? 3 : damage && kind !== kindTo[i] ? 1 : 0; kindFrom[i] = fresh ? kind : kindTo[i]; kindTo[i] = kind;
        const wait = quick ? 0 : way[i] === 1 ? rnd[i] * 420 : way[i] === 2 ? ((damage ? i / N0 : (i - N0) / Math.max(1, t.alarms)) * 0.7 + rnd[i] * 0.3) * 650 : way[i] === 3 ? rnd[i] * 260 : 0;
        dur[i] = quick ? 1 : [420, 640, 480, 420][way[i]]; t0[i] = now + wait; until = Math.max(until, t0[i] + dur[i]);
      }
      stage.kick();
    };
    const paint = (dt, now) => {
      if (!stage.seen) return false;
      const size = { p: pitch }, sizing = follow(size, { p: pitchTo }, dt, 90); pitch = size.p;
      for (let i = 0, o = 0; i < active; i++, o += 3) {
        const k = clamp((now - t0[i]) / dur[i]), e = way[i] >= 2 ? k * k : k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k);
        out[o] = x0[i] + (x1[i] - x0[i]) * e; out[o + 1] = y0[i] + (y1[i] - y0[i]) * e - (way[i] === 1 ? 4 * k * (1 - k) * H * (0.3 + rnd[i] * 0.3) : 0); out[o + 2] = (k > 0.5 ? kindTo[i] : kindFrom[i]) + rnd[i] * 0.4;
      }
      const px = Math.max(1, pitch * 0.94 * dpr);
      if (gl && prog) { gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform2f(uni.r, W, H); gl.uniform1f(uni.s, px); gl.bufferSubData(gl.ARRAY_BUFFER, 0, out.subarray(0, active * 3)); gl.drawArrays(gl.POINTS, 0, active); }
      else if (g2) { g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.clearRect(0, 0, W, H); const r = pitch * 0.45; for (let i = 0; i < active; i++) { const k = Math.floor(out[i * 3 + 2]), x = out[i * 3], y = out[i * 3 + 1]; g2.fillStyle = g2.strokeStyle = [C.found, C.missed, C.wrong][k]; if (r < 1.6) g2.fillRect(x - r, y - r, r * 2, r * 2); else { g2.beginPath(); if (k === 2) { g2.moveTo(x, y - r); g2.lineTo(x + r, y); g2.lineTo(x, y + r); g2.lineTo(x - r, y); g2.closePath(); } else g2.arc(x, y, r, 0, 7); if (k === 1) g2.stroke(); else g2.fill(); } } }
      const busy = now < until || sizing;
      if (!busy) active = N0 + tally(state.c, state.ratio).alarms;
      return busy;
    };
    const stage = new Stage(box, { paint, layout: (w, h, ratio) => {
      W = w; H = h; dpr = ratio; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      const gap = w < 560 ? 8 : 22, side = w < 560 ? 8 : 20, tw = (w - side * 2 - gap * 2) / 3, top = h * 0.16;
      rects = [0, 1, 2].map((i) => ({ x: side + i * (tw + gap) + 3, y: top, w: tw - 6, h: h - top - 15 }));
      trays.forEach((t, i) => { t.style.left = `${rects[i].x - 3}px`; t.style.width = `${tw}px`; t.style.top = `${top}px`; t.style.bottom = '12px'; });
      pour(true);
    } });
    stage.onarrive = () => pour();

    // the cost dial: full scale is 1.6 times the cost of flagging nothing
    const needle = svg('g', { class: 'lab-needle' }, svg('path', { d: 'M-4 0 L0 -96 L4 0 Z' }), svg('circle', { r: 9 }));
    const angle = (part) => -90 + clamp(part) * 180, onArc = (part, r) => { const a = ((angle(part) - 90) * Math.PI) / 180; return [r * Math.cos(a), r * Math.sin(a)].map((v) => v.toFixed(1)).join(' '); };
    const arc = (a, b, r) => `M${onArc(a, r)} A${r} ${r} 0 0 1 ${onArc(b, r)}`, NOTHING = 1 / 1.6;
    const ticks = Array.from({ length: 33 }, (_, i) => svg('path', { class: 'lab-tick', d: `M${onArc(i / 32, 104)} L${onArc(i / 32, i % 4 ? 110 : 115)}` }));
    const dial = svg('svg', { viewBox: '-140 -140 280 162', class: 'lab-dial', 'aria-hidden': 'true' }, svg('path', { class: 'lab-ok', d: arc(0, NOTHING, 122) }), svg('path', { class: 'lab-bad', d: arc(NOTHING, 1, 122) }), ...ticks,
      svg('path', { class: 'lab-zero', d: `M${onArc(NOTHING, 100)} L${onArc(NOTHING, 134)}` }), needle);
    const money = el('b', {}), side = el('p', { class: 'lab-side' });
    const verdict = el('p', { class: 'lab-say', 'aria-live': 'polite' });

    // the trace: only thresholds the visitor has tried, until they ask for the answer
    const trace = el('div', { class: 'lab-trace' }), slider = el('input', { type: 'range', min: 0, max: LAST, step: 1, value: START, id: 'lab-sure' }), readout = el('output', { for: 'lab-sure' });
    const drawTrace = () => {
      const w = trace.clientWidth, h = trace.clientHeight; if (!w || h < 60) return;
      const top = 1.6 * tally(LAST, state.ratio).cost, seen = state.seen[state.ratio] ?? new Set(), open = state.open[state.ratio], gap = (w - 28) / LAST, x = (c) => 14 + c * gap, floor = h - 26, y = (v) => floor - (Math.min(v, top) / top) * (floor - 24), aim = bench.aims[state.ratio], bw = Math.min(26, gap - (w < 560 ? 3 : 8));
      const s = svg('svg', { width: w, height: h, 'aria-hidden': 'true' });
      if (open) { const a = x(bench.thresholds.indexOf(aim.range[0])) - gap / 2, b = x(bench.thresholds.indexOf(aim.range[1])) + gap / 2; s.append(svg('rect', { class: 'lab-band', x: a, y: 20, width: b - a, height: floor - 20 })); }
      bench.thresholds.concat(null).forEach((_, c) => {
        const t = tally(c, state.ratio), left = x(c) - bw / 2;
        if (c === state.c) s.append(svg('rect', { class: 'lab-now', x: x(c) - gap / 2, y: 20, width: gap, height: floor - 20 }));
        if (open || seen.has(c)) {
          const missTop = y(t.missedCost), allTop = y(t.cost), over = t.cost > top;
          s.append(svg('rect', { class: 'lab-miss', x: left, y: missTop, width: bw, height: floor - missTop }));
          if (missTop - allTop > 0.3) s.append(svg('rect', { class: 'lab-false', x: left, y: allTop, width: bw, height: Math.max(0.5, missTop - allTop - 1) }));
          if (over) s.append(svg('path', { class: 'lab-over', d: `M${x(c) - 5} ${allTop - 4} l5 -7 l5 7 z` }));
        } else { const q = svg('text', { x: x(c), y: floor - 8, 'text-anchor': 'middle' }); q.textContent = '?'; s.append(q); }
        if (w > 560 ? c % 2 === 0 && c < LAST : c % 5 === 0 && c < LAST) { const q = svg('text', { x: x(c), y: h - 8, 'text-anchor': 'middle' }); q.textContent = d2(bench.thresholds[c]); s.append(q); }
      });
      const n = y(tally(LAST, state.ratio).cost); s.append(svg('path', { class: 'lab-none', d: `M0 ${n} H${w}` })); const q = svg('text', { x: w - 4, y: n - 7, 'text-anchor': 'end', class: 'lab-strong' }); q.textContent = `cost of flagging nothing, ${usd(tally(LAST, state.ratio).cost)}`; s.append(q);
      if (open) { const b = cheapest(state.ratio), k = svg('text', { x: clamp(x(b), 60, w - 60), y: 13, 'text-anchor': 'middle', class: 'lab-strong lab-win' }); k.textContent = `cheapest: ${name(b)}`; s.append(k, svg('path', { class: 'lab-win', d: `M${x(b) - 6} 19 h12 l-6 8 z` })); }
      trace.replaceChildren(s);
    };
    const update = (moved) => {
      const t = tally(state.c, state.ratio), none = tally(LAST, state.ratio).cost, part = t.cost / (1.6 * none);
      (state.seen[state.ratio] ??= new Set()).add(state.c);
      big.found.textContent = whole(t.found); big.missed.textContent = whole(t.missed); big.wrong.textContent = whole(t.alarms);
      needle.style.transform = `rotate(${angle(part) + (part > 1 ? 4 : 0)}deg)`; money.textContent = usd(t.cost);
      side.textContent = state.c === LAST ? 'What it costs to have no detector at all.' : t.cost > none ? `${part > 1 ? 'Off the dial. ' : ''}Worse than flagging nothing.` : `${usd(none - t.cost)} less than flagging nothing.`;
      readout.textContent = state.c === LAST ? 'Flag nothing' : `Flag at score ${name(state.c)} or higher`; slider.setAttribute('aria-valuetext', `${readout.textContent}: ${t.found} found, ${t.missed} missed, ${t.alarms} false alarms, cost ${usd(t.cost)}`); slider.value = state.c;
      if (moved) { const n = state.seen[state.ratio].size; if (!state.open[state.ratio]) verdict.innerHTML = `<strong>${plural(n, 'threshold')} tried.</strong> Stop at the lowest needle, then press the button.`; else answer(); pour(); }
      drawTrace();
    };
    const go = (c) => { c = clamp(Math.round(c), 0, LAST); if (c !== state.c) { state.c = c; update(true); } };
    const judge = () => { state.open[state.ratio] = true; answer(); drawTrace(); };
    const answer = () => {
      const b = cheapest(state.ratio), aim = bench.aims[state.ratio], gap = tally(state.c, state.ratio).cost - tally(b, state.ratio).cost, inside = state.c < LAST && bench.thresholds[state.c] >= aim.range[0] && bench.thresholds[state.c] <= aim.range[1];
      verdict.innerHTML = `<strong>${state.c === b ? `Yes, ${name(b)} is the cheapest.` : inside ? `Close enough: ${name(state.c)} costs ${usd(gap)} more than ${name(b)}.` : `Not yet: ${name(state.c)} costs ${usd(gap)} more than ${name(b)}.`}</strong> Resampled picks run from ${d2(aim.range[0])} to ${d2(aim.range[1])}. Even at ${name(b)} it misses ${tally(b, 10).missed} of ${N0} damages.`;
    };
    const prices = choice('Assumed cost of a missed damage', [[2, '$2'], [10, '$10'], [50, '$50']], (q) => { state.ratio = q; prices.set(q); verdict.innerHTML = `<strong>A miss now costs $${q}.</strong> ${state.open[q] ? 'You have already seen this answer.' : 'Find the cheapest point again.'}`; update(false); });
    slider.addEventListener('input', () => go(+slider.value));
    const slide = (x) => go(((x - 14) / (trace.clientWidth - 28)) * LAST);
    drag(trace, { move: (dx, dy, x) => slide(x), tap: (x) => slide(x) });
    new ResizeObserver(drawTrace).observe(trace);
    const ends = el('label', { for: 'lab-sure', class: 'lab-slider' }, el('span', { class: 'lab-ends' }, el('span', { class: 'lab-end' }, 'flags almost all'), readout, el('span', { class: 'lab-end' }, 'flags nothing')), slider);
    const out2 = piece('bench', [el('div', { class: 'lab-pour' }, box, counts),
      el('div', { class: 'lab-panel' }, el('p', { class: 'lab-legend' }, 'Cost where you have been: ', el('span', {}, el('i', { class: 'lab-k1' }), 'misses'), el('span', {}, el('i', { class: 'lab-k2' }), 'false alarms')), trace, ends),
      el('div', { class: 'lab-desk' }, el('div', { class: 'lab-gauge' }, dial, el('div', { class: 'lab-cash' }, el('p', { class: 'lab-money' }, money, el('span', {}, 'simulated cost per 1,000 photos')), side)),
      el('div', { class: 'lab-ask' }, el('span', {}, 'Assume a miss costs'), prices, el('span', { class: 'lab-also' }, 'and a false alarm $1')),
      el('div', { class: 'lab-row' }, el('button', { type: 'button', class: 'lab-main', onclick: judge }, 'This is the cheapest'), el('button', { type: 'button', onclick: () => { state.open = {}; state.seen = {}; state.c = START; update(true); verdict.textContent = 'Cleared. Move the slider to try again.'; } }, 'Start over')), verdict)],
      el('p', {}, `Every grain is one real count per 1,000 photos, from the ${whole(bench.labels)}-label detector on ${whole(bench.photos)} test photos. Ask for more certainty and found damage hops into the missed tray while false alarms drain away.`),
      el('p', {}, 'All prices are assumptions, and I added this money model after writing the plan, so it is exploratory. The grains shrink as a tray fills up, always by the same amount in all three trays. Which grain sits where means nothing; only the counts do. Counts are rounded to whole grains.'),
      el('p', {}, 'The range in the answer comes from repeating the choice on resampled halves of the photos: it holds the middle 80% of picks.'),
      table('All counts (gives the answer away)', ['Flag at score', 'Found', 'Missed', 'False alarms', 'Cost if a miss is $10'], bench.missed.map((_, c) => { const t = tally(c, 10); return [name(c), whole(t.found), whole(t.missed), whole(t.alarms), usd(t.cost)]; })));
    prices.set(10); verdict.textContent = 'Drag the slider left and watch the needle.'; update(false);
    return out2;
  }

  // ---- 3. How damaged are the roads? ----
  function sharePiece() {
    const dets = share.detectors, state = { det: dets[dets.length - 1], p: OWN, abroad: false, trial: -1, part: 'photos' };
    const box = el('div', { class: 'lab-stage' }), say = el('p', { class: 'lab-say', 'aria-live': 'polite' });
    const slider = el('input', { type: 'range', min: 5, max: 95, step: 1, value: OWN, id: 'lab-true' }), readout = el('output', { for: 'lab-true' });
    const wobble = Array.from({ length: 200 }, (_, i) => { const u = (i * 0.61803399) % 1, s = u * 2 - 1; return Math.sign(s) * Math.abs(s) ** 1.35; });
    const now = { truth: 0.4, raw: 0.4, fixed: 0.4, lo: 0.3, hi: 0.5, band: 1, top: 0.14, a: 0.4, b: 0.7, c: 0.8 }, goal = { ...now }, dots = { raw: new Float32Array(200).fill(0.4), fixed: new Float32Array(200).fill(0.4) };
    let list = [], sum, curve = [], better = null, box01 = null;
    const lines = new Map();
    const paint = (g, w, h, dt) => {
      let moving = follow(now, goal, dt, 120); const small = w < 560, k = still.matches ? 1 : 1 - Math.exp(-dt / 110);
      list.forEach((t, i) => { for (const [name, v] of [['raw', t.raw], ['fixed', t.corrected]]) { const d = v - dots[name][i]; if (Math.abs(d) > 4e-4) { dots[name][i] += d * k; moving = true; } else dots[name][i] = v; } });
      const L = small ? 14 : 30, R = w - L, x = (v) => L + v * (R - L), size = 14;
      box01 = { L, R };
      // what fits: all three pictures on a tall screen, the estimates and one more on a wide one, a single one on a phone
      const all = h >= 700, on = (k) => all || state.part === k || (k === 'lanes' && !small);
      const brief = small && h < 270, cols = small ? 50 : 100, rows = 1000 / cols, unit = (R - L) / cols, rowH = Math.min(unit, small ? 9 : 14, Math.max(4, (h - (brief ? 114 : 150)) / rows));
      const photosH = on('photos') ? rows * rowH + 92 : 0, errAll = on('error') ? (on('lanes') ? clamp(h * 0.3, 130, 260) : h - 46) : 0;
      const laneH = on('lanes') ? clamp((h - 44 - photosH - errAll - 88) / 2, 40, 210) : 0, y1 = 62 + laneH / 2, y2 = y1 + laneH + 24;
      const lanesEnd = on('lanes') ? y2 + laneH * 0.4 + 24 : 44, errTop = lanesEnd + 34, errH = errAll - 58, axis = on('error') ? errTop + errH : on('lanes') ? lanesEnd : h - photosH;
      const tilesTop = (on('error') || on('lanes') ? axis + 32 : Math.max(44, (h - photosH) / 2)) + (brief ? 34 : 58);
      // ruler
      for (let v = 0; v <= 10; v++) { g.fillStyle = v % 5 ? '#262c31' : '#39424a'; if (axis <= 44 || !(on('lanes') || on('error'))) continue; g.fillRect(x(v / 10), 44, 1, axis - 44); if (!small || v % 2 === 0) write(g, `${v * 10}%`, x(v / 10), axis + 13, { size: 14, color: C.soft, align: v === 0 && small ? 'left' : v === 10 && small ? 'right' : 'center' }); }
      const lane = (name, y, color, middle, text) => {
        write(g, text, L, y - laneH / 2 - 3, { size, weight: 650, color });
        const spread = Math.sqrt(mean([...dots[name]].map((v) => (v - middle) ** 2))) + 1e-3; g.fillStyle = color; g.globalAlpha = 0.55; const r = small ? 2.3 : 3.2;
        const dy = (i) => wobble[i] * laneH * 0.36 * Math.exp(-(((dots[name][i] - middle) / spread) ** 2) * 0.35); // drawn thicker in the middle; height means nothing
        for (let i = 0; i < 200; i++) { g.beginPath(); g.arc(x(dots[name][i]), y + dy(i), r, 0, 7); g.fill(); }
        g.globalAlpha = 1; const m = x(middle), tx = x(now.truth);
        g.strokeStyle = color; g.lineWidth = 3; g.beginPath(); g.moveTo(tx, y); g.lineTo(m, y); g.stroke();
        g.beginPath(); if (name === 'raw') g.rect(m - 7, y - 7, 14, 14); else g.arc(m, y, 8, 0, 7); g.fillStyle = color; g.fill(); g.lineWidth = 2.5; g.strokeStyle = C.floor; g.stroke();
        const cloud = middle + 2.6 * spread, right = R - x(Math.max(cloud, now.truth, name === 'fixed' && now.band ? now.hi : 0)) - 12, left = x(Math.min(middle - 2.6 * spread, now.truth, name === 'fixed' && now.band ? now.lo : 1)) - L - 12, most = clamp(laneH * 0.42, 26, 64);
        const where = right > 62 ? 'right' : left > 62 ? 'left' : 'center', big = where === 'center' ? 26 : Math.min(most, (where === 'right' ? right : left) / 2.2); // the big number never covers the dots
        write(g, pct(middle), where === 'right' ? R : where === 'left' ? L : (x(middle) + tx) / 2, where === 'center' ? y - 20 : y, { size: big, weight: 750, face: HEAD, color, align: where });
        if (state.trial >= 0) { const v = x(dots[name][state.trial]), vy = y + dy(state.trial); g.beginPath(); g.arc(v, vy, 9, 0, 7); g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.stroke(); }
      };
      const tx = x(now.truth); g.fillStyle = '#fff'; g.fillRect(tx - 1, 32, 2, (on('lanes') || on('error') ? axis : tilesTop + rows * rowH) - 32);
      if (on('lanes') && now.band > 0.01) { // the interval
        g.globalAlpha = now.band; const a = x(now.lo), b = x(now.hi); g.fillStyle = 'rgba(95,224,176,.15)'; g.fillRect(a, y2 - laneH * 0.4, b - a, laneH * 0.8); g.fillStyle = C.fixed; g.fillRect(a - 1.5, y2 - laneH * 0.4, 3, laneH * 0.8); g.fillRect(b - 1.5, y2 - laneH * 0.4, 3, laneH * 0.8);
        write(g, `95% range ${pct(now.lo)} to ${pct(now.hi)}`, clamp((a + b) / 2, L + 78, R - 78), y2 + laneH * 0.4 + 13, { size: 14, align: 'center', color: C.fixed }); g.globalAlpha = 1;
      }
      if (on('lanes')) lane('raw', y1, C.raw, now.raw, small ? 'What the detector counts' : 'Raw: the share of photos the detector flags');
      if (on('lanes')) lane('fixed', y2, C.fixed, now.fixed, state.abroad ? (small ? 'Corrected with rates from abroad' : 'Corrected with error rates measured abroad') : small ? 'Corrected for its error rates' : 'Corrected for its error rates, measured on other photos');
      // handle
      const text = `truth ${pct(now.truth)}`; g.font = `750 ${small ? 16 : 18}px ${HEAD}`; const tw = g.measureText(text).width + 24, hx = clamp(tx, L + tw / 2 - 6, R - tw / 2 + 6);
      g.fillStyle = '#fff'; g.beginPath(); g.roundRect(hx - tw / 2, 6, tw, 29, 5); g.fill(); g.beginPath(); g.moveTo(tx - 7, 34); g.lineTo(tx + 7, 34); g.lineTo(tx, 43); g.fill(); write(g, text, hx, 21, { size: small ? 16 : 18, weight: 750, align: 'center', color: '#15181b', face: HEAD, halo: null });

      // average error over the same axis
      if (on('error')) {
      const ey = (v) => errTop + errH - (Math.min(v, now.top) / now.top) * errH;
      write(g, small ? 'Average error, in points' : 'Average error of one estimate, in percentage points (lower is better)', L, errTop - 16, { size, weight: 650 });
      if (better) { const a = x((better[0] - 0.5) / 100), b = x((better[1] + 0.5) / 100); g.fillStyle = 'rgba(121,188,255,.17)'; g.fillRect(a, errTop, b - a, errH); if (!small || b - a > 86) write(g, 'raw is better', (a + b) / 2, errTop + 11, { size: 14, align: 'center', color: C.raw, weight: 650 }); }
      g.strokeStyle = '#59646d'; g.lineWidth = 1; g.beginPath(); g.moveTo(L, errTop + errH); g.lineTo(R, errTop + errH); g.stroke();
      for (const [key, color, dash] of [['errorRaw', C.raw, []], ['errorCorrected', C.fixed, [8, 5]]]) {
        g.save(); g.beginPath(); g.rect(L, errTop - 2, R - L, errH + 4); g.clip(); g.beginPath(); curve.forEach((c, i) => { const X = x((i + 5) / 100), Y = errTop + errH - (c[key] / now.top) * errH; if (i) g.lineTo(X, Y); else g.moveTo(X, Y); }); g.strokeStyle = color; g.lineWidth = 3; g.setLineDash(dash); g.stroke(); g.restore();
      }
      const a = sum.errorRaw, b = sum.errorCorrected, apart = Math.abs(ey(a) - ey(b)) < 21 ? (21 - Math.abs(ey(a) - ey(b))) / 2 : 0, right = tx < w - 90;
      for (const [v, other, color, square] of [[a, b, C.raw, true], [b, a, C.fixed, false]]) { const Y = ey(v); g.fillStyle = color; g.strokeStyle = C.floor; g.lineWidth = 2; g.beginPath(); if (square) g.rect(tx - 6, Y - 6, 12, 12); else g.arc(tx, Y, 7, 0, 7); g.fill(); g.stroke();
        write(g, pts(v), tx + (right ? 13 : -13), clamp(Y + (v > other ? -apart : apart), errTop + 6, errTop + errH - 7), { size: small ? 15 : 18, weight: 750, face: HEAD, color, align: right ? 'left' : 'right' }); }
      }
      if (!on('photos')) return moving;

      // 1,000 photos, sorted: missed, found, wrongly flagged, fine
      const cut = [now.a, now.b, now.c].map((v) => v * 1000);
      if (!brief) write(g, small ? 'The same share, as 1,000 photos' : 'The same share as 1,000 photos: why two errors can cancel', L, tilesTop - 50, { size, weight: 650 });
      for (let i = 0; i < 1000; i++) {
        const col = Math.floor(i / rows), row = i % rows, X = L + col * unit, Y = tilesTop + row * rowH, near = Math.min(...cut.map((c) => Math.abs(c - i - 0.5))), s = moving && near < 6 ? 0.55 + near * 0.07 : 1, u = (Math.min(unit, rowH) - 1.4) * s, cx = X + unit / 2, cy = Y + rowH / 2;
        if (i + 0.5 < cut[0]) { g.strokeStyle = C.missed; g.lineWidth = 1.3; g.strokeRect(cx - u / 2 + 0.6, cy - u / 2 + 0.6, u - 1.2, u - 1.2); }
        else if (i + 0.5 < cut[1]) { g.fillStyle = C.found; g.fillRect(cx - u / 2, cy - u / 2, u, u); }
        else if (i + 0.5 < cut[2]) { g.fillStyle = C.wrong; g.beginPath(); g.moveTo(cx, cy - u * 0.62); g.lineTo(cx + u * 0.62, cy); g.lineTo(cx, cy + u * 0.62); g.lineTo(cx - u * 0.62, cy); g.fill(); }
        else { g.fillStyle = '#3a434b'; g.fillRect(cx - u * 0.22, cy - u * 0.22, u * 0.44, u * 0.44); }
      }
      const px = (v) => L + (v / 1000) * (R - L), bottom = tilesTop + rows * rowH, t = thousand(state.det, state.p);
      const brace = (from, to, y, up, color, text, align) => { g.strokeStyle = color; g.lineWidth = 2.5; g.beginPath(); g.moveTo(px(from), y + up * 7); g.lineTo(px(from), y); g.lineTo(px(to), y); g.lineTo(px(to), y + up * 7); g.stroke(); write(g, text, align === 'right' ? Math.max(px(to), L + (small ? 170 : 200)) : px(from), y - up * 12, { size, weight: 650, color, align: align === 'right' ? 'right' : 'left' }); };
      brace(0, cut[1], tilesTop - 11, 1, '#ffffff', `${whole(t.damaged)} really damaged`); 
      const flagText = `${whole(t.flagged)} flagged`, room = w - 100; g.strokeStyle = C.raw; g.lineWidth = 2.5; g.beginPath(); g.moveTo(px(cut[0]), bottom + 4); g.lineTo(px(cut[0]), bottom + 11); g.lineTo(px(cut[2]), bottom + 11); g.lineTo(px(cut[2]), bottom + 4); g.stroke(); write(g, flagText, Math.min(px(cut[0]), room), bottom + 24, { size, weight: 650, color: C.raw });
      return moving;
    };
    const stage = flat(box, paint, () => { const small = box.clientWidth < 560, all = box.clientHeight >= 700; view.hidden = all; view.firstChild.hidden = !small; if (!small && state.part === 'lanes') pickPart('photos'); });
    const pickPart = (k) => { state.part = k; view.set(k); key.hidden = k !== 'photos' && box.clientHeight < 700; stage.kick(); };
    const view = choice('Which picture', [['lanes', 'Estimates'], ['photos', '1,000 photos'], ['error', 'Average error']], (k) => pickPart(k));
    view.classList.add('lab-views');
    const key = el('p', { class: 'lab-keys' }), dial = {};
    for (const [k, t] of [['missed', 'missed'], ['found', 'found'], ['wrong', 'flagged by mistake'], ['fine', 'rightly left alone']]) key.append(el('span', { class: `lab-${k}` }, el('i', { class: 'lab-key' }), dial[k] = el('b', {}), ` ${t}`));

    const update = () => {
      const { det, p, abroad } = state, id = `${det.labels}${abroad}`; list = trials(det, p, abroad); sum = summary(list);
      if (!lines.has(id)) lines.set(id, { curve: Array.from({ length: 91 }, (_, i) => summary(trials(det, i + 5, abroad))), better: rawBetter(det, abroad) });
      ({ curve, better } = lines.get(id));
      const r = range(det, p, abroad), t = thousand(det, p);
      Object.assign(goal, { truth: sum.truth, raw: sum.raw, fixed: sum.corrected, band: r ? 1 : 0, top: Math.max(0.14, ...curve.flatMap((c) => [c.errorRaw, c.errorCorrected])) * 1.06, a: t.missed / 1000, b: t.damaged / 1000, c: (t.damaged + t.wrong) / 1000 }, r ? { lo: r[0], hi: r[1] } : {});
      for (const k in dial) dial[k].textContent = whole(t[k]);
      readout.textContent = p === OWN ? '40%, as people marked it' : `${p}%`; slider.value = p; slider.setAttribute('aria-valuetext', `True share ${readout.textContent}. Raw ${pct(sum.raw)}, corrected ${pct(sum.corrected)}.`);
      const lead = abroad ? (p === OWN ? `With error rates from abroad, the corrected count says ${pct(share.abroad.india_corrected)}. People marked ${pct(share.abroad.india_human)}.` : `With error rates from abroad, the corrected count says ${pct(sum.corrected)}. The truth is ${p}%.`)
        : sum.errorRaw < sum.errorCorrected ? `Correcting makes it worse here: off by ${pts(sum.errorCorrected)} points against ${pts(sum.errorRaw)} for the raw count.` : `Correcting helps here: off by ${pts(sum.errorCorrected)} points against ${pts(sum.errorRaw)} for the raw count.`;
      const gap = t.wrong - t.missed, why = abroad ? `It finds ${pct(det.all[0] / det.all[1])} of damaged photos here, not the ${pct(share.abroad.sensitivity)} it found abroad.`
        : state.trial >= 0 ? `Trial ${state.trial + 1} of 200: truth ${pct(list[state.trial].truth)}, raw ${pct(list[state.trial].raw)}, corrected ${pct(list[state.trial].corrected)}.`
          : Math.abs(gap) <= 30 ? `${t.missed} missed and ${t.wrong} flagged by mistake nearly cancel, so the raw count lands close.` : gap > 0 ? `${t.wrong} flagged by mistake outweigh ${t.missed} missed, so the raw count is too high.` : `${t.missed} missed outweigh ${t.wrong} flagged by mistake, so the raw count is too low.`;
      say.innerHTML = `<strong>${lead}</strong> ${why}`;
      which.set(abroad ? 'abroad' : det.labels); quick.set(p); trial.disabled = abroad; stage.kick();
    };
    const go = (p) => { p = clamp(Math.round(p), 5, 95); if (p !== state.p) { state.p = p; update(); } };
    const which = choice('Which detector', [...dets.map((d) => [d.labels, d.labels ? whole(d.labels) : 'None']), ['abroad', 'None, checked abroad']], (v) => { state.abroad = v === 'abroad'; state.det = dets.find((d) => d.labels === (v === 'abroad' ? 0 : v)); state.trial = -1; update(); });
    const quick = choice('Jump to a share', [[OWN, 'The real 40%']], (v) => go(v));
    const trial = el('button', { type: 'button', onclick: () => { state.trial = (state.trial + 1 + Math.floor(Math.random() * 198)) % 200; update(); } }, 'Pick one trial');
    slider.addEventListener('input', () => go(+slider.value));
    const slide = (x) => box01 && go(((x - box01.L) / (box01.R - box01.L)) * 100);
    drag(box, { move: (dx, dy, x) => slide(x), tap: (x) => slide(x), hover: () => { box.style.cursor = 'ew-resize'; } });
    const five = dets[dets.length - 1], span = rawBetter(five, false);
    const out3 = piece('share', [view, box, el('div', { class: 'lab-ask' }, el('span', {}, 'Local labels behind the detector'), which),
      el('label', { for: 'lab-true', class: 'lab-slider' }, el('span', { class: 'lab-ends' }, el('span', {}, 'Truth'), readout), slider),
      el('div', { class: 'lab-row' }, quick, trial), key, say],
      el('p', {}, 'Drag the white line or the slider to change the true share of damaged photos. The detector\u2019s raw count trails behind. The corrected estimate keeps up, but it shakes.'),
      el('p', {}, `Only the 40% is real. I made the other shares by reweighting the same test photos, which assumes the detector\u2019s hit rates stay the same. Each dot is one of 200 trials: error rates from one half of the photos, estimate on the other half. The trials share photos, so they are not 200 separate surveys. The detector flags a photo at score ${d2(share.threshold)}. At 40% the range is wider because it also covers which photos happened to be in the survey. For the 5,100-label detector the raw count wins between ${span[0]}% and ${span[1]}%.`),
      el('p', {}, `Error rates measured abroad did not carry over: with them, the detector without local labels put India at ${pct(share.abroad.india_corrected)} damaged photos, where people marked ${pct(share.abroad.india_human)}. Those rates come from ${share.abroad.photos} photos abroad.`),
      table('Four shares, 5,100 labels', ['True share', 'Raw count', 'Corrected', 'Raw error, points', 'Corrected error, points', 'Width of 95% range, points'], share.saved.filter((r) => r.labels === 5100).map((r) => [pct(r.true), pct(r.raw), pct(r.corrected), pts(r.error_raw), pts(r.error_corrected), pts(r.width)])));
    if (box.clientWidth < 560 && innerWidth < 760) state.part = 'lanes';
    view.set(state.part); key.hidden = state.part === 'lanes';
    update(); Object.assign(now, goal); list.forEach((t, i) => { dots.raw[i] = dots.fixed[i] = t.truth; });
    return out3;
  }

  /** Builds one piece into host; what belongs behind the Details button goes into more. */
  const PIECES = { knobs: knobsPiece, bench: benchPiece, share: sharePiece };
  root.Lab.mount = (host, name, more, options) => { const p = PIECES[name](options); host.append(p.art); more?.append(...p.more); };
  const dev = document.getElementById('lab'); // lab_dev.html: all three without the rest of the page
  if (dev) for (const name of Object.keys(PIECES)) { const box = el('div', { class: 'lab', style: 'height:100vh' }); dev.append(box); root.Lab.mount(box, name, dev); }
})();
