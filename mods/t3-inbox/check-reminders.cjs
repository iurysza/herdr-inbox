// reminders.js and its shelf in list-view.js: what `nexus remind` answers, a machine without it, the actions, and where the shelf stands.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const kit = require("./check-kit.js");

const { find, walk, strings, fire, plain } = kit;
const element = kit.elements({ args: "auto", adds: ["child", "content", "trigger"] });
const t = new Proxy({}, { get: (_t, key) => key === "ansi1" ? "#e06c6c" : "#77777f" });
const noop = () => null, stored = {};
let answer = async () => ({ code: 0, stdout: "{}" }), linked = [];
const execs = [];
const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const ctx = vm.createContext({
  div: () => element("div"), svg: (s) => element("svg", s), image: (s) => element("image", s), h_flex: () => element("h"), v_flex: () => element("v"),
  Popup: { new: (id, trigger) => element("popup").id(id).child(trigger) }, Popover: { new: (id) => element("popover").id(id) },
  Select: {}, Input: { new: () => element("input") }, NumberInput: {}, InputState: {}, View: class {}, Buffer,
  settings: () => ({ zoom: 1 }), props: () => ({}), run: noop, terminals: () => [], spaces: () => [], shared: noop, setShared: noop, agents: () => [], panes: () => [],
  checking: () => false, readTextFile: async () => "", appHome: () => "/tmp", keys: () => [], theme: () => t, layout: () => null, focused: () => null,
  hc: async () => ({ code: 1 }), notify: () => { throw new Error("a reminder never raises a notice"); }, openOverlay: noop, closeOverlay: noop,
  machines: () => linked, exec: (cmd, args, opts) => { execs.push([cmd, args, opts.on]); return answer(args, opts.on); },
  window: Object.assign(() => ({ platform: "macos", visible: true, active: true }), { mouse_position: () => ({ x: 0, y: 0 }), viewport_size: () => ({ width: 1200, height: 800 }) }),
  localStorage: { getItem: noop, setItem: (k, v) => { stored[k] = v; } },
});
vm.runInContext(kit.bundle(read, "list-view.js") + "\ninboxTop = () => null;\nglobalThis.api = { inboxList, parseReminders, orderReminders, reminderWhen, remindersClock, remindersTracker, reminderMark };", ctx);
const api = ctx.api;

const now = Date.now(), at = (m) => new Date(now + m * 60000).toISOString();
const raw = [
  { id: "rem--p", kind: "routine", status: "paused", nextRunAt: at(1), terminal: "t1", terminalAlive: true, message: "paused one" },
  { id: "rem--w", kind: "after", status: "waiting", watchTerminal: "t3xx", terminal: "t1", terminalAlive: true, message: "waiting one" },
  { id: "rem--a", kind: "oneshot", status: "active", nextRunAt: at(14), terminal: "t1", terminalAlive: true, project: "ai", message: "Check\n CI" },
  { id: "rem--d", kind: "oneshot", status: "active", nextRunAt: at(90), terminal: "t9", terminalState: "dead", message: "dead one" },
];
const ok = (list) => ({ code: 0, stdout: JSON.stringify({ reminders: list }), stderr: "" });

// The answer.
{
  const list = api.orderReminders(api.parseReminders(ok([...raw, { id: "proj--ai--janitor" }, { id: "--all" }, { id: "rem--x", status: "ended" }, null])));
  assert.deepEqual(plain(list.map((r) => r.id)), ["rem--a", "rem--d", "rem--w", "rem--p"], "next due, waiting, paused; no crew, no junk");
  assert.deepEqual(plain(list.map((r) => api.reminderWhen(r, now))), ["in 14m", "in 1h 30m", "after t3xx", "paused"]);
  assert.deepEqual(plain(list.map((r) => r.alive)), [true, false, true, true]);
  assert.equal(list[0].message, "Check CI");
  assert.equal(api.reminderWhen(list[0], now + 14 * 60000), "due");
  assert.equal(api.remindersClock([list[0]], now), now + 60000);
  assert.equal(api.remindersClock([list[2], list[3]], now), Infinity, "nothing counting down, nothing to redraw");
  assert.equal(api.parseReminders(ok(raw), "jetson")[2].address, "jetson/t1", "a linked machine's terminal goes by its address here");
  for (const bad of [null, { code: 2, stdout: "", stderr: 'Error [USAGE]: unknown subcommand "remind"' }, { code: 2, stdout: JSON.stringify({ reminders: raw }) }, { code: 0, stdout: "nope" }, { code: 0, stdout: "null" }, { code: 0, stdout: '{"reminders":{}}' }])
    assert.deepEqual(plain(api.parseReminders(bad)), [], "any failure is no reminders");
}

