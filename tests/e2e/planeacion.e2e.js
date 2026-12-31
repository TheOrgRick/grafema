'use strict';
// Tablero de escenas (crear, detectar, arrastrar, filtrar) y metas con racha e historial.
process.env.NODE_PATH = process.env.NODE_PATH || '/home/claude/.npm-global/lib/node_modules'; require('module').Module._initPaths();
const assert = require('assert'), path = require('path');
const { launch, register } = require('./harness');
const DM = require('../../src/shared/docmodel');
let n = 0; const ok = (s) => { n++; console.log('  ✓ ' + s); };
const SHOT = process.env.SHOTS;

(async () => {
  console.log('\n▶ escenas y metas (Chromium real)');
  const t = await launch({ width: 1440, height: 900 }), p = t.page, ed = p.locator('.ed-content'); p.setDefaultTimeout(6000);
  const shot = async (name) => { if (SHOT) { await p.waitForTimeout(450); await p.screenshot({ path: path.join(SHOT, name + '.png') }); } };
  const ids = () => p.evaluate(() => [G.state.project.id, G.state.project.lastChapter || G.state.project.chapters[0].id]);
  const write = async (lines) => {
    await p.evaluate(() => G.flushAll()); const [projectId, chapterId] = await ids();
    await t.call('chapter:write', { projectId, chapterId, model: DM.sanitizeModel({ defaults: {}, blocks: lines.map((x) => ({ t: 'p', runs: [{ text: x }] })) }) });
    await p.evaluate(async () => { await G.go('home'); await G.go('editor'); }); await p.waitForSelector('.ed-content'); await p.waitForTimeout(300);
  };
  try {
    await p.waitForSelector('.auth-card'); await register(t); await p.waitForSelector('.home');
    await p.getByRole('button', { name: 'Crear mi primer proyecto' }).click();
    await p.getByLabel('Nombre del proyecto').fill('El faro'); await p.getByRole('button', { name: 'Crear proyecto' }).click(); await p.waitForSelector('.ed-content');

    const [pid, c1] = await ids();
    await p.evaluate(async (projectId) => { const b = G.bibleDefaults(); b.profiles.push({ id: 'ana1', typeId: b.types[0].id, name: 'Ana Torres', values: {} }, { id: 'far1', typeId: b.types.find((x) => x.name === 'Lugar').id, name: 'El faro', values: {} }); await G.call('bible:write', { projectId, data: b }); }, pid);
    const c2 = (await t.call('chapter:create', { projectId: pid, title: 'La tormenta' })).chapter.id;
    await write(['Ana subió al faro.', '***', 'Luis esperó abajo.']); await p.evaluate(async (id) => { G.state.project = (await G.call('project:load', { id })).project; await G.go('scenes'); }, pid);

    // ---- escenas
    const cards = (i) => p.locator('.sc-col').nth(i).locator('.sc-title').allInnerTexts();
    const extra = async (part) => { await p.evaluate(() => G.flushAll()); return (await t.call('extra:read', { projectId: pid, part })).data; };
    await p.getByRole('button', { name: 'Detectar en el manuscrito' }).click(); assert.deepStrictEqual(await cards(0), ['Ana subió al faro.', 'Luis esperó abajo.']);
    await p.getByRole('button', { name: 'Añadir escena a La tormenta' }).click(); await p.getByLabel('Título').fill('Se apaga la luz'); await p.getByLabel('Resumen').fill('Nadie sabe quién bajó el interruptor.');
    await p.getByRole('dialog').getByLabel('Punto de vista').selectOption({ label: 'Ana Torres' }); await p.getByLabel('Lugar').selectOption({ label: 'El faro' }); await p.getByRole('dialog').getByLabel('Trama').fill('Misterio'); await p.getByRole('button', { name: 'Guardar', exact: true }).click();
    assert.deepStrictEqual(await cards(1), ['Se apaga la luz']); ok('detecta las escenas del texto y crea otras con personaje, lugar y trama');
    await p.locator('.sc-col').nth(1).locator('.sc-card').dragTo(p.locator('.sc-col').nth(0).locator('.sc-card').nth(1), { targetPosition: { x: 60, y: 4 } }); assert.deepStrictEqual(await cards(0), ['Ana subió al faro.', 'Se apaga la luz', 'Luis esperó abajo.']); assert.strictEqual((await extra('scenes')).scenes.find((s) => s.plot).chapterId, c1);
    await shot('escenas'); await p.getByLabel('Trama').selectOption('Misterio'); assert.deepStrictEqual(await cards(0), ['Se apaga la luz']); await p.getByLabel('Trama').selectOption(''); ok('arrastrar cambia de capítulo y de lugar, y los filtros funcionan');
    await p.locator('.sc-card').first().click(); await p.getByRole('button', { name: 'Eliminar', exact: true }).click(); assert.strictEqual(await p.locator('.sc-card').count(), 2); await p.getByRole('button', { name: 'Deshacer', exact: true }).last().click(); assert.strictEqual(await p.locator('.sc-card').count(), 3);
    await t.call('chapter:delete', { projectId: pid, chapterId: c1 }); await p.evaluate(async (id) => { G.state.project = (await G.call('project:load', { id })).project; await G.go('scenes'); }, pid); assert.strictEqual((await cards(0)).length, 3); assert.ok(await p.getByText('Sin capítulo').isVisible()); ok('eliminar se deshace, y borrar un capítulo conserva sus escenas');

    // ---- metas
    await t.call('extra:write', { projectId: pid, part: 'progress', data: { days: {} } }); await p.evaluate(() => G.go('goals')); await p.getByLabel('Meta por día').fill('5'); await p.getByLabel('Meta del libro').fill('1000'); const [due, seed] = await p.evaluate(() => { const M = GrafemaGoals, t = M.key(new Date()), d = {}; for (let i = 1; i < 120; i++) if (i % 9) d[M.shift(t, -i)] = (i * 37) % 11; for (let i = 1; i < 4; i++) d[M.shift(t, -i)] = 6; d[M.shift(t, -4)] = 1; return [M.shift(t, 9), d]; });
    await p.getByLabel('Terminar el').fill(due); assert.match(await p.locator('.gl-now').innerText(), /Escribiendo 100 al día llegas a tiempo, en 10 días/); await extra('goals');
    await t.call('extra:write', { projectId: pid, part: 'progress', data: { days: seed } });
    await p.evaluate((id) => G.go('editor', { chapterId: id }), c2); await p.waitForSelector('.gl-status:not([hidden])'); assert.strictEqual(await p.locator('.gl-status').innerText(), 'Hoy: 0 de 5');
    await ed.click(); await p.keyboard.type('Una dos tres cuatro cinco seis.'); await p.evaluate(() => G.flushAll()); assert.strictEqual(await p.locator('.gl-status').innerText(), 'Hoy: 6 de 5'); await p.getByText('Meta de hoy cumplida: 6 palabras. Llevas 4 días seguidos.').waitFor(); await shot('meta-cumplida');
    await p.locator('.gl-status').click(); await p.waitForSelector('.gl-cal'); assert.match(await p.locator('.gl-facts').innerText(), /4 días/); await shot('metas');
    await p.getByRole('button', { name: 'Descansar el domingo' }).click(); assert.deepStrictEqual((await extra('goals')).rest, [0]); ok('la meta se cuenta al escribir, avisa al cumplirse y guarda racha, fecha y descansos');
    assert.deepStrictEqual(t.errors, []); ok('sin errores de consola');
    console.log(`\n${n} comprobaciones de escenas y metas OK`);
  } catch (e) {
    console.log('  ✗ FALLO: ' + (e.stack || e).split('\n').slice(0, 14).join('\n    ')); console.log('  errores de consola:', t.errors);
    await p.screenshot({ path: '/tmp/planeacion-fail.png' }); process.exitCode = 1;
  } finally { await t.close(); }
})();
