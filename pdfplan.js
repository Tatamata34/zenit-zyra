/* Zenit Rezidence · plani i banesës në PDF (Faza 2, Claude 19.12)
   Një sistem i vetëm për dy variante:  'std'  = Standard, 1 faqe A4 portret
                                         'prem' = Premium, 2 faqe A4 (kopertinë + plan teknik)
   Gjeometria vjen drejtpërdrejt nga planet e katit (muret, dritaret, dyert, dhomat, mobiljet e IFC-së / të modelit),
   pa deformim dhe pa fqinjët: vizatohet vetëm banesa. Pamja 3D është render fizik (Blender Cycles) i së njëjtës banesë.
   Moduli nuk lexon asgjë vetë: app.js i jep të dhënat (D) dhe jsPDF. Funksionon edhe në Node (për prova). */

const NAVY = [11, 20, 36], INK = [21, 27, 38], MUTE = [93, 101, 115], LINE = [227, 221, 211], ROSE = [180, 125, 113], ROSE2 = [231, 200, 190], IVORY = [245, 242, 236];
const FILL = { L: [244, 237, 226], G: [233, 239, 231], BA: [226, 237, 244], D: [236, 236, 236], K: [244, 237, 226] };
const Z_PATH = [[2, 1], [33, 1], [33, 7.5], [12.2, 33.5], [34, 33.5], [34, 40], [0, 40], [0, 33.5], [20.8, 7.5], [2, 7.5]];

const fmt = (v, d = 2, dec = ',') => v.toFixed(d).replace('.', dec);

function fonts(doc, F) {
  const add = (file, name, style) => { doc.addFileToVFS(file, F[file]); doc.addFont(file, name, style); };
  add('Manrope-Medium.ttf', 'Manrope', 'normal'); add('Manrope-Bold.ttf', 'Manrope', 'bold');
  add('Manrope-ExtraBold.ttf', 'ManropeXB', 'normal'); add('Cormorant-SemiBold.ttf', 'Cormorant', 'normal');
}
const font = (doc, f, size, col) => { if (f === 'xb') doc.setFont('ManropeXB', 'normal'); else if (f === 'serif') doc.setFont('Cormorant', 'normal'); else doc.setFont('Manrope', f === 'b' ? 'bold' : 'normal'); doc.setFontSize(size); if (col) doc.setTextColor(...col); };

// text with a raised ² (the fonts have the glyph; this keeps the old look of m² in every place)
function txt(doc, s, x, y, o = {}) { doc.text(Array.isArray(s) ? s : String(s), x, y, o); }

function logo(doc, x, y, h, col, withName = true) {
  const k = h / 41; doc.setFillColor(...col);
  doc.lines(Z_PATH.slice(1).map((p, i) => [(p[0] - Z_PATH[i][0]) * k, (p[1] - Z_PATH[i][1]) * k]), x + Z_PATH[0][0] * k, y + Z_PATH[0][1] * k, [1, 1], 'F', true);
  if (!withName) return;
  font(doc, 'xb', h * 1.62, col); doc.setCharSpace(0.05 * h);
  txt(doc, 'ENIT REZIDENCE', x + 36 * k, y + 28.5 * k);
  doc.setCharSpace(0);
  doc.setDrawColor(...col); doc.setLineWidth(h * 0.075); doc.line(x + 36 * k, y + 37 * k, x + 211 * k, y + 37 * k);
}

