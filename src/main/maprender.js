'use strict';
// Dibuja un mapa de ideas como SVG vectorial (para el PDF). Misma lógica que la vista del mapa:
// nodos de perfil (con el color de su tipo) y notas, conexiones manuales y las que salen de las
// relaciones de la biblia (líneas punteadas).
const esc = require('../shared/docmodel').esc;

const Geo = require('../shared/mapgeom');
const PAD = 44;
const FONT = "'Segoe UI',Arial,sans-serif";
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const color = (c, def) => (typeof c === 'string' && COLOR_RE.test(c) ? c : def);
// Solo se incrustan fotos con esta forma exacta: el texto va directo a un atributo.
const PHOTO_RE = /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const clipText = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

// Parte un título en hasta dos líneas de `max` caracteres, cortando en espacios cuando se puede.
function wrapTitle(text, max) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return [t];
  let cut = t.lastIndexOf(' ', max);
  if (cut < 8) cut = max;
  const a = t.slice(0, cut).trim();
  const b = t.slice(cut).trim();
  return [a, clipText(b, max)];
}

function mapToSvg(map, bible) {
  const profiles = new Map(((bible && bible.profiles) || []).map((p) => [p.id, p]));
  const types = new Map(((bible && bible.types) || []).map((t) => [t.id, t]));
  const raw = map && typeof map === 'object' ? map : {};
  const nodes = (Array.isArray(raw.nodes) ? raw.nodes : [])
    .filter((n) => n && n.id && Number.isFinite(n.x) && Number.isFinite(n.y))
    .filter((n) => n.kind !== 'profile' || profiles.has(n.profileId));
  if (!nodes.length) return null;
  const byId = new Map(nodes.map((n) => [n.id, n]));

  const info = (n) => {
    const p = n.kind === 'profile' ? profiles.get(n.profileId) : null;
    const t = p ? types.get(p.typeId) : null;
    return {
      title: p ? (String(p.name || '').trim() || 'Sin nombre') : (String(n.title || '').trim() || 'Nota sin título'),
      sub: p ? (t ? t.name : '') : 'Nota',
      color: p ? color(t && t.color, '#FFD712') : color(n.color, '#FFD712'),
      typeId: t ? t.id : null,
      photo: (() => { const f = p && t && (t.fields || []).find((x) => x.kind === 'image' && p.values && PHOTO_RE.test(p.values[x.id])); return f ? p.values[f.id] : null; })(),
    };
  };

  // Conexiones: manuales + las que salen de campos de relación de la biblia.
  const edges = (Array.isArray(raw.edges) ? raw.edges : [])
    .filter((e) => e && byId.has(e.from) && byId.has(e.to) && e.from !== e.to)
    .map((e) => ({ from: e.from, to: e.to, label: String(e.label || '').slice(0, 60), auto: false }));
  const onMap = new Map(nodes.filter((n) => n.kind === 'profile').map((n) => [n.profileId, n]));
  const seen = new Set();
  for (const n of onMap.values()) {
    const p = profiles.get(n.profileId), t = types.get(p.typeId);
    if (!t) continue;
    for (const f of t.fields || []) {
      if (f.kind !== 'relation') continue;
      for (const id of Array.isArray(p.values && p.values[f.id]) ? p.values[f.id] : []) {
        const o = onMap.get(id);
        if (!o || o === n) continue;
        const key = [n.id, o.id].sort().join('|') + '|' + f.label;
        if (seen.has(key)) continue;
        seen.add(key);
        edges.push({ from: n.id, to: o.id, label: String(f.label || ''), auto: true });
      }
    }
  }

  const groups = Geo.cleanGroups(raw.groups);
  const boxes = nodes.map((n) => Object.assign({ x: n.x, y: n.y }, Geo.dims(n))).concat(groups);
  const minX = Math.min(...boxes.map((r) => r.x)) - PAD, minY = Math.min(...boxes.map((r) => r.y)) - PAD;
  const maxX = Math.max(...boxes.map((r) => r.x + r.w)) + PAD, maxY = Math.max(...boxes.map((r) => r.y + r.h)) + PAD;
  const W = Math.max(200, Math.round(maxX - minX)), H = Math.max(120, Math.round(maxY - minY));

  let g = '';
  const labels = [];
  for (const q of groups) {
    const c = color(q.color, '#FFD712');
    g += `<rect x="${q.x}" y="${q.y}" width="${q.w}" height="${q.h}" rx="14" fill="${c}" fill-opacity=".08" stroke="${c}" stroke-width="1.5"/>` +
      `<text x="${q.x + 14}" y="${q.y + 22}" font-size="13" font-weight="600" fill="#333" font-family="${FONT}">${esc(clipText(String(q.title || '').trim() || 'Grupo sin título', Math.max(8, Math.floor(q.w / 8))))}</text>`;
  }
  const pairs = new Map();
  for (const e of edges) { const k = [e.from, e.to].sort().join('|'); if (!pairs.has(k)) pairs.set(k, []); pairs.get(k).push(e); }
  for (const list of pairs.values()) list.forEach((e, i) => {
    const r = Geo.route(byId.get(e.from), byId.get(e.to), (i - (list.length - 1) / 2) * 18);
    const ink = e.auto ? '#9A9A9A' : '#555', [x2, y2] = r.end, L = 9, sp = 0.45;
    const tip = [r.angle - sp, r.angle + sp].map((a) => `L${(x2 - L * Math.cos(a)).toFixed(1)} ${(y2 - L * Math.sin(a)).toFixed(1)}`).join(' ');
    g += `<path d="${r.d}" fill="none" stroke="${ink}" stroke-width="1.6"${e.auto ? ' stroke-dasharray="6 4"' : ''}/><path d="M${x2.toFixed(1)} ${y2.toFixed(1)} ${tip} Z" fill="${ink}"/>`;
    if (e.label) labels.push({ x: r.mid[0], y: r.mid[1], text: clipText(e.label, 28) });
  });

  nodes.forEach((n, k) => {
    const i = info(n), d = Geo.dims(n), small = n.size === 's', big = n.size === 'l';
    const pic = i.photo ? (big ? 68 : small ? 28 : 38) : 0, tx = n.x + 18 + (pic ? pic + 8 : 0), fs = big ? 15 : small ? 11.5 : 13;
    const lines = wrapTitle(i.title, Math.max(8, Math.floor((n.x + d.w - tx - 6) / (fs * 0.55)))).slice(0, small ? 1 : 2);
    const lh = fs + 2, sub = small ? '' : i.sub, block = lines.length * lh + (sub ? 13 : 0), top = n.y + (d.h - block) / 2;
    const py = n.y + (d.h - pic) / 2;
    g += `<g><title>${esc(i.title)}</title>` +
      `<rect x="${n.x}" y="${n.y}" width="${d.w}" height="${d.h}" rx="10" fill="#fff" stroke="${i.color}" stroke-width="2"/>` +
      `<rect x="${n.x}" y="${n.y}" width="8" height="${d.h}" rx="4" fill="${i.color}"/>` +
      (pic ? `<clipPath id="ph${k}"><rect x="${n.x + 16}" y="${py}" width="${pic}" height="${pic}" rx="${big ? 8 : pic / 2}"/></clipPath><image href="${i.photo}" x="${n.x + 16}" y="${py}" width="${pic}" height="${pic}" preserveAspectRatio="xMidYMid slice" clip-path="url(#ph${k})"/>` : '') +
      lines.map((l, j) => `<text x="${tx}" y="${(top + fs + j * lh).toFixed(1)}" font-size="${fs}" font-weight="600" fill="#111" font-family="${FONT}">${esc(l)}</text>`).join('') +
      (sub ? `<text x="${tx}" y="${(top + lines.length * lh + 10).toFixed(1)}" font-size="10.5" fill="#666" font-family="${FONT}">${esc(clipText(sub, 26))}</text>` : '') +
      '</g>';
  });
  // Etiquetas al final para que queden sobre las líneas.
  for (const l of labels) {
    const w = Math.round(l.text.length * 6.1 + 12);
    g += `<rect x="${(l.x - w / 2).toFixed(1)}" y="${(l.y - 9).toFixed(1)}" width="${w}" height="17" rx="5" fill="#fff" stroke="#CFCFCF"/>` +
      `<text x="${l.x.toFixed(1)}" y="${(l.y + 3.5).toFixed(1)}" font-size="10.5" text-anchor="middle" fill="#333" font-family="${FONT}">${esc(l.text)}</text>`;
  }

  const legend = [];
  const seenT = new Set();
  for (const n of nodes) { const i = info(n); const key = i.typeId || (n.kind === 'note' ? 'note' : null); if (key && !seenT.has(key)) { seenT.add(key); legend.push({ name: i.sub || 'Nota', color: i.color }); } }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${Math.round(minX)} ${Math.round(minY)} ${W} ${H}" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" role="img">${g}</svg>`;
  return { svg, legend, nodes: nodes.length, edges: edges.length, width: W, height: H };
}

module.exports = { mapToSvg };
