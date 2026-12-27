// The ledger loop, drawn on a canvas: draw(ctx, seconds) paints one frame of 1280 by 720. The same frames make the GIF in the README.
(function () {
const LENGTH = 17;
const C = { bg: '#000000', ink: '#ffffff', soft: '#a6a6a6', dim: '#333333', on: '#96f42a', fail: '#ff6b5e', steel: '#a4afbc' };
const STEPS = [['Learn', 'read what is wanted'], ['Do', 'do the work, show proof'], ['Grade', 'someone else checks'], ['Repeat', 'save the lesson']];
const NOTE = ['A small lab: nine builds, three per group, one small model.', 'It tested written practices, not LDGR itself.'];
const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const span = (t, a, b) => ease((t - a) / (b - a));
const alpha = (hex, a) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',')},${a})`;

function draw(c, time, font = 'Inter, system-ui, sans-serif') {
  const t = ((time % LENGTH) + LENGTH) % LENGTH;
  const text = (s, x, y, size, { w = 400, fill = C.ink, align = 'left', gap = 0 } = {}) => { c.font = `${w} ${size}px ${font}`; c.fillStyle = fill; c.textAlign = align; c.letterSpacing = `${gap}px`; c.fillText(s, x, y); const m = c.measureText(s).width; c.letterSpacing = '0px'; return m; };
  const line = (pts, stroke, width, glow = 0) => { c.save(); if (glow) { c.shadowColor = stroke; c.shadowBlur = glow; } c.strokeStyle = stroke; c.lineWidth = width; c.lineJoin = c.lineCap = 'round'; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); c.restore(); };
  const shape = (pts, fill) => { c.fillStyle = fill; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };
  const dot = (x, y, r, fill, glow) => { c.save(); c.shadowColor = fill; c.shadowBlur = glow; c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.restore(); };

  /** A stack of pages seen from a corner. `y` is where its left and right corners sit at the top; `lit` is how bright it is. */
  function stack(x, y, w, h, tall, pages, color, lit, bands = 1) {
    const g = (x0, x1, a, b) => { const q = c.createLinearGradient(x0, 0, x1, 0); q.addColorStop(0, alpha(color, a)); q.addColorStop(1, alpha(color, b)); return q; };
    shape([[x - w, y], [x, y - h], [x + w, y], [x + w, y + tall], [x, y + h + tall], [x - w, y + tall]], C.bg);
    shape([[x - w, y], [x, y + h], [x, y + h + tall], [x - w, y + tall]], g(x - w, x, 0.3 + 0.08 * lit, 0.42 + 0.16 * lit));
    shape([[x, y + h], [x + w, y], [x + w, y + tall], [x, y + h + tall]], g(x, x + w, 0.34 + 0.16 * lit, 0.22 + 0.1 * lit));
    for (let i = 0; i <= pages; i++) { const d = (i / pages) * tall, edge = i % (pages / bands) === 0; line([[x - w, y + d], [x, y + h + d], [x + w, y + d]], alpha(color, edge ? 0.6 + 0.3 * lit : 0.26 + 0.24 * lit), edge ? 1.6 : 1); }
    const top = [[x, y - h], [x + w, y], [x, y + h], [x - w, y]];
    shape(top, C.bg); shape(top, alpha(color, 0.36 + 0.14 * lit)); line([...top, top[0]], alpha(color, 0.75 + 0.25 * lit), 1.6);
    // the top page is ruled, with a double margin line, like a ledger's
    const at = (u, v) => [x + (u - v) * w / 2, y + (u + v) * h / 2];
    for (let v = -0.72; v < 0.9; v += 0.18) line([at(-0.86, v), at(0.86, v)], alpha(color, 0.3 + 0.2 * lit), 1);
    for (const u of [-0.52, -0.47]) line([at(u, -0.92), at(u, 0.92)], alpha(color, 0.6 + 0.3 * lit), 1.2);
  }
  const pulse = (x, y, w, h, color, a) => { if (a > 0) line([[x - w, y], [x, y + h], [x + w, y]], alpha(color, a), 3.5, 24); };

  c.save(); c.globalAlpha = 1; c.fillStyle = C.bg; c.fillRect(0, 0, 1280, 720); c.textBaseline = 'alphabetic';
  for (let i = 0; i < 4; i++) line([[78 + i * 11, 112], [78 + i * 11, 91]], C.on, 4.5);
  text('LDGR', 128, 111, 25, { w: 700, gap: 2.5 });
  const m = text('Ledger ', 74, 190, 68, { w: 700, gap: -2.5 }); text('Loop', 74 + m, 190, 68, { w: 700, fill: C.on, gap: -2.5 });

  const scene = t < 8.6 ? 0 : t < 12.8 ? 1 : 2, from = [0, 8.6, 12.8][scene], to = [8.6, 12.8, LENGTH][scene];
  c.globalAlpha = Math.min(span(t, from, from + 0.35), 1 - span(t, to - 0.3, to));
  if (time === 0) c.globalAlpha = 1;
  const head = (title, ...say) => { text(title, 76, 288, 34, { w: 600 }); say.forEach((s, i) => text(s, 76, 328 + i * 31, 22, { fill: C.soft })); };
  const count = (label, n, of, names) => {
    text(label, 76, 592, 21, { w: 600 }); const a = text(` / ${of}`, 460, 592, 24, { fill: C.soft, align: 'right' }); text(String(n), 460 - a, 592, 27, { w: 800, fill: C.on, align: 'right' });
    const w = (384 - (of - 1) * 9) / of; for (let i = 0; i < of; i++) { const x = 78 + i * (w + 9); line([[x, 616], [x + w - 4, 616]], i < n ? C.on : C.dim, 6, i === n - 1 ? 14 : 0); if (names) text(names[i], x - 2, 646, 16, { w: 600, fill: i === n - 1 ? C.on : C.soft }); }
  };

  if (scene === 0) {
    // One task: in at the bottom, up through the same four steps, round again after a fail, out at the top after a pass.
    const rise = 2.3, one = 0.8, back = one + rise, two = back + 0.9, out = two + rise;
    const loop = t < back + 0.45 ? 1 : 2, up = loop === 1 ? (t - one) / rise : (t - two) / rise, step = Math.min(3, Math.max(0, Math.floor(up * 4))), within = up >= 0 && up <= 1;
    const inside = t >= one, done = t >= out, x = 812, w = 178, h = 88, Y = { top: 138, mid: 282, low: 518 }, tall = 152;
    head('One task, one ledger', 'It goes round the same four steps', 'until someone else passes it.');
    const verdict = step === 2 && up * 4 - 2 > 0.45 && within, name = done ? 'Proven' : !inside ? 'Goal' : verdict ? (loop === 1 ? 'Fail' : 'Pass') : STEPS[step][0];
    const under = done ? 'out it comes, with its proof' : !inside ? 'say what good looks like' : verdict ? (loop === 1 ? 'round again, with the reason' : 'checked by someone else') : loop === 1 && step === 3 ? 'write down why it failed' : loop === 2 && step === 0 && within ? 'start with what was learned' : STEPS[step][1];
    text(name, 74, 482, 74, { w: 700, fill: name === 'Fail' ? C.fail : C.on, gap: -2 }); text(under, 78, 520, 22, { w: 600 });
    count(`Loop ${inside ? loop : 1}`, !inside ? 0 : done ? 4 : step + 1, 4, STEPS.map((s) => s[0]));

    const lowLit = 1 - span(t, one, one + 0.5), topLit = span(t, out + 0.25, out + 0.8);
    const wires = (y0, y1) => { for (let i = -3; i <= 3; i++) line([[x + i * 13, y0], [x + i * 13, y1]], alpha(C.on, 0.28), 1); };
    stack(x, Y.low, w, h, 42, 8, C.steel, 0.9 * lowLit); wires(Y.mid + tall + 40, Y.low + 20);
    if (t < one) pulse(x, Y.low + 42 - 42 * ease(t / one), w, h, C.ink, 0.95);
    stack(x, Y.mid, w, h, tall, 28, C.on, inside ? 1 : 0.35, 4); wires(Y.top + 100, Y.mid + 10);
    if (within && inside) { const bad = loop === 1 && verdict; pulse(x, Y.mid + tall * (1 - up), w, h, bad ? C.fail : '#f0ffd9', 1); }
    stack(x, Y.top, w, h, 42, 8, topLit > 0 ? C.on : C.steel, topLit);
    if (t > out && t < out + 0.7) pulse(x, Y.top + 42 - 42 * ease((t - out - 0.1) / 0.6), w, h, '#f0ffd9', 1);

    // the way back: from the top of the ledger round to its first step
    const L = 538, a = Y.mid - 34, b = Y.mid + tall + 28, r = 26, path = [[x - 112, a], [L + r, a]];
    for (let i = 1; i <= 8; i++) path.push([L + r - r * Math.sin(i * Math.PI / 16), a + r - r * Math.cos(i * Math.PI / 16)]);
    for (let i = 0; i <= 8; i++) path.push([L + r - r * Math.cos(i * Math.PI / 16), b - r + r * Math.sin(i * Math.PI / 16)]);
    path.push([x - 136, b]);
    const hot = t > back && t < two; line(path, alpha(C.on, hot ? 1 : 0.65), 3, hot ? 12 : 0); line([[x - 150, b - 10], [x - 136, b], [x - 150, b + 10]], alpha(C.on, hot ? 1 : 0.65), 3); dot(path[0][0], path[0][1], 4, C.on, 0);
    if (hot) { const len = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1])), all = len.reduce((p, q) => p + q); let d = ease((t - back) / (two - back)) * all, i = 0; while (i < len.length - 1 && d > len[i]) d -= len[i++]; const k = d / len[i]; dot(path[i][0] + (path[i + 1][0] - path[i][0]) * k, path[i][1] + (path[i + 1][1] - path[i][1]) * k, 8, '#f0ffd9', 26); }

    const label = (y, big, small, on) => { dot(x + w + 18, y - 6, 3.5, on ? C.on : C.soft, 0); line([[x + w + 18, y - 6], [x + w + 52, y - 6]], alpha(on ? C.on : C.soft, 0.7), 1.5); text(big, x + w + 64, y, 24, { w: 600, fill: on ? C.on : C.ink }); if (small) text(small, x + w + 64, y + 26, 18, { fill: C.soft }); };
    label(Y.top + 24, 'Proven work', 'graded and passed', topLit > 0.5); label(Y.low + 24, 'Goal', 'you set it', t < one);
    STEPS.forEach(([s], i) => label(Y.mid + tall - 11 - i * 38, s, '', within && inside && step === i));
  }

  if (scene === 1) {
    const s = t - from, pts = [[0, 40 / 3, 'No practices'], [1, 14, 'First list'], [2, 47 / 3, 'Refined list']], X = (i) => 640 + i * 255, Yv = (v) => 560 - (v - 12) * 105;
    const go = span(s, 0.9, 1.7) + span(s, 2.0, 2.8), at = s < 1.7 ? 0 : s < 2.8 ? 1 : 2;
    head('Better practices', 'Harder checks passed, on average.', 'The scale starts at 12.');
    const mm = text(pts[at][1].toFixed(1), 74, 482, 82, { w: 800, fill: C.on, gap: -2 }); text('of 16', 90 + mm, 480, 26, { w: 600 });
    count('Practices, round by round', at + 1, 3);
    for (let v = 12; v <= 16; v++) { line([[600, Yv(v)], [1200, Yv(v)]], v === 12 ? '#6b6b6b' : C.dim, 1.2); text(String(v), 584, Yv(v) + 7, 20, { fill: C.soft, align: 'right' }); }
    const val = (g) => { const i = Math.min(1, Math.floor(g)); return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * (g - i); }, tip = [X(go), Yv(val(go))], way = [...pts.filter((p) => p[0] < go || p[0] === 0).map((p) => [X(p[0]), Yv(p[1])]), tip];
    const f = c.createLinearGradient(0, Yv(16), 0, Yv(12)); f.addColorStop(0, alpha(C.on, 0.28)); f.addColorStop(1, alpha(C.on, 0)); shape([...way, [tip[0], Yv(12)], [X(0), Yv(12)]], f); line(way, C.on, 5);
    pts.forEach(([i, v, n]) => { text(n, X(i), 594, 20, { w: 600, align: 'center', fill: go >= i ? C.ink : C.soft }); if (go >= i) { dot(X(i), Yv(v), 7, C.on, 0); text(v.toFixed(1), X(i), Yv(v) - 22, 25, { w: 800, align: 'center' }); } });
    dot(...tip, 11, C.on, 26); dot(...tip, 4.5, '#fff', 0); NOTE.forEach((n, i) => text(n, 600, 646 + i * 24, 17, { fill: C.soft }));
  }

  if (scene === 2) {
    const s = t - from, shown = Math.floor(span(s, 0.4, 2.6) * 9 + 0.001), w = 56, h = 28;
    head('Charged twice?', 'Builds that took the money twice', 'when a request was repeated');
    const m2 = text(shown > 3 ? '0' : String(Math.min(2, shown)), 74, 482, 82, { w: 800, fill: shown > 3 ? C.on : C.fail, gap: -2 }); text(shown > 3 ? 'of 6, with practices' : 'of 3, without practices', 90 + m2, 480, 26, { w: 600 });
    count('Builds checked', shown, 9);
    const row = (y, title, n, first, bad) => { text(title, 640, y - 62, 24, { w: 600 }); for (let i = 0; i < n; i++) { const seen = shown > first + i, wrong = i < bad; stack(696 + (i % 3) * 196, y + Math.floor(i / 3) * 118, w, h, 26, 5, !seen ? '#5a6169' : wrong ? C.fail : C.on, seen ? 1 : 0); if (seen) text(wrong ? 'twice' : 'once', 696 + (i % 3) * 196 + w + 12, y + Math.floor(i / 3) * 118 + 18, 18, { w: 600, fill: wrong ? C.fail : C.soft }); } };
    row(180, 'Without practices', 3, 0, 2); row(382, 'With practices', 6, 3, 0); NOTE.forEach((n, i) => text(n, 640, 640 + i * 24, 17, { fill: C.soft }));
  }
  c.restore();
}
globalThis.LedgerLoop = { draw, LENGTH };
})();
