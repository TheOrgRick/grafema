/* Grafema — cambios de un personaje a lo largo de la historia. Se guardan por libro, porque dependen de sus capítulos. */
(function () {
  'use strict';
  const G = window.G;
  const h = G.h;
  let left = Promise.resolve(); // la ficha anterior termina de guardar antes de leer la siguiente: comparten archivo
  G.changesBlock = function changesBlock(projectId, profile, type) {
    const list = h('div', { class: 'chg-list' }), add = h('button', { class: 'btn sm', type: 'button', disabled: true }, G.icon('plus', 14), 'Añadir cambio'), box = h('div', { class: 'mn-block' }, h('div', { class: 'lbl' }, 'Cambios a lo largo de la historia'), list, add);
    const chapters = G.state.project.chapters, dl = 'chl-' + G.uid(); let data = null;
    const saver = G.saver(() => G.call('extra:write', { projectId, part: 'changes', data }), 400, (s, e) => { if (s === 'error') G.toast('No se guardaron los cambios: ' + G.errMsg(e), { kind: 'err' }); });
    const pos = (x) => chapters.findIndex((c) => c.id === x.chapterId);
    function draw() {
      const mine = data.items.filter((x) => x.profileId === profile.id).sort((a, b) => pos(a) - pos(b));
      G.clear(list); if (!mine.length) list.appendChild(h('p', { class: 'muted' }, 'Una herida, un secreto que ya sabe, otro bando. Al escribir, su tarjeta mostrará cómo está en ese capítulo.'));
      for (const x of mine) {
        const ch = h('select', { class: 'select sm', 'aria-label': 'Desde qué capítulo' }, pos(x) < 0 ? h('option', { value: '', selected: true }, 'Capítulo eliminado') : null, chapters.map((c, i) => h('option', { value: c.id, selected: c.id === x.chapterId }, `Desde ${i + 1}. ${c.title}`)));
        ch.addEventListener('change', () => { x.chapterId = ch.value; saver.touch(); draw(); });
        const label = h('input', { class: 'input sm', type: 'text', maxlength: 60, value: x.label, placeholder: 'Qué cambia', 'aria-label': 'Qué cambia', list: dl }), value = h('input', { class: 'input sm', type: 'text', maxlength: 400, value: x.value, placeholder: 'Cómo queda', 'aria-label': 'Cómo queda', spellcheck: 'true' });
        label.addEventListener('input', () => { x.label = label.value.trim(); saver.touch(); }); value.addEventListener('input', () => { x.value = value.value; saver.touch(); });
        list.appendChild(h('div', { class: 'chg-row' }, ch, label, value, h('button', { class: 'ibtn sm', type: 'button', 'aria-label': 'Quitar cambio', title: 'Quitar cambio', onclick: () => { const i = data.items.indexOf(x); data.items.splice(i, 1); saver.touch(); draw(); G.toast('Cambio quitado.', { action: { label: 'Deshacer', fn: () => { if (!box.isConnected) return; data.items.splice(i, 0, x); saver.touch(); draw(); } } }); } }, G.icon('trash', 14))));
      }
    }
    add.addEventListener('click', () => { const x = { id: G.uid(), profileId: profile.id, chapterId: G.state.project.lastChapter && chapters.some((c) => c.id === G.state.project.lastChapter) ? G.state.project.lastChapter : chapters[0].id, label: '', value: '' }; data.items.push(x); saver.touch(); draw(); const i = G.$$('.chg-row', list)[data.items.filter((y) => y.profileId === profile.id).sort((a, b) => pos(a) - pos(b)).indexOf(x)]; G.$('input', i).focus(); });
    box.appendChild(h('datalist', { id: dl }, type.fields.filter((f) => ['short', 'long', 'number', 'list'].includes(f.kind)).map((f) => h('option', { value: f.label }))));
    left.then(() => G.call('extra:read', { projectId, part: 'changes' })).then((r) => { data = { items: (r.data && Array.isArray(r.data.items) ? r.data.items : []).filter((x) => x && x.id && x.profileId) }; add.disabled = false; draw(); }).catch((e) => list.appendChild(h('p', { class: 'dim' }, G.errMsg(e))));
    return { el: box, leave: () => { left = saver.flush().catch(() => {}).then(() => saver.destroy()); } };
  };
})();