/* ---------- the plan of one apartment, to scale ---------- */
function unitFrame(D) {
  const P = D.P, pu = D.pu, rooms = P.rooms.filter((r) => r.u === pu);
  const out = (P.outdoor || []).filter((o) => o.u === pu);
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  const grow = (r) => { x0 = Math.min(x0, r[0]); z0 = Math.min(z0, r[1]); x1 = Math.max(x1, r[0] + r[2]); z1 = Math.max(z1, r[1] + r[3]); };
  rooms.forEach((r) => r.rects.forEach(grow)); out.forEach((o) => grow(o.r));
  return { rooms, out, bb: [x0 - 0.35, z0 - 0.35, x1 + 0.35, z1 + 0.35] };
}
function clipR(r, bb) { const a = Math.max(r[0], bb[0]), b = Math.max(r[1], bb[1]), c = Math.min(r[0] + r[2], bb[2]), d = Math.min(r[1] + r[3], bb[3]); return c > a && d > b ? [a, b, c - a, d - b] : null; }
function chain(rooms, axis, side) {
  // rooms touching one outer side; their inner widths and the walls between them, all from the plan (no rounding until printed)
  const lo = axis === 'x' ? 0 : 1, sz = axis === 'x' ? 2 : 3, ot = axis === 'x' ? 1 : 0, os = axis === 'x' ? 3 : 2;
  const R = rooms.filter((r) => r.t !== 'C' && r.dr);
  if (!R.length) return { segs: [], cover: 0 };
  const edge = side < 0 ? Math.min(...R.map((r) => r.dr[ot])) : Math.max(...R.map((r) => r.dr[ot] + r.dr[os]));
  const near = R.filter((r) => Math.abs((side < 0 ? r.dr[ot] : r.dr[ot] + r.dr[os]) - edge) < 1.3).map((r) => [r.dr[lo], r.dr[lo] + r.dr[sz]]).sort((a, b) => a[0] - b[0]);
  const segs = []; for (const s of near) { const l = segs[segs.length - 1]; if (l && s[0] < l[1] - 0.05) { if (s[1] - s[0] > l[1] - l[0]) segs[segs.length - 1] = s; continue; } segs.push(s); }
  return { segs, cover: segs.reduce((a, s) => a + s[1] - s[0], 0) };
}
function drawPlan(doc, D, X, Y, W, H, opt = {}) {
  const P = D.P, pu = D.pu, { rooms, out, bb } = unitFrame(D);
  const pad = opt.dims ? 11 : 2, bw = bb[2] - bb[0], bh = bb[3] - bb[1];
  const s = Math.min((W - pad * 2) / bw, (H - pad * 2 - 6) / bh);   // mm per m
  const ox = X + (W - bw * s) / 2, oy = Y + pad + (H - pad * 2 - 6 - bh * s) / 2;
  const px = (x) => ox + (x - bb[0]) * s, py = (z) => oy + (z - bb[1]) * s;
  const R = (r, style) => doc.rect(px(r[0]), py(r[1]), r[2] * s, r[3] * s, style);
  // balcony / terrace: light hatch
  for (const o of out) {
    doc.setFillColor(248, 247, 244); R(o.r, 'F');
    doc.saveGraphicsState(); doc.rect(px(o.r[0]), py(o.r[1]), o.r[2] * s, o.r[3] * s, null); doc.clip(); doc.discardPath();
    doc.setDrawColor(205, 210, 217); doc.setLineWidth(0.15);
    const a = px(o.r[0]), b = py(o.r[1]), w = o.r[2] * s, h = o.r[3] * s;
    for (let t = -h; t < w; t += 1.6) doc.line(a + t, b + h, a + t + h, b);
    doc.restoreGraphicsState();
  }
  for (const r of rooms) { if (r.t === 'C') continue; doc.setFillColor(...(FILL[r.t] || [242, 242, 242])); r.rects.forEach((q) => R([q[0] - 0.01, q[1] - 0.01, q[2] + 0.02, q[3] + 0.02], 'F')); }
  // furniture (the same pieces as the 3D model)
  doc.setLineWidth(0.18);
  for (const f of (P.furn || []).filter((q) => q.u === pu)) {
    const [x, z, w, d] = f.r, a = px(x), b = py(z), fw = w * s, fh = d * s, side = f.side || 0;
    doc.setDrawColor(125, 135, 150); doc.setFillColor(255, 255, 255);
    if (f.k === 'bed') {
      doc.roundedRect(a, b, fw, fh, 0.6, 0.6, 'FD'); doc.setFillColor(243, 244, 246); doc.setDrawColor(154, 163, 176);
      const pl = 0.32 * s;
      if (side === 1 || side === 3) { const xx = side === 3 ? a + 0.5 : a + fw - pl - 0.5; for (let i = 0; i < 2; i++) doc.roundedRect(xx, b + 0.6 + i * (fh - 1.2) / 2, pl, (fh - 2) / 2, 0.4, 0.4, 'FD'); }
      else { const yy = side === 0 ? b + 0.5 : b + fh - pl - 0.5; for (let i = 0; i < 2; i++) doc.roundedRect(a + 0.6 + i * (fw - 1.2) / 2, yy, (fw - 2) / 2, pl, 0.4, 0.4, 'FD'); }
    } else if (f.k === 'sofa') { doc.setFillColor(238, 240, 243); doc.roundedRect(a, b, fw, fh, 0.9, 0.9, 'FD'); doc.setFillColor(255, 255, 255); doc.setDrawColor(179, 186, 197); doc.roundedRect(a + 0.7, b + 0.7, fw - 1.4, fh - 1.4, 0.6, 0.6, 'FD'); }
    else if (f.k === 'table' || f.k === 'ctable') { doc.setFillColor(251, 248, 243); doc.setDrawColor(138, 127, 112); doc.roundedRect(a, b, fw, fh, f.k === 'table' ? 0.5 : 1.1, f.k === 'table' ? 0.5 : 1.1, 'FD'); }
    else if (f.k === 'chair') doc.roundedRect(a + 0.15, b + 0.15, fw - 0.3, fh - 0.3, 0.6, 0.6, 'FD');
    else if (f.k === 'counter') {
      doc.rect(a, b, fw, fh, 'FD'); doc.setDrawColor(195, 201, 210);
      for (let i = 1; i < Math.floor(w / 0.6); i++) { const vx = w > d ? a + i * 0.6 * s : a, vy = w > d ? b : b + i * 0.6 * s; doc.line(vx, vy, w > d ? vx : vx + fw, w > d ? vy + fh : vy); }
      doc.setDrawColor(139, 151, 166); doc.setFillColor(238, 243, 247);
      if (w > d) doc.roundedRect(a + fw * 0.62, b + fh * 0.18, 0.5 * s, fh * 0.64, 0.5, 0.5, 'FD'); else doc.roundedRect(a + fw * 0.18, b + fh * 0.62, fw * 0.64, 0.5 * s, 0.5, 0.5, 'FD');
      const hx = w > d ? a + fw * 0.25 : a + fw / 2, hy = w > d ? b + fh / 2 : b + fh * 0.25;
      for (let i = 0; i < 4; i++) doc.circle(hx + (w > d ? (i % 2) * 2 - 1 : (i % 2) * 2 - 1), hy + (Math.floor(i / 2) * 2 - 1), 0.7, 'S');
    } else if (f.k === 'tv') { doc.setFillColor(77, 85, 98); doc.rect(a + fw * 0.55, b, fw * 0.3, fh, 'F'); }
    else if (f.k === 'wc') {
      if (w > 0.33 || d > 0.33) { doc.roundedRect(a, b, fw, fh, 0.6, 0.6, 'FD'); doc.ellipse(a + fw / 2, b + fh / 2, fw * 0.32, fh * 0.32, 'S'); }
      else { doc.roundedRect(a, b, fw, fh, 0.7, 0.7, 'FD'); doc.circle(a + fw / 2, b + fh / 2, Math.min(fw, fh) * 0.26, 'S'); }
    } else doc.roundedRect(a, b, fw, fh, 0.4, 0.4, 'FD');
  }
  // walls, windows, doors (clipped to the apartment: nothing of the neighbours)
  doc.setFillColor(31, 39, 51);
  for (const w of P.walls) { const c = clipR(w, bb); if (c) R(c, 'F'); }
  doc.setLineWidth(0.15);
  for (const w of P.windows) {
    const c = clipR(w, bb); if (!c) continue;
    doc.setFillColor(255, 255, 255); doc.setDrawColor(31, 39, 51); R(c, 'FD');
    doc.setDrawColor(91, 139, 184); doc.setLineWidth(0.3);
    if (c[2] > c[3]) doc.line(px(c[0]), py(c[1] + c[3] / 2), px(c[0] + c[2]), py(c[1] + c[3] / 2)); else doc.line(px(c[0] + c[2] / 2), py(c[1]), px(c[0] + c[2] / 2), py(c[1] + c[3]));
    doc.setLineWidth(0.15);
  }
  for (const dr of (P.doors || []).filter((q) => q.u === pu)) {
    const [x, z, w, d] = dr.r; doc.setFillColor(255, 255, 255); R(dr.r, 'F');
    const L = (dr.w || 0.9) * s; doc.setDrawColor(86, 96, 110); doc.setLineWidth(0.3);
    let hx, hy, lx, ly, ax, ay;   // hinge, open leaf end, closed leaf end
    if (dr.hz) { hx = dr.hinge < 0 ? px(x) : px(x + w); hy = dr.swing > 0 ? py(z + d) : py(z); lx = hx; ly = hy + (dr.swing > 0 ? L : -L); ax = hx + (dr.hinge < 0 ? L : -L); ay = hy; }
    else { hy = dr.hinge < 0 ? py(z) : py(z + d); hx = dr.swing > 0 ? px(x + w) : px(x); ly = hy; lx = hx + (dr.swing > 0 ? L : -L); ax = hx; ay = hy + (dr.hinge < 0 ? L : -L); }
    doc.line(hx, hy, lx, ly);
    const k = 0.5523, va = [ax - hx, ay - hy], vl = [lx - hx, ly - hy];   // quarter circle from the open leaf to the closed position
    doc.setLineWidth(0.15); doc.setDrawColor(154, 163, 176); doc.setLineDashPattern([0.8, 0.8], 0);
    doc.lines([[va[0] * k, va[1] * k, ax + vl[0] * k - lx, ay + vl[1] * k - ly, ax - lx, ay - ly]], lx, ly, [1, 1], 'S');
    doc.setLineDashPattern([], 0);
  }
  // room names, areas and inner sizes (a × b only where the room really is a rectangle)
  const G = rooms.filter((r) => r.t === 'G').sort((a, b) => b.area - a.area);
  // Faza 3: each label sits inside the room's own largest part, wraps when the room is narrow and never covers another label
  const placed = [], hit = (q) => placed.reduce((m, p) => m + Math.max(0, Math.min(q[2], p[2]) - Math.max(q[0], p[0])) * Math.max(0, Math.min(q[3], p[3]) - Math.max(q[1], p[1])), 0);
  const split2 = (t) => { const i = t.lastIndexOf(', ') > 0 ? t.lastIndexOf(', ') + 1 : -1; if (i > 0) return [t.slice(0, i), t.slice(i + 1)]; const ws = t.split(' '); if (ws.length < 2) return [t]; const h = Math.ceil(ws.length / 2); return [ws.slice(0, h).join(' '), ws.slice(h).join(' ')]; };
  for (const r of rooms.filter((q) => q.t !== 'C').sort((p, q) => q.area - p.area)) {
    const [dx, dz, dw, dd] = r.dr || r.rects[0], rect = r.dr && Math.abs(dw * dd - r.area) / r.area < 0.04;
    const big = r.rects.slice().sort((p, q) => q[2] * q[3] - p[2] * p[3]), q0 = rect ? [dx, dz, dw, dd] : big[0];
    const fn = r.t === 'BA' ? 6.6 : 7.4, name = D.roomName(r), sz = rect ? fmt(dw) + ' × ' + fmt(dd) + ' m' : '';
    const room = q0[2] * s - 2;
    font(doc, 'b', fn); const wn = doc.getTextWidth(name); font(doc, 'n', 6.4); const wl = doc.getTextWidth(fmt(r.area) + ' m²' + (sz ? '  ·  ' + sz : ''));
    let L;
    if (Math.max(wn, wl) + 4 <= room) L = [[name, 'b', fn], [fmt(r.area) + ' m²' + (sz ? '  ·  ' + sz : ''), 'n', 6.4]];
    else L = [...split2(name).map((t) => [t, 'b', fn]), [fmt(r.area) + ' m²', 'n', 6.4], ...(sz ? [[sz, 'n', 6]] : [])];
    const ws = L.map(([t, f, z]) => { font(doc, f, z); return doc.getTextWidth(t); }), bw = Math.max(...ws) + 4, bh = L.length * 3.3 + 1.8;
    const cand = [];
    for (const q of (rect ? [q0] : big)) for (const [fx, fz] of [[0.5, r.t === 'L' ? 0.42 : 0.5], [0.5, 0.3], [0.5, 0.7], [0.32, 0.5], [0.68, 0.5], [0.5, 0.18], [0.5, 0.82]]) cand.push([px(q[0] + q[2] * fx), py(q[1] + q[3] * fz)]);
    let best = cand[0], bs = Infinity;
    for (const [cx, cy] of cand) { const v = hit([cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2]); if (v < bs - 1e-6) { bs = v; best = [cx, cy]; } if (v === 0) break; }
    const [cx, cy] = best, top = cy - bh / 2;
    placed.push([cx - bw / 2 - 0.6, top - 0.6, cx + bw / 2 + 0.6, top + bh + 0.6]);
    doc.setFillColor(255, 255, 255); doc.setGState(new doc.GState({ opacity: 0.88 })); doc.roundedRect(cx - bw / 2, top, bw, bh, 1.4, 1.4, 'F'); doc.setGState(new doc.GState({ opacity: 1 }));
    L.forEach(([t, f, z], i) => { font(doc, f, z, f === 'b' ? INK : [90, 100, 116]); txt(doc, t, cx, top + 3.6 + i * 3.3, { align: 'center' }); });
  }
  if (out.length) {
    const o = out.reduce((a, b) => (a.r[2] * a.r[3] > b.r[2] * b.r[3] ? a : b)), area = out.reduce((a, q) => a + q.r[2] * q.r[3], 0);
    font(doc, 'b', 7, INK); txt(doc, D.t.outdoorName(out) + ' ' + fmt(area, 1) + ' m²', px(o.r[0] + o.r[2] / 2), py(o.r[1] + o.r[3] / 2) + 1, { align: 'center' });
  }
  if (opt.dims) {
    // dimension chains: inner widths of the rooms along one side and the walls between them, then the total
    const hz = [chain(rooms, 'x', 1), chain(rooms, 'x', -1)].sort((a, b) => b.cover - a.cover)[0];
    const vt = [chain(rooms, 'z', -1), chain(rooms, 'z', 1)].sort((a, b) => b.cover - a.cover)[0];
    doc.setDrawColor(...ROSE); doc.setTextColor(155, 74, 62); doc.setLineWidth(0.2);
    const tick = (x, y) => { doc.setLineWidth(0.35); doc.line(x - 0.8, y + 0.8, x + 0.8, y - 0.8); doc.setLineWidth(0.2); };
    const dimH = (a, b, y, lab, small) => { doc.line(px(a), y, px(b), y); tick(px(a), y); tick(px(b), y); doc.line(px(a), y - 1.4, px(a), y + 1.4); doc.line(px(b), y - 1.4, px(b), y + 1.4); font(doc, small ? 'n' : 'b', small ? 5 : 6.4, [155, 74, 62]); if ((b - a) * s > doc.getTextWidth(lab) + 1) txt(doc, lab, (px(a) + px(b)) / 2, y - 0.9, { align: 'center' }); };
    const dimV = (a, b, x, lab, small) => { doc.line(x, py(a), x, py(b)); tick(x, py(a)); tick(x, py(b)); doc.line(x - 1.4, py(a), x + 1.4, py(a)); doc.line(x - 1.4, py(b), x + 1.4, py(b)); font(doc, small ? 'n' : 'b', small ? 5 : 6.4, [155, 74, 62]); if ((b - a) * s > doc.getTextWidth(lab) + 1) txt(doc, lab, x - 0.9, (py(a) + py(b)) / 2, { align: 'center', angle: 90 }); };
    const yA = oy - 5, xA = ox - 5;
    if (hz.segs.length) {
      hz.segs.forEach((g, i) => { dimH(g[0], g[1], yA, fmt(g[1] - g[0])); const n = hz.segs[i + 1]; if (n && n[0] - g[1] > 0.04) dimH(g[1], n[0], yA, fmt(n[0] - g[1]), true); });
      if (hz.segs.length > 1) { const a = hz.segs[0][0], b = hz.segs[hz.segs.length - 1][1]; dimH(a, b, yA - 4.6, fmt(b - a) + ' m'); }
    }
    if (vt.segs.length) {
      vt.segs.forEach((g, i) => { dimV(g[0], g[1], xA, fmt(g[1] - g[0])); const n = vt.segs[i + 1]; if (n && n[0] - g[1] > 0.04) dimV(g[1], n[0], xA, fmt(n[0] - g[1]), true); });
      if (vt.segs.length > 1) { const a = vt.segs[0][0], b = vt.segs[vt.segs.length - 1][1]; dimV(a, b, xA - 4.6, fmt(b - a) + ' m'); }
    }
  }
  // scale bar and north (the model's own north)
  const sy = Math.min(Y + H - 2.5, oy + bh * s + 5), sx = ox;
  doc.setDrawColor(...INK); doc.setLineWidth(0.35); doc.line(sx, sy, sx + 5 * s, sy); doc.setLineWidth(0.2);
  for (let i = 0; i <= 5; i++) doc.line(sx + i * s, sy - (i % 5 ? 0.8 : 1.4), sx + i * s, sy + (i % 5 ? 0.8 : 1.4));
  font(doc, 'b', 6.2, INK); txt(doc, '0', sx, sy + 3.6, { align: 'center' }); txt(doc, '5 m', sx + 5 * s, sy + 3.6, { align: 'center' });
  const [nx, nz] = D.north, cxn = ox + bw * s - 4, cyn = sy - 0.5, r = 3.2;
  doc.setDrawColor(...INK); doc.setLineWidth(0.25); doc.circle(cxn, cyn, r, 'S');
  doc.setFillColor(...ROSE); doc.triangle(cxn + nx * r * 0.95, cyn + nz * r * 0.95, cxn - nz * 1.1, cyn + nx * 1.1, cxn + nz * 1.1, cyn - nx * 1.1, 'F');
  font(doc, 'b', 6, INK); txt(doc, D.t.north, cxn + nx * (r + 2.4), cyn + nz * (r + 2.4) + 1, { align: 'center' });
  return s;
}

