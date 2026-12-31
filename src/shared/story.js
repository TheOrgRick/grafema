/* Grafema — reglas de la historia: pistas y sospechosos del misterio, y cómo cambia cada personaje por capítulo. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GrafemaStory = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const fieldOf = (t, re) => ((t && t.fields) || []).find((f) => re.test(f.label));
  const val = (p, f) => (f && p.values ? p.values[f.id] : undefined);
  const has = (v) => (Array.isArray(v) ? v.length > 0 : typeof v === 'string' ? v.trim() !== '' : !!v);

  // Pistas y sospechosos de la biblia, con dónde se siembran y revelan. links: { [id]: { planted, revealed, to } }
  function read(bible, links) {
    const types = (bible && bible.types) || [], all = (bible && bible.profiles) || [], of = (re) => types.filter((t) => re.test(t.name));
    const clueT = of(/pista/i), susT = of(/sospechos/i), pick = (ts) => all.filter((p) => ts.some((t) => t.id === p.typeId)), typeOf = (p) => types.find((t) => t.id === p.typeId);
    return {
      clueType: clueT[0] || null,
      clues: pick(clueT).map((p) => { const l = (links && links[p.id]) || {}; return { id: p.id, name: p.name || 'Sin nombre', fake: !!val(p, fieldOf(typeOf(p), /falsa/i)), planted: l.planted || null, revealed: l.revealed || null, to: l.to || null }; }),
      suspects: pick(susT).map((p) => { const t = typeOf(p); return { id: p.id, name: p.name || 'Sin nombre', guilty: !!val(p, fieldOf(t, /culpable/i)), motive: has(val(p, fieldOf(t, /m[óo]vil|motivo/i))), alibi: has(val(p, fieldOf(t, /coartada/i))) }; }),
    };
  }
  // Avisos, de lo más a lo menos importante. order: ids de capítulos; first: Map id de ficha -> primer capítulo (índice) donde se le nombra.
  function warnings(m, order, first) {
    const out = [], at = (id) => order.indexOf(id), say = (id, text) => out.push({ id, text });
    const guilty = m.suspects.filter((s) => s.guilty);
    if (m.suspects.length && !guilty.length) say(null, 'Todavía no has marcado a nadie como culpable.');
    for (const c of m.clues) {
      const a = at(c.planted), b = at(c.revealed);
      if (a < 0 && b >= 0) say(c.id, `«${c.name}» se revela sin haberse sembrado antes.`);
      else if (a >= 0 && b >= 0 && b < a) say(c.id, `«${c.name}» se revela antes de sembrarse.`);
      else if (a >= 0 && a === b && !c.fake) say(c.id, `«${c.name}» se siembra y se revela en el mismo capítulo: quien lee no tiene tiempo de sospechar.`);
      else if (a >= 0 && b < 0) say(c.id, c.fake ? `«${c.name}» es una pista falsa que nadie desmiente.` : `«${c.name}» se siembra y nunca se explica.`);
      else if (a < 0) say(c.id, `«${c.name}» aún no está en ningún capítulo.`);
    }
    for (const s of guilty) {
      if (!m.clues.some((c) => c.to === s.id && !c.fake)) say(s.id, `Ninguna pista verdadera señala a ${s.name}, que es culpable.`);
      const f = first && first.get(s.id);
      if (first && f === undefined) say(s.id, `${s.name} es culpable y no se le nombra en el manuscrito.`);
      else if (first && order.length >= 3 && f >= Math.ceil((order.length * 2) / 3)) say(s.id, `${s.name} es culpable y no sale hasta el capítulo ${f + 1}: parecerá que apareció de la nada.`);
    }
    for (const s of m.suspects) if (!s.motive) say(s.id, `${s.name} no tiene móvil escrito en su ficha.`);
    return out;
  }
  // Lo último que cambió de cada dato hasta ese capítulo, incluido. Los cambios de un capítulo borrado no cuentan.
  function stateAt(items, profileId, order, chapterId) {
    const now = order.indexOf(chapterId), m = new Map();
    for (const x of (items || []).filter((y) => y.profileId === profileId && order.includes(y.chapterId) && order.indexOf(y.chapterId) <= now).sort((a, b) => order.indexOf(a.chapterId) - order.indexOf(b.chapterId))) if (x.label) m.set(x.label, x.value);
    return m;
  }
  return { read, warnings, stateAt };
});
