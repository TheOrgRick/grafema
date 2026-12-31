/* Grafema — Lectores beta: crear la copia para cada quien y reunir sus comentarios. */
(function () {
  'use strict';
  const G = window.G;
  const h = G.h;
  const ASK = ['¿En qué momento te costó seguir leyendo?', '¿Qué personaje te creíste más y cuál menos?', '¿Qué crees que va a pasar, o qué te sorprendió?', '¿Hubo algo que no entendiste?', '¿Seguirías leyendo a esta persona?'];

  G.views.readers = async function readersView(container) {
    const pid = G.state.project.id, chapters = G.state.project.chapters, saved = (await G.call('extra:read', { projectId: pid, part: 'readers' })).data || {};
    const data = { readers: Array.isArray(saved.readers) ? saved.readers : [], note: saved.note || '', questions: Array.isArray(saved.questions) ? saved.questions : ASK };
    let who = '', pending = true, dead = false;
    const saver = G.saver(() => G.call('extra:write', { projectId: pid, part: 'readers', data }), 400, (s, e) => { if (s === 'error') G.toast('No se guardó: ' + G.errMsg(e), { kind: 'err' }); });
    const body = h('div', { class: 'bt-body' }), title = (id) => { const i = chapters.findIndex((c) => c.id === id); return i < 0 ? 'Capítulo que ya no está' : `${i + 1}. ${chapters[i].title}`; };

    async function create() {
      const name = h('input', { class: 'input', type: 'text', maxlength: 80, placeholder: 'Por ejemplo: Luis', 'data-autofocus': '' }), field = G.field('Quién la va a leer', name, { hint: 'Su nombre aparece en la copia y en sus comentarios.' }), note = h('textarea', { class: 'textarea', rows: 2, maxlength: 1000, placeholder: 'Opcional' }, data.note), ask = h('textarea', { class: 'textarea', rows: 6 }, data.questions.join('\n'));
      const all = new Set(chapters.map((c) => c.id)), box = h('div', { class: 'ex-chs' }, chapters.map((c, i) => { const cb = h('input', { type: 'checkbox', checked: true }); cb.addEventListener('change', () => { cb.checked ? all.add(c.id) : all.delete(c.id); }); return h('label', { class: 'check ex-ch' }, cb, h('span', { class: 'grow ellip' }, `${i + 1}. ${c.title}`)); }));
      await G.modal({ title: 'Copia para un lector', width: 560, body: h('div', { class: 'col gap-16' }, field.el, G.field('Mensaje', note).el, G.field('Preguntas al final', ask, { hint: 'Una por línea.' }).el, h('div', { class: 'field' }, h('div', { class: 'lbl' }, 'Capítulos'), box)),
        actions: [{ label: 'Cancelar', value: null }, { label: 'Crear copia', primary: true, keepOpen: true, onClick: async (api) => {
          field.setError(''); if (!name.value.trim()) { field.setError('Escribe su nombre.'); name.focus(); return false; }
          data.note = note.value.trim(); data.questions = ask.value.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 30); saver.touch();
          try { const r = await G.call('readers:export', { projectId: pid, reader: name.value.trim(), note: data.note, questions: data.questions, chapterIds: [...all] }); if (r.canceled) return false; api.close(); G.toast('Copia guardada. Envíale ese archivo: se abre en cualquier navegador, sin internet.', { kind: 'ok', ms: 9000, action: { label: 'Mostrar en carpeta', fn: () => G.call('shell:showExport').catch(() => {}) } }); } catch (e) { G.toast(G.errMsg(e), { kind: 'err' }); }
          return false;
        } }] });
    }
    async function load() {
      try {
        const r = await G.call('readers:import', { projectId: pid }); if (r.canceled) return;
        for (const x of r.readers) { const old = data.readers.findIndex((y) => y.reader === x.reader), prev = old >= 0 ? data.readers[old] : null; if (prev) { for (const c of x.comments) { const p = prev.comments.find((y) => y.ch === c.ch && y.quote === c.quote && y.text === c.text); if (p) c.done = p.done; } data.readers[old] = x; } else data.readers.push(x); } // si alguien envía otra versión, sustituye a la anterior y conserva lo atendido
        if (r.readers.length) { saver.touch(); draw(); G.toast(`Comentarios de ${r.readers.map((x) => x.reader).join(', ')} añadidos.`, { kind: 'ok' }); }
        for (const x of r.issues) G.toast(x, { kind: 'err', ms: 8000 });
      } catch (e) { G.toast(G.errMsg(e), { kind: 'err' }); }
    }
    function draw() {
      G.clear(body); if (who && !data.readers.some((r) => r.reader === who)) who = '';
      if (!data.readers.length) { body.appendChild(h('div', { class: 'empty' }, h('div', { class: 't-sub' }, 'Aún no hay comentarios'), h('p', { style: { maxWidth: '440px' } }, 'Crea una copia para cada lector y envíasela. La lee en su navegador, comenta y te devuelve un archivo que añades aquí.'))); return; }
      const list = data.readers.filter((r) => !who || r.reader === who), pick = h('select', { class: 'select', 'aria-label': 'Lector' }, h('option', { value: '' }, 'Todos los lectores'), data.readers.map((r) => h('option', { value: r.reader, selected: r.reader === who }, r.reader))); pick.addEventListener('change', () => { who = pick.value; draw(); });
      const cb = h('input', { type: 'checkbox', checked: pending }); cb.addEventListener('change', () => { pending = cb.checked; draw(); });
      const all = list.flatMap((r) => r.comments.map((c) => ({ r, c }))), shown = all.filter((x) => !pending || !x.c.done), left = all.filter((x) => !x.c.done).length;
      body.appendChild(h('div', { class: 'row wrap' }, h('div', { class: 'bt-scope' }, pick), h('label', { class: 'check' }, cb, 'Solo lo pendiente'), h('span', { class: 'muted grow' }, `${G.fmt(left)} de ${G.fmt(all.length)} por atender`), who ? h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { const i = data.readers.findIndex((r) => r.reader === who), r = data.readers[i]; data.readers.splice(i, 1); saver.touch(); draw(); G.toast(`Se quitaron los comentarios de ${r.reader}.`, { action: { label: 'Deshacer', fn: () => { if (dead) return; data.readers.splice(i, 0, r); saver.touch(); draw(); } } }); } }, 'Quitar lector') : ''));
      const ids = [...chapters.map((c) => c.id), ...new Set(shown.map((x) => x.c.ch).filter((id) => !chapters.some((c) => c.id === id)))];
      for (const id of ids) { const cs = shown.filter((x) => x.c.ch === id); if (!cs.length) continue; body.appendChild(h('section', { class: 'bt-ch' }, h('h2', { class: 'strong' }, title(id)), cs.map(({ r, c }) => {
        const done = h('input', { type: 'checkbox', checked: c.done }); done.addEventListener('change', () => { c.done = done.checked; saver.touch(); if (pending) draw(); });
        return h('div', { class: 'rd-item' }, c.quote ? h('button', { class: 'rd-quote', type: 'button', title: 'Ver en el manuscrito', disabled: !chapters.some((x) => x.id === id), onclick: () => G.go('editor', { chapterId: id, find: c.quote.slice(0, 80), matchCase: true }) }, '“' + c.quote + '”') : null, h('p', {}, c.text), h('div', { class: 'row' }, h('span', { class: 'dim grow' }, r.reader), h('label', { class: 'check' }, done, 'Atendido'))); }))); }
      if (!shown.length) body.appendChild(h('p', { class: 'muted' }, 'No queda nada pendiente.'));
      const qs = [...new Set(list.flatMap((r) => r.answers.map((x) => x.q)))]; if (qs.length) body.appendChild(h('section', { class: 'bt-ch' }, h('h2', { class: 'strong' }, 'Respuestas'), qs.map((q) => h('div', { class: 'rd-item' }, h('strong', {}, q), list.flatMap((r) => r.answers.filter((x) => x.q === q).map((x) => h('p', {}, h('span', { class: 'dim' }, r.reader + ': '), x.a)))))));
    }
    container.className = 'bt scroll';
    container.appendChild(h('div', { class: 'bt-in' }, h('header', { class: 'row wrap' }, h('button', { class: 'ibtn', type: 'button', title: 'Volver a Exportar', 'aria-label': 'Volver a Exportar', onclick: () => G.go('export') }, G.icon('chevL', 18)), h('h1', { class: 't-title grow' }, 'Lectores beta'), h('button', { class: 'btn', type: 'button', onclick: load }, G.icon('import', 16), 'Añadir comentarios'), h('button', { class: 'btn primary', type: 'button', onclick: create }, G.icon('plus', 16), 'Copia para un lector')), body));
    draw();
    return { destroy: () => { dead = true; saver.destroy(); } };
  };
})();
