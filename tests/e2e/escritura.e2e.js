'use strict';
// Raya y comillas al teclear, revisión de diálogos, recortes, reordenar arrastrando y lectura en voz alta.
process.env.NODE_PATH = process.env.NODE_PATH || '/home/claude/.npm-global/lib/node_modules'; require('module').Module._initPaths();
const assert = require('assert'), path = require('path');
const { launch, register } = require('./harness');
const DM = require('../../src/shared/docmodel');
let n = 0; const ok = (s) => { n++; console.log('  ✓ ' + s); };
const SHOT = process.env.SHOTS;

(async () => {
  console.log('\n▶ escritura rápida (Chromium real)');
  const t = await launch({ width: 1440, height: 900 }), p = t.page, ed = p.locator('.ed-content'); p.setDefaultTimeout(6000);
  const shot = async (name) => { if (SHOT) { await p.waitForTimeout(450); await p.screenshot({ path: path.join(SHOT, name + '.png') }); } };
  const ids = () => p.evaluate(() => [G.state.project.id, G.state.project.lastChapter || G.state.project.chapters[0].id]);
  const read = async () => { await p.evaluate(() => G.flushAll()); const [projectId, chapterId] = await ids(); return (await t.call('chapter:read', { projectId, chapterId })).model; };
  const text = async () => DM.plainText(await read()).trim();
  const write = async (lines) => {
    await p.evaluate(() => G.flushAll()); const [projectId, chapterId] = await ids();
    await t.call('chapter:write', { projectId, chapterId, model: DM.sanitizeModel({ defaults: {}, blocks: lines.map((x) => ({ t: 'p', runs: [{ text: x }] })) }) });
    await p.evaluate(async () => { await G.go('home'); await G.go('editor'); }); await p.waitForSelector('.ed-content'); await p.waitForTimeout(300);
  };
  const tool = async (name) => { await p.getByRole('button', { name: 'Herramientas de escritura' }).click(); await p.getByRole('menuitem', { name }).click(); };
  try {
    await p.waitForSelector('.auth-card'); await register(t); await p.waitForSelector('.home');
    await p.getByRole('button', { name: 'Crear mi primer proyecto' }).click();
    await p.getByLabel('Nombre del proyecto').fill('El faro'); await p.getByRole('button', { name: 'Crear proyecto' }).click(); await p.waitForSelector('.ed-content');

    await ed.click(); await p.keyboard.type('-Hola -dijo Ana-. Lee "El faro"...'); assert.strictEqual(await text(), '—Hola —dijo Ana—. Lee “El faro”…');
    await p.keyboard.press('Enter'); await p.keyboard.type('"'); assert.match(await text(), /“$/); await p.keyboard.press('Control+z'); assert.match(await text(), /"$/);
    ok('al escribir salen raya, comillas y puntos suspensivos, y Ctrl+Z devuelve lo tecleado');

    await write(['- Hola - dijo Ana -. Ven.', '—Voy. —Respondió él.', 'Vienes? No.']); await tool('Revisar diálogos y signos'); await shot('revisor');
    const total = await p.locator('.wr-item').count(); await p.locator('.wr-item').first().getByRole('button', { name: 'Corregir' }).click(); assert.strictEqual(await p.locator('.wr-item').count(), total - 1);
    await p.getByRole('button', { name: 'Corregir todo' }).click(); assert.strictEqual(await p.locator('.wr-item').count(), 1, 'queda la que se arregla a mano');
    await p.getByRole('button', { name: 'Ir al texto' }).click(); assert.strictEqual(await p.evaluate(() => getSelection().toString()), '?');
    assert.deepStrictEqual((await text()).split('\n').filter(Boolean), ['—Hola —dijo Ana—. Ven.', '—Voy —respondió él.', 'Vienes? No.']);
    ok('el revisor corrige uno o todos y deja a mano lo que no puede decidir');

    await write(['Primero queda.', 'Esto se va.', 'Final.']);
    const pick = (i) => p.evaluate((k) => { const e = document.querySelectorAll('.ed-content p')[k], r = document.createRange(); r.selectNodeContents(e); const s = getSelection(); document.querySelector('.ed-content').focus(); s.removeAllRanges(); s.addRange(r); }, i);
    await p.getByRole('tab', { name: 'Recortes' }).click(); await pick(1); await p.locator('.wr-actions').getByRole('button', { name: 'Cortar' }).click(); await p.waitForSelector('.wr-clip');
    assert.ok(!/se va/.test(await text())); await shot('recortes');
    await p.evaluate(async () => { await G.go('home'); await G.go('editor'); }); await p.getByRole('tab', { name: 'Recortes' }).click(); await p.waitForSelector('.wr-clip'); await ed.click(); await p.keyboard.press('Control+End'); await p.getByRole('button', { name: 'Insertar recorte' }).click(); assert.match(await text(), /Final\.\s*Esto se va\./);
    await p.getByRole('button', { name: 'Eliminar recorte' }).click(); assert.strictEqual(await p.locator('.wr-clip').count(), 0); await p.getByRole('button', { name: 'Deshacer', exact: true }).last().click(); await p.waitForSelector('.wr-clip');
    ok('un recorte sale del texto, sobrevive al salir, vuelve al cursor y su borrado se deshace');

    await p.getByRole('tab', { name: 'Capítulos' }).click();
    const pid = (await ids())[0]; for (const title of ['Dos', 'Tres']) await t.call('chapter:create', { projectId: pid, title });
    await p.evaluate(async (projectId) => { G.state.project = (await G.call('project:load', { id: projectId })).project; await G.go('home'); await G.go('editor'); }, pid); await p.waitForSelector('.ch-item >> nth=2');
    const order = () => p.$$eval('.ch-item', (x) => x.map((e) => e.dataset.id)); const before = await order();
    await p.locator('.ch-item').nth(2).dragTo(p.locator('.ch-item').nth(0), { targetPosition: { x: 40, y: 3 } }); await p.waitForFunction((id) => document.querySelector('.ch-item').dataset.id === id, before[2]);
    assert.deepStrictEqual((await t.call('project:load', { id: pid })).project.chapters.map((c) => c.id), [before[2], before[0], before[1]]);
    ok('arrastrar un capítulo cambia el orden y queda guardado');

    await p.evaluate(() => { // voz simulada: el equipo de pruebas no tiene ninguna
      window.said = []; let cur = null; const s = { getVoices: () => [{ name: 'Nube', lang: 'es-MX', localService: false }, { name: 'Sabina', lang: 'es-MX', localService: true }], speak(u) { said.push(u.text); cur = u; }, cancel() { cur = null; }, next() { cur.onend(); }, addEventListener() {} };
      Object.defineProperty(window, 'speechSynthesis', { value: s, configurable: true }); window.SpeechSynthesisUtterance = function (x) { this.text = x; };
    });
    const first = await p.evaluate(() => G.state.project.chapters.find((c) => c.title !== 'Dos' && c.title !== 'Tres').id); await p.locator(`.ch-item[data-id="${first}"] .ch-main`).click(); await p.waitForTimeout(200);
    await write(['Una noche. Dos barcos.', 'Tres luces.']); await tool(/Leer en voz alta/); await p.waitForSelector('.wr-read:not([hidden])');
    assert.deepStrictEqual(await p.$$eval('.wr-voice option', (x) => x.map((o) => o.value)), ['Sabina'], 'solo voces del equipo');
    await p.evaluate(() => speechSynthesis.next()); await shot('lectura'); assert.deepStrictEqual(await p.evaluate(() => said), ['Una noche.', 'Dos barcos.']); assert.strictEqual(await p.evaluate(() => [...CSS.highlights.get('g-read')][0].toString()), 'Dos barcos.');
    await p.getByRole('button', { name: 'Pausar' }).click(); await p.getByRole('button', { name: 'Seguir leyendo' }).click(); assert.strictEqual(await p.evaluate(() => said.at(-1)), 'Dos barcos.');
    await p.evaluate(() => { speechSynthesis.next(); speechSynthesis.next(); }); assert.ok(await p.locator('.wr-read').isHidden(), 'termina al acabar el capítulo');
    ok('la lectura avanza por oraciones, las resalta, se pausa y termina sola');
    assert.deepStrictEqual(t.errors, []); ok('sin errores de consola');
    console.log(`\n${n} comprobaciones de escritura OK`);
  } catch (e) {
    console.log('  ✗ FALLO: ' + (e.stack || e).split('\n').slice(0, 14).join('\n    ')); console.log('  errores de consola:', t.errors);
    await p.screenshot({ path: '/tmp/escritura-fail.png' }); process.exitCode = 1;
  } finally { await t.close(); }
})();
