// Which machine a Routes card belongs to, through the real page with a fake gateway: a remote gateway's bare `t1` is never this
// computer's `t1`, and a card's notes, actions and Undo stay with its machine when the space or the focus changes. A confirmed Kill
// is one process's, and a pin's Undo its own space's.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const world = { machine: null, focus: "t1", terminals: [], agent: "t1", execs: [], hold: null, acting: {}, space: "Web", pid: 111, row: {}, twin: null, notes: [], killed: null };
const panel = { id: "panel", children: [{ id: "panel-body", active: "routes", children: [] }] };
const herdr = {
  checking: () => false, layout: () => panel, shared: () => null, setShared() {}, run() {}, notify: (n) => { world.notes.push(n); }, settings: () => ({}), theme: () => new Proxy({}, { get: () => "#112233" }),
  appHome: () => "/app", readTextFile: async () => null, nextCommand: () => new Promise(() => {}), panes: () => [],
  spaces: () => [{ id: "s", name: world.space, active: true, machine: world.machine, folder: "/w", tabs: [] }],
  focused: () => ({ terminal: world.focus }), terminals: () => world.terminals,
  exec: async (cmd, args, opts) => {
    const on = opts?.on ?? null;
    world.execs.push({ cmd, args: [...args], on });
    if (cmd !== "local-web-gateway") return { code: 1, stdout: "", stderr: "" };
    if (args[0] === "routes") {
      const agent = world.agent, process = { pid: world.pid, process: "node", canKill: true, ...world.row }, twin = world.twin;
      await world.hold;
      return { code: 0, stdout: JSON.stringify({ ok: true, routes: [{ key: "port:1", port: 1, title: on ?? "here", localUrl: "http://127.0.0.1:1", tailnetUrl: `https://${on ?? "here"}.example/`,
        status: "exposed", canStop: true, canAnnotate: true, agentAddress: agent, ...process }, ...(twin ? [{ key: "port:1", port: 1, localUrl: "http://127.0.0.1:1", ...twin }] : [])] }) };
    }
    await world.acting[on ?? "here"];
    if (args[1] === "kill" && world.killed) return world.killed;
    return { code: 0, stdout: '{"ok":true,"slug":"s"}' };
  },
};
const cache = new Map(), el = () => { const p = new Proxy(function () {}, { get: (_t, k) => k === "when" ? (on, draw) => (on && draw(p), p) : k === Symbol.toPrimitive ? () => "" : () => p, apply: () => p }); return p; };
const kit = new Proxy({}, { get: (_t, k) => k === "View" ? class {} : k === "Popup" || k === "ScrollHandle" ? { new: () => el() } : () => el() });
let buttons = {};
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const exports = {}, names = [];
  cache.set(file, exports);
  const src = fs.readFileSync(file, "utf8")
    .replace(/^import (\w+) from "([^"]+)";/gm, 'const $1 = need("$2");')
    .replace(/^import \{([\s\S]*?)\} from "([^"]+)";/gm, (_, list, from) => `const {${list.replace(/ as /g, ": ")}} = need("${from}");`)
    .replace(/^export default class (\w+)/gm, "exports.default = class $1")
    .replace(/^export ((?:async )?function|const|class) (\w+)/gm, (_, kind, name) => { names.push(name); return `${kind} ${name}`; });
  vm.runInThisContext(`(function (exports, need) {${src}\n;Object.assign(exports, { ${names.join(", ")} });})`, { filename: file })(exports,
    (from) => from === "herdr" ? herdr : from === "./button.js" ? { button: (_t, id, o) => { buttons[id] = o; return el(); }, tint: () => "#000000" } : from === "./parts.js" ? { blank: el, segmented: el, sectionLabel: el } : from.startsWith(".") ? load(path.resolve(path.dirname(file), from)) : kit);
  return exports;
}
const Routes = load(path.join(__dirname, "main.js")).default;

const jobs = [];
const cx = { focus_handle: () => ({ focus() {}, is_focused: () => true }), bind_keys() {}, notify() {}, timer: { every() {}, after() {} }, spawn: (fn) => { jobs.push(fn(cx)); } };
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };

