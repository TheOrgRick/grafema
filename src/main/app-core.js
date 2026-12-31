'use strict';
// Lógica de la aplicación sin dependencias de Electron (se inyectan diálogos, PDF y shell).
// Cada handler devuelve un objeto; el envoltorio lo convierte en { ok:true, ... } o { ok:false, code, message }.
const fs = require('fs');
const path = require('path');
const S = require('./store');
const { AppError } = require('./errors');
const DocModel = require('../shared/docmodel');
const { buildDocx, parseDocx } = require('./docx');
const Exporter = require('./exporter');
const Templates = require('../shared/templates');
const ProjectFile = require('./projectfile');
const Typography = require('../shared/typography');
const Goals = require('../shared/goals');
const { mergeBibles, newest, repeated } = require('./saga');
const { createHistory } = require('./history');
const { buildEpub, coverImage } = require('./epub');
const TextSearch = require('../shared/textsearch');
const Reader = require('./reader');

const MAX_DOCX_BYTES = 60 * 1024 * 1024;
const MAX_JSON_BYTES = 40 * 1024 * 1024;
const THEMES = ['dark', 'light', 'system'];
const MATERIALS = ['mica', 'acrylic', 'none'];
const PAPERS = ['auto', 'light', 'dark'];
const SPELL_LANGS = ['es-MX', 'es-ES', 'es-419', 'es', 'en-US', 'en-GB', 'fr', 'pt-BR', 'it', 'de'];

function defaultConfig() {
  return {
    theme: 'dark', material: 'mica', paper: 'auto', navCollapsed: false, animations: true, pageView: true,   // hojas separadas; false = texto continuo
    window: { width: 1280, height: 800 },
    backupDir: '',
    spell: ['es-MX', 'en-US'],
    typing: Object.assign({}, Typography.DEFAULTS),
    voice: { name: '', rate: 1 },
    mentions: true,
    author: '',
    defaults: Object.assign({}, DocModel.DEFAULT_DEFAULTS),
  };
}
function sanitizeConfig(raw) {
  const d = defaultConfig();
  const r = raw && typeof raw === 'object' ? raw : {};
  const num = (v, min, max, def) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : def);
  return {
    theme: THEMES.includes(r.theme) ? r.theme : d.theme,
    material: MATERIALS.includes(r.material) ? r.material : d.material,
    paper: PAPERS.includes(r.paper) ? r.paper : d.paper,
    navCollapsed: typeof r.navCollapsed === 'boolean' ? r.navCollapsed : d.navCollapsed,
    animations: typeof r.animations === 'boolean' ? r.animations : d.animations,
    pageView: typeof r.pageView === 'boolean' ? r.pageView : d.pageView,
    window: {
      width: num(r.window && r.window.width, 640, 7680, d.window.width),
      height: num(r.window && r.window.height, 480, 4320, d.window.height),
    },
    backupDir: typeof r.backupDir === 'string' && path.isAbsolute(r.backupDir) ? r.backupDir : '',
    spell: Array.isArray(r.spell) ? [...new Set(r.spell.filter((l) => SPELL_LANGS.includes(l)))].slice(0, 4) : d.spell,
    typing: ((t) => ({ dash: typeof t.dash === 'boolean' ? t.dash : d.typing.dash, dots: typeof t.dots === 'boolean' ? t.dots : d.typing.dots, quotes: ['latin', 'english', 'off'].includes(t.quotes) ? t.quotes : d.typing.quotes }))(r.typing || {}),
    mentions: r.mentions !== false,
    voice: ((v) => ({ name: typeof v.name === 'string' ? v.name.slice(0, 200) : '', rate: Number.isFinite(v.rate) ? Math.min(2, Math.max(0.5, v.rate)) : 1 }))(r.voice || {}),
    defaults: DocModel.sanitizeDefaults(r.defaults || d.defaults),
    author: typeof r.author === 'string' ? r.author.replace(/[\u0000-\u001F\u007F<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) : '',
  };
}

const clip = (v, max, def) => (typeof v === 'string' ? v.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : def);
const nowIso = () => new Date().toISOString();

