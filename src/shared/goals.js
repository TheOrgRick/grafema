/* Grafema — metas: cuánto falta por día, constancia y escenas detectadas en el texto. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GrafemaGoals = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const pad = (n) => String(n).padStart(2, '0');
  // Día local en formato AAAA-MM-DD; se trabaja a mediodía para que el cambio de horario no salte días.
  const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const day = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const shift = (k, n) => { const d = day(k); d.setDate(d.getDate() + n); return key(d); };
  const validDay = (k) => /^\d{4}-\d\d-\d\d$/.test(k || '') && key(day(k)) === k;
  const isRest = (k, rest) => (rest || []).includes(day(k).getDay());

  function sanitize(g) {
    g = g && typeof g === 'object' ? g : {};
    const num = (v, max) => (Number.isFinite(v) && v > 0 ? Math.min(max, Math.round(v)) : 0);
    return { daily: num(g.daily, 50000), target: num(g.target, 10000000), deadline: validDay(g.deadline) ? g.deadline : '', rest: [...new Set((Array.isArray(g.rest) ? g.rest : []).filter((x) => Number.isInteger(x) && x >= 0 && x < 7))].slice(0, 6) };
  }
  // Lo que toca escribir cada día para llegar a la fecha. Cuenta hoy y se salta los días de descanso.
  function plan(goals, total, today, doneToday) {
    const g = sanitize(goals), left = Math.max(0, g.target - total);
    if (!g.target) return null;
    if (!left) return { left: 0, state: 'done' };
    if (!g.deadline) return { left, state: 'open' };
    if (g.deadline < today) return { left, state: 'late' };
    let days = 0; for (let k = today; k <= g.deadline && days < 5000; k = shift(k, 1)) if (!isRest(k, g.rest)) days++;
    if (!days) return { left, state: 'late' };
    return { left, state: 'on', days, perDay: Math.ceil((left + (isRest(today, g.rest) ? 0 : Math.max(0, doneToday || 0))) / days) };
  }
  // Días seguidos cumpliendo la meta. Los de descanso no la rompen y hoy todavía está a tiempo.
  function streak(days, goals, today) {
    const g = sanitize(goals), need = g.daily || 1; let n = (days[today] || 0) >= need ? 1 : 0;
    const first = Object.keys(days).sort()[0]; if (!first) return 0;
    for (let k = shift(today, -1); k >= first; k = shift(k, -1)) { if ((days[k] || 0) >= need) n++; else if (!isRest(k, g.rest)) break; }
    return n;
  }
  // Separadores habituales: ***, * * *, #, ---, ⁂.
  const BREAK = /^\s*(?:(?:\*\s*){1,5}|#|⁂|[-—–]{3,}|~{1,3})\s*$/;
  // Primeras palabras de cada escena de un capítulo.
  function detectScenes(text) {
    const out = []; let cur = [];
    const close = () => { const s = cur.join(' ').replace(/\s+/g, ' ').trim(); if (s) out.push(s.length > 70 ? s.slice(0, 70).replace(/\s+\S*$/, '') + '…' : s); cur = []; };
    for (const l of String(text).split('\n')) { if (l.trim() && BREAK.test(l)) close(); else cur.push(l); }
    close(); return out;
  }
  return { key, shift, day, isRest, sanitize, plan, streak, detectScenes };
});
