/* Grafema — sagas: ventana para unir novelas que comparten la misma biblia. */
(function () {
  'use strict';
  const G = window.G;
  const h = G.h;
  // Devuelve true si algo cambió. `projects` es la lista de Inicio.
  G.sagaDialog = async function sagaDialog(p, projects) {
    const sync = (r) => { if (G.state.project && G.state.project.id === r.project.id) G.state.project = r.project; };
    const input = (value, placeholder) => h('input', { class: 'input', type: 'text', maxlength: 80, value: value || '', placeholder: placeholder || '' });
    if (p.saga) {
      const name = input(p.saga.name), f = G.field('Nombre de la saga', name), books = projects.filter((x) => x.saga && x.saga.id === p.saga.id);
      return !!(await G.modal({
        title: 'Saga', width: 480,
        body: h('div', { class: 'col gap-16' }, f.el, h('div', { class: 'field' }, h('div', { class: 'lbl' }, 'Libros que comparten la biblia'), h('ul', { class: 'mi-tips' }, books.map((b) => h('li', {}, b.name)))),
          h('p', { class: 'hint' }, 'Si sacas este libro, conserva una copia de la biblia y desde entonces sus cambios serán solo suyos.')),
        actions: [
          { label: 'Sacar de la saga', danger: true, keepOpen: true, onClick: async (api) => { try { sync(await G.call('saga:leave', { projectId: p.id })); api.close(true); G.toast(`«${p.name}» ya no está en la saga.`, { kind: 'ok' }); } catch (e) { f.setError(G.errMsg(e)); } return false; } },
          { label: 'Cancelar', value: false },
          { label: 'Guardar', primary: true, keepOpen: true, onClick: async (api) => { try { sync(await G.call('saga:rename', { projectId: p.id, name: name.value })); api.close(true); } catch (e) { f.setError(G.errMsg(e)); } return false; } },
        ],
      }));
    }
    const others = projects.filter((x) => x.id !== p.id);
    if (!others.length) { G.toast('Necesitas al menos otro proyecto para formar una saga.'); return false; }
    const sel = h('select', { class: 'select' }, others.map((x) => h('option', { value: x.id }, x.name + (x.saga ? ' · saga ' + x.saga.name : ''))));
    const name = input('', 'Por ejemplo: Crónicas del faro'), fSel = G.field('Compartir la biblia con', sel), fName = G.field('Nombre de la saga', name);
    const show = () => { const x = others.find((o) => o.id === sel.value); fName.el.hidden = !!x.saga; }; sel.addEventListener('change', show); show();
    return !!(await G.modal({
      title: 'Unir a una saga', width: 480,
      body: h('div', { class: 'col gap-16' }, h('p', { class: 'dlg-text' }, `Los perfiles de los dos libros se juntan en una sola biblia. Después, lo que cambies en uno aparece en el otro. Los manuscritos y los mapas de ideas siguen separados.`), fSel.el, fName.el),
      actions: [{ label: 'Cancelar', value: false }, { label: 'Unir', primary: true, keepOpen: true, onClick: async (api) => {
        fSel.setError(''); fName.setError('');
        try {
          const r = await G.call('saga:join', { projectId: p.id, withProjectId: sel.value, name: name.value }); sync(r); api.close(true);
          if (r.repeated.length) G.toast(`Saga lista. Hay perfiles con el mismo nombre: ${r.repeated.slice(0, 4).join(', ')}. Revísalos en la biblia.`, { kind: 'warn', ms: 9000 }); else G.toast('Saga lista. Los libros ya comparten la biblia.', { kind: 'ok' });
        } catch (e) { (fName.el.hidden ? fSel : fName).setError(G.errMsg(e)); }
        return false;
      } }],
    }));
  };
})();