/* ---------- where it is: the floor and the building ---------- */
function keyPlan(doc, D, X, Y, W, H, dark) {
  const P = D.P; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const w of P.walls) { x0 = Math.min(x0, w[0]); z0 = Math.min(z0, w[1]); x1 = Math.max(x1, w[0] + w[2]); z1 = Math.max(z1, w[1] + w[3]); }
  const s = Math.min(W / (x1 - x0), H / (z1 - z0)), ox = X + (W - (x1 - x0) * s) / 2, oy = Y + (H - (z1 - z0) * s) / 2;
  for (const r of P.rooms) { doc.setFillColor(...(r.u === D.pu ? ROSE : r.u === 'core' ? (dark ? [70, 84, 104] : [207, 213, 221]) : (dark ? [36, 50, 72] : [232, 235, 239]))); r.rects.forEach((q) => doc.rect(ox + (q[0] - x0) * s, oy + (q[1] - z0) * s, q[2] * s + 0.05, q[3] * s + 0.05, 'F')); }
  doc.setFillColor(...(dark ? [150, 165, 186] : [74, 85, 102]));
  for (const w of P.walls) doc.rect(ox + (w[0] - x0) * s, oy + (w[1] - z0) * s, Math.max(w[2] * s, 0.12), Math.max(w[3] * s, 0.12), 'F');
}
function elevation(doc, D, X, Y, W, H, dark) {
  const F = D.floors, n = F.length, rh = Math.min(4.2, H / n), gap = rh * 0.22;
  F.forEach((f, i) => {
    const on = f.id === D.floorId, y = Y + i * rh;
    doc.setFillColor(...(on ? ROSE : dark ? [36, 50, 72] : [227, 231, 236])); doc.roundedRect(X, y, W * 0.42, rh - gap, 0.4, 0.4, 'F');
    font(doc, on ? 'b' : 'n', 5.6, on ? (dark ? ROSE2 : [155, 74, 62]) : dark ? [160, 174, 194] : MUTE); txt(doc, f.name, X + W * 0.42 + 2, y + rh - gap - 0.6);
  });
}
function qrSlot(doc, D, X, Y, S, dark) {
  doc.setDrawColor(...(dark ? [120, 136, 160] : [190, 196, 205])); doc.setLineWidth(0.3); doc.setLineDashPattern([1.2, 1], 0); doc.roundedRect(X, Y, S, S, 2, 2, 'S'); doc.setLineDashPattern([], 0);
  font(doc, 'b', 5.6, dark ? [200, 210, 224] : MUTE); const L = doc.splitTextToSize(D.t.qrWait, S - 4); txt(doc, L, X + S / 2, Y + S / 2 - (L.length - 1) * 1.1 + 0.8, { align: 'center', lineHeightFactor: 1.15 });
}
function footer(doc, D, Y, dark) {
  const c = dark ? [200, 210, 224] : INK;
  doc.setDrawColor(...ROSE); doc.setLineWidth(0.5); doc.line(14, Y, 196, Y);
  font(doc, 'b', 7.6, c); txt(doc, D.t.contact, 14, Y + 5.5);
  font(doc, 'n', 7.6, c); txt(doc, D.contact, 14 + doc.getTextWidth(D.t.contact) + 4, Y + 5.5);
  font(doc, 'n', 6.4, dark ? [150, 165, 186] : MUTE); txt(doc, D.t.company + '  ·  ' + D.date, 196, Y + 5.5, { align: 'right' });
  font(doc, 'n', 5.8, dark ? [150, 165, 186] : [138, 147, 161]); txt(doc, doc.splitTextToSize(D.t.note, 182), 14, Y + 10.5);
}
function areasTable(doc, D, X, Y, W) {
  const rows = D.areaRows; let y = Y;
  const row = (a, b, bold, top) => {
    if (top) { doc.setDrawColor(...INK); doc.setLineWidth(0.35); doc.line(X, y - 3.6, X + W, y - 3.6); }
    font(doc, bold ? 'b' : 'n', 7.6, INK); txt(doc, a, X, y); txt(doc, b, X + W, y, { align: 'right' });
    if (!top) { doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.line(X, y + 1.8, X + W, y + 1.8); }
    y += 6.2;
  };
  rows.rooms.forEach((r) => row(r[0], r[1]));
  y += 1; row(D.t.net, rows.net, true, true); row(rows.outName, rows.out); row(D.t.listArea, rows.list, true);
  return y;
}
function head(doc, D, X, Y, kicker) { font(doc, 'b', 6.6, [155, 74, 62]); doc.setCharSpace(0.4); txt(doc, kicker.toUpperCase(), X, Y); doc.setCharSpace(0); }

