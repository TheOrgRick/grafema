'use strict';
// Paginación (función pura), y viaje de ida y vuelta por Word de notas, sangrías, encabezados y saltos marcados.
const { test, run, assert } = require('./helpers');
const { plan, SEP } = require('../src/shared/paginator');
const DM = require('../src/shared/docmodel');
const { buildDocx, parseDocx } = require('../src/main/docx');
const { readZip } = require('../src/main/zip');

// n párrafos de «len» líneas de 10 px
const paras = (...lens) => { const out = []; let y = 0; for (const n of lens) for (let i = 0; i < n; i++, y += 10) out.push({ y0: y, y1: y + 10, i, n, notes: [] }); return out; };
const cuts = (pages) => pages.map((p) => [p.from, p.to]);
const o = { noteH: () => 20, noteLine: 10 };

test('páginas: llena la hoja, evita viudas y huérfanas y mantiene el título con su párrafo', () => {
  assert.deepStrictEqual(cuts(plan(paras(1, 1, 1), 20, o)), [[0, 2], [2, 3]]);
  assert.deepStrictEqual(cuts(plan(paras(6), 50, o)), [[0, 4], [4, 6]], 'no deja una línea sola arriba');
  assert.deepStrictEqual(cuts(plan(paras(4, 4), 50, o)), [[0, 4], [4, 8]], 'ni una línea sola abajo');
  const t = paras(4, 1, 3); t[4].keep = true;
  assert.deepStrictEqual(cuts(plan(t, 50, o)), [[0, 4], [4, 8]]);
});
test('páginas: la nota va en la hoja de su llamada y le quita sitio al texto', () => {
  const l = paras(1, 1, 1, 1, 1); l[2].notes = ['a'];
  const p = plan(l, 50, o);
  assert.deepStrictEqual(cuts(p), [[0, 2], [2, 3], [3, 5]]);
  assert.deepStrictEqual(p[1].notes.map((n) => n.id), ['a']); assert.strictEqual(p[1].notesH, SEP + 20);
  assert.ok(p.every((x) => (x.to > x.from ? l[x.to - 1].y1 - l[x.from].y0 : 0) + x.notesH <= 50));
});
test('páginas: salto manual, texto vacío y nota más alta que la hoja (termina y no pierde nada)', () => {
  assert.strictEqual(plan([], 50, o).length, 1);
  const s = paras(1, 1); s.splice(1, 0, { y0: 10, y1: 10, i: 0, n: 1, pb: true, notes: [] });
  assert.deepStrictEqual(cuts(plan(s, 50, o)), [[0, 2], [2, 3]]);
  const l = paras(1, 1); l[0].notes = ['a'];
  const p = plan(l, 100, { noteH: () => 430, noteLine: 10, split: true });
  assert.strictEqual(p.reduce((a, x) => a + x.notes.reduce((b, n) => b + n.h, 0), 0), 430);
  assert.strictEqual(p[p.length - 1].to, 2);
});
test('Word: notas con formato, sangrías, espaciado y saltos de párrafo marcados van y vuelven', () => {
  const m = DM.sanitizeModel({ defaults: { sa: 0, fi: 425 }, notes: [{ id: 'n1', runs: [{ text: 'Véase ' }, { text: 'Rayuela', i: true }] }], blocks: [
    { t: 'p', fi: -300, il: 600, ir: 200, sb: 120, sa: 240, runs: [{ text: 'Uno' }, { fn: 'n1' }], pm: { t: 'del', id: 'x', a: 'Ana', d: '2026-01-02T03:04:05Z' } },
    { t: 'p', runs: [{ text: 'Dos' }] }, { t: 'p', runs: [{ text: 'Tres' }] }] });
  const r = parseDocx(buildDocx(m, { title: 'T' })).model, b = r.blocks[0];
  assert.deepStrictEqual([b.fi, b.il, b.ir, b.sb, b.sa], [-300, 600, 200, 120, 240]);
  assert.strictEqual(b.pm.t, 'del'); assert.strictEqual(b.pm.a, 'Ana');
  assert.ok(r.notes[0].runs.some((x) => x.i && x.text === 'Rayuela'), JSON.stringify(r.notes));
  assert.strictEqual(DM.applyRevisions(r, true).blocks.length, 2, 'aceptar une los párrafos');
  assert.strictEqual(DM.applyRevisions(r, false).blocks.length, 3, 'rechazar los deja separados');
});
test('Word: encabezado y pie con campos de página, y tabla de contenido', () => {
  const hf = Object.assign(DM.pageHf({ header: { on: true, l: '{autor}', r: '{titulo}' }, footer: { on: true, c: '{pagina} de {paginas}' } }), { title: 'El faro', author: 'Ana', chapter: '' });
  const m = DM.sanitizeModel({ blocks: [{ t: 'h1', runs: [{ text: 'Uno' }] }, { t: 'p', runs: [{ text: 'x' }] }] });
  const xml = buildDocx(m, { title: 'El faro', author: 'Ana', hf, toc: { at: 0, titles: ['Uno'] } });
  const z = readZip(xml), get = (n) => String(z.get ? z.get(n) : z[n]);
  assert.match(get('word/footer1.xml'), /PAGE[\s\S]*NUMPAGES/); assert.match(get('word/header1.xml'), /El faro/);
  assert.match(get('word/document.xml'), /TOC /);
});

module.exports = () => run('páginas, notas y Word');
if (require.main === module) module.exports().then((r) => process.exit(r.failed ? 1 : 0));
