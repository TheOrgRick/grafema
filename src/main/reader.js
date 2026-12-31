'use strict';
// Paquete para lectores beta: un solo .html que se abre en cualquier navegador, sin internet. Quien lee comenta y guarda un archivo que se importa en Grafema.
const { chapterBody } = require('./epub');
const { esc } = require('./xml');
const KIND = 'grafema-lector';
const clip = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B-\u001F]/g, ' ').trim().slice(0, n) : '');

// Esta función viaja dentro del archivo y corre en el navegador de quien lee: no puede usar nada de fuera.
/* eslint-disable no-undef */
function client() {
  const B = JSON.parse(document.getElementById('book').textContent), $ = (s, e) => (e || document).querySelector(s), KEY = 'grafema-lector:' + B.id + ':' + B.reader;
  let d = { comments: [], answers: {} }, store = true, dirty = false; try { d = Object.assign(d, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (_) { store = false; }
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const status = $('#status'), count = () => { const n = d.comments.length; status.textContent = (n === 1 ? '1 comentario' : n + ' comentarios') + (store ? '' : '. Este navegador no los conserva al cerrar: guarda antes de salir.'); };
  const save = () => { dirty = true; try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (_) { store = false; } count(); };
  function draw(ch) {
    const box = $('.mine', document.getElementById('ch-' + ch)); box.textContent = ''; const list = d.comments.filter((c) => c.ch === ch); if (!list.length) return;
    box.appendChild(mk('h3', '', 'Tus comentarios'));
    list.forEach((c) => { const it = mk('div', 'note'); it.appendChild(mk('q', '', c.quote)); const ta = mk('textarea'); ta.value = c.text; ta.setAttribute('aria-label', 'Comentario'); ta.oninput = () => { c.text = ta.value; save(); }; const del = mk('button', 'link', 'Quitar'); del.onclick = () => { d.comments = d.comments.filter((x) => x !== c); save(); draw(ch); }; it.append(ta, del); box.appendChild(it); });
  }
  const add = $('#add'); let pending = null;
  document.addEventListener('selectionchange', () => {
    const s = getSelection(); pending = null; add.hidden = true; if (!s.rangeCount || s.isCollapsed) return;
    const r = s.getRangeAt(0), at = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement, sec = at.closest('.text'), quote = s.toString().replace(/\s+/g, ' ').trim(); if (!sec || !quote) return;
    pending = { ch: sec.parentElement.id.slice(3), quote: quote.slice(0, 300) }; add.hidden = false;
  });
  add.onmousedown = (e) => e.preventDefault();
  add.onclick = () => { if (!pending) return; const c = { ch: pending.ch, quote: pending.quote, text: '' }; d.comments.push(c); save(); draw(c.ch); getSelection().removeAllRanges(); const all = document.getElementById('ch-' + c.ch).querySelectorAll('.mine textarea'), t = all[all.length - 1]; t.scrollIntoView({ block: 'center' }); t.focus(); };
  document.querySelectorAll('[data-q]').forEach((t) => { t.value = d.answers[t.dataset.q] || ''; t.oninput = () => { d.answers[t.dataset.q] = t.value; save(); }; });
  $('#save').onclick = () => {
    const out = { kind: 'grafema-lector', version: 1, project: B.id, reader: B.reader, date: new Date().toISOString(), comments: d.comments.filter((c) => c.text.trim()), answers: B.questions.map((q, i) => ({ q, a: d.answers[i] || '' })).filter((x) => x.a.trim()) };
    const a = mk('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(out)], { type: 'application/json' })); a.download = 'Comentarios de ' + B.reader.replace(/[\\/:*?"<>|]/g, ' ') + '.json'; document.body.appendChild(a); a.click(); a.remove(); dirty = false; status.textContent = 'Listo: envía el archivo descargado a ' + (B.author || 'quien escribió el libro') + '.';
  };
  addEventListener('beforeunload', (e) => { if (dirty && !store) e.preventDefault(); });
  B.chapters.forEach(draw); count();
}
/* eslint-enable no-undef */
const CSS = `:root{color-scheme:light dark;--bg:#fbfaf7;--ink:#22201c;--dim:#6d675d;--line:#ddd8cd;--card:#fff}
@media(prefers-color-scheme:dark){:root{--bg:#151515;--ink:#e2e0dc;--dim:#a09b92;--line:#363431;--card:#1e1e1d}}
*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;background:var(--bg);color:var(--ink);font:19px/1.65 Georgia,"Times New Roman",serif}main{max-width:37em;margin:0 auto;padding:3em 1.2em 8em}
header{padding:4em 0 2em}header h1{font-size:2em;line-height:1.2;margin:0}.ui,button,textarea,nav{font-family:system-ui,"Segoe UI",sans-serif;font-size:15px;line-height:1.5}.dim{color:var(--dim)}nav a{color:inherit}
.text h1{font-size:1.5em;font-weight:normal;text-align:center;margin:4em 0 2em}.text p{margin:0;text-indent:1.3em}.text .c{text-align:center;text-indent:0}.text .r{text-align:right;text-indent:0}.text .blank{height:1.5em}.text sup{font-size:.7em}.text .notes{margin-top:2em;border-top:1px solid var(--line);font-size:.85em}
.mine h3,.ask h3{font-size:16px;margin:2em 0 .5em}.note{border-left:3px solid var(--line);padding:.2em 0 .2em .9em;margin:.8em 0}.note q{color:var(--dim);font-style:italic}textarea{display:block;width:100%;min-height:4.5em;margin:.4em 0;padding:.6em .7em;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--ink);resize:vertical}
button{padding:.55em 1.1em;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--ink);cursor:pointer}button.main{background:var(--ink);color:var(--bg)}button.link{border:0;background:none;padding:0;color:var(--dim);text-decoration:underline}
footer{position:fixed;inset:auto 0 0;background:var(--bg);border-top:1px solid var(--line);display:flex;gap:1em;align-items:center;justify-content:center;flex-wrap:wrap;padding:.7em 1em}`;

// o: { title, author, reader, note, questions }
function buildReader(project, o, chapters) {
  const data = { id: project.id, reader: o.reader, author: o.author, questions: o.questions, chapters: chapters.map((c) => c.id) };
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><title>${esc(o.title)}</title><style>${CSS}</style></head><body><main>
<header><h1>${esc(o.title)}</h1><p>${esc(o.author)}</p><div class="ui"><p class="dim">Copia de lectura para ${esc(o.reader)}. Por favor, no la compartas.</p>${o.note ? `<p>${esc(o.note)}</p>` : ''}<p>Selecciona cualquier frase y pulsa «Comentar». Al final guarda tus comentarios y envía ese archivo.</p></div></header>
<nav><ol>${chapters.map((c) => `<li><a href="#ch-${c.id}">${esc(c.title)}</a></li>`).join('')}</ol></nav>
${chapters.map((c) => `<section id="ch-${c.id}"><div class="text">${chapterBody(c, true, c.id + '-')}</div><div class="mine ui"></div></section>`).join('\n')}
${o.questions.length ? `<section class="ask ui"><h3>Para terminar</h3>${o.questions.map((q, i) => `<label>${esc(q)}<textarea data-q="${i}"></textarea></label>`).join('')}</section>` : ''}</main>
<footer class="ui"><span id="status" class="dim" aria-live="polite"></span><button id="add" class="main" hidden>Comentar</button><button id="save">Guardar mis comentarios</button></footer>
<script type="application/json" id="book">${JSON.stringify(data).replace(/</g, '\\u003c')}</script><script>(${client.toString()})()</script></body></html>`;
}
// Comentarios que devuelve un lector: vienen de fuera, así que solo se toma lo esperado y con límites. null si no es uno de estos archivos.
function parseReader(text) {
  let d; try { d = JSON.parse(text); } catch (_) { return null; }
  if (!d || d.kind !== KIND || !Array.isArray(d.comments) || !Array.isArray(d.answers)) return null;
  const date = new Date(d.date);
  return { project: clip(d.project, 32), reader: clip(d.reader, 80) || 'Lector', date: isNaN(date) ? null : date.toISOString(),
    comments: d.comments.slice(0, 5000).map((c) => ({ ch: clip(c && c.ch, 32), quote: clip(c && c.quote, 300), text: clip(c && c.text, 5000), done: false })).filter((c) => c.text), answers: d.answers.slice(0, 100).map((x) => ({ q: clip(x && x.q, 300), a: clip(x && x.a, 5000) })).filter((x) => x.a) };
}
module.exports = { buildReader, parseReader, clip };
