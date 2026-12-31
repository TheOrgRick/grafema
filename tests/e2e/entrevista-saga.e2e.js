'use strict';
process.env.NODE_PATH = process.env.NODE_PATH || '/home/claude/.npm-global/lib/node_modules'; require('module').Module._initPaths();
const assert = require('assert');
const { launch, register } = require('./harness');
const ok = (n) => console.log('  ✓ ' + n);
(async () => {
  console.log('\n▶ entrevista y sagas (Chromium real)');
  const t = await launch({ width: 1280, height: 800 }); const p = t.page; p.setDefaultTimeout(6000);
  const shot = async (n) => { if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/${n}.png` }); };
  try {
    await p.waitForSelector('.auth-card'); await register(t); await p.waitForSelector('.home');
    const book = async (name, who) => {
      const id = (await t.call('project:create', { name })).project.id;
      const data = await p.evaluate((names) => { const d = G.bibleDefaults(), ty = d.types[0]; d.profiles = names.map((name) => ({ id: G.uid(), typeId: ty.id, name, values: {}, created: new Date().toISOString(), updated: new Date().toISOString() })); return d; }, who);
      await t.call('bible:write', { projectId: id, data }); return id;
    };
    const one = await book('Libro uno', ['Marta', 'Elena']), two = await book('Libro dos', ['Bruno', 'Marta']);
    const profiles = async (id) => (await t.call('bible:read', { projectId: id })).data.profiles;
    await p.reload(); await p.waitForSelector('.proj-card');

    await p.getByRole('button', { name: 'Más acciones de Libro uno' }).click(); await p.getByRole('menuitem', { name: 'Unir a una saga' }).click();
    await p.getByRole('button', { name: 'Unir', exact: true }).click(); await p.getByText('Escribe un nombre para la saga.').waitFor(); ok('pide nombre para la saga');
    await p.getByLabel('Nombre de la saga').fill('El faro'); await p.getByRole('button', { name: 'Unir', exact: true }).click(); await p.getByText('Hay perfiles con el mismo nombre: Marta').waitFor(); ok('une los libros y avisa de nombres repetidos');
    assert.strictEqual(await p.locator('.proj-card .pc-name', { hasText: 'Saga El faro' }).count(), 2);

    await p.evaluate((id) => G.openProject(id, 'bible'), one); await p.getByText('Compartida por los 2 libros de «El faro».').waitFor(); assert.strictEqual(await p.locator('.bb-item').count(), 4); assert.ok(!(await p.locator('.bb-items').innerText()).includes('null')); ok('la biblia muestra los perfiles de los dos libros');
    await p.locator('.bb-item', { hasText: 'Elena' }).click(); await p.getByRole('button', { name: 'Entrevistar' }).click();
    const q1 = await p.locator('.iv-q').innerText(); await p.getByLabel('Respuesta').fill('El olor a sal.'); await p.getByRole('button', { name: 'Guardar y seguir' }).click();
    const q2 = await p.locator('.iv-q').innerText(); assert.notStrictEqual(q1, q2); assert.ok(await p.getByText('1 respuesta guardada').isVisible());
    await p.getByLabel('Tema').selectOption('Los demás'); await p.getByLabel('Respuesta').fill('No confío en nadie.'); await shot('entrevista'); await p.keyboard.press('Escape');
    await p.locator('.iv-item').nth(1).waitFor(); ok('la entrevista guarda las respuestas, también al cerrar con Esc'); await shot('entrevista-ficha');
    assert.ok(!/\{otro\}/.test(q1 + q2));
    await p.evaluate(() => G.flushAll()); const el = (await profiles(two)).find((x) => x.name === 'Elena'); assert.deepStrictEqual(el.interview.map((x) => x.a), ['El olor a sal.', 'No confío en nadie.']); ok('el otro libro ve la entrevista');
    await p.getByRole('button', { name: 'Quitar esta respuesta' }).first().click(); assert.strictEqual(await p.locator('.iv-item').count(), 1); await p.getByRole('button', { name: 'Deshacer' }).click(); assert.strictEqual(await p.locator('.iv-item').count(), 2); ok('quitar una respuesta se puede deshacer');

    await p.locator('[data-nav=home]').click(); await p.getByRole('button', { name: 'Más acciones de Libro dos' }).click(); await p.getByRole('menuitem', { name: 'Saga «El faro»' }).click(); await shot('saga'); await p.getByRole('button', { name: 'Sacar de la saga' }).click();
    await p.waitForFunction(() => document.querySelector('.proj-card') && !/Saga/.test(document.querySelector('.proj-grid').textContent)); assert.strictEqual((await profiles(two)).length, 4); ok('salir de la saga conserva la copia');
    assert.deepStrictEqual(t.errors, []); ok('sin errores de consola');
  } catch (e) { console.log('  ✗ FALLO:', e.stack.slice(0, 900)); await shot('fallo'); process.exitCode = 1; } finally { await t.close(); }
})();
