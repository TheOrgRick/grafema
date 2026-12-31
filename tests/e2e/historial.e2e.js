'use strict';
const assert = require('assert');
const { launch, register } = require('./harness');
const ok = (n) => console.log('  ✓ ' + n);
(async () => {
  console.log('\n▶ historial y papelera (Chromium real)');
  const t = await launch({ width: 1280, height: 800 }); const p = t.page;
  const shot = (n) => (process.env.SHOTS ? p.waitForTimeout(400).then(() => p.screenshot({ path: process.env.SHOTS + '/' + n + '.png' })) : null);
  try {
    await p.waitForSelector('.auth-card'); await register(t); await p.waitForSelector('.home');
    await p.getByRole('button', { name: 'Crear mi primer proyecto' }).click(); await p.getByLabel('Nombre del proyecto').fill('Novela'); await p.getByRole('button', { name: 'Crear proyecto' }).click();
    await p.waitForSelector('.ed-content'); await p.locator('.ed-content').click();
    await p.keyboard.type('La lluvia caía sobre el puerto viejo.');
    await p.locator('[data-nav=history]').click(); await p.waitForSelector('.hs');
    await p.getByRole('button', { name: 'Guardar versión' }).click(); await p.waitForSelector('.hs-item');
    ok('guardar una versión a mano');
    await p.locator('[data-nav=editor]').click(); await p.waitForSelector('.ed-content'); await p.locator('.ed-content').click(); await p.keyboard.press('Control+End');
    await p.keyboard.type(' Nadie esperaba el barco.');
    await p.locator('[data-nav=history]').click(); await p.locator('.hs-item').first().click(); await p.waitForSelector('.hs-text ins');
    assert.match(await p.locator('.hs-text ins').innerText(), /Nadie esperaba el barco/); await shot('historial'); ok('la comparación marca lo escrito después');
    await p.getByRole('button', { name: 'Recuperar esta versión' }).click();
    await p.waitForFunction(() => document.querySelectorAll('.hs-item').length >= 2);
    await p.locator('[data-nav=editor]').click(); await p.waitForSelector('.ed-content');
    assert.strictEqual((await p.locator('.ed-content').innerText()).trim(), 'La lluvia caía sobre el puerto viejo.'); ok('recuperar una versión cambia el capítulo');
    await p.getByRole('button', { name: 'Acciones del capítulo Capítulo 1' }).click(); await p.getByRole('menuitem', { name: 'Eliminar capítulo' }).click(); await p.getByRole('button', { name: 'Eliminar capítulo' }).click();
    await p.getByRole('button', { name: 'Ver papelera' }).click(); await p.waitForSelector('.hs-trash'); await shot('papelera');
    await p.locator('.hs-trash').getByRole('button', { name: 'Recuperar' }).click();
    await p.waitForFunction(() => !document.querySelector('.hs-trash')); ok('eliminar y recuperar un capítulo');
    await p.locator('[data-nav=home]').click(); await p.waitForSelector('.home');
    await p.getByRole('button', { name: 'Más acciones de Novela' }).click(); await p.getByRole('menuitem', { name: 'Eliminar' }).click(); await p.getByRole('button', { name: 'Eliminar proyecto' }).click();
    await p.waitForSelector('.empty-home');
    await p.getByRole('button', { name: 'Papelera', exact: true }).click(); await p.locator('.hs-trash').getByRole('button', { name: 'Recuperar' }).click();
    await p.waitForSelector('.proj-card'); await p.keyboard.press('Escape'); ok('eliminar y recuperar un proyecto');
    t.state.openResult = [t.dir + '/respaldos']; require('fs').mkdirSync(t.state.openResult[0]);
    await p.locator('[data-nav=settings]').click(); await p.locator('.st-cat', { hasText: 'Respaldo' }).click(); await p.getByRole('button', { name: 'Elegir carpeta' }).click();
    await p.getByText('Último respaldo').waitFor(); await p.getByText('Último respaldo').scrollIntoViewIfNeeded(); await shot('respaldo');
    assert.strictEqual(require('fs').readdirSync(t.state.openResult[0]).length, 1); ok('activar el respaldo automático');
    assert.deepStrictEqual(t.errors, [], t.errors.join('\n')); ok('sin errores de consola');
  } catch (e) { console.log('  ✗ FALLO: ' + (e.stack || e).split('\n').slice(0, 6).join('\n    ')); console.log(t.errors); await p.screenshot({ path: '/tmp/historial-fail.png' }); process.exitCode = 1; }
  finally { await t.close(); }
})();
