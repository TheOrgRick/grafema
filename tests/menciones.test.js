'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { test, run, assert } = require('./helpers');
const { createCore } = require('../src/main/app-core');
const M = require('../src/shared/mentions');
const bible = { types: [{ id: 'c', icon: 'user', fields: [{ id: 'al', label: 'Alias o apodo' }] }, { id: 'l', icon: 'flag', fields: [] }], profiles: [
  { id: 'ana', typeId: 'c', name: 'Ana Torres', values: { al: 'la Farera, Anita' } }, { id: 'luis1', typeId: 'c', name: 'Luis Mar', values: {} }, { id: 'luis2', typeId: 'c', name: 'Luis Paz', values: {} },
  { id: 'don', typeId: 'c', name: 'Don Ramón' }, { id: 'rosa', typeId: 'c', name: 'Rosa', values: {} }, { id: 'faro', typeId: 'l', name: 'Faro (viejo)', values: {} }, { id: 'sin', typeId: 'c', name: ' ' },
] };
const found = (s) => M.finder(bible)(s).map((x) => [s.substr(x.i, x.len), x.id]);

test('reconoce nombres, apodos y el nombre de pila cuando es único', () => {
  assert.deepStrictEqual(found('Ana Torres habló. Ana calló; la Farera, no. ¿Anita?'), [['Ana Torres', 'ana'], ['Ana', 'ana'], ['la Farera', 'ana'], ['Anita', 'ana']]);
  assert.deepStrictEqual(found('Luis llegó con Luis Mar.'), [['Luis Mar', 'luis1']], '«Luis» a secas es ambiguo'); assert.deepStrictEqual(found('Don José vio a Don Ramón'), [['Don Ramón', 'don']]);
  assert.deepStrictEqual(found('Una rosa para Rosa; Rosario y Anabel no cuentan. El Faro (viejo).'), [['Rosa', 'rosa'], ['Faro (viejo)', 'faro']]);
  assert.deepStrictEqual(M.finder(null)('Ana'), []); assert.deepStrictEqual([...M.count(M.finder(bible), 'Ana y Ana y Rosa')], [['ana', 2], ['rosa', 1]]);
});

test('chapter:texts da el texto de cada capítulo en su orden', async () => {
  const call = createCore({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'grafema-men-')), deps: { getFonts: async () => [] } }).invoke;
  await call('author:set', { name: 'Ana' }); const { project } = await call('project:create', { name: 'X' }); const projectId = project.id, chapterId = project.chapters[0].id;
  await call('chapter:write', { projectId, chapterId, model: { blocks: [{ t: 'p', runs: [{ text: 'Ana llegó.' }] }] } }); await call('chapter:create', { projectId, title: 'Dos' });
  const r = await call('chapter:texts', { projectId }); assert.ok(r.ok); assert.deepStrictEqual(r.chapters.map((c) => [c.title, c.text.trim()]), [[project.chapters[0].title, 'Ana llegó.'], ['Dos', '']]);
});

module.exports = () => run('biblia viva');
if (require.main === module) module.exports().then((r) => process.exit(r.failed ? 1 : 0));
