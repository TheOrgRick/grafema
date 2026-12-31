'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { test, run, assert } = require('./helpers');
const { createCore } = require('../src/main/app-core');
const W = require('../src/shared/world');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'grafema-mundo-'));
let n = 0; const uid = () => 'c' + ++n;
const fam = () => ({ people: [], couples: [] });

test('línea de tiempo: ordena, da formato y respeta calendarios inventados', () => {
  const cal = { suffix: 'd. S.', months: W.parseMonths('Lluvia, 40\n\nCeniza\n') };
  assert.deepStrictEqual(cal.months, [{ name: 'Lluvia', days: 40 }, { name: 'Ceniza', days: 30 }]);
  const ev = [{ id: 'x' }, { id: 'b', year: 10, month: 1 }, { id: 'a', year: 10 }, { id: 'c', year: 10, month: 1, day: 3 }, { id: 'z', year: -5 }];
  assert.deepStrictEqual(W.sortEvents(ev).map((e) => e.id), ['z', 'a', 'b', 'c', 'x']);
  assert.strictEqual(W.formatDate(ev[3], cal), '3 de Ceniza de 10 d. S.'); assert.strictEqual(W.formatDate(ev[4], cal), 'Año −5 d. S.'); assert.strictEqual(W.formatDate(ev[0], cal), 'Sin fecha');
  assert.strictEqual(W.formatDate({ year: 1987, month: 2 }, W.defaultCalendar()), 'Marzo de 1987');
});

test('línea de tiempo: edades y contradicciones de vida', () => {
  const birth = { kind: 'birth', year: 1950, month: 5, day: 10, profileIds: ['p'] }, death = { kind: 'death', year: 1990, profileIds: ['p'] };
  const at = (o) => Object.assign({ kind: 'event', profileIds: ['p'] }, o), all = [birth, death];
  assert.strictEqual(W.ageAt(all, 'p', at({ year: 1980, month: 5, day: 9 })), 29); assert.strictEqual(W.ageAt(all, 'p', at({ year: 1980, month: 5, day: 10 })), 30);
  assert.strictEqual(W.ageAt(all, 'p', at({ year: 1940 })), null); assert.strictEqual(W.ageAt(all, 'otro', at({ year: 1980 })), null);
  const warn = (o) => W.eventWarnings(all, at(o), () => 'Ana');
  assert.deepStrictEqual(warn({ year: 1949 }), ['Ana todavía no ha nacido.']); assert.deepStrictEqual(warn({ year: 1991 }), ['Ana ya había muerto.']);
  assert.deepStrictEqual(warn({ year: 1990, month: 11 }), [], 'el mismo año sin mes no es contradicción'); assert.deepStrictEqual(warn({}), []);
});

test('árbol: une familias, impide ciclos y borra sin dejar restos', () => {
  const f = fam();
  assert.strictEqual(W.addPartner(f, 'abuelo', 'abuela', uid), null);
  assert.strictEqual(W.addChild(f, 'abuelo', f.couples[0].id, 'madre', uid), null);
  assert.strictEqual(W.addChild(f, 'madre', null, 'hija', uid), null);
  assert.strictEqual(W.addParent(f, 'hija', 'padre', uid), null);
  assert.strictEqual(W.parentsOf(f, 'hija').b, 'padre');
  const before = JSON.stringify(f);
  assert.ok(W.addParent(f, 'hija', 'otro', uid)); assert.ok(W.addChild(f, 'hija', null, 'abuelo', uid)); assert.ok(W.addPartner(f, 'hija', 'abuela', uid)); assert.ok(W.addChild(f, 'abuela', null, 'madre', uid)); assert.ok(W.addPartner(f, 'padre', 'madre', uid)); assert.ok(W.addChild(f, 'madre', null, 'padre', uid));
  assert.strictEqual(JSON.stringify(f), before, 'lo rechazado no cambia nada');
  W.removePerson(f, 'madre');
  assert.deepStrictEqual(f.couples.map((c) => [c.a, c.b, c.kids]), [['abuelo', 'abuela', []], ['padre', null, ['hija']]]);
});

test('árbol: nadie se encima y los hijos van debajo de sus padres, también en familias grandes', () => {
  for (let seed = 1; seed <= 40; seed++) {
    let s = seed * 7919; const rnd = (k) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor(s / 65536) % k; };
    const f = { people: ['p0'], couples: [] };
    for (let i = 1; i < 60; i++) { const who = f.people[rnd(f.people.length)]; [() => W.addPartner(f, who, 'p' + i, uid), () => W.addChild(f, who, (W.couplesOf(f, who)[0] || {}).id, 'p' + i, uid), () => W.addParent(f, who, 'p' + i, uid)][rnd(3)](); }
    const { pos, links } = W.familyLayout(f, { w: 100, h: 50, gapX: 20, gapY: 60 });
    assert.strictEqual(Object.keys(pos).length, f.people.length);
    for (const a of f.people) { assert.ok(Number.isFinite(pos[a].x) && pos[a].x >= 0); for (const b of f.people) if (a < b && pos[a].y === pos[b].y) assert.ok(Math.abs(pos[a].x - pos[b].x) >= 118, `semilla ${seed}: ${a} y ${b} encimados`); }
    for (const c of f.couples) { if (c.b) assert.strictEqual(pos[c.a].y, pos[c.b].y); for (const k of c.kids) assert.ok(pos[k].y > pos[c.a].y); }
    assert.strictEqual(links.length, f.couples.length);
  }
  assert.deepStrictEqual(W.familyLayout(fam()).pos, {});
});

test('mundo: se guarda por partes, valida y viaja dentro del .grafema', async () => {
  const state = {}, core = createCore({ dataDir: tmp(), deps: { dialog: { open: async () => state.open, save: async () => state.save }, getFonts: async () => [] } }), call = core.invoke;
  await call('author:set', { name: 'Ana' }); const { project } = await call('project:create', { name: 'Mundo' }), projectId = project.id;
  assert.strictEqual((await call('extra:read', { projectId, part: 'family' })).data, null);
  const family = { people: ['a'], couples: [] }, timeline = { events: [{ id: 'e', year: 3 }] };
  assert.ok((await call('extra:write', { projectId, part: 'family', data: family })).ok); assert.ok((await call('extra:write', { projectId, part: 'timeline', data: timeline })).ok);
  assert.strictEqual((await call('extra:write', { projectId, part: '../project', data: {} })).ok, false); assert.strictEqual((await call('extra:read', { projectId, part: 'project' })).ok, false); assert.strictEqual((await call('extra:write', { projectId, part: 'atlas', data: [] })).ok, false);
  state.save = path.join(tmp(), 'm.grafema'); assert.ok((await call('project:exportFile', { projectId })).ok);
  state.open = [state.save]; const dup = await call('project:importFile'), r = await call('project:importCopy', { token: dup.token }); assert.ok(r.ok, JSON.stringify(r));
  assert.deepStrictEqual((await call('extra:read', { projectId: r.project.id, part: 'family' })).data, family); assert.deepStrictEqual((await call('extra:read', { projectId: r.project.id, part: 'timeline' })).data, timeline);
});

module.exports = () => run('mundo: mapas, línea de tiempo y árbol familiar');
if (require.main === module) module.exports().then((r) => process.exit(r.failed ? 1 : 0));
