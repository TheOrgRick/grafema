'use strict';
// Red de seguridad del texto: versiones de cada capítulo, papelera (30 días) y respaldo automático en otra carpeta.
//
//   proyectos/<id>/history/<capítulo>/<ms>-<palabras>-<tipo>.docx   versiones (a: automática, m: guardada a mano, r: antes de restaurar)
//   proyectos/<id>/trash/<capítulo>.docx + .json                    capítulos eliminados
//   papelera/<id>/ + borrado.json                                   proyectos eliminados
//   <carpeta elegida>/<nombre> [<id>] AAAA-MM-DD.grafema            respaldos (los últimos 7 días con cambios)
const fs = require('fs');
const path = require('path');
const S = require('./store');
const { AppError } = require('./errors');

const MIN = 60 * 1000, DAY = 24 * 60 * MIN;
const EVERY = 10 * MIN;      // separación mínima entre versiones automáticas
const TRASH_DAYS = 30;
const KEEP_BACKUPS = 7;
const RE_VER = /^(\d{12,14})-(\d+)-([amr])\.docx$/;

const readDir = (d) => { try { return fs.readdirSync(d); } catch (_) { return []; } };
const localDate = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// Qué versiones automáticas sobran: se guardan todas las de 24 horas, una por día durante 30 días y después una por semana.
function expired(versions, now) {
  const seen = new Set(), out = [];
  for (const v of versions.slice().sort((a, b) => b.ms - a.ms)) {
    const age = now - v.ms;
    if (v.kind === 'm' || age < DAY) continue;
    const slot = age < 30 * DAY ? 'd' + localDate(v.ms) : 'w' + Math.floor(v.ms / (7 * DAY));
    if (seen.has(slot)) out.push(v); else seen.add(slot);
  }
  return out;
}

