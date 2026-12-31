'use strict';
// Historial de versiones, papelera y respaldo automático.
const fs = require('fs'), os = require('os'), path = require('path');
const { test, run, assert } = require('./helpers');
const { createCore } = require('../src/main/app-core');
const { expired } = require('../src/main/history');
const { diff } = require('../src/shared/textdiff');
const DAY = 24 * 3600 * 1000;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'gx-hist-'));
const model = (n, w) => ({ blocks: [{ t: 'p', runs: [{ text: Array(n).fill(w || 'palabra').join(' ') }] }] });
async function setup(pick) {
  const dir = tmp();
  const core = createCore({ dataDir: dir, deps: { dialog: { open: async () => pick || null, save: async () => null } } });
  const ok = async (c, d) => { const r = await core.invoke(c, d); assert.ok(r.ok, c + ': ' + r.message); return r; };
  await ok('author:set', { name: 'Ana' });
  const { project } = await ok('project:create', { name: 'La noche / larga' });
  const k = { projectId: project.id, chapterId: project.chapters[0].id };
  return { dir, core, ok, k, pdir: path.join(dir, 'proyectos', project.id) };
}
const text = (r) => r.model.blocks.map((b) => b.runs.map((x) => x.text || '').join('')).join('\n');

test('escribir seguido no llena el historial, pero un borrado grande siempre deja versión', async () => {
  const { ok, k } = await setup();
  const list = async () => (await ok('history:list', k)).chapters[0].versions;
  await ok('chapter:write', { ...k, model: model(100) });
  assert.strictEqual((await list()).length, 0, 'un capítulo vacío no se guarda como versión');
  await ok('chapter:write', { ...k, model: model(110) });
  await ok('chapter:write', { ...k, model: model(120) });
  assert.strictEqual((await list()).length, 1);
  await ok('chapter:write', { ...k, model: model(3) });
  const v = await list();
  assert.deepStrictEqual(v.map((x) => x.words), [120, 100]);
});
test('restaurar una versión devuelve el texto y conserva el que había', async () => {
  const { ok, k } = await setup();
  await ok('chapter:write', { ...k, model: model(60, 'antes') });
  const { versionId } = await ok('history:save', k);
  await ok('chapter:write', { ...k, model: model(70, 'despues') });
  const r = await ok('history:restore', { ...k, versionId });
  assert.strictEqual(r.project.chapters[0].words, 60);
  assert.match(text(await ok('chapter:read', k)), /^antes/);
  const kept = (await ok('history:list', k)).chapters[0].versions.find((x) => x.kind === 'r');
  assert.match(text(await ok('history:read', { ...k, versionId: kept.id })), /^despues/);
});
test('una versión dañada o inventada no toca el capítulo', async () => {
  const { ok, core, k, pdir } = await setup();
  await ok('chapter:write', { ...k, model: model(60) });
  const { versionId } = await ok('history:save', k);
  fs.writeFileSync(path.join(pdir, 'history', k.chapterId, versionId + '.docx'), 'basura');
  assert.strictEqual((await core.invoke('history:restore', { ...k, versionId })).ok, false);
  for (const bad of ['../../project', '..', '', null]) assert.strictEqual((await core.invoke('history:read', { ...k, versionId: bad })).ok, false);
  assert.match(text(await ok('chapter:read', k)), /^palabra/);
});
test('limpieza: todo en 24 h, una por día en un mes, una por semana después; las tuyas nunca', () => {
  const now = new Date(2026, 5, 15, 12).getTime(), v = (ago, kind) => ({ ms: now - ago, kind: kind || 'a' });
  const h = 3600 * 1000;
  assert.deepStrictEqual(expired([v(h), v(2 * h), v(3 * h)], now), []);
  const gone = expired([v(3 * DAY), v(3 * DAY + h), v(3 * DAY + 2 * h, 'm')], now);
  assert.deepStrictEqual(gone.map((x) => now - x.ms), [3 * DAY + h]);
  assert.ok(expired(Array.from({ length: 28 }, (_, i) => v((40 + i) * DAY)), now).length >= 23);
});
test('papelera de capítulos: recupera el texto en su lugar y con su historial', async () => {
  const { ok, core, k } = await setup();
  await ok('chapter:write', { ...k, model: model(60, 'uno') }); await ok('history:save', k);
  await ok('chapter:create', { projectId: k.projectId, title: 'Dos' });
  await ok('chapter:delete', k);
  assert.deepStrictEqual((await ok('history:list', k)).trash.map((c) => [c.title, c.words, c.daysLeft]), [['Capítulo 1', 60, 30]]);
  const { project } = await ok('trash:restoreChapter', k);
  assert.deepStrictEqual(project.chapters.map((c) => c.title), ['Capítulo 1', 'Dos']);
  assert.match(text(await ok('chapter:read', k)), /^uno/);
  const l = await ok('history:list', k);
  assert.strictEqual(l.trash.length, 0); assert.strictEqual(l.chapters[0].versions.length, 1);
  assert.strictEqual((await core.invoke('trash:purgeChapter', k)).ok, false, 'no se puede purgar un capítulo vivo');
  assert.strictEqual((await core.invoke('trash:restoreChapter', k)).ok, false);
});
test('papelera de proyectos: recuperar, y borrar solo lo que pasó de 30 días', async () => {
  const { ok, core, dir, k } = await setup();
  await ok('chapter:write', { ...k, model: model(60) });
  const id = k.projectId;
  await ok('project:delete', { id });
  assert.strictEqual((await ok('project:list')).projects.length, 0);
  assert.deepStrictEqual((await ok('trash:projects')).projects.map((p) => [p.name, p.words]), [['La noche / larga', 60]]);
  await ok('trash:restoreProject', { id });
  assert.strictEqual((await ok('project:list')).projects[0].words, 60);
  await ok('project:delete', { id });
  const meta = path.join(dir, 'papelera', id, 'borrado.json');
  fs.writeFileSync(meta, '{}'); await ok('trash:projects');
  assert.ok(fs.existsSync(meta), 'sin fecha legible no se borra');
  fs.writeFileSync(meta, JSON.stringify({ deleted: new Date(Date.now() - 31 * DAY).toISOString() }));
  assert.strictEqual((await ok('trash:projects')).projects.length, 0);
  assert.ok(!fs.existsSync(path.dirname(meta)));
  assert.strictEqual((await core.invoke('trash:purgeProject', { id: '..' })).ok, false);
});
test('respaldo: escribe lo que cambió, conserva 7, se puede importar y avisa si falta la carpeta', async () => {
  const out = tmp();
  const { ok, core, k, pdir } = await setup([out]);
  await ok('chapter:write', { ...k, model: model(60, 'respaldo') });
  fs.writeFileSync(path.join(out, 'mi archivo.grafema'), 'ajeno');
  for (let d = 1; d <= 9; d++) fs.writeFileSync(path.join(out, `Viejo [${k.projectId}] 2020-01-0${d}.grafema`), 'x');
  for (const f of fs.readdirSync(out)) fs.utimesSync(path.join(out, f), new Date(0), new Date(0));
  const r = await ok('backup:choose'); assert.strictEqual(r.last.error, '');
  const mine = () => fs.readdirSync(out).filter((f) => f.includes(k.projectId)).sort();
  assert.strictEqual(mine().length, 7);
  assert.ok(fs.existsSync(path.join(out, 'mi archivo.grafema')), 'no toca archivos ajenos');
  const file = path.join(out, mine().find((f) => f.startsWith('La noche _ larga')));
  const imp = await createCore({ dataDir: tmp() }).invoke('project:importFile', { path: file }); assert.ok(imp.ok && imp.project.chapters[0].words === 60);
  fs.writeFileSync(file, 'marca'); core.runBackup();
  assert.strictEqual(fs.readFileSync(file, 'utf8'), 'marca', 'sin cambios no se reescribe');
  const later = new Date(Date.now() + 5000); fs.utimesSync(path.join(pdir, 'project.json'), later, later); core.runBackup();
  assert.notStrictEqual(fs.readFileSync(file, 'utf8'), 'marca');
  await ok('config:set', { backupDir: '/otra', theme: 'light' });
  assert.strictEqual((await ok('backup:status')).dir, out, 'la interfaz no puede cambiar la carpeta por su cuenta');
  fs.rmSync(out, { recursive: true });
  assert.match(core.runBackup().error, /carpeta de respaldo/);
});
test('comparar textos: marca solo lo que cambió', () => {
  const show = (a, b) => diff(a, b).map((p) => p.map((x) => ({ same: '', del: '-', ins: '+' }[x.t] + x.v)).join('|'));
  assert.deepStrictEqual(show(['hola gran mundo', 'fin'], ['hola mundo', 'nuevo', 'fin']), ['hola |-gran |mundo', '+nuevo', 'fin']);
  assert.deepStrictEqual(show([], ['x']), ['+x']); assert.deepStrictEqual(show(['x'], ['x']), ['x']);
});
module.exports = () => run('historial, papelera y respaldo');
if (require.main === module) module.exports().then((r) => process.exit(r.failed ? 1 : 0));
