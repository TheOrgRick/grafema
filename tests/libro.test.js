'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { test, run, assert } = require('./helpers');
const { createCore } = require('../src/main/app-core');
const { readZip } = require('../src/main/zip');
const xml = require('../src/main/xml');
const DM = require('../src/shared/docmodel');
const T = require('../src/shared/textsearch');
const para = (...runs) => ({ t: 'p', runs: runs.map((r) => (typeof r === 'string' ? { text: r } : r)) });

test('reemplazar respeta formato, mayúsculas, notas y texto eliminado', () => {
  const m = DM.sanitizeModel({ blocks: [para('La ca', { text: 'sa y la ', b: true }, 'Casa.', { fn: 'n1' }, ' Casado', { text: ' casa', tc: { t: 'del', id: 'd1' } })], notes: [{ id: 'n1', text: 'casa' }] });
  const o = { q: 'casa', word: true }; assert.deepStrictEqual(T.find(m, o).hits.map((x) => [x.match, x.n]), [['casa', 0], ['Casa', 1]]);
  assert.strictEqual(T.replace(m, o, 'torre'), 2); assert.strictEqual(DM.plainText(m), 'La torre y la Torre. Casado'); assert.ok(m.blocks[0].runs.some((r) => r.fn === 'n1') && m.blocks[0].runs.some((r) => r.b)); assert.strictEqual(m.blocks[0].runs.at(-1).text, ' casa');
  const p = DM.sanitizeModel({ blocks: [para('a.b aXb $&')] }); assert.strictEqual(T.replace(p, { q: 'a.b' }, '$&'), 1); assert.strictEqual(DM.plainText(p), '$& aXb $&'); assert.strictEqual(T.replace(p, { q: ' ' }, 'x'), 0);
});
test('repeticiones: cercanas, muletillas, adverbios y frases, sin nombres propios', () => {
  const r = T.repeats('Ana abrió la ventana. La ventana daba al mar. Ana cerró las ventanas lentamente. '.repeat(3) + 'De repente, algo. De repente, nada. De repente, todo.', ['Ana']);
  assert.strictEqual(r.close[0].w, 'ventana'); assert.ok(!r.close.some((x) => x.w === 'ana')); assert.deepStrictEqual(r.fillers, [{ w: 'de repente', n: 3 }]); assert.deepStrictEqual(r.adverbs, [{ w: 'lentamente', n: 3 }]); assert.ok(r.phrases.some((x) => x.w === 'la ventana daba al mar' && x.n === 3) && !r.phrases.some((x) => x.w === 'ventana daba al')); assert.strictEqual(T.repeats('').words, 0);
});
const setup = async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grafema-lib-')), out = path.join(dir, 'libro');
  const call = createCore({ dataDir: dir, deps: { getFonts: async () => [], dialog: { save: async () => out } } }).invoke; await call('author:set', { name: 'Ana & Cía' }); const { project } = await call('project:create', { name: 'El <faro>' });
  return { call, projectId: project.id, chapterId: project.chapters[0].id, out: out + '.epub' };
};
test('buscar y reemplazar en el libro guarda versión y se puede deshacer', async () => {
  const { call, projectId, chapterId } = await setup(); await call('chapter:write', { projectId, chapterId, model: { blocks: [para('Un barco. Otro barco.')] } }); const two = (await call('chapter:create', { projectId, title: 'Dos' })).chapter.id; await call('chapter:write', { projectId, chapterId: two, model: { blocks: [para('Barco solo.')] } });
  const s = await call('book:search', { projectId, q: 'barco' }); assert.deepStrictEqual([s.total, s.chapters.map((c) => c.total)], [3, [2, 1]]);
  const r = await call('book:replace', { projectId, q: 'barco', to: 'bote salvavidas', chapterIds: [chapterId] }); assert.strictEqual(r.total, 2); assert.strictEqual(r.project.chapters[0].words, 6); assert.strictEqual((await call('book:search', { projectId, q: 'barco' })).total, 1);
  for (const v of r.versions) await call('history:restore', { projectId, ...v }); assert.strictEqual((await call('book:search', { projectId, q: 'barco' })).total, 3);
});
test('EPUB: paquete válido, notas enlazadas, listas, portada y texto escapado', async () => {
  const { call, projectId, chapterId, out } = await setup(); const li = (text, level, ordered) => ({ t: 'li', list: { level, ordered }, runs: [{ text }] });
  await call('chapter:write', { projectId, chapterId, model: { blocks: [para('Uno <b> & ', { text: 'dos', i: true }, { fn: 'n1' }, { br: true }, 'tres'), li('a', 0), li('b', 1, true), li('c', 0), { t: 'pb' }, Object.assign(para('***'), { align: 'center' }), para()], notes: [{ id: 'n1', text: 'Nota & más' }] } });
  await call('extra:write', { projectId, part: 'cover', data: { image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' } });
  const r = await call('export:epub', { projectId, options: { toc: true, subtitle: 'Novela' } }); assert.ok(r.ok, JSON.stringify(r)); const buf = fs.readFileSync(out);
  assert.strictEqual(buf.toString('latin1', 30, 58), 'mimetypeapplication/epub+zip'); const z = readZip(buf); const get = (n) => z.get(n).toString('utf8');
  for (const [n] of z) if (/\.(xhtml|opf|ncx|xml)$/.test(n)) xml.parse(get(n)); // todo es XML bien formado
  const c = get('OEBPS/c1.xhtml'); assert.match(c, /Uno &lt;b&gt; &amp; <em>dos<\/em><a [^>]*href="#n1"><sup>1<\/sup><\/a><br\/>tres/); assert.match(c, /<ul><li>a<ol><li>b<\/li><\/ol><\/li><li>c<\/li><\/ul>/); assert.match(c, /id="n1"><p><a href="#r1">1\.<\/a> Nota &amp; más/); assert.match(c, /<p class="c break">\*\*\*/);
  assert.match(get('OEBPS/content.opf'), /<dc:title>El &lt;faro&gt;<\/dc:title>[\s\S]*Ana &amp; Cía[\s\S]*properties="cover-image"[\s\S]*idref="cover"\/><itemref idref="title"\/><itemref idref="nav"\/><itemref idref="c1"/);
  if (process.env.EPUB_OUT) fs.copyFileSync(out, process.env.EPUB_OUT);
});

module.exports = () => run('todo el libro y EPUB');
if (require.main === module) module.exports().then((r) => process.exit(r.failed ? 1 : 0));
