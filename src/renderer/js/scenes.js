/* Grafema — Escenas: tarjetas por capítulo con resumen, punto de vista, lugar, trama y estado; se ordenan arrastrando. */
(function () {
  'use strict';
  const G = window.G;
  const h = G.h;
  const M = window.GrafemaGoals;
  G.icons.board = '<rect x="3.5" y="4" width="5" height="16" rx="1.2"/><rect x="10.5" y="4" width="5" height="10" rx="1.2"/><rect x="17.5" y="4" width="3" height="13" rx="1.2"/>';
  const STATES = [['idea', 'Idea'], ['draft', 'Borrador'], ['review', 'En revisión'], ['done', 'Lista']];
  const stateName = (v) => (STATES.find((x) => x[0] === v) || STATES[0])[1];

  G.views.scenes = async function scenesView(container) {
    const pid = G.state.project.id;
    const [saved, bibleR] = await Promise.all([G.call('extra:read', { projectId: pid, part: 'scenes' }), G.call('bible:read', { projectId: pid })]);
    const data = { scenes: (saved.data && Array.isArray(saved.data.scenes) ? saved.data.scenes : []).filter((s) => s && s.id) };
    const bible = bibleR.data || { types: [], profiles: [] }, typeOf = (p) => bible.types.find((t) => t.id === p.typeId) || {};
    const people = bible.profiles.filter((p) => typeOf(p).icon === 'user'), places = bible.profiles.filter((p) => ['pin', 'flag'].includes(typeOf(p).icon));
    const nameOf = (id) => { const p = bible.profiles.find((x) => x.id === id); return p ? p.name || 'Sin nombre' : ''; };
    const chapters = () => G.state.project.chapters, chapterOf = (s) => (chapters().some((c) => c.id === s.chapterId) ? s.chapterId : ''); // si el capítulo se borró, la escena queda «Sin capítulo»
    const plots = () => [...new Set(data.scenes.map((s) => (s.plot || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
    const color = (plot) => G.TYPE_COLORS[plots().indexOf(plot) % G.TYPE_COLORS.length];
    const filter = { plot: '', pov: '', state: '' };
    const passes = (s) => (!filter.plot || s.plot === filter.plot) && (!filter.pov || s.pov === filter.pov) && (!filter.state || (s.state || 'idea') === filter.state);

    const stateEl = h('span', { class: 'dim', 'aria-live': 'polite' }), filters = h('div', { class: 'row wrap' }), board = h('div', { class: 'sc-board scroll' });
    const saver = G.saver(() => G.call('extra:write', { projectId: pid, part: 'scenes', data }), 500, (s, e) => { stateEl.textContent = s === 'saving' || s === 'dirty' ? 'Guardando…' : s === 'error' ? 'Error al guardar: ' + G.errMsg(e) : 'Guardado'; });
    const changed = () => { saver.touch(); draw(); };

    // Coloca una escena en un capítulo, antes de otra (null = al final).
    function place(s, chapterId, before) {
      if (before === s.id) return;
      data.scenes.splice(data.scenes.indexOf(s), 1); s.chapterId = chapterId || null;
      const i = before ? data.scenes.findIndex((x) => x.id === before) : -1; data.scenes.splice(i < 0 ? data.scenes.length : i, 0, s); changed();
    }
    const option = (v, label, cur) => h('option', { value: v, selected: v === cur }, label);
    async function edit(s, isNew) {
      const input = (k, max, ph) => h('input', { class: 'input', type: 'text', maxlength: max, value: s[k] || '', placeholder: ph || '', spellcheck: 'true' });
      const title = input('title', 140, 'Por ejemplo: Ana encuentra la carta'); title.setAttribute('data-autofocus', '');
      const summary = h('textarea', { class: 'textarea', rows: 4, maxlength: 4000, placeholder: 'Qué pasa y qué cambia', spellcheck: 'true' }, s.summary || '');
      const listId = 'pl-' + G.uid(), plot = input('plot', 60, 'Principal, Romance, El robo…'); plot.setAttribute('list', listId);
      const pick = (list, cur) => h('select', { class: 'select' }, option('', 'Sin definir', cur || ''), list.map((p) => option(p.id, p.name || 'Sin nombre', cur)));
      const pov = pick(people, s.pov), where = pick(places, s.place), state = h('select', { class: 'select' }, STATES.map(([v, l]) => option(v, l, s.state || 'idea'))), chapter = h('select', { class: 'select' }, option('', 'Sin capítulo', chapterOf(s)), chapters().map((c, i) => option(c.id, `${i + 1}. ${c.title}`, chapterOf(s))));
      const r = await G.modal({ title: isNew ? 'Nueva escena' : 'Escena', width: 560, body: h('div', { class: 'col gap-16' }, G.field('Título', title).el, G.field('Resumen', summary).el,
        h('div', { class: 'grid2' }, G.field('Punto de vista', pov, people.length ? null : { hint: 'Los personajes salen de tu biblia.' }).el, G.field('Lugar', where, places.length ? null : { hint: 'Los lugares salen de tu biblia.' }).el, G.field('Trama', plot).el, G.field('Estado', state).el), G.field('Capítulo', chapter).el, h('datalist', { id: listId }, plots().map((x) => h('option', { value: x })))),
      actions: [...(isNew ? [] : [{ label: 'Eliminar', danger: true, value: 'delete' }]), { label: 'Cancelar', value: null }, { label: 'Guardar', primary: true, value: 'save' }] });
      if (r === 'delete') return remove(s);
      if (r !== 'save') return;
      Object.assign(s, { title: title.value.trim(), summary: summary.value.trim(), plot: plot.value.trim(), pov: pov.value || null, place: where.value || null, state: state.value });
      if (isNew) data.scenes.push(s);
      if (isNew || chapter.value !== chapterOf(s)) place(s, chapter.value, null); else changed();
    }
    function remove(s) { const i = data.scenes.indexOf(s); data.scenes.splice(i, 1); changed(); G.toast('Escena eliminada.', { action: { label: 'Deshacer', fn: () => { if (dead) return; data.scenes.splice(i, 0, s); changed(); } } }); }
    async function detect() {
      let texts; try { texts = (await G.call('chapter:texts', { projectId: pid })).chapters; } catch (e) { return G.toast(G.errMsg(e), { kind: 'err' }); }
      const add = texts.filter((c) => !data.scenes.some((s) => s.chapterId === c.id)).flatMap((c) => M.detectScenes(c.text).map((title) => ({ id: G.uid(), chapterId: c.id, title, summary: '', plot: '', pov: null, place: null, state: 'draft' })));
      if (!add.length) return G.toast('No encontré escenas nuevas. Solo se revisan los capítulos con texto que aún no tienen tarjetas.');
      data.scenes.push(...add); changed(); G.toast(add.length === 1 ? 'Se creó 1 tarjeta.' : `Se crearon ${add.length} tarjetas.`, { kind: 'ok', action: { label: 'Deshacer', fn: () => { if (dead) return; data.scenes = data.scenes.filter((s) => !add.includes(s)); changed(); } } });
    }

    let dragged = null, dead = false;
    function card(s) {
      const facts = [nameOf(s.pov) && ['user', nameOf(s.pov)], nameOf(s.place) && ['pin', nameOf(s.place)]].filter(Boolean);
      const el = h('button', { class: 'sc-card', type: 'button', draggable: 'true', 'data-id': s.id, onclick: () => edit(s) }, h('span', { class: 'sc-title' }, s.title || 'Escena sin título'), s.summary ? h('span', { class: 'sc-sum' }, s.summary) : null,
        facts.length ? h('span', { class: 'sc-facts' }, facts.map(([i, t]) => h('span', {}, G.icon(i, 13), t))) : null, h('span', { class: 'sc-tags' }, s.plot ? h('span', {}, h('span', { class: 'tdot', style: { background: color(s.plot) } }), s.plot) : '', h('span', { class: 'sc-state ' + (s.state || 'idea') }, stateName(s.state))));
      el.addEventListener('dragstart', (e) => { dragged = s; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-grafema-scene', s.id); el.classList.add('dragging'); });
      el.addEventListener('dragend', () => { dragged = null; el.classList.remove('dragging'); unmark(); });
      return el;
    }
    const unmark = () => G.$$('.sc-over,.drop-before', board).forEach((x) => x.classList.remove('sc-over', 'drop-before'));
    function column(c, i) {
      const id = c ? c.id : '', list = data.scenes.filter((s) => chapterOf(s) === id), shown = list.filter(passes);
      if (!c && !list.length) return '';
      const col = h('section', { class: 'sc-col', 'aria-label': c ? c.title : 'Sin capítulo' }, h('header', { class: 'sc-chead' }, c ? h('button', { class: 'sc-ctitle ellip', type: 'button', title: 'Abrir «' + c.title + '» en el manuscrito', onclick: () => G.go('editor', { chapterId: c.id }) }, `${i + 1}. ${c.title}`) : h('span', { class: 'sc-ctitle' }, 'Sin capítulo'), h('span', { class: 'dim' }, shown.length === list.length ? String(list.length) : `${shown.length} de ${list.length}`)),
        h('div', { class: 'sc-list' }, shown.map(card)), h('button', { class: 'btn sm ghost sc-add', type: 'button', 'aria-label': 'Añadir escena a ' + (c ? c.title : 'Sin capítulo'), onclick: () => edit({ id: G.uid(), chapterId: id || null, plot: filter.plot, pov: filter.pov || null, state: filter.state || 'idea' }, true) }, G.icon('plus', 14), 'Escena'));
      const next = (e) => G.$$('.sc-card', col).find((x) => { if (x.dataset.id === dragged.id) return false; const r = x.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
      col.addEventListener('dragover', (e) => { if (!dragged) return; e.preventDefault(); unmark(); const n = next(e); col.classList.add('sc-over'); if (n) n.classList.add('drop-before'); });
      col.addEventListener('drop', (e) => { if (!dragged) return; e.preventDefault(); const n = next(e), s = dragged; dragged = null; place(s, id, n ? n.dataset.id : null); });
      return col;
    }
    function draw() {
      const used = (k) => [...new Set(data.scenes.map((s) => s[k]).filter(Boolean))], sel = (k, label, opts) => { const e = h('select', { class: 'select sm', 'aria-label': label }, option('', label + ': todo', filter[k]), opts.map(([v, l]) => option(v, l, filter[k]))); e.addEventListener('change', () => { filter[k] = e.value; draw(); G.$(`[aria-label="${label}"]`, filters).focus(); }); return e; };
      if (filter.plot && !plots().includes(filter.plot)) filter.plot = ''; if (filter.pov && !used('pov').includes(filter.pov)) filter.pov = '';
      G.clear(filters).append(sel('plot', 'Trama', plots().map((x) => [x, x])), sel('pov', 'Punto de vista', used('pov').filter(nameOf).map((x) => [x, nameOf(x)])), sel('state', 'Estado', STATES));
      const x = board.scrollLeft; G.clear(board).append(column(null), ...chapters().map(column)); board.scrollLeft = x;
    }
    container.className = 'sc';
    container.append(h('header', { class: 'sc-head' }, h('h1', { class: 't-sub' }, 'Escenas'), filters, h('span', { class: 'grow' }), stateEl, h('button', { class: 'btn sm', type: 'button', title: 'Crea una tarjeta por cada escena separada con ***, # o --- en los capítulos sin tarjetas', onclick: detect }, 'Detectar en el manuscrito')), board);
    draw();
    return { destroy: () => { dead = true; saver.destroy(); } };
  };
})();