(async () => {
  world.terminals = [{ address: "t1", title: "Mine" }, { address: "t2", title: "Other" }, { address: "box/t1", title: "Theirs" }];
  const page = new Routes();
  page.init({}, cx);
  const look = async (machine, agent, focus = "t2") => { Object.assign(world, { machine, agent, focus }); page.loadedAt = 0; page.look(cx); await settle(); };
  const sentTo = async (r = page.routes[0]) => {
    world.execs.length = 0;
    page.openAnnotate(r, cx);
    await settle();
    const a = world.execs.find((e) => e.args[1] === "start").args, at = a.indexOf("--terminal");
    page.preview.open = null;
    return at < 0 ? null : a[at + 1];
  };

  for (const [why, machine, agent, want] of [
    ["the same id on both machines, seen from the remote space", "box", "t1", "box/t1"],
    ["already qualified by its own machine", "box", "box/t1", "box/t1"],
    ["a third machine's", "box", "mini/t1", null],
    ["not an address", "box", "--force", null],
    ["no agent: the terminal in front", "box", null, "t2"],
    ["this computer's", null, "t1", "t1"],
    ["this computer's gateway naming a linked machine's", null, "box/t1", "box/t1"],
  ]) { await look(machine, agent); assert.equal(await sentTo(), want, why); }

  // The focus moved since the last look: the notes go where it is at the press.
  await look(null, null, "t1");
  world.focus = "box/t1";
  assert.equal(await sentTo(), "box/t1");

  // The space moved to another machine: a card taken before it keeps its own, the list empties, and a late answer is dropped.
  await look("box", "t1");
  const theirs = page.routes[0];
  world.execs.length = 0;
  page.flip(theirs, cx);
  await settle();
  let release;
  world.hold = new Promise((r) => { release = r; });
  page.loadedAt = 0; page.look(cx);
  Object.assign(world, { machine: null, agent: "t1" });
  page.look(cx);
  assert.deepEqual([page.routes.length, page.sel], [0, null], "no card of the other machine's stays");
  release(); world.hold = null;
  await settle();
  assert.deepEqual(page.routes.map((r) => r.machine), [null], "the other machine's late answer isn't this one's list");
  assert.equal(await sentTo(theirs), "box/t1");
  world.execs.length = 0;
  page.undo(cx);
  await settle();
  assert.deepEqual(world.execs.filter((e) => e.args[0] === "route").map((e) => [e.args[1], e.on]), [["restore", "box"]], "Undo goes back to its machine");
  page.look(cx); await settle();
  assert.deepEqual([page.routes[0].machine, await sentTo()], [null, "t1"]);

  // The same port at work on both machines: neither holds up the other's list or press, and each ends its own.
  const done = {};
  for (const at of ["box", "here"]) world.acting[at] = new Promise((r) => { done[at] = r; });
  const acted = () => world.execs.filter((e) => e.args[0] === "route").map((e) => e.on);
  await look("box", "t1");
  const far = page.routes[0];
  world.execs.length = 0;
  page.flip(far, cx);
  await look(null, "t1");
  const near = page.routes[0];
  assert.deepEqual([near?.machine, near?.key], [null, far.key], "this computer's list comes while the other machine works");
  page.flip(near, cx); page.flip(near, cx); page.flip(far, cx);
  assert.deepEqual(acted(), ["box", null], "each once");
  done.here(); await settle();
  page.flip(far, cx);
  assert.deepEqual(acted(), ["box", null], "this computer's end doesn't free the other's");
  page.flip(near, cx); await settle();
  assert.deepEqual(acted(), ["box", null, null], "its own is free again");
  done.box(); await settle();
  page.flip(far, cx); await settle();
  assert.deepEqual(acted(), ["box", null, null, "box"]);
  assert.equal(page.busy.size, 0);

  // Kill asks about one process. Whatever takes its place is never killed by that answer, nor by a button drawn for it.
  const ASK = "nexus-ports-killb-port-1", YES = "nexus-ports-kill-yes-port-1";
  const draw = () => { buttons = {}; page.render(cx); return buttons; };
  const ran = () => world.execs.filter((e) => e.args[0] === "route").map((e) => [e.on, ...e.args.slice(1, -1)]);
  page.filter = "all";
  const ask = async () => { Object.assign(world, { space: "Web", pid: 111, row: {}, twin: null }); await look("box", null); page.open = "port:1"; draw()[ASK].act(cx); const yes = draw()[YES]; world.execs.length = 0; return yes; };
  await ask(); await look("box", null);
  draw()[YES].act(cx); await settle();
  assert.deepEqual(ran(), [["box", "kill", "--port", "1", "--pid", "111"]], "a refresh that finds the same process keeps the question");
  for (const [why, next] of [["another process", { pid: 333 }], ["the same pid, another program", { row: { process: "python" } }], ["no process", { row: { pid: null } }],
    ["one that may not be killed", { row: { canKill: false } }], ["another port behind the link", { row: { upstreamPort: 9 } }], ["two processes on one card", { twin: { pid: 444, canKill: true } }]]) {
    const yes = await ask();
    Object.assign(world, next); await look("box", null);
    assert.equal(draw()[YES], undefined, `${why}: the question goes`);
    yes.act(cx); await settle();
    assert.deepEqual(ran(), [], `${why}: its old button does nothing`);
  }
  {
    const yes = await ask();
    world.pid = 333; await look("box", null);
    draw()[ASK].act(cx);
    yes.act(cx); await settle();
    assert.deepEqual(ran(), [], "the first answer isn't the second question's");
    draw()[YES].act(cx); await settle();
    assert.deepEqual(ran(), [["box", "kill", "--port", "1", "--pid", "333"]], "asked about itself, it can be");
  }
  {
    const yes = await ask();
    await look(null, null);
    yes.act(cx); await settle();
    await look("box", null);
    assert.equal(draw()[YES], undefined, "there and back, it isn't asked again");
    assert.deepEqual(ran(), [], "dropped with its machine, the old button does nothing");
  }

  // The question holds its row open, and folding the row drops it.
  await ask();
  page.unfold(page.routes[0], false, cx);
  assert.deepEqual([page.confirmKill, page.isOpen(page.routes[0]), draw()[ASK]], [null, false, undefined]);
  page.sel = "port:1"; page.key({ keystroke: "x" }, cx);
  assert.ok(page.isOpen(page.routes[0]) && draw()[YES], "asked by key, a folded row shows it");
  page.key({ keystroke: "escape" }, cx);
  assert.equal(page.isOpen(page.routes[0]), false, "and folds again when it's put away");

  // Only the gateway's word that this very process ended says Killed. Anything else says so, reads the list again and asks nothing
  // and signals nothing by itself: the next Kill is asked and confirmed anew.
  const said = (doc, code = 0) => ({ code, stdout: doc === null ? "" : JSON.stringify(doc), stderr: "" });
  for (const [why, answer, title] of [
    ["ended", said({ ok: true, port: 1, pid: 111, killed: true }), null],
    ["still alive", said({ ok: true, port: 1, pid: 111, killed: false }), /is still running$/],
    ["no word of it", said({ ok: true, port: 1, pid: 111 }), /^Couldn't confirm/],
    ["not a yes or no", said({ ok: true, port: 1, pid: 111, killed: "true" }), /^Couldn't confirm/],
    ["about another process", said({ ok: true, port: 1, pid: 333, killed: true }), /^Couldn't confirm/],
    ["no ok", said({ pid: 111, killed: true }), /^Couldn't confirm/],
    ["no answer", said(null), /^Couldn't confirm/],
    ["timed out", { code: -1, stdout: "", stderr: "Error: timed out" }, /^Couldn't confirm/],
    ["refused", said({ ok: false, error: "refusing: pid 111 does not listen" }, 1), /^Couldn't kill/],
  ]) {
    const yes = await ask();
    Object.assign(world, { killed: answer, notes: [] }); page.notice = null;
    let end;
    world.acting.box = new Promise((r) => { end = r; });
    page.sel = "port:1";
    yes.act(cx);
    page.key({ keystroke: "x" }, cx);
    assert.equal(page.confirmKill, null, `${why}: not asked again before the answer`);
    end(); await settle();
    assert.equal(page.notice?.text ?? null, title ? null : "Killed box", why);
    assert.equal(world.notes.length, title ? 1 : 0, why);
    if (title) assert.match(world.notes[0].title, title, why);
    assert.equal(world.execs.at(-1).args[0], "routes", `${why}: the list is read again`);
    page.look(cx); await settle(); page.undo(cx); yes.act(cx); await settle();
    assert.deepEqual(ran(), [["box", "kill", "--port", "1", "--pid", "111"]], `${why}: one signal, no retry`);
    assert.equal(draw()[YES], undefined, `${why}: no question left open`);
    if (!title) continue;
    draw()[ASK].act(cx); draw()[YES].act(cx); await settle();
    assert.equal(ran().length, 2, `${why}: asked and confirmed anew, it can be`);
  }
  Object.assign(world, { killed: null, acting: {} });

  // A pin is its space's: Undo in another space, on this machine or another, changes the one it was made in.
  for (const [action, back] of [["pin", "unpin"], ["unpin", "pin"]]) for (const to of ["box", null]) {
    Object.assign(world, { space: "Web", pid: 111, row: {}, twin: null });
    await look("box", null);
    page.run(action, page.routes[0], cx); await settle();
    world.space = "Api"; await look(to, null);
    world.execs.length = 0;
    page.undo(cx); await settle();
    assert.deepEqual(ran(), [["box", back, "--key", "port:1", "--space", "Web"]], `${action}, then Undo from Api on ${to ?? "this computer"}`);
  }
  // A QR code is a Tailnet link's: a port without one opens no sheet, and one that stops being shared closes its own.
  {
    const show = async (row) => { Object.assign(world, { space: "Web", pid: 111, row, twin: null }); await look(null, null); page.sel = "port:1"; page.key({ keystroke: "q" }, cx); return page.qr; };
    assert.equal(await show({ tailnetUrl: null }), null);
    assert.equal(await show({}), "port:1");
    world.row = { tailnetUrl: null }; await look(null, null);
    assert.equal(page.qr, null);
    world.row = {};
  }
  // A read still on its way when a newer one was asked for is dropped, so an action's row never turns back for a moment.
  {
    let end;
    world.hold = new Promise((r) => { end = r; });
    world.pid = 1000; page.load(cx);
    world.hold = null;
    world.pid = 2000; page.load(cx); await settle();
    assert.equal(page.routes[0].pid, 2000);
    end(); await settle();
    assert.deepEqual([page.routes[0].pid, page.loading], [2000, false]);
  }
  // A space picked while the last one's list is still being read: its own is read at once, and the older answer is dropped.
  {
    let end;
    Object.assign(world, { machine: null, space: "Web", pid: 1, hold: new Promise((r) => { end = r; }) });
    page.loadedAt = 0; page.look(cx);
    Object.assign(world, { space: "Api", pid: 2, hold: null }); world.execs.length = 0;
    page.look(cx); await settle();
    assert.deepEqual(world.execs.map((e) => e.args[e.args.indexOf("--space") + 1]), ["Api"]);
    end(); await settle();
    assert.equal(page.routes[0].pid, 2);
  }
  // The machine named in the head goes with its list.
  page.meta = { machine: "here", dashboardUrl: "https://here/" };
  {
    let end;
    Object.assign(world, { machine: "box", hold: new Promise((r) => { end = r; }) }); page.look(cx);
    assert.equal(page.meta.machine, null);
    Object.assign(world, { machine: null, hold: null }); page.look(cx); await settle();
    end(); await settle();
  }
  // A picked row that the filter leaves out takes no key.
  page.filter = "hidden"; page.sel = "port:1"; page.confirmKill = null; world.execs.length = 0;
  page.key({ keystroke: "e" }, cx); page.key({ keystroke: "x" }, cx); await settle();
  assert.deepEqual([ran(), page.confirmKill], [[], null]);
  page.filter = "all";
  // The QR sheet is for a Tailnet link: no key opens it without one, and it goes when its link does.
  page.sel = "port:1"; page.key({ keystroke: "q" }, cx);
  assert.equal(page.qr, "port:1");
  world.row = { tailnetUrl: null, status: "local" }; page.load(cx); await settle();
  assert.equal(page.qr, null, "its link went");
  page.key({ keystroke: "q" }, cx);
  assert.equal(page.qr, null, "no link, no sheet");
  world.row = {};
  Object.assign(world, { machine: "box", row: { tailnetUrl: null, status: "local" } }); await look("box", null);
  page.sel = page.open = "port:1"; world.execs.length = 0;
  for (const keystroke of ["enter", "a", "o"]) page.key({ keystroke }, cx);
  await settle();
  assert.deepEqual([page.preview.isOpen(), world.execs, draw()["nexus-ports-preview-port-1"]], [false, [], undefined], "nothing opens this computer's port for it");
  await Promise.all(jobs.slice(1));
  console.log("routes targets ok");
})().catch((e) => { console.error(e); process.exit(1); });
