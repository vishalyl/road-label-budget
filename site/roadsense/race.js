// The level finish: a road seen from above, drawn to scale. Distance along it is detection score, starting at zero.
(() => {
  const AMBER = '#ffb52e', ICE = '#9fd0ff';
  function mount(canvas, box, D, f) {
    const { race } = D.road, gap = D.confound[1], far = D.levels[D.levels.length - 1], calm = matchMedia('(prefers-reduced-motion: reduce)');
    const cars = [{ name: `Same ${f.n(D.model.labels[2])} photos`, more: 'trained twice as long', end: race.training, colour: AMBER }, { name: `${f.n(D.model.labels[3])} photos`, more: 'the same longer training', end: race.labels, colour: ICE }];
    const band = gap.ci_total.map((v) => race.training + v), top = far.mean * 1.09;
    canvas.setAttribute('aria-label', `Two lanes measured in detection score. Both cars start at ${f.d3(race.start)}. ${cars.map((c) => `${c.name}, ${c.more}: ${f.d3(c.end)}`).join('. ')}. The finish is level: the difference is ${f.d3(gap.delta)}, 95% interval ${f.d3(gap.ci_total[0])} to ${f.d3(gap.ci_total[1])}.`);
    let w = 0, h = 0, road = null, began = 0, raf = 0, t = 1;
    const g = canvas.getContext('2d');
    const layout = () => { const small = w < 640; return { small, x: (v) => (small ? 14 : 40) + (v / top) * (w - (small ? 28 : 80)), ...place(small) }; };
    const place = (small) => { const lane = Math.max(44, Math.min(small ? 120 : 190, (h - (small ? 146 : 196)) / 2)); return { lane, y0: Math.round(Math.max(small ? 80 : 128, (h - 2 * lane - 84) / 2 + 26)) }; };
    function asphalt(k) {
      const c = document.createElement('canvas'), { x, y0, lane, small } = layout(), end = y0 + 2 * lane; c.width = canvas.width; c.height = canvas.height; const a = c.getContext('2d'); a.scale(k, k);
      a.fillStyle = '#0d1513'; a.fillRect(0, 0, w, h); a.fillStyle = '#1b2025'; a.fillRect(0, y0, w, 2 * lane);
      let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < w * 14; i++) { a.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.045)' : 'rgba(0,0,0,.24)'; const s = 0.6 + r() * 1.5; a.fillRect(r() * w, y0 + r() * 2 * lane, s, s); }
      for (const q of [0.28, 0.72, 1.28, 1.72]) { const m = a.createLinearGradient(0, y0 + q * lane - 13, 0, y0 + q * lane + 13); m.addColorStop(0, '#0000'); m.addColorStop(0.5, '#00000050'); m.addColorStop(1, '#0000'); a.fillStyle = m; a.fillRect(0, y0 + q * lane - 13, w, 26); }
      a.fillStyle = '#d9d2bd'; a.globalAlpha = 0.8; a.fillRect(0, y0 + 5, w, 3); a.fillRect(0, end - 8, w, 3); a.globalAlpha = 1;
      a.font = '600 14px Bricolage, system-ui, sans-serif'; a.textAlign = 'center';
      for (let v = 0; v <= top; v += 0.05) { a.fillStyle = '#8d9793'; a.fillRect(x(v) - 0.75, end + 6, 1.5, 9); a.fillStyle = '#c3cbc6'; if (!small || Math.round(v * 100) % 10 === 0) a.fillText(f.d2(v), Math.max(x(v), 16), end + 32); }
      a.fillText('Detection score', small ? w / 2 : x(0.125) , end + 56);
      return c;
    }
    const pole = (v, lines, align, colour = '#efe9da') => { const { x, y0, lane } = layout(); g.fillStyle = colour; g.fillRect(x(v) - 1, y0 - 26, 2, 2 * lane + 26); g.textAlign = align; const at = x(v) + (align === 'left' ? -1 : align === 'right' ? 1 : 0); lines.forEach((s, i) => { g.font = `${i ? 400 : 700} 15px Bricolage, system-ui, sans-serif`; g.fillText(s, at, y0 - 36 - (lines.length - 1 - i) * 19); }); };
    function draw() {
      if (!w) return; const k = canvas.width / w, { x, y0, lane, small } = layout(), ease = 1 - (1 - t) ** 3; g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(road, 0, 0); g.setTransform(k, 0, 0, k, 0, 0);
      // centre line
      g.fillStyle = '#e8c65a'; for (let q = 8; q < w; q += 46) g.fillRect(q, y0 + lane - 2, 24, 4);
      // interval of the difference, on the 1,000-photo lane
      const shown = Math.max(0, Math.min(1, (t - 0.72) / 0.28)); if (shown) { const mid = x(cars[1].end), a = mid + (x(band[0]) - mid) * shown, b = mid + (x(band[1]) - mid) * shown, yy = y0 + lane + 13, hh = lane - 26; g.save(); g.beginPath(); g.rect(a, yy, b - a, hh); g.clip(); g.strokeStyle = ICE; g.globalAlpha = 0.55; g.lineWidth = 2; for (let q = a - hh; q < b; q += 10) { g.beginPath(); g.moveTo(q, yy + hh); g.lineTo(q + hh, yy); g.stroke(); } g.restore(); g.strokeStyle = ICE; g.lineWidth = 2; g.strokeRect(a, yy, b - a, hh); }
      pole(race.start, small ? ['Start', f.d2(race.start)] : [`Start: ${f.n(D.model.labels[2])} photos, ${f.d2(race.start)}`], 'right');
      pole(far.mean, small ? [f.n(far.labels), f.d2(far.mean)] : [`${f.n(far.labels)} photos, ${f.n(D.road.far_steps)} steps`, `${f.d2(far.mean)}, no equal-training check`], 'right', '#a9b2ad');
      cars.forEach((c, i) => {
        const yc = y0 + (i + 0.5) * lane, x0 = x(0) - 60, xs = x(race.start), xe = xs + (x(c.end) - xs) * ease, light = (from, to, width, alpha) => { const m = g.createLinearGradient(from, 0, to, 0); m.addColorStop(0, `${c.colour}00`); m.addColorStop(1, c.colour); g.globalAlpha = alpha; g.fillStyle = m; g.fillRect(from, yc - width / 2, to - from, width); };
        g.save(); g.globalCompositeOperation = 'lighter'; for (const off of [-9, 9]) { g.save(); g.translate(0, off); light(x0, xe - 14, 34, 0.07); light(x0, xe - 14, 14, 0.14); light(x0, xe - 14, 6, 0.3); light(x0, xe - 14, 2, 1); g.restore(); }
        g.globalAlpha = 0.5 - 0.25 * ease; const beam = g.createRadialGradient(xe + 14, yc, 2, xe + 14, yc, small ? 60 : 130); beam.addColorStop(0, '#fff3d6'); beam.addColorStop(1, '#fff3d600'); g.fillStyle = beam; g.beginPath(); g.moveTo(xe + 8, yc - 8); g.lineTo(xe + 140, yc - 36); g.lineTo(xe + 140, yc + 36); g.lineTo(xe + 8, yc + 8); g.fill(); g.restore();
        // the car, its nose exactly on its score
        const L = small ? 34 : 64, W = small ? 18 : 29; g.fillStyle = '#e9e4d6'; g.beginPath(); g.roundRect(xe - L, yc - W / 2, L, W, [5, 9, 9, 5]); g.fill(); g.fillStyle = '#12181d'; g.beginPath(); g.roundRect(xe - L * 0.72, yc - W / 2 + 3, L * 0.42, W - 6, 4); g.fill(); g.fillStyle = c.colour; g.fillRect(xe - L * 0.56, yc - W / 2 + 1, 4, W - 2); g.fillStyle = '#ff5a44'; g.fillRect(xe - L, yc - W / 2 + 2, 3, 5); g.fillRect(xe - L, yc + W / 2 - 7, 3, 5);
        // lane name painted on the road
        g.textAlign = 'left'; g.lineWidth = 5; g.lineJoin = 'round'; g.strokeStyle = '#1b2025'; const tx = x(0) + (small ? 0 : 4), ty = yc - (small ? 16 : 24); g.font = `700 ${small ? 15 : 21}px Bricolage, system-ui, sans-serif`; const nameWidth = g.measureText(c.name).width; g.strokeText(c.name, tx, ty); g.fillStyle = c.colour; g.fillText(c.name, tx, ty); g.font = `400 ${small ? 14 : 16}px Bricolage, system-ui, sans-serif`; const px = small ? tx : tx + nameWidth + 9, py = small ? yc + 27 : ty; g.strokeText(c.more, px, py); g.fillStyle = '#e4e8e4'; g.fillText(c.more, px, py);
        if (shown) { g.globalAlpha = shown; g.font = `750 ${small ? 20 : 27}px Bricolage, system-ui, sans-serif`; const s = f.d3(c.end), sx = i ? Math.max(x(band[1]) + 10, xe + 12) : xe + 12; g.strokeStyle = '#1b2025'; g.lineWidth = 6; g.strokeText(s, sx, yc + 9); g.fillStyle = c.colour; g.fillText(s, sx, yc + 9); g.globalAlpha = 1; }
      });
    }
    const step = (now) => { raf = 0; if (!canvas.offsetParent) { t = 1; return; } began ||= now; t = Math.min(1, (now - began) / 3200); draw(); if (t < 1) raf = requestAnimationFrame(step); };
    const play = () => { if (calm.matches) { t = 1; return draw(); } began = 0; t = 0; if (!raf) raf = requestAnimationFrame(step); };
    const size = () => { if (!box.clientWidth || (box.clientWidth === w && box.clientHeight === h)) return; w = box.clientWidth; h = box.clientHeight; const k = Math.min(devicePixelRatio || 1, 2); canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); canvas.style.height = `${h}px`; road = asphalt(k); draw(); };
    if (!calm.matches) t = 0;
    new ResizeObserver(size).observe(box); size(); document.fonts?.ready.then(() => { w = 0; size(); });
    return { play };
  }
  window.Race = { mount };
})();
