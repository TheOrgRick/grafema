/* Grafema — reglas del mundo de la novela: fechas inventadas, edades y árbol familiar. Sin interfaz, para poder probarlo. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GrafemaWorld = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- Línea de tiempo ----------
  const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const defaultCalendar = () => ({ suffix: '', months: MONTHS.map((name, i) => ({ name, days: DAYS[i] })) });
  // «Lluvia, 40» por línea. Sin número, el mes tiene 30 días.
  function parseMonths(text) {
    return String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 60).map((l) => {
      const m = /^(.*?)[,;:]\s*(\d{1,3})$/.exec(l);
      return { name: (m ? m[1] : l).trim().slice(0, 40), days: Math.max(1, m ? Number(m[2]) : 30) };
    }).filter((m) => m.name);
  }
  const isNum = (v) => Number.isInteger(v);
  const dated = (e) => isNum(e.year);
  // Compara solo hasta donde las dos fechas son precisas: «1980» y «marzo de 1980» no se contradicen.
  function cmpDate(a, b) {
    if (a.year !== b.year) return a.year - b.year;
    if (!isNum(a.month) || !isNum(b.month)) return 0;
    if (a.month !== b.month) return a.month - b.month;
    return isNum(a.day) && isNum(b.day) ? a.day - b.day : 0;
  }
  const full = (e) => [e.year, isNum(e.month) ? e.month : -1, isNum(e.month) && isNum(e.day) ? e.day : -1];
  // Orden cronológico estable; lo que no tiene fecha va al final, en el orden en que se creó.
  function sortEvents(events) {
    return events.map((e, i) => [e, i]).sort(([a, i], [b, j]) => {
      if (dated(a) !== dated(b)) return dated(a) ? -1 : 1;
      if (dated(a)) { const x = full(a), y = full(b); for (let k = 0; k < 3; k++) if (x[k] !== y[k]) return x[k] - y[k]; }
      return i - j;
    }).map(([e]) => e);
  }
  function formatDate(e, cal) {
    if (!dated(e)) return 'Sin fecha';
    const year = String(e.year).replace('-', '−') + (cal && cal.suffix ? ' ' + cal.suffix : '');
    const m = isNum(e.month) && cal && cal.months[e.month];
    if (!m) return 'Año ' + year;
    return (isNum(e.day) ? `${e.day} de ${m.name}` : m.name.charAt(0).toUpperCase() + m.name.slice(1)) + ' de ' + year;
  }
  const milestone = (events, pid, kind) => events.find((e) => e.kind === kind && dated(e) && (e.profileIds || []).includes(pid));
  function ageAt(events, pid, e) {
    const b = milestone(events, pid, 'birth');
    if (!b || !dated(e) || cmpDate(e, b) < 0) return null;
    const before = isNum(b.month) && isNum(e.month) && (e.month < b.month || (e.month === b.month && isNum(b.day) && isNum(e.day) && e.day < b.day));
    return e.year - b.year - (before ? 1 : 0);
  }
  // Contradicciones: alguien participa antes de nacer o después de morir.
  function eventWarnings(events, e, nameOf) {
    const out = [];
    if (!dated(e)) return out;
    for (const pid of e.profileIds || []) {
      const b = milestone(events, pid, 'birth'), d = milestone(events, pid, 'death');
      if (b && b !== e && cmpDate(e, b) < 0) out.push(`${nameOf(pid)} todavía no ha nacido.`);
      if (d && d !== e && cmpDate(e, d) > 0) out.push(`${nameOf(pid)} ya había muerto.`);
    }
    return out;
  }

  // ---------- Árbol familiar: { people:[id], couples:[{ id, a, b, kids:[id], ended }] } ----------
  const parentsOf = (f, id) => f.couples.find((c) => c.kids.includes(id)) || null;
  const couplesOf = (f, id) => f.couples.filter((c) => c.a === id || c.b === id);
  const partnerIn = (c, id) => (c.a === id ? c.b : c.a);
  function descendants(f, id) {
    const seen = new Set(), stack = [id];
    while (stack.length) for (const c of couplesOf(f, stack.pop())) for (const k of c.kids) if (!seen.has(k)) { seen.add(k); stack.push(k); }
    return seen;
  }
  const related = (f, a, b) => a === b || descendants(f, a).has(b) || descendants(f, b).has(a);
  const ensure = (f, id) => { if (!f.people.includes(id)) f.people.push(id); };
  const LOOP = 'No se puede: esa persona ya es antepasada o descendiente.';
  // Cada función cambia el árbol y devuelve null, o no lo cambia y devuelve el motivo.
  function addPartner(f, id, other, uid) {
    if (couplesOf(f, id).some((c) => partnerIn(c, id) === other)) return 'Ya están unidos en el árbol.';
    if (related(f, id, other)) return LOOP;
    ensure(f, id); ensure(f, other); f.couples.push({ id: uid(), a: id, b: other, kids: [], ended: false });
    return null;
  }
  function addChild(f, id, coupleId, kid, uid) {
    let c = f.couples.find((x) => x.id === coupleId) || null;
    if (parentsOf(f, kid)) return 'Esa persona ya tiene padres en el árbol.';
    const up = c ? [c.a, c.b].filter(Boolean) : [id];
    if (up.some((p) => p === kid || descendants(f, kid).has(p))) return LOOP;
    if (up.some((p) => descendants(f, p).has(kid)) || couplesOf(f, kid).some((x) => up.includes(partnerIn(x, kid)))) return LOOP;
    if (!c) c = couplesOf(f, id).find((x) => !x.b);
    if (!c) { c = { id: uid(), a: id, b: null, kids: [], ended: false }; f.couples.push(c); }
    ensure(f, id); ensure(f, kid); c.kids.push(kid);
    return null;
  }
  function addParent(f, id, parent, uid) {
    const c = parentsOf(f, id);
    if (!c) return addChild(f, parent, null, id, uid);
    if (c.b) return 'Ya tiene dos padres en el árbol.';
    if (c.a === parent) return 'Ya están unidos en el árbol.';
    if (c.kids.some((k) => related(f, parent, k)) || related(f, parent, c.a)) return LOOP;
    const same = couplesOf(f, c.a).find((x) => partnerIn(x, c.a) === parent);
    ensure(f, parent);
    if (same) { same.kids.push(...c.kids); f.couples.splice(f.couples.indexOf(c), 1); } else c.b = parent;
    return null;
  }
  function removePerson(f, id) {
    f.people = f.people.filter((p) => p !== id);
    for (const c of f.couples) {
      c.kids = c.kids.filter((k) => k !== id);
      if (c.b === id) c.b = null;
      if (c.a === id) { c.a = c.b; c.b = null; }
    }
    // Una unión sirve si junta a dos personas o a una con sus hijos.
    f.couples = f.couples.filter((c) => c.a && (c.b || c.kids.length));
  }

  // Posición más cercana a `want` respetando el orden y las separaciones (regresión isotónica).
  function spread(blocks, want, gap) {
    let acc = 0; const off = blocks.map((b, i) => { const o = acc; acc += b.w + gap; return o; });
    const pools = [];
    want.forEach((w, i) => { pools.push({ sum: w - off[i], n: 1 }); while (pools.length > 1 && pools[pools.length - 2].sum / pools[pools.length - 2].n > pools[pools.length - 1].sum / pools[pools.length - 1].n) { const q = pools.pop(), p = pools[pools.length - 1]; p.sum += q.sum; p.n += q.n; } });
    let i = 0; for (const p of pools) for (let k = 0; k < p.n; k++, i++) blocks[i].x = p.sum / p.n + off[i];
  }
  // Devuelve { pos: {id:{x,y}}, links: [{ id, ended, line:[x1,y,x2], down:{x,y1,y2}, kids:[[x,y]] }], w, h }. x,y es la esquina de la tarjeta.
  function familyLayout(f, o) {
    const { w, h, gapX, gapY } = Object.assign({ w: 176, h: 64, gapX: 36, gapY: 84 }, o);
    const gen = new Map(f.people.map((p) => [p, 0]));
    for (let pass = 0, moved = true; moved && pass <= f.people.length * 2; pass++) {
      moved = false;
      const up = (p, g) => { if (p && gen.has(p) && gen.get(p) < g) { gen.set(p, g); moved = true; } };
      for (const c of f.couples) { const g = Math.max(gen.get(c.a) || 0, c.b ? gen.get(c.b) || 0 : 0); up(c.a, g); up(c.b, g); c.kids.forEach((k) => up(k, g + 1)); }
    }
    // Bloques: personas de la misma generación unidas por parejas, puestas una al lado de otra.
    const rows = [], blockOf = new Map();
    const degree = (p) => couplesOf(f, p).filter((c) => c.b).length;
    for (const p of f.people.slice().sort((a, b) => degree(a) - degree(b) || f.people.indexOf(a) - f.people.indexOf(b))) {
      if (blockOf.has(p)) continue;
      const list = [], walk = (q) => {
        if (list.includes(q)) return;
        list.push(q);
        for (const c of couplesOf(f, q)) { const r = partnerIn(c, q); if (r && gen.get(r) === gen.get(q)) walk(r); }
      };
      walk(p);
      // Quien tiene tres parejas o más va en medio de ellas.
      const hub = list.find((q) => degree(q) > 2); if (hub) { list.splice(list.indexOf(hub), 1); list.splice(Math.ceil(list.length / 2), 0, hub); }
      const b = { ids: list, w: list.length * w + (list.length - 1) * gapX, x: 0 };
      list.forEach((q) => blockOf.set(q, b));
      (rows[gen.get(p)] = rows[gen.get(p)] || []).push(b);
    }
    for (let i = 0; i < rows.length; i++) rows[i] = rows[i] || [];
    const cx = (p) => { const b = blockOf.get(p); return b.x + b.ids.indexOf(p) * (w + gapX) + w / 2; };
    const mid = (c) => (c.b ? (cx(c.a) + cx(c.b)) / 2 : cx(c.a));
    const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
    const pull = (b, targets) => (targets.length ? b.x + mean(targets) : b.x); // targets: cuánto quiere moverse cada quien
    const fromParents = (b) => b.ids.map((p) => [p, parentsOf(f, p)]).filter(([, c]) => c).map(([p, c]) => mid(c) + (c.kids.indexOf(p) - (c.kids.length - 1) / 2) * (w + gapX) - cx(p));
    const fromKids = (b) => f.couples.filter((c) => b.ids.includes(c.a) && c.kids.length).map((c) => mean(c.kids.map(cx)) - mid(c));
    rows.forEach((row, g) => {
      row.sort((a, b) => f.people.indexOf(a.ids[0]) - f.people.indexOf(b.ids[0]));
      if (g) {
        for (const b of row) if (b.ids.length === 2) { // cada quien del lado de sus padres
          const [l, r] = b.ids.map((p) => { const c = parentsOf(f, p); return c ? mid(c) : null; });
          if (l !== null && r !== null && l > r) b.ids.reverse();
        }
        const key = (b) => { const t = fromParents(b); return t.length ? pull(b, t) : Infinity; };
        const keys = new Map(row.map((b) => [b, key(b)])); row.sort((a, b) => { const x = keys.get(a), y = keys.get(b); return x === y ? 0 : x - y; });
        const last = row.reduce((m, b) => (keys.get(b) < Infinity ? Math.max(m, keys.get(b) + b.w) : m), 0);
        spread(row, row.map((b) => (keys.get(b) < Infinity ? keys.get(b) : last)), gapX);
      } else spread(row, row.map(() => 0), gapX);
    });
    for (let pass = 0; pass < 8; pass++) {
      for (let g = rows.length - 2; g >= 0; g--) spread(rows[g], rows[g].map((b) => pull(b, fromKids(b))), gapX);
      if (pass < 7) for (let g = 1; g < rows.length; g++) spread(rows[g], rows[g].map((b) => pull(b, fromParents(b).concat(fromKids(b)))), gapX);
    }
    const all = rows.flat(), minX = all.length ? Math.min(...all.map((b) => b.x)) : 0;
    all.forEach((b) => { b.x -= minX; });
    const pos = {}; rows.forEach((row, g) => row.forEach((b) => b.ids.forEach((p) => { pos[p] = { x: Math.round(cx(p) - w / 2), y: g * (h + gapY) }; })));
    const lanes = new Map();
    const links = f.couples.filter((c) => pos[c.a]).map((c) => {
      const y = pos[c.a].y, g = gen.get(c.a), lane = c.kids.length ? lanes.get(g) || 0 : 0;
      if (c.kids.length) lanes.set(g, lane + 1);
      const l = c.b ? [pos[c.a].x, pos[c.b].x].sort((m, n) => m - n) : null;
      const x = l ? (l[0] + w + l[1]) / 2 : pos[c.a].x + w / 2;
      return { id: c.id, ended: !!c.ended, line: l && [l[0] + w, y + h / 2, l[1]], down: c.kids.length ? { x, y1: l ? y + h / 2 : y + h, y2: y + h + 24 + (lane % 5) * 9 } : null, kids: c.kids.filter((k) => pos[k]).map((k) => [pos[k].x + w / 2, pos[k].y]) };
    });
    return { pos, links, w: all.length ? Math.max(...all.map((b) => b.x + b.w)) : 0, h: rows.length ? rows.length * h + (rows.length - 1) * gapY : 0 };
  }

  return { defaultCalendar, parseMonths, sortEvents, formatDate, cmpDate, ageAt, eventWarnings, parentsOf, couplesOf, partnerIn, descendants, addPartner, addChild, addParent, removePerson, familyLayout };
});
