/* Grafema — herramientas de escritura: raya y comillas al teclear, revisión de diálogos, recortes, lectura en voz alta y arrastrar para ordenar. */
(function () {
  'use strict';
  const G = window.G;
  const h = G.h;
  const T = window.GrafemaTypography;
  const HL = typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight === 'function';
  Object.assign(G.icons, {
    quill: '<path d="M20 4c-7 0-12 4-14 12l-2 4M6 16c5 .5 9-1 11-5M9 12h6"/>', speaker: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/>',
    pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>', play: '<path d="M8 5.5v13l10.5-6.5z"/>', scissors: '<circle cx="6" cy="7" r="2.5"/><circle cx="6" cy="17" r="2.5"/><path d="M8.2 8.3 20 16.5M8.2 15.7 20 7.5"/>',
  });

  // Ordenar arrastrando. `move(id, before)` recibe el elemento movido y el que queda después (null = al final).
  G.dragSort = function dragSort(list, selector, move) {
    let id = null;
    const clear = () => G.$$('.drop-before,.drop-after', list).forEach((x) => x.classList.remove('drop-before', 'drop-after'));
    const target = (e) => {
      const items = G.$$(selector, list).filter((x) => x.dataset.id !== id);
      const next = items.find((x) => { const r = x.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
      return { next: next || null, last: items[items.length - 1] };
    };
    for (const el of G.$$(selector, list)) {
      el.draggable = true;
      el.addEventListener('dragstart', (e) => { id = el.dataset.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-grafema-order', id); el.classList.add('dragging'); });
      el.addEventListener('dragend', () => { id = null; el.classList.remove('dragging'); clear(); });
    }
    list.addEventListener('dragover', (e) => { if (!id) return; e.preventDefault(); clear(); const t = target(e); if (t.next) t.next.classList.add('drop-before'); else if (t.last) t.last.classList.add('drop-after'); });
    list.addEventListener('drop', (e) => { if (!id) return; e.preventDefault(); const t = target(e), moved = id; id = null; clear(); move(moved, t.next ? t.next.dataset.id : null); });
  };

  // ctx: { container, scroller, pid, getEd, inEd, plus, flatten, locate, afterEdit, focusEd, lastRange, chapterTitle, chapterId, renderSide, bible }
  G.writingTools = function writingTools(ctx) {
    const cfg = () => G.state.config.typing || T.DEFAULTS;

    // ------------------------------------------------------------ al teclear
    function onInput(e) {
      if (e.inputType !== 'insertText' || !e.data || e.data.length !== 1 || e.isComposing) return;
      const s = getSelection(); if (!s.rangeCount || !s.isCollapsed || s.anchorNode.nodeType !== 3) return;
      const node = s.anchorNode, at = s.anchorOffset, ed = ctx.getEd();
      let blk = node.parentElement; while (blk !== ed && !/^(P|H1|H2|H3|LI|DIV)$/.test(blk.tagName)) blk = blk.parentElement;
      const r = document.createRange(); r.setStart(blk, 0); r.setEnd(node, at);
      const frag = r.cloneContents(); G.$$('.tc.del,.fn', frag).forEach((x) => x.remove());
      const hit = T.onType(frag.textContent.replace(/\u200B/g, ''), cfg());
      if (!hit || at < hit.del) return;
      r.setStart(node, at - hit.del); ctx.plus.replaceRange(r, hit.ins); ctx.afterEdit(); // paso aparte: Ctrl+Z devuelve lo tecleado
    }

    // ------------------------------------------------------------ revisión de diálogos y signos
    function findings() {
      const { str, map } = ctx.flatten(), out = []; let base = 0;
      for (const p of str.split('\n')) { for (const x of T.review(p, cfg())) out.push(Object.assign({ at: base + x.i, p, base }, x)); base += p.length + 1; }
      return out.map((x) => { const a = ctx.locate(map, x.at, false), b = ctx.locate(map, x.at + x.len, true); if (!a || !b) return null; const r = document.createRange(); r.setStart(a.node, a.offset); r.setEnd(b.node, b.offset); return Object.assign(x, { r }); }).filter(Boolean);
    }
    const apply = (x) => { x.r.startContainer.parentElement.scrollIntoView({ block: 'center' }); ctx.plus.replaceRange(x.r, x.to); };
    function openReview() {
      if (ctx.plus.mode() === 'read') return G.toast('Sal del modo lectura para revisar el texto.');
      const skipped = new Set(), key = (x) => x.why + '|' + x.i + '|' + x.p;
      const list = h('div', { class: 'wr-list scroll' }), count = h('p', { class: 'muted', 'aria-live': 'polite' });
      const cut = (x) => { const a = Math.max(0, x.i - 32), end = x.i + x.len; return [(a ? '…' : '') + x.p.slice(a, x.i), x.p.slice(x.i, end), x.p.slice(end, end + 32) + (x.p.length > end + 32 ? '…' : '')]; };
      let all = null;
      const draw = () => {
        const items = findings().filter((x) => !skipped.has(key(x))), auto = items.filter((x) => x.to !== null);
        count.textContent = !items.length ? 'Todo en orden: no encontré nada que corregir en este capítulo.' : `${G.fmt(items.length)} ${items.length === 1 ? 'detalle' : 'detalles'} en este capítulo.`;
        if (all) all.disabled = !auto.length;
        G.clear(list);
        items.slice(0, 200).forEach((x) => { const [a, m, b] = cut(x); list.appendChild(h('div', { class: 'wr-item' }, h('div', { class: 'wr-why' }, x.why),
          h('div', { class: 'wr-ex' }, a, x.to === null ? h('mark', {}, m) : [h('del', {}, m.replace(/ /g, '·')), h('ins', {}, x.to.replace(/ /g, '·'))], b),
          h('div', { class: 'row' }, x.to === null ? h('button', { class: 'btn sm', type: 'button', onclick: () => { api.close(); const s = getSelection(); ctx.getEd().focus(); s.removeAllRanges(); s.addRange(x.r); x.r.startContainer.parentElement.scrollIntoView({ block: 'center' }); } }, 'Ir al texto') : h('button', { class: 'btn sm', type: 'button', onclick: () => { apply(x); ctx.afterEdit(); draw(); } }, 'Corregir'),
            h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { skipped.add(key(x)); draw(); } }, 'Dejar así')))); });
        if (items.length > 200) list.appendChild(h('p', { class: 'dim' }, `Se muestran 200 de ${G.fmt(items.length)}.`));
      };
      let api = null;
      G.modal({ title: 'Diálogos y signos', width: 620, body: (a) => { api = a; return h('div', { class: 'col gap-12' }, count, list); }, actions: [{ id: 'all', label: 'Corregir todo', keepOpen: true, onClick: () => {
        const items = findings().filter((x) => x.to !== null && !skipped.has(key(x))); for (const x of items.reverse()) ctx.plus.replaceRange(x.r, x.to); ctx.afterEdit(); draw();
      } }, { label: 'Listo', primary: true }] });
      all = api.buttons.all; draw();
    }
    function openOptions() {
      const c = Object.assign({}, cfg()), save = (k, v) => { c[k] = v; G.setConfig({ typing: c }).catch((e) => G.toast(e.message, { kind: 'err' })); };
      G.modal({ title: 'Signos al escribir', width: 480, body: h('div', { class: 'col gap-16' },
        G.switch({ checked: c.dash, label: 'Cambiar - y -- por raya (—) en los diálogos', onChange: (v) => save('dash', v) }).el, G.switch({ checked: c.dots, label: 'Cambiar ... por puntos suspensivos (…)', onChange: (v) => save('dots', v) }).el,
        h('div', { class: 'field' }, h('div', { class: 'lbl' }, 'Al escribir comillas rectas'), G.seg([{ value: 'english', label: '“Inglesas”' }, { value: 'latin', label: '«Latinas»' }, { value: 'off', label: 'Sin cambios' }], c.quotes, (v) => save('quotes', v), 'Comillas')),
        h('p', { class: 'hint' }, 'Si alguna vez no quieres el cambio, pulsa Ctrl+Z justo después.')), actions: [{ label: 'Listo', primary: true }] });
    }

    // ------------------------------------------------------------ recortes
    let clips = null;
    const saver = G.saver(() => G.call('extra:write', { projectId: ctx.pid, part: 'clips', data: clips }), 500, (s, e) => { if (s === 'error') G.toast('No se guardaron los recortes: ' + G.errMsg(e), { kind: 'err' }); });
    const ready = G.call('extra:read', { projectId: ctx.pid, part: 'clips' }).then((r) => { clips = r.data && Array.isArray(r.data.items) ? r.data : { items: [] }; ctx.renderSide(); });
    ready.catch((e) => G.toast('No se pudieron abrir los recortes: ' + G.errMsg(e), { kind: 'err' }));
    async function clip(cut) {
      if (!clips) { try { await ready; } catch (_) { return; } }
      ctx.focusEd(); const model = ctx.plus.selectionModel(), text = getSelection().toString().replace(/\u200B/g, '').trim();
      if (!model || !text) return G.toast('Selecciona primero el texto que quieres guardar.');
      if (cut && ctx.plus.mode() === 'read') return G.toast('Sal del modo lectura para cortar texto.');
      clips.items.unshift({ id: G.uid(), text: text.slice(0, 400), model, from: ctx.chapterTitle(), at: new Date().toISOString() });
      saver.touch(); if (!(await saver.flush())) { clips.items.shift(); return; } // primero queda a salvo; solo entonces se quita del texto
      if (cut) { ctx.plus.tracking() ? ctx.plus.insertTracked('') : document.execCommand('delete'); ctx.afterEdit(); }
      ctx.renderSide(); G.toast(cut ? 'Texto movido a Recortes.' : 'Copia guardada en Recortes.', { kind: 'ok' });
    }
    function renderClips(host) {
      const btn = (icon, label, fn) => h('button', { class: 'btn sm', type: 'button', onmousedown: (e) => e.preventDefault(), onclick: fn }, G.icon(icon, 14), label);
      host.append(h('div', { class: 'side-head' }, h('h2', { class: 'strong grow' }, 'Recortes')), h('div', { class: 'row wrap wr-actions' }, btn('scissors', 'Cortar', () => clip(true)), btn('copy', 'Copiar', () => clip(false))));
      const list = h('div', { class: 'side-list scroll', role: 'list' }); host.appendChild(list);
      if (!clips || !clips.items.length) { list.appendChild(h('p', { class: 'dim wr-empty' }, 'Guarda aquí lo que quitas del manuscrito, por si lo quieres de vuelta. Selecciona un texto y pulsa Cortar.')); return; }
      for (const c of clips.items) list.appendChild(h('div', { class: 'wr-clip', role: 'listitem' }, h('div', { class: 'wr-text' }, c.text), h('div', { class: 'row' }, h('span', { class: 'dim ellip grow', title: c.from }, c.from),
        h('button', { class: 'ibtn sm', type: 'button', title: 'Insertar donde está el cursor', 'aria-label': 'Insertar recorte', onmousedown: (e) => e.preventDefault(), onclick: () => { if (ctx.plus.mode() === 'read') return G.toast('Sal del modo lectura para insertar texto.'); ctx.focusEd(); if (ctx.plus.tracking()) { ctx.plus.insertTracked(DocModel.plainText(c.model)); ctx.afterEdit(); } else ctx.plus.pasteModel(DocModel.sanitizeModel(c.model)); } }, G.icon('import', 14)),
        h('button', { class: 'ibtn sm', type: 'button', title: 'Eliminar recorte', 'aria-label': 'Eliminar recorte', onclick: () => { const i = clips.items.indexOf(c); clips.items.splice(i, 1); saver.touch(); ctx.renderSide(); G.toast('Recorte eliminado.', { action: { label: 'Deshacer', fn: () => { if (dead) return; clips.items.splice(i, 0, c); saver.touch(); ctx.renderSide(); } } }); } }, G.icon('trash', 14)))));
    }

    // ------------------------------------------------------------ lectura en voz alta
    const synth = window.speechSynthesis, voiceCfg = () => G.state.config.voice || { name: '', rate: 1 };
    // Solo voces instaladas en el equipo: las de internet enviarían el manuscrito fuera.
    const voices = () => (synth ? synth.getVoices().filter((v) => v.localService) : []).sort((a, b) => /^es/i.test(b.lang) - /^es/i.test(a.lang) || a.name.localeCompare(b.name));
    let reading = null, dead = false;
    const bar = h('div', { class: 'wr-read', role: 'toolbar', 'aria-label': 'Lectura en voz alta', hidden: true }); ctx.scroller.before(bar);
    function mark(x) {
      if (HL) CSS.highlights.delete('g-read'); if (!x) return;
      const a = ctx.locate(reading.map, x.i, false), b = ctx.locate(reading.map, x.i + x.text.length, true); if (!a || !b || !a.node.isConnected || !b.node.isConnected) return;
      const r = document.createRange(); r.setStart(a.node, a.offset); r.setEnd(b.node, Math.min(b.offset, b.node.length)); if (HL) CSS.highlights.set('g-read', new Highlight(r));
      const q = r.getBoundingClientRect(), v = ctx.scroller.getBoundingClientRect(); if (q.top < v.top + 40 || q.bottom > v.bottom - 90) a.node.parentElement.scrollIntoView({ block: 'center', behavior: G.anim() ? 'smooth' : 'instant' });
    }
    function speak() {
      if (!reading) return; const my = reading, turn = ++my.turn; synth.cancel();
      const x = my.list[my.n]; if (!x) return stop();
      mark(x); my.paused = false; drawBar();
      const u = new SpeechSynthesisUtterance(x.text.replace(/\u200B/g, '')), v = voices().find((y) => y.name === voiceCfg().name) || voices()[0];
      u.voice = v; u.lang = v.lang; u.rate = voiceCfg().rate;
      u.onend = () => { if (reading === my && my.turn === turn && !my.paused) { my.n++; speak(); } };
      u.onerror = (e) => { if (reading === my && my.turn === turn && !/interrupted|canceled/.test(e.error)) { stop(); G.toast('La voz de Windows no pudo leer el texto.', { kind: 'err' }); } };
      my.u = u; synth.speak(u); // se guarda la referencia: Chromium puede descartarla y no avisar del final
    }
    // Pausar reinicia la oración al seguir: pause() de Chromium se queda mudo con algunas voces de Windows.
    const toggle = () => { if (reading.paused) speak(); else { reading.paused = true; reading.turn++; synth.cancel(); drawBar(); } };
    const jump = (d) => { reading.n = G.clamp(reading.n + d, 0, reading.list.length - 1); speak(); };
    function stop() { if (!reading) return; reading = null; synth.cancel(); mark(null); bar.hidden = true; }
    function drawBar() {
      const b = (icon, label, fn) => h('button', { class: 'ibtn', type: 'button', title: label, 'aria-label': label, onclick: fn }, G.icon(icon, 18));
      const rate = h('select', { class: 'select sm', 'aria-label': 'Velocidad' }, [0.75, 1, 1.25, 1.5, 2].map((r) => h('option', { value: String(r), selected: r === voiceCfg().rate }, String(r).replace('.', ',') + '×')));
      const voice = h('select', { class: 'select sm wr-voice', 'aria-label': 'Voz' }, voices().map((v) => h('option', { value: v.name, selected: v.name === voiceCfg().name }, v.name.replace(/^Microsoft /, ''))));
      const set = (p) => G.setConfig({ voice: Object.assign({}, voiceCfg(), p) }).then(() => { if (reading && !reading.paused) speak(); }).catch((e) => G.toast(e.message, { kind: 'err' }));
      rate.addEventListener('change', () => set({ rate: Number(rate.value) })); voice.addEventListener('change', () => set({ name: voice.value }));
      const had = bar.contains(document.activeElement) && document.activeElement.getAttribute('aria-label');
      bar.hidden = false; G.clear(bar).append(b('chevL', 'Oración anterior', () => jump(-1)), b(reading.paused ? 'play' : 'pause', reading.paused ? 'Seguir leyendo' : 'Pausar', toggle), b('chevR', 'Oración siguiente', () => jump(1)), rate, voice, b('close', 'Terminar la lectura', stop));
      if (had) { const f = G.$$('[aria-label]', bar).find((x) => x.getAttribute('aria-label') === had) || G.$$('.ibtn', bar)[1]; f.focus(); }
    }
    async function read() {
      if (synth && !voices().length) await new Promise((r) => { synth.addEventListener('voiceschanged', r, { once: true }); setTimeout(r, 1200); }); // Chromium las carga al pedirlas por primera vez
      if (dead) return;
      if (!voices().length) return G.toast('No encontré voces instaladas. En Windows se agregan en Configuración › Hora e idioma › Voz.', { kind: 'warn', ms: 9000 });
      const { str, map } = ctx.flatten(), caret = ctx.lastRange(); let from = 0;
      if (caret && ctx.inEd(caret.startContainer)) { const m = map.find((x) => x.node === caret.startContainer); if (m) from = m.start + caret.startOffset; }
      let list = T.sentences(str, from); if (!list.length) list = T.sentences(str); // el cursor estaba al final
      if (!list.length) return G.toast('Este capítulo todavía no tiene texto.');
      stop(); reading = { list, map, n: 0, turn: 0, paused: false }; speak();
    }

    const menu = (btn) => G.menu(btn, [
      { label: 'Revisar diálogos y signos', icon: 'check', onClick: openReview },
      { label: 'Buscar en todo el libro', icon: 'search', hint: 'Ctrl+Mayús+B', onClick: () => G.go('booktext') },
      { label: 'Repeticiones y muletillas', icon: 'copy', onClick: () => G.go('booktext', { tab: 'repeats', chapterId: ctx.chapterId() }) },
      { label: 'Leer en voz alta desde aquí', icon: 'speaker', onClick: read },
      { label: 'Mover selección a Recortes', icon: 'scissors', onClick: () => clip(true) },
      { separator: true },
      ...ctx.bible.items(),
      { separator: true },
      { label: 'Raya, comillas y puntos al escribir…', icon: 'sliders', onClick: openOptions },
    ], { align: 'right' });
    return {
      menu, renderClips, stop, clipCount: () => (clips ? clips.items.length : 0),
      attach(el) { stop(); el.addEventListener('input', (e) => { stop(); onInput(e); }); },
      destroy() { dead = true; stop(); saver.destroy(); },
    };
  };
})();
