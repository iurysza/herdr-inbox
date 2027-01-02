// The whole Inbox over made-up agents: what Undo runs with, where putting away goes on to, where a lifted row's gap opens, and
// the clock of a working Chief.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const kit = require("./check-kit.js");

const element = kit.elements({ args: "auto" }), noop = () => null;
const t = new Proxy({}, { get: () => "#77777f" });
const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const source = kit.bundle(read);

// A cx from an event handler is dead once the handler returns, as Herdr's is; a task's own lives on.
function context(jobs) {
  let dead = false;
  const live = () => { if (dead) throw new Error("stale cx"); };
  return { end: () => { dead = true; }, notify: live, stop_propagation: live, bind_keys: live,
    spawn: (fn) => { live(); jobs.push(Promise.resolve(fn(context(jobs)))); }, focus_handle: () => ({ is_focused: () => false, focus() {}, release() {} }),
    timer: { after: () => { live(); return { cancel: noop }; }, every: () => { live(); return { cancel: noop }; } } };
}

function inbox(agents, settings = {}, pins = []) {
  const now = Date.now(), jobs = [], ran = [], labels = [], stored = {}, shared = { "nexus.settings": settings, "nexus.pins": pins }, props = {}, answer = { code: 0, stderr: "" };
  const pi = { name: "Pi", key: "pi", agent: true };
  const terminals = agents.map((a) => ({ address: a.address, state: "live", status: a.status ?? "idle", status_ms: now - a.ago * 60000, program: pi, labels: a.labels ?? {}, turn: 1, title: a.address }));
  const live = agents.map((a) => ({ address: a.address, space: "s", space_name: "s", status: a.status ?? "idle", focused: Boolean(a.focused), program: pi, tab: `tab-${a.address}`, title: a.address }));
  const panes = agents.map((a) => ({ pane: `p-${a.address}`, terminal: a.address, tab: `tab-${a.address}`, space: "s" }));
  stored.changes = JSON.stringify(Object.fromEntries(agents.map((a) => [a.address, { s: a.status === "working" ? "working" : a.status === "blocked" ? "blocked" : "idle", at: now - a.ago * 60000, turn: 1 }])));
  const field = () => ({ on: noop, value: () => "", set_value: noop, focus: noop });
  const c = vm.createContext({
    div: () => element("div"), svg: (s) => element("svg", s), image: (s) => element("image", s), h_flex: () => element("h"), v_flex: () => element("v"),
    Popup: { new: (id, child) => element("popup").id(id).child(child) }, Popover: { new: (id) => element("popover").id(id) },
    Select: {}, Input: { new: () => element("input") }, NumberInput: {}, InputState: { new: field }, View: class {}, Buffer,
    ScrollHandle: { new: () => ({ release() {}, scroll_to_item: noop }) },
    settings: () => ({ zoom: 1 }), props: () => props, run: (...a) => { ran.push(kit.plain(a)); }, nextCommand: () => new Promise(noop),
    agents: () => live, terminals: () => terminals, panes: () => panes, spaces: () => [{ id: "s", name: "s", machine: null, tabs: panes.map((p) => ({ id: p.tab })) }],
    knownAgents: async () => [], machines: () => [], focused: () => null, layout: () => null, home: () => "/tmp", appHome: () => "/tmp", keys: () => [], theme: () => t,
    shared: (k) => shared[k] ?? null, setShared: (k, v) => { shared[k] = v; }, setAgentOrder: noop, checking: () => false, readTextFile: async () => "",
    hc: async (args) => { if (args[0] === "label") labels.push(kit.plain(args)); return args[0] === "label" ? answer : { code: 1 }; }, exec: async () => ({ code: 1, stdout: "" }),
    notify: noop, openOverlay: noop, closeOverlay: noop,
    window: Object.assign(() => ({ platform: "macos", visible: true, active: true }), { mouse_position: () => ({ x: 0, y: 0 }), viewport_size: () => ({ width: 1200, height: 800 }) }),
    localStorage: { getItem: (k) => stored[k] ?? null, setItem: (k, v) => { stored[k] = v; } },
  });
  vm.runInContext(source + "\nglobalThis.api = { inboxActions, inboxDrag };", c);
  const view = new c.Mod(), act = (fn) => { const cx = context(jobs); try { return fn(cx); } finally { cx.end(); } };
  view.init({}, context([]));
  const settle = async () => { while (jobs.length) await jobs.shift(); };
  return { view, api: c.api, props, shared, act, ran, labels, answer, settle, draw: () => view.render(context([])) };
}

