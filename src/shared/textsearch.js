/* Grafema — buscar y reemplazar en todo el libro, y detectar repeticiones y muletillas. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GrafemaText = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // o: { q, matchCase, word }. Texto literal; null si no hay nada que buscar.
  function regex(o) {
    const q = o && typeof o.q === 'string' ? o.q.slice(0, 500) : ''; if (!q.trim()) return null;
    let s = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); if (o.word) s = `(?<![\\p{L}\\p{N}_])(?:${s})(?![\\p{L}\\p{N}_])`;
    return new RegExp(s, 'gu' + (o.matchCase ? '' : 'i'));
  }
  // Tramos de texto visible de un párrafo: sin notas ni lo marcado como eliminado.
  function spans(b) { let at = 0; const out = []; (b.runs || []).forEach((r, i) => { if (r.fn !== undefined || (r.tc && r.tc.t === 'del')) return; const text = r.br ? '\n' : r.text; out.push({ i, at, text, br: !!r.br }); at += text.length; }); return out; }
  const textOf = (b) => spans(b).map((s) => s.text).join('');

  function find(model, o, limit) {
    const re = regex(o), hits = []; let total = 0; if (!re) return { total, hits };
    for (const b of model.blocks) { const t = textOf(b); for (const m of t.matchAll(re)) { total++; if (hits.length < (limit || 100)) { const a = Math.max(0, m.index - 45), z = m.index + m[0].length; hits.push({ before: (a ? '…' : '') + t.slice(a, m.index), match: m[0], after: t.slice(z, z + 45) + (t.length > z + 45 ? '…' : ''), n: total - 1 }); } } }
    return { total, hits };
  }
  const upper = (s) => { const c = s.charAt(0); return c !== c.toLocaleLowerCase('es'); };
  // Sin distinguir mayúsculas, «Casa» se cambia por «Hogar» y «casa» por «hogar».
  const adapt = (match, to, o) => (!o.matchCase && !upper(o.q) && upper(match) ? to.charAt(0).toLocaleUpperCase('es') + to.slice(1) : to);
  // Cambia el modelo y conserva el formato de donde empieza cada coincidencia. Devuelve cuántas cambió.
  function replace(model, o, to) {
    const re = regex(o); let n = 0; if (!re) return 0;
    for (const b of model.blocks) {
      const sp = spans(b), t = sp.map((s) => s.text).join(''), ms = [...t.matchAll(re)]; if (!ms.length) continue;
      for (const m of ms.reverse()) {
        const a = m.index, z = a + m[0].length; let put = adapt(m[0], to, o); n++;
        for (const s of sp) { const x = Math.max(a, s.at), y = Math.min(z, s.at + s.text.length); if (x >= y || s.br) continue; const r = b.runs[s.i], k = x - s.at; r.text = r.text.slice(0, k) + put + r.text.slice(k + y - x); put = ''; }
      }
      b.runs = b.runs.filter((r) => r.br || r.fn !== undefined || r.text !== '');
    }
    return n;
  }

  // ------------------------------------------------------------ repeticiones
  const FILLERS = ['de repente', 'de pronto', 'entonces', 'simplemente', 'realmente', 'solamente', 'básicamente', 'un poco', 'algo', 'casi', 'muy', 'quizá', 'quizás', 'tal vez', 'como si', 'parecía', 'comenzó a', 'empezó a', 'sin embargo', 'por supuesto', 'de alguna manera', 'en ese momento', 'por un momento', 'se dio cuenta', 'no pudo evitar'];
  const STOP = new Set('para pero como cuando donde porque aunque desde hasta entre sobre bajo ante tras contra según durante mediante este esta esto estos estas ese esa eso esos esas aquel aquella aquello aquellos aquellas había habían haber habría habían hubo hubiera sido estar estaba estaban está están estoy tenía tenían tiene tienen todo toda todos todas otro otra otros otras mismo misma mismos mismas cada algo alguien alguna alguno algunos algunas ningún ninguna nada nadie nunca siempre también tampoco ahora antes después luego entonces mientras más menos mucho mucha muchos muchas poco poca pocos pocas quien quienes cual cuales cuál qué quién cómo cuándo dónde sino solo sólo tan tanto tanta aquí allí ahí ella ellos ellas nosotros usted ustedes suyo suya suyos nuestra nuestro eran fuera fueron será sería podía podían puede pueden hacia dijo repente'.split(' '));
  const norm = (w) => w.toLocaleLowerCase('es');
  const stem = (w) => (w.length > 5 && /(?:es)$/.test(w) && !/[aeiouáéíóú]es$/.test(w) ? w.slice(0, -2) : w.length > 4 && w.endsWith('s') ? w.slice(0, -1) : w);
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // skip: nombres propios que no se marcan. Devuelve { words, fillers, adverbs, close, phrases } con las más usadas primero.
  function repeats(text, skip) {
    const no = new Set([...(skip || [])].flatMap((s) => norm(s).split(/\s+/))), words = [];
    for (const m of text.matchAll(/\p{L}[\p{L}'’]*/gu)) words.push({ w: norm(m[0]), i: m.index });
    const low = norm(text), count = (re) => (low.match(re) || []).length;
    const top = (map, min, max) => [...map].filter(([, n]) => n >= min).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')).slice(0, max).map(([w, n]) => ({ w, n }));
    const fillers = new Map(FILLERS.map((f) => [f, count(new RegExp(`(?<!\\p{L})${esc(f)}(?!\\p{L})`, 'gu'))]));
    const adverbs = new Map(), close = new Map(), last = new Map();
    words.forEach((x, k) => {
      if (/.{3}mente$/.test(x.w)) adverbs.set(x.w, (adverbs.get(x.w) || 0) + 1);
      if (x.w.length < 4 || STOP.has(x.w) || no.has(x.w)) return;
      const s = stem(x.w), p = last.get(s); if (p !== undefined && k - p.k <= 40) { const c = close.get(s) || { n: 0, w: x.w }; c.n++; close.set(s, c); } last.set(s, { k });
    });
    // Frases de 3 a 6 palabras que vuelven; una frase dentro de otra más larga no se repite en la lista.
    const phrases = []; const seen = [];
    for (let len = 6; len >= 3; len--) {
      const g = new Map();
      for (let k = 0; k + len <= words.length; k++) { const end = words[k + len - 1], raw = low.slice(words[k].i, end.i + end.w.length); if (/[.!?…:;\n—«»“”"()]/.test(raw)) continue; const part = words.slice(k, k + len); if (part.filter((x) => x.w.length > 3 && !STOP.has(x.w) && !no.has(x.w)).length < 1) continue; g.set(raw, (g.get(raw) || 0) + 1); }
      for (const x of top(g, 3, 60)) if (!seen.some((y) => y.w.includes(x.w) && y.n >= x.n)) { seen.push(x); phrases.push(x); }
    }
    return { words: words.length, fillers: top(fillers, 3, 40), adverbs: top(adverbs, 2, 40), close: [...close.values()].filter((x) => x.n >= 2).sort((a, b) => b.n - a.n).slice(0, 60).map(({ w, n }) => ({ w, n })), phrases: phrases.sort((a, b) => b.n - a.n || b.w.length - a.w.length).slice(0, 40) };
  }
  return { regex, find, replace, repeats };
});
