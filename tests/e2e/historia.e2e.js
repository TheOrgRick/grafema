'use strict';
// Tablero del misterio, cambios de personaje por capítulo y copia para lectores beta con sus comentarios de vuelta.
process.env.NODE_PATH = process.env.NODE_PATH || '/home/claude/.npm-global/lib/node_modules'; require('module').Module._initPaths();
const assert = require('assert'), fs = require('fs'), path = require('path');
const { launch, register } = require('./harness');
const DM = require('../../src/shared/docmodel');
let n = 0; const ok = (s) => { n++; console.log('  ✓ ' + s); };
const SHOT = process.env.SHOTS;

(async () => {
  console.log('\n▶ misterio, cambios y lectores (Chromium real)');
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

    const [pid, c1] = await ids(), c2 = (await t.call('chapter:create', { projectId: pid, title: 'La tormenta' })).chapter.id; const doc = (x) => DM.sanitizeModel({ defaults: {}, blocks: [{ t: 'p', runs: [{ text: x }] }] });
    await t.call('chapter:write', { projectId: pid, chapterId: c1, model: doc('El reloj estaba parado. Eva callaba.') }); await t.call('chapter:write', { projectId: pid, chapterId: c2, model: doc('Eva miró el reloj con el brazo vendado.') });
    await p.evaluate(async (projectId) => { const b = G.bibleDefaults(), T = b.types.find((x) => x.name === 'Sospechoso'), f = (r) => T.fields.find((x) => r.test(x.label)).id; b.profiles.push({ id: 'eva1', typeId: T.id, name: 'Eva', values: { [f(/culpable/)]: true, [f(/Móvil/)]: 'Celos' } }, { id: 'leo1', typeId: T.id, name: 'Leo', values: {} }); await G.call('bible:write', { projectId, data: b }); G.state.project = (await G.call('project:load', { id: projectId })).project; await G.go('mystery'); }, pid);

    await p.waitForSelector('.my-warn'); assert.match(await p.locator('.my-warn').innerText(), /Ninguna pista verdadera señala a Eva[\s\S]*Leo no tiene móvil/);
    await p.getByRole('button', { name: 'Nueva pista' }).click(); await p.getByLabel('Pista', { exact: true }).fill('El reloj parado'); await p.getByLabel('Se siembra en').selectOption(c1); await p.getByLabel('Señala a').selectOption('eva1'); await p.getByRole('button', { name: 'Guardar', exact: true }).click();
    await p.getByText('«El reloj parado» se siembra y nunca se explica.').click(); await p.getByLabel('Se revela en').selectOption(c2); await p.getByRole('button', { name: 'Guardar', exact: true }).click(); assert.strictEqual(await p.locator('.my-warn li').count(), 1); assert.strictEqual(await p.locator('.my-table tbody .my-dot').count(), 2); await shot('misterio');
    await p.evaluate(() => G.flushAll()); await p.evaluate(() => G.go('home')); await p.evaluate(() => G.go('mystery')); await p.waitForSelector('.my-table'); assert.ok((await t.call('bible:read', { projectId: pid })).data.profiles.some((x) => x.name === 'El reloj parado')); ok('las pistas se siembran, se revelan y avisan de lo que falta');

    await p.evaluate(() => G.go('bible', { select: 'eva1' })); await p.getByRole('button', { name: 'Añadir cambio' }).click(); await p.getByLabel('Desde qué capítulo').selectOption(c2); await p.getByLabel('Qué cambia').fill('Herida'); await p.getByLabel('Cómo queda').fill('Brazo vendado'); await p.locator('.chg-row').scrollIntoViewIfNeeded(); await shot('cambios');
    await p.locator('.bb-item', { hasText: 'Leo' }).click(); await p.locator('.bb-item', { hasText: 'Eva' }).click(); await p.waitForSelector('.chg-row'); assert.strictEqual(await p.getByLabel('Cómo queda').inputValue(), 'Brazo vendado');
    const card = async (id) => { await p.evaluate((x) => G.go('editor', { chapterId: x }), id); await p.waitForFunction(() => CSS.highlights.has('g-bible')); await p.waitForTimeout(300); const at = await p.evaluate(() => { const b = [...CSS.highlights.get('g-bible')].find((r) => r.toString() === 'Eva').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }); await p.mouse.move(at[0], at[1]); await p.mouse.move(at[0] + 1, at[1]); await p.waitForSelector('.mn-card'); return p.locator('.mn-card').innerText(); };
    assert.ok(!/Herida/.test(await card(c1))); assert.match(await card(c2), /Herida\s*Brazo vendado/); ok('la tarjeta muestra al personaje como está en cada capítulo');

    await p.evaluate(() => G.go('readers')); const html = path.join(t.dir, 'copia.html'); t.state.saveResult = html; await p.getByRole('button', { name: 'Copia para un lector' }).click(); await p.getByLabel('Quién la va a leer').fill('Luis'); await p.getByRole('button', { name: 'Crear copia' }).click(); await p.getByText(/Copia guardada/).waitFor();
    const r = await p.context().browser().newPage({ viewport: { width: 1100, height: 800 }, acceptDownloads: true }), errs = []; r.on('pageerror', (e) => errs.push(e.message)); r.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); await r.goto('file://' + html);
    const comment = async () => { await r.evaluate(() => { const n = document.querySelectorAll('.text p')[1].firstChild, g = document.createRange(); g.setStart(n, 0); g.setEnd(n, 17); const s = getSelection(); s.removeAllRanges(); s.addRange(g); }); await r.getByRole('button', { name: 'Comentar', exact: true }).click(); };
    await comment(); await r.getByLabel('Comentario').fill('Aquí sentí <b>frío</b>.'); await r.locator('[data-q="0"]').fill('En ninguno.'); if (SHOT) await r.screenshot({ path: path.join(SHOT, 'copia-lector.png') });
    await r.reload(); assert.strictEqual(await r.getByLabel('Comentario').inputValue(), 'Aquí sentí <b>frío</b>.', 'sigue al volver a abrir'); const [dl] = await Promise.all([r.waitForEvent('download'), r.getByRole('button', { name: 'Guardar mis comentarios' }).click()]); assert.strictEqual(dl.suggestedFilename(), 'Comentarios de Luis.json'); const back = path.join(t.dir, 'luis.json'); await dl.saveAs(back); assert.deepStrictEqual(errs, []); await r.close(); ok('la copia se lee y se comenta en el navegador, y conserva lo escrito');

    t.state.openResult = [back]; await p.getByRole('button', { name: 'Añadir comentarios' }).click(); await p.waitForSelector('.rd-item'); assert.match(await p.locator('.bt-body').innerText(), /2\. La tormenta[\s\S]*Eva miró el reloj[\s\S]*Aquí sentí <b>frío<\/b>\.[\s\S]*En ninguno\./); await shot('lectores');
    await p.locator('.rd-quote').click(); await p.waitForSelector('.findbar:not([hidden])'); await p.waitForTimeout(200); assert.strictEqual(await p.evaluate(() => [...CSS.highlights.get('g-find-cur')][0].toString()), 'Eva miró el reloj');
    await p.evaluate(() => G.go('readers')); await p.getByLabel('Atendido').click(); await p.getByText('No queda nada pendiente.').waitFor(); ok('los comentarios vuelven a su sitio en el manuscrito y se marcan como atendidos');
    assert.deepStrictEqual(t.errors, []); ok('sin errores de consola');
    console.log(`\n${n} comprobaciones de misterio, cambios y lectores OK`);
  } catch (e) {
    console.log('  ✗ FALLO: ' + (e.stack || e).split('\n').slice(0, 14).join('\n    ')); console.log('  errores de consola:', t.errors);
    await p.screenshot({ path: '/tmp/historia-fail.png' }); process.exitCode = 1;
  } finally { await t.close(); }
})();
