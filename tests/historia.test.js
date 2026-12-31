'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { test, run, assert } = require('./helpers');
const { createCore } = require('../src/main/app-core');
const Y = require('../src/shared/story');
const R = require('../src/main/reader');
const bible = { types: [{ id: 'p', name: 'Pista', fields: [{ id: 'f', label: '¿Es una pista falsa?' }] }, { id: 's', name: 'Sospechoso', fields: [{ id: 'g', label: '¿Es el culpable?' }, { id: 'm', label: 'Móvil' }, { id: 'c', label: 'Coartada' }] }],
  profiles: [{ id: 'reloj', typeId: 'p', name: 'Reloj', values: {} }, { id: 'guante', typeId: 'p', name: 'Guante', values: { f: true } }, { id: 'eva', typeId: 's', name: 'Eva', values: { g: true, m: 'Celos' } }, { id: 'leo', typeId: 's', name: 'Leo', values: { m: ' ', c: ['x'] } }] };
const order = ['c1', 'c2', 'c3', 'c4'];

test('misterio: avisa de lo que no cierra y calla cuando todo cierra', () => {
  const warn = (links, first) => Y.warnings(Y.read(bible, links), order, first).map((w) => w.text).join('\n');
  const bad = warn({ reloj: { planted: 'c3', revealed: 'c2' }, guante: { planted: 'c1' } }, new Map([['eva', 3]])); assert.match(bad, /«Reloj» se revela antes/); assert.match(bad, /«Guante» es una pista falsa que nadie desmiente/); assert.match(bad, /Ninguna pista verdadera señala a Eva/); assert.match(bad, /Eva es culpable y no sale hasta el capítulo 4/); assert.match(bad, /Leo no tiene móvil/);
  assert.strictEqual(warn({ reloj: { planted: 'c1', revealed: 'c4', to: 'eva' }, guante: { planted: 'c1', revealed: 'c3', to: 'leo' } }, new Map([['eva', 0]])), 'Leo no tiene móvil escrito en su ficha.');
  const m = Y.read(bible, { reloj: { planted: 'borrado', revealed: 'c2' } }); assert.match(Y.warnings(m, order).map((w) => w.text).join(), /«Reloj» se revela sin haberse sembrado/); assert.deepStrictEqual([m.suspects[1].motive, m.suspects[1].alibi], [false, true]); assert.deepStrictEqual(Y.read(null).clues, []);
});
test('cambios de un personaje: vale el último hasta ese capítulo', () => {
  const it = [{ profileId: 'eva', chapterId: 'c3', label: 'Bando', value: 'rebelde' }, { profileId: 'eva', chapterId: 'c1', label: 'Bando', value: 'corona' }, { profileId: 'eva', chapterId: 'c2', label: 'Herida', value: 'brazo' }, { profileId: 'leo', chapterId: 'c1', label: 'x', value: 'y' }, { profileId: 'eva', chapterId: 'borrado', label: 'z', value: 'z' }];
  assert.deepStrictEqual([...Y.stateAt(it, 'eva', order, 'c2')], [['Bando', 'corona'], ['Herida', 'brazo']]); assert.strictEqual(Y.stateAt(it, 'eva', order, 'c4').get('Bando'), 'rebelde'); assert.strictEqual(Y.stateAt(null, 'eva', order, 'c1').size, 0);
});
test('lectores: la copia escapa el texto y solo se importan comentarios de este libro', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grafema-lec-')), out = path.join(dir, 'copia.html'), io = {}, call = createCore({ dataDir: dir, deps: { getFonts: async () => [], dialog: { save: async () => out, open: async () => io.files } } }).invoke;
  await call('author:set', { name: 'Ana' }); const { project } = await call('project:create', { name: 'El </script> faro' }); const projectId = project.id, ch = project.chapters[0].id; await call('chapter:write', { projectId, chapterId: ch, model: { blocks: [{ t: 'p', runs: [{ text: '<script>alert(1)</script>' }] }] } });
  assert.ok((await call('readers:export', { projectId, reader: 'Luis', questions: ['¿</script>?'] })).ok); const html = fs.readFileSync(out, 'utf8'); assert.strictEqual(html.match(/<script/g).length, 2); assert.strictEqual(html.match(/<\/script>/g).length, 2); assert.strictEqual((await call('readers:export', { projectId, reader: ' ' })).ok, false);
  const put = (n, v) => { const f = path.join(dir, n); fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v)); return f; }, ok = { kind: 'grafema-lector', project: projectId, reader: 'Luis', date: '2026-12-31T00:00:00Z', comments: [{ ch, quote: 'x', text: ' Bien ', extra: 1 }, { text: '' }, null], answers: [{ q: 'a', a: 'b' }] };
  io.files = [put('a.json', ok), put('b.json', Object.assign({}, ok, { project: 'otro' })), put('c.json', '{no')]; const r = await call('readers:import', { projectId }); assert.strictEqual(r.issues.length, 2); assert.deepStrictEqual(r.readers, [{ reader: 'Luis', date: '2026-12-31T00:00:00.000Z', comments: [{ ch, quote: 'x', text: 'Bien', done: false }], answers: [{ q: 'a', a: 'b' }] }]); assert.strictEqual(R.parseReader('null'), null);
});

module.exports = () => run('misterio, cambios y lectores');
if (require.main === module) module.exports().then((r) => process.exit(r.failed ? 1 : 0));
