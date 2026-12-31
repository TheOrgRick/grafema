/* Grafema — Metas: meta del día, fecha de entrega, racha e historial. */
(function () {
  'use strict';
  const G = window.G;
  const h = G.h;
  const M = window.GrafemaGoals;
  G.icons.target = '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>';
  const DAYS = [['L', 1, 'lunes'], ['M', 2, 'martes'], ['X', 3, 'miércoles'], ['J', 4, 'jueves'], ['V', 5, 'viernes'], ['S', 6, 'sábado'], ['D', 0, 'domingo']];
  const words = (n) => (n === 1 ? '1 palabra' : G.fmt(n) + ' palabras');
  const total = () => G.state.project.chapters.reduce((n, c) => n + (c.words || 0), 0);
  const longDate = (k) => M.day(k).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' });
  async function load(projectId) {
    const [g, p] = await Promise.all(['goals', 'progress'].map((part) => G.call('extra:read', { projectId, part })));
    return { goals: M.sanitize(g.data), days: (p.data && p.data.days) || {} };
  }

  // Contador del día en la barra de estado del manuscrito. Devuelve el elemento y cómo avisarle de lo guardado.
  G.goalStatus = function goalStatus(projectId) {
    let data = null;
    const el = h('button', { class: 'gl-status', type: 'button', hidden: true, onclick: () => G.go('goals') });
    const draw = () => {
      if (!data) return; const n = Math.max(0, data.days[M.key(new Date())] || 0), d = data.goals.daily;
      el.hidden = false; el.textContent = d ? `Hoy: ${G.fmt(n)} de ${G.fmt(d)}` : `Hoy: ${words(n)}`; el.classList.toggle('done', !!d && n >= d); el.style.setProperty('--p', d ? Math.min(100, (n / d) * 100) + '%' : '0%');
      el.title = 'Abrir Metas';
    };
    load(projectId).then((r) => { data = r; draw(); }).catch(() => { /* sin contador: escribir no depende de él */ });
    return { el, saved(today) {
      if (!data) return; const k = M.key(new Date()), before = data.days[k] || 0, d = data.goals.daily; data.days[k] = today; draw();
      if (d && before < d && today >= d) { const s = M.streak(data.days, data.goals, k); el.classList.remove('party'); void el.offsetWidth; el.classList.add('party'); G.toast(`Meta de hoy cumplida: ${words(today)}.` + (s > 1 ? ` Llevas ${s} días seguidos.` : ''), { kind: 'ok' }); }
    } };
  };

  G.views.goals = async function goalsView(container) {
    const projectId = G.state.project.id, { goals, days } = await load(projectId), today = M.key(new Date());
    const state = h('span', { class: 'dim', 'aria-live': 'polite' });
    const saver = G.saver(() => G.call('extra:write', { projectId, part: 'goals', data: goals }), 500, (s, e) => { state.textContent = s === 'saving' || s === 'dirty' ? 'Guardando…' : s === 'error' ? 'Error al guardar: ' + G.errMsg(e) : 'Guardado'; });
    const now = h('section', { class: 'gl-now', 'aria-live': 'polite' }), hist = h('section', { class: 'gl-hist' });
    const n = Math.max(0, days[today] || 0);

    const bar = (value, max, label) => { const f = h('span'); f.style.width = Math.min(100, max ? (value / max) * 100 : 0) + '%'; return h('div', { class: 'gl-bar', role: 'progressbar', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': String(max), 'aria-valuenow': String(Math.min(value, max)) }, f); };
    function draw() {
      const t = total(), p = M.plan(goals, t, today, days[today]), rest = M.isRest(today, goals.rest), run = M.streak(days, goals, today);
      const pace = !p ? 'Pon una meta para el libro y verás cuánto falta.' : p.state === 'done' ? '¡Llegaste a la meta del libro!' : p.state === 'open' ? `Faltan ${words(p.left)}. Pon una fecha para saber cuánto escribir al día.`
        : p.state === 'late' ? `La fecha ya pasó o no quedan días para escribir. Faltan ${words(p.left)}; elige otra fecha cuando quieras.` : `Faltan ${words(p.left)}. Escribiendo ${G.fmt(p.perDay)} al día llegas a tiempo, en ${p.days === 1 ? 'un día' : G.fmt(p.days) + ' días'} de escritura.`;
      G.clear(now).append(
        h('div', { class: 'gl-card' }, h('h2', { class: 'strong' }, 'Hoy'), h('p', { class: 'gl-big' }, G.fmt(n), goals.daily ? h('span', { class: 'muted' }, ` de ${words(goals.daily)}`) : h('span', { class: 'muted' }, n === 1 ? ' palabra' : ' palabras')), goals.daily ? bar(n, goals.daily, 'Meta de hoy') : '',
          h('p', { class: 'muted' }, rest ? 'Hoy es día de descanso.' : goals.daily && n >= goals.daily ? 'Meta de hoy cumplida.' : run > 1 ? `Llevas ${run} días seguidos.` : 'Cada palabra cuenta desde que la escribes.')),
        h('div', { class: 'gl-card' }, h('h2', { class: 'strong' }, 'El libro'), h('p', { class: 'gl-big' }, G.fmt(t), h('span', { class: 'muted' }, goals.target ? ` de ${words(goals.target)}` : ' palabras')), goals.target ? bar(t, goals.target, 'Meta del libro') : '', h('p', { class: 'muted' }, pace)));
      drawHist(run);
    }
    function drawHist(run) {
      const from = M.shift(today, -7 * 25 - ((M.day(today).getDay() + 6) % 7)), all = Object.entries(days).filter(([, v]) => v > 0), best = all.reduce((a, b) => (b[1] > a[1] ? b : a), ['', 0]), ref = goals.daily || best[1] || 1, cells = [];
      for (let k = from; k <= today; k = M.shift(k, 1)) { const v = Math.max(0, days[k] || 0), label = `${longDate(k)}: ${v ? words(v) : M.isRest(k, goals.rest) ? 'descanso' : 'sin escribir'}`; cells.push(h('span', { class: 'gl-day l' + (v ? Math.min(4, Math.max(1, Math.ceil((v / ref) * 4))) : 0), title: label })); }
      const fact = (k, v) => h('div', {}, h('dt', { class: 'muted' }, k), h('dd', {}, v));
      G.clear(hist).append(h('h2', { class: 'strong' }, 'Tu constancia'),
        all.length ? h('dl', { class: 'gl-facts' }, fact('Racha', run === 1 ? '1 día' : run + ' días'), fact('Días con escritura', G.fmt(all.length)), fact('Promedio de esos días', words(Math.round(all.reduce((a, b) => a + b[1], 0) / all.length))), fact('Mejor día', `${words(best[1])}, ${longDate(best[0])}`)) : h('p', { class: 'muted' }, 'Aquí aparecerán tus días de escritura. El conteo empieza hoy; lo que ya tenías escrito no se suma a ningún día.'),
        h('div', { class: 'gl-cal', role: 'img', 'aria-label': `Últimas 26 semanas: ${all.filter(([k]) => k >= from).length} días con escritura` }, cells));
    }

    const num = (k, max, ph) => { const i = h('input', { class: 'input', type: 'number', min: '0', max: String(max), step: '50', value: goals[k] ? String(goals[k]) : '', placeholder: ph }); i.addEventListener('input', () => { goals[k] = M.sanitize({ [k]: Number(i.value) })[k]; saver.touch(); draw(); }); return i; };
    const date = h('input', { class: 'input', type: 'date', min: today, value: goals.deadline }); date.addEventListener('input', () => { goals.deadline = M.sanitize({ deadline: date.value }).deadline; saver.touch(); draw(); });
    const rest = h('div', { class: 'gl-rest', role: 'group', 'aria-label': 'Días de descanso' }, DAYS.map(([l, d, name]) => h('button', { class: 'gl-wd', type: 'button', 'aria-pressed': String(goals.rest.includes(d)), 'aria-label': 'Descansar el ' + name, title: name, onclick: (e) => {
      const on = goals.rest.includes(d); if (!on && goals.rest.length === 6) return G.toast('Deja al menos un día para escribir.');
      goals.rest = on ? goals.rest.filter((x) => x !== d) : [...goals.rest, d]; e.currentTarget.setAttribute('aria-pressed', String(!on)); saver.touch(); draw();
    } }, l)));
    container.className = 'gl scroll';
    container.appendChild(h('div', { class: 'gl-in' }, h('header', { class: 'gl-head' }, h('h1', { class: 't-title grow' }, 'Metas'), state), now,
      h('section', { class: 'gl-form' }, G.field('Meta por día', num('daily', 50000, '500'), { hint: 'En palabras. Déjala vacía si no quieres meta.' }).el, G.field('Meta del libro', num('target', 10000000, '80000'), { hint: 'En palabras.' }).el, G.field('Terminar el', date).el,
        h('div', { class: 'field' }, h('div', { class: 'lbl' }, 'Días de descanso'), rest, h('div', { class: 'hint' }, 'No rompen la racha ni cuentan para la fecha.'))), hist));
    draw();
    return { destroy: () => saver.destroy() };
  };
})();
