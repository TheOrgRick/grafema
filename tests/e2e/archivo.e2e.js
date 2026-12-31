'use strict';
const assert = require('assert'); const fs = require('fs'); const path = require('path');
const { launch, register } = require('./harness');
const ok = (n) => console.log('  ✓ ' + n);
const SHOTS = process.env.SHOTS; // carpeta opcional para capturas
(async () => {
  console.log('\n▶ archivo de proyecto .grafema (Chromium real)');
  const t = await launch({ width: 1280, height: 800 }); const p = t.page;
  const shot = async (n) => { if (SHOTS) { await p.waitForTimeout(500); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const drag = (type, name) => p.evaluate(([ty, n]) => { const d = new DataTransfer(); d.items.add(new File(['x'], n)); window.dispatchEvent(new DragEvent(ty, { dataTransfer: d, bubbles: true, cancelable: true })); }, [type, name]);
  const count = async () => (await t.call('project:list')).projects.length;
  try {
    await register(t); await p.waitForSelector('.home');
    await p.getByRole('button', { name: 'Crear mi primer proyecto' }).click();
    await p.getByLabel('Nombre del proyecto').fill('La noche larga'); await p.getByRole('button', { name: 'Crear proyecto' }).click(); await p.waitForSelector('.ed-content');
    await p.locator('.ed-content').click(); await p.keyboard.type('Clara cerró la puerta y escuchó.');
    const out = path.join(t.dir, 'copias', 'La noche larga.grafema'); t.state.saveResult = out;

    await p.locator('[data-nav=export]').click(); await p.waitForSelector('.pf-card'); await shot('1-exportar');
    await p.getByRole('button', { name: 'Guardar copia (.grafema)' }).click(); await p.waitForSelector('.dialog .pf-file');
    const txt = await p.locator('.dialog').innerText();
    assert.ok(fs.existsSync(out)); assert.match(txt, /La noche larga\.grafema/); assert.match(txt, /1 capítulo, 6 palabras, 0 perfiles de la biblia, 1 mapa/); ok('Exportar: guarda la copia con lo último escrito y confirma qué lleva');
    await shot('2-guardada');
    await p.getByRole('button', { name: 'Mostrar en carpeta' }).click(); assert.ok(await p.locator('.dialog').isVisible());
    await p.getByRole('button', { name: 'Listo' }).click();

    await p.locator('[data-nav=home]').click(); await p.waitForSelector('.recent'); await shot('3-inicio');
    await p.locator('.recent').getByRole('button', { name: 'Guardar copia' }).click(); await p.waitForSelector('.dialog .pf-file'); await p.getByRole('button', { name: 'Listo' }).click(); ok('Inicio: «Guardar copia» en el proyecto reciente');

    await p.evaluate((o) => { window.__paths = { 'La noche larga.grafema': o }; }, out);
    await drag('dragover', 'La noche larga.grafema'); await p.waitForSelector('.pf-drop'); await p.waitForSelector('.pf-drop', { state: 'detached' }); ok('al arrastrar aparece la zona para soltar y se quita sola');
    await drag('drop', 'foto.png'); await p.waitForSelector('.toast.err'); assert.strictEqual(await count(), 1); ok('soltar otro tipo de archivo avisa');
    await drag('drop', 'La noche larga.grafema'); await p.waitForSelector('.pf-cmp'); await shot('4-ya-lo-tienes');
    await p.getByRole('button', { name: 'Abrir el que ya tengo' }).click(); await p.waitForSelector('.ed-content'); assert.strictEqual(await count(), 1); ok('abrir un proyecto que ya está aquí no crea duplicados');
    await p.locator('[data-nav=home]').click(); await p.waitForSelector('.home');
    t.state.openResult = [out]; await p.getByRole('button', { name: 'Abrir archivo .grafema' }).click(); await p.waitForSelector('.pf-cmp');
    await p.keyboard.press('Escape'); assert.strictEqual(await count(), 1); ok('cancelar no agrega nada');
    await p.getByRole('button', { name: 'Abrir archivo .grafema' }).click(); await p.getByRole('button', { name: 'Agregar el del archivo' }).click(); await p.waitForSelector('.ed-content');
    assert.strictEqual(await count(), 2); assert.ok((await p.locator('.ed-content').innerText()).includes('Clara cerró')); ok('agregar el del archivo crea un proyecto aparte con su texto');
    assert.deepStrictEqual(t.errors, [], t.errors.join('\n')); ok('sin errores de consola');
  } catch (e) { console.log('  ✗ FALLO: ' + (e.stack || e).split('\n').slice(0, 7).join('\n    ')); console.log(t.errors); process.exitCode = 1; }
  finally { await t.close(); }
})();