function createHistory({ projectsDir, trashDir }) {
  const checkId = (id) => { if (!S.isId(id)) throw new AppError('BAD_ID', 'Identificador no válido.'); return id; };
  const projDir = (pid) => path.join(projectsDir, checkId(pid));
  const verDir = (pid, cid) => path.join(projDir(pid), 'history', checkId(cid));
  const chTrash = (pid) => path.join(projDir(pid), 'trash');

  // ---------- versiones ----------
  function versions(pid, cid) {
    return readDir(verDir(pid, cid)).map((f) => { const m = RE_VER.exec(f); return m && { id: f.slice(0, -5), ms: Number(m[1]), at: new Date(Number(m[1])).toISOString(), words: Number(m[2]), kind: m[3] }; })
      .filter(Boolean).sort((a, b) => b.ms - a.ms);
  }
  function versionFile(pid, cid, vid) {
    if (typeof vid !== 'string' || !RE_VER.test(vid + '.docx')) throw new AppError('BAD_ID', 'Versión no válida.');
    const f = path.join(verDir(pid, cid), vid + '.docx');
    if (!fs.existsSync(f)) throw new AppError('NO_VERSION', 'Esa versión ya no existe.');
    return f;
  }
  function snapshot(pid, cid, file, words, kind) {
    if (!fs.existsSync(file)) return null;
    const list = versions(pid, cid), now = Date.now();
    const data = fs.readFileSync(file);
    const ms = Math.max(now, list.length ? list[0].ms + 1 : 0);
    const id = `${ms}-${Math.max(0, Math.round(words) || 0)}-${kind}`;
    S.writeAtomic(path.join(verDir(pid, cid), id + '.docx'), data);
    for (const v of expired(versions(pid, cid), now)) fs.rmSync(path.join(verDir(pid, cid), v.id + '.docx'), { force: true });
    return id;
  }
  // Antes de sobrescribir un capítulo: guarda lo que había si ya pasó un rato o si se está borrando mucho texto de golpe.
  function beforeWrite(pid, cid, file, oldWords, newWords) {
    const last = versions(pid, cid)[0];
    const bigCut = oldWords >= 50 && newWords < oldWords * 0.8;
    if (oldWords > 0 && (!last || Date.now() - last.ms >= EVERY || bigCut)) snapshot(pid, cid, file, oldWords, 'a');
  }

  // ---------- papelera ----------
  const left = (iso) => Math.max(0, Math.ceil((Date.parse(iso) + TRASH_DAYS * DAY - Date.now()) / DAY));
  const isOld = (iso) => !(Date.parse(iso) + TRASH_DAYS * DAY > Date.now());

  function trashChapter(pid, ch, index, file) {
    const dir = chTrash(pid);
    S.writeAtomic(path.join(dir, ch.id + '.json'), JSON.stringify({ id: ch.id, title: ch.title, words: ch.words, index, deleted: new Date().toISOString() }));
    if (fs.existsSync(file)) S.move(file, path.join(dir, ch.id + '.docx'));
  }
  const chMeta = (pid, cid) => { const v = S.readJson(path.join(chTrash(pid), checkId(cid) + '.json'), null).value; if (!v) throw new AppError('NO_CHAPTER', 'Ese capítulo ya no está en la papelera.'); return v; };
  function purgeChapter(pid, cid) {
    checkId(cid);
    for (const ext of ['.json', '.docx']) fs.rmSync(path.join(chTrash(pid), cid + ext), { force: true });
    S.rmrf(verDir(pid, cid));
  }
  function trashedChapters(pid) {
    const out = [];
    for (const f of readDir(chTrash(pid))) {
      if (!/\.json$/.test(f) || !S.isId(f.slice(0, -5))) continue;
      const m = S.readJson(path.join(chTrash(pid), f), null).value;
      if (!m || !Date.parse(m.deleted)) continue; // sin fecha legible no se borra nada
      if (isOld(m.deleted)) { purgeChapter(pid, f.slice(0, -5)); continue; }
      out.push({ id: m.id, title: m.title, words: m.words, deleted: m.deleted, daysLeft: left(m.deleted) });
    }
    return out.sort((a, b) => b.deleted.localeCompare(a.deleted));
  }
  // Devuelve { meta } y deja el archivo en su sitio; quien llama lo vuelve a poner en la lista del proyecto y luego llama a done().
  function takeChapter(pid, cid, file) {
    const meta = chMeta(pid, cid), src = path.join(chTrash(pid), cid + '.docx');
    if (fs.existsSync(src)) { S.ensureDir(path.dirname(file)); S.move(src, file); }
    return { meta, done: () => fs.rmSync(path.join(chTrash(pid), cid + '.json'), { force: true }) };
  }

  const trashedDir = (pid) => path.join(trashDir, checkId(pid));
  function trashProject(pid) {
    S.ensureDir(trashDir);
    S.writeAtomic(path.join(projDir(pid), 'borrado.json'), JSON.stringify({ deleted: new Date().toISOString() }));
    S.move(projDir(pid), trashedDir(pid));
  }
  function trashedProjects() {
    const out = [];
    for (const id of readDir(trashDir)) {
      if (!S.isId(id)) continue;
      const d = S.readJson(path.join(trashDir, id, 'borrado.json'), null).value;
      const p = S.readJson(path.join(trashDir, id, 'project.json'), null).value;
      if (!d || !Date.parse(d.deleted) || !p) continue;
      if (isOld(d.deleted)) { S.rmrf(trashedDir(id)); continue; }
      const chs = Array.isArray(p.chapters) ? p.chapters : [];
      out.push({ id, name: String(p.name || 'Proyecto'), chapters: chs.length, words: chs.reduce((n, c) => n + ((c && c.words) || 0), 0), deleted: d.deleted, daysLeft: left(d.deleted) });
    }
    return out.sort((a, b) => b.deleted.localeCompare(a.deleted));
  }
  function restoreProject(pid) {
    if (!fs.existsSync(trashedDir(pid))) throw new AppError('NO_PROJECT', 'Ese proyecto ya no está en la papelera.');
    S.ensureDir(projectsDir);
    S.move(trashedDir(pid), projDir(pid));
    fs.rmSync(path.join(projDir(pid), 'borrado.json'), { force: true });
  }
  const purgeProject = (pid) => S.rmrf(trashedDir(pid));

  // ---------- respaldo automático ----------
  function newestChange(pid) {
    const dir = projDir(pid);
    const files = [path.join(dir, 'project.json'), path.join(dir, 'bible.json')];
    for (const sub of ['chapters', 'maps', 'extra']) for (const f of readDir(path.join(dir, sub))) files.push(path.join(dir, sub, f));
    return files.reduce((n, f) => { try { return Math.max(n, fs.statSync(f).mtimeMs); } catch (_) { return n; } }, 0);
  }
  // projects: [{ id, fileName, pack() }]. Un archivo por proyecto y día; solo se escribe si algo cambió desde el último.
  // shortcut: empaqueta en el proceso principal; si un proyecto con cientos de MB congela la ventana, pasarlo a un worker.
  function backup(target, projects) {
    let written = 0;
    if (!fs.existsSync(target)) throw new AppError('NO_BACKUP_DIR', 'No se encontró la carpeta de respaldo. Conecta el disco o elige otra carpeta.');
    for (const p of projects) {
      const tag = `[${p.id}] `;
      const mine = () => readDir(target).filter((f) => f.includes(tag) && /\] \d{4}-\d{2}-\d{2}\.grafema$/.test(f)).sort((a, b) => a.slice(-18).localeCompare(b.slice(-18)));
      const last = mine().pop();
      if (last && fs.statSync(path.join(target, last)).mtimeMs >= newestChange(p.id)) continue;
      S.writeAtomic(path.join(target, `${p.fileName} ${tag}${localDate(Date.now())}.grafema`), p.pack());
      written++;
      for (const f of mine().slice(0, -KEEP_BACKUPS)) fs.rmSync(path.join(target, f), { force: true });
    }
    return written;
  }

  return { versions, versionFile, snapshot, beforeWrite, trashChapter, trashedChapters, takeChapter, purgeChapter, trashProject, trashedProjects, restoreProject, purgeProject, backup };
}
module.exports = { createHistory, expired };
