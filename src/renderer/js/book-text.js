/* Grafema — Buscar en todo el libro (con reemplazo y biblia) y repeticiones y muletillas. */
(function () {
  'use strict';
  const G = window.G;
  const h = G.h;
  const T = window.GrafemaText;
  const plural = (n, a, b) => `${G.fmt(n)} ${n === 1 ? a : b}`;

  G.views.booktext = async function bookTextView(container, params) {
    const pid = G.state.project.id;
    let tab = params.tab === 'repeats' ? 'repeats' : 'find', seq = 0, dead = false, found = null, bible = null, texts = null;
    const o = { q: params.q || '', matchCase: false, word: !!params.word };
    const main = h('div', { class: 'bt-body' });
    const open = (chapterId, q, n, word) => G.go('editor', { chapterId, find: q, index: n, word, matchCase: o.matchCase });

    // ---------------------------------------------------------- buscar
    const q = h('input', { class: 'input', type: 'search', value: o.q, placeholder: 'Palabra o frase', 'aria-label': 'Buscar en todo el libro', maxlength: 500 }), to = h('input', { class: 'input', type: 'text', placeholder: 'Reemplazar por', 'aria-label': 'Reemplazar por', maxlength: 500 });
    const check = (k, label) => { const c = h('input', { type: 'checkbox', checked: o[k] }); c.addEventListener('change', () => { o[k] = c.checked; search(); }); return h('label', { class: 'check' }, c, label); };
    const results = h('div', { class: 'bt-results', 'aria-live': 'polite' }), repBtn = h('button', { class: 'btn', type: 'button', disabled: true, onclick: () => replaceAll(found.chapters.map((c) => c.id), found.total) }, 'Reemplazar en todo el libro');
    const soon = G.debounce(() => search(), 250);
    q.addEventListener('input', () => { o.q = q.value; soon(); }); q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { soon.cancel(); search(); } });
    async function search() {
      const my = ++seq; repBtn.disabled = true;
      if (!o.q.trim()) { found = null; G.clear(results).appendChild(h('p', { class: 'muted' }, 'Busca en todos los capítulos y en la biblia a la vez.')); return; }
      try {
        const r = await G.call('book:search', Object.assign({ projectId: pid }, o)); if (!bible) bible = (await G.call('bible:read', { projectId: pid })).data || { profiles: [], types: [] };
        if (my !== seq || dead) return; found = r; draw();
      } catch (e) { if (my === seq) G.clear(results).appendChild(h('p', { class: 'dim' }, G.errMsg(e))); }
    }
    function draw() {
      const re = T.regex(o), hits = bible.profiles.filter((p) => { const vals = [p.name, ...Object.values(p.values || {}).flat()]; return vals.some((v) => { re.lastIndex = 0; return typeof v === 'string' && !v.startsWith('data:') && re.test(v); }); });
      repBtn.disabled = !found.total;
      G.clear(results).append(h('p', { class: 'muted' }, found.total ? `${plural(found.total, 'coincidencia', 'coincidencias')} en ${plural(found.chapters.length, 'capítulo', 'capítulos')}.` : 'No aparece en ningún capítulo.'),
        ...found.chapters.map((c) => h('section', { class: 'bt-ch' }, h('div', { class: 'row' }, h('h2', { class: 'strong grow ellip' }, c.title), h('span', { class: 'dim' }, G.fmt(c.total)), h('button', { class: 'btn sm ghost', type: 'button', onclick: () => replaceAll([c.id], c.total) }, 'Reemplazar aquí')),
          c.hits.map((x) => h('button', { class: 'bt-hit', type: 'button', onclick: () => open(c.id, o.q, x.n, o.word) }, x.before, h('mark', {}, x.match), x.after)), c.total > c.hits.length ? h('p', { class: 'dim' }, `Y ${G.fmt(c.total - c.hits.length)} más en este capítulo.`) : null)),
        hits.length ? h('section', { class: 'bt-ch' }, h('h2', { class: 'strong' }, 'En la biblia'), hits.map((p) => h('button', { class: 'bt-hit', type: 'button', onclick: () => G.go('bible', { select: p.id }) }, p.name || 'Sin nombre', h('span', { class: 'dim' }, ' · ' + ((bible.types.find((t) => t.id === p.typeId) || {}).name || ''))))) : '');
    }
    async function replaceAll(chapterIds, total) {
      const where = chapterIds.length === 1 ? 'un capítulo' : G.fmt(chapterIds.length) + ' capítulos';
      if (!(await G.confirm({ title: to.value ? `Cambiar «${o.q}» por «${to.value}»` : `Borrar «${o.q}» del texto`, message: `Se cambiarán ${plural(total, 'coincidencia', 'coincidencias')} en ${where}. Antes se guarda una versión de cada capítulo en el Historial. La biblia no se modifica.`, confirmLabel: to.value ? 'Reemplazar' : 'Borrar' }))) return;
      try {
        const r = await G.call('book:replace', Object.assign({ projectId: pid, to: to.value, chapterIds }, o)); G.state.project = r.project; texts = null; await search();
        G.toast(`${plural(r.total, 'cambio hecho', 'cambios hechos')}.`, { kind: 'ok', ms: 10000, action: { label: 'Deshacer', fn: async () => { try { for (const v of r.versions) G.state.project = (await G.call('history:restore', { projectId: pid, chapterId: v.chapterId, versionId: v.versionId })).project; if (!dead) { texts = null; await search(); } } catch (e) { G.toast(G.errMsg(e), { kind: 'err' }); } } } });
      } catch (e) { G.toast(G.errMsg(e), { kind: 'err' }); }
    }

    // ---------------------------------------------------------- repeticiones
    let scope = params.chapterId && G.state.project.chapters.some((c) => c.id === params.chapterId) ? params.chapterId : '';
    async function drawRepeats() {
      const my = ++seq; G.clear(main).appendChild(h('div', { class: 'loading' }, h('div', { class: 'spinner' })));
      try { if (!texts) texts = (await G.call('chapter:texts', { projectId: pid })).chapters; if (!bible) bible = (await G.call('bible:read', { projectId: pid })).data || { profiles: [], types: [] }; } catch (e) { G.clear(main).appendChild(h('p', { class: 'dim' }, G.errMsg(e))); return; }
      if (my !== seq || dead) return;
      const pick = h('select', { class: 'select', 'aria-label': 'Dónde buscar' }, h('option', { value: '' }, 'Todo el libro'), texts.map((c) => h('option', { value: c.id, selected: c.id === scope }, c.title))); pick.addEventListener('change', () => { scope = pick.value; drawRepeats(); });
      const r = T.repeats(texts.filter((c) => !scope || c.id === scope).map((c) => c.text).join('\n\n'), window.GrafemaMentions.names(bible).map((x) => x.name));
      const group = (title, hint, list) => h('section', { class: 'bt-ch' }, h('h2', { class: 'strong' }, title), h('p', { class: 'muted' }, hint), list.length ? h('div', { class: 'bt-words' }, list.map((x) => h('button', { class: 'bt-word', type: 'button', title: 'Ver dónde aparece', onclick: () => { tab = 'find'; o.q = q.value = x.w; o.word = true; drawTab(); } }, x.w, h('span', { class: 'dim' }, G.fmt(x.n))))) : h('p', { class: 'dim' }, 'Nada que señalar.'));
      G.clear(main).append(h('div', { class: 'row' }, h('div', { class: 'bt-scope' }, pick), h('p', { class: 'muted' }, `${plural(r.words, 'palabra revisada', 'palabras revisadas')}. Repetir no siempre es un error: tú decides.`)),
        group('Muy cerca una de otra', 'La misma palabra vuelve antes de 40 palabras. El número dice cuántas veces pasa.', r.close), group('Muletillas', 'Expresiones que suelen sobrar cuando se usan mucho.', r.fillers), group('Terminadas en «mente»', 'Demasiadas pesan al leer.', r.adverbs), group('Frases que se repiten', 'De tres a seis palabras iguales, tres veces o más.', r.phrases));
    }

    const tabs = h('div'), findForm = h('div', { class: 'bt-form' }, q, to, h('div', { class: 'row wrap bt-opts' }, null));
    function drawTab() {
      G.clear(tabs).appendChild(G.seg([{ value: 'find', label: 'Buscar y reemplazar' }, { value: 'repeats', label: 'Repeticiones' }], tab, (v) => { tab = v; drawTab(); }, 'Herramienta'));
      if (tab === 'repeats') return drawRepeats();
      G.clear(findForm.lastChild).append(check('matchCase', 'Distinguir mayúsculas'), check('word', 'Palabra completa'), h('span', { class: 'grow' }), repBtn); G.clear(main).append(findForm, results); search(); q.focus();
    }
    container.className = 'bt scroll';
    container.appendChild(h('div', { class: 'bt-in' }, h('header', { class: 'row wrap' }, h('button', { class: 'ibtn', type: 'button', title: 'Volver al manuscrito', 'aria-label': 'Volver al manuscrito', onclick: () => G.go('editor') }, G.icon('chevL', 18)), h('h1', { class: 't-title grow' }, 'Todo el libro'), tabs), main));
    return { destroy() { dead = true; soon.cancel(); }, afterMount() { drawTab(); } };
  };
})();
