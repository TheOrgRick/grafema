/* Grafema — iconos de las historias: 24 dibujos de dos tonos y los colores de la aplicación. */
(function () {
  'use strict';
  const G = window.G;
  const h = G.h;
  // Cada icono: [parte suave, parte sólida], en 48 × 48.
  const ICONS = {
    'Faro': ['M17 11L3 6v12l14-4zM31 11l14-5v12l-14-4z', 'M19 18h10l3 24H16zM18 8l6-5 6 5v2H18zM20 11h8v6h-8zM12 42h24v3H12zM18.3 24h11.4l.5 4H17.8zM17.2 33h13.6l.5 4H16.7z'],
    'Luna': ['M36 8l1.8 5.2L43 15l-5.2 1.8L36 22l-1.8-5.2L29 15l5.2-1.8z', 'M25 6a19 19 0 1 0 17 26A17 17 0 0 1 25 6z'],
    'Llave': ['M15 14a4 4 0 1 1 0 8a4 4 0 0 1 0-8z', 'M15 7a11 11 0 1 0 0 22a11 11 0 0 0 0-22zm0 6a5 5 0 1 1 0 10a5 5 0 0 1 0-10zM21 27l4-4 19 19-4 3-4-4-3 3-3-3 3-3-3-3-3 3-3-3 3-3z'],
    'Lupa': ['M20 10a10 10 0 1 1 0 20a10 10 0 0 1 0-20z', 'M20 5a15 15 0 1 0 0 30a15 15 0 0 0 0-30zm0 5a10 10 0 1 1 0 20a10 10 0 0 1 0-20zM30 34l4-4 11 11-4 4z'],
    'Puñal': ['M24 46l-5-8V18h5z', 'M24 46l5-8V18h-5zM12 13h24v5H12zM21 3h6v10h-6z'],
    'Calavera': ['M15 40h4v5h-4zM22 40h4v5h-4zM29 40h4v5h-4z', 'M24 5C13 5 7 12 7 21c0 6 3 9 6 11v6h22v-6c3-2 6-5 6-11C41 12 35 5 24 5zM17 19a4 4 0 1 1 0 8a4 4 0 0 1 0-8zM31 19a4 4 0 1 1 0 8a4 4 0 0 1 0-8zM24 27l2.5 5h-5z'],
    'Fantasma': ['M12 46h24v1.5H12z', 'M24 4C15 4 9 11 9 20v24l6-4 4.5 4 4.5-4 4.5 4 4.5-4 6 4V20C39 11 33 4 24 4zM18 17a3 3.5 0 1 1 0 7a3 3.5 0 0 1 0-7zM30 17a3 3.5 0 1 1 0 7a3 3.5 0 0 1 0-7z'],
    'Máscara': ['M2 9l4 3-2 8-4-6zM46 9l-4 3 2 8 4-6z', 'M5 12c12 4 26 4 38 0 2 14-4 24-12 24-4 0-5-4-7-4s-3 4-7 4C9 36 3 26 5 12zM15 20c-3 0-5 2-6 4 3 3 8 3 11 0-1-2-3-4-5-4zM33 20c-2 0-4 2-5 4 3 3 8 3 11 0-1-2-3-4-6-4z'],
    'Castillo': ['M24 14V3l9 3.5-7 3.5v4z', 'M6 44V14h5v5h5v-5h5v5h6v-5h5v5h5v-5h5v30H29V34a5 5 0 0 0-10 0v10z'],
    'Corona': ['M9 39h30v4H9z', 'M5 14l10 9 9-15 9 15 10-9-4 22H9z'],
    'Escudo': ['M24 4v40c11-5 17-13 17-24V9c-7 0-12-1-17-5z', 'M24 4v40C13 39 7 31 7 20V9c7 0 12-1 17-5z'],
    'Vela': ['M24 3c5 6 6 8 6 11a6 6 0 0 1-12 0c0-3 1-5 6-11z', 'M17 22h14v18H17zM10 40h28v4H10z'],
    'Montaña': ['M31 20l15 22H37L25.5 21zM38 5a5 5 0 1 1 0 10a5 5 0 0 1 0-10z', 'M18 12L2 42h32z'],
    'Barco': ['M22 10v19H8z', 'M5 32h38l-6 11H11zM26 4v25h15z'],
    'Brújula': ['M15 33l6-12 6 6z', 'M24 4a20 20 0 1 0 0 40a20 20 0 0 0 0-40zM24 8a16 16 0 1 1 0 32a16 16 0 0 1 0-32zM33 15l-6 12-6-6z'],
    'Hoja': ['M4 44L26 22l2 2L7 46z', 'M10 36C4 18 20 6 42 6c1 22-12 36-29 32l15-14-2-2z'],
    'Planeta': ['M5.8 34.5A21 6.5 -30 1 0 42.2 13.5A21 6.5 -30 1 0 5.8 34.5zM9.3 32.5A17 3.8 -30 1 1 38.7 15.5A17 3.8 -30 1 1 9.3 32.5z', 'M24 12a12 12 0 1 0 0 24a12 12 0 0 0 0-24z'],
    'Cohete': ['M13 24l-6 8v7l6-4zM35 24l6 8v7l-6-4zM20 36h8l-4 10z', 'M24 3c7 6 9 14 9 21v9H15v-9c0-7 2-15 9-21zM24 15a4 4 0 1 0 0 8a4 4 0 0 0 0-8z'],
    'Ojo': ['M24 19a5 5 0 1 1 0 10a5 5 0 0 1 0-10z', 'M24 10C13 10 6 18 3 24c3 6 10 14 21 14s18-8 21-14c-3-6-10-14-21-14zM24 15a9 9 0 1 1 0 18a9 9 0 0 1 0-18z'],
    'Reloj': ['M14 12h20c0 6-5 9-10 12-5-3-10-6-10-12z', 'M10 4h28v5H10zM10 39h28v5H10zM14 36c0-6 5-9 10-12 5 3 10 6 10 12z'],
    'Corazón': ['M24 43C38 32 44 25 44 16.5 44 10 39 6 33.5 6 29 6 26 8.5 24 12z', 'M24 43C10 32 4 25 4 16.5 4 10 9 6 14.5 6 19 6 22 8.5 24 12z'],
    'Carta': ['M4 10h40v28H4z', 'M4 10h40L24 27zM4 16l12 10L4 38zM44 16v22L32 26z'],
    'Flor': ['M24 4a6 6 0 1 1 0 12a6 6 0 0 1 0-12zM33.5 11a6 6 0 1 1 0 12a6 6 0 0 1 0-12zM30 22a6 6 0 1 1 0 12a6 6 0 0 1 0-12zM18 22a6 6 0 1 1 0 12a6 6 0 0 1 0-12zM14.5 11a6 6 0 1 1 0 12a6 6 0 0 1 0-12z', 'M24 15a5 5 0 1 1 0 10a5 5 0 0 1 0-10zM22.5 32h3v13h-3zM25.5 40c2-5 6-6 10-6-1 5-5 8-10 8z'],
    'Pluma': ['M11 34L5 44l3 1.5L17 31z', 'M42 5C22 6 12 18 11 34l4-4c10 0 14-3 17-8h-5l8-4c4-5 6-9 7-13z']
  };
  const COLORS = [['#FFD712', 'Amarillo'], ['#FF8A65', 'Coral'], ['#C792EA', 'Lila'], ['#5BD68A', 'Verde'], ['#F06292', 'Rosa'], ['#6CB6FF', 'Azul'], ['#4DD0E1', 'Turquesa'], ['#B3B3B3', 'Gris']];
  const BY_GENRE = { Suspenso: 'Lupa', Misterio: 'Llave', 'Fantasía': 'Castillo', 'Ciencia ficción': 'Planeta', Romance: 'Corazón', Terror: 'Fantasma', 'Histórica': 'Escudo', Juvenil: 'Cohete', 'No ficción': 'Hoja' };
  const iconOf = (p) => (Object.hasOwn(ICONS, p.icon) ? p.icon : BY_GENRE[p.genre] || 'Pluma');
  const colorOf = (p) => (COLORS.some((c) => c[0] === p.color) ? p.color : COLORS[0][0]);
  const draw = (name) => {
    const svg = h('svg:svg', { class: 'story-svg', viewBox: '0 0 48 48', fill: 'currentColor', 'aria-hidden': 'true', focusable: 'false' });
    svg.append(h('svg:path', { d: ICONS[name][0], opacity: '.45' }), h('svg:path', { d: ICONS[name][1], 'fill-rule': 'evenodd' }));
    return svg;
  };
  G.storyTile = (p, cls) => h('span', { class: 'story-tile' + (cls ? ' ' + cls : ''), style: { color: colorOf(p) } }, draw(iconOf(p)));

  // Elegir icono y color. Devuelve el proyecto actualizado, o null si se cancela.
  G.storyIconDialog = function storyIconDialog(p) {
    const cur = { name: p.name, icon: iconOf(p), color: colorOf(p) };
    const prev = h('div', { class: 'si-prev' });
    const icons = h('div', { class: 'si-grid', role: 'group', 'aria-label': 'Icono' }, Object.keys(ICONS).map((n) => h('button', { class: 'si-btn', type: 'button', 'data-v': n, title: n, 'aria-label': n, onclick: () => { cur.icon = n; sync(); } }, draw(n))));
    const colors = h('div', { class: 'si-colors', role: 'group', 'aria-label': 'Color' }, COLORS.map(([c, n]) => h('button', { class: 'si-color', type: 'button', 'data-v': c, title: n, 'aria-label': n, style: { background: c }, onclick: () => { cur.color = c; sync(); } })));
    function sync() {
      G.clear(prev); prev.append(G.storyTile(cur, 'big'), h('div', { class: 'strong ellip' }, p.name));
      for (const [box, v] of [[icons, cur.icon], [colors, cur.color]]) for (const b of box.children) { const on = b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    }
    sync();
    return G.modal({
      title: 'Icono de la historia', width: 600,
      body: h('div', { class: 'si' }, prev, h('div', { class: 'col gap-16 grow' }, icons, colors)),
      actions: [{ label: 'Cancelar', value: null }, { label: 'Guardar', primary: true, keepOpen: true, onClick: async (api) => {
        api.setBusy(true);
        try { api.close((await G.call('project:update', { id: p.id, patch: { icon: cur.icon, color: cur.color } })).project); } catch (e) { api.setBusy(false); G.toast(e.message, { kind: 'err' }); }
        return false;
      } }],
    });
  };
})();
