/* Grafema — paginación real (hojas, notas al pie, encabezados y pies). La usan el editor, la vista previa y el PDF.
 *
 * El texto sigue siendo un solo flujo continuo (así deshacer, seleccionar y buscar funcionan sin cortes). Las hojas se
 * logran con flotantes invisibles colocados ANTES del texto: uno de ancho 0 por el alto útil de la página y otro de
 * ancho completo sobre las notas, los márgenes y el espacio entre hojas. Las líneas no caben junto al segundo y el
 * navegador las baja a la hoja siguiente.
 *
 *   plan(lines, H, o)      reparte líneas en páginas (función pura, sin DOM)
 *   measure(content, …)    mide las líneas del texto
 *   flow(o)                pagina un contenedor
 *   paginateDoc(root, cfg) pagina el manuscrito completo para vista previa y PDF
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Paginator = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const BLOCK = /^(P|DIV|H[1-6]|LI)$/;
  const SEP = 14;   // px reservados para la línea que separa las notas del texto

  // lines: [{ y0, y1, i, n, keep, pb, notes:[id] }] con «y» medida sin saltos; i/n = posición dentro de su párrafo.
  // o: { noteH(id) → px, noteLine: alto de una línea de nota, split: reparte notas enormes entre hojas }
  // Devuelve [{ from, to, cut, notes:[{id, from, h, cont}], notesH }]; «cut» = dónde empieza la zona sin texto.
  function plan(lines, H, o) {
    const pages = [];
    const noteLine = o.noteLine || 16;
    const total = (ns) => (ns.length ? SEP + ns.reduce((s, n) => s + n.h, 0) : 0);
    let i = 0, carry = [];
    // Coloca una nota en el espacio libre; lo que no cabe pasa a la hoja siguiente.
    const place = (notes, n, room) => {
      const free = room - total(notes) - (notes.length ? 0 : SEP);
      if (n.h <= free + 0.5) { notes.push(n); return; }
      const h = Math.max(1, Math.floor(free / noteLine)) * noteLine;
      notes.push({ id: n.id, from: n.from, h: Math.min(h, n.h), cont: n.cont });
      if (o.split && n.h - h > 1) carry.push({ id: n.id, from: n.from + h, h: n.h - h, cont: true });
    };
    while (i < lines.length || carry.length) {
      const prev = pages[pages.length - 1];
      // Un salto justo después de una hoja que ya se llenó no debe dejar una hoja en blanco.
      if (prev && !prev.forced && !carry.length && lines[i].pb) { prev.to = ++i; prev.forced = true; continue; }
      const start = i, startY = pages.length ? (lines[i] ? lines[i].y0 : 0) : 0;
      const notes = [], owner = [];
      const pending = carry; carry = [];
      for (const n of pending) { if (carry.length) carry.push(n); else place(notes, n, H - (start < lines.length ? 2 * noteLine : 0)); }
      const inherited = notes.length;
      let forced = false;
      while (i < lines.length && !carry.length) {
        const L = lines[i];
        if (L.pb) { i++; forced = true; break; }
        const used = L.y1 - startY;
        const add = (L.notes || []).map((id) => ({ id, from: 0, h: o.noteH(id), cont: false }));
        if (used + total(notes.concat(add)) <= H + 0.5) { for (const n of add) { notes.push(n); owner[notes.length - 1] = i; } i++; continue; }
        // La línea pasa a la hoja siguiente con su nota; solo las notas enormes empiezan aquí y continúan allá.
        const big = o.split && add.some((n) => n.h > H / 2) && H - used - total(notes) > SEP + 3 * noteLine;
        if (i > start && !big) break;
        for (const n of add) { if (carry.length) carry.push(n); else { place(notes, n, H - used); owner[notes.length - 1] = i; } }
        i++;
        if (used + total(notes) >= H) break;
      }
      // Viudas, huérfanas y títulos que no deben quedar solos al final de la hoja.
      if (!forced && i < lines.length && !lines[i].pb && !carry.length) {
        let k = i;
        if (lines[k].i >= 1 && lines[k].n - lines[k].i === 1) k--;
        if (lines[k].i === 1) k--;
        while (k > start && lines[k].i === 0 && lines[k - 1].keep) k -= lines[k - 1].i + 1;
        if (k > start) { i = k; for (let j = notes.length - 1; j >= inherited; j--) if (owner[j] >= k) notes.splice(j, 1); }
      }
      const next = lines[i];
      const only = i === start || (forced && i === start + 1);   // hoja en blanco o solo con notas
      const cut = only ? 0 : next ? Math.max(0, next.y0 - startY) + Math.min(8, (next.y1 - next.y0) / 3) : null;
      pages.push({ from: start, to: i, cut, forced, notes, notesH: total(notes) });
    }
    if (!pages.length) pages.push({ from: 0, to: 0, cut: null, notes: [], notesH: 0 });
    // Un salto al final del texto abre una hoja nueva (el cursor va ahí).
    if (pages[pages.length - 1].forced) pages.push({ from: lines.length, to: lines.length, cut: null, notes: [], notesH: 0 });
    return pages;
  }

  // Líneas del texto, en px sin escala, con «y» relativa a originY (coordenada de pantalla).
  function measure(content, originY, k) {
    if (content.tagName === 'TEXTAREA') {   // el título del capítulo: su texto no está en el DOM, cuenta como una sola línea
      const b = content.getBoundingClientRect();
      return [{ y0: (b.top - originY) / k, y1: (b.bottom - originY) / k, i: 0, n: 1, keep: true, notes: [] }];
    }
    const out = [], w = document.createTreeWalker(content, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    const r = document.createRange();
    let node, blk = null, cur = null, seq = [], parent = null, pblk = null;
    const close = () => {
      if (!blk || !seq.length) return;
      const b = blk.getBoundingClientRect();
      const nested = blk.querySelector('ul,ol');
      const lead = Math.max(0, seq[0].top - b.top);
      seq.forEach((l, i) => {
        const y0 = i ? (seq[i - 1].bottom + l.top) / 2 : b.top;
        const y1 = i < seq.length - 1 ? (l.bottom + seq[i + 1].top) / 2 : nested ? l.bottom + lead : Math.max(b.bottom, l.bottom);
        out.push({ y0: (y0 - originY) / k, y1: (y1 - originY) / k, i, n: seq.length, keep: /^H[1-6]$/.test(blk.tagName), notes: l.notes });
      });
      seq = []; cur = null;
    };
    const add = (rects) => {
      for (const q of rects) {
        if (!q.height) continue;
        if (cur && (q.top + q.bottom) / 2 <= cur.bottom) { cur.top = Math.min(cur.top, q.top); cur.bottom = Math.max(cur.bottom, q.bottom); } else seq.push(cur = { top: q.top, bottom: q.bottom, notes: [] });
      }
    };
    while ((node = w.nextNode())) {
      if (node.nodeType === 1) {
        if (node.classList.contains('pagebreak')) {
          close(); blk = null; parent = null;
          const y = (node.getBoundingClientRect().top - originY) / k;
          out.push({ y0: y, y1: y, i: 0, n: 1, pb: true, notes: [] });
        }
        if (node.tagName !== 'BR') continue;
      } else if (!node.nodeValue) continue;
      if (node.parentNode !== parent) { parent = node.parentNode; pblk = parent; while (pblk && pblk !== content && !BLOCK.test(pblk.tagName)) pblk = pblk.parentNode; }
      if (pblk !== blk) { close(); blk = pblk; }
      if (node.nodeType === 1) { add(node.getClientRects()); continue; }
      r.selectNodeContents(node); add(r.getClientRects());
      const fn = parent.hasAttribute('data-fn') ? parent.getAttribute('data-fn') : null;
      if (fn && cur && !cur.notes.includes(fn)) cur.notes.push(fn);
    }
    close();
    return out;
  }

  // Coloca los flotantes. pages = resultado de plan(); los altos se redondean a px para no acumular error.
  function setFloats(host, pages, geo) {
    const pitch = geo.h + geo.gap;
    while (host.childNodes.length > (pages.length - 1) * 2) host.lastChild.remove();
    for (let p = 0; p < pages.length - 1; p++) {
      const cut = Math.round(Math.min(pitch - 2, pages[p].cut == null ? geo.ch : pages[p].cut));
      [cut, pitch - cut].forEach((h, j) => {
        let f = host.childNodes[p * 2 + j];
        if (!f) { f = document.createElement('div'); f.style.cssText = 'float:left;clear:both;pointer-events:none;width:' + (j ? '100%' : '0'); host.appendChild(f); }
        if (f.style.height !== h + 'px') f.style.height = h + 'px';
      });
    }
  }

  // o: { paper, floats, content:[elementos], geo, scale, noteH, noteLine, split } → páginas
  function flow(o) {
    const { paper, floats, geo } = o, k = o.scale || 1;
    paper.style.minHeight = paper.offsetHeight + 'px';   // que el desplazamiento no salte mientras se mide
    floats.style.display = 'none';
    const y = paper.getBoundingClientRect().top + geo.mt * k;
    const lines = [];
    for (const c of o.content) lines.push(...measure(c, y, k));
    const pages = plan(lines, geo.ch, o);
    setFloats(floats, pages, geo);
    floats.style.display = '';
    paper.style.minHeight = pages.length * (geo.h + geo.gap) - geo.gap + 'px';
    return pages;
  }

  const fill = (s, v) => String(s || '').replace(/\{(pagina|paginas|titulo|autor|capitulo)\}/g, (_, k) => (v[k] == null ? '' : v[k]));
  const el = (cls, css, parent) => { const e = document.createElement('div'); e.className = cls; if (css) e.style.cssText = css; if (parent) parent.appendChild(e); return e; };

  // Encabezado o pie de una hoja: tres zonas (izquierda, centro, derecha).
  function hfBar(kind, conf, vals, geo, top) {
    const e = el('pg-hf pg-' + kind, `position:absolute;left:${geo.ml}px;width:${geo.cw}px;top:${top + (kind === 'header' ? geo.hy : geo.h - geo.fy)}px;`);
    for (const z of ['l', 'c', 'r']) { const s = document.createElement('span'); s.textContent = fill(conf[z], vals); e.appendChild(s); }
    return e;
  }

  function firstLineTop(node) {
    const w = document.createTreeWalker(node, NodeFilter.SHOW_TEXT), r = document.createRange();
    let n;
    while ((n = w.nextNode())) { r.selectNodeContents(n); const q = r.getClientRects()[0]; if (q && q.height) return q.top; }
    return node.getBoundingClientRect().top;
  }

  // cfg: { geo, hf, title, author, extra:{bible, maps} }. Pagina cada .gx-flow de root y devuelve el total de hojas.
  function paginateDoc(rootEl, cfg) {
    const geo = cfg.geo, pitch = geo.h + geo.gap, bars = [], starts = {};
    let total = 0;
    for (const sec of Array.from(rootEl.querySelectorAll('.gx-flow'))) {
      const kind = sec.getAttribute('data-kind');
      const paper = el('pg-paper', `position:relative;width:${geo.w}px;padding:${geo.mt}px ${geo.mr}px 0 ${geo.ml}px;margin:0 auto ${geo.gap}px;box-sizing:border-box;display:flow-root`);
      sec.replaceWith(paper);
      const first = total;
      if (kind === 'cover') { paper.style.height = geo.h + 'px'; sec.style.height = geo.ch + 'px'; el('pg-sheet', `position:absolute;left:0;top:0;width:100%;height:${geo.h}px`, paper); paper.appendChild(sec); sec.style.position = 'relative'; total++; continue; }
      const sheets = el('', 'position:absolute;left:0;top:0;width:100%', paper);
      const floats = el('', '', paper);
      paper.style.isolation = 'isolate'; sheets.style.zIndex = -1;
      const src = new Map(Array.from(sec.querySelectorAll('.gx-notes .pn')).map((n) => [n.getAttribute('data-id'), n]));
      const store = sec.querySelector('.gx-notes');
      if (store) { store.style.cssText = `position:absolute;visibility:hidden;left:${geo.ml}px;width:${geo.cw}px;margin:0`; paper.appendChild(store); }
      paper.appendChild(sec);
      const h = new Map(Array.from(src, ([id, n]) => [id, n.getBoundingClientRect().height]));
      const one = src.size ? parseFloat(getComputedStyle(src.values().next().value).lineHeight) || 16 : 16;
      const pages = flow({ paper, floats, content: [sec], geo, noteH: (id) => h.get(id) || 0, noteLine: one, split: true });
      pages.forEach((p, i) => {
        const top = i * pitch;
        el('pg-sheet', `position:absolute;left:0;top:${top}px;width:100%;height:${geo.h}px`, sheets);
        if (p.notes.length) {
          const box = el('pg-notes', `position:absolute;left:${geo.ml}px;width:${geo.cw}px;top:${top + geo.mt + geo.ch - p.notesH}px;height:${p.notesH}px`, paper);
          el('pg-rule', `position:absolute;top:${SEP / 2}px`, box);
          let y = SEP;
          for (const n of p.notes) {
            const clip = el('', `position:absolute;left:0;top:${y}px;width:100%;height:${n.h}px;overflow:hidden`, box);
            const c = src.get(n.id).cloneNode(true); c.style.marginTop = -n.from + 'px'; clip.appendChild(c);
            y += n.h;
          }
        }
        bars.push({ paper, top, first: i === 0, page: total + i + 1, chapter: sec.getAttribute('data-title') || '', body: kind !== 'toc' });
      });
      if (store) store.remove();
      paper.style.height = pages.length * pitch - geo.gap + 'px';
      // Página en que empieza cada capítulo (varios comparten flujo si no van en hoja nueva). Se mira su primera línea:
      // la caja del bloque puede empezar en la hoja anterior.
      const box = paper.getBoundingClientRect();
      for (const m of sec.querySelectorAll('[data-ch]')) starts[m.getAttribute('data-ch')] = first + 1 + Math.floor((firstLineTop(m) - box.top) / pitch);
      total += pages.length;
    }
    const extra = cfg.extra || {}, all = total + (extra.bible || 0) + (extra.maps || 0);
    for (const b of bars) {
      const vals = { pagina: b.page, paginas: all, titulo: cfg.title, autor: cfg.author, capitulo: b.chapter };
      if (cfg.hf.header.on && !(cfg.hf.first && b.first)) b.paper.appendChild(hfBar('header', cfg.hf.header, vals, geo, b.top));
      if (cfg.hf.footer.on) b.paper.appendChild(hfBar('footer', cfg.hf.footer, vals, geo, b.top));
    }
    for (const s of rootEl.querySelectorAll('[data-toc]')) {
      const key = s.getAttribute('data-toc'), m = key.match(/^map(\d+)$/);
      const n = key === 'bible' ? (extra.bible ? total + 1 : '') : m ? (extra.maps ? total + (extra.bible || 0) + 1 + Number(m[1]) : '') : starts[key];
      s.textContent = n == null ? '' : n;
    }
    return total;
  }

  return { SEP, plan, measure, flow, fill, hfBar, paginateDoc };
});
