'use strict';
// Nombres de la biblia en el texto, tarjeta al pasar el ratón, lista del capítulo y apariciones en la ficha.
process.env.NODE_PATH = process.env.NODE_PATH || '/home/claude/.npm-global/lib/node_modules'; require('module').Module._initPaths();
const assert = require('assert'), path = require('path');
const { launch, register } = require('./harness');
const DM = require('../../src/shared/docmodel');
let n = 0; const ok = (s) => { n++; console.log('  ✓ ' + s); };
const SHOT = process.env.SHOTS;

(async () => {
  console.log('\n▶ biblia viva (Chromium real)');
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

    const pid = (await ids())[0], c1 = (await ids())[1];
    await p.evaluate(async (projectId) => { const b = G.bibleDefaults(), T = b.types[0], f = (l) => T.fields.find((x) => x.label.startsWith(l)).id; b.profiles.push({ id: 'ana1', typeId: T.id, name: 'Ana Torres', values: { [f('Alias')]: 'la Farera', [f('Edad')]: 34 } }, { id: 'luis1', typeId: T.id, name: 'Luis', values: {} }); await G.call('bible:write', { projectId, data: b }); }, pid);
    const c2 = (await t.call('chapter:create', { projectId: pid, title: 'La tormenta' })).chapter.id;
    await t.call('chapter:write', { projectId: pid, chapterId: c2, model: DM.sanitizeModel({ defaults: {}, blocks: [{ t: 'p', runs: [{ text: 'Nadie vio a la Farera.' }] }] }) });
    await p.evaluate(async (projectId) => { G.state.project = (await G.call('project:load', { id: projectId })).project; G.state.project.lastChapter = G.state.project.chapters[0].id; }, pid);
    await write(['Ana Torres subió al faro. Ana miró a Luis y Luis no dijo nada.', 'Una luisa creció en la terraza.']); await p.waitForTimeout(200);
    const marks = () => p.evaluate(() => { const x = CSS.highlights.get('g-bible'); return x ? [...x].map((r) => r.toString()) : []; });
    assert.deepStrictEqual(await marks(), ['Ana Torres', 'Ana', 'Luis', 'Luis']);
    await ed.click(); await p.keyboard.press('Control+End'); await p.keyboard.type(' Volvió la Farera.'); await p.waitForTimeout(700); assert.strictEqual((await marks()).at(-1), 'la Farera');
    assert.ok(!/No se pudo abrir la biblia/.test(await p.innerText('body')));
    ok('los nombres y apodos se subrayan, también los que se acaban de escribir');

    const at = await p.evaluate(() => { const b = [...CSS.highlights.get('g-bible')][1].getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
    await p.mouse.move(at[0], at[1]); await p.mouse.move(at[0] + 1, at[1]); await p.waitForSelector('.mn-card'); const card = await p.locator('.mn-card').innerText(); assert.match(card, /Ana Torres[\s\S]*3 veces en este capítulo[\s\S]*la Farera[\s\S]*34/); await shot('biblia-viva');
    await p.keyboard.press('Shift'); assert.strictEqual(await p.locator('.mn-card').count(), 0);
    await tool('Quién aparece en este capítulo'); assert.deepStrictEqual(await p.$$eval('.mn-row .grow', (x) => x.map((e) => e.textContent)), ['Ana Torres', 'Luis']);
    await p.locator('.mn-row').first().click(); await p.waitForSelector('.mn-bar'); await p.locator('.mn-block', { hasText: 'En el manuscrito' }).scrollIntoViewIfNeeded(); await p.waitForTimeout(100); assert.match(await p.locator('.mn-block', { hasText: 'En el manuscrito' }).innerText(), /Sale en 2 de 2 capítulos/); await shot('apariciones');
    ok('la tarjeta y la lista abren la ficha, y la ficha cuenta las apariciones de todo el libro');

    await p.locator('.mn-bar').nth(1).click(); await p.waitForSelector('.ed-content'); await p.waitForTimeout(200); assert.match(await ed.innerText(), /Nadie vio/); assert.deepStrictEqual(await marks(), ['la Farera']);
    await tool('No subrayar nombres de la biblia'); await p.waitForTimeout(100); assert.deepStrictEqual(await marks(), []); assert.ok(c1 !== c2);
    ok('una barra lleva a su capítulo y el subrayado se puede apagar');
    assert.deepStrictEqual(t.errors, []); ok('sin errores de consola');
    console.log(`\n${n} comprobaciones de menciones OK`);
  } catch (e) {
    console.log('  ✗ FALLO: ' + (e.stack || e).split('\n').slice(0, 14).join('\n    ')); console.log('  errores de consola:', t.errors);
    await p.screenshot({ path: '/tmp/menciones-fail.png' }); process.exitCode = 1;
  } finally { await t.close(); }
})();
