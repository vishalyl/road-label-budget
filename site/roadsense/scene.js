// The road at night. One drawn mark per marked damage and per false alarm, in the saved numbers.
// Where a mark lies on the road, and which marks light up, is drawn by a fixed random order: only the counts are data.
(() => {
  const root = typeof window === 'undefined' ? globalThis : window;
  const HIDDEN = 0, MISSED = 1, FOUND = 2, FALSE = 3;
  const random = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  // ---- Part 1: counts (no drawing; test_site.py runs this part in node) ----

  /** Counts per 1,000 photos for one option at one threshold (index into M.thresholds; the last column flags nothing). */
  function tally(D, level, column, scope) {
    const M = D.model, all = M.scopes.all, pot = M.scopes.pothole, part = M.scopes[scope];
    const marked = Math.round(part.boxes), missed = Math.round(part.point_missed[level][column]);
    const potholes = Math.round(pot.boxes), potholesFound = potholes - Math.round(pot.point_missed[level][column]);
    return { marked, missed, found: marked - missed, alarms: Math.round(part.point_false_alarms[level][column]), potholes, potholesFound,
      cracksFound: scope === 'all' ? Math.round(all.boxes) - Math.round(all.point_missed[level][column]) - potholesFound : 0, scope };
  }
  /** The drawn marks: kind 0 pothole, 1 crack along the road, 2 alligator cracking, 3 false alarm. */
  function makeMarks(D) {
    const M = D.model, rnd = random(20), total = Math.round(M.scopes.all.boxes), potholes = Math.round(M.scopes.pothole.boxes);
    const along = Math.round((D.road.marked.along * 1000) / D.gate.test_images), slots = Math.ceil(Math.max(...['all', 'pothole'].flatMap((s) => M.scopes[s].point_false_alarms.flat())));
    const kinds = Array.from({ length: total }, (_, i) => (i < potholes ? 0 : i < potholes + along ? 1 : 2));
    const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    shuffle(kinds);
    const order = { pothole: shuffle([...Array(potholes).keys()]), crack: shuffle([...Array(total - potholes).keys()]) }, seen = { pothole: 0, crack: 0 };
    const placed = [], REACH = 9, bins = Array.from({ length: Math.ceil(290 / REACH) + 2 }, () => []), bin = (u) => 1 + Math.floor((u * 290) / REACH); // only marks within REACH matter, so look in three bins, not at all of them
    const place = (from, to) => { // best of several tries, so that marks rarely overlap
      let best = null, room = -1;
      for (let k = 0; k < (placed.length < 1800 ? 14 : 1); k++) {
        const u = from + rnd() * (to - from), v = rnd() * 2 - 1, b = bin(u); let near = REACH * REACH;
        if (placed.length < 1800) for (let j = b - 1; j <= b + 1; j++) for (const p of bins[j]) { const du = (p.u - u) * 290, dv = p.v - v, d = du * du + dv * dv; if (d < near) near = d; }
        if (near > room) { room = near; best = { u, v }; }
      }
      placed.push(best); bins[bin(best.u)].push(best); return best;
    };
    const damage = kinds.map((kind, i) => { const g = kind ? 'crack' : 'pothole'; return { ...place(i / total, (i + 1) / total), kind, group: g, rank: order[g][seen[g]++], r: rnd() }; });
    const alarms = Array.from({ length: slots }, (_, i) => ({ ...place(0, 1), kind: 3, group: 'alarm', rank: i, r: rnd() }));
    return [...damage, ...alarms];
  }
  /** State of every mark for these counts. */
  const statesFor = (marks, t) => Uint8Array.from(marks, (m) => (m.group === 'alarm' ? (m.rank < t.alarms ? FALSE : HIDDEN)
    : m.group === 'pothole' ? (m.rank < t.potholesFound ? FOUND : MISSED) : t.scope !== 'all' ? HIDDEN : m.rank < t.cracksFound ? FOUND : MISSED));
  const countStates = (s) => { const c = [0, 0, 0, 0]; for (const x of s) c[x]++; return { missed: c[MISSED], found: c[FOUND], alarms: c[FALSE] }; };
  root.RoadMarks = { tally, makeMarks, statesFor, countStates };
  if (typeof document === 'undefined') return;

  // ---- Part 2: the drawn place ----
  const HALF = 3.1, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); }, mix3 = (a, b, t) => a.map((x, i) => mix(x, b[i], t));
  const LAYOUTS = {
    wide: { rows: 5, gap: 14.5, w0: 66, w1: 100, eye: [10, 50, 72], look: [0, 12, -30] },
    land: { rows: 7, gap: 15.5, w0: 40, w1: 72, eye: [-16, 74, 82], look: [2, 22, -44] },
    tall: { rows: 9, gap: 13.5, w0: 27, w1: 47, eye: [-8, 88, 82], look: [0, 28, -50] },
  };
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), a = smooth(0, 1, x - i), b = smooth(0, 1, y - j); return mix(mix(hash(i, j), hash(i + 1, j), a), mix(hash(i, j + 1), hash(i + 1, j + 1), a), b); };

  function buildPlace(L) {
    const depth = L.rows * L.gap, reach = L.w1 + 6;
    const height = (x, z) => {
      const t = -z, out = Math.max(Math.abs(x) - reach, t - depth - 4, 0), m = smooth(0, 90, out);
      return 0.43 * Math.min(t, depth + 30) + 1.6 * Math.sin(x * 0.045 + 1) * Math.sin(z * 0.05) + m * (46 * noise(x * 0.017 + 7, z * 0.017) + 15 * noise(x * 0.06, z * 0.06) - 14) + (t > depth + 30 ? (t - depth - 30) * 0.12 : 0);
    };
    const raw = [], turn = L.gap * 0.36, climb = L.gap - 2 * turn, w = (i) => mix(L.w0, L.w1, i / L.rows) * (0.84 + 0.24 * hash(i, 3));
    raw.push([-w(0) - 60, 14], [-w(0) - 25, 5]);
    for (let i = 0; i < L.rows; i++) {
      const z = -i * L.gap, side = i % 2 ? -1 : 1, x0 = -side * w(i), x1 = side * w(i + 1);
      for (let k = 0; k <= 40; k++) raw.push([mix(x0, x1, k / 40), z - climb * smooth(0, 1, k / 40)]);
      if (i < L.rows - 1) for (let k = 1; k < 18; k++) { const a = (k / 18) * Math.PI; raw.push([x1 + side * Math.sin(a) * turn, z - climb - turn + Math.cos(a) * turn]); }
    }
    const side = (L.rows - 1) % 2 ? -1 : 1, last = raw[raw.length - 1];
    raw.push([last[0] + side * 22, last[1] - 6], [last[0] + side * 50, last[1] - 26]);
    const bent = raw.map(([x, z]) => [x + 2.4 * Math.sin(z * 0.08), z + 2.1 * Math.sin(x * 0.075 + z * 0.03) + 1.1 * Math.sin(x * 0.16)]);
    const run = [0]; for (let i = 1; i < bent.length; i++) run.push(run[i - 1] + Math.hypot(bent[i][0] - bent[i - 1][0], bent[i][1] - bent[i - 1][1]));
    const length = run[run.length - 1], N = Math.round(length / 0.8), points = [];
    for (let i = 0, j = 0; i <= N; i++) { const s = (i / N) * length; while (j < run.length - 2 && run[j + 1] < s) j++; const t = (s - run[j]) / (run[j + 1] - run[j]); points.push([mix(bent[j][0], bent[j + 1][0], t), mix(bent[j][1], bent[j + 1][1], t)]); }
    for (let pass = 0; pass < 6; pass++) for (let i = 1; i < N; i++) points[i] = [0, 1].map((k) => (points[i - 1][k] + 2 * points[i][k] + points[i + 1][k]) / 4);
    let ys = points.map(([x, z]) => height(x, z));
    for (let pass = 0; pass < 12; pass++) ys = ys.map((y, i) => (i && i < N ? (ys[i - 1] + 2 * y + ys[i + 1]) / 4 : y));
    const path = points.map(([x, z], i) => [x, ys[i], z]);
    const ahead = path.map((_, i) => unit(sub(path[Math.min(N, i + 1)], path[Math.max(0, i - 1)])));
    /** Position, direction and left-hand side at distance s along the road. */
    const at = (s) => {
      const f = clamp(s / length, 0, 1) * N, i = Math.min(N - 1, Math.floor(f)), t = f - i, p = mix3(path[i], path[i + 1], t), d = unit(mix3(ahead[i], ahead[i + 1], t));
      return { p, d, left: unit([d[2], 0, -d[0]]) };
    };
    // marks lie between the first and the last bend, not on the ways in and out
    return { L, depth, height, path, ahead, length, at, from: run[2], to: run[run.length - 3], N };
  }

  function grid(place) {
    const { L, depth, path, height } = place, reach = L.w1 + 14, axis = (a, b, core0, core1, step) => { const v = [core0]; for (let x = core0; x < core1;) v.push((x += step)); let g = step; for (let x = core1; x < b;) v.push((x += (g = Math.min(9, g * 1.13)))); g = step; for (let x = core0; x > a;) v.unshift((x -= (g = Math.min(9, g * 1.13)))); return v; };
    const xs = axis(-330, 330, -reach, reach, 1.3), zs = axis(-340, 95, -depth - 8, 14, 1.15), W = xs.length, H = zs.length;
    const near = new Float32Array(W * H).fill(99), level = new Float32Array(W * H), find = (v, x) => { let a = 0, b = v.length - 1; while (a < b) { const m = (a + b) >> 1; if (v[m] < x) a = m + 1; else b = m; } return a; };
    for (const [px, py, pz] of path) for (let j = find(zs, pz - 8); j < H && zs[j] < pz + 8; j++) for (let i = find(xs, px - 8); i < W && xs[i] < px + 8; i++) { const d = Math.hypot(xs[i] - px, zs[j] - pz), k = j * W + i; if (d < near[k]) { near[k] = d; level[k] = py; } }
    const pos = new Float32Array(W * H * 3), normal = new Float32Array(W * H * 3), index = new Uint32Array((W - 1) * (H - 1) * 6);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const k = j * W + i, d = near[k], x = xs[i], z = zs[j], wild = height(x, z) + (noise(x * 0.35, z * 0.35) - 0.5) * 1.5 * smooth(4, 8, d);
      pos.set([x, d < 90 ? mix(level[k] - 0.42, wild, smooth(HALF + 0.9, 8, d)) : wild, z], k * 3);
    }
    const P = (i, j) => { const k = (clamp(j, 0, H - 1) * W + clamp(i, 0, W - 1)) * 3; return [pos[k], pos[k + 1], pos[k + 2]]; };
    for (let j = 0, n = 0; j < H; j++) for (let i = 0; i < W; i++) {
      normal.set(unit(cross(sub(P(i, j + 1), P(i, j - 1)), sub(P(i + 1, j), P(i - 1, j)))), (j * W + i) * 3);
      if (i < W - 1 && j < H - 1) { const k = j * W + i; index.set([k, k + W, k + 1, k + 1, k + W, k + W + 1], n); n += 6; }
    }
    return { pos, normal, index, near, W, xs, zs, find };
  }
  function ribbon({ path, ahead, N, length }) {
    const out = [], index = [];
    path.forEach((p, i) => { const d = ahead[i], l = unit([d[2], 0, -d[0]]), s = (i / N) * length;
      for (const v of [-1, 1]) out.push(p[0] + l[0] * v * HALF, p[1], p[2] + l[2] * v * HALF, v, s);
      if (i < N) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3); });
    return { data: new Float32Array(out), index: new Uint32Array(index) };
  }
  function trees(place, g) {
    const rnd = random(5), out = [], { L, depth } = place;
    for (let k = 0; k < 14000 && out.length < 2600 * 5; k++) {
      const x = (rnd() * 2 - 1) * (L.w1 + 120), z = 40 - rnd() * (depth + 130), i = Math.min(g.xs.length - 1, g.find(g.xs, x)), j = Math.min(g.zs.length - 1, g.find(g.zs, z)), n = j * g.W + i, d = g.near[n];
      const inside = d < 14, size = inside ? 0.9 + rnd() * 1.1 : 3 + rnd() * 4.4;
      if (d < (inside ? 5 : 11) || noise(x * 0.05 + 3, z * 0.05) < 0.3 + rnd() * 0.3) continue;
      out.push(g.pos[n * 3], g.pos[n * 3 + 1] - 0.2, g.pos[n * 3 + 2], size, rnd());
    }
    return new Float32Array(out);
  }
  const TREE = (() => { const v = []; for (const [y0, y1, r] of [[0.12, 0.72, 0.34], [0.45, 1, 0.24]]) for (let k = 0; k < 7; k++) { const a = (k / 7) * 6.2832, b = ((k + 1) / 7) * 6.2832; v.push(Math.cos(a) * r, y0, Math.sin(a) * r, 0, y1, 0, Math.cos(b) * r, y0, Math.sin(b) * r); } return new Float32Array(v); })();
  // The survey car, from tapered boxes: x right, y up, z forward. Last number: 0 paint, 1 glass, 2 rear lamp, 3 front lamp, 4 scanner, 5 tyre
  const CAR = (() => {
    const v = [], box = (x, y, z, w, h, l, m, tw = 1, tl = 1) => { const c = []; for (const sy of [0, 1]) for (const sz of [-1, 1]) for (const sx of [-1, 1]) c.push([x + (sx * w * (sy ? tw : 1)) / 2, y + sy * h, z + (sz * l * (sy ? tl : 1)) / 2]);
      for (const [a, b, d, e] of [[4, 5, 7, 6], [0, 2, 3, 1], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]) { const n = unit(cross(sub(c[b], c[a]), sub(c[d], c[a]))), mid = mix3(c[a], c[d], 0.5), o = dot(n, sub(mid, [x, y + h / 2, z])) < 0 ? n.map((q) => -q) : n; for (const k of [a, b, d, a, d, e]) v.push(...c[k], ...o, m); } };
    box(0, 0.32, 0, 1.86, 0.62, 4.3, 0, 0.95, 0.97); box(0, 0.92, -0.35, 1.7, 0.62, 2.6, 1, 0.8, 0.68); box(0, 1.52, -0.35, 1.38, 0.05, 1.78, 0);
    for (const x of [-0.7, 0.7]) { box(x, 0.66, -2.12, 0.42, 0.17, 0.1, 2); box(x, 0.6, 2.1, 0.38, 0.16, 0.1, 3); for (const z of [-1.35, 1.35]) box(x * 1.2, 0, z, 0.24, 0.66, 0.68, 5); }
    box(0, 1.57, -0.35, 0.1, 0.3, 0.1, 0); box(0, 1.84, -0.35, 1.5, 0.14, 0.24, 4);
    return new Float32Array(v);
  })();

  // ---- Part 3: shaders ----
  const COMMON = `#version 300 es
precision highp float; precision highp int;
uniform mat4 uVP; uniform vec3 uEye, uLamp, uAim; uniform float uTime, uCar, uBeam, uFar;
float hash(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float beam(vec3 p){ vec3 v=p-uLamp; float d=length(v); float c=dot(v/d,uAim); return uBeam*(smoothstep(.80,.985,c)*30./(8.+d*d*.055)+exp(-d*.55)*.5); }
const vec3 HEAD=vec3(1.,.86,.62), MOON=vec3(.30,.44,.62), HAZE=vec3(.045,.075,.112);
vec3 finish(vec3 c,vec3 p){ float d=distance(p,uEye); float f=1.-exp(-max(0.,d-uFar*.62)/(uFar*1.35)); c=mix(c,HAZE,f*.9); return pow(1.-exp(-c*1.7),vec3(.86)); }
`;
  const SHADERS = {
    sky: [`out vec2 q; void main(){ vec2 v=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); q=v; gl_Position=vec4(v,.99999,1.); }`,
      `in vec2 q; uniform vec3 uF,uR,uU; out vec4 o; float ridge(float x,float s){ return noise(vec2(x*3.*s,s*7.))*.6+noise(vec2(x*8.*s,s*3.))*.28+noise(vec2(x*21.*s,s))*.12; }
       void main(){ vec3 d=normalize(uF+uR*q.x+uU*q.y); float a=atan(d.x,-d.z), h=d.y; vec3 c=mix(vec3(.10,.15,.20),vec3(.012,.02,.036),smoothstep(-.12,.5,h));
       c+=vec3(.34,.24,.13)*exp(-pow((a+.35)*1.3,2.))*exp(-max(h+.05,0.)*9.)*.5;
       float r1=ridge(a+4.,1.)*.20-.03, r2=ridge(a+9.,1.7)*.13-.06; c=mix(c,vec3(.032,.055,.082),smoothstep(.004,-.004,h-r1)); c=mix(c,vec3(.018,.032,.05),smoothstep(.004,-.004,h-r2));
       c+=(hash(gl_FragCoord.xy)-.5)*.008; o=vec4(pow(1.-exp(-c*1.7),vec3(.86)),1.); }`],
    land: [`layout(location=0) in vec3 p; layout(location=1) in vec3 n; out vec3 w,m; void main(){ w=p; m=n; gl_Position=uVP*vec4(p,1.); }`,
      `in vec3 w,m; out vec4 o; void main(){ vec3 n=normalize(m); vec2 q=vec2(w.x,w.z-w.y*1.2); float g=noise(q*.9)*.55+noise(q*3.7)*.3+noise(q*13.)*.15; n=normalize(n+vec3(noise(q*1.6)-.5,0.,noise(q.yx*1.6+9.)-.5)*.75);
       vec3 a=mix(vec3(.13,.17,.13),vec3(.27,.25,.20),smoothstep(.35,.75,g))*(.55+.7*g); float moon=max(0.,dot(n,normalize(vec3(-.62,.42,-.66)))); vec3 c=a*MOON*(.34+2.9*moon);
       vec3 l=normalize(uLamp-w); c+=a*HEAD*beam(w)*(.35+.65*max(0.,dot(n,l)))*1.8; o=vec4(finish(c,w),1.); }`],
    road: [`layout(location=0) in vec3 p; layout(location=1) in vec2 t; out vec3 w; out vec2 v; void main(){ w=p; v=t; gl_Position=uVP*vec4(p,1.); }`,
      `in vec3 w; in vec2 v; uniform float uTrail, uScan; out vec4 o; void main(){ float x=v.x*${HALF.toFixed(2)}, s=v.y, px=fwidth(x), sx=fwidth(s); float grain=noise(w.xz*26.)*.5+noise(w.xz*61.)*.5; float near=clamp(1.-px*7.,0.,1.);
       float patchy=noise(w.xz*.35)*.6+noise(vec2(x*2.,s*.12))*.4; vec3 a=vec3(.150,.155,.165)*(.72+.5*patchy)*(1.+(grain-.5)*1.1*near); float wheel=exp(-pow((abs(abs(x)-1.5)-.72)*2.6,2.)); a*=1.-.22*wheel;
       float e=max(px,.02); float edge=smoothstep(.09+e,.09,abs(abs(x)-2.78)); float dash=smoothstep(.10+e,.10,abs(x))*smoothstep(.5+sx,.5,abs(fract(s/7.)*7.-2.)-1.); float worn=.55+.45*noise(w.xz*5.); float paint=max(edge*.75,dash)*worn;
       a=mix(a,vec3(.78,.74,.62),paint); vec3 c=a*MOON*.80; float b=beam(w); c+=a*HEAD*b*(1.15+paint*2.4); c+=HEAD*b*b*.05*step(.93,hash(floor(w.xz*22.)))*near;
       float back=uCar-s; float tail=back>0.?exp(-back/uTrail):0.; c+=(vec3(1.,.72,.34)*exp(-pow((x-1.5)*1.5,2.))*.9+vec3(1.,.55,.2)*.10)*tail*uScan; c+=vec3(1.,.74,.25)*exp(-pow((s-uCar-7.)*1.5,2.))*.8*uScan;
       o=vec4(finish(c,w),1.); }`],
    tree: [`layout(location=0) in vec3 p; layout(location=1) in vec4 i; layout(location=2) in float r; out vec3 w; out float k; void main(){ k=p.y; w=i.xyz+vec3(p.x*(.8+.5*r),p.y,p.z*(.8+.5*r))*i.w; gl_Position=uVP*vec4(w,1.); }`,
      `in vec3 w; in float k; out vec4 o; void main(){ vec3 n=normalize(cross(dFdx(w),dFdy(w))); vec3 a=vec3(.085,.115,.09)*(.35+k*1.1); vec3 c=a*MOON*(.4+3.2*max(0.,dot(n,normalize(vec3(-.62,.5,-.5))))); c+=a*HEAD*beam(w)*1.7; o=vec4(finish(c,w),1.); }`],
    car: [`layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in float m; uniform vec3 uPos,uX,uY,uZ; uniform float uSize; out vec3 w,k; flat out float f; void main(){ f=m; w=uPos+(uX*p.x+uY*p.y+uZ*p.z)*uSize; k=uX*n.x+uY*n.y+uZ*n.z; gl_Position=uVP*vec4(w,1.); }`,
      `in vec3 w,k; flat in float f; out vec4 o; void main(){ vec3 n=normalize(k), e=normalize(uEye-w); float rim=pow(1.-max(0.,dot(n,e)),3.); vec3 a=f<.5?vec3(.46,.45,.42)*(.55+.45*smoothstep(-.4,.8,n.y)):f<1.5?vec3(.03,.04,.055):vec3(.02); vec3 c=a*MOON*(.35+1.*max(0.,dot(n,normalize(vec3(-.6,.7,-.3)))))+rim*MOON*.7;
       if(f>1.5&&f<2.5) c=vec3(2.6,.16,.08); if(f>2.5&&f<3.5) c=vec3(4.,3.4,2.4); if(f>3.5&&f<4.5) c=vec3(2.8,1.7,.35)*(.75+.25*sin(uTime*3.)); o=vec4(finish(c,w),1.); }`],
    glow: [`layout(location=0) in vec3 p; layout(location=1) in vec4 c; out vec4 k; out vec2 t; uniform vec3 uPos,uX,uY,uZ; uniform float uSize; void main(){ k=c; vec3 w=uPos+(uX*p.x+uY*p.y+uZ*p.z)*uSize; int j=gl_VertexID%6; t=c.a<0.?vec2(j==0||j==3||j==5?-1.:1.,j<2||j==3?-1.:1.):vec2(p.x/(1.+max(0.,p.z-2.)*.32),p.z); gl_Position=uVP*vec4(w,1.); }`,
      `in vec4 k; in vec2 t; out vec4 o; void main(){ if(k.a<0.){ float r=length(t); o=vec4(k.rgb*-k.a*exp(-r*r*5.)*smoothstep(1.,.6,r),0.); return; } float side=exp(-t.x*t.x*1.6); float l=clamp((t.y-2.)/26.,0.,1.); float a=k.a*side*pow(1.-l,2.2); o=vec4(k.rgb*a,0.); }`],
    mark: [`layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec4 b; layout(location=3) in vec3 d; layout(location=4) in vec2 st; uniform float uSize,uMany,uStill; out vec2 p; out vec3 w; flat out vec4 g; flat out float hot;
       void main(){ float s=b.x<uCar?st.y:st.x; float isF=step(2.5,s); float size=uSize*b.z*(isF>.5?uMany:1.); float R=s>1.5&&s<2.5?3.4:1.5; p=q*R; vec3 l=normalize(vec3(d.z,0.,-d.x)); w=a.xyz+vec3(0.,.05+.02*b.y,0.)+(l*q.x+d*q.y)*R*size; float since=uCar-b.x; hot=since>0.?exp(-since/(14.+uFar*.12)):0.; hot*=1.-uStill;
       g=vec4(s,b.y,b.w,0.); if(s<.5) gl_Position=vec4(2.,2.,2.,1.); else gl_Position=uVP*vec4(w,1.); }`,
      `in vec2 p; in vec3 w; flat in vec4 g; flat in float hot; uniform float uStill, uMany; out vec4 o;
       float cells(vec2 x){ vec2 n=floor(x),f=fract(x); float a=8.,b=8.; for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 e=vec2(i,j); vec2 r=e+vec2(hash(n+e+g.z*91.),hash(n+e+7.7+g.z*57.))*.8+.1-f; float d=dot(r,r); if(d<a){b=a;a=d;} else if(d<b) b=d; } return sqrt(b)-sqrt(a); }
       void main(){ float e=max(fwidth(p.x),fwidth(p.y)), z=g.z*40.; vec2 n=p; float ang=atan(n.y,n.x), r=length(n); float body,rim,lod=smoothstep(.10,.22,e);
       if(g.y<.5){ float s=r+.09*sin(ang*3.+z)+.06*sin(ang*5.-z*2.)+.03*sin(ang*11.+z)-.62; body=smoothstep(e,-e,s); rim=smoothstep(.055+e*1.1,.03,abs(s)); }
       else if(g.y<1.5){ float s=abs(n.x+(.16*sin(n.y*4.+z)+.07*sin(n.y*11.+z*3.))*(1.-lod))-(.20*lod+.10*(1.-lod)*(1.2-abs(n.y))); s=max(s,abs(n.y)-.98); body=smoothstep(e,-e,s); rim=smoothstep(.04+e*1.1,.02,abs(s)); }
       else { float s=max(abs(n.x),abs(n.y))*.55+(abs(n.x)+abs(n.y))*.3+.05*sin(ang*7.+z)-.60; float web=smoothstep(.13+e,.05,cells(n*2.7+z)); body=smoothstep(e,-e,s)*mix(web,.92,lod); rim=smoothstep(.05+e*1.1,.03,abs(s))*mix(.55,1.,lod); }
       vec2 q=abs(n); float bx=max(q.x,q.y), t=max(.05,e*.85); float corner=smoothstep(t+e*.6,t,abs(bx-1.12))*step(.62,min(q.x,q.y)); float b=beam(w); vec3 c; float a;
       if(g.x<1.5){ vec3 ink=vec3(.012,.014,.018), edge=vec3(.46,.55,.65)*.85+HEAD*b*.5; a=max(body*.86,rim*.78); c=mix(ink,edge,rim); c=1.-exp(-c*1.3); o=vec4(c*a,a); }
       else if(g.x<2.5){ float pulse=1.+hot*2.2; vec3 am=vec3(1.,.53,.07); float glow=exp(-r*r*.55)*.30+exp(-r*2.2)*.42; c=mix(am,vec3(1.,.82,.45),body*(.5+.5*hot))*(body*1.15+corner*.95*(1.-lod*.6)+rim*.5); a=clamp(body+rim*.6+corner,0.,1.); vec3 h=am*glow*pulse*smoothstep(.45,.85,uMany)*smoothstep(3.4,1.6,r); o=vec4(min(c,vec3(1.))*clamp(a,0.,1.)+h,a); }
       else { float f=mix(.16+.84*smoothstep(.42,.72,noise(vec2(uTime*1.1+z*3.,z*7.))),.62,uStill); f=mix(max(f,.72),f,smoothstep(.45,.85,uMany)); float cr=min(abs(n.x-n.y),abs(n.x+n.y))*.707; float x=smoothstep(t*.9+e*.5,t*.9,cr)*step(bx,mix(.42,.62,lod)); float dash=corner*(1.-lod); a=max(x,dash)*f; c=vec3(1.,.27,.20)*(1.+hot); o=vec4(min(c,vec3(1.))*a,a*.9); }
       }`],
  };
  const program = (gl, [v, f]) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, COMMON + s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.linkProgram(p);
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); } return { p, u }; };

  // ---- Part 4: the scene object ----
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let shared = null;
  class RoadScene {
    /** box: positioned element that receives the canvas; frame: element over which the whole road is fitted. */
    constructor(box, frame, D, { onCount, onSettle } = {}) {
      Object.assign(this, { box, frame, onCount, onSettle, prev: null, next: null, s: 0, ride: 0, rideGoal: 0, rideRaw: 0, time: 0, moving: false, paused: false, seen: false, quality: 1, slow: 0, frames: 0 });
      this.marks = (shared ??= makeMarks(D));
      this.canvas = document.createElement('canvas'); this.canvas.setAttribute('aria-hidden', 'true'); box.prepend(this.canvas);
      this.gl = this.canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
      if (this.gl) try { this.programs = Object.fromEntries(Object.entries(SHADERS).map(([k, v]) => [k, program(this.gl, v)])); } catch (error) { console.warn('Night road falls back to a still picture:', error.message); this.toStill(); }
      this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.toStill(); this.resize(); });
      box.classList.toggle('no-webgl', !this.gl);
      this.resize();
      new ResizeObserver(() => this.resize()).observe(box);
      new IntersectionObserver(([e]) => { this.seen = e.isIntersecting; this.wake(); }).observe(box);
      document.addEventListener('visibilitychange', () => this.wake()); still.addEventListener('change', () => { this.finish(); this.wake(); });
    }
    toStill() { this.gl = null; const c = document.createElement('canvas'); c.setAttribute('aria-hidden', 'true'); this.canvas.replaceWith(c); this.canvas = c; this.box.classList.add('no-webgl'); }
    get calm() { return still.matches || !this.gl; }

    resize() {
      const w = this.box.clientWidth, h = this.box.clientHeight; if (!w || !h) return;
      const f = this.frame.getBoundingClientRect(), b = this.box.getBoundingClientRect(), shape = f.width / f.height, kind = shape > 2.1 ? 'wide' : shape > 1.02 ? 'land' : 'tall';
      this.w = w; this.h = h; this.rect = { x: ((f.left + f.width / 2 - b.left) / w) * 2 - 1, y: 1 - ((f.top + f.height / 2 - b.top) / h) * 2, w: (f.width / w) * 2, h: (f.height / h) * 2 };
      if (kind !== this.kind) { this.kind = kind; this.place = buildPlace(LAYOUTS[kind]); this.spots = this.marks.map((m) => { const q = this.place.at(mix(this.place.from, this.place.to, m.u)); return { s: mix(this.place.from, this.place.to, m.u), p: q.p.map((x, i) => x + q.left[i] * m.v * (HALF - 0.95)), d: q.d }; }); if (!this.moving) this.s = this.place.length * 0.42; if (this.gl) this.upload(); }
      this.fit(); this.size(); this.draw(0);
    }
    size() { const r = Math.min(devicePixelRatio || 1, 2) * this.quality; this.canvas.width = Math.round(this.w * r); this.canvas.height = Math.round(this.h * r); }
    fit() { // whole road inside the frame: a zoom and a shift of the picture
      const { L } = this.place; this.tan = Math.tan(0.36); const m = this.matrix(L.eye, L.look, 1, 0, 0, this.tan); let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (let i = 0; i < this.place.path.length; i += 4) { const s = (i / this.place.N) * this.place.length; if (s < this.place.from || s > this.place.to) continue; const [x, y] = this.project(m, this.place.path[i]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const k = 0.95 * Math.min(this.rect.w / (x1 - x0), this.rect.h / (y1 - y0)); this.zoom = { k, x: this.rect.x - (k * (x0 + x1)) / 2, y: this.rect.y - (k * (y0 + y1)) / 2 };
    }
    matrix(eye, look, k, ox, oy, tan) {
      const f = unit(sub(look, eye)), r = unit(cross(f, [0, 1, 0])), u = cross(r, f), a = this.w / this.h, sx = k / (tan * a), sy = k / tan, n = 0.4, far = 700, A = -(far + n) / (far - n), B = (-2 * far * n) / (far - n);
      this.basis = { f, r, u, sx, sy, ox, oy }; const e = [-dot(r, eye), -dot(u, eye), dot(f, eye)], out = new Float32Array(16);
      for (let c = 0; c < 4; c++) { const x = c < 3 ? r[c] : e[0], y = c < 3 ? u[c] : e[1], z = c < 3 ? -f[c] : e[2], w = -z; out[c * 4] = sx * x + ox * w; out[c * 4 + 1] = sy * y + oy * w; out[c * 4 + 2] = A * z + (c === 3 ? B : 0); out[c * 4 + 3] = w; }
      return out;
    }
    project(m, p) { const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w, w]; }

    upload() {
      const gl = this.gl, P = this.place, g = grid(P), r = ribbon(P), t = trees(P, g); this.land = g;
      this.vaos?.forEach((v) => gl.deleteVertexArray(v)); this.buffers?.forEach((b) => gl.deleteBuffer(b)); this.vaos = []; this.buffers = [];
      const buffer = (data, target = gl.ARRAY_BUFFER, use = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, use); this.buffers.push(b); return b; };
      const vao = (make) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); make(); gl.bindVertexArray(null); this.vaos.push(v); return v; };
      const attr = (i, n, stride = 0, at = 0, each = 0, type = gl.FLOAT) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, false, stride, at); gl.vertexAttribDivisor(i, each); };
      this.mesh = {
        empty: vao(() => {}),
        land: vao(() => { buffer(g.pos); attr(0, 3); buffer(g.normal); attr(1, 3); buffer(g.index, gl.ELEMENT_ARRAY_BUFFER); }), landN: g.index.length,
        road: vao(() => { buffer(r.data); attr(0, 3, 20); attr(1, 2, 20, 12); buffer(r.index, gl.ELEMENT_ARRAY_BUFFER); }), roadN: r.index.length,
        tree: vao(() => { buffer(TREE); attr(0, 3); buffer(t); attr(1, 4, 20, 0, 1); attr(2, 1, 20, 16, 1); }), trees: t.length / 5,
        car: vao(() => { buffer(CAR); attr(0, 3, 28); attr(1, 3, 28, 12); attr(2, 1, 28, 24); }), carN: CAR.length / 7,
        glow: vao(() => { const v = []; for (const x of [-0.62, 0.62]) { const c = [1, 0.84, 0.55, 0.2]; for (const [a, z] of [[-0.6, 2.2], [0.6, 2.2], [9, 28], [-0.6, 2.2], [9, 28], [-9, 28]]) v.push(x + a, 0.62, z, ...c); } for (const [x, y, z, size, ...c] of [[-0.7, 0.74, -2.2, 0.95, 1, 0.13, 0.05, -0.9], [0.7, 0.74, -2.2, 0.95, 1, 0.13, 0.05, -0.9], [0, 1.9, -0.35, 1.7, 1, 0.62, 0.12, -0.55]]) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) v.push(x + a * size, y + b * size, z, ...c); buffer(new Float32Array(v)); attr(0, 3, 28); attr(1, 4, 28, 12); }), glowN: 30,
        mark: vao(() => { buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); attr(0, 2);
          // a: position; b: distance, kind, size, seed; d: direction
          const packed = new Float32Array(this.marks.length * 11); this.marks.forEach((m, i) => { const q = this.spots[i]; packed.set([...q.p, 0, q.s, m.kind, 0.85 + ((m.r * 7) % 1) * 0.35, m.r, ...q.d], i * 11); });
          buffer(packed); attr(1, 4, 44, 0, 1); attr(2, 4, 44, 16, 1); attr(3, 3, 44, 32, 1); this.stateBuffer = buffer(new Uint8Array(this.marks.length * 2), gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW); attr(4, 2, 2, 0, 1, gl.UNSIGNED_BYTE); }),
      };
      this.sendStates();
    }
    sendStates() { if (!this.gl || !this.next) return; const n = this.marks.length, x = new Uint8Array(n * 2); let last = 0; for (let i = 0; i < n; i++) { x[2 * i] = this.prev[i]; x[2 * i + 1] = this.next[i]; if (x[2 * i] || x[2 * i + 1]) last = i + 1; } this.used = last; this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.stateBuffer); this.gl.bufferSubData(this.gl.ARRAY_BUFFER, 0, x); }
    shown() { return this.moving ? this.next.map((x, i) => (this.spots[i].s < this.s ? x : this.prev[i])) : this.next; }

    /** Drive to new counts. seconds: length of the sweep; 0 shows the end state at once. */
    show(counts, seconds = 2.6) {
      const now = this.next ? this.shown() : null; this.goal = counts; this.next = statesFor(this.marks, counts); this.prev = now ?? this.next;
      if (now && seconds && !this.calm) { this.moving = true; this.paused = false; this.s = 0; this.speed = this.place.length / seconds; } else this.finish();
      this.sendStates(); this.report(); if (this.calm) this.draw(0); this.wake();
    }
    finish() { if (!this.next) return; const was = this.moving; this.moving = false; this.prev = this.next; if (was || this.calm) this.sendStates(); this.report(); if (was) this.onSettle?.(); }
    report() { this.onCount?.(countStates(this.next), this.moving); /* the numbers always belong to the chosen option; only the lights sweep */ }
    /** Start beside the car; the camera then rises to the whole road. */
    openLow() { if (!this.calm) { this.ride = this.rideRaw = 1; this.s = this.place.length * 0.3; this.draw(0); } }
    setRide(on) { this.rideGoal = on ? 1 : 0; if (this.calm) { this.ride = this.rideRaw = this.rideGoal; this.draw(0); } this.wake(); }
    setPaused(on) { this.paused = on; this.wake(); }
    wake() { if (this.raf || !this.next || !this.seen || document.hidden || this.calm) { if (this.calm && this.seen) this.draw(0); return; } if (this.paused && this.ride === this.rideGoal) return this.draw(0); this.last = 0; this.raf = requestAnimationFrame((t) => this.tick(t)); }
    tick(t) {
      this.raf = 0; const real = this.last ? t - this.last : 16, dt = Math.min(real, 60) / 1000; this.last = t;
      this.frames++; if (this.frames > 20) { this.slow = this.slow * 0.96 + real * 0.04; if (this.frames % 60 === 0 && this.slow > 24 && this.quality > 0.5) { this.quality *= 0.82; this.size(); } }
      const step = dt / 1.7; this.rideRaw = clamp(this.rideRaw + (this.rideGoal ? step : -step)); this.ride = this.rideRaw;
      if (!this.paused) {
        this.time += dt; const cruise = mix(this.place.length / 34, 21, this.ride), goal = this.moving ? mix(this.speed, 46, smooth(0, 1, this.ride)) : cruise; this.v = this.moving ? goal : mix(this.v ?? cruise, goal, 1 - Math.exp(-dt * 2)); this.s += this.v * dt;
        if (this.moving) this.report();
        if (this.s >= this.place.length) { this.s = 0; if (this.moving) this.finish(); }
      }
      this.draw(dt);
      if (this.seen && !document.hidden && !(this.paused && this.ride === this.rideGoal)) this.raf = requestAnimationFrame((x) => this.tick(x));
    }
    camera() {
      const { L } = this.place, r = smooth(0, 1, this.ride), c = this.place.at(this.s), a = this.place.at(this.s + 13), drift = this.calm ? 0 : Math.sin(this.time * 0.21) * 2.2, z = this.zoom, tall = this.kind === 'tall';
      const heading = unit(mix3(c.d, a.d, 0.35)), chase = c.p.map((x, i) => x - heading[i] * 10.5 + c.left[i] * 0.5 + (i === 1 ? 5.1 : 0)), aim = a.p.map((x, i) => x + (i === 1 ? 0.3 : 0));
      const j = this.dir ? 1 : 0; if (j && r === 1 && !this.calm) { chase.forEach((_, i) => { chase[i] = mix(this.dir.e[i], chase[i], 0.16); aim[i] = mix(this.dir.a[i], aim[i], 0.16); }); } this.dir = { e: chase, a: aim };
      const eye = mix3([L.eye[0] + drift, L.eye[1], L.eye[2]], chase, r), look = mix3(L.look, aim, r), lift = Math.sin(r * Math.PI) * 6; eye[1] += lift;
      return { c, r, eye, matrix: this.matrix(eye, look, mix(z.k, tall ? 0.72 : 1, r), mix(z.x, this.rect.x * 0.8, r), mix(z.y, this.rect.y * 0.7 + (tall ? 0.2 : 0), r), mix(this.tan, 0.52, r)) };
    }
    draw() {
      if (!this.next || !this.place) return; if (!this.gl) return this.drawStill();
      const gl = this.gl, { c, r, eye, matrix } = this.camera(), M = this.mesh, b = this.basis; gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT);
      const pos = c.p.map((x, i) => x + c.left[i] * 1.5), size = mix(this.kind === 'tall' ? 1.15 : 1.5, 0.92, r), up = unit(cross(c.left, c.d)), y = up[1] < 0 ? up.map((x) => -x) : up, lamp = pos.map((x, i) => x + c.d[i] * 2.2 * size + y[i] * 1.1), aim = unit(c.d.map((x, i) => x - y[i] * 0.09));
      const far = Math.hypot(...sub(eye, mix3(this.place.L.look, c.p, r))), quick = this.moving ? 1 : 0;
      const use = (name) => { const { p, u } = this.programs[name]; gl.useProgram(p); gl.uniformMatrix4fv(u.uVP, false, matrix); const v3 = { uEye: eye, uLamp: lamp, uAim: aim, uPos: pos, uX: c.left.map((x) => -x), uY: y, uZ: c.d }; for (const k in v3) if (u[k]) gl.uniform3fv(u[k], v3[k]);
        const v1 = { uTime: this.time, uCar: this.s, uBeam: mix(2.6, 1.5, r), uFar: mix(far * 1.25, 95, r), uTrail: mix(quick ? 170 : 34, 14, r), uScan: mix(1, 0.55, r), uSize: name === 'mark' ? mix(this.kind === 'tall' ? 0.62 : 0.74, 0.62, r) : size, uMany: clamp(Math.sqrt(1300 / Math.max(1, this.goal.alarms)), 0.5, 0.85), uStill: this.calm ? 1 : 0 }; for (const k in v1) if (u[k]) gl.uniform1f(u[k], v1[k]); return u; };
      const mesh = (name, v, n) => { use(name); gl.bindVertexArray(v); gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, 0); };
      mesh('land', M.land, M.landN); mesh('road', M.road, M.roadN);
      use('tree'); gl.bindVertexArray(M.tree); gl.drawArraysInstanced(gl.TRIANGLES, 0, 42, M.trees);
      use('car'); gl.bindVertexArray(M.car); gl.drawArrays(gl.TRIANGLES, 0, M.carN);
      const s = use('sky'); gl.uniform3fv(s.uF, b.f.map((x, i) => x - (b.r[i] * b.ox) / b.sx - (b.u[i] * b.oy) / b.sy)); gl.uniform3fv(s.uR, b.r.map((x) => x / b.sx)); gl.uniform3fv(s.uU, b.u.map((x) => x / b.sy)); gl.depthFunc(gl.LEQUAL); gl.bindVertexArray(M.empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      use('mark'); gl.bindVertexArray(M.mark); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.used);
      use('glow'); gl.bindVertexArray(M.glow); gl.drawArrays(gl.TRIANGLES, 0, M.glowN); gl.bindVertexArray(null);
    }
    /** Without WebGL: one still picture of the same marks, drawn flat. */
    drawStill() {
      const g = this.canvas.getContext('2d'), k = this.canvas.width / this.w, { matrix } = this.camera(), at = (p) => { const [x, y, w] = this.project(matrix, p); return [((x + 1) / 2) * this.w, ((1 - y) / 2) * this.h, w]; }, scale = (w) => (this.h * this.zoom.k) / (2 * this.tan * w);
      g.setTransform(k, 0, 0, k, 0, 0); const sky = g.createLinearGradient(0, 0, 0, this.h); sky.addColorStop(0, '#0b1420'); sky.addColorStop(1, '#0a1210'); g.fillStyle = sky; g.fillRect(0, 0, this.w, this.h);
      g.lineCap = 'round'; for (const [colour, wide] of [['#39424c', 1.08], ['#1c2126', 1]]) for (let i = 0; i < this.place.N - 2; i += 2) { const a = at(this.place.path[i]), b = at(this.place.path[i + 2]); g.strokeStyle = colour; g.lineWidth = 2 * HALF * wide * scale(a[2]) * 0.72; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
      const size = this.goal.alarms > 1500 ? 0.5 : 0.9;
      this.next.forEach((s, i) => { if (!s) return; const [x, y, w] = at(this.spots[i].p), r = Math.max(1.6, 0.62 * scale(w)), m = this.marks[i]; g.lineWidth = Math.max(0.8, r * 0.28); g.beginPath();
        if (s === FALSE) { const q = r * size * 0.8; g.strokeStyle = '#ff6a55a0'; g.moveTo(x - q, y - q); g.lineTo(x + q, y + q); g.moveTo(x + q, y - q); g.lineTo(x - q, y + q); return void g.stroke(); }
        if (m.kind === 0) g.arc(x, y, r * 0.8, 0, 7); else if (m.kind === 1) g.rect(x - r * 0.3, y - r, r * 0.6, r * 2); else g.rect(x - r * 0.75, y - r * 0.75, r * 1.5, r * 1.5);
        if (s === FOUND) { g.fillStyle = '#ffbf3d'; g.shadowColor = '#ffa51f'; g.shadowBlur = r * 3; g.fill(); g.shadowBlur = 0; } else { g.fillStyle = '#07090b'; g.strokeStyle = '#75818e'; g.fill(); g.stroke(); } });
    }
  }
  root.RoadScene = RoadScene;
})();
