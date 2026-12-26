// ui-surface.js on fake files: a request is answered in the caller's folder only, acted on at most once, and refused when what it
// names was replaced, moved, changed or is in use.
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const files = new Map();
let now = 1000;
const writeTextFile = async (path, text, expected) => { assert.equal(expected, null); if (files.has(path)) throw new Error('changed'); files.set(path, text); };
const context = vm.createContext({ writeTextFile, Date: { now: () => now } });
vm.runInContext(fs.readFileSync(`${__dirname}/ui-surface.js`, 'utf8').replace(/^import [^;]*;\n/gm, '').replace(/^export /gm, '') + ';globalThis.out = { uiSurface, filterElements, withFixedSwitches };', context);
const { uiSurface, filterElements, withFixedSwitches } = context.out;
const flush = async () => { for (let i = 0; i < 400; i++) await null; };
const cx = { notified: 0, notify() { this.notified++; }, sleep: async () => {} };
const D = '/private/tmp/herdr-ctl-501/';
const send = async (ui, req) => { const taken = ui('ui:' + encodeURIComponent(JSON.stringify({ v: 1, ...req })), cx); await flush(); return taken; };

(async () => {
  let born = 1, acts = 0, stuck = false, busy;
  const items = [{ id: 'leads', label: 'Leads only', checked: false, rowCount: 2 }, { id: 'g', kind: 'submenu', label: 'Grouping' }, { id: 'c', value: 'custom', label: 'Custom', checked: false }];
  const read = () => ({ info: 'x', elements: [
    ...filterElements(items, (x) => { acts++; if (!stuck) x.checked = !x.checked; }).map((e) => ({ ...e, busy })),
    { key: 'row', role: 'row', label: 'A row', value: 'idle' }, { key: 'tab', role: 'tab', label: 'T', value: false, pick: true, act() {} }] });
  const ui = uiSurface({ mod: 'm', read, born: () => born });
  let n = 0;
  const snap = async () => { const dir = `${D}s${n++}`; await send(ui, { op: 'snap', dir }); return JSON.parse([...files].find(([k]) => k.startsWith(dir + '/'))[1]); };
  const act = async (el, s, more = {}, dir = `${D}a${n++}`) => { await send(ui, { op: 'act', dir, mount: s.mount, born: s.born, key: el.key, rev: el.rev, exp: now + 1, ...more }); const r = files.get(dir + '/reply.json'); return r && JSON.parse(r); };

  assert.equal(ui('settle', cx), false, "the mod's own command");
  for (const dir of ['/etc/x', D + '../x', '/a/../herdr-ctl-501/x', D + 'a/b', 'herdr-ctl-501/x', undefined]) await send(ui, { op: 'snap', dir });
  assert.equal(ui('ui:%', cx), true); assert.equal(files.size, 0, 'nothing written outside a request folder');

  let s = await snap(), [leads, row, tab] = s.elements;
  assert.deepEqual(s.elements.map((e) => [e.key, e.can]), [['filter:leads', 'act'], ['row', undefined], ['tab', 'act']], 'switches only');
  assert.equal(leads.count, 2); assert.equal(acts, 0);

  const cut = uiSurface({ mod: 'm', read: () => ({ elements: [{ key: 'a', role: 'row', label: 'Whole label', cut: true, selected: true }, { key: 'b', role: 'row', label: 'B', cut: false }] }) });
  await send(cut, { op: 'snap', dir: D + 'cut' });
  assert.deepEqual(JSON.parse([...files].find(([k]) => k.startsWith(D + 'cut/'))[1]).elements.map((e) => [e.label, e.cut, e.selected]), [['Whole label', true, true], ['B', undefined, undefined]], 'a label drawn short is given whole, and said to be cut');

  // Refused, and nothing done.
  assert.equal((await act(leads, s, { born: '0' })).code, 'stale_ref');
  assert.equal((await act(leads, s, { exp: now })).code, 'outcome_unknown');
  assert.equal((await act({ ...leads, key: 'gone' }, s)).code, 'stale_ref');
  assert.equal((await act(row, s)).code, 'unsupported');
  assert.equal((await act(leads, s, { text: 'x' })).code, 'unsupported');
  assert.equal((await act(tab, s, { value: false })).code, 'unsupported');
  busy = 'in use'; assert.equal((await act(leads, s)).code, 'pending'); busy = undefined;
  assert.equal(await act(leads, s, { mount: 'other' }, D + 'other'), undefined);
  assert.ok(files.has(`${D}other/${s.mount}.no`)); assert.ok(!files.has(D + 'other/claim'), "another mount's request isn't claimed");
  files.set(D + 'given-up/claim', 'caller'); assert.equal(await act(leads, s, {}, D + 'given-up'), undefined);
  assert.equal(acts, 0);

  // Once per request; the ref it gives back is good, the old one isn't.
  const done = await act(leads, s, {}, D + 'once'); assert.deepEqual([done.ok, done.value, acts], [true, true, 1]);
  await act(leads, s, {}, D + 'once'); assert.equal(acts, 1);
  assert.equal((await act(leads, s)).code, 'stale_ref', 'its value changed');
  assert.equal((await act({ ...leads, rev: done.rev }, s, { value: true })).ok, true); assert.equal(acts, 1, 'already so');
  stuck = true; assert.equal((await act({ ...leads, rev: done.rev }, s)).code, 'outcome_unknown'); stuck = false;

  // A renamed row and a new one, and a row that goes once off.
  items[0].label = 'Project leads'; items.push({ id: 'new', label: 'New', checked: true });
  s = await snap(); assert.deepEqual(s.elements.slice(0, 2).map((e) => e.label), ['Project leads', 'New']);
  const gone = uiSurface({ mod: 'm', read: () => ({ elements: on ? [{ key: 'k', role: 'checkbox', label: 'L', value: true, act() { on = false; } }] : [] }) });
  let on = true; await send(gone, { op: 'snap', dir: D + 'g' });
  const g = JSON.parse([...files].find(([k]) => k.startsWith(D + 'g/'))[1]);
  await send(gone, { op: 'act', dir: D + 'g2', mount: g.mount, born: g.born, key: 'k', rev: g.elements[0].rev, exp: now + 1 });
  assert.equal(JSON.parse(files.get(D + 'g2/reply.json')).ok, true);
  // A switch the menu leaves out while it matches nothing is still there, off; one that is drawn isn't doubled.
  const rows = (f) => [['notSeen', 2], ['leadsOnly', 0]].filter(([k, c]) => c || f[k]).map(([k, c]) => ({ id: k, kind: k, label: k, rowCount: c, checked: Boolean(f[k]) }));
  assert.equal(JSON.stringify(withFixedSwitches(rows, { notSeen: true }).map((x) => [x.id, x.checked, x.rowCount])), '[["notSeen",true,2],["leadsOnly",false,0]]');
  console.log('ok: a ui request is answered in its folder, done at most once, and refused when its element is not the same');
})();
