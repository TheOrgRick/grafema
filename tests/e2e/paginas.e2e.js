'use strict';
// Hojas reales del editor, notas al pie, párrafo, pegado con formato, copiar y saltos de párrafo en el control de cambios.
process.env.NODE_PATH = process.env.NODE_PATH || '/home/claude/.npm-global/lib/node_modules'; require('module').Module._initPaths();
const assert = require('assert'), fs = require('fs'), path = require('path');
const { launch, register } = require('./harness');
const DM = require('../../src/shared/docmodel');
let n = 0; const ok = (s) => { n++; console.log('  ✓ ' + s); };
const SHOT = process.env.SHOTS;

(async () => {
  console.log('\n▶ páginas y Word en el editor (Chromium real)');
  const t = await launch({ width: 1440, height: 900 }), p = t.page, ed = p.locator('.ed-content');
  const shot = async (name) => { if (SHOT) await p.screenshot({ path: path.join(SHOT, name + '.png') }); };
  const ids = () => p.evaluate(() => [G.state.project.id, G.state.project.lastChapter || G.state.project.chapters[0].id]);
  const saved = async () => { await p.evaluate(() => G.flushAll()); const [a, b] = await ids(); return (await t.call('chapter:read', { projectId: a, chapterId: b })).model; };
  const write = async (blocks, extra) => {
    await p.evaluate(() => G.flushAll()); const [a, b] = await ids();
    await t.call('chapter:write', { projectId: a, chapterId: b, model: DM.sanitizeModel(Object.assign({ defaults: {}, blocks }, extra)) });
    await p.evaluate(async () => { await G.go('home'); await G.go('editor'); }); await p.waitForSelector('.ed-content'); await p.waitForTimeout(350);
  };
  // Ninguna línea de texto puede caer fuera de la zona útil de su hoja ni sobre las notas.
  const stray = () => p.evaluate(() => {
    const k = document.querySelector('.paper').getBoundingClientRect().width / document.querySelector('.paper').offsetWidth;
    const zones = [...document.querySelectorAll('.pg-sheet')].map((s) => { const b = s.getBoundingClientRect(), rule = s.firstChild.style.display === 'none' ? null : s.firstChild.getBoundingClientRect().top; const cs = getComputedStyle(document.querySelector('.ed')); const px = (v) => parseFloat(cs.getPropertyValue(v)) * k; return [b.top + px('--m-t') - 2, rule || b.bottom - px('--m-b') + 2]; });
    const w = document.createTreeWalker(document.querySelector('.ed-content'), NodeFilter.SHOW_TEXT), r = document.createRange(); let bad = 0, node;
    while ((node = w.nextNode())) { r.selectNodeContents(node); for (const q of r.getClientRects()) { const y = (q.top + q.bottom) / 2; if (q.height && !zones.some((z) => y > z[0] && y < z[1])) bad++; } }
    return bad;
  });
  const paste = (html, text) => p.evaluate(([h, x]) => { const d = new DataTransfer(); d.setData('text/html', h); d.setData('text/plain', x || 'x'); document.querySelector('.ed-content').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, [html, text]);
  try {
    await p.waitForSelector('.auth-card'); await register(t); await p.waitForSelector('.home');
    await p.getByRole('button', { name: 'Crear mi primer proyecto' }).click();
    await p.getByLabel('Nombre del proyecto').fill('El faro'); await p.getByRole('button', { name: 'Crear proyecto' }).click();
    await p.waitForSelector('.ed-content');

    // ---- hojas
    const long = 'La marea subía despacio y el farero contaba los barcos que no iban a llegar esa noche, uno por uno, como quien reza. ';
    const para = (i, extra) => Object.assign({ t: 'p', runs: [{ text: `(${i}) ` + long.repeat(2 + (i % 4)) }] }, extra);
    const blocks = Array.from({ length: 30 }, (_, i) => para(i));
    blocks[2].runs.push({ fn: 'n1' }); blocks[3].runs.push({ fn: 'n2' }); blocks[15].runs.push({ fn: 'n3' });
    await write(blocks, { notes: [{ id: 'n1', text: 'Primera nota.' }, { id: 'n2', runs: [{ text: 'Véase ' }, { text: 'Al faro', i: true }, { text: ', cap. 2.' }] }, { id: 'n3', text: 'Otra nota, en otra hoja.' }] });
    const count = await p.locator('.pg-sheet').count();
    assert.ok(count >= 4, 'hojas: ' + count); assert.strictEqual(await stray(), 0, 'texto dentro de las hojas');
    assert.match(await p.locator('.st-page').innerText(), new RegExp(`de ${count}$`));
    await shot('hojas');
    const gap = await p.evaluate(() => { const [a, b] = [...document.querySelectorAll('.pg-sheet')].map((x) => x.getBoundingClientRect()); return b.top - a.bottom; });
    assert.ok(gap > 10, 'hay espacio entre hojas');
    ok(`el texto se reparte en ${count} hojas separadas, sin líneas en los márgenes ni sobre las notas`);

    // ---- escribir justo en el límite de la hoja y deshacer
    await ed.click(); await p.keyboard.press('Control+End');
    for (let i = 0; i < 14; i++) { await p.keyboard.type('Otra línea al final del capítulo.'); await p.keyboard.press('Enter'); }
    await p.waitForTimeout(150);
    assert.strictEqual(await stray(), 0);
    const seen = await p.evaluate(() => { const r = getSelection().getRangeAt(0), e = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement; const b = e.getBoundingClientRect(), s = document.querySelector('.ed-scroll').getBoundingClientRect(); return b.top >= s.top && b.top < s.bottom; });
    assert.ok(seen, 'el cursor sigue a la vista');
    await p.keyboard.press('Control+z'); await p.waitForTimeout(100); assert.strictEqual(await stray(), 0);
    ok('escribir al final crea hojas nuevas, el cursor sigue a la vista y deshacer funciona');

    // ---- notas
    const italic = await p.locator('.pn-t').nth(1).evaluate((e) => !!e.querySelector('i,em,[style*="italic"]')); assert.ok(italic, 'la nota conserva la cursiva');
    await p.locator('.pn-t').nth(2).click(); await p.keyboard.press('End'); await p.keyboard.type(' Y sigue');
    await p.keyboard.press('Control+b'); await p.keyboard.type(' fuerte'); await p.keyboard.press('Control+b');
    let m = await saved();
    assert.strictEqual(m.notes[2].text, 'Otra nota, en otra hoja. Y sigue fuerte'); assert.ok(m.notes[2].runs.some((r) => r.b && /fuerte/.test(r.text)));
    await shot('notas');
    await p.keyboard.press('Escape');
    assert.strictEqual(await p.evaluate(() => document.activeElement.classList.contains('ed-content')), true, 'Esc vuelve al texto');
    const place = await p.evaluate(() => { const y = (e) => { const b = e.getBoundingClientRect(); return [...document.querySelectorAll('.pg-sheet')].findIndex((s) => { const q = s.getBoundingClientRect(); return b.top >= q.top && b.top < q.bottom; }); }; return [...document.querySelectorAll('.ed-content .fn')].map((f, i) => [y(f), y(document.querySelectorAll('.pn')[i])]); });
    assert.ok(place.every(([a, b]) => a === b && a >= 0), 'cada nota en la hoja de su llamada: ' + JSON.stringify(place));
    ok('las notas se escriben al pie de su propia hoja, con negrita y cursiva');

    // ---- encabezado y pie
    await p.locator('.pg-footer').first().dblclick();
    await p.locator('.page-pop .sw', { hasText: 'Encabezado' }).first().click();
    await p.getByLabel('Pie de página, derecha').fill('de '); await p.locator('.hf-fields .chip', { hasText: 'Total de páginas' }).click();
    await p.getByRole('button', { name: 'Aplicar' }).click(); await p.waitForTimeout(400);
    assert.strictEqual(await p.locator('.pg-footer').nth(1).innerText().then((x) => x.replace(/\s+/g, ' ').trim()), `2 de ${await p.locator('.pg-sheet').count()}`);
    assert.match(await p.locator('.pg-header').first().innerText(), /Ana López[\s\S]*El faro/);
    assert.strictEqual(await p.locator('.pg-header').count(), await p.locator('.pg-sheet').count() - 1, 'la primera hoja va sin encabezado');
    assert.strictEqual(await stray(), 0);
    await p.locator('.pg-sheet').nth(1).evaluate((e) => { document.querySelector('.ed-scroll').scrollTop += e.getBoundingClientRect().top - 140; }); await shot('encabezado');
    ok('encabezado y pie se editan desde la hoja, con campos de página, autor y título');

    // ---- párrafo
    await write([para(1), para(2)]);
    await ed.locator('p').first().click();
    await p.getByRole('button', { name: 'Interlineado', exact: true }).click(); await p.getByRole('menuitem', { name: /Párrafo:/ }).click();
    await p.getByLabel('Primera línea', { exact: true }).selectOption('hang'); await p.getByLabel('Medida (cm)').fill('1'); await p.getByLabel('Espacio después (pt)').fill('18');
    await p.getByRole('button', { name: 'Aplicar' }).click();
    await p.getByRole('button', { name: /Aumentar sangría/ }).click();
    m = await saved();
    assert.ok(Math.abs(m.blocks[0].fi + 567) <= 2 && m.blocks[0].sa === 360 && Math.abs(m.blocks[0].il - 1287) <= 3, JSON.stringify(m.blocks[0]).slice(0, 120)); assert.strictEqual(m.blocks[1].il, undefined);
    ok('párrafo: sangría francesa, sangría izquierda y espaciado se aplican y se guardan en el .docx');

    // ---- pegar
    const fresh = async () => { await write([{ t: 'p', runs: [{ text: 'Inicio.' }] }]); await ed.click(); await p.keyboard.press('Control+End'); await p.keyboard.press('Enter'); };
    await fresh();
    await paste(`<html xmlns:o="x"><head><style>p{color:red}</style></head><body><!--StartFragment-->
<h1 style='margin:0'>Parte
uno<o:p></o:p></h1><p class=MsoNormal style='text-align:center;line-height:107%'><b><span style='font-family:"Calibri";font-size:11.0pt;color:red'>Fuerte</span></b> y <i>suave</i><a style='mso-footnote-id:ftn1' href="#_ftn1" name="_ftnref1"><sup>[1]</sup></a></p>
<p class=MsoListParagraph style='text-indent:-18pt;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span><![endif]>Viñeta</p>
<p class=MsoListParagraph style='mso-list:l1 level2 lfo2'><span style='mso-list:Ignore'>a)<span>&nbsp; </span></span>Letra</p><script>window.__mal = 1</script><img src=x onerror="window.__mal=1">
<!--EndFragment--><div style='mso-element:footnote-list'><div style='mso-element:footnote' id=ftn1><p class=MsoFootnoteText><a href="#_ftnref1" name="_ftn1"><sup>[1]</sup></a> Nota <i>de Word</i>.</p></div></div></body></html>`);
    m = await saved();
    const sum = m.blocks.filter((b) => b.runs.length).map((b) => b.t + (b.list ? b.list.level + (b.list.ordered ? 'o' : 'u') : '') + ':' + DM.blockText(b));
    assert.deepStrictEqual(sum, ['p:Inicio.', 'h1:Parte uno', 'p:Fuerte y suave', 'li0u:Viñeta', 'li1o:Letra'], JSON.stringify(sum));
    const f = m.blocks.find((b) => b.align === 'center'); assert.ok(f && f.runs[0].b && !f.runs[0].font && !f.runs[0].color && f.runs.some((r) => r.fn), JSON.stringify(f));
    assert.strictEqual(m.notes[0].text.trim(), 'Nota de Word.'); assert.strictEqual(await p.evaluate(() => window.__mal), undefined);
    ok('pegar de Word: títulos, énfasis, alineación, listas y notas al pie, sin su fuente ni su color');

    await fresh();
    await paste('<meta charset="utf-8"><b style="font-weight:normal" id="docs-internal-guid-1"><p dir="ltr"><span style="font-weight:700;font-size:11pt">Doc</span><span style="font-weight:400"> normal</span></p><p dir="ltr"><span>Dos</span></p></b>');
    m = await saved(); assert.deepStrictEqual(m.blocks.slice(1).map((b) => b.runs), [[{ text: 'Doc', b: true }, { text: ' normal' }], [{ text: 'Dos' }]]);
    ok('pegar de Google Docs respeta párrafos y negrita');

    // copiar y pegar dentro de Grafema: conserva fuente y la nota copiada es independiente
    await write([{ t: 'p', runs: [{ text: 'Con ' }, { text: 'Georgia', font: 'Georgia', b: true }, { text: ' y nota' }, { fn: 'z' }, { text: '.' }] }], { notes: [{ id: 'z', text: 'Original' }] });
    await ed.click(); await p.keyboard.press('Control+a'); await p.keyboard.press('Control+c'); await p.keyboard.press('Control+End'); await p.keyboard.press('Enter'); await p.keyboard.press('Control+v');
    m = await saved();
    assert.strictEqual(m.blocks.length, 2, JSON.stringify(m.blocks)); assert.deepStrictEqual(m.blocks[1].runs.find((r) => r.font), { text: 'Georgia', b: true, font: 'Georgia' });
    assert.strictEqual(m.notes.length, 2); assert.notStrictEqual(m.notes[0].id, m.notes[1].id); assert.strictEqual(m.notes[1].text, 'Original');
    ok('copiar y pegar en el manuscrito conserva el formato y duplica la nota');

    // ---- saltos de párrafo en el control de cambios
    await write([{ t: 'p', runs: [{ text: 'Uno' }] }, { t: 'p', runs: [{ text: 'Dos' }] }, { t: 'p', runs: [{ text: 'Tres' }] }]);
    await ed.click(); await p.keyboard.press('Control+Shift+t');
    await p.keyboard.press('Control+Home'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Home'); await p.keyboard.press('Backspace');
    m = await saved(); assert.deepStrictEqual(m.blocks.map((b) => b.pm && b.pm.t), ['del', undefined, undefined]);
    await p.keyboard.press('Control+End'); await p.keyboard.press('Enter'); await p.keyboard.type('Cuatro');
    m = await saved(); assert.deepStrictEqual(m.blocks.map((b) => b.pm && b.pm.t), ['del', undefined, 'ins', undefined]);
    await shot('cambios');
    await p.keyboard.press('Home'); await p.keyboard.press('Backspace');
    m = await saved(); assert.deepStrictEqual(m.blocks.map((b) => [DM.blockText(b), b.pm && b.pm.t]), [['Uno', 'del'], ['Dos', undefined], ['TresCuatro', undefined]], 'el salto propio se quita de verdad');
    await p.keyboard.press('Enter');
    await p.getByRole('tab', { name: /Revisión/ }).click(); assert.ok(await p.locator('.tc-item', { hasText: 'Salto de párrafo' }).count() >= 1);
    await p.getByRole('button', { name: 'Aceptar todos' }).click();
    m = await saved(); assert.deepStrictEqual(m.blocks.map((b) => DM.blockText(b)), ['UnoDos', 'Tres', 'Cuatro']); assert.ok(m.blocks.every((b) => !b.pm));
    // borrar a través de párrafos y rechazar deja todo como estaba
    await ed.click(); await p.keyboard.press('Control+a'); await p.keyboard.press('Delete');
    m = await saved(); assert.strictEqual(DM.applyRevisions(m, true).blocks.length, 1);
    await p.getByRole('button', { name: 'Rechazar todos' }).click();
    m = await saved(); assert.deepStrictEqual(m.blocks.map((b) => DM.blockText(b)), ['UnoDos', 'Tres', 'Cuatro']);
    await ed.click(); await p.keyboard.press('Control+Shift+t');
    ok('control de cambios: Enter y unir párrafos quedan marcados y se aceptan o rechazan');

    // ---- texto continuo
    await write(blocks, { notes: [{ id: 'n1', text: 'a' }, { id: 'n2', text: 'b' }, { id: 'n3', text: 'c' }] });
    await p.getByRole('button', { name: /Modo enfoque y modo lectura/ }).click(); await p.getByRole('menuitem', { name: 'Ver hojas separadas' }).click(); await p.waitForTimeout(300);
    assert.strictEqual(await p.locator('.pg-sheet').count(), 0); assert.ok(await p.locator('.paper.flow .pn').first().isVisible());
    await shot('continuo');
    await p.evaluate(() => G.setConfig({ pageView: true })); await p.waitForTimeout(300); assert.ok(await p.locator('.pg-sheet').count() > 3);
    await ed.click(); await p.keyboard.press('Control+Shift+l'); await p.waitForTimeout(300); await shot('lectura'); assert.strictEqual(await p.locator('.pg-sheet').count(), 0); await p.keyboard.press('Escape');
    ok('se puede cambiar a texto continuo, y los modos enfoque y lectura lo usan');

    // ---- exportar: la vista previa coincide con el PDF
    await p.evaluate(() => G.go('export')); await p.waitForSelector('.xs');
    await p.locator('.xs', { hasText: 'Índice al inicio' }).locator('.sw-track').click();
    await p.waitForFunction(() => document.querySelector('.gx-sheet [data-toc]') && document.querySelector('.gx-sheet [data-toc]').textContent !== '000');
    const pv = await p.locator('.gx-sheet .pg-sheet').count(); await shot('exportar');
    const out = path.join(t.dir, 'x.pdf'); t.state.saveResult = out;
    await p.getByRole('button', { name: 'Exportar a PDF' }).click(); await p.waitForFunction(() => /PDF guardado/.test(document.body.innerText), null, { timeout: 60000 });
    assert.strictEqual((await require('pdf-lib').PDFDocument.load(fs.readFileSync(out))).getPageCount(), pv);
    ok(`la vista previa muestra las ${pv} páginas reales del PDF`);
    assert.deepStrictEqual(t.errors, []); ok('sin errores de consola');
    console.log(`\n${n} comprobaciones de páginas OK`);
  } catch (e) {
    console.log('  ✗ FALLO: ' + (e.stack || e).split('\n').slice(0, 14).join('\n    ')); console.log('  errores de consola:', t.errors);
    await p.screenshot({ path: '/tmp/paginas-fail.png' }); process.exitCode = 1;
  } finally { await t.close(); }
})();
