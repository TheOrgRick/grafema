'use strict';
// Puente seguro: la interfaz solo puede invocar los canales de esta lista.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const INVOKE = [
  'app:info', 'app:flushed', 'config:get', 'config:set', 'fonts:list', 'shell:openData', 'shell:showExport',
  'author:set',
  'project:list', 'project:create', 'project:load', 'project:update', 'project:delete',
  'project:exportFile', 'project:importFile', 'project:importCopy',
  'chapter:create', 'chapter:read', 'chapter:texts', 'book:search', 'book:replace', 'chapter:write', 'chapter:rename', 'chapter:delete', 'chapter:reorder', 'chapter:importDocx', 'chapter:exportDocx',
  'extra:read', 'extra:write',
  'saga:join', 'saga:leave', 'saga:rename',
  'bible:read', 'bible:write', 'map:read', 'map:write', 'maps:list', 'maps:create', 'maps:rename', 'maps:duplicate', 'maps:delete',
  'history:list', 'history:read', 'history:save', 'history:restore',
  'trash:projects', 'trash:restoreProject', 'trash:purgeProject', 'trash:restoreChapter', 'trash:purgeChapter',
  'backup:status', 'backup:choose', 'backup:off', 'backup:now',
  'export:preview', 'export:sources', 'export:pdf', 'export:docx', 'export:epub', 'readers:export', 'readers:import',
  'window:setSize', 'spell:info', 'spell:setLanguages', 'app:pendingFile',
];
const EVENTS = ['app:request-flush', 'spell:status', 'project:opened-file', 'backup:error'];

contextBridge.exposeInMainWorld('grafema', {
  platform: process.platform,
  pathFor: (file) => webUtils.getPathForFile(file), // ruta de un archivo arrastrado a la ventana
  invoke: (channel, payload) => (INVOKE.includes(channel)
    ? ipcRenderer.invoke(channel, payload)
    : Promise.resolve({ ok: false, code: 'FORBIDDEN', message: 'Operación no permitida.' })),
  on: (event, cb) => {
    if (!EVENTS.includes(event) || typeof cb !== 'function') return () => {};
    const h = (_e, data) => cb(data);
    ipcRenderer.on(event, h);
    return () => ipcRenderer.removeListener(event, h);
  },
});
