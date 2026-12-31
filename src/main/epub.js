'use strict';
// Libro electrónico EPUB 3, con índice también para lectores antiguos (EPUB 2). El texto fluye: fuente, tamaño y márgenes los elige quien lee.
const crypto = require('crypto');
const { createZip } = require('./zip');
const { esc } = require('./xml');
const DocModel = require('../shared/docmodel');

const CSS = `body{line-height:1.5}
p{margin:0;text-indent:1.3em;orphans:2;widows:2}
h1{margin:3em 0 2em;text-align:center;font-size:1.5em;font-weight:normal;page-break-after:avoid}
h2,h3{margin:1.6em 0 .8em;font-size:1.15em;page-break-after:avoid}
h3{font-size:1em}
h1+p,h2+p,h3+p,p.blank+p,p.c+p{text-indent:0}
p.c,p.r,p.blank{text-indent:0}
.c{text-align:center}.r{text-align:right}.j{text-align:justify}
p.blank{height:1.5em}
p.c{margin:.8em 0}
.break{page-break-before:always}
ul,ol{margin:.8em 0}
sup{font-size:.7em;line-height:0}
.notes{margin-top:3em;border-top:1px solid;padding-top:.8em;font-size:.85em}
.notes p{text-indent:0;margin:.4em 0}
.title{margin-top:30%;text-align:center}.title p{text-indent:0}
.title .t{font-size:2em;margin-bottom:.4em}.title .s{font-style:italic;margin-bottom:3em}
.cover{margin:0;padding:0;text-align:center}.cover img{max-width:100%;max-height:100%}
`;
const TAGS = [['b', 'strong'], ['i', 'em'], ['u', 'u'], ['s', 's'], ['sup', 'sup'], ['sub', 'sub']];
const page = (title, body, cls) => `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="es" xml:lang="es"><head><meta charset="UTF-8"/><title>${esc(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body${cls ? ` class="${cls}"` : ''}>${body}</body></html>`;

const runs = (list, note) => (list || []).map((r) => {
  if (r.br) return '<br/>';
  if (r.fn !== undefined) return note ? note(r.fn) : '';
  let s = esc(r.text); for (const [k, tag] of TAGS) if (r[k]) s = `<${tag}>${s}</${tag}>`; return s;
}).join('');

// Una lista y sus niveles. Devuelve [html, siguiente bloque].
function listHtml(blocks, i, level, note) {
  const { ordered } = blocks[i].list, tag = ordered ? 'ol' : 'ul'; let s = `<${tag}>`;
  while (i < blocks.length && blocks[i].t === 'li' && blocks[i].list.level >= level) {
    if (blocks[i].list.level === level && blocks[i].list.ordered !== ordered) break;
    s += '<li>'; if (blocks[i].list.level === level) { s += runs(blocks[i].runs, note); i++; }
    if (i < blocks.length && blocks[i].t === 'li' && blocks[i].list.level > level) { const r = listHtml(blocks, i, blocks[i].list.level, note); s += r[0]; i = r[1]; }
    s += '</li>';
  }
  return [s + `</${tag}>`, i];
}
// `pre` distingue las notas cuando varios capítulos comparten página (copia para lectores).
function chapterBody(ch, showTitle, pre) {
  pre = pre || '';
  const m = DocModel.stripComments(DocModel.applyRevisions(ch.model, true)), byId = new Map((m.notes || []).map((n) => [n.id, n])), used = [];
  const note = (id) => { if (!byId.has(id)) return ''; used.push(byId.get(id)); const n = used.length; return `<a epub:type="noteref" role="doc-noteref" id="${pre}r${n}" href="#${pre}n${n}"><sup>${n}</sup></a>`; };
  let s = showTitle ? `<h1>${esc(ch.title)}</h1>` : '', brk = false;
  for (let i = 0; i < m.blocks.length;) {
    const b = m.blocks[i];
    if (b.t === 'pb') { brk = true; i++; continue; }
    if (b.t === 'li') { const r = listHtml(m.blocks, i, b.list.level, note); s += brk ? `<div class="break">${r[0]}</div>` : r[0]; i = r[1]; brk = false; continue; }
    const text = runs(b.runs, note), cls = [text ? { center: 'c', right: 'r', justify: 'j' }[b.align] : 'blank', brk && 'break'].filter(Boolean).join(' ');
    s += `<${b.t}${cls ? ` class="${cls}"` : ''}>${text || '&#160;'}</${b.t}>`; brk = false; i++;
  }
  if (used.length) s += `<section class="notes" epub:type="footnotes" role="doc-endnotes">${used.map((n, k) => `<aside epub:type="footnote" id="${pre}n${k + 1}"><p><a href="#${pre}r${k + 1}">${k + 1}.</a> ${n.runs ? runs(n.runs) : esc(n.text)}</p></aside>`).join('')}</section>`;
  return s;
}
const chapterHtml = (ch, showTitle) => page(ch.title, `<section epub:type="chapter" role="doc-chapter">${chapterBody(ch, showTitle)}</section>`);

