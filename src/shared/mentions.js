/* Grafema — encuentra en un texto los nombres y apodos de la biblia. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GrafemaMentions = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const NAME_FIELD = /alias|apodo|sobrenombre|nombre completo|también conocid/i;
  const TITLES = new Set(['don', 'doña', 'señor', 'señora', 'señorita', 'sr', 'sra', 'dr', 'dra', 'doctor', 'doctora', 'capitán', 'capitana', 'rey', 'reina', 'san', 'santa', 'fray', 'sor', 'padre', 'madre', 'tío', 'tía', 'el', 'la', 'los', 'las', 'lord', 'lady', 'inspector', 'inspectora', 'detective']);

  // [{ id, name }] sin repetir. Un nombre corto («Ana» por «Ana Torres») solo cuenta si no lo comparte nadie más.
  function names(bible) {
    const types = new Map(((bible && bible.types) || []).map((t) => [t.id, t])), seen = new Map(), short = new Map();
    const add = (id, name) => { name = String(name || '').trim().replace(/\s+/g, ' '); if (name.length > 1 && !seen.has(name)) seen.set(name, id); };
    for (const p of (bible && bible.profiles) || []) {
      const t = types.get(p.typeId); if (!t) continue;
      add(p.id, p.name);
      const full = [p.name];
      for (const f of t.fields || []) if (NAME_FIELD.test(f.label)) for (const v of [].concat((p.values && p.values[f.id]) || [])) for (const x of String(v).split(/[,;/\n]/)) { add(p.id, x); if (/completo/i.test(f.label)) full.push(x); }
      if (t.icon === 'user') for (const f of full) { const w = String(f || '').trim().split(/\s+/); if (w.length > 1 && w[0].length > 2 && !TITLES.has(w[0].toLocaleLowerCase('es').replace('.', '')) && /^\p{Lu}/u.test(w[0])) short.set(w[0], short.has(w[0]) && short.get(w[0]) !== p.id ? null : p.id); }
    }
    for (const [w, id] of short) if (id) add(id, w);
    return [...seen].map(([name, id]) => ({ id, name }));
  }
  // Devuelve una función: texto -> [{ i, len, id }]. Distingue mayúsculas para no confundir «Rosa» con «rosa».
  function finder(bible) {
    const list = names(bible); if (!list.length) return () => [];
    const byName = new Map(list.map((x) => [x.name, x.id]));
    const alt = list.map((x) => x.name).sort((a, b) => b.length - a.length).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')).join('|');
    const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${alt})(?![\\p{L}\\p{N}])`, 'gu');
    return (text) => [...text.matchAll(re)].map((m) => ({ i: m.index, len: m[0].length, id: byName.get(m[0].replace(/\s+/g, ' ')) }));
  }
  // Veces que aparece cada ficha en un texto: Map id -> número.
  function count(find, text) { const c = new Map(); for (const x of find(text)) c.set(x.id, (c.get(x.id) || 0) + 1); return c; }
  return { names, finder, count };
});