/* ---------- the two layouts ---------- */
function pageStd(doc, D) {
  doc.setFillColor(...NAVY); doc.rect(0, 0, 210, 22, 'F');
  logo(doc, 14, 6.5, 9, IVORY); font(doc, 'b', 7.2, [200, 210, 224]); doc.setCharSpace(0.5); txt(doc, D.t.place.toUpperCase(), 196, 13, { align: 'right' }); doc.setCharSpace(0);
  font(doc, 'serif', 30, INK); txt(doc, D.name, 14, 38);
  font(doc, 'n', 9, MUTE); txt(doc, D.sub, 14, 45);
  if (D.status) { font(doc, 'b', 7, D.status.col); const w = doc.getTextWidth(D.status.label) + 9; doc.setFillColor(...D.status.bg); doc.roundedRect(196 - w, 33, w, 6.4, 3.2, 3.2, 'F'); doc.setFillColor(...D.status.col); doc.circle(196 - w + 3.4, 36.2, 0.9, 'F'); txt(doc, D.status.label, 196 - w + 5.4, 37.3); }
  drawPlan(doc, D, 10, 50, 190, 142, { dims: true });
  const y0 = 200;
  head(doc, D, 14, y0, D.t.view3d);
  if (D.iso) { let w = 66, h = w / D.iso.ar; if (h > 56) { h = 56; w = h * D.iso.ar; } doc.addImage(D.iso.light, 'JPEG', 14 + (66 - w) / 2, y0 + 3, w, h, 'isoL', 'MEDIUM'); }
  else if (D.photo) doc.addImage(D.photo.data, 'JPEG', 14, y0 + 3, 64, 64 / D.photo.ar, 'ph', 'MEDIUM');
  head(doc, D, 86, y0, D.t.areas); areasTable(doc, D, 86, y0 + 7, 62);
  head(doc, D, 156, y0, D.t.where);
  keyPlan(doc, D, 156, y0 + 3, 40, 19, false); elevation(doc, D, 156, y0 + 26, 22, 44, false);
  qrSlot(doc, D, 178, y0 + 27, 18, false);
  footer(doc, D, 272, false);
}
function pagesPrem(doc, D) {
  // 1 · cover
  doc.setFillColor(...NAVY); doc.rect(0, 0, 210, 297, 'F');
  if (D.iso) { const ar = D.iso.ar, H = 186, W = Math.max(210, H * ar); doc.addImage(D.iso.dark, 'JPEG', (210 - W) / 2, 18, W, W / ar, 'isoD', 'SLOW'); }
  else if (D.photo) { const W = 210, H = W / D.photo.ar; doc.addImage(D.photo.data, 'JPEG', 0, 0, W, H, 'ph', 'MEDIUM'); }
  logo(doc, 16, 14, 10, IVORY); font(doc, 'b', 6.8, [200, 210, 224]); doc.setCharSpace(0.6); txt(doc, D.t.place.toUpperCase(), 16, 31); doc.setCharSpace(0);
  const yT = 212;
  font(doc, 'b', 7.4, ROSE2); doc.setCharSpace(0.6); txt(doc, D.kicker.toUpperCase(), 16, yT); doc.setCharSpace(0);
  font(doc, 'serif', 46, IVORY); txt(doc, D.name, 15, yT + 17);
  let sx = 16; for (const st of D.stats) { font(doc, 'serif', 22, IVORY); txt(doc, st[0], sx, yT + 32); font(doc, 'b', 6, [160, 174, 194]); doc.setCharSpace(0.3); txt(doc, st[1].toUpperCase(), sx, yT + 37); doc.setCharSpace(0); sx += Math.max(26, doc.getTextWidth(st[1].toUpperCase()) + 10); }
  font(doc, 'n', 8.2, [201, 211, 224]); txt(doc, doc.splitTextToSize(D.desc, 112), 16, yT + 46);
  doc.setFillColor(255, 255, 255); doc.roundedRect(132, yT + 24, 34, 20, 1.6, 1.6, 'F'); keyPlan(doc, D, 133.5, yT + 25.5, 31, 17, false);
  elevation(doc, D, 170, yT + 22, 26, 40, true);
  qrSlot(doc, D, 132, yT + 48, 20, true);
  doc.setDrawColor(52, 66, 88); doc.setLineWidth(0.3); doc.line(16, 284, 194, 284);
  font(doc, 'n', 7, [160, 174, 194]); txt(doc, D.contact, 16, 289.5); txt(doc, D.t.company, 194, 289.5, { align: 'right' });
  // 2 · the technical plan
  doc.addPage('a4', 'portrait');
  doc.setFillColor(...NAVY); doc.rect(0, 0, 210, 16, 'F'); logo(doc, 14, 4.5, 7, IVORY);
  font(doc, 'b', 7, [200, 210, 224]); doc.setCharSpace(0.4); txt(doc, (D.name + '  ·  ' + D.floorName + '  ·  ' + D.t.techPlan).toUpperCase(), 196, 9.6, { align: 'right' }); doc.setCharSpace(0);
  drawPlan(doc, D, 10, 22, 190, 168, { dims: true });
  const y0 = 200;
  head(doc, D, 14, y0, D.t.roomList); areasTable(doc, D, 14, y0 + 7, 96);
  head(doc, D, 124, y0, D.t.data); let y = y0 + 7;
  for (const r of D.facts) { font(doc, 'n', 7.6, MUTE); txt(doc, r[0], 124, y); font(doc, 'b', 7.6, r[2] || INK); txt(doc, r[1], 196, y, { align: 'right' }); doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.line(124, y + 1.8, 196, y + 1.8); y += 6.2; }
  footer(doc, D, 272, false);
  font(doc, 'n', 5.8, [138, 147, 161]); txt(doc, '2 / 2', 196, 292, { align: 'right' });
}

export function buildUnitPdf(jsPDF, D, variant) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  fonts(doc, D.fonts);
  doc.setProperties({ title: 'Zenit Rezidence · ' + D.name, subject: D.sub, creator: 'Zenit Rezidence', author: 'Zenit Construction Sh.p.k' });
  if (variant === 'prem') pagesPrem(doc, D); else pageStd(doc, D);
  return doc;
}
