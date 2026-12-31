/* Grafema — la biblia dentro del manuscrito: nombres subrayados, tarjeta al pasar el ratón y apariciones por capítulo. */
(function () {
  'use strict';
  const G = window.G;
  const h = G.h;
  const M = window.GrafemaMentions;
  const HL = typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight === 'function';
  const words = (n) => (n === 1 ? '1 vez' : G.fmt(n) + ' veces');

  // Apariciones de una ficha en todo el libro. `chapters` viene de chapter:texts.
  G.appearances = (bible, chapters) => { const find = M.finder(bible); return chapters.map((c) => ({ id: c.id, title: c.title, counts: M.count(find, c.text) })); };

  // Bloque «En el manuscrito» de la ficha.
  G.appearancesBlock = function appearancesBlock(projectId, bible, profile) {
    const box = h('div', { class: 'mn-block' }, h('div', { class: 'lbl' }, 'En el manuscrito'));
    G.call('chapter:texts', { projectId }).then(({ chapters }) => {
      const rows = G.appearances(bible, chapters).map((c, i) => ({ id: c.id, title: c.title, i, n: c.counts.get(profile.id) || 0 })), max = Math.max(...rows.map((r) => r.n), 0), used = rows.filter((r) => r.n);
      if (!used.length) { box.appendChild(h('p', { class: 'dim' }, 'Todavía no se le nombra en ningún capítulo.')); return; }
      box.append(h('p', { class: 'muted' }, `Sale en ${used.length} de ${rows.length} capítulos. Primero en «${used[0].title}» y por última vez en «${used[used.length - 1].title}».`),
        h('div', { class: 'mn-bars' }, rows.map((r) => { const f = h('span', { class: 'mn-fill' }); f.style.height = r.n ? Math.max(8, (r.n / max) * 100) + '%' : '0'; const label = `${r.title}: ${r.n ? words(r.n) : 'no aparece'}`; return h('button', { class: 'mn-bar', type: 'button', title: label, 'aria-label': label + '. Abrir capítulo', onclick: () => G.go('editor', { chapterId: r.id }) }, h('span', { class: 'mn-col' }, f), h('span', { class: 'mn-num' }, String(r.i + 1))); })));
    }).catch((e) => box.appendChild(h('p', { class: 'dim' }, G.errMsg(e))));
    return box;
  };

  // ctx: { scroller, chapterId, pid, getEd, flatten, locate }
  G.liveBible = function liveBible(ctx) {
    let bible = null, find = null, hits = [], timer = 0, hover = 0, card = null, shown = null, dead = false;
    const on = () => G.state.config.mentions !== false;
    const profile = (id) => bible.profiles.find((p) => p.id === id), typeOf = (p) => bible.types.find((t) => t.id === p.typeId);
    let changes = []; G.call('extra:read', { projectId: ctx.pid, part: 'changes' }).then((r) => { changes = (r.data && r.data.items) || []; }).catch(() => { /* la tarjeta muestra la ficha sin cambios */ });
    G.call('bible:read', { projectId: ctx.pid }).then((r) => { if (dead) return; bible = r.data; find = M.finder(bible); scan(); }).catch((e) => G.toast('No se pudo abrir la biblia: ' + G.errMsg(e), { kind: 'err' }));

    const clear = () => { hits = []; if (HL) CSS.highlights.delete('g-bible'); };
    function scan() {
      clearTimeout(timer); clear(); if (!find || !on() || dead || !ctx.getEd()) return; // la biblia puede llegar antes que el capítulo
      const { str, map } = ctx.flatten();
      for (const x of find(str)) { const a = ctx.locate(map, x.i, false), b = ctx.locate(map, x.i + x.len, true); if (!a || !b) continue; const r = document.createRange(); r.setStart(a.node, a.offset); r.setEnd(b.node, b.offset); hits.push({ id: x.id, r }); }
      if (HL && hits.length) CSS.highlights.set('g-bible', new Highlight(...hits.map((x) => x.r)));
    }
    const touch = () => { hide(); clearTimeout(timer); timer = setTimeout(scan, 500); };

    function hide() { clearTimeout(hover); shown = null; if (card) { card.remove(); card = null; } }
    // Los datos breves de la ficha; los textos largos se recortan.
    function facts(p, t) {
      const out = [];
      for (const f of t.fields) {
        const v = p.values && p.values[f.id]; if (v == null || v === '' || f.kind === 'image' || (Array.isArray(v) && !v.length)) continue;
        const s = f.kind === 'relation' ? [].concat(v).map((id) => (profile(id) || {}).name).filter(Boolean).join(', ') : f.kind === 'check' ? (v ? 'Sí' : '') : Array.isArray(v) ? v.join(', ') : String(v);
        if (s.trim()) out.push([f.label, s.trim()]);
      }
      // Cómo está en este capítulo: lo que cambió manda sobre la ficha y va primero.
      const now = [...window.GrafemaStory.stateAt(changes, p.id, G.state.project.chapters.map((c) => c.id), ctx.chapterId())];
      return [...now, ...out.filter(([k]) => !now.some(([x]) => x === k))].slice(0, 6);
    }
    function body(p) {
      const t = typeOf(p), n = hits.filter((x) => x.id === p.id).length, img = t.fields.filter((f) => f.kind === 'image').map((f) => p.values && p.values[f.id]).find((v) => typeof v === 'string' && v.startsWith('data:image/')), rows = facts(p, t);
      return [h('div', { class: 'row mn-head' }, img ? h('img', { src: img, alt: '' }) : h('span', { class: 'tdot', style: { background: t.color } }), h('div', { class: 'col grow', style: { minWidth: 0 } }, h('strong', { class: 'ellip' }, p.name || 'Sin nombre'), h('span', { class: 'dim' }, `${t.name} · ${words(n)} en este capítulo`))),
        rows.length ? h('dl', { class: 'mn-facts' }, rows.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])) : h('p', { class: 'dim' }, 'La ficha está vacía.'),
        h('button', { class: 'btn sm', type: 'button', onclick: () => { hide(); G.go('bible', { select: p.id }); } }, 'Abrir ficha')];
    }
    function show(x, box) {
      const p = profile(x.id); if (!p) return; hide(); shown = x;
      card = h('div', { class: 'mn-card', role: 'group', 'aria-label': 'Ficha de ' + p.name }, body(p)); document.body.appendChild(card);
      const c = card.getBoundingClientRect(), up = box.bottom + c.height + 12 > innerHeight;
      card.style.left = G.clamp(box.left, 8, innerWidth - c.width - 8) + 'px'; card.style.top = Math.max(8, up ? box.top - c.height - 6 : box.bottom + 6) + 'px';
    }
    const boxAt = (x, e) => [...x.r.getClientRects()].find((b) => e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom);
    function onMove(e) {
      if (e.buttons || (card && card.contains(e.target))) return clearTimeout(hover);
      clearTimeout(hover);
      if (!ctx.getEd().contains(e.target)) { if (shown) hover = setTimeout(hide, 250); return; }
      const pos = document.caretRangeFromPoint(e.clientX, e.clientY), x = pos && hits.find((y) => y.r.isPointInRange(pos.startContainer, pos.startOffset)), box = x && boxAt(x, e);
      if (box) { if (x !== shown) hover = setTimeout(() => show(x, box), 350); } else if (shown) hover = setTimeout(hide, 250);
    }
    const onKey = () => { if (shown && !(card && card.contains(document.activeElement))) hide(); };
    document.addEventListener('mousemove', onMove); document.addEventListener('keydown', onKey); ctx.scroller.addEventListener('scroll', hide);

    // Lo mismo sin ratón: quién aparece en el capítulo.
    function openList() {
      if (!bible || !bible.profiles.length) return G.toast('Tu biblia todavía no tiene fichas.');
      const c = M.count(find, ctx.flatten().str), rows = [...c].sort((a, b) => b[1] - a[1]);
      let api = null;
      G.modal({ title: 'En este capítulo', width: 460, body: (a) => { api = a; return !rows.length ? h('p', { class: 'muted' }, 'Aquí no se nombra a nadie de tu biblia.') : h('div', { class: 'mn-list scroll' }, rows.map(([id, n]) => { const p = profile(id), t = typeOf(p); return h('button', { class: 'mn-row', type: 'button', onclick: () => { api.close(); G.go('bible', { select: id }); } }, h('span', { class: 'tdot', style: { background: t.color } }), h('span', { class: 'grow ellip' }, p.name), h('span', { class: 'dim' }, `${t.name} · ${words(n)}`)); })); }, actions: [{ label: 'Listo', primary: true }] });
    }
    const toggle = () => G.setConfig({ mentions: !on() }).then(() => { hide(); scan(); G.toast(on() ? 'Los nombres de tu biblia aparecen subrayados.' : 'Los nombres ya no se subrayan.'); }).catch((e) => G.toast(e.message, { kind: 'err' }));
    return {
      attach(el) { hide(); clear(); el.addEventListener('input', touch); clearTimeout(timer); timer = setTimeout(scan, 0); },
      items: () => [{ label: 'Quién aparece en este capítulo', icon: 'user', onClick: openList }, { label: on() ? 'No subrayar nombres de la biblia' : 'Subrayar nombres de la biblia', icon: 'book', onClick: toggle }],
      destroy() { dead = true; clearTimeout(timer); hide(); clear(); document.removeEventListener('mousemove', onMove); document.removeEventListener('keydown', onKey); },
    };
  };
})();
