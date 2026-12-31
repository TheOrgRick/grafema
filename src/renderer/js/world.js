/* Grafema — Línea de tiempo y árbol familiar, unidos a los perfiles de la biblia. */
(function () {
  'use strict';
  const G = window.G;
  const h = G.h;
  const W = window.GrafemaWorld;
  const sv = (t, a) => h('svg:' + t, a);
  G.icons.family = '<rect x="3" y="4" width="7" height="5" rx="1.2"/><rect x="14" y="4" width="7" height="5" rx="1.2"/><rect x="8.5" y="15" width="7" height="5" rx="1.2"/><path d="M10 6.5h4M12 6.5V15"/>';
  const TABS = [{ value: 'timeline', label: 'Línea de tiempo', icon: 'clock' }, { value: 'family', label: 'Árbol familiar', icon: 'family' }];
  const KINDS = { event: 'Suceso', birth: 'Nacimiento', death: 'Muerte' };
  let lastTab = 'timeline';

  // Desplazar y acercar un lienzo. `free(e)` dice si el puntero puede arrastrar el fondo.
  function panZoom(canvas, world, o) {
    const v = { x: 0, y: 0, k: 1 };
    const apply = () => { world.style.transform = `translate(${v.x}px,${v.y}px) scale(${v.k})`; };
    const at = (k, sx, sy) => { k = G.clamp(k, o.min, o.max); v.x = sx - ((sx - v.x) / v.k) * k; v.y = sy - ((sy - v.y) / v.k) * k; v.k = k; apply(); };
    let drag = null;
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); const r = canvas.getBoundingClientRect(); at(v.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    canvas.addEventListener('pointerdown', (e) => { if (e.button > 1 || !o.free(e)) return; drag = { x: e.clientX - v.x, y: e.clientY - v.y }; canvas.setPointerCapture(e.pointerId); canvas.classList.add('panning'); });
    canvas.addEventListener('pointermove', (e) => { if (!drag) return; v.x = e.clientX - drag.x; v.y = e.clientY - drag.y; apply(); });
    for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => { drag = null; canvas.classList.remove('panning'); });
    const zoom = (f) => { const r = canvas.getBoundingClientRect(); at(v.k * f, r.width / 2, r.height / 2); };
    return {
      v, zoom,
      toWorld: (cx, cy) => { const r = canvas.getBoundingClientRect(); return [(cx - r.left - v.x) / v.k, (cy - r.top - v.y) / v.k]; },
      fit(w, hh, max) { const r = canvas.getBoundingClientRect(); if (!r.width || !w || !hh) return; v.k = G.clamp(Math.min((r.width - 48) / w, (r.height - 48) / hh), o.min, max || o.max); v.x = (r.width - w * v.k) / 2; v.y = (r.height - hh * v.k) / 2; apply(); },
    };
  }
  const zoomBtns = (fit, zoom) => [h('span', { class: 'tb-sep' }), h('button', { class: 'ibtn', type: 'button', 'aria-label': 'Alejar', title: 'Alejar', onclick: () => zoom(1 / 1.25) }, G.icon('minus', 18)), h('button', { class: 'ibtn', type: 'button', 'aria-label': 'Acercar', title: 'Acercar', onclick: () => zoom(1.25) }, G.icon('plus', 18)), h('button', { class: 'btn sm', type: 'button', onclick: fit }, G.icon('fit', 16), 'Ajustar')];
  const tool = (icon, label, fn, primary) => h('button', { class: 'btn sm' + (primary ? ' primary' : ''), type: 'button', onclick: fn }, G.icon(icon, 16), label);
  const sec = (...kids) => h('div', { class: 'mi-sec' }, kids);
  const emptyState = (icon, title, text, action) => h('div', { class: 'mm-empty' }, h('div', { class: 'wd-eico' }, G.icon(icon, 36)), h('div', { class: 'strong' }, title), h('div', {}, text), h('div', { class: 'wd-eact' }, action));

  G.views.world = async function worldView(container, params) {
    const pid = G.state.project.id;
    const bible = (await G.call('bible:read', { projectId: pid })).data || { types: [], profiles: [] };
    const typeById = (id) => bible.types.find((t) => t.id === id);
    const profById = (id) => bible.profiles.find((p) => p.id === id);
    const nameOf = (id) => { const p = profById(id); return p ? p.name.trim() || 'Sin nombre' : 'Perfil eliminado'; };
    const colorOf = (id) => { const p = profById(id), t = p && typeById(p.typeId); return t ? t.color : '#919191'; };
    const photoOf = (id) => { const p = profById(id), t = p && typeById(p.typeId), f = t && (t.fields || []).find((x) => x.kind === 'image' && p.values && p.values[x.id]); return f ? p.values[f.id] : null; };
    const chapters = G.state.project.chapters || [];

    const stateEl = h('span', { class: 'dim wd-state', 'aria-live': 'polite' });
    const bar = h('div', { class: 'mm-toolbar' }), body = h('div', { class: 'mm-body' });
    const tabs = G.seg(TABS, lastTab, (v) => open(v), 'Línea de tiempo o árbol familiar');
    container.className = 'mm wd';
    container.append(h('div', { class: 'wd-head' }, tabs, stateEl), bar, body);
    let inst = null, token = 0;

    // Lee una parte y devuelve sus datos con su guardado automático.
    async function part(name, defaults) {
      const data = Object.assign(defaults, (await G.call('extra:read', { projectId: pid, part: name })).data);
      const saver = G.saver(() => G.call('extra:write', { projectId: pid, part: name, data }), 700, (s, e) => { stateEl.textContent = s === 'saving' ? 'Guardando…' : s === 'dirty' ? 'Cambios sin guardar' : s === 'error' ? 'Error al guardar: ' + G.errMsg(e) : 'Guardado'; });
      return { data, saver };
    }
    // Borra algo con opción de deshacer: repone los datos como estaban.
    function undoable(p, msg, change, redraw) {
      const before = JSON.stringify(p.data); change(); p.saver.touch(); redraw();
      G.toast(msg, { action: { label: 'Deshacer', fn: () => { if (inst !== p.inst) return; Object.assign(p.data, JSON.parse(before)); p.saver.touch(); redraw(); } } });
    }
    async function open(tab, sel) {
      const mine = ++token;
      if (inst) { if (!(await inst.saver.flush())) { tabs.set(lastTab); return G.toast('No se pudieron guardar los cambios.', { kind: 'err' }); } }
      if (mine !== token) return;
      if (inst) inst.destroy();
      inst = null; lastTab = tab; tabs.set(tab); G.clear(bar); G.clear(body); stateEl.textContent = '';
      try {
        const made = await { timeline, family }[tab](sel);
        if (mine !== token) { made.destroy(); return; }
        inst = made; G.clear(body); bar.append(...made.bar); body.append(...made.body); made.mount();
      } catch (e) { G.clear(body).append(h('div', { class: 'empty' }, G.icon('warn', 32), h('div', { class: 'strong' }, 'No se pudo abrir esta sección'), h('div', {}, G.errMsg(e)))); }
    }

    // Lista para elegir un perfil. `create` permite además crear un personaje con el nombre escrito.
    function pickProfile(btn, o) {
      G.togglePopover(btn, (close) => {
        const search = h('input', { class: 'input sm', type: 'search', maxlength: 120, placeholder: o.create ? 'Buscar o escribir un nombre…' : 'Buscar perfil…', 'aria-label': 'Buscar perfil' }), list = h('div', { class: 'pick-list' });
        const item = (onclick, ...kids) => h('button', { class: 'menu-item', type: 'button', onclick: () => { close(); onclick(); } }, kids);
        const fill = () => {
          const q = search.value.trim(), low = q.toLowerCase(); G.clear(list);
          const items = bible.profiles.filter((p) => !(o.skip || []).includes(p.id) && nameOf(p.id).toLowerCase().includes(low)).sort((a, b) => nameOf(a.id).localeCompare(nameOf(b.id), 'es'));
          items.slice(0, 200).forEach((p) => list.appendChild(item(() => o.pick(p.id), h('span', { class: 'tdot', style: { background: colorOf(p.id) } }), h('span', { class: 'grow ellip' }, nameOf(p.id)), h('span', { class: 'dim' }, (typeById(p.typeId) || {}).name || ''))));
          if (o.create && q && !items.some((p) => nameOf(p.id).toLowerCase() === low)) list.appendChild(item(async () => { try { const id = await createPerson(q); if (id) o.pick(id); } catch (e) { G.toast(G.errMsg(e), { kind: 'err' }); } }, G.icon('plus', 14), h('span', { class: 'grow ellip' }, 'Crear «' + q + '»')));
          if (!list.children.length) list.appendChild(h('div', { class: 'dim', style: { padding: '8px' } }, q ? 'Sin resultados.' : o.create ? 'Escribe un nombre para crear el primer personaje.' : 'Aún no hay perfiles. Créalos en la biblia.'));
        };
        search.addEventListener('input', fill); search.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const b = G.$('.menu-item', list); if (b && search.value.trim()) b.click(); } });
        fill(); setTimeout(() => search.focus(), 0);
        return h('div', { class: 'col gap-4', style: { width: '280px' } }, search, list);
      }, { restoreFocus: false });
    }
    async function createPerson(name) {
      if (!bible.types.length) Object.assign(bible, G.bibleDefaults());
      const type = bible.types.find((t) => /personaje/i.test(t.name)) || bible.types[0], now = new Date().toISOString();
      const p = { id: G.uid(), typeId: type.id, name, values: {}, created: now, updated: now };
      bible.profiles.push(p);
      try { await G.call('bible:write', { projectId: pid, data: bible }); } catch (e) { bible.profiles.pop(); throw e; }
      return p.id;
    }
    const chip = (id, off) => h('span', { class: 'chip link-chip' }, h('span', { class: 'dot', style: { background: colorOf(id) } }), h('button', { type: 'button', class: 'chip-name', title: 'Abrir en la biblia', disabled: !profById(id), onclick: () => G.go('bible', { select: id }) }, nameOf(id)), off ? h('button', { type: 'button', 'aria-label': 'Quitar ' + nameOf(id), onclick: off }, G.icon('close', 12)) : null);
    const face = (id, cls) => { const src = photoOf(id); return src ? h('img', { class: cls, src, alt: '', draggable: 'false' }) : h('span', { class: cls + ' none' }, G.icon((typeById((profById(id) || {}).typeId) || {}).icon || 'user', 18)); };
    const text = (tag, value, attrs, onInput) => { const el = h(tag, Object.assign({ class: tag === 'textarea' ? 'textarea' : 'input', spellcheck: 'true', lang: 'es', value: value || '' }, attrs)); if (tag === 'textarea') el.value = value || ''; el.addEventListener('input', () => onInput(el.value)); return el; };

    // ============================================================ línea de tiempo
    async function timeline() {
      const p = await part('timeline', { events: [], calendar: null }), d = p.data;
      const cal = () => d.calendar || W.defaultCalendar();
      let sel = null, order = 'time', who = '';
      const list = h('div', { class: 'wd-tl scroll' }), insp = h('aside', { class: 'mm-insp scroll', 'aria-label': 'Detalles del suceso' });
      const whoSel = h('select', { class: 'select sm', 'aria-label': 'Mostrar solo a' }); whoSel.addEventListener('change', () => { who = whoSel.value; draw(); });
      const chIndex = (e) => { const i = chapters.findIndex((c) => c.id === e.chapterId); return i < 0 ? Infinity : i; };
      const cur = () => d.events.find((e) => e.id === sel);
      const add = () => { const last = cur(); const e = { id: G.uid(), title: '', kind: 'event', year: last && Number.isInteger(last.year) ? last.year : null, month: null, day: null, profileIds: who ? [who] : [], chapterId: null, notes: '' }; d.events.push(e); sel = e.id; p.saver.touch(); draw(); drawInsp(); const i = G.$('input[data-f=ev]', insp); if (i) i.focus(); };
      function editCalendar() {
        const c = cal(), months = h('textarea', { class: 'textarea', rows: 12 }), suffix = h('input', { class: 'input', type: 'text', maxlength: 40, value: c.suffix, placeholder: 'Ej.: de la Segunda Era' });
        months.value = c.months.map((m) => `${m.name}, ${m.days}`).join('\n');
        G.modal({ title: 'Calendario de tu mundo', width: 460, body: h('div', { class: 'col', style: { gap: '14px' } }, G.field('Después del año', suffix, { hint: 'Se escribe detrás de cada año.' }).el, G.field('Meses', months, { hint: 'Uno por línea, con sus días: «Lluvia, 40». Puedes dejarlo vacío si tu mundo no usa meses.' }).el),
          actions: [{ label: 'Usar el calendario normal', onClick: () => { d.calendar = null; done(); } }, { label: 'Guardar', primary: true, onClick: () => { d.calendar = { suffix: suffix.value.trim(), months: W.parseMonths(months.value) }; done(); } }] });
        const done = () => { p.saver.touch(); draw(); drawInsp(); };
      }
      function draw() {
        const top = list.scrollTop; G.clear(list);
        G.clear(whoSel).append(h('option', { value: '' }, 'Todos los perfiles'), ...bible.profiles.filter((x) => d.events.some((e) => (e.profileIds || []).includes(x.id))).map((x) => h('option', { value: x.id, selected: x.id === who }, nameOf(x.id))));
        if (!d.events.length) { list.appendChild(emptyState('clock', 'Ordena lo que pasó en tu historia', 'Anota nacimientos, muertes y sucesos con fechas reales o inventadas. Grafema calcula edades y te avisa si alguien aparece antes de nacer o después de morir.', tool('plus', 'Primer suceso', add, true))); return; }
        let events = W.sortEvents(d.events); if (order === 'told') events = events.map((e, i) => [e, i]).sort((a, b) => (chIndex(a[0]) === chIndex(b[0]) ? a[1] - b[1] : chIndex(a[0]) - chIndex(b[0]))).map(([e]) => e);
        if (who) events = events.filter((e) => (e.profileIds || []).includes(who));
        if (!events.length) { list.appendChild(h('div', { class: 'empty' }, 'Ningún suceso con ese perfil.')); return; }
        let prev = null, head = null; const col = h('div', { class: 'wd-tlcol' });
        for (const e of events) {
          const title = order === 'told' ? (chIndex(e) < Infinity ? chapters[chIndex(e)].title : 'Fuera de los capítulos') : null;
          if (title && title !== head) { head = title; col.appendChild(h('h2', { class: 'wd-chap' }, title)); }
          if (order === 'time' && prev && Number.isInteger(prev.year) && Number.isInteger(e.year) && e.year - prev.year > 1) col.appendChild(h('div', { class: 'wd-gap' }, `Pasan ${G.fmt(e.year - prev.year)} años`));
          const warns = W.eventWarnings(d.events, e, nameOf);
          col.appendChild(h('button', { class: `wd-ev ${e.kind}` + (e.id === sel ? ' sel' : ''), type: 'button', 'data-id': e.id, onclick: () => { sel = e.id; draw(); drawInsp(); } },
            h('span', { class: 'wd-date' }, W.formatDate(e, cal())), h('span', { class: 'wd-title' }, (e.title || '').trim() || KINDS[e.kind] + (e.kind !== 'event' && e.profileIds.length ? ' de ' + nameOf(e.profileIds[0]) : ' sin título')),
            e.profileIds.length ? h('span', { class: 'wd-people' }, e.profileIds.map((id) => { const a = e.kind === 'birth' ? null : W.ageAt(d.events, id, e); return h('span', { class: 'chip' }, h('span', { class: 'dot', style: { background: colorOf(id) } }), nameOf(id) + (a === null ? '' : a === 1 ? ', 1 año' : `, ${a} años`)); })) : null,
            order === 'time' && chIndex(e) < Infinity ? h('span', { class: 'dim' }, chapters[chIndex(e)].title) : null, warns.map((w) => h('span', { class: 'wd-warn' }, G.icon('warn', 14), w))));
          prev = e;
        }
        list.appendChild(col); list.scrollTop = top;
      }
      function drawInsp() {
        G.clear(insp); const e = cur(); insp.classList.toggle('empty-insp', !e);
        if (!e) { insp.append(sec(h('h2', { class: 'strong' }, 'Línea de tiempo'), h('ul', { class: 'mi-tips' }, ['«Como ocurrió» sigue las fechas; «Como se cuenta» sigue tus capítulos.', 'Con un nacimiento registrado, cada suceso muestra la edad de esa persona.', 'En «Calendario» puedes inventar los meses de tu mundo.'].map((t) => h('li', {}, t))))); return; }
        const set = (k, v) => { e[k] = v; p.saver.touch(); draw(); }, months = cal().months;
        const int = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? G.clamp(n, -9999999, 9999999) : null; };
        const year = h('input', { class: 'input', type: 'number', step: 1, value: e.year == null ? '' : String(e.year), 'data-f': 'year' }); year.addEventListener('input', () => set('year', int(year.value)));
        const month = h('select', { class: 'select' }, h('option', { value: '' }, '—'), months.map((m, i) => h('option', { value: String(i), selected: e.month === i }, m.name))); month.addEventListener('change', () => { e.day = null; set('month', int(month.value)); drawInsp(); });
        const max = (months[e.month] || {}).days || 0, day = h('input', { class: 'input', type: 'number', min: 1, max, step: 1, disabled: !max, value: e.day == null ? '' : String(e.day) }); day.addEventListener('input', () => { const v = int(day.value); set('day', v === null ? null : G.clamp(v, 1, max)); }); day.addEventListener('change', () => { day.value = e.day == null ? '' : e.day; });
        const chap = h('select', { class: 'select' }, h('option', { value: '' }, 'Ninguno'), chapters.map((c) => h('option', { value: c.id, selected: c.id === e.chapterId }, c.title))); chap.addEventListener('change', () => set('chapterId', chap.value || null));
        const who2 = h('button', { class: 'btn sm', type: 'button', onclick: () => pickProfile(who2, { create: true, skip: e.profileIds, pick: (id) => { set('profileIds', e.profileIds.concat(id)); drawInsp(); } }) }, G.icon('plus', 14), 'Agregar');
        insp.append(sec(G.field('Qué pasa', text('input', e.title, { type: 'text', maxlength: 160, 'data-f': 'ev' }, (v) => set('title', v))).el, G.seg(Object.entries(KINDS).map(([value, label]) => ({ value, label })), e.kind, (v) => { set('kind', v); }, 'Tipo de suceso')),
          sec(h('div', { class: 'wd-dates' }, G.field('Año', year).el, months.length ? G.field('Mes', month).el : null, months.length ? G.field('Día', day).el : null)),
          sec(h('div', { class: 'lbl' }, e.kind === 'event' ? 'Quiénes participan' : 'De quién'), h('div', { class: 'tags' }, e.profileIds.map((id) => chip(id, () => { set('profileIds', e.profileIds.filter((x) => x !== id)); drawInsp(); }))), who2),
          sec(G.field('Se cuenta en', chap).el), sec(G.field('Notas', text('textarea', e.notes, { rows: 5 }, (v) => { e.notes = v; p.saver.touch(); })).el),
          sec(h('button', { class: 'btn sm danger', type: 'button', onclick: () => undoable(p, 'Se eliminó el suceso.', () => { d.events = d.events.filter((x) => x !== e); sel = null; }, () => { draw(); drawInsp(); }) }, G.icon('trash', 14), 'Eliminar suceso')));
      }
      return p.inst = { saver: p.saver, bar: [tool('plus', 'Suceso', add), G.seg([{ value: 'time', label: 'Como ocurrió' }, { value: 'told', label: 'Como se cuenta' }], order, (v) => { order = v; draw(); }, 'Orden'), whoSel, tool('sliders', 'Calendario', editCalendar)], body: [list, insp], mount() { draw(); drawInsp(); }, destroy() { p.saver.destroy(); } };
    }

    // ============================================================ árbol familiar
    async function family(start) {
      const p = await part('family', { people: [], couples: [] }), f = p.data, S = { w: 176, h: 64 };
      let sel = start && f.people.includes(start) ? start : null, size = { w: 0, h: 0 };
      const lines = sv('svg', { class: 'mm-edges', width: 1, height: 1 }), cards = h('div'), world = h('div', { class: 'mm-world' }, lines, cards), canvas = h('div', { class: 'mm-canvas wd-fam', tabindex: '0', role: 'application', 'aria-label': 'Árbol familiar' }, world), insp = h('aside', { class: 'mm-insp scroll', 'aria-label': 'Detalles de la persona' });
      const pz = panZoom(canvas, world, { min: 0.15, max: 2, free: (e) => !e.target.closest('button') });
      const fit = () => pz.fit(size.w, size.h, 1);
      canvas.addEventListener('click', (e) => { if (!e.target.closest('button') && sel) { sel = null; draw(); } });
      const change = (fn) => { const err = fn(); if (err) return G.toast(err, { kind: 'warn' }); p.saver.touch(); draw(); fit(); };
      const addPerson = (btn) => pickProfile(btn, { create: true, skip: f.people, pick: (id) => { sel = id; change(() => { f.people.push(id); return null; }); } });
      const addBtn = tool('plus', 'Persona', () => addPerson(addBtn));
      function draw() {
        const l = W.familyLayout(f, S); size = l; G.clear(lines); G.clear(cards); G.$$('.mm-empty', canvas).forEach((x) => x.remove());
        if (!f.people.length) { const b = tool('plus', 'Primera persona', () => addPerson(b), true); canvas.appendChild(emptyState('family', 'Arma las familias de tu historia', 'Empieza con un personaje y agrégale padres, pareja e hijos. El árbol se acomoda solo.', b)); }
        for (const k of l.links) {
          if (k.line) lines.appendChild(sv('path', { class: 'wd-line' + (k.ended ? ' ended' : ''), d: `M${k.line[0]} ${k.line[1]}H${k.line[2]}` }));
          if (k.down) { const xs = k.kids.map((c) => c[0]).concat(k.down.x); lines.appendChild(sv('path', { class: 'wd-line', d: `M${k.down.x} ${k.down.y1}V${k.down.y2}M${Math.min(...xs)} ${k.down.y2}H${Math.max(...xs)}` + k.kids.map(([x, y]) => `M${x} ${k.down.y2}V${y}`).join('') })); }
        }
        for (const id of f.people) {
          const el = h('button', { class: 'wd-card' + (id === sel ? ' sel' : ''), type: 'button', 'data-id': id, style: { left: l.pos[id].x + 'px', top: l.pos[id].y + 'px', width: S.w + 'px', height: S.h + 'px' }, onclick: () => { sel = id; draw(); } }, face(id, 'wd-face'), h('span', { class: 'wd-name' }, nameOf(id)));
          el.style.setProperty('--nc', colorOf(id)); cards.appendChild(el);
        }
        drawInsp();
      }
      function drawInsp() {
        G.clear(insp); insp.classList.toggle('empty-insp', !sel);
        if (!sel) { insp.append(sec(h('h2', { class: 'strong' }, 'Árbol familiar'), h('p', { class: 'muted' }, f.people.length ? 'Elige a una persona para ver y agregar a su familia.' : 'Las personas son perfiles de tu biblia; si no existen, se crean al escribir su nombre.'))); return; }
        const up = W.parentsOf(f, sel), pairs = W.couplesOf(f, sel), id = sel;
        const pickBtn = (label, run) => { const b = h('button', { class: 'btn sm', type: 'button', onclick: () => pickProfile(b, { create: true, skip: [id], pick: (x) => change(() => run(x)) }) }, G.icon('plus', 14), label); return b; };
        const person = (x) => h('button', { class: 'link-btn ellip', type: 'button', onclick: () => { sel = x; draw(); } }, nameOf(x));
        insp.append(sec(h('h2', { class: 'strong' }, nameOf(id)), h('button', { class: 'btn sm', type: 'button', disabled: !profById(id), onclick: () => G.go('bible', { select: id }) }, G.icon('book', 14), 'Abrir perfil')),
          sec(h('div', { class: 'lbl' }, 'Padres'), up ? [up.a, up.b].filter(Boolean).map(person) : null, !up || !up.b ? pickBtn('Padre o madre', (x) => W.addParent(f, id, x, G.uid)) : null),
          ...pairs.map((c) => { const o = W.partnerIn(c, id); return sec(h('div', { class: 'lbl' }, o ? 'Con ' + nameOf(o) : 'Hijos'), o ? person(o) : null, c.kids.map((k) => h('div', { class: 'wd-kid' }, person(k))), pickBtn('Hijo o hija', (x) => W.addChild(f, id, c.id, x, G.uid)), o ? G.switch({ checked: c.ended, label: 'Separados', onChange: (v) => { c.ended = v; p.saver.touch(); draw(); } }).el : null); }),
          sec(pickBtn('Pareja', (x) => W.addPartner(f, id, x, G.uid)), pairs.some((c) => !c.b) ? null : pickBtn(pairs.length ? 'Hijo o hija con otra persona' : 'Hijo o hija', (x) => W.addChild(f, id, null, x, G.uid))),
          sec(h('button', { class: 'btn sm danger', type: 'button', onclick: () => undoable(p, `Se quitó a ${nameOf(id)} del árbol.`, () => { W.removePerson(f, id); sel = null; }, () => { draw(); fit(); }) }, G.icon('trash', 14), 'Quitar del árbol'), h('p', { class: 'hint' }, 'Su perfil se queda en la biblia.')));
      }
      return p.inst = { saver: p.saver, bar: [addBtn, ...zoomBtns(fit, pz.zoom)], body: [canvas, insp], mount() { draw(); fit(); }, destroy() { p.saver.destroy(); } };
    }

    return { afterMount() { open((params && params.tab) || lastTab, params && params.select); }, destroy() { token++; if (inst) inst.destroy(); } };
  };
})();
