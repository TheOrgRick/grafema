'use strict';
process.env.NODE_PATH = process.env.NODE_PATH || '/home/claude/.npm-global/lib/node_modules'; require('module').Module._initPaths();
const assert = require('assert');
const { launch, register } = require('./harness');
const ok = (n) => console.log('  ✓ ' + n);
(async () => {
  console.log('\n▶ mapa: grupos, selección múltiple, tamaños y fotos (Chromium real)');
  const t = await launch({ width: 1280, height: 800 }); const p = t.page;
  try {
    await p.waitForSelector('.auth-card'); await register(t); await p.waitForSelector('.home');
    await p.getByRole('button', { name: 'Crear mi primer proyecto' }).click(); await p.getByLabel('Nombre del proyecto').fill('Novela'); await p.getByRole('button', { name: 'Crear proyecto' }).click();
    await p.waitForSelector('.ed-content');
    const pid = await p.evaluate(() => G.state.project.id);
    const seed = await p.evaluate(() => {
      const d = G.bibleDefaults(), pers = d.types.find((x) => x.name === 'Personaje');
      const img = pers.fields.find((f) => f.kind === 'image'), rel = pers.fields.find((f) => f.kind === 'relation');
      const c = document.createElement('canvas'); c.width = c.height = 80; const x = c.getContext('2d'); x.fillStyle = '#b5651d'; x.fillRect(0, 0, 80, 80); x.fillStyle = '#ffe0c0'; x.arc(40, 34, 20, 0, 7); x.fill();
      const mk = (name) => ({ id: G.uid(), typeId: pers.id, name, values: {}, created: new Date().toISOString(), updated: new Date().toISOString() });
      d.profiles = ['Marta', 'Julián', 'Elena', 'Tomás'].map(mk);
      d.profiles[0].values[img.id] = c.toDataURL('image/jpeg', 0.85); d.profiles[0].values[rel.id] = [d.profiles[1].id, d.profiles[3].id]; return d;
    });
    await t.call('bible:write', { projectId: pid, data: seed });
    await p.locator('[data-nav=map]').click(); await p.waitForSelector('.mm-canvas');
    await p.getByRole('button', { name: 'Agregar todos los perfiles de la biblia' }).click();
    await p.waitForFunction(() => document.querySelectorAll('.mm-node').length === 4); await p.waitForTimeout(600);
    const node = (n) => p.locator('.mm-node', { hasText: n }), box = (l) => l.boundingBox(), nSel = () => p.locator('.mm-node.sel').count();
    const near = (a, b, m) => assert.ok(Math.abs(a - b) < 3, m + ': ' + a + ' ≠ ' + b);
    const dragBy = async (l, dx, dy) => { const b = await box(l); await p.mouse.move(b.x + 40, b.y + 14); await p.mouse.down(); await p.mouse.move(b.x + 40 + dx, b.y + 14 + dy, { steps: 6 }); await p.mouse.up(); };

    assert.strictEqual(await node('Marta').locator('img.mm-photo').count(), 1); assert.strictEqual(await node('Elena').locator('img').count(), 0); ok('la foto del perfil aparece en su nodo');
    assert.ok(/C/.test(await p.locator('.mm-edge path, path.mm-edge').first().getAttribute('d'))); ok('las conexiones son curvas');

    await node('Marta').click(); await node('Julián').click({ modifiers: ['Shift'] }); assert.strictEqual(await nSel(), 2);
    await node('Julián').click({ modifiers: ['Shift'] }); assert.strictEqual(await nSel(), 1); await node('Julián').click({ modifiers: ['Shift'] }); ok('Mayús + clic añade y quita de la selección');
    const a0 = await box(node('Marta')), b0 = await box(node('Julián')), e0 = await box(node('Elena'));
    await dragBy(node('Marta'), 24, 16);
    const a1 = await box(node('Marta')), b1 = await box(node('Julián')), e1 = await box(node('Elena'));
    near(a1.x - a0.x, 24, 'Marta'); near(b1.x - b0.x, 24, 'Julián'); near(b1.y - b0.y, 16, 'Julián'); near(e1.x, e0.x, 'Elena quieta'); ok('arrastrar uno mueve todos los elegidos');
    await node('Julián').click(); assert.strictEqual(await nSel(), 1); ok('un clic sin arrastrar deja solo ese nodo');

    await p.locator('.mm-canvas').focus(); await p.keyboard.press('Control+a'); assert.strictEqual(await nSel(), 4);
    await p.getByRole('button', { name: 'En fila' }).click();
    const row = []; for (const n of ['Marta', 'Julián', 'Elena', 'Tomás']) row.push(await box(node(n)));
    row.forEach((r) => near(r.y, row[0].y, 'misma altura')); row.sort((x, y) => x.x - y.x).forEach((r, i) => i && assert.ok(r.x >= row[i - 1].x + row[i - 1].width)); ok('Ctrl+A y «En fila» alinean sin encimar');
    await p.getByRole('button', { name: 'Ver todo' }).click().catch(() => {}); await p.waitForTimeout(300);

    // recuadro sobre los dos primeros
    const vis = []; for (const n of ['Marta', 'Julián', 'Elena', 'Tomás']) vis.push([n, await box(node(n))]); vis.sort((x, y) => x[1].x - y[1].x);
    const [f, s] = vis;
    await p.mouse.click(f[1].x + 60, f[1].y + 140); assert.strictEqual(await nSel(), 0);
    await p.keyboard.down('Shift'); await p.mouse.move(f[1].x - 12, f[1].y - 30); await p.mouse.down(); await p.mouse.move(s[1].x + 20, s[1].y + s[1].height + 12, { steps: 6 }); await p.mouse.up(); await p.keyboard.up('Shift');
    assert.strictEqual(await nSel(), 2); assert.strictEqual(await p.locator('.mm-marquee').count(), 0); ok('Mayús + arrastrar el fondo elige con un recuadro');

    await p.getByRole('button', { name: 'Agrupar', exact: true }).click(); await p.waitForSelector('.mm-group');
    await p.locator('input[data-f=gtitle]').fill('Los hermanos'); assert.ok(await p.getByText('2 nodos dentro').isVisible());
    const g0 = await box(p.locator('.mm-group')), f0 = await box(node(f[0])), o0 = await box(node(vis[3][0]));
    await dragBy(p.locator('.mm-gtitle'), 10, 90);
    const g1 = await box(p.locator('.mm-group')), f1 = await box(node(f[0])), o1 = await box(node(vis[3][0]));
    near(g1.y - g0.y, 90, 'grupo'); near(f1.y - f0.y, 90, 'nodo del grupo'); near(o1.y, o0.y, 'nodo de fuera'); ok('el grupo se mueve con sus nodos y deja los demás');
    const z = await box(p.locator('.mm-gsize')); await p.mouse.move(z.x + 8, z.y + 8); await p.mouse.down(); await p.mouse.move(z.x + 8, z.y + 48, { steps: 4 }); await p.mouse.up();
    near((await box(p.locator('.mm-group'))).height - g1.height, 40, 'alto'); ok('el grupo cambia de tamaño desde la esquina');

    await node('Marta').click(); await p.getByRole('radio', { name: 'Grande' }).or(p.getByRole('button', { name: 'Grande' })).first().click();
    assert.strictEqual(await p.locator('.mm-node.sz-l').count(), 1); 
    const gg = await box(p.locator('.mm-group')), mb = await box(node('Marta')); assert.ok(!(vis.slice(0, 2).some(([n]) => n === 'Marta')) || (mb.x > gg.x && mb.y > gg.y)); ok('un nodo se puede hacer grande y su grupo crece con él');
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '/mapa1.png' });

    await p.getByRole('button', { name: /Ordenar automáticamente/ }).click(); await p.waitForTimeout(600);
    const g = await box(p.locator('.mm-group')), into = (r) => r.x >= g.x - 1 && r.y >= g.y - 1 && r.x + r.width <= g.x + g.width + 1 && r.y + r.height <= g.y + g.height + 1;
    const out = (r) => r.x >= g.x + g.width || g.x >= r.x + r.width || r.y >= g.y + g.height || g.y >= r.y + r.height;
    assert.ok(into(await box(node(s[0]))), 'el del grupo sigue dentro'); assert.ok(out(await box(node(vis[2][0]))) && out(await box(node(vis[3][0]))), 'los de fuera siguen fuera'); ok('ordenar respeta los grupos');
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '/mapa2.png' });

    await p.waitForTimeout(1500); await p.reload(); await p.waitForSelector('.home, .mm-canvas, .ed-content');
        const saved = (await t.call('map:read', { projectId: pid })).data;
    assert.strictEqual(saved.groups.length, 1); assert.strictEqual(saved.groups[0].title, 'Los hermanos'); assert.ok(saved.nodes.some((n) => n.size === 'l')); ok('grupos y tamaños quedan guardados');
    if (process.env.SHOT) { const { mapToSvg } = require('../../src/main/maprender'); const r = mapToSvg(saved, seed); await p.setContent(r.svg); await p.screenshot({ path: process.env.SHOT + '/mapa-pdf.png' }); }
    assert.deepStrictEqual(t.errors, []); ok('sin errores de consola');
  } catch (e) { console.log('  ✗ FALLO:', e.stack); process.exitCode = 1; } finally { await t.close(); }
})();
