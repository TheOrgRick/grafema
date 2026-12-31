/* Grafema — archivo de proyecto (.grafema): guardar una copia, abrirla y soltarla sobre la ventana. */
(function () {
  'use strict';
  const G = window.G;
  const h = G.h;
  const plural = (n, one, many) => G.fmt(n) + ' ' + (n === 1 ? one : many);
  const size = (b) => (b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1024 / 1024).toLocaleString('es-MX', { maximumFractionDigits: 1 }) + ' MB');

  // Guarda el proyecto completo en un archivo y confirma qué quedó dentro y dónde está.
  G.saveProjectFile = async function saveProjectFile(projectId) {
    try {
      if (!(await G.flushAll())) { G.toast('No se guardó la copia: hay cambios recientes que no se pudieron guardar. Inténtalo de nuevo en unos segundos.', { kind: 'err' }); return; }
      const r = await G.call('project:exportFile', { projectId });
      if (r.canceled) return;
      if (G.isAndroid) { G.toast('Copia del proyecto lista.', { kind: 'ok' }); return; }
      const s = r.summary;
      const name = r.path.split(/[\\/]/).pop();
      await G.modal({
        title: 'Copia guardada', width: 480,
        body: [
          h('div', { class: 'pf-file' }, h('div', { class: 'pf-ico' }, G.icon('check', 22)),
            h('div', { class: 'grow' }, h('div', { class: 'strong pf-name' }, name), h('div', { class: 'hint pf-name' }, size(r.bytes) + ' · ' + r.path.slice(0, -name.length - 1)))),
          h('p', { class: 'dlg-text' }, 'Lleva todo el proyecto: ' + [plural(s.chapters, 'capítulo', 'capítulos'), plural(s.words, 'palabra', 'palabras'), plural(s.profiles, 'perfil', 'perfiles') + ' de la biblia', plural(s.maps, 'mapa', 'mapas')].join(', ') + '.'),
          r.warnings.length ? h('p', { class: 'dlg-text pf-warn', role: 'alert' }, 'Atención: ' + r.warnings.join(' ')) : null,
          h('p', { class: 'hint' }, 'Para abrirla en otra computadora con Grafema, haz doble clic en el archivo o arrástralo a la ventana.'),
        ],
        actions: [{ label: 'Mostrar en carpeta', keepOpen: true, onClick: () => { G.call('shell:showExport').catch(() => {}); return false; } }, { label: 'Listo', primary: true }],
      });
    } catch (e) { G.toast(e.message, { kind: 'err' }); }
  };

  // Resultado de abrir un .grafema (botón, doble clic o arrastrar): abre el proyecto o, si ya estaba aquí, pregunta.
  G.afterImport = async function afterImport(r) {
    if (r && r.canceled) return;
    if (!r || !r.ok) { G.toast((r && r.message) || 'No se pudo abrir el archivo.', { kind: 'err' }); return; }
    if (!G.state.config || !G.state.config.author) return;
    if (r.exists) {
      const side = (title, p) => h('div', { class: 'pf-side' }, h('div', { class: 'lbl' }, title), h('div', { class: 'strong pf-name' }, p.name),
        h('div', { class: 'hint' }, plural(p.chapters, 'capítulo', 'capítulos') + ' · ' + plural(p.words, 'palabra', 'palabras')),
        p.edited ? h('div', { class: 'hint' }, 'Texto editado: ' + new Date(p.edited).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })) : null);
      const pick = await G.modal({
        title: 'Ya tienes este proyecto', width: 560,
        body: [h('div', { class: 'pf-cmp' }, side('En Grafema', r.exists), side('En el archivo', r.file)),
          h('p', { class: 'dlg-text' }, 'Puedes seguir con el que ya tienes o agregar el del archivo como un proyecto aparte. Ninguna opción borra nada.')],
        actions: [{ label: 'Agregar el del archivo', value: 'copy' }, { label: 'Abrir el que ya tengo', primary: true, value: 'open' }],
      });
      if (pick === 'open') await G.openProject(r.exists.id, 'editor');
      if (pick === 'copy') await run('project:importCopy', { token: r.token });
      return;
    }
    const warn = r.warnings && r.warnings.length;
    G.toast('Proyecto «' + r.project.name + '» listo.' + (warn ? ' ' + r.warnings.join(' ') : ''), { kind: warn ? 'info' : 'ok', ms: 5000 });
    await G.openProject(r.project.id, 'editor');
  };
  async function run(channel, payload) {
    try { await G.afterImport(await G.call(channel, payload)); } catch (e) { G.toast(e.message, { kind: 'err' }); }
  }
  G.openProjectFile = () => run('project:importFile');

  // ---------- Arrastrar un .grafema a la ventana ----------
  const hint = h('div', { class: 'pf-drop' }, h('div', { class: 'pf-drop-in' }, G.icon('import', 28), h('div', { class: 't-sub' }, 'Suelta aquí tu archivo .grafema')));
  let timer = null;
  const hide = () => { clearTimeout(timer); hint.remove(); };
  // El nombre del archivo no se conoce hasta soltarlo, así que el aviso solo sale en Inicio, donde no se arrastra otra cosa.
  window.addEventListener('dragover', (e) => {
    if (G.state.view !== 'home' || !e.dataTransfer || ![...e.dataTransfer.types].includes('Files') || G.$('.scrim', G.root)) return;
    if (!hint.isConnected) G.root.appendChild(hint);
    clearTimeout(timer); timer = setTimeout(hide, 300);
  });
  window.addEventListener('drop', (e) => {
    hide();
    const files = [...((e.dataTransfer && e.dataTransfer.files) || [])];
    const f = files.find((x) => /\.grafema$/i.test(x.name));
    if (!f) { if (files.length && G.state.view === 'home') G.toast('Ese archivo no es un proyecto de Grafema (.grafema).', { kind: 'err' }); return; }
    if (!window.grafema.pathFor || !G.state.config.author || G.$('.scrim', G.root)) return;
    run('project:importFile', { path: window.grafema.pathFor(f) });
  });
})();
