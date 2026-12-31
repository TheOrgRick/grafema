'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { test, run, assert } = require('./helpers');
const { createCore } = require('../src/main/app-core');
const { mergeBibles, repeated } = require('../src/main/saga');
const F = (id, label, kind, x) => Object.assign({ id, label, kind }, x);

test('unir biblias: funde tipos iguales, traslada campos y relaciones, y no pierde perfiles', () => {
  const a = { types: [{ id: 'A', name: 'Personaje', fields: [F('a1', 'Edad', 'number'), F('a2', 'Rol', 'list', { options: ['Héroe'] })] }], profiles: [{ id: 'p', typeId: 'A', name: 'Ana', updated: '2026-01-01', values: { a1: 30 } }, { id: 's', typeId: 'A', name: 'Viejo', updated: '2026-01-01', values: {} }] };
  const b = { types: [{ id: 'B', name: ' personaje', fields: [F('b1', 'edad', 'number'), F('b2', 'Rol', 'list', { options: ['Villano'] }), F('b3', 'Apodo', 'short')] }, { id: 'C', name: 'Nave', fields: [F('c1', 'Dueño', 'relation', { target: 'B' })] }], profiles: [{ id: 'q', typeId: 'B', name: 'ana', values: { b1: 31, b3: 'Nita' } }, { id: 'n', typeId: 'C', name: 'Aurora', values: { c1: ['q'] } }, { id: 's', typeId: 'B', name: 'Nuevo', updated: '2026-02-01', values: {} }] };
  const before = JSON.stringify([a, b]), m = mergeBibles(a, b);
  assert.strictEqual(JSON.stringify([a, b]), before, 'no cambia las originales');
  assert.deepStrictEqual(m.types.map((t) => t.id), ['A', 'C']); assert.deepStrictEqual(m.types[0].fields.map((f) => f.id), ['a1', 'a2', 'b3']); assert.deepStrictEqual(m.types[0].fields[1].options, ['Héroe', 'Villano']); assert.strictEqual(m.types[1].fields[0].target, 'A');
  const by = Object.fromEntries(m.profiles.map((p) => [p.id, p])); assert.strictEqual(m.profiles.length, 4);
  assert.deepStrictEqual(by.q.values, { a1: 31, b3: 'Nita' }); assert.strictEqual(by.q.typeId, 'A'); assert.deepStrictEqual(by.n.values, { c1: ['q'] }); assert.strictEqual(by.s.name, 'Nuevo');
  assert.deepStrictEqual(repeated(m), ['ana']); assert.strictEqual(mergeBibles(null, null), null);
});

test('saga: los libros comparten la biblia, salen con su copia y exportan sin la saga', async () => {
  const state = {}, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grafema-saga-')), core = createCore({ dataDir: dir, deps: { dialog: { open: async () => state.open, save: async () => state.save }, getFonts: async () => [] } });
  const call = async (c, d) => { const r = await core.invoke(c, d); assert.ok(r.ok, c + ': ' + JSON.stringify(r)); return r; }, fails = async (c, d) => assert.strictEqual((await core.invoke(c, d)).ok, false);
  await call('author:set', { name: 'Ana' });
  const [x, y, z] = await Promise.all(['Uno', 'Dos', 'Tres'].map(async (name) => (await call('project:create', { name })).project.id));
  const bible = (...n) => ({ types: [{ id: 't' + n[0], name: 'Personaje', fields: [] }], profiles: n.map((id) => ({ id, typeId: 't' + n[0], name: id, values: {} })) });
  const names = async (id) => ((await call('bible:read', { projectId: id })).data || { profiles: [] }).profiles.map((p) => p.name).sort();
  await call('bible:write', { projectId: x, data: bible('Marta') }); await call('bible:write', { projectId: y, data: bible('Luis') });
  await fails('saga:join', { projectId: x, withProjectId: x, name: 'S' }); await fails('saga:join', { projectId: x, withProjectId: y });
  await call('saga:join', { projectId: x, withProjectId: y, name: 'La saga' }); assert.deepStrictEqual(await names(x), ['Luis', 'Marta']);
  await call('saga:join', { projectId: z, withProjectId: x }); await fails('saga:join', { projectId: z, withProjectId: y }); assert.deepStrictEqual(await names(z), ['Luis', 'Marta']);
  const old = fs.readFileSync(path.join(dir, 'proyectos', y, 'bible.json'));
  const d = (await call('bible:read', { projectId: z })).data; d.profiles.push({ id: 'n', typeId: d.types[0].id, name: 'Nora', values: {} }); await call('bible:write', { projectId: z, data: d });
  assert.deepStrictEqual(await names(x), ['Luis', 'Marta', 'Nora']);
  fs.writeFileSync(path.join(dir, 'proyectos', y, 'bible.json'), old); assert.deepStrictEqual(await names(y), ['Luis', 'Marta', 'Nora'], 'un libro con copia vieja lee la más nueva');
  assert.strictEqual((await call('bible:read', { projectId: y })).saga.books.length, 3);
  state.save = path.join(dir, 'x.grafema'); await call('project:exportFile', { projectId: x }); state.open = [state.save]; const dup = await call('project:importFile'); assert.strictEqual((await call('project:importCopy', { token: dup.token })).project.saga, null);
  await call('saga:leave', { projectId: y }); await call('bible:write', { projectId: y, data: bible('Solo') }); assert.deepStrictEqual(await names(x), ['Luis', 'Marta', 'Nora']); assert.deepStrictEqual(await names(y), ['Solo']);
  await call('saga:rename', { projectId: x, name: 'Otra' }); assert.strictEqual((await call('project:load', { id: z })).project.saga.name, 'Otra');
  await call('saga:leave', { projectId: x }); assert.strictEqual((await call('project:load', { id: z })).project.saga, null, 'una saga de un libro se deshace');
});

module.exports = () => run('sagas');
if (require.main === module) module.exports().then((r) => process.exit(r.failed ? 1 : 0));
