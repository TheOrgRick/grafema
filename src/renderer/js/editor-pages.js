/* Grafema — hojas del editor: papel separado por páginas, encabezado, pie, número y notas al pie editables en su hoja.
 * El cálculo está en shared/paginator.js; aquí se dibuja y se decide cuándo recalcular. */
(function () {
  'use strict';
  const G = window.G;
  const h = G.h;
  const DM = window.DocModel;
  const PG = window.Paginator;
  const GAP = 28;

  // ctx: { paper, scroller, title, getEd, notes: () => Map(id → nota), paged: () => bool, onNote(), onNoteExit(id), onLayout(pages), openHf(kind), values() }
  G.editorPages = function editorPages(ctx) {
    const { paper, scroller } = ctx;
    const sheets = h('div', { class: 'pg-sheets', 'aria-hidden': 'true' });
    const floats = h('div', { 'aria-hidden': 'true' });
    const notesEl = h('div', { class: 'pg-notes', role: 'group', 'aria-label': 'Notas al pie' });
    const barsEl = h('div', { class: 'pg-bars', 'aria-hidden': 'true' });
    paper.prepend(sheets, floats);
    paper.append(notesEl, barsEl);
    const noteEls = new Map();
    let geo = null, hf = null, pages = [], raf = 0, timer = 0, cost = 0, follow = false;

    function setPage(page) {
      hf = DM.pageHf(page);
      geo = Object.assign(DM.pageGeometry(page, hf), { gap: GAP });
      const s = ctx.container.style;
      for (const [k, v] of [['--page-w', geo.w], ['--page-h', geo.h], ['--m-t', geo.mt], ['--m-r', geo.mr], ['--m-b', geo.mb], ['--m-l', geo.ml], ['--content-h', geo.ch]]) s.setProperty(k, v + 'px');
      schedule();
    }

    // ---- notas: cada una es un elemento fijo que solo cambia de posición, para no perder el foco al escribir
    function noteEl(id) {
      let e = noteEls.get(id);
      if (e) return e;
      const text = h('div', { class: 'pn-t', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', spellcheck: 'true', lang: 'es', 'data-ph': 'Escribe la nota…' });
      text.innerHTML = DM.noteHtml(ctx.notes().get(id));
      text.addEventListener('input', () => {
        const n = DM.cleanNote({ id, runs: DM.domToRuns(text) });
        ctx.notes().set(id, n);
        if (!n.text) G.clear(text);   // sin <br> sobrante: así se ve la indicación
        ctx.onNote(); schedule();
      });
      text.addEventListener('paste', (ev) => { ev.preventDefault(); document.execCommand('insertText', false, ev.clipboardData.getData('text/plain').replace(/\s*\r?\n\s*/g, ' ')); });
      text.addEventListener('drop', (ev) => ev.preventDefault());
      text.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); document.execCommand('insertLineBreak'); }
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); ctx.onNoteExit(id); }
      });
      const num = h('button', { class: 'pn-n', type: 'button', title: 'Volver a la llamada en el texto', onclick: () => ctx.onNoteExit(id) });
      e = h('div', { class: 'pn', 'data-id': id }, num, text);
      noteEls.set(id, e); notesEl.appendChild(e);
      return e;
    }
    function syncNotes() {
      const ids = G.$$('.fn[data-fn]', ctx.getEd()).map((e) => e.getAttribute('data-fn'));
      const seen = new Set(ids);
      for (const [id, e] of [...noteEls]) if (!seen.has(id)) { e.remove(); noteEls.delete(id); }
      const editable = ctx.getEd().getAttribute('contenteditable') === 'true';
      ids.forEach((id, i) => {
        const e = noteEl(id), n = String(i + 1);
        if (e.firstChild.textContent !== n) { e.firstChild.textContent = n; e.lastChild.setAttribute('aria-label', 'Nota al pie ' + n); }
        e.lastChild.setAttribute('contenteditable', String(editable));
        e.style.order = i;
      });
    }
    function reset() { for (const e of noteEls.values()) e.remove(); noteEls.clear(); }
    function focusNote(id) {
      now();
      const e = noteEls.get(id); if (!e) return;
      const t = e.lastChild;
      t.focus({ preventScroll: true });
      const r = document.createRange(); r.selectNodeContents(t); r.collapse(false);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      e.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    }

    // ---- cálculo
    function schedule(typing) {
      if (typing) follow = true;
      if (raf || timer) return;
      const run = () => { raf = 0; timer = 0; now(); };
      // En capítulos enormes, donde medir cuesta más que un cuadro, se espera a una pausa breve.
      if (cost > 14) timer = setTimeout(run, Math.min(500, cost * 5)); else raf = requestAnimationFrame(run);
    }
    function now() {
      cancelAnimationFrame(raf); clearTimeout(timer); raf = 0; timer = 0;
      const ed = ctx.getEd();
      if (!ed || !geo || !paper.clientWidth) return;
      const t0 = performance.now(), paged = ctx.paged();
      paper.classList.toggle('flow', !paged);
      syncNotes();
      if (!paged) {
        G.clear(floats); G.clear(sheets); G.clear(barsEl); paper.style.minHeight = '';
        for (const e of noteEls.values()) e.style.cssText = 'order:' + e.style.order;
        notesEl.hidden = !noteEls.size;
        pages = []; ctx.onLayout(pages); return;
      }
      notesEl.hidden = false;
      const top = scroller.scrollTop, k = paper.getBoundingClientRect().width / geo.w;
      const size = new Map();
      for (const [id, e] of noteEls) { e.style.maxHeight = ''; }
      // Una nota larguísima se desplaza dentro de su hueco en pantalla; en el PDF continúa en la hoja siguiente.
      const max = Math.floor(geo.ch * 0.55);
      for (const [id, e] of noteEls) size.set(id, Math.min(max, Math.ceil(e.getBoundingClientRect().height / k)));
      pages = PG.flow({ paper, floats, content: [ctx.title, ed], geo, scale: k, noteH: (id) => size.get(id) || 0, noteLine: 18, split: false });
      draw(size, max);
      scroller.scrollTop = top;
      if (follow) keepCaret();
      follow = false;
      cost = performance.now() - t0;
      ctx.onLayout(pages);
    }
    function draw(size, max) {
      const pitch = geo.h + GAP;
      while (sheets.childNodes.length > pages.length) sheets.lastChild.remove();
      while (sheets.childNodes.length < pages.length) sheets.appendChild(h('div', { class: 'pg-sheet' }, h('div', { class: 'pg-rule' })));
      const vals = Object.assign({ paginas: pages.length }, ctx.values());
      G.clear(barsEl);
      pages.forEach((p, i) => {
        const top = i * pitch, sh = sheets.childNodes[i];
        sh.style.top = top + 'px';
        sh.firstChild.style.cssText = p.notes.length ? `top:${geo.mt + geo.ch - p.notesH + PG.SEP / 2}px` : 'display:none';
        let y = top + geo.mt + geo.ch - p.notesH + PG.SEP;
        for (const n of p.notes) { const e = noteEls.get(n.id); if (!e) continue; e.style.top = y + 'px'; e.style.maxHeight = size.get(n.id) >= max ? max + 'px' : ''; y += n.h; }
        vals.pagina = i + 1;
        for (const kind of ['header', 'footer']) {
          if (!hf[kind].on || (kind === 'header' && hf.first && !i)) continue;
          const b = PG.hfBar(kind, hf[kind], vals, geo, top);
          b.title = kind === 'header' ? 'Doble clic para cambiar el encabezado' : 'Doble clic para cambiar el pie de página';
          b.addEventListener('dblclick', () => ctx.openHf(b));
          barsEl.appendChild(b);
        }
      });
    }
    // Si la línea que se escribe pasó a otra hoja, el papel la sigue.
    function keepCaret() {
      const s = getSelection(), ed = ctx.getEd();
      if (!s.rangeCount || !ed.contains(s.anchorNode)) return;
      const c = caretRect(s.getRangeAt(0)), v = scroller.getBoundingClientRect();
      if (!c) return;
      if (c.bottom > v.bottom - 24) scroller.scrollTop += c.bottom - v.bottom + Math.min(160, v.height / 4);
      else if (c.top < v.top) scroller.scrollTop -= v.top - c.top + 40;
    }
    function caretRect(r) {
      const q = r.getClientRects()[0];
      if (q) return q;
      const n = r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer.childNodes[r.startOffset] || r.startContainer;
      const br = n.tagName === 'BR' ? n : n.querySelector && n.querySelector('br');
      return (br || n).getBoundingClientRect ? (br || n).getBoundingClientRect() : null;
    }
    // Hoja en la que está el cursor (o la que se ve, si no hay cursor en el texto).
    function current() {
      if (!pages.length) return null;
      const s = getSelection(), ed = ctx.getEd(), box = paper.getBoundingClientRect();
      const c = s.rangeCount && ed.contains(s.anchorNode) ? caretRect(s.getRangeAt(0)) : null;
      const y = c ? c.top : scroller.getBoundingClientRect().top + scroller.clientHeight / 2;
      return G.clamp(Math.floor((y - box.top) / (box.width / geo.w) / (geo.h + GAP)) + 1, 1, pages.length);
    }

    const onFonts = () => schedule();
    if (document.fonts) document.fonts.addEventListener('loadingdone', onFonts);
    return { setPage, schedule, now, reset, focusNote, current, count: () => pages.length, destroy() { cancelAnimationFrame(raf); clearTimeout(timer); if (document.fonts) document.fonts.removeEventListener('loadingdone', onFonts); } };
  };
})();
