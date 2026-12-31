/* Grafema — Misterio: dónde se siembra y se revela cada pista, a quién señala y qué falta por cerrar. */
(function () {
  'use strict';
  const G = window.G;
  const h = G.h;
  const Y = window.GrafemaStory;
  const M = window.GrafemaMentions;
  G.icons.clue = '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5M8.5 10.5h4"/>';

  G.views.mystery = async function mysteryView(container) {
    const pid = G.state.project.id, chapters = G.state.project.chapters, order = chapters.map((c) => c.id);
    const [b, l, t] = await Promise.all([G.call('bible:read', { projectId: pid }), G.call('extra:read', { projectId: pid, part: 'mystery' }), G.call('chapter:texts', { projectId: pid })]);
    const bible = b.data || G.bibleDefaults(), links = (l.data && l.data.links) || {}, find = M.finder(bible), first = new Map();
    t.chapters.forEach((c, i) => { for (const id of M.count(find, c.text).keys()) if (!first.has(id)) first.set(id, i); });
    const saver = G.saver(() => G.call('extra:write', { projectId: pid, part: 'mystery', data: { links } }), 400, (s, e) => { state.textContent = s === 'saving' || s === 'dirty' ? 'Guardando…' : s === 'error' ? 'Error al guardar: ' + G.errMsg(e) : 'Guardado'; });
    const state = h('span', { class: 'dim', 'aria-live': 'polite' }), body = h('div', { class: 'my-body' });

    async function edit(c) {
      const isNew = !c; c = c || { name: '', planted: null, revealed: null, to: null, fake: false };
      const m = Y.read(bible, links), chap = (cur, none) => h('select', { class: 'select' }, h('option', { value: '' }, none), chapters.map((x, i) => h('option', { value: x.id, selected: x.id === cur }, `${i + 1}. ${x.title}`)));
      const name = h('input', { class: 'input', type: 'text', maxlength: 100, value: c.name, placeholder: 'Por ejemplo: El reloj parado', 'data-autofocus': '' }), planted = chap(c.planted, 'Todavía no'), revealed = chap(c.revealed, 'Todavía no');
      const to = h('select', { class: 'select' }, h('option', { value: '' }, 'A nadie'), m.suspects.map((s) => h('option', { value: s.id, selected: s.id === c.to }, s.name))), fake = G.switch({ checked: c.fake, label: 'Es una pista falsa' });
      const r = await G.modal({ title: isNew ? 'Nueva pista' : 'Pista', width: 520, body: h('div', { class: 'col gap-16' }, G.field('Pista', name).el, h('div', { class: 'grid2' }, G.field('Se siembra en', planted).el, G.field('Se revela en', revealed).el), G.field('Señala a', to, m.suspects.length ? null : { hint: 'Crea fichas de tipo Sospechoso en la biblia.' }).el, fake.el),
        actions: [...(isNew ? [] : [{ label: 'Abrir ficha', value: 'open' }]), { label: 'Cancelar', value: null }, { label: 'Guardar', primary: true, value: 'save' }] });
      if (r === 'open') return G.go('bible', { select: c.id });
      if (r !== 'save') return;
      let type = m.clueType, p = isNew ? null : bible.profiles.find((x) => x.id === c.id);
      if (!type) { type = G.bibleDefaults().types.find((x) => /pista/i.test(x.name)); bible.types.push(type); }
      const now = new Date().toISOString(); if (!p) { p = { id: G.uid(), typeId: type.id, name: '', values: {}, created: now, updated: now }; bible.profiles.push(p); }
      const f = (bible.types.find((x) => x.id === p.typeId).fields || []).find((x) => /falsa/i.test(x.label));
      p.name = name.value.trim() || 'Pista sin nombre'; if (f) p.values[f.id] = fake.input.checked; p.updated = now;
      links[p.id] = { planted: planted.value || null, revealed: revealed.value || null, to: to.value || null };
      try { await G.call('bible:write', { projectId: pid, data: bible }); } catch (e) { G.toast(G.errMsg(e), { kind: 'err' }); }
      saver.touch(); draw();
    }
    function draw() {
      const m = Y.read(bible, links), warn = Y.warnings(m, order, first), nameOf = (id) => (m.suspects.find((s) => s.id === id) || {}).name;
      const open = (id) => { const c = m.clues.find((x) => x.id === id); return c ? edit(c) : G.go('bible', { select: id }); };
      G.clear(body);
      if (!m.clues.length && !m.suspects.length) { body.appendChild(h('div', { class: 'empty' }, h('div', { class: 't-sub' }, 'Aún no hay pistas ni sospechosos'), h('p', { style: { maxWidth: '420px' } }, 'Añade una pista y di en qué capítulo se siembra y en cuál se revela. Los sospechosos salen de las fichas de ese tipo en tu biblia.'), h('button', { class: 'btn primary', type: 'button', onclick: () => edit(null) }, 'Añadir la primera pista'))); return; }
      const cell = (c, i) => { const p = order[i] === c.planted, r = order[i] === c.revealed, a = order.indexOf(c.planted), z = order.indexOf(c.revealed), mid = a >= 0 && z >= 0 && i > a && i < z; const label = p && r ? 'Se siembra y se revela' : p ? 'Se siembra' : r ? 'Se revela' : ''; return h('td', { class: mid ? 'mid' : '', title: label || null }, label ? h('span', { class: 'my-dot' + (p ? ' p' : '') + (r ? ' r' : ''), role: 'img', 'aria-label': label }) : null); };
      body.append(
        h('section', { class: 'bt-ch' }, h('h2', { class: 'strong' }, 'Por resolver'), warn.length ? h('ul', { class: 'my-warn' }, warn.map((w) => h('li', {}, G.icon('warn', 16), w.id ? h('button', { type: 'button', onclick: () => open(w.id) }, w.text) : w.text))) : h('p', { class: 'muted' }, 'Todo cierra: cada pista se siembra, se explica y apunta a donde debe.')),
        m.clues.length ? h('section', { class: 'bt-ch' }, h('h2', { class: 'strong' }, 'Pistas por capítulo'), h('p', { class: 'muted my-key' }, h('span', { class: 'my-dot p' }), 'Se siembra', h('span', { class: 'my-dot r' }), 'Se revela'),
          h('div', { class: 'my-scroll scroll' }, h('table', { class: 'my-table' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Pista'), chapters.map((c, i) => h('th', { scope: 'col', title: c.title }, h('button', { type: 'button', 'aria-label': `${i + 1}. ${c.title}. Abrir capítulo`, onclick: () => G.go('editor', { chapterId: c.id }) }, String(i + 1)))))),
            h('tbody', {}, m.clues.map((c) => h('tr', {}, h('th', { scope: 'row' }, h('button', { type: 'button', onclick: () => edit(c) }, h('span', { class: 'ellip' }, c.name), h('span', { class: 'dim ellip' }, [c.fake && 'Falsa', nameOf(c.to) && 'Señala a ' + nameOf(c.to)].filter(Boolean).join(' · ') || 'No señala a nadie'))), chapters.map((x, i) => cell(c, i)))))))) : '',
        m.suspects.length ? h('section', { class: 'bt-ch' }, h('h2', { class: 'strong' }, 'Sospechosos'), h('div', { class: 'my-sus' }, m.suspects.map((s) => { const n = m.clues.filter((c) => c.to === s.id).length, f = first.get(s.id); return h('button', { class: 'mn-row', type: 'button', onclick: () => G.go('bible', { select: s.id }) }, h('span', { class: 'grow ellip' }, h('strong', {}, s.name), s.guilty ? ' · Culpable' : ''), h('span', { class: 'dim' }, [n === 1 ? '1 pista' : n + ' pistas', f === undefined ? 'no sale en el texto' : 'sale desde el capítulo ' + (f + 1), s.motive ? 'con móvil' : 'sin móvil', s.alibi ? 'con coartada' : 'sin coartada'].join(', '))); }))) : '');
    }
    container.className = 'bt scroll';
    container.appendChild(h('div', { class: 'bt-in' }, h('header', { class: 'row wrap' }, h('h1', { class: 't-title grow' }, 'Misterio'), state, h('button', { class: 'btn primary', type: 'button', onclick: () => edit(null) }, G.icon('plus', 16), 'Nueva pista')), body));
    draw();
    return { destroy: () => saver.destroy() };
  };
})();
