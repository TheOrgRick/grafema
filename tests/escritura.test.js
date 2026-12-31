'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { test, run, assert } = require('./helpers');
const { createCore } = require('../src/main/app-core');
const T = require('../src/shared/typography');
// Escribe letra por letra como lo haría la persona.
const type = (s, o) => { let out = ''; for (const c of s) { out += c; const r = T.onType(out, Object.assign({}, T.DEFAULTS, o)); if (r) out = out.slice(0, -r.del) + r.ins; } return out; };
const fix = (s, o) => { for (const x of T.review(s, o || T.DEFAULTS).reverse()) if (x.to !== null) s = s.slice(0, x.i) + x.to + s.slice(x.i + x.len); return s; };

test('al escribir: raya, comillas anidadas y puntos suspensivos', () => {
  assert.strictEqual(type('-Hola -dijo Ana-. Ven...'), '—Hola —dijo Ana—. Ven…');
  assert.strictEqual(type('- Hola'), '—Hola'); assert.strictEqual(type('Era tarde -- muy tarde'), 'Era tarde — muy tarde');
  assert.strictEqual(type('Dijo "ven" y se fue'), 'Dijo “ven” y se fue'); assert.strictEqual(type('"Leí "Rayuela" ayer"', { quotes: 'latin' }), '«Leí “Rayuela” ayer»'); assert.strictEqual(type('("sí")'), '(“sí”)');
  for (const s of ['-5 grados', 'franco-alemán', 'Un teórico-práctico']) assert.strictEqual(type(s), s);
  assert.strictEqual(type('-A "b"...', { dash: false, dots: false, quotes: 'off' }), '-A "b"...');
});

test('revisar: corrige diálogos y no toca lo que ya está bien', () => {
  const cases = [
    ['- Hola - dijo Ana -. Ven.', '—Hola —dijo Ana—. Ven.'], ['— Hola. —Dijo Ana.', '—Hola —dijo Ana.'], ['—¿Vienes?— preguntó.', '—¿Vienes? —preguntó.'],
    ['—Voy —respondió ella.— No tardo.', '—Voy —respondió ella—. No tardo.'], ['—Hola, —susurró.', '—Hola —susurró.'], ['–Sí...', '—Sí…'], ['Leyó "El faro" , dos  veces .', 'Leyó “El faro”, dos veces.'],
  ];
  for (const [a, b] of cases) { assert.strictEqual(fix(a), b, a); assert.deepStrictEqual(T.review(b, T.DEFAULTS), [], 'ya corregido: ' + b); }
  for (const s of ['—Hola —dijo Ana—. Ven.', '—¿Vienes? —preguntó Luis.', '—No sé… —murmuró—. Tal vez.', '—Mira. —Ana señaló la puerta—. Ahí.', 'Un tren franco-alemán, a las 10:30.', '-5 grados', '—El ex-director llamó.', '¿Qué? ¡No! ¿¡Cómo!?', '']) assert.deepStrictEqual(T.review(s, T.DEFAULTS), [], s);
  const q = T.review('Vienes? No.', T.DEFAULTS); assert.strictEqual(q.length, 1); assert.strictEqual(q[0].to, null);
});

test('oraciones para leer en voz alta, desde el cursor', () => {
  const s = 'Llovía. ¿Quién era?\n—Yo —dijo.\n\n…\nFin'; const all = T.sentences(s);
  assert.deepStrictEqual(all.map((x) => x.text), ['Llovía.', '¿Quién era?', '—Yo —dijo.', 'Fin']); for (const x of all) assert.strictEqual(s.substr(x.i, x.text.length), x.text);
  assert.strictEqual(T.sentences(s, 10)[0].text, '¿Quién era?');
});

test('recortes y preferencias de escritura se guardan y se validan', async () => {
  const core = createCore({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'grafema-esc-')), deps: { getFonts: async () => [] } }), call = core.invoke;
  await call('author:set', { name: 'Ana' }); const projectId = (await call('project:create', { name: 'X' })).project.id;
  const data = { items: [{ id: 'a', text: 'hola' }] };
  assert.ok((await call('extra:write', { projectId, part: 'clips', data })).ok); assert.deepStrictEqual((await call('extra:read', { projectId, part: 'clips' })).data, data); assert.strictEqual((await call('extra:write', { projectId, part: '../project', data })).ok, false);
  assert.deepStrictEqual((await call('config:get')).config.typing, T.DEFAULTS);
  const c = (await call('config:set', { typing: { dash: false, quotes: 'malo' }, voice: { name: 'Sabina', rate: 99 } })).config; assert.deepStrictEqual(c.typing, { dash: false, dots: true, quotes: 'english' }); assert.deepStrictEqual(c.voice, { name: 'Sabina', rate: 2 });
});

module.exports = () => run('escritura rápida');
if (require.main === module) module.exports().then((r) => process.exit(r.failed ? 1 : 0));
