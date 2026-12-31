/* Grafema — geometría del mapa de ideas, compartida entre la pantalla y el PDF para que se vean igual. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GrafemaMapGeom = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SIZES = { s: { w: 136, h: 44 }, m: { w: 176, h: 56 }, l: { w: 248, h: 92 } };
  const dims = (n) => SIZES[n.size] || SIZES.m;
  const center = (n) => { const d = dims(n); return [n.x + d.w / 2, n.y + d.h / 2]; };
  const r1 = (v) => Math.round(v * 10) / 10;

  // Curva de a hacia b: sale por el lado que mira al otro nodo. `off` separa las conexiones que comparten los mismos nodos.
  function route(a, b, off) {
    const da = dims(a), db = dims(b), [ax, ay] = center(a), [bx, by] = center(b);
    const dx = bx - ax, dy = by - ay;
    const horizontal = Math.abs(dx) / (da.w + db.w) >= Math.abs(dy) / (da.h + db.h);
    const slide = (half) => Math.max(8 - half, Math.min(half - 8, off || 0));
    let p0, p3, c1, c2;
    if (horizontal) {
      const s = dx >= 0 ? 1 : -1;
      p0 = [ax + s * da.w / 2, ay + slide(da.h / 2)]; p3 = [bx - s * db.w / 2, by + slide(db.h / 2)];
      const k = Math.max(24, Math.abs(p3[0] - p0[0]) * 0.45) * s;
      c1 = [p0[0] + k, p0[1]]; c2 = [p3[0] - k, p3[1]];
    } else {
      const s = dy >= 0 ? 1 : -1;
      p0 = [ax + slide(da.w / 2), ay + s * da.h / 2]; p3 = [bx + slide(db.w / 2), by - s * db.h / 2];
      const k = Math.max(24, Math.abs(p3[1] - p0[1]) * 0.45) * s;
      c1 = [p0[0], p0[1] + k]; c2 = [p3[0], p3[1] - k];
    }
    const mid = [0, 1].map((i) => (p0[i] + 3 * c1[i] + 3 * c2[i] + p3[i]) / 8);
    return { d: `M${r1(p0[0])} ${r1(p0[1])}C${r1(c1[0])} ${r1(c1[1])} ${r1(c2[0])} ${r1(c2[1])} ${r1(p3[0])} ${r1(p3[1])}`, mid, end: p3, angle: Math.atan2(p3[1] - c2[1], p3[0] - c2[0]) };
  }

  // Un nodo pertenece a un grupo si su centro está dentro del marco (el primero que lo contenga).
  const inside = (g, n) => { const [x, y] = center(n); return x >= g.x && x <= g.x + g.w && y >= g.y && y <= g.y + g.h; };
  const members = (g, nodes, groups) => nodes.filter((n) => (groups || [g]).find((q) => inside(q, n)) === g);
  function cleanGroups(list) {
    return (Array.isArray(list) ? list : []).filter((g) => g && g.id && [g.x, g.y, g.w, g.h].every(Number.isFinite) && g.w > 0 && g.h > 0);
  }
  return { SIZES, dims, center, route, inside, members, cleanGroups };
});