// opts: opciones de exportación ya saneadas. cover: { data: Buffer, type: 'image/jpeg' | 'image/png' } o null.
function buildEpub(project, opts, chapters, cover) {
  const hex = crypto.createHash('sha1').update('grafema:' + project.id).digest('hex'), uid = `urn:uuid:${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`; // el mismo en cada exportación: el lector actualiza el libro en vez de duplicarlo
  const docs = chapters.map((c, i) => ({ id: 'c' + (i + 1), file: `c${i + 1}.xhtml`, title: c.title, html: chapterHtml(c, opts.chapterTitles) }));
  if (opts.cover) docs.unshift({ id: 'title', file: 'title.xhtml', title: opts.title, html: page(opts.title, `<div class="title"><p class="t">${esc(opts.title)}</p>${opts.subtitle ? `<p class="s">${esc(opts.subtitle)}</p>` : ''}${opts.author ? `<p>${esc(opts.author)}</p>` : ''}</div>`), front: true });
  const img = cover ? 'cover.' + (cover.type === 'image/png' ? 'png' : 'jpg') : '';
  if (cover) docs.unshift({ id: 'cover', file: 'cover.xhtml', title: 'Portada', html: page('Portada', `<div epub:type="cover"><img src="${img}" alt="Portada de ${esc(opts.title)}"/></div>`, 'cover'), front: true });
  const toc = docs.filter((d) => !d.front);
  const nav = page('Índice', `<nav epub:type="toc" role="doc-toc" id="toc"><h1>Índice</h1><ol>${toc.map((d) => `<li><a href="${d.file}">${esc(d.title)}</a></li>`).join('')}</ol></nav>`);
  const ncx = `<?xml version="1.0" encoding="UTF-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="${uid}"/></head><docTitle><text>${esc(opts.title)}</text></docTitle><navMap>${toc.map((d, i) => `<navPoint id="p${i + 1}" playOrder="${i + 1}"><navLabel><text>${esc(d.title)}</text></navLabel><content src="${d.file}"/></navPoint>`).join('')}</navMap></ncx>`;
  const order = [...docs]; if (opts.toc) order.splice(docs.length - toc.length, 0, { id: 'nav' });
  const opf = `<?xml version="1.0" encoding="UTF-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="es"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">${uid}</dc:identifier><dc:title>${esc(opts.title)}</dc:title><dc:language>es</dc:language>${opts.author ? `<dc:creator>${esc(opts.author)}</dc:creator>` : ''}${project.description ? `<dc:description>${esc(project.description)}</dc:description>` : ''}<meta property="dcterms:modified">${new Date().toISOString().slice(0, 19)}Z</meta>${cover ? '<meta name="cover" content="cover-img"/>' : ''}</metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="css" href="style.css" media-type="text/css"/>${cover ? `<item id="cover-img" href="${img}" media-type="${cover.type}" properties="cover-image"/>` : ''}${docs.map((d) => `<item id="${d.id}" href="${d.file}" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine toc="ncx">${order.map((d) => `<itemref idref="${d.id}"/>`).join('')}</spine></package>`;
  return createZip([
    { name: 'mimetype', data: 'application/epub+zip', store: true }, // primero y sin comprimir: así lo reconocen los lectores
    { name: 'META-INF/container.xml', data: '<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>' },
    { name: 'OEBPS/content.opf', data: opf }, { name: 'OEBPS/nav.xhtml', data: nav }, { name: 'OEBPS/toc.ncx', data: ncx }, { name: 'OEBPS/style.css', data: CSS },
    ...(cover ? [{ name: 'OEBPS/' + img, data: cover.data }] : []), ...docs.map((d) => ({ name: 'OEBPS/' + d.file, data: d.html })),
  ]);
}
// Portada guardada en el proyecto (data URI) -> { data, type } o null.
function coverImage(v) {
  const m = v && typeof v.image === 'string' && /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(v.image);
  return m ? { type: m[1], data: Buffer.from(m[2], 'base64') } : null;
}
module.exports = { buildEpub, chapterBody, coverImage };
