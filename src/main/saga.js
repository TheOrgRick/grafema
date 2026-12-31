'use strict';
// Sagas: varios proyectos comparten la misma biblia. Cada libro guarda su copia completa (así exportar, respaldar o salir
// de la saga funciona como siempre) y `rev` dice cuál es la más nueva.
// shortcut: cada guardado escribe la biblia en todos los libros; pasar a un archivo único si hay sagas de más de unos 20 libros

const key = (s) => String(s || '').trim().toLocaleLowerCase('es');
const newest = (list) => list.filter(Boolean).reduce((a, b) => (!a || (b.rev || 0) > (a.rev || 0) ? b : a), null);

// Une dos biblias. Los tipos con el mismo nombre se funden (y sus campos con el mismo nombre y clase); los perfiles se conservan todos,
// salvo que sean el mismo perfil (mismo id), en cuyo caso queda el editado más recientemente.
function mergeBibles(a, b) {
  if (!a || !b) return JSON.parse(JSON.stringify(a || b || null));
  const out = JSON.parse(JSON.stringify(a)), other = JSON.parse(JSON.stringify(b)), typeMap = new Map();
  for (const t of other.types) {
    const same = out.types.find((x) => x.id === t.id) || out.types.find((x) => key(x.name) === key(t.name));
    const fields = new Map();
    if (!same) { out.types.push(t); typeMap.set(t.id, { type: t, fields }); continue; }
    for (const f of t.fields || []) {
      const hit = (same.fields = same.fields || []).find((x) => x.id === f.id) || same.fields.find((x) => key(x.label) === key(f.label) && x.kind === f.kind);
      if (!hit) { same.fields.push(f); continue; }
      if (hit.id !== f.id) fields.set(f.id, hit.id);
      for (const o of f.options || []) if (!(hit.options = hit.options || []).includes(o)) hit.options.push(o);
    }
    typeMap.set(t.id, { type: same, fields });
  }
  // Un campo de relación puede apuntar a un tipo que se fundió con otro.
  for (const t of out.types) for (const f of t.fields || []) if (f.target && typeMap.has(f.target)) f.target = typeMap.get(f.target).type.id;
  for (const p of other.profiles) {
    const m = typeMap.get(p.typeId); if (!m) continue;
    p.typeId = m.type.id;
    p.values = Object.fromEntries(Object.entries(p.values || {}).map(([k, v]) => [m.fields.get(k) || k, v]));
    const i = out.profiles.findIndex((x) => x.id === p.id);
    if (i < 0) out.profiles.push(p); else if (String(p.updated || '') > String(out.profiles[i].updated || '')) out.profiles[i] = p;
  }
  out.rev = Math.max(a.rev || 0, b.rev || 0);
  return out;
}
// Nombres repetidos dentro del mismo tipo, para avisar después de unir.
function repeated(bible) {
  const seen = new Set(), out = new Set();
  for (const p of (bible && bible.profiles) || []) { const k = p.typeId + '|' + key(p.name); if (key(p.name) && seen.has(k)) out.add(p.name.trim()); seen.add(k); }
  return [...out];
}
module.exports = { mergeBibles, newest, repeated };
