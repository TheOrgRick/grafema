'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { test, run, assert } = require('./helpers');
const { createCore } = require('../src/main/app-core');
const M = require('../src/shared/goals');

test('ritmo hasta la fecha: descansos, hoy, atraso y meta cumplida', () => {
  const g = { target: 1000, deadline: '2027-01-10', rest: [0, 6] }; // jueves 31-dic a domingo 10-ene: 7 días hábiles
  assert.deepStrictEqual(M.plan(g, 300, '2026-12-31', 0), { left: 700, state: 'on', days: 7, perDay: 100 });
  assert.strictEqual(M.plan(g, 350, '2026-12-31', 50).perDay, 100, 'lo escrito hoy no cambia la cuota de hoy');
  assert.strictEqual(M.plan(g, 1000, '2027-02-01').state, 'done'); assert.strictEqual(M.plan(g, 10, '2027-02-01').state, 'late'); assert.strictEqual(M.plan({ target: 5 }, 1, '2027-02-01').state, 'open'); assert.strictEqual(M.plan({}, 1, '2027-02-01'), null);
  assert.strictEqual(M.plan({ target: 9, deadline: '2027-01-03', rest: [0, 6] }, 1, '2027-01-02').state, 'late', 'solo quedan días de descanso');
  assert.deepStrictEqual(M.sanitize({ daily: -4, target: 'x', deadline: '2027-02-31', rest: [0, 0, 9, '1', 1, 2, 3, 4, 5, 6] }), { daily: 0, target: 0, deadline: '', rest: [0, 1, 2, 3, 4, 5] });
});
test('constancia: el descanso y el día en curso no rompen la racha', () => {
  const d = { '2026-12-24': 500, '2026-12-25': 500, '2026-12-28': 600, '2026-12-29': 500, '2026-12-30': 700 }, g = { daily: 500, rest: [0, 6] };
  assert.strictEqual(M.streak(d, g, '2026-12-31'), 5); assert.strictEqual(M.streak(Object.assign({ '2026-12-31': 500 }, d), g, '2026-12-31'), 6);
  assert.strictEqual(M.streak(d, { daily: 500 }, '2026-12-31'), 3); assert.strictEqual(M.streak(d, g, '2027-01-04'), 0); assert.strictEqual(M.streak({}, g, '2026-12-31'), 0);
});
test('detecta las escenas separadas de un capítulo', () => {
  assert.deepStrictEqual(M.detectScenes('Ana llegó.\nTarde.\n* * *\nLuis no.\n\n#\n***\nFin.'), ['Ana llegó. Tarde.', 'Luis no.', 'Fin.']); assert.deepStrictEqual(M.detectScenes(' \n'), []); assert.ok(M.detectScenes('palabra '.repeat(40))[0].endsWith('palabra…'));
});
test('cada guardado suma al día lo escrito y borrar lo descuenta', async () => {
  const call = createCore({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'grafema-met-')), deps: { getFonts: async () => [] } }).invoke;
  await call('author:set', { name: 'Ana' }); const { project } = await call('project:create', { name: 'X' }); const projectId = project.id, chapterId = project.chapters[0].id;
  const write = (text) => call('chapter:write', { projectId, chapterId, model: { blocks: [{ t: 'p', runs: [{ text }] }] } });
  assert.strictEqual((await write('uno dos tres')).today, 3); assert.strictEqual((await write('uno dos tres cuatro')).today, 4); assert.strictEqual((await write('uno')).today, 1);
  const { data } = await call('extra:read', { projectId, part: 'progress' }); assert.deepStrictEqual(data, { days: { [M.key(new Date())]: 1 } });
});

module.exports = () => run('metas y escenas');
if (require.main === module) module.exports().then((r) => process.exit(r.failed ? 1 : 0));