const jobs = [];
const cx = { notify() { cx.drawn++; }, drawn: 0, spawn: (fn) => { jobs.push(fn(cx)); }, stop_propagation: noop, timer: { after: () => ({ cancel: noop }), every: () => ({ cancel: noop }) } };
const flush = async () => { while (jobs.length) await jobs.shift(); };

(async () => {
  // Without `nexus remind`, or with no nexus at all: quiet, and still asking.
  for (const fails of [async () => ({ code: 2, stdout: "", stderr: "unknown subcommand" }), async () => { throw new Error("ENOENT"); }]) {
    answer = fails;
    const quiet = api.remindersTracker();
    cx.drawn = 0;
    quiet.tick(cx); await flush();
    assert.deepEqual([quiet.list().length, cx.drawn], [0, 0], "no reminders and nothing redrawn");
  }

  // Each machine that's ready is asked; one that goes takes its reminders with it.
  linked = [{ name: null, layout: "ready" }, { name: "jetson", layout: "ready" }, { name: "off", layout: "unavailable" }];
  answer = async (_a, on) => ok(on ? [raw[2]] : raw);
  const tracker = api.remindersTracker();
  execs.length = 0;
  tracker.tick(cx); await flush();
  assert.deepEqual(plain(execs), [["nexus", ["remind", "list", "--all", "--json"], null], ["nexus", ["remind", "list", "--all", "--json"], "jetson"]]);
  assert.equal(tracker.list().length, 5);
  assert.deepEqual(plain(tracker.forAddress("t1").map((r) => r.id)), ["rem--a", "rem--w"], "a terminal's leave out the paused");
  linked = [];
  tracker.tick(cx); await flush();
  assert.equal(tracker.forAddress("jetson/t1").length, 0);

  // The mark on a terminal's row.
  const view = { hot: null, revealDrawn: noop, cancelReveal: noop, remindersOpen: false, rowH: {}, workOpen: false, limit: 5, listH: 800, reminders: tracker, fs: { handles: new Map(), free: [], own: new Set(), modal: false } };
  assert.deepEqual(plain(strings(api.reminderMark(view, t, "t1", { now, ghost: true }))), ["2"]);
  assert.equal(api.reminderMark(view, t, "t2", { now }), null, "none, no mark");

  // The shelf: below Working, above Snoozed and Settled, folded until asked.
  const went = [], agent = (address) => ({ address, status: "idle" }), nap = [agent("n1")], put = [agent("s1")], work = [agent("w1")];
  const model = { now, list: [agent("a1")], every: [], sp: [], ps: [{ terminal: "t1" }], scope: [], filters: {}, kids: new Map(), running: () => false, started: () => 0,
    pinned: [], out: [], work, nap, put, busyRows: [], napRows: [], busy: () => false, viewing: () => false };
  const drag = { d: null, dragging: false, plan: null, cardH: 78, rows: [], hot: () => false, aim: noop, gap: () => null, others: (x) => x, placeholder: noop, boundary: noop, pinTo: noop, lane: () => [] };
  const draw = () => api.inboxList(view, t, model, drag, { card: () => element(), slim: () => element(), go: (a) => went.push(plain(a)) }, cx).list;
  const nav = () => plain(view.navItems.map((x) => x.id));
  const heads = ["working-header", "reminders-header", "snoozed-header", "settled-header"];
  let list = draw();
  assert.deepEqual(nav(), heads);
  assert.deepEqual(walk(list).map((n) => n.key).filter((k) => heads.includes(k)), heads, "drawn in the order the keys go");
  assert.deepEqual(plain(strings(find(list, "reminders-header"))), ["Reminders", "4"]);
  assert.equal(find(list, "reminders-header").style.accessibility_label, "Show reminders");
  const shelfStyle = (id) => { const { accessibility_label, ...style } = find(list, id).style; return plain(style); };
  assert.deepEqual(shelfStyle("reminders-header"), shelfStyle("snoozed-header"), "its header is the other shelves'");
  fire(find(list, "reminders-header"), "on_click", {}, cx);
  assert.equal(stored["reminders.open"], "true");
  list = draw();
  assert.deepEqual(nav().slice(1, 6), ["reminders-header", ...["rem--a", "rem--d", "rem--w", "rem--p"].map((id) => `reminder-rem::${id}`)]);
  assert.ok(view.navItems.slice(2, 6).every((x) => x.parentId === "reminders-header"));
  const spots = view.motion.at;
  assert.ok(spots.get("m:working").y < spots.get("m:reminders").y && spots.get("rem::rem--p").y < spots.get("m:snoozed").y, "where motion thinks they are too");
  view.navItems[1].toggle(false, cx);
  assert.equal(stored["reminders.open"], "false", "the keys fold it as a click does");
  view.navItems[1].toggle(true, cx);

  // A click goes to a live terminal; a closed one goes nowhere.
  const row = (id) => find(draw(), `reminder-rem::${id}`);
  fire(row("rem--a"), "on_click", {}, cx);
  fire(row("rem--d"), "on_click", {}, cx);
  assert.deepEqual(went, [{ address: "t1", peek: false }]);
  assert.ok(strings(row("rem--a")).includes("t1 · ai") && strings(row("rem--d")).includes("t9 closed"));

  // The actions, and a read straight after each.
  const press = async (id, act) => { fire(row(id), "on_hover", true, cx); fire(find(row(id), `reminder-rem::${id}-${act}`), "on_click", {}, cx); await flush(); };
  execs.length = 0;
  await press("rem--a", "snooze"); await press("rem--a", "pause"); await press("rem--p", "pause");
  await press("rem--a", "cancel");
  assert.equal(execs.length, 6, "Cancel waits for a second press");
  await press("rem--a", "cancel");
  assert.deepEqual(plain(execs.map((e) => e[1]).filter((a) => a[1] !== "list")), [["remind", "snooze", "rem--a", "+15m"], ["remind", "pause", "rem--a"], ["remind", "resume", "rem--p"], ["remind", "cancel", "rem--a"]]);
  assert.equal(execs.filter((e) => e[1][1] === "list").length, 4);
  answer = async (args) => args[1] === "list" ? ok(raw) : { code: 1, stdout: "", stderr: "Error" };
  await press("rem--a", "pause");
  assert.ok(strings(row("rem--a")).includes("Couldn't pause"), "a refused action says so on its row alone");

  // A read under way when something changes is thrown away for a newer one.
  let release;
  const held = new Promise((r) => { release = r; });
  let reads = 0;
  answer = async (args) => { if (args[1] !== "list") return { code: 0 }; if (reads++ === 0) { await held; return ok(raw); } return ok([]); };
  tracker.tick(cx);
  tracker.act(cx, tracker.list()[0], "cancel");
  await jobs[1];
  release(); await flush();
  assert.equal(tracker.list().length, 0, "the older answer doesn't bring a cancelled one back");
  list = draw();
  assert.equal(find(list, "reminders-header"), null, "no reminders, no shelf");
  console.log("ok: reminders normalize, order, degrade to none, act and stand on their own shelf");
})().catch((e) => { console.error(e); process.exit(1); });
