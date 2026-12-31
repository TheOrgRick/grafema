/* Grafema — Historial: versiones de cada capítulo y papelera. */
(function () {
  'use strict';
  const G = window.G;
  const h = G.h;
  const DM = window.DocModel;
  const KIND = { a: 'Automática', m: 'Guardada por ti', r: 'Antes de restaurar' };
  const days = (n) => (n === 1 ? 'queda 1 día' : `quedan ${n} días`);
  const words = (n) => G.fmt(n) + (n === 1 ? ' palabra' : ' palabras');
  const when = (iso) => new Date(iso).toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const paragraphs = (model) => model.blocks.filter((b) => b.t !== 'pb').map(DM.blockText);

  // Papelera de proyectos: se abre desde Inicio.
  G.projectTrash = async function projectTrash(onChange) {
    let list;
    try { list = (await G.call('trash:projects')).projects; } catch (e) { G.toast(e.message, { kind: 'err' }); return; }
    const box = h('div', { class: 'col gap-8' });
    const draw = () => {
      G.clear(box);
      if (!list.length) { box.appendChild(h('div', { class: 'empty' }, G.icon('trash', 28), h('p', {}, 'La papelera está vacía.'))); return; }
      box.append(...list.map((p) => {
        const act = (channel, msg) => async (e) => {
          try { await G.withBusy(e.currentTarget, () => G.call(channel, { id: p.id })); list = list.filter((x) => x !== p); draw(); G.toast(msg, { kind: 'ok' }); await onChange(); } catch (err) { G.toast(err.message, { kind: 'err' }); }
        };
        const purge = act('trash:purgeProject', 'Proyecto eliminado para siempre.');
        const purgeBtn = h('button', { class: 'btn sm danger', type: 'button', onclick: async () => {
          if (await G.confirm({ title: 'Eliminar «' + p.name + '» para siempre', message: 'Se borrarán su manuscrito, su biblia y sus mapas. Esto ya no se puede deshacer.', confirmLabel: 'Eliminar para siempre', danger: true })) await purge({ currentTarget: purgeBtn });
        } }, 'Eliminar para siempre');
        return h('div', { class: 'hs-trash' }, h('div', { class: 'col grow', style: { minWidth: 0 } }, h('span', { class: 'strong ellip' }, p.name), h('span', { class: 'dim' }, `${words(p.words)} · ${p.chapters} cap. · ${days(p.daysLeft)}`)),
          h('button', { class: 'btn sm primary', type: 'button', onclick: act('trash:restoreProject', 'Proyecto «' + p.name + '» recuperado.') }, 'Recuperar'), purgeBtn);
      }));
    };
    draw();
    await G.modal({ title: 'Papelera de proyectos', width: 640, body: h('div', { class: 'col gap-12' }, h('p', { class: 'muted' }, 'Los proyectos eliminados se guardan aquí 30 días.'), box), actions: [{ label: 'Cerrar', primary: true }] });
  };

  G.views.history = async function historyView(container, params) {
    const pid = G.state.project.id;
    let data = await G.call('history:list', { projectId: pid });
    let chId = params.chapterId || G.state.project.lastChapter, vId = null, onlyText = false, token = 0;
    const colCh = h('aside', { class: 'hs-ch', 'aria-label': 'Capítulos' });
    const colVer = h('section', { class: 'hs-ver', 'aria-label': 'Versiones' });
    const colPre = h('section', { class: 'hs-pre scroll', 'aria-label': 'Vista de la versión' });
    container.className = 'hs';
    container.append(colCh, colVer, colPre);
    const chapter = () => data.chapters.find((c) => c.id === chId) || data.chapters[0];

    async function reload() { data = await G.call('history:list', { projectId: pid }); render(); }
    async function run(btn, channel, payload, msg) {
      try {
        const r = await G.withBusy(btn, () => G.call(channel, Object.assign({ projectId: pid }, payload)));
        if (r.project) G.state.project = r.project;
        G.toast(msg, { kind: 'ok' });
        await reload();
      } catch (e) { G.toast(e.message, { kind: 'err' }); }
    }

    function renderChapters() {
      G.clear(colCh);
      colCh.append(h('div', { class: 'bb-head' }, h('h2', { class: 'strong' }, 'Historial')),
        h('div', { class: 'hs-list scroll' },
          data.chapters.map((c) => h('button', { class: 'bb-type' + (chId !== 'trash' && c === chapter() ? ' active' : ''), type: 'button', onclick: () => { chId = c.id; vId = null; render(); } }, G.icon('doc', 16), h('span', { class: 'grow ellip' }, c.title), h('span', { class: 'dim' }, String(c.versions.length)))),
          h('button', { class: 'bb-type hs-bin' + (chId === 'trash' ? ' active' : ''), type: 'button', onclick: () => { chId = 'trash'; render(); } }, G.icon('trash', 16), h('span', { class: 'grow' }, 'Papelera'), h('span', { class: 'dim' }, String(data.trash.length)))));
    }
    function renderTrash() {
      colVer.hidden = true;
      G.clear(colPre).append(h('div', { class: 'hs-page' }, h('h2', { class: 't-sub' }, 'Papelera'), h('p', { class: 'muted' }, 'Los capítulos eliminados se guardan aquí 30 días.'),
        data.trash.length ? data.trash.map((c) => {
          const back = h('button', { class: 'btn sm primary', type: 'button', onclick: () => run(back, 'trash:restoreChapter', { chapterId: c.id }, 'Capítulo «' + c.title + '» recuperado.') }, 'Recuperar');
          const purge = h('button', { class: 'btn sm danger', type: 'button', onclick: async () => {
            if (await G.confirm({ title: 'Eliminar «' + c.title + '» para siempre', message: `Se borrarán sus ${words(c.words)} y todas sus versiones. Esto ya no se puede deshacer.`, confirmLabel: 'Eliminar para siempre', danger: true })) await run(purge, 'trash:purgeChapter', { chapterId: c.id }, 'Capítulo eliminado para siempre.');
          } }, 'Eliminar para siempre');
          return h('div', { class: 'hs-trash' }, h('div', { class: 'col grow', style: { minWidth: 0 } }, h('span', { class: 'strong ellip' }, c.title), h('span', { class: 'dim' }, `${words(c.words)} · ${days(c.daysLeft)}`)), back, purge);
        }) : h('div', { class: 'empty' }, G.icon('trash', 32), h('p', {}, 'La papelera está vacía.'))));
    }
    function renderVersions() {
      const c = chapter();
      colVer.hidden = false;
      const saveBtn = h('button', { class: 'btn sm primary', type: 'button', onclick: () => run(saveBtn, 'history:save', { chapterId: c.id }, 'Versión guardada.') }, G.icon('save', 14), 'Guardar versión');
      G.clear(colVer).append(h('div', { class: 'bb-head' }, h('h2', { class: 'strong grow ellip' }, c.title), saveBtn),
        h('div', { class: 'hs-list scroll' }, c.versions.length
          ? c.versions.map((v) => h('button', { class: 'hs-item' + (v.id === vId ? ' active' : ''), type: 'button', onclick: () => { vId = v.id; render(); } }, h('span', { class: 'strong' }, when(v.at)), h('span', { class: 'dim' }, `${KIND[v.kind]} · ${words(v.words)}`)))
          : h('div', { class: 'empty' }, h('p', {}, 'Aún no hay versiones. Grafema guarda una sola mientras escribes, y tú puedes guardar otra cuando quieras.'))));
    }
    async function renderPreview() {
      const c = chapter(), v = c.versions.find((x) => x.id === vId), my = ++token;
      if (!v) { G.clear(colPre).append(h('div', { class: 'empty', style: { height: '100%' } }, G.icon('clock', 36), h('div', { class: 't-sub' }, 'Tu texto está a salvo'), h('p', { style: { maxWidth: '380px' } }, 'Elige una versión para ver qué cambió desde entonces y recuperarla si la necesitas.'))); return; }
      let old, cur;
      try { [old, cur] = await Promise.all([G.call('history:read', { projectId: pid, chapterId: c.id, versionId: v.id }), G.call('chapter:read', { projectId: pid, chapterId: c.id })]); } catch (e) { if (my === token) G.clear(colPre).append(h('div', { class: 'empty' }, G.icon('warn', 32), h('p', {}, e.message))); return; }
      if (my !== token) return;
      const page = h('div', { class: 'hs-text' });
      const draw = () => {
        G.clear(page);
        const parts = onlyText ? paragraphs(old.model).map((t) => [{ t: 'same', v: t }]) : window.GrafemaTextDiff.diff(paragraphs(old.model), paragraphs(cur.model));
        page.append(...parts.map((p) => h('p', {}, p.map((x) => (x.t === 'same' ? x.v : h(x.t, {}, x.v))))));
      };
      draw();
      const back = h('button', { class: 'btn sm primary', type: 'button', onclick: () => { vId = null; run(back, 'history:restore', { chapterId: c.id, versionId: v.id }, 'Versión recuperada. La anterior también quedó en el historial.'); } }, G.icon('undo', 14), 'Recuperar esta versión');
      G.clear(colPre).append(h('div', { class: 'hs-page' }, h('div', { class: 'row wrap gap-12' }, h('h2', { class: 't-sub grow hs-when' }, when(v.at)),
        G.seg([{ value: 'diff', label: 'Qué cambió' }, { value: 'text', label: 'Solo el texto' }], onlyText ? 'text' : 'diff', (x) => { onlyText = x === 'text'; draw(); }, 'Forma de ver la versión'), back),
      h('p', { class: 'hint' }, 'En «Qué cambió», lo tachado estaba en esta versión y ya no está; lo subrayado se escribió después.'), page));
    }
    function render() { renderChapters(); if (chId === 'trash') { token++; renderTrash(); } else { renderVersions(); renderPreview(); } }
    render();
    return { destroy() { token++; } };
  };
})();
