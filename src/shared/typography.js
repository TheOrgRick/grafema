/* Grafema — ortotipografía del español: raya de diálogo, comillas y puntos suspensivos, al escribir y al revisar. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GrafemaTypography = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const PAIRS = { latin: [['«', '»'], ['“', '”'], ['‘', '’']], english: [['“', '”'], ['‘', '’']] };
  const OPEN_AFTER = /[\s(\[{¿¡—–\-«“‘/]/;
  const DEFAULTS = { dash: true, dots: true, quotes: 'english' };
  // Verbos con los que el narrador presenta lo que alguien dice.
  const VERBS = ('dij|respond|contest|pregunt|murmur|susurr|grit|exclam|añad|agreg|repit|insist|explic|admit|orden|suplic|musit|balbuce|interrump|replic|coment|asegur|afirm|neg|confes|propus|sugir|avis|advirt|inquir|solt|gruñ|jade|protest|continu|prosigui|conclu|asint|intervin|llam|pidi|mint|bram|bromé|bromeó|sentenci|aclar|rog|mascull|sollo')
    .split('|');
  const ENDINGS = '(?:o|e|a|ó|é|ió|aron|ieron|jeron|eron|imos|amos|aba|ía|yó|zó|zé|ste|aste|iste|po|puso|mos|ndo|ro|í|do|n|jo|je|u|us)?';
  const VERB = '(?:' + VERBS.join('|') + ')' + ENDINGS + '(?![\\p{L}])';

  // Comilla que corresponde en ese punto, según lo que ya está abierto en el párrafo.
  function quoteFor(before, style) {
    const pairs = PAIRS[style], open = [];
    for (const ch of before) { const p = pairs.find((x) => x[0] === ch); if (p) open.push(p); else if (open.length && open[open.length - 1][1] === ch) open.pop(); }
    const prev = before.slice(-1);
    if (!prev || OPEN_AFTER.test(prev)) return pairs[Math.min(open.length, pairs.length - 1)][0];
    return open.length ? open[open.length - 1][1] : pairs[0][1];
  }
  // `before` es el párrafo hasta el cursor, con la letra recién escrita al final. Devuelve { del, ins } o null.
  function onType(before, o) {
    const ch = before.slice(-1);
    if (ch === '"' && PAIRS[o.quotes]) return { del: 1, ins: quoteFor(before.slice(0, -1), o.quotes) };
    if (o.dots && /(^|[^.])\.\.\.$/.test(before)) return { del: 3, ins: '…' };
    if (!o.dash) return null;
    if (/(^|[^-])--$/.test(before)) return { del: 2, ins: '—' };
    if (/^\s*[-–] $/.test(before)) return { del: 2, ins: '—' };
    if (/^\s*[-–][^\s\d\-–]$/u.test(before) || (/^\s*—/.test(before) && (/\s[-–]\p{L}$/u.test(before) || /[\p{L}?!…][-–][.,;:]$/u.test(before)))) return { del: 2, ins: '—' + ch };
    return null;
  }

  // Revisa un párrafo. Devuelve [{ i, len, to, why }] sin encimarse; `to` es null si hay que corregirlo a mano.
  function review(text, o) {
    const out = [], add = (i, len, to, why) => { if (to === null || text.substr(i, len) !== to) out.push({ i, len, to, why }); };
    const each = (re, fn) => { for (const m of text.matchAll(re)) fn(m); };
    const style = PAIRS[o && o.quotes] ? o.quotes : 'english';
    const start = /^(\s*)[-–—]\s*(?=[^\s\d\-–—])/u.exec(text);
    if (start) {
      const at = start[1].length; add(at, start[0].length - at, '—', text[at] === '—' ? 'La raya va pegada a lo que se dice.' : 'Los diálogos empiezan con raya (—), no con guion.');
      each(new RegExp(`(?<=\\S)(?:(?<![.])[.,])?\\s*[-–—]\\s*(${VERB})`, 'giu'), (m) => {
        if (m.index < start[0].length || /^[-–]\S/.test(m[0])) return; // guion pegado por los dos lados: palabra compuesta
        add(m.index, m[0].length, ' —' + m[1].charAt(0).toLocaleLowerCase('es') + m[1].slice(1), /^[.,]/.test(m[0]) ? 'Antes de «dijo» y verbos parecidos no van punto ni coma.' : m[1].charAt(0) !== m[1].charAt(0).toLocaleLowerCase('es') ? '«Dijo» y verbos parecidos van en minúscula después de la raya.' : 'La raya del narrador lleva espacio antes y ninguno después.');
      });
      each(/(?<=\S)\s[-–]\s?(?=\p{L})/gu, (m) => { if (m.index >= start[0].length) add(m.index, m[0].length, ' —', 'La voz del narrador se separa con raya, no con guion.'); });
      each(/(?<=[\p{L}?!…])\s?[-–](?=[.,;:])/gu, (m) => add(m.index, m[0].length, '—', 'La voz del narrador se cierra con raya, no con guion.'));
      each(/(?<!\.)([.,;:])—(?=\s|$)/g, (m) => add(m.index, 2, '—' + m[1], 'La puntuación va después de la raya que cierra.'));
    }
    each(/"/g, (m) => add(m.index, 1, quoteFor(fixed(text.slice(0, m.index), style), style), 'Comillas tipográficas en lugar de rectas.'));
    each(/(?<!\.)\.\.\.(?!\.)/g, (m) => add(m.index, 3, '…', 'Los puntos suspensivos son un solo signo.'));
    each(/(?<=\S) {2,}(?=\S)/g, (m) => add(m.index, m[0].length, ' ', 'Hay espacios de más.'));
    each(/(?<=[\p{L}\d»”’")])\s+(?=[,;:.](?:\s|$))/gu, (m) => add(m.index, m[0].length, '', 'Sobra un espacio antes del signo.'));
    for (const [a, b, name] of [['¿', '?', 'la pregunta'], ['¡', '!', 'la exclamación']]) {
      let open = 0;
      for (let i = 0; i < text.length; i++) { if (text[i] === a) open++; else if (text[i] === b && !/[?!]/.test(text[i + 1] || '')) { if (!open && !/[¿¡]/.test(text.slice(0, i))) add(i, 1, null, `Falta el signo ${a} que abre ${name}.`); open = 0; } }
    }
    let end = -1;
    return out.sort((x, y) => x.i - y.i || y.len - x.len).filter((x) => (x.i >= end && (end = x.i + x.len, true)));
  }
  // Comillas rectas ya vistas en el párrafo, convertidas, para saber cuáles siguen abiertas.
  function fixed(text, style) { let s = ''; for (const c of text) s += c === '"' ? quoteFor(s, style) : c; return s; }

  // Oraciones de un texto con su posición, para leerlas en voz alta de una en una.
  function sentences(text, from) {
    const out = [];
    for (const m of text.matchAll(/[^\n.!?…]+(?:[.!?…]+[»”’")—]*|(?=\n)|$)|[.!?…]+/g)) {
      const s = m[0].replace(/^\s+/, ''), i = m.index + m[0].length - s.length;
      if (/[\p{L}\d]/u.test(s) && i + s.length > (from || 0)) out.push({ i, text: s });
    }
    return out;
  }
  return { DEFAULTS, onType, review, sentences };
});
