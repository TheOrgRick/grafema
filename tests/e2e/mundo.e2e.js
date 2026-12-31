'use strict';
process.env.NODE_PATH = process.env.NODE_PATH || '/home/claude/.npm-global/lib/node_modules'; require('module').Module._initPaths();
const assert = require('assert');
const { launch, register } = require('./harness');
const ok = (n) => console.log('  ✓ ' + n);
(async () => {
  console.log('\n▶ mundo: mapas, línea de tiempo y árbol (Chromium real)');
  const t = await launch({ width: 1280, height: 800 }); const p = t.page;
  p.setDefaultTimeout(6000);
  const shot = async (n) => { if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/${n}.png` }); };
  const saved = () => p.waitForFunction(() => /Guardado/.test(document.querySelector('.wd-state').textContent));
  try {
    await p.waitForSelector('.auth-card'); await register(t); await p.waitForSelector('.home');
    await p.getByRole('button', { name: 'Crear mi primer proyecto' }).click(); await p.getByLabel('Nombre del proyecto').fill('Novela'); await p.getByRole('button', { name: 'Crear proyecto' }).click();
    await p.waitForSelector('.ed-content'); const projectId = await p.evaluate(() => G.state.project.id), read = async (part) => (await t.call('extra:read', { projectId, part })).data;

    // ---------- árbol familiar, creando los perfiles desde aquí ----------
    await p.locator('[data-nav=world]').click(); await p.getByRole('radio', { name: 'Árbol familiar' }).click();
    const pick = async (btn, name) => { await btn.click(); await p.getByLabel('Buscar perfil').fill(name); await p.keyboard.press('Enter'); await p.locator('.wd-card', { hasText: name }).waitFor(); };
    const side = (name) => p.locator('.mm-insp').getByRole('button', { name, exact: true });
    const who = (name) => p.locator('.wd-card', { hasText: name }).click();
    await pick(p.getByRole('button', { name: 'Primera persona' }), 'Marta'); ok('crear a la primera persona desde el árbol');
    await pick(side('Pareja'), 'Julián'); await pick(side('Hijo o hija'), 'Elena'); await pick(side('Hijo o hija'), 'Tomás'); await pick(side('Padre o madre'), 'Rosa');
    await who('Elena'); await pick(side('Pareja'), 'Bruno'); await pick(side('Hijo o hija'), 'Lucía');
    const at = async (n) => p.locator('.wd-card', { hasText: n }).evaluate((e) => [e.offsetLeft, e.offsetTop]);
    const [ro, ma, ju, el, to, lu] = [await at('Rosa'), await at('Marta'), await at('Julián'), await at('Elena'), await at('Tomás'), await at('Lucía')];
    assert.ok(ro[1] < ma[1] && ma[1] === ju[1] && ju[1] < el[1] && el[1] === to[1] && el[1] < lu[1]); ok('cada generación queda en su fila');
    await who('Lucía'); await side('Hijo o hija').click(); await p.getByLabel('Buscar perfil').fill('Rosa'); await p.keyboard.press('Enter'); await p.getByText('ya es antepasada').waitFor(); ok('no permite que alguien sea su propio antepasado');
    await p.keyboard.press('Escape'); await who('Tomás'); await side('Quitar del árbol').click(); assert.strictEqual(await p.locator('.wd-card').count(), 6);
    await p.getByRole('button', { name: 'Deshacer' }).click(); assert.strictEqual(await p.locator('.wd-card').count(), 7); ok('quitar del árbol se puede deshacer');
    await who('Marta'); await saved(); await shot('arbol');
    const fam = await read('family'); assert.strictEqual(fam.people.length, 7); assert.strictEqual((await t.call('bible:read', { projectId })).data.profiles.length, 7); ok('el árbol y los perfiles nuevos quedan guardados');

    // ---------- línea de tiempo ----------
    await p.getByRole('radio', { name: 'Línea de tiempo' }).click(); await p.getByRole('button', { name: 'Primer suceso' }).waitFor();
    const ev = async (o) => {
      await p.locator('.mm-toolbar').getByRole('button', { name: 'Suceso' }).click(); await p.locator('input[data-f=ev]').fill(o.title);
      if (o.kind) await p.getByRole('radio', { name: o.kind }).click();
      await p.getByLabel('Año', { exact: true }).fill(o.year); if (o.month) { await p.getByLabel('Mes').selectOption({ label: o.month }); await p.getByLabel('Día').fill(o.day); }
      for (const n of o.who) { await side('Agregar').click(); await p.getByLabel('Buscar perfil').fill(n); await p.keyboard.press('Enter'); await p.locator('.mm-insp .chip', { hasText: n }).waitFor(); }
      if (o.chapter) await p.getByLabel('Se cuenta en').selectOption({ index: 1 });
    };
    await ev({ title: 'Se conocen en el puerto', year: '1978', month: 'marzo', day: '4', who: ['Marta', 'Julián'], chapter: true });
    await ev({ title: 'Nace Marta', kind: 'Nacimiento', year: '1950', month: 'junio', day: '10', who: ['Marta'] });
    await ev({ title: 'Carta sin firma', year: '1949', who: ['Marta'] });
    assert.deepStrictEqual(await p.locator('.wd-title').allTextContents(), ['Carta sin firma', 'Nace Marta', 'Se conocen en el puerto']); ok('los sucesos se ordenan por fecha');
    assert.ok(await p.getByText('Marta, 27 años').isVisible()); assert.ok(await p.getByText('Marta todavía no ha nacido.').isVisible()); assert.ok(await p.getByText('Pasan 28 años').isVisible()); ok('calcula edades y avisa de contradicciones'); await shot('tiempo');
    await p.getByRole('radio', { name: 'Como se cuenta' }).click(); assert.strictEqual((await p.locator('.wd-title').allTextContents())[0], 'Se conocen en el puerto'); ok('«Como se cuenta» sigue los capítulos');
    await p.getByRole('button', { name: 'Calendario' }).click(); await p.getByLabel('Después del año').fill('d. S.'); await p.getByLabel('Meses').fill('Lluvia, 40\nCeniza\nSal, 12'); await p.getByRole('button', { name: 'Guardar', exact: true }).click();
    assert.ok(await p.getByText('4 de Sal de 1978 d. S.').isVisible()); ok('calendario inventado'); await saved();

    // ---------- mapa del mundo ----------
    await p.getByRole('radio', { name: 'Mapas del mundo' }).click(); await p.getByRole('button', { name: 'Elegir imagen' }).waitFor();
    const png = Buffer.from((await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 900; c.height = 600; const x = c.getContext('2d'); x.fillStyle = '#7fa8b8'; x.fillRect(0, 0, 900, 600); x.fillStyle = '#d8c79a'; x.beginPath(); x.ellipse(430, 300, 320, 210, 0.2, 0, 7); x.fill(); x.fillStyle = '#8fa86b'; x.beginPath(); x.ellipse(330, 260, 120, 80, 0, 0, 7); x.fill(); return c.toDataURL('image/png'); })).split(',')[1], 'base64');
    await p.getByLabel('Elegir la imagen del mapa').setInputFiles({ name: 'La isla.png', mimeType: 'image/png', buffer: png }); await p.locator('.wd-img').waitFor();
    const im = await p.locator('.wd-img').boundingBox(); await p.mouse.dblclick(im.x + im.width * 0.4, im.y + im.height * 0.5); await p.locator('input[data-f=pin]').fill('Faro viejo');
    await p.getByRole('button', { name: 'Marcador', exact: true }).click(); await p.mouse.click(im.x + im.width * 0.6, im.y + im.height * 0.6);
    await side('Unir a un perfil').click(); await p.getByLabel('Buscar perfil').fill('Marta'); await p.keyboard.press('Enter'); await p.locator('.wd-plabel', { hasText: 'Marta' }).waitFor(); assert.strictEqual(await p.locator('.wd-pin').count(), 2); ok('subir un mapa y poner marcadores, uno unido a un perfil');
    const d = await p.locator('.wd-pin', { hasText: 'Faro viejo' }).locator('.wd-dot').boundingBox(); await p.mouse.move(d.x + 15, d.y + 15); await p.mouse.down(); await p.mouse.move(d.x + 15 + im.width * 0.1, d.y + 15, { steps: 5 }); await p.mouse.up(); await saved(); await shot('mundo');
    let a = await read('atlas'); const [q, r] = a.maps[0].pins; assert.ok(Math.abs(q.x - 0.5) < 0.01 && Math.abs(q.y - 0.5) < 0.01, JSON.stringify(q)); assert.ok(Math.abs(r.x - 0.6) < 0.01); ok('arrastrar un marcador lo deja donde se suelta');
    await p.getByRole('button', { name: 'Opciones del mapa' }).click(); await p.getByRole('menuitem', { name: 'Eliminar mapa' }).click(); assert.strictEqual(await p.locator('.wd-img').count(), 0); await p.getByRole('button', { name: 'Deshacer' }).last().click(); await p.locator('.wd-img').waitFor(); ok('eliminar un mapa se puede deshacer'); await saved();
    await p.locator('[data-nav=home]').click(); await p.waitForSelector('.home'); await p.locator('[data-nav=world]').click(); await p.locator('.wd-plabel').first().waitFor(); assert.strictEqual(await p.locator('.wd-pin').count(), 2); ok('todo sigue ahí al volver');
    assert.deepStrictEqual(t.errors, []); ok('sin errores de consola');
  } catch (e) { console.log('  ✗ FALLO:', e.stack.slice(0, 900)); await shot('fallo'); process.exitCode = 1; } finally { await t.close(); }
})();
