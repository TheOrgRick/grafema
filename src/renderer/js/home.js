/* Grafema — Inicio: proyectos, proyecto reciente y lista de historias. */
(function () {
  'use strict';
  const G = window.G;
  const h = G.h;
  const GENRES = ['Ficción', 'Suspenso', 'Misterio', 'Fantasía', 'Ciencia ficción', 'Romance', 'Terror', 'Histórica', 'Juvenil', 'No ficción', 'Otro'];
  G.GENRES = GENRES;

  async function projectDialog(existing) {
    const name = h('input', { class: 'input', type: 'text', maxlength: 80, value: existing ? existing.name : '', placeholder: 'Por ejemplo: La noche larga', 'data-autofocus': '' });
    const genre = h('select', { class: 'select' }, h('option', { value: '' }, 'Sin género'), GENRES.map((g) => h('option', { value: g, selected: existing && existing.genre === g }, g)));
    if (existing && existing.genre && !GENRES.includes(existing.genre)) genre.appendChild(h('option', { value: existing.genre, selected: true }, existing.genre));
    const author = h('input', { class: 'input', type: 'text', maxlength: 80, value: existing ? existing.author : (G.state.user && G.state.user.name) || '' });
    const desc = h('textarea', { class: 'textarea', maxlength: 500, placeholder: 'Una frase sobre de qué trata (opcional).' }, existing ? existing.description : '');
    const fN = G.field('Nombre del proyecto', name), fG = G.field('Género', genre), fA = G.field('Autor (aparece en el PDF)', author), fD = G.field('Descripción', desc);
    // Plantillas de inicio (solo al crear): capítulos con guía, formato de página y tipografía.
    let tpl = 'blank', lastTplGenre = '';
    let gallery = null;
    if (!existing && window.GrafemaTemplates) {
      const cards = window.GrafemaTemplates.list().map((t) => {
        const meta = [t.chapters.length + (t.chapters.length === 1 ? ' capítulo' : ' capítulos'), t.page === 'media' ? 'Media carta' : null, t.font].filter(Boolean).join(' · ');
        const b = h('button', { class: 'tpl' + (t.id === tpl ? ' on' : ''), type: 'button', role: 'radio', 'aria-checked': String(t.id === tpl), 'data-id': t.id, title: t.chapters.join(' · '),
          onclick: () => {
            tpl = t.id;
            for (const c of G.$$('.tpl', gallery)) { const on = c.getAttribute('data-id') === t.id; c.classList.toggle('on', on); c.setAttribute('aria-checked', String(on)); }
            // El género sigue a la plantilla mientras la persona no haya elegido otro a mano.
            if ((genre.value === '' || genre.value === lastTplGenre) && GENRES.includes(t.genre)) genre.value = t.genre; else if (genre.value === lastTplGenre && !GENRES.includes(t.genre)) genre.value = '';
            lastTplGenre = GENRES.includes(t.genre) ? t.genre : '';
          } },
          h('div', { class: 'tpl-thumb', 'aria-hidden': 'true' }, h('i'), h('i'), h('i', { style: { width: '78%' } })),
          h('div', { class: 'tpl-name' }, t.name), h('div', { class: 'tpl-desc' }, t.description), h('div', { class: 'tpl-meta' }, meta));
        return b;
      });
      gallery = h('div', { class: 'tpl-grid', role: 'radiogroup', 'aria-label': 'Plantilla de inicio' }, cards);
    }
    return G.modal({
      title: existing ? 'Datos del proyecto' : 'Nuevo proyecto', width: existing ? 500 : 640,
      body: h('div', { class: 'col gap-16' }, fN.el, gallery ? h('div', { class: 'field' }, h('label', { class: 'lbl' }, 'Plantilla de inicio'), gallery) : null, h('div', { class: 'grid2' }, fG.el, fA.el), fD.el),
      actions: [
        { label: 'Cancelar', value: null },
        {
          label: existing ? 'Guardar' : 'Crear proyecto', primary: true, keepOpen: true,
          onClick: async (api) => {
            fN.setError('');
            if (!name.value.trim()) { fN.setError('Escribe un nombre para el proyecto.'); name.focus(); return false; }
            api.setBusy(true);
            try {
              const payload = { name: name.value, genre: genre.value, author: author.value, description: desc.value };
              if (!existing) payload.template = tpl;
              const r = existing ? await G.call('project:update', { id: existing.id, patch: payload }) : await G.call('project:create', payload);
              api.close(r.project);
            } catch (e) { api.setBusy(false); fN.setError(e.message); }
            return false;
          },
        },
      ],
    });
  }
  G.projectDialog = projectDialog;

  G.views.home = async function homeView(container) {
    let projects = (await G.call('project:list')).projects;

    async function reload() { projects = (await G.call('project:list')).projects; render(); }
    async function createProject() {
      const p = await projectDialog(null);
      if (p) { G.toast('Proyecto «' + p.name + '» creado.', { kind: 'ok' }); await G.openProject(p.id, 'editor'); }
    }
    async function editProject(p) {
      const r = await projectDialog(p);
      if (r) { if (G.state.project && G.state.project.id === r.id) { G.state.project = r; G.refreshShell(); } await reload(); }
    }
    async function changeIcon(p) {
      const r = await G.storyIconDialog(p);
      if (r) { if (G.state.project && G.state.project.id === r.id) { G.state.project = r; G.refreshShell(); } await reload(); }
    }
    async function deleteProject(p) {
      const ok = await G.confirm({ title: 'Eliminar «' + p.name + '»', message: `Se eliminarán sus ${p.chapters} capítulo(s), la biblia y el mapa de ideas. Podrás recuperarlo desde la papelera durante 30 días.`, confirmLabel: 'Eliminar proyecto', danger: true });
      if (!ok) return;
      try {
        await G.call('project:delete', { id: p.id });
        if (G.state.project && G.state.project.id === p.id) { G.state.project = null; G.refreshShell(); }
        G.toast('Proyecto en la papelera.', { kind: 'ok', ms: 8000, action: { label: 'Deshacer', fn: async () => { try { await G.call('trash:restoreProject', { id: p.id }); if (G.state.view === 'home') await reload(); } catch (e) { G.toast(e.message, { kind: 'err' }); } } } });
        await reload();
      } catch (e) { G.toast(e.message, { kind: 'err' }); }
    }
    const openMenu = (btn, p) => G.menu(btn, [
      { label: 'Abrir manuscrito', icon: 'doc', onClick: () => G.openProject(p.id, 'editor') },
      { label: 'Abrir biblia', icon: 'book', onClick: () => G.openProject(p.id, 'bible') },
      { label: 'Abrir mapa de ideas', icon: 'network', onClick: () => G.openProject(p.id, 'map') },
      { separator: true },
      { label: 'Guardar copia (.grafema)', icon: 'save', onClick: () => G.saveProjectFile(p.id) },
      { separator: true },
      { label: 'Editar datos', icon: 'edit', onClick: () => editProject(p) },
      { label: p.saga ? 'Saga «' + p.saga.name + '»' : 'Unir a una saga', icon: 'link', onClick: async () => { if (await G.sagaDialog(p, projects)) await reload(); } },
      { label: 'Cambiar icono', icon: 'image', onClick: () => changeIcon(p) },
      { label: 'Eliminar', icon: 'trash', danger: true, onClick: () => deleteProject(p) },
    ], { align: 'right' });

    const svgBox = (cls, svg) => { const d = h('div', { class: cls, 'aria-hidden': 'true' }); d.innerHTML = svg; return d; };

    const plural = (n, one, many) => G.fmt(n) + ' ' + (n === 1 ? one : many);
    function render() {
      G.clear(container);
      container.className = 'home scroll';
      const first = ((G.state.user && G.state.user.name) || '').split(' ')[0];
      container.appendChild(h('header', { class: 'hm-top' },
        h('div', { class: 'col gap-12' }, h('p', { class: 'muted' }, first ? `Hola, ${first}.` : 'Hola.'), h('h1', { class: 'hm-title', 'aria-label': 'Tus historias' }, G.px('TUS HISTORIAS', 4))),
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn', type: 'button', onclick: G.openProjectFile, title: 'También puedes arrastrar el archivo a esta ventana' }, G.icon('folder', 16), 'Abrir archivo .grafema'),
          h('button', { class: 'btn primary', type: 'button', onclick: createProject }, G.icon('plus', 16), 'Nuevo proyecto'))));

      if (!projects.length) {
        container.appendChild(h('section', { class: 'empty-home' },
          h('div', { class: 'empty' }, svgBox('cube-mini', G.art.cubeMini(96)), h('div', { class: 't-sub' }, 'Aún no tienes proyectos'),
            h('p', { style: { maxWidth: '420px' } }, 'Crea tu primer proyecto para empezar a escribir. Cada proyecto tiene sus capítulos, su biblia de personajes y lugares, y su mapa de ideas.'),
            h('button', { class: 'btn primary', type: 'button', onclick: createProject }, G.icon('plus', 16), 'Crear mi primer proyecto'))));
      } else {
        const r = projects[0];
        container.appendChild(h('section', { class: 'recent', 'aria-label': 'Proyecto reciente' },
          G.storyTile(r, 'cover'),
          h('div', { class: 'recent-info' },
            h('p', { class: 'muted' }, 'Proyecto reciente'),
            h('h2', { class: 'recent-name' }, r.name),
            h('p', { class: 'muted' }, [r.genre, plural(r.chapters, 'capítulo', 'capítulos'), plural(r.words, 'palabra', 'palabras')].filter(Boolean).join(', ')),
            h('p', { class: 'muted' }, 'Último cambio: ' + G.fmtDate(r.updated)),
            r.description ? h('p', { class: 'recent-desc' }, r.description) : null,
            h('div', { class: 'row wrap recent-act' },
              h('button', { class: 'btn primary', type: 'button', onclick: () => G.openProject(r.id, 'editor') }, 'Continuar escribiendo'),
              h('button', { class: 'btn', type: 'button', onclick: () => G.openProject(r.id, 'bible') }, 'Abrir biblia'),
              h('button', { class: 'btn', type: 'button', onclick: () => G.openProject(r.id, 'map') }, 'Mapa de ideas'),
              h('button', { class: 'btn', type: 'button', onclick: () => G.saveProjectFile(r.id) }, 'Guardar copia'),
              h('button', { class: 'btn', type: 'button', onclick: () => changeIcon(r) }, 'Cambiar icono'))),
          svgBox('hero-art', G.art.hero('home'))));

        const sum = (k) => projects.reduce((n, p) => n + p[k], 0);
        container.appendChild(h('section', { class: 'projects' },
          h('div', { class: 'projects-h' }, h('h2', { class: 't-sub' }, 'Todos los proyectos'),
            h('p', { class: 'muted' }, [plural(projects.length, 'proyecto', 'proyectos'), plural(sum('chapters'), 'capítulo', 'capítulos'), plural(sum('words'), 'palabra', 'palabras'), plural(sum('profiles'), 'perfil', 'perfiles')].join(', '))),
          h('div', { class: 'proj-cols', 'aria-hidden': 'true' }, ['', 'Nombre', 'Género', 'Capítulos', 'Palabras', 'Editado', ''].map((x) => h('span', {}, x))),
          h('div', { class: 'proj-grid' }, projects.map((p) => {
            const menuBtn = h('button', { class: 'ibtn', type: 'button', 'aria-label': 'Más acciones de ' + p.name, onclick: (e) => { e.stopPropagation(); openMenu(menuBtn, p); } }, G.icon('more', 18));
            return h('article', { class: 'proj-card', tabindex: '0', role: 'button', 'aria-label': 'Abrir ' + p.name, onclick: () => G.openProject(p.id, 'editor'), onkeydown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) G.openProject(p.id, 'editor'); } },
              G.storyTile(p), h('div', { class: 'pc-name' }, h('h3', { class: 'proj-name ellip' }, p.name), h('span', { class: 'dim ellip' }, [p.author, p.saga && 'Saga ' + p.saga.name].filter(Boolean).join(' · '))),
              h('span', { class: 'ellip' }, p.genre || 'Sin género'), h('span', { class: 'pc-n' }, G.fmt(p.chapters)), h('span', { class: 'pc-n' }, G.fmt(p.words)), h('span', { class: 'pc-n pc-d' }, G.fmtDate(p.updated)), menuBtn);
          }))));
      }
      container.appendChild(h('footer', { class: 'foot' },
        h('span', {}, '© Petricorp · Grafema'), h('span', {}, 'Tus datos se guardan solo en este equipo'),
        h('button', { class: 'link', type: 'button', onclick: () => G.projectTrash(reload) }, 'Papelera'),
        h('button', { class: 'link', type: 'button', onclick: () => G.go('settings', { cat: 'Datos y privacidad' }) }, 'Configuración y privacidad')));
    }
    render();
    return { destroy() {} };
  };
})();