function createCore(opts) {
  const dataDir = opts.dataDir;
  const deps = Object.assign({
    dialog: { open: async () => null, save: async () => null },
    printPdf: null,
    shell: { showItem() {}, openPath: async () => '' },
    getFonts: async () => [],
    appVersion: '1.2.0',
    platform: process.platform,
  }, opts.deps || {});
  S.ensureDir(dataDir);
  const configFile = path.join(dataDir, 'config.json');
  const projectsDir = path.join(dataDir, 'proyectos');
  let lastExported = null;
  let lastBackup = { at: null, error: '' };
  const history = createHistory({ projectsDir, trashDir: path.join(dataDir, 'papelera') });
  let held = null; // archivo ya validado que espera la decisión de la persona: { token, buf }

  // ---------- utilidades ----------
  const projectsRoot = () => projectsDir;
  const authorName = () => getConfig().author || '';
  const projDir = (pid) => {
    if (!S.isId(pid)) throw new AppError('BAD_ID', 'Proyecto no válido.');
    return path.join(projectsRoot(), pid);
  };
  const chapterFile = (pid, cid) => {
    if (!S.isId(cid)) throw new AppError('BAD_ID', 'Capítulo no válido.');
    return path.join(projDir(pid), 'chapters', cid + '.docx');
  };

  function normalizeProject(p) {
    const chapters = (Array.isArray(p.chapters) ? p.chapters : [])
      .filter((c) => c && S.isId(c.id))
      .map((c) => ({ id: c.id, title: clip(c.title, 120, 'Sin título') || 'Sin título', words: Number.isFinite(c.words) ? c.words : 0, updated: c.updated || null }));
    return {
      id: p.id,
      name: clip(p.name, 80, 'Proyecto') || 'Proyecto',
      author: clip(p.author, 80, ''),
      genre: clip(p.genre, 40, ''),
      description: clip(p.description, 500, ''),
      icon: clip(p.icon, 20, ''),
      color: /^#[0-9A-F]{6}$/.test(p.color) ? p.color : '',
      created: p.created || nowIso(),
      updated: p.updated || nowIso(),
      chapters,
      page: DocModel.sanitizePage(p.page),
      defaults: DocModel.sanitizeDefaults(p.defaults),
      export: p.export && typeof p.export === 'object' && JSON.stringify(p.export).length < 10000 ? p.export : {},
      lastChapter: S.isId(p.lastChapter) ? p.lastChapter : null,
      lastMap: S.isId(p.lastMap) ? p.lastMap : null,
      saga: p.saga && S.isId(p.saga.id) ? { id: p.saga.id, name: clip(p.saga.name, 80, 'Saga') || 'Saga' } : null,
      origin: S.isId(p.origin) ? p.origin : null, // id del proyecto del que se importó: reconoce el mismo proyecto entre equipos
    };
  }
  function readProject(pid) {
    const { value } = S.readJson(path.join(projDir(pid), 'project.json'), null);
    if (!value || value.id !== pid) throw new AppError('NO_PROJECT', 'No se encontró el proyecto. Puede haberse movido o eliminado.');
    return normalizeProject(value);
  }
  function writeProject(p, touch) {
    if (touch !== false) p.updated = nowIso();
    S.writeAtomic(path.join(projDir(p.id), 'project.json'), JSON.stringify(p, null, 1), { backup: true });
    return p;
  }
  const totalWords = (p) => p.chapters.reduce((n, c) => n + (c.words || 0), 0);

  function writeChapterDocx(p, cid, model, title) {
    const buf = buildDocx(model, { title, author: p.author || authorName(), page: p.page });
    S.writeAtomic(chapterFile(p.id, cid), buf, { backup: true });
  }
  function readChapterModel(p, cid) {
    const file = chapterFile(p.id, cid);
    const attempt = (f) => parseDocx(fs.readFileSync(f)).model;
    if (!fs.existsSync(file)) {
      const model = DocModel.emptyModel(p.defaults);
      return { model, warnings: ['No se encontró el archivo de este capítulo; se creó uno vacío.'] };
    }
    try { return { model: attempt(file), warnings: [] }; } catch (e) {
      if (fs.existsSync(file + '.bak')) {
        try { return { model: attempt(file + '.bak'), warnings: ['El archivo del capítulo estaba dañado; se recuperó la copia de seguridad anterior.'] }; } catch (_) { /* cae al error */ }
      }
      throw new AppError('DOCX_BROKEN', 'No se pudo leer el archivo del capítulo: ' + e.message);
    }
  }
  function addChapter(p, title, model) {
    const id = S.newId();
    const m = DocModel.sanitizeModel(model || DocModel.emptyModel(p.defaults));
    const t = clip(title, 120, '') || `Capítulo ${p.chapters.length + 1}`;
    S.ensureDir(path.join(projDir(p.id), 'chapters'));
    writeChapterDocx(p, id, m, t);
    const ch = { id, title: t, words: DocModel.countWords(m), updated: nowIso() };
    p.chapters.push(ch);
    return ch;
  }

  function loadChaptersWithModels(p, only) {
    const out = [];
    for (const c of p.chapters) {
      if (only && !only.includes(c.id)) continue;
      let model;
      try { model = readChapterModel(p, c.id).model; } catch (_) { model = DocModel.emptyModel(p.defaults); }
      out.push({ id: c.id, title: c.title, model });
    }
    return out;
  }

  // ---------- biblia (compartida entre los libros de una saga) ----------
  const bibleFile = (pid) => path.join(projDir(pid), 'bible.json');
  function sagaBooks(sagaId) {
    if (!sagaId || !fs.existsSync(projectsRoot())) return [];
    const out = [];
    for (const id of fs.readdirSync(projectsRoot())) { if (!S.isId(id)) continue; try { const p = readProject(id); if (p.saga && p.saga.id === sagaId) out.push(p); } catch (_) { /* proyecto dañado: se omite */ } }
    return out;
  }
  const bookIds = (p) => [p.id, ...(p.saga ? sagaBooks(p.saga.id).map((b) => b.id).filter((id) => id !== p.id) : [])];
  const readBible = (pid) => newest(bookIds(readProject(pid)).map((id) => S.readJson(bibleFile(id), null).value));
  function writeBible(ids, data, shared) {
    if (!shared) return S.writeAtomic(bibleFile(ids[0]), sizeCheckJson(data, 'la biblia'), { backup: true });
    const rev = Math.max(0, ...ids.map((id) => (S.readJson(bibleFile(id), null).value || {}).rev || 0)) + 1;
    const json = sizeCheckJson(Object.assign({}, data, { rev }), 'la biblia');
    for (const id of ids) S.writeAtomic(bibleFile(id), json, { backup: true });
  }

  // Biblia y mapas que el exportador necesita (solo se leen si se pidieron).
  function exportExtra(p, options) {
    const o = options || {};
    const extra = { bible: null, maps: [] };
    if (o.bible || o.maps) extra.bible = readBible(p.id);
    if (o.maps) {
      for (const m of listMaps(p.id)) extra.maps.push({ id: m.id, name: m.name, data: readMapFile(p.id, m.id) });
    }
    return extra;
  }

  function sizeCheckJson(data, what) {
    let s;
    try { s = JSON.stringify(data); } catch (_) { throw new AppError('BAD_DATA', `Los datos de ${what} no son válidos.`); }
    if (s.length > MAX_JSON_BYTES) throw new AppError('TOO_BIG', `Los datos de ${what} son demasiado grandes.`);
    return s;
  }

  const extraFile = (pid, part) => {
    if (!ProjectFile.EXTRA_PARTS.includes(part)) throw new AppError('BAD_ID', 'Sección no válida.');
    return path.join(projDir(pid), 'extra', part + '.json');
  };

  // Suma lo escrito al día de hoy. Solo cuenta lo que pasa por el editor, no lo importado ni lo restaurado.
  function addProgress(pid, delta) {
    const file = extraFile(pid, 'progress'), k = Goals.key(new Date());
    try {
      const v = S.readJson(file, null).value, days = v && v.days && typeof v.days === 'object' ? v.days : {};
      if (!delta) return days[k] || 0;
      days[k] = (days[k] || 0) + delta;
      S.ensureDir(path.dirname(file)); S.writeAtomic(file, JSON.stringify({ days }), { backup: true });
      return days[k];
    } catch (e) { if (opts.log) opts.log('progress', e); return 0; } // el texto ya está guardado; el conteo no debe dar error
  }

  const safeFileName = (n, fallback) => (String(n || '').replace(/[\\/:*?"<>|\u0000-\u001F]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 100) || fallback);

  // ---------- mapas (varios por proyecto: maps/<id>.json) ----------
  const mapsDir = (pid) => path.join(projDir(pid), 'maps');
  const mapFile = (pid, mid) => {
    if (!S.isId(mid)) throw new AppError('BAD_ID', 'Mapa no válido.');
    return path.join(mapsDir(pid), mid + '.json');
  };
  const mapIds = (pid) => {
    const dir = mapsDir(pid);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter((f) => /\.json$/.test(f) && S.isId(f.slice(0, -5))).map((f) => f.slice(0, -5));
  };
  const cleanMap = (data, extra) => {
    const d = data && typeof data === 'object' ? data : {};
    return Object.assign({
      version: 1,
      nodes: Array.isArray(d.nodes) ? d.nodes : [], edges: Array.isArray(d.edges) ? d.edges : [], groups: Array.isArray(d.groups) ? d.groups : [],
      view: d.view && typeof d.view === 'object' ? d.view : undefined,
    }, extra);
  };
  const readMapFile = (pid, mid) => {
    const v = S.readJson(mapFile(pid, mid), null).value;
    return v && typeof v === 'object' ? v : null;
  };
  // Garantiza que haya al menos un mapa. Si existe el map.json de versiones anteriores, lo convierte en "Mapa 1"
  // (el original se conserva como map.json.migrado).
  function ensureMaps(pid) {
    if (mapIds(pid).length) return;
    S.ensureDir(mapsDir(pid));
    const legacy = path.join(projDir(pid), 'map.json');
    const old = S.readJson(legacy, null).value;
    const id = S.newId();
    S.writeAtomic(mapFile(pid, id), JSON.stringify(cleanMap(old, { name: 'Mapa 1', order: 1, created: nowIso() })), { backup: true });
    if (fs.existsSync(legacy)) { try { fs.renameSync(legacy, legacy + '.migrado'); } catch (_) { /* se deja donde está */ } }
  }
  function listMaps(pid) {
    ensureMaps(pid);
    return mapIds(pid).map((id) => {
      const m = readMapFile(pid, id) || {};
      return { id, name: clip(m.name, 60, 'Mapa') || 'Mapa', order: Number.isFinite(m.order) ? m.order : 0, created: m.created || '', nodes: Array.isArray(m.nodes) ? m.nodes.length : 0, links: Array.isArray(m.edges) ? m.edges.length : 0 };
    }).sort((a, b) => (a.order - b.order) || String(a.created).localeCompare(String(b.created)));
  }
  function pickMap(pid, mid) {
    const all = listMaps(pid);
    if (mid !== undefined && mid !== null) {
      if (!all.some((m) => m.id === mid)) throw new AppError('NO_MAP', 'No se encontró ese mapa. Puede haberse eliminado.');
      return mid;
    }
    const last = S.readJson(path.join(projDir(pid), 'project.json'), null).value;
    return all.some((m) => m.id === (last && last.lastMap)) ? last.lastMap : all[0].id;
  }

  // ---------- archivo de proyecto (.grafema) ----------
  const lineage = (p) => p.origin || p.id;
  // Datos para comparar versiones. La fecha sale de los capítulos porque `updated` del proyecto cambia al importar.
  const brief = (p) => ({ name: p.name, chapters: p.chapters.length, words: totalWords(p), edited: p.chapters.map((c) => String(c.updated || '')).sort().pop() || null });
  function findSameProject(origin) {
    if (!origin || !fs.existsSync(projectsRoot())) return null;
    const same = [];
    for (const id of fs.readdirSync(projectsRoot())) {
      if (!S.isId(id)) continue;
      try { const p = readProject(id); if (lineage(p) === origin) same.push(p); } catch (_) { /* proyecto dañado: se omite */ }
    }
    return same.sort((a, b) => String(b.updated).localeCompare(String(a.updated)))[0] || null;
  }
  // Si el proyecto ya está en este equipo no importa nada todavía: devuelve ambos resúmenes y espera a project:importCopy.
  function importProjectBuffer(buf, asCopy) {
    const u = ProjectFile.unpack(buf);
    const manifestId = u.manifest.project && u.manifest.project.id;
    const origin = [u.project.origin, manifestId].find(S.isId) || null;
    const mine = findSameProject(origin);
    if (mine && !asCopy) {
      held = { token: S.newId(), buf };
      return { token: held.token, exists: Object.assign({ id: mine.id }, brief(mine)), file: brief(normalizeProject(u.project)) };
    }
    const id = S.newId();
    const p = normalizeProject(Object.assign({}, u.project, { id, origin, saga: null })); // la saga vive en este equipo; el archivo trae su copia de la biblia
    const warnings = u.warnings.slice();
    // Siempre se crea un proyecto nuevo: importar nunca pisa ni mezcla proyectos existentes.
    if (mine) p.name = clip(p.name + ' (importado)', 80, p.name);
    if (!p.author) p.author = authorName();
    if (!p.chapters.length) throw new AppError('FILE_BROKEN', 'El proyecto del archivo no tiene capítulos.');
    p.lastChapter = p.chapters.some((c) => c.id === p.lastChapter) ? p.lastChapter : p.chapters[0].id;
    p.lastMap = u.maps.has(p.lastMap) ? p.lastMap : null;
    p.created = p.created || nowIso();
    p.updated = nowIso();
    S.ensureDir(projectsRoot());
    const tmp = path.join(projectsRoot(), `.importando-${id}`);
    try {
      S.ensureDir(path.join(tmp, 'chapters'));
      let broken = 0;
      for (const c of p.chapters) {
        const data = u.chapters.get(c.id);
        if (!data) continue;
        try { parseDocx(data); } catch (_) { broken++; }
        S.writeAtomic(path.join(tmp, 'chapters', c.id + '.docx'), data);
      }
      if (broken) warnings.push(broken === 1 ? 'Un capítulo del archivo tiene problemas de formato.' : `${broken} capítulos del archivo tienen problemas de formato.`);
      if (u.bible) {
        if (!Array.isArray(u.bible.types) || !Array.isArray(u.bible.profiles)) warnings.push('La biblia del archivo no es válida y se omitió.');
        else S.writeAtomic(path.join(tmp, 'bible.json'), JSON.stringify(u.bible));
      }
      if (u.extra.size) S.ensureDir(path.join(tmp, 'extra'));
      for (const [part, data] of u.extra) S.writeAtomic(path.join(tmp, 'extra', part + '.json'), data);
      if (u.maps.size) S.ensureDir(path.join(tmp, 'maps'));
      for (const [mid, data] of u.maps) S.writeAtomic(path.join(tmp, 'maps', mid + '.json'), data);
      S.writeAtomic(path.join(tmp, 'project.json'), JSON.stringify(p, null, 1));
      fs.renameSync(tmp, projDir(id));
    } catch (e) { S.rmrf(tmp); throw e; }
    ensureMaps(id);
    return { project: readProject(id), warnings };
  }
  function exportProjectBuffer(pid) {
    const p = readProject(pid);
    const buffer = ProjectFile.pack(projDir(pid), p, deps.appVersion);
    // Se vuelve a leer lo empaquetado: una copia que luego no se pueda abrir debe avisar ahora, no el día que haga falta.
    const { warnings, bible, maps } = ProjectFile.unpack(buffer);
    const profiles = bible && Array.isArray(bible.profiles) ? bible.profiles.length : 0;
    return { project: p, buffer, warnings, summary: { chapters: p.chapters.length, words: totalWords(p), profiles, maps: maps.size } };
  }
  const readFileLimited = (file) => {
    let st;
    try { st = fs.statSync(file); } catch (_) { throw new AppError('FILE_READ', 'No se pudo abrir el archivo. Puede haberse movido o eliminado.'); }
    if (!st.isFile()) throw new AppError('FILE_READ', 'Eso no es un archivo.');
    if (st.size > 400 * 1024 * 1024) throw new AppError('FILE_TOO_BIG', 'El archivo es demasiado grande (máximo 400 MB).');
    return fs.readFileSync(file);
  };

  // ---------- configuración ----------
  function getConfig() {
    const { value } = S.readJson(configFile, null);
    return sanitizeConfig(value);
  }
  function setConfig(patch) {
    const cur = getConfig();
    const p = patch && typeof patch === 'object' ? patch : {};
    const next = sanitizeConfig(Object.assign({}, cur, p, { window: Object.assign({}, cur.window, p.window || {}), defaults: Object.assign({}, cur.defaults, p.defaults || {}) }));
    S.writeAtomic(configFile, JSON.stringify(next, null, 1), { backup: true });
    return next;
  }

  // Respaldo de todos los proyectos en la carpeta elegida. No lanza errores: los deja en `error` para avisar.
  function runBackup() {
    const dir = getConfig().backupDir;
    if (!dir) return lastBackup;
    const list = [], bad = [];
    for (const id of fs.existsSync(projectsRoot()) ? fs.readdirSync(projectsRoot()) : []) {
      if (!S.isId(id)) continue;
      try { list.push({ id, fileName: safeFileName(readProject(id).name, 'proyecto'), pack: () => exportProjectBuffer(id).buffer }); } catch (_) { bad.push(id); }
    }
    try {
      history.backup(dir, list);
      lastBackup = { at: nowIso(), error: bad.length ? 'Hay un proyecto dañado que no se pudo respaldar.' : '' };
    } catch (e) {
      if (opts.log) opts.log('backup', e);
      lastBackup = { at: lastBackup.at, error: e instanceof AppError ? e.message : 'No se pudo escribir el respaldo: ' + e.message };
    }
    return lastBackup;
  }

  // ---------- handlers ----------
  const handlers = {
    // --- aplicación ---
    'app:info': async () => ({ version: deps.appVersion, dataDir, platform: deps.platform, author: authorName(), materialSupported: !!deps.materialSupported }),
    'config:get': async () => ({ config: getConfig() }),
    'config:set': async (patch) => {
      if (patch && typeof patch === 'object') { patch = Object.assign({}, patch); delete patch.backupDir; } // la carpeta de respaldo solo se elige con el cuadro del sistema
      const config = setConfig(patch);
      if (deps.onConfig) { try { deps.onConfig(config); } catch (_) { /* no crítico */ } }
      return { config };
    },
    'fonts:list': async () => ({ fonts: await deps.getFonts() }),
    'shell:openData': async () => { await deps.shell.openPath(dataDir); return {}; },
    'shell:showExport': async () => { if (lastExported) deps.shell.showItem(lastExported); return {}; },

    // --- autor (único dato personal: el nombre que aparece en PDF y .docx) ---
    'author:set': async (d) => {
      const name = String((d && d.name) == null ? '' : d.name).normalize('NFC').replace(/\s+/g, ' ').trim();
      if (!name) throw new AppError('NAME_REQUIRED', 'Escribe el nombre del autor.', 'name');
      if (name.length > 80) throw new AppError('NAME_LONG', 'El nombre admite hasta 80 caracteres.', 'name');
      if (/[\u0000-\u001F\u007F<>]/.test(name)) throw new AppError('NAME_INVALID', 'El nombre contiene caracteres no permitidos.', 'name');
      const config = setConfig({ author: name });
      return { author: config.author, config };
    },

    // --- proyectos ---
    'project:list': async () => {
      const root = projectsRoot();
      const out = [];
      if (fs.existsSync(root)) {
        for (const id of fs.readdirSync(root)) {
          if (!S.isId(id)) continue;
          try {
            const p = readProject(id);
            const bible = S.readJson(path.join(root, id, 'bible.json'), null).value;
            let links = 0;
            const mdir = path.join(root, id, 'maps');
            if (fs.existsSync(mdir)) {
              for (const f of fs.readdirSync(mdir)) {
                if (!/\.json$/.test(f) || !S.isId(f.slice(0, -5))) continue;
                const m = S.readJson(path.join(mdir, f), null).value;
                if (m && Array.isArray(m.edges)) links += m.edges.length;
              }
            } else {
              const old = S.readJson(path.join(root, id, 'map.json'), null).value;
              if (old && Array.isArray(old.edges)) links = old.edges.length;
            }
            out.push({
              id: p.id, name: p.name, author: p.author, genre: p.genre, icon: p.icon, color: p.color, description: p.description, created: p.created, updated: p.updated,
              chapters: p.chapters.length, words: totalWords(p),
              profiles: bible && Array.isArray(bible.profiles) ? bible.profiles.length : 0,
              links, saga: p.saga,
            });
          } catch (_) { /* proyecto dañado: se omite */ }
        }
      }
      out.sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
      return { projects: out };
    },
    'project:create': async (d) => {
      d = d || {};
      const name = clip(d.name, 80, '');
      if (!name) throw new AppError('NAME_REQUIRED', 'Escribe un nombre para el proyecto.', 'name');
      const id = S.newId();
      const cfg = getConfig();
      const tpl = d.template ? Templates.byId(String(d.template)) : null;
      if (d.template && !tpl) throw new AppError('BAD_TEMPLATE', 'Esa plantilla no existe.', 'template');
      const page = Object.assign(DocModel.defaultPage(), tpl && tpl.page ? tpl.page : {});
      const p = normalizeProject({
        id, name, author: clip(d.author, 80, '') || cfg.author, genre: clip(d.genre, 40, '') || (tpl ? tpl.genre : ''), description: clip(d.description, 500, ''),
        created: nowIso(), updated: nowIso(), chapters: [], page, defaults: Object.assign({}, cfg.defaults, tpl && tpl.defaults ? tpl.defaults : {}),
      });
      S.ensureDir(path.join(projDir(id), 'chapters'));
      const chs = tpl ? tpl.chapters : [{ title: 'Capítulo 1', blocks: [] }];
      for (const c of chs) addChapter(p, c.title, DocModel.sanitizeModel({ defaults: p.defaults, blocks: c.blocks.length ? c.blocks : [{ t: 'p', runs: [] }] }));
      p.lastChapter = p.chapters[0].id;
      writeProject(p);
      return { project: p };
    },
    'project:load': async (d) => ({ project: readProject(d && d.id) }),
    'project:update': async (d) => {
      const p = readProject(d && d.id);
      const patch = (d && d.patch) || {};
      if (patch.name !== undefined) { const n = clip(patch.name, 80, ''); if (!n) throw new AppError('NAME_REQUIRED', 'El nombre no puede quedar vacío.', 'name'); p.name = n; }
      if (patch.author !== undefined) p.author = clip(patch.author, 80, '');
      if (patch.genre !== undefined) p.genre = clip(patch.genre, 40, '');
      if (patch.icon !== undefined) p.icon = clip(patch.icon, 20, '');
      if (patch.color !== undefined) p.color = /^#[0-9A-F]{6}$/.test(patch.color) ? patch.color : '';
      if (patch.description !== undefined) p.description = clip(patch.description, 500, '');
      if (patch.page !== undefined) p.page = DocModel.sanitizePage(patch.page);
      if (patch.defaults !== undefined) p.defaults = DocModel.sanitizeDefaults(patch.defaults);
      if (patch.export !== undefined && patch.export && typeof patch.export === 'object' && JSON.stringify(patch.export).length < 10000) p.export = patch.export;
      if (patch.lastChapter !== undefined && p.chapters.some((c) => c.id === patch.lastChapter)) p.lastChapter = patch.lastChapter;
      if (patch.lastMap !== undefined && S.isId(patch.lastMap) && fs.existsSync(mapFile(p.id, patch.lastMap))) p.lastMap = patch.lastMap;
      writeProject(p, !(Object.keys(patch).every((k) => k === 'export' || k === 'lastChapter' || k === 'lastMap' || k === 'icon' || k === 'color')));
      return { project: p };
    },
    'project:delete': async (d) => {
      const dir = projDir(d && d.id);
      if (!fs.existsSync(dir)) throw new AppError('NO_PROJECT', 'El proyecto ya no existe.');
      history.trashProject(d.id);
      return {};
    },

    // --- archivo de proyecto (.grafema): importar y exportar el proyecto completo ---
    'project:exportFile': async (d) => {
      const { project, buffer, warnings, summary } = exportProjectBuffer(d && d.projectId);
      const file = await deps.dialog.save({
        title: 'Guardar copia del proyecto', defaultPath: safeFileName(project.name, 'proyecto') + ProjectFile.EXT,
        filters: [{ name: 'Proyecto de Grafema (*' + ProjectFile.EXT + ')', extensions: ['grafema'] }],
      });
      if (!file) return { canceled: true };
      const out = /\.grafema$/i.test(file) ? file : file + ProjectFile.EXT;
      S.writeAtomic(out, buffer);
      lastExported = out;
      return { path: out, bytes: buffer.length, warnings, summary };
    },
    'project:importFile': async (d) => {
      let file = d && typeof d.path === 'string' ? d.path : null;
      if (file && !/\.grafema$/i.test(file)) throw new AppError('FILE_INVALID', 'Ese archivo no es un proyecto de Grafema (.grafema).');
      if (!file) {
        const picked = await deps.dialog.open({
          title: 'Abrir archivo de proyecto', properties: ['openFile'],
          filters: [{ name: 'Proyecto de Grafema (*' + ProjectFile.EXT + ')', extensions: ['grafema'] }],
        });
        if (!picked || !picked.length) return { canceled: true };
        file = picked[0];
      }
      return importProjectBuffer(readFileLimited(file));
    },
    'project:importCopy': async (d) => {
      if (!held || held.token !== (d && d.token)) throw new AppError('FILE_READ', 'Vuelve a abrir el archivo para agregarlo.');
      const r = importProjectBuffer(held.buf, true);
      held = null;
      return r;
    },

    // --- capítulos ---
    'chapter:create': async (d) => {
      const p = readProject(d && d.projectId);
      const chapter = addChapter(p, d && d.title);
      p.lastChapter = chapter.id;
      writeProject(p);
      return { project: p, chapter };
    },
    'chapter:read': async (d) => {
      const p = readProject(d && d.projectId);
      const ch = p.chapters.find((c) => c.id === (d && d.chapterId));
      if (!ch) throw new AppError('NO_CHAPTER', 'No se encontró el capítulo.');
      const r = readChapterModel(p, ch.id);
      return { title: ch.title, model: r.model, warnings: r.warnings };
    },
    // Texto sin formato de todo el libro, para buscar y contar.
    'chapter:texts': async (d) => {
      const p = readProject(d && d.projectId);
      const text = (id) => { try { return DocModel.plainText(readChapterModel(p, id).model); } catch (_) { return ''; } }; // un capítulo dañado no impide ver los demás
      return { chapters: p.chapters.map((c) => ({ id: c.id, title: c.title, text: text(c.id) })) };
    },
    'book:search': async (d) => {
      const p = readProject(d && d.projectId), out = [];
      for (const c of loadChaptersWithModels(p)) { const r = TextSearch.find(c.model, d); if (r.total) out.push({ id: c.id, title: c.title, total: r.total, hits: r.hits }); }
      return { chapters: out, total: out.reduce((n, c) => n + c.total, 0) };
    },
    // Reemplaza en los capítulos pedidos. Cada uno deja antes una versión en el historial, que sirve para deshacer.
    'book:replace': async (d) => {
      const p = readProject(d && d.projectId), ids = Array.isArray(d.chapterIds) ? d.chapterIds : [], to = typeof d.to === 'string' ? d.to.replace(/[\u0000-\u001F]/g, ' ').slice(0, 500) : '';
      const versions = []; let total = 0;
      for (const ch of p.chapters) {
        if (!ids.includes(ch.id)) continue;
        const model = readChapterModel(p, ch.id).model, n = TextSearch.replace(model, d, to); if (!n) continue;
        const versionId = history.snapshot(p.id, ch.id, chapterFile(p.id, ch.id), ch.words, 'm');
        const clean = DocModel.sanitizeModel(model); writeChapterDocx(p, ch.id, clean, ch.title);
        ch.words = DocModel.countWords(clean); ch.updated = nowIso(); total += n; versions.push({ chapterId: ch.id, versionId }); writeProject(p);
      }
      return { project: readProject(p.id), total, versions };
    },
    'chapter:write': async (d) => {
      const p = readProject(d && d.projectId);
      const ch = p.chapters.find((c) => c.id === (d && d.chapterId));
      if (!ch) throw new AppError('NO_CHAPTER', 'No se encontró el capítulo.');
      sizeCheckJson(d.model, 'el capítulo');
      const model = DocModel.sanitizeModel(d.model);
      try { history.beforeWrite(p.id, ch.id, chapterFile(p.id, ch.id), ch.words, DocModel.countWords(model)); } catch (e) { if (opts.log) opts.log('history', e); } // guardar el texto va primero
      writeChapterDocx(p, ch.id, model, ch.title);
      const before = ch.words || 0;
      ch.words = DocModel.countWords(model);
      ch.updated = nowIso();
      writeProject(p);
      return { words: ch.words, totalWords: totalWords(p), updated: ch.updated, today: addProgress(p.id, ch.words - before) };
    },
    'chapter:rename': async (d) => {
      const p = readProject(d && d.projectId);
      const ch = p.chapters.find((c) => c.id === (d && d.chapterId));
      if (!ch) throw new AppError('NO_CHAPTER', 'No se encontró el capítulo.');
      const t = clip(d.title, 120, '');
      if (!t) throw new AppError('NAME_REQUIRED', 'El título no puede quedar vacío.', 'title');
      ch.title = t;
      writeProject(p);
      return { project: p };
    },
    'chapter:delete': async (d) => {
      const p = readProject(d && d.projectId);
      const i = p.chapters.findIndex((c) => c.id === (d && d.chapterId));
      if (i < 0) throw new AppError('NO_CHAPTER', 'No se encontró el capítulo.');
      const [gone] = p.chapters.splice(i, 1);
      history.trashChapter(p.id, gone, i, chapterFile(p.id, gone.id));
      try { fs.rmSync(chapterFile(p.id, gone.id) + '.bak', { force: true }); } catch (_) { /* noop */ }
      if (!p.chapters.length) addChapter(p, 'Capítulo 1');
      if (p.lastChapter === gone.id || !p.chapters.some((c) => c.id === p.lastChapter)) p.lastChapter = p.chapters[Math.min(i, p.chapters.length - 1)].id;
      writeProject(p);
      return { project: p };
    },
    'chapter:reorder': async (d) => {
      const p = readProject(d && d.projectId);
      const order = Array.isArray(d && d.order) ? d.order : [];
      const byId = new Map(p.chapters.map((c) => [c.id, c]));
      const next = [];
      for (const id of order) if (byId.has(id)) { next.push(byId.get(id)); byId.delete(id); }
      for (const c of byId.values()) next.push(c); // los que faltaron conservan su lugar al final
      p.chapters = next;
      writeProject(p);
      return { project: p };
    },
    'chapter:importDocx': async (d) => {
      const p = readProject(d && d.projectId);
      const files = await deps.dialog.open({
        title: 'Importar documentos de Word', properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Documentos de Word (*.docx)', extensions: ['docx'] }],
      });
      if (!files || !files.length) return { canceled: true, project: p, imported: [], issues: [] };
      const imported = [], issues = [];
      for (const f of files) {
        const name = path.basename(f).replace(/\.docx$/i, '');
        try {
          const st = fs.statSync(f);
          if (st.size > MAX_DOCX_BYTES) throw new Error('El archivo es demasiado grande (máximo 60 MB).');
          const r = parseDocx(fs.readFileSync(f));
          const model = DocModel.rebase(r.model, p.defaults);
          const ch = addChapter(p, (r.meta.title && r.meta.title.trim()) || name, model);
          imported.push({ id: ch.id, title: ch.title });
          if (r.warnings.length) issues.push({ file: name, messages: r.warnings, level: 'warn' });
        } catch (e) {
          issues.push({ file: name, messages: [e.message || 'No se pudo importar.'], level: 'error' });
        }
      }
      if (imported.length) { p.lastChapter = imported[imported.length - 1].id; writeProject(p); }
      return { project: p, imported, issues };
    },
    'chapter:exportDocx': async (d) => {
      const p = readProject(d && d.projectId);
      const ch = p.chapters.find((c) => c.id === (d && d.chapterId));
      if (!ch) throw new AppError('NO_CHAPTER', 'No se encontró el capítulo.');
      const model = d.model ? DocModel.sanitizeModel(d.model) : readChapterModel(p, ch.id).model;
      const file = await deps.dialog.save({
        title: 'Guardar capítulo como .docx', defaultPath: safeFileName(ch.title, 'capitulo') + '.docx',
        filters: [{ name: 'Documento de Word (*.docx)', extensions: ['docx'] }],
      });
      if (!file) return { canceled: true };
      const out = /\.docx$/i.test(file) ? file : file + '.docx';
      S.writeAtomic(out, buildDocx(model, { title: ch.title, author: p.author, page: p.page, hf: Object.assign(DocModel.pageHf(p.page), { title: p.name, author: p.author || authorName(), chapter: ch.title }) }));
      lastExported = out;
      return { path: out };
    },

    // --- historial, papelera y respaldo ---
    'history:list': async (d) => {
      const p = readProject(d && d.projectId);
      return { chapters: p.chapters.map((c) => ({ id: c.id, title: c.title, words: c.words, updated: c.updated, versions: history.versions(p.id, c.id) })), trash: history.trashedChapters(p.id) };
    },
    'history:read': async (d) => {
      const p = readProject(d && d.projectId);
      return { model: parseDocx(fs.readFileSync(history.versionFile(p.id, d.chapterId, d.versionId))).model };
    },
    'history:save': async (d) => {
      const p = readProject(d && d.projectId);
      const ch = p.chapters.find((c) => c.id === (d && d.chapterId));
      if (!ch) throw new AppError('NO_CHAPTER', 'No se encontró el capítulo.');
      const id = history.snapshot(p.id, ch.id, chapterFile(p.id, ch.id), ch.words, 'm');
      if (!id) throw new AppError('NO_CHAPTER', 'No se encontró el archivo del capítulo.');
      return { versionId: id };
    },
    'history:restore': async (d) => {
      const p = readProject(d && d.projectId);
      const ch = p.chapters.find((c) => c.id === (d && d.chapterId));
      if (!ch) throw new AppError('NO_CHAPTER', 'No se encontró el capítulo.');
      const data = fs.readFileSync(history.versionFile(p.id, ch.id, d.versionId));
      const model = parseDocx(data).model; // si la versión está dañada falla aquí, antes de tocar el capítulo
      history.snapshot(p.id, ch.id, chapterFile(p.id, ch.id), ch.words, 'r');
      S.writeAtomic(chapterFile(p.id, ch.id), data, { backup: true });
      ch.words = DocModel.countWords(model);
      ch.updated = nowIso();
      return { project: writeProject(p) };
    },
    'trash:restoreChapter': async (d) => {
      const p = readProject(d && d.projectId);
      const cid = d && d.chapterId;
      if (p.chapters.some((c) => c.id === cid)) throw new AppError('EXISTS', 'Ese capítulo ya está en el proyecto.');
      const { meta, done } = history.takeChapter(p.id, cid, chapterFile(p.id, cid));
      p.chapters.splice(Math.min(p.chapters.length, Math.max(0, meta.index | 0)), 0, { id: cid, title: clip(meta.title, 120, 'Sin título') || 'Sin título', words: Number(meta.words) || 0, updated: nowIso() });
      writeProject(p);
      done();
      return { project: p };
    },
    'trash:purgeChapter': async (d) => {
      const p = readProject(d && d.projectId);
      if (p.chapters.some((c) => c.id === (d && d.chapterId))) throw new AppError('EXISTS', 'Ese capítulo está en el proyecto, no en la papelera.');
      history.purgeChapter(p.id, d.chapterId);
      return {};
    },
    'trash:projects': async () => ({ projects: history.trashedProjects() }),
    'trash:restoreProject': async (d) => { history.restoreProject(d && d.id); return { project: readProject(d.id) }; },
    'trash:purgeProject': async (d) => { history.purgeProject(d && d.id); return {}; },
    'backup:status': async () => ({ dir: getConfig().backupDir, last: lastBackup }),
    'backup:choose': async () => {
      const picked = await deps.dialog.open({ title: 'Carpeta para los respaldos', properties: ['openDirectory', 'createDirectory'] });
      if (!picked || !picked.length) return { canceled: true };
      setConfig({ backupDir: picked[0] });
      return { dir: picked[0], last: runBackup() };
    },
    'backup:off': async () => { setConfig({ backupDir: '' }); return {}; },
    'backup:now': async () => ({ last: runBackup() }),

    // --- biblia y mapa ---
    'bible:read': async (d) => {
      const p = readProject(d && d.projectId);
      return { data: readBible(p.id), saga: p.saga ? { name: p.saga.name, books: sagaBooks(p.saga.id).map((b) => ({ id: b.id, name: b.name })) } : null };
    },
    // Une dos proyectos en una saga. Si alguno ya está en una, el otro entra a ella; dos sagas distintas no se mezclan.
    'saga:join': async (d) => {
      const a = readProject(d && d.projectId), b = readProject(d && d.withProjectId);
      if (a.id === b.id) throw new AppError('BAD_DATA', 'Elige otro proyecto.');
      if (a.saga && b.saga) throw new AppError('IN_SAGA', a.saga.id === b.saga.id ? 'Ya están en la misma saga.' : 'Ese proyecto ya está en otra saga. Sácalo primero de ella.');
      const name = clip(d.name, 80, '');
      if (!a.saga && !b.saga && !name) throw new AppError('NAME_REQUIRED', 'Escribe un nombre para la saga.', 'name');
      const saga = a.saga || b.saga || { id: S.newId(), name };
      const merged = mergeBibles(readBible(a.id), readBible(b.id));
      const ids = [...new Set([...bookIds(a), ...bookIds(b)])];
      if (merged) writeBible(ids, merged, true);
      for (const p of [a, b]) if (!p.saga) { p.saga = saga; writeProject(p, false); }
      return { project: readProject(a.id), repeated: repeated(merged) };
    },
    // Al salir, el libro conserva su copia de la biblia. Una saga de un solo libro se deshace.
    'saga:leave': async (d) => {
      const p = readProject(d && d.projectId);
      if (!p.saga) return { project: p };
      const rest = sagaBooks(p.saga.id).filter((b) => b.id !== p.id), bible = readBible(p.id);
      if (bible) S.writeAtomic(bibleFile(p.id), JSON.stringify(bible), { backup: true });
      for (const x of rest.length === 1 ? [p, rest[0]] : [p]) { x.saga = null; writeProject(x, false); }
      return { project: readProject(p.id) };
    },
    'saga:rename': async (d) => {
      const p = readProject(d && d.projectId), name = clip(d.name, 80, '');
      if (!p.saga) throw new AppError('NO_SAGA', 'Este proyecto no está en una saga.');
      if (!name) throw new AppError('NAME_REQUIRED', 'Escribe un nombre para la saga.', 'name');
      for (const b of sagaBooks(p.saga.id)) { b.saga.name = name; writeProject(b, false); }
      return { project: readProject(p.id) };
    },
    'bible:write': async (d) => {
      const p = readProject(d && d.projectId);
      const data = d && d.data;
      if (!data || typeof data !== 'object' || !Array.isArray(data.types) || !Array.isArray(data.profiles)) throw new AppError('BAD_DATA', 'Los datos de la biblia no son válidos.');
      writeBible(bookIds(p), data, !!p.saga);
      return {};
    },
    // Partes opcionales del proyecto (recortes…): extra/<parte>.json
    'extra:read': async (d) => ({ data: S.readJson(extraFile(d && d.projectId, d && d.part), null).value }),
    'extra:write': async (d) => {
      const file = extraFile(d && d.projectId, d && d.part);
      if (!d.data || typeof d.data !== 'object' || Array.isArray(d.data)) throw new AppError('BAD_DATA', 'Los datos no son válidos.');
      S.ensureDir(path.dirname(file));
      S.writeAtomic(file, sizeCheckJson(d.data, 'esta sección'), { backup: true });
      return {};
    },
    // Partes opcionales del proyecto (línea de tiempo, árbol familiar): extra/<parte>.json
    'extra:read': async (d) => ({ data: S.readJson(extraFile(d && d.projectId, d && d.part), null).value }),
    'extra:write': async (d) => {
      const file = extraFile(d && d.projectId, d && d.part);
      if (!d.data || typeof d.data !== 'object' || Array.isArray(d.data)) throw new AppError('BAD_DATA', 'Los datos no son válidos.');
      S.ensureDir(path.dirname(file));
      S.writeAtomic(file, sizeCheckJson(d.data, 'esta sección'), { backup: true });
      return {};
    },
    'maps:list': async (d) => {
      const pid = d && d.projectId; projDir(pid);
      const maps = listMaps(pid);
      return { maps, last: pickMap(pid) };
    },
    'maps:create': async (d) => {
      const pid = d && d.projectId; projDir(pid);
      const all = listMaps(pid);
      if (all.length >= 60) throw new AppError('TOO_MANY', 'Llegaste al máximo de 60 mapas por proyecto.');
      const id = S.newId();
      const order = Math.max(0, ...all.map((m) => m.order)) + 1;
      const name = clip(d && d.name, 60, '') || `Mapa ${all.length + 1}`;
      S.writeAtomic(mapFile(pid, id), JSON.stringify(cleanMap(null, { name, order, created: nowIso() })), { backup: true });
      return { map: { id, name } };
    },
    'maps:rename': async (d) => {
      const pid = d && d.projectId; projDir(pid);
      const mid = pickMap(pid, d && d.mapId);
      const name = clip(d && d.name, 60, '');
      if (!name) throw new AppError('NAME_REQUIRED', 'El mapa necesita un nombre.', 'name');
      const m = readMapFile(pid, mid) || cleanMap(null, {});
      S.writeAtomic(mapFile(pid, mid), JSON.stringify(Object.assign({}, m, { name })), { backup: true });
      return { map: { id: mid, name } };
    },
    'maps:duplicate': async (d) => {
      const pid = d && d.projectId; projDir(pid);
      const mid = pickMap(pid, d && d.mapId);
      const all = listMaps(pid);
      if (all.length >= 60) throw new AppError('TOO_MANY', 'Llegaste al máximo de 60 mapas por proyecto.');
      const m = readMapFile(pid, mid) || cleanMap(null, {});
      const id = S.newId();
      const name = clip(`${m.name || 'Mapa'} (copia)`, 60, 'Mapa (copia)');
      S.writeAtomic(mapFile(pid, id), JSON.stringify(Object.assign({}, m, { name, order: Math.max(0, ...all.map((x) => x.order)) + 1, created: nowIso() })), { backup: true });
      return { map: { id, name } };
    },
    'maps:delete': async (d) => {
      const pid = d && d.projectId; projDir(pid);
      const mid = pickMap(pid, d && d.mapId);
      if (listMaps(pid).length <= 1) throw new AppError('LAST_MAP', 'Un proyecto necesita al menos un mapa. Puedes renombrarlo o vaciarlo.');
      for (const f of [mapFile(pid, mid), mapFile(pid, mid) + '.bak']) { try { fs.rmSync(f, { force: true }); } catch (_) { /* noop */ } }
      return { last: pickMap(pid) };
    },
    'map:read': async (d) => {
      const pid = d && d.projectId; projDir(pid);
      const mid = pickMap(pid, d && d.mapId);
      const m = readMapFile(pid, mid);
      return { data: m, mapId: mid, name: clip(m && m.name, 60, 'Mapa') };
    },
    'map:write': async (d) => {
      const pid = d && d.projectId; projDir(pid);
      const data = d && d.data;
      if (!data || typeof data !== 'object' || !Array.isArray(data.nodes) || !Array.isArray(data.edges)) throw new AppError('BAD_DATA', 'Los datos del mapa no son válidos.');
      const mid = pickMap(pid, d && d.mapId);
      const cur = readMapFile(pid, mid) || {};
      const next = cleanMap(data, { name: cur.name || 'Mapa', order: Number.isFinite(cur.order) ? cur.order : 1, created: cur.created || nowIso() });
      S.writeAtomic(mapFile(pid, mid), sizeCheckJson(next, 'el mapa'), { backup: true });
      return { mapId: mid };
    },

    // --- exportación ---
    'export:preview': async (d) => {
      const p = readProject(d && d.projectId);
      const parts = Exporter.buildParts(p, { name: authorName() }, loadChaptersWithModels(p), d && d.options, exportExtra(p, d && d.options));
      return { css: parts.css, body: parts.previewBody, options: parts.opts, geometry: parts.geo, pager: parts.pager, chapters: parts.chapters, maps: parts.mapPages.length, profiles: parts.bibleCount };
    },
    'export:sources': async (d) => {
      const pid = d && d.projectId; projDir(pid);
      const bible = readBible(pid);
      return {
        types: bible && Array.isArray(bible.types) ? bible.types.map((t) => ({ id: t.id, name: t.name, color: t.color })) : [],
        profiles: bible && Array.isArray(bible.profiles) ? bible.profiles.map((x) => ({ id: x.id, typeId: x.typeId, name: x.name })) : [],
        maps: listMaps(pid).map((m) => ({ id: m.id, name: m.name, nodes: m.nodes })),
      };
    },
    'export:pdf': async (d) => {
      const p = readProject(d && d.projectId);
      if (!deps.printPdf) throw new AppError('NO_PDF', 'La exportación a PDF no está disponible en este entorno.');
      const parts = Exporter.buildParts(p, { name: authorName() }, loadChaptersWithModels(p), d && d.options, exportExtra(p, d && d.options));
      if (!parts.hasMain && !parts.bibleBody && !parts.mapPages.length) throw new AppError('NO_CHAPTERS', 'Elige al menos una sección con contenido (capítulos, biblia o mapas).');
      const file = await deps.dialog.save({
        title: 'Exportar a PDF', defaultPath: safeFileName(parts.opts.title, 'manuscrito') + '.pdf',
        filters: [{ name: 'Documento PDF (*.pdf)', extensions: ['pdf'] }],
      });
      if (!file) return { canceled: true };
      const out = /\.pdf$/i.test(file) ? file : file + '.pdf';
      // Primero lo que va al final, para que el índice conozca sus números de página.
      const others = [], extra = { bible: 0, maps: 0 };
      if (parts.bibleBody) { const b = await deps.printPdf({ html: Exporter.buildBibleHtml(parts), pdf: Exporter.biblePdfOptions(parts) }); others.push(b); extra.bible = await Exporter.pageCount(b); }
      if (parts.mapPages.length) { others.push(await deps.printPdf({ html: Exporter.buildMapsHtml(parts), pdf: Exporter.mapsPdfOptions(parts) })); extra.maps = parts.mapPages.length; }
      let buf = parts.hasMain ? await deps.printPdf({ html: Exporter.buildHtml(parts, extra), pdf: Exporter.pdfOptions(parts), script: true }) : null;
      if (others.length) {
        try { buf = await Exporter.mergePdfs(buf, others, parts.opts); } catch (e) { throw new AppError('PDF_MERGE', 'No se pudieron unir las secciones del PDF: ' + (e && e.message || e)); }
      }
      let metadata = true;
      try {
        const { PDFDocument } = require('pdf-lib');
        const pdf = await PDFDocument.load(buf, { updateMetadata: false });
        pdf.setTitle(parts.opts.title);
        if (parts.opts.author) pdf.setAuthor(parts.opts.author);
        if (parts.opts.subtitle) pdf.setSubject(parts.opts.subtitle);
        pdf.setCreator('Grafema — Petricorp');
        pdf.setProducer('Grafema (Petricorp)');
        pdf.setCreationDate(new Date());
        pdf.setModificationDate(new Date());
        buf = Buffer.from(await pdf.save());
      } catch (_) { metadata = false; }
      S.writeAtomic(out, buf);
      lastExported = out;
      return { path: out, metadata, maps: parts.mapPages.length, profiles: parts.bibleCount };
    },
    'export:epub': async (d) => {
      const p = readProject(d && d.projectId), o = Exporter.sanitizeOptions(p, { name: authorName() }, d && d.options);
      const list = loadChaptersWithModels(p).filter((c) => o.manuscript && (!o.chapterIds || o.chapterIds.includes(c.id)));
      if (!list.length) throw new AppError('NO_CHAPTERS', 'Selecciona al menos un capítulo para exportar.');
      const file = await deps.dialog.save({ title: 'Exportar a EPUB', defaultPath: safeFileName(o.title, 'libro') + '.epub', filters: [{ name: 'Libro electrónico (*.epub)', extensions: ['epub'] }] });
      if (!file) return { canceled: true };
      const out = /\.epub$/i.test(file) ? file : file + '.epub';
      S.writeAtomic(out, buildEpub(p, o, list, o.cover ? coverImage(S.readJson(extraFile(p.id, 'cover'), null).value) : null));
      lastExported = out;
      return { path: out };
    },
    // --- lectores beta ---
    'readers:export': async (d) => {
      const p = readProject(d && d.projectId), reader = Reader.clip(d.reader, 80), o = Exporter.sanitizeOptions(p, { name: authorName() }, p.export);
      if (!reader) throw new AppError('NAME_REQUIRED', 'Escribe el nombre de quien va a leer.', 'reader');
      const list = loadChaptersWithModels(p, Array.isArray(d.chapterIds) ? d.chapterIds : null);
      if (!list.length) throw new AppError('NO_CHAPTERS', 'Elige al menos un capítulo.');
      const file = await deps.dialog.save({ title: 'Guardar copia para ' + reader, defaultPath: safeFileName(`${o.title} - copia para ${reader}`, 'copia') + '.html', filters: [{ name: 'Página para leer (*.html)', extensions: ['html'] }] });
      if (!file) return { canceled: true };
      const out = /\.html?$/i.test(file) ? file : file + '.html';
      S.writeAtomic(out, Reader.buildReader(p, { title: o.title, author: o.author, reader, note: Reader.clip(d.note, 1000), questions: (Array.isArray(d.questions) ? d.questions : []).map((q) => Reader.clip(q, 300)).filter(Boolean).slice(0, 30) }, list));
      lastExported = out;
      return { path: out };
    },
    'readers:import': async (d) => {
      const p = readProject(d && d.projectId);
      const files = await deps.dialog.open({ title: 'Añadir comentarios de lectores', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Comentarios de lectores (*.json)', extensions: ['json'] }] });
      if (!files || !files.length) return { canceled: true };
      const readers = [], issues = [];
      for (const f of files) {
        const name = path.basename(f); let r = null;
        try { if (fs.statSync(f).size <= 20 * 1024 * 1024) r = Reader.parseReader(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch (_) { /* se avisa abajo */ }
        if (!r) issues.push(`«${name}» no es un archivo de comentarios de Grafema.`);
        else if (![p.id, p.origin].includes(r.project)) issues.push(`«${name}» es de otro libro.`);
        else { delete r.project; readers.push(r); }
      }
      return { readers, issues };
    },
    'export:docx': async (d) => {
      const p = readProject(d && d.projectId);
      const { opts: o, model, hf, toc } = Exporter.buildManuscriptModel(p, { name: authorName() }, loadChaptersWithModels(p), d && d.options);
      if (!model.blocks.length) throw new AppError('NO_CHAPTERS', 'Selecciona al menos un capítulo para exportar.');
      const file = await deps.dialog.save({
        title: 'Exportar manuscrito a .docx', defaultPath: safeFileName(o.title, 'manuscrito') + '.docx',
        filters: [{ name: 'Documento de Word (*.docx)', extensions: ['docx'] }],
      });
      if (!file) return { canceled: true };
      const out = /\.docx$/i.test(file) ? file : file + '.docx';
      S.writeAtomic(out, buildDocx(model, { title: o.title, author: o.author, page: p.page, hf, toc }));
      lastExported = out;
      return { path: out };
    },
  };

  // Envoltorio: nunca lanza hacia la interfaz.
  async function invoke(channel, payload) {
    const fn = handlers[channel];
    if (!fn) return { ok: false, code: 'UNKNOWN_CHANNEL', message: 'Operación desconocida.' };
    try {
      const res = await fn(payload);
      return Object.assign({ ok: true }, res || {});
    } catch (e) {
      if (e instanceof AppError) return { ok: false, code: e.code, message: e.message, field: e.field };
      if (e && e.code === 'DOCX_INVALID') return { ok: false, code: e.code, message: e.message };
      const msg = e && e.code === 'ENOSPC' ? 'No hay espacio suficiente en el disco.'
        : e && (e.code === 'EACCES' || e.code === 'EPERM') ? 'Windows no permitió escribir el archivo (permisos o antivirus). Inténtalo de nuevo.'
          : 'Ocurrió un error inesperado: ' + ((e && e.message) || e);
      if (opts.log) opts.log(channel, e);
      return { ok: false, code: 'INTERNAL', message: msg };
    }
  }

  return { handlers, invoke, channels: Object.keys(handlers), runBackup, getConfig, setConfig, sanitizeConfig };
}

module.exports = { createCore, sanitizeConfig, defaultConfig };
