'use strict';
// Buscar y reemplazar en todo el libro, repeticiones y EPUB con portada.
process.env.NODE_PATH = process.env.NODE_PATH || '/home/claude/.npm-global/lib/node_modules'; require('module').Module._initPaths();
const assert = require('assert'), fs = require('fs'), path = require('path');
const { launch, register } = require('./harness');
const DM = require('../../src/shared/docmodel');
let n = 0; const ok = (s) => { n++; console.log('  ✓ ' + s); };
const SHOT = process.env.SHOTS;

(async () => {
  console.log('\n▶ todo el libro y EPUB (Chromium real)');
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

    const [pid] = await ids(), c2 = (await t.call('chapter:create', { projectId: pid, title: 'La tormenta' })).chapter.id;
    await t.call('chapter:write', { projectId: pid, chapterId: c2, model: DM.sanitizeModel({ defaults: {}, blocks: [{ t: 'p', runs: [{ text: 'La luz del faro. Otra luz. De repente, la luz se apagó. De repente, nada. De repente, lentamente, la marea. Otra marea. La marea alta.' }] }] }) });
    await p.evaluate(async (projectId) => { const b = G.bibleDefaults(); b.profiles.push({ id: 'far1', typeId: b.types.find((x) => x.name === 'Lugar').id, name: 'Faro viejo', values: {} }); await G.call('bible:write', { projectId, data: b }); G.state.project = (await G.call('project:load', { id: projectId })).project; G.state.project.lastChapter = G.state.project.chapters[0].id; }, pid);
    await write(['El faro seguía en pie.', 'Faros hay muchos.']);

    await ed.click(); await p.keyboard.press('Control+Shift+B'); await p.waitForSelector('.bt'); await p.getByLabel('Buscar en todo el libro').fill('faro'); await p.getByText('3 coincidencias en 2 capítulos.').waitFor(); assert.strictEqual(await p.locator('.bt-hit').count(), 4);
    await p.getByLabel('Palabra completa').check(); await p.getByText('2 coincidencias en 2 capítulos.').waitFor(); await shot('buscar-libro');
    await p.locator('.bt-hit').nth(1).click(); await p.waitForSelector('.findbar:not([hidden])'); await p.waitForTimeout(200); assert.match(await ed.innerText(), /La luz/); assert.strictEqual(await p.evaluate(() => [...CSS.highlights.get('g-find-cur')][0].toString()), 'faro'); ok('busca en capítulos y biblia, y abre el capítulo en la coincidencia');

    await p.evaluate(() => G.go('booktext', { q: 'luz' })); await p.getByText('3 coincidencias en 1 capítulo.').waitFor(); await p.getByLabel('Reemplazar por').fill('lámpara'); await p.getByRole('button', { name: 'Reemplazar en todo el libro' }).click(); await p.getByRole('dialog').getByRole('button', { name: 'Reemplazar' }).click();
    await p.getByText('3 cambios hechos.').waitFor(); const text = async () => DM.plainText((await t.call('chapter:read', { projectId: pid, chapterId: c2 })).model); assert.match(await text(), /La lámpara del faro. Otra lámpara/); await p.getByRole('button', { name: 'Deshacer', exact: true }).last().click(); await p.getByText('3 coincidencias en 1 capítulo.').waitFor(); assert.match(await text(), /^La luz del faro/); ok('reemplaza en el libro y se puede deshacer');

    await p.getByRole('radio', { name: 'Repeticiones' }).click(); await p.getByText('Muletillas').waitFor(); assert.match(await p.locator('.bt-body').innerText(), /marea\s*2[\s\S]*de repente\s*3/); await shot('repeticiones');
    await p.locator('.bt-word', { hasText: 'de repente' }).first().click(); await p.getByText('3 coincidencias en 1 capítulo.').waitFor(); ok('las repeticiones llevan a donde aparecen');

    await p.evaluate(() => G.go('export')); await p.waitForSelector('.ex-cover'); const png = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 160; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#234'; x.fillRect(0, 0, 160, 256); return c.toDataURL('image/png').split(',')[1]; });
    await p.locator('input[aria-label="Imagen de portada"]').setInputFiles({ name: 'portada.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }); await p.waitForSelector('.ex-cover img');
    const out = path.join(t.dir, 'x.epub'); t.state.saveResult = out; const btn = p.getByRole('button', { name: 'EPUB', exact: true }); await btn.scrollIntoViewIfNeeded(); await shot('epub'); await btn.click(); await p.getByText(/EPUB guardado/).waitFor();
    const z = require('../../src/main/zip').readZip(fs.readFileSync(out)); assert.ok(z.has('OEBPS/cover.jpg') && z.has('OEBPS/c2.xhtml')); if (process.env.EPUB_OUT) fs.copyFileSync(out, process.env.EPUB_OUT); ok('exporta el EPUB con la portada elegida');
    assert.deepStrictEqual(t.errors, []); ok('sin errores de consola');
    console.log(`\n${n} comprobaciones de todo el libro y EPUB OK`);
  } catch (e) {
    console.log('  ✗ FALLO: ' + (e.stack || e).split('\n').slice(0, 14).join('\n    ')); console.log('  errores de consola:', t.errors);
    await p.screenshot({ path: '/tmp/libro-fail.png' }); process.exitCode = 1;
  } finally { await t.close(); }
})();