(async () => {
  // Undo and a refused write come long after the click that settled: neither may use the click's cx.
  {
    const h = inbox([{ address: "a", ago: 5, focused: true }, { address: "b", ago: 9 }]);
    h.draw();
    h.act((cx) => h.view.settleKey(cx));
    await h.settle();
    assert.match(h.labels.at(-1).join(" "), /settled=\d/);
    await h.view.undo(context([]));
    await h.settle();
    assert.equal(h.view.pending.settled.a, "", "Undo takes the label off");

    h.answer.code = 1;
    h.act((cx) => h.view.settleKey(cx));
    await h.settle();
    assert.equal(h.view.notice?.live ?? false, false, "a refused Settle takes its notice down");
  }

  // Putting away goes on to the card drawn next, Working at the top or the bottom, and never to crew without a pane.
  for (const [workingPosition, next] of [["top", "work"], ["bottom", "b"]]) {
    const h = inbox([{ address: "pin", ago: 1, focused: true }, { address: "b", ago: 2 }, { address: "work", ago: 3, status: "working" }], { workingPosition }, ["pin"]);
    h.view.workOpen = h.view.workTopOpen = true;
    h.props.home = "nexus-tabs.home"; h.shared["nexus.settings"].afterAway = "next";
    const model = h.view.compute(context([]), false);
    model.cards.splice(1, 0, { address: "peeked", peek: true });
    h.act((cx) => h.api.inboxActions(h.view, model).settle([model.pinned[0]], cx));
    assert.deepEqual(h.ran.at(-1), ["agent.focus", { terminal: next }], `Working at the ${workingPosition}`);
  }

  // A row lifted out of Pinned: its gap opens where the list's own order will put it.
  const gap = (ordering) => {
    const h = inbox([{ address: "pin", ago: 1 }, { address: "unread", ago: 50, status: "done" }, { address: "old", ago: 90 }], {}, ["pin"]);
    h.view.ordering = ordering;
    h.view.drag = { from: "pin", moved: true, height: 78, grab: 0, y: 300, target: { section: "active" } };
    const model = h.view.compute(context([]), false);
    return h.api.inboxDrag(h.view, t, model, h.api.inboxActions(h.view, model)).plan.gap;
  };
  assert.equal(gap("priority"), "old", "under an unread Done, which leads whatever its age");
  assert.equal(gap("updated"), "unread", "by time alone when sorted so");

  // Dropped, it slides on from where the pointer left it: below the Chief's slot, and as far down as the list is scrolled.
  {
    const h = inbox([{ address: "chief", ago: 1, labels: { "project.role": "chief" } }, { address: "a", ago: 2 }, { address: "b", ago: 3 }]);
    const slot = kit.find(h.draw(), "inbox-chief-slot");
    kit.fire(slot, "on_size_change", { height: 65, width: 280 }, context([]));
    h.view.listScroll.offset = () => ({ x: 0, y: 200 });
    h.view.drag = { from: "b", moved: true, height: 78, grab: 10, y: 400, target: null };
    const model = h.view.compute(context([]), false), drag = h.api.inboxDrag(h.view, t, model, h.api.inboxActions(h.view, model));
    const root = drag.root(element());
    root.handlers["on_mouse_up:left"]({}, context([]));
    assert.deepEqual(kit.plain(h.view.landed), { key: "b", y: 400 - 10 - 32 - 65 + 200 });
  }

  // A working Chief's seconds move on as a card's do.
  {
    const h = inbox([{ address: "chief", ago: 0.2, status: "working", labels: { "project.role": "chief" } }]);
    h.draw();
    assert.ok(h.view.clockAt <= Date.now() + 1000);
  }
  // A sweep takes the rows it crosses, not those folded away between them.
  {
    const h = inbox([{ address: "a", ago: 1 }, { address: "b", ago: 2 }, { address: "c", ago: 3 }]);
    const model = h.view.compute(context([]), false);
    model.visibleOut = model.out.filter((a) => a.address !== "b");
    h.view.sweep = { action: "settle", origin: "a", at: { x: 0, y: 0 }, moved: true, keys: ["a"] };
    const drag = h.api.inboxDrag(h.view, t, model, h.api.inboxActions(h.view, model)), row = drag.row(element(), model.out[2], noop);
    row.handlers.on_mouse_move({}, context([]));
    assert.deepEqual(kit.plain(h.view.sweep.keys), ["a", "c"]);
  }

  console.log("ok: the Inbox's Undo, next card, drag, sweep and clock");
})().catch((e) => { console.error(e); process.exit(1); });
