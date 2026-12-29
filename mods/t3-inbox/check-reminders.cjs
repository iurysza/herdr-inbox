// reminders.js in the whole Inbox: what `nexus remind` answers, a machine without it, whose card each reminder is on as filters,
// machines and answers change, and its actions.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const kit = require("./check-kit.js");

const { find, walk, strings, fire, plain } = kit;
const element = kit.elements({ args: "auto", adds: ["child", "content", "trigger"] });
const t = new Proxy({}, { get: (_t, key) => key === "ansi1" ? "#e06c6c" : "#77777f" });
const noop = () => null, stored = {}, sharedState = {}, execs = [], ran = [];
let answer = async () => ({ code: 0, stdout: "{}" }), linked = [], world = { agents: [], terminals: [], spaces: [], panes: [] };
const handle = () => ({ is_focused: () => false, focus() {}, release() {} });
const field = () => ({ on: noop, value: () => "", set_value: noop, focus: noop, focus_handle: handle, is_focused: () => false });
const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const ctx = vm.createContext({
  div: () => element("div"), svg: (s) => element("svg", s), image: (s) => element("image", s), h_flex: () => element("h"), v_flex: () => element("v"),
  Popup: { new: (id, trigger) => element("popup").id(id).child(trigger) }, Popover: { new: (id) => element("popover").id(id) },
  Select: {}, Input: { new: () => element("input") }, NumberInput: {}, InputState: { new: field }, View: class {}, Buffer,
  ScrollHandle: { new: () => ({ release() {}, scroll_to_item: noop }) },
  settings: () => ({ zoom: 1 }), props: () => ({}), run: (...a) => { ran.push(a); }, nextCommand: () => new Promise(() => {}),
  agents: () => world.agents, terminals: () => world.terminals, spaces: () => world.spaces, panes: () => world.panes, knownAgents: async () => [],
  shared: (k) => sharedState[k] ?? null, setShared: (k, v) => { sharedState[k] = v; }, setAgentOrder: noop,
  checking: () => false, readTextFile: async () => "", appHome: () => "/tmp", home: () => "/tmp", keys: () => [], theme: () => t, layout: () => null, focused: () => null,
  hc: async () => ({ code: 1 }), notify: () => { throw new Error("a reminder never raises a notice"); }, openOverlay: noop, closeOverlay: noop,
  machines: () => linked, exec: async (cmd, args, opts) => { if (cmd !== "nexus") return { code: 1, stdout: "" }; execs.push([args, opts.on]); return answer(args, opts.on); },
  window: Object.assign(() => ({ platform: "macos", visible: true, active: true }), { mouse_position: () => ({ x: 0, y: 0 }), viewport_size: () => ({ width: 1200, height: 800 }) }),
  localStorage: { getItem: (k) => stored[k] ?? null, setItem: (k, v) => { stored[k] = v; } },
});
vm.runInContext(kit.bundle(read) + "\nglobalThis.api = { parseReminders, orderReminders, remindersTracker };", ctx);
const api = ctx.api;

const now = Date.now(), at = (m) => new Date(now + m * 60000).toISOString();
const rem = (id, project, o = {}) => ({ id: `rem--${id}`, kind: "oneshot", status: "running", nextRunAt: at(14), terminal: "t1", terminalAlive: true, project, message: `say ${id}`, ...o });
const ok = (list) => ({ code: 0, stdout: JSON.stringify({ reminders: list }), stderr: "" });
const ids = (list) => plain(list.map((r) => r.id.replace("rem--", "")));

// The answer.
{
  const raw = [rem("p", "ai", { kind: "routine", status: "paused", nextRunAt: at(1) }), rem("w", "ai", { kind: "after", status: "waiting", nextRunAt: null, watchTerminal: "t3xx" }),
    rem("a", "ai", { status: "active", message: "Check\n CI" }), rem("r", "ai", { nextRunAt: null }), rem("d", null, { status: "active", nextRunAt: at(90), terminal: "t9", terminalState: "dead" })];
  const list = api.orderReminders(api.parseReminders(ok([...raw, { id: "proj--ai--janitor" }, { id: "--all" }, { id: "rem--x", status: "ended" }, null])));
  assert.deepEqual(ids(list), ["r", "a", "d", "w", "p"], "running, next due, waiting, paused; no crew, no junk");
  assert.deepEqual(plain(list.map((r) => r.alive)), [true, true, false, true, true]);
  assert.equal(list[1].message, "Check CI");
  assert.equal(api.parseReminders(ok(raw), "jetson")[2].address, "jetson/t1", "a linked machine's terminal goes by its address here");
  for (const bad of [null, { code: 2, stdout: "", stderr: 'Error [USAGE]: unknown subcommand "remind"' }, { code: 2, stdout: JSON.stringify({ reminders: raw }) }, { code: 0, stdout: "nope" }, { code: 0, stdout: "null" }, { code: 0, stdout: '{"reminders":{}}' }])
    assert.deepEqual(plain(api.parseReminders(bad)), [], "any failure is no reminders");
}

let jobs = [];
const cx = { notify() { cx.drawn++; }, drawn: 0, spawn: (fn) => { jobs.push(fn(cx)); }, stop_propagation: noop, focus_handle: handle, bind_keys: noop, timer: { after: () => ({ cancel: noop }), every: () => ({ cancel: noop }) } };
const flush = async () => { while (jobs.length) await jobs.shift(); };

// An await nothing settles would end the process quietly, as if all had passed.
let finished = false;
process.on("exit", (code) => { if (!code && !finished) { console.error("the check stopped before its end"); process.exitCode = 1; } });

(async () => {
  // Without `nexus remind`, or with no nexus at all: quiet, and still asking.
  for (const fails of [async () => ({ code: 2, stdout: "", stderr: "unknown subcommand" }), async () => { throw new Error("ENOENT"); }]) {
    answer = fails;
    const quiet = api.remindersTracker();
    cx.drawn = 0;
    quiet.tick(cx); await flush();
    assert.deepEqual([quiet.list().length, cx.drawn], [0, 0], "no reminders and nothing redrawn");
  }

  // Two projects here, and `ai` again on jetson, whose terminals have the same ids; `solo` is in no project.
  const pi = { name: "Pi", key: "pi", agent: true };
  const add = (address, space, status, labels, parent = null) => {
    world.terminals.push({ address, id: address.split("/").pop(), parent, state: "live", status, program: pi, labels, turn: 0, title: address });
    if (!parent) { world.agents.push({ address, space, space_name: space, status, program: pi, tab: `tab-${address}`, title: address }); world.panes.push({ pane: `p-${address}`, terminal: address, tab: `tab-${address}`, space }); }
  };
  const lead = (project) => ({ project, "project.role": "lead" }), worker = (project) => ({ project, "project.role": "worker" });
  add("t1", "s-ai", "idle", lead("ai")); add("t2", "s-ai", "idle", worker("ai"), "t1");
  add("t5", "s-web", "idle", lead("web")); add("jetson/t1", "s-jet", "idle", lead("ai")); add("solo", "s-solo", "idle", {});
  world.spaces = [["s-ai", null], ["s-web", null], ["s-jet", "jetson"], ["s-solo", null]].map(([id, machine]) => ({ id, name: id, machine, tabs: world.panes.filter((p) => p.space === id).map((p) => ({ id: p.tab })) }));
  linked = [{ name: null, layout: "ready" }, { name: "jetson", layout: "ready" }];
  const here = [
    rem("ai1", "ai", { terminal: "t2" }), rem("ai2", "ai", { nextRunAt: at(90), terminal: "t9", terminalAlive: false }), rem("ai3", "ai", { nextRunAt: at(100) }),
    // Not running, each its own way: none shows.
    rem("next", "ai", { status: "active" }), rem("due", "ai", { status: "active", nextRunAt: at(-1), terminalState: "working" }), rem("held", "web", { status: "paused" }), rem("wait", "web", { kind: "after", status: "waiting" }),
    rem("web1", "web", { terminal: "t5", nextRunAt: at(30) }),
    // Set by web for ai's terminal; by a project with no card; by none.
    rem("cross", "web", { terminal: "t1", nextRunAt: at(40) }), rem("ghost", "gone", { terminal: "t1" }), rem("none", null, { terminal: "t1" }), rem("solo", null, { terminal: "solo" }),
  ];
  let local = here, remote = [rem("jet1", "ai", { nextRunAt: at(50) })];
  answer = async (_a, on) => ok(on ? remote : local);

  const inbox = new ctx.Mod();
  const poll = async () => { inbox.reminders.tick(cx); await flush(); };
  inbox.init({}, cx);
  // Its command loops never end; the first read, begun with them, has.
  await new Promise((r) => setImmediate(r));
  jobs = [];
  await poll();
  execs.length = 0; await poll();
  assert.deepEqual(plain(execs), [[["remind", "list", "--all", "--json"], null], [["remind", "list", "--all", "--json"], "jetson"]], "each ready machine is asked");

  const draw = () => inbox.render(cx);
  const heads = () => Object.fromEntries(walk(draw()).filter((n) => /^automation-fold-(?!.*-arrow)/.test(n.key ?? "")).map((n) => [n.key.slice(16), strings(n)[1] ?? ""]));
  const rowsOf = (address) => walk(find(draw(), `card-${address}`)).filter((n) => /^reminder-rem:[^-]*--(\w+)$/.test(n.key ?? "")).map((n) => n.key.split("--").pop());
  const everyRow = () => walk(draw()).filter((n) => /^reminder-rem:[^-]*--(\w+)$/.test(n.key ?? "")).map((n) => n.key.split("--").pop()).sort();
  const all = { t1: "3", t5: "2", "jetson/t1": "" }, open = { t1: "", t5: "", "jetson/t1": "" }, shut = (want) => { for (const a of Object.keys(want)) toggle(a); assert.deepEqual(heads(), want); for (const a of Object.keys(want)) toggle(a); };
  const toggle = (address) => fire(find(draw(), `automation-fold-${address}`), "on_click", {}, cx);
  assert.deepEqual(heads(), open, "open by default");
  for (const address of Object.keys(all)) toggle(address);
  assert.deepEqual([heads(), everyRow()], [all, []], "each project's own count, folded; none for one alone");
  assert.deepEqual(JSON.parse(stored["automation.folded"]), { t1: true, t5: true, "jetson/t1": true }, "which are folded is kept by card");
  for (const address of Object.keys(all)) toggle(address);
  assert.deepEqual(rowsOf("t1"), ["ai1", "ai2", "ai3"]);
  assert.deepEqual(rowsOf("t5"), ["web1", "cross"], "one set for another project's terminal stays with who set it");
  assert.deepEqual(rowsOf("jetson/t1"), ["jet1"], "the same slug and terminal id on another machine are another project's");
  assert.deepEqual(everyRow(), ["ai1", "ai2", "ai3", "cross", "jet1", "web1"], "each once; none for no project, one with no card, or one not running");
  assert.ok(!walk(draw()).some((n) => /reminders-header/.test(n.key ?? "")), "no shelf");

  // No clock on the rows: solo's own is of no project.
  const marks = () => walk(draw()).filter((n) => /^reminder-mark-/.test(n.key ?? "") && n.kind !== "popup").map((n) => n.key.slice(14));
  assert.deepEqual([...new Set(marks())].sort(), [], "a Project's reminders are in its Automation, and a worker's in its details");

  // The filters: a hidden project's reminders go with its card, rows, counts and keys; back, they're as they were.
  const navs = () => plain(inbox.navItems.map((x) => x.id).filter((id) => /^(automation|reminder)-/.test(id)));
  const only = (set, want) => {
    const was = { scope: inbox.scope, machine: inbox.machine, titleFilter: inbox.titleFilter };
    Object.assign(inbox, set);
    assert.deepEqual(Object.keys(heads()).sort(), [...want].sort(), JSON.stringify(set));
    assert.equal(navs().filter((id) => id.startsWith("automation-fold-")).length, want.length, "the keys skip what's hidden");
    Object.assign(inbox, was);
  };
  only({ machine: ["jetson"] }, ["jetson/t1"]); only({ machine: [""] }, ["t1", "t5"]);
  only({ scope: ["s-web"] }, ["t5"]); only({ scope: ["s-solo"] }, []);
  only({ scope: ["s-ai"], machine: [""] }, ["t1"]); only({ scope: ["s-ai"], machine: ["jetson"] }, ["jetson/t1"]);
  only({ scope: ["s-web"], machine: ["jetson"] }, []);
  shut(all);
  world.terminals.find((k) => k.address === "t5").labels.settled = `${now}:0`;
  assert.deepEqual(Object.keys(heads()).sort(), ["jetson/t1", "t1"], "a settled project's go with its card");
  delete world.terminals.find((k) => k.address === "t5").labels.settled;
  // At work and folded away in Working, then unfolded.
  for (const x of [world.agents, world.terminals]) x.find((a) => a.address === "t5").status = "working";
  inbox.workOpen = false; draw(); inbox.changed.t5 = { ...inbox.changed.t5, s: "working" };
  assert.ok(!("t5" in heads()), "nor from inside the folded Working shelf");
  inbox.workOpen = true;
  assert.ok("t5" in heads());
  for (const x of [world.agents, world.terminals]) x.find((a) => a.address === "t5").status = "idle";
  inbox.changed.t5 = { ...inbox.changed.t5, s: "idle" };

  // The keys: under its card, folding as a click does.
  draw();
  const nav = (id) => inbox.navItems.find((x) => x.id === id), order = navs();
  assert.deepEqual(order.slice(order.indexOf("automation-fold-t1"), order.indexOf("automation-fold-t1") + 4), ["automation-fold-t1", "reminder-rem::rem--ai1", "reminder-rem::rem--ai2", "reminder-rem::rem--ai3"]);
  assert.equal(nav("automation-fold-t1").parentId, "card-t1");
  nav("automation-fold-t1").toggle(false, cx);
  assert.deepEqual(rowsOf("t1"), []);
  nav("automation-fold-t1").toggle(true, cx);

  // A click goes to the terminal of its own machine: a pane is focused, one without peeks, a closed one goes nowhere.
  const key = (id, on = "") => `reminder-rem:${on}:rem--${id}`, row = (id, on) => find(draw(), key(id, on));
  const over = (id, on) => fire(row(id, on), "on_hover", true, cx);
  const press = (id, on) => { ran.length = 0; fire(row(id, on), "on_click", {}, cx); return plain(ran); };
  assert.deepEqual(press("ai1"), [["terminal.peek", { terminal: "t2" }]]);
  assert.ok(JSON.stringify(press("jet1", "jetson")).includes('"jetson/t1"'));
  assert.deepEqual(press("ai2"), []);
  over("ai2"); inbox.details = key("ai2");
  assert.ok(strings(row("ai2")).some((x) => x.includes("closed")), "its details say so");
  inbox.details = null;

  // The actions run where the reminder is, with a read of that machine straight after.
  const act = async (id, verb, on) => { over(id, on); fire(find(draw(), `${key(id, on)}-${verb}`), "on_click", {}, cx); await flush(); };
  execs.length = 0;
  await act("ai1", "pause"); await act("jet1", "pause", "jetson");
  await act("ai1", "cancel");
  assert.equal(execs.length, 4, "Cancel waits for a second press");
  await act("ai1", "cancel");
  assert.deepEqual(plain(execs.filter(([a]) => a[1] !== "list")), [[["remind", "pause", "rem--ai1"], null], [["remind", "pause", "rem--jet1"], "jetson"], [["remind", "cancel", "rem--ai1"], null]]);
  assert.deepEqual(execs.filter(([a]) => a[1] === "list").map((e) => e[1]), [null, "jetson", null]);

  // Armed, then filtered away: back, one press doesn't cancel.
  await act("ai1", "cancel");
  assert.ok(inbox.reminderArmed);
  inbox.scope = ["s-web"]; draw(); inbox.scope = [];
  assert.equal(inbox.reminderArmed, null);
  assert.equal(inbox.hovered, null, "nor is it still hovered");

  answer = async (args, on) => args[1] === "list" ? ok(on ? remote : local) : { code: 1, stdout: "", stderr: "Error" };
  await act("ai1", "pause");
  fire(row("ai1"), "on_hover", false, cx);
  assert.ok(strings(row("ai1")).includes("Couldn't pause"), "a refused action says so on its row alone");
  assert.ok(!strings(row("jet1", "jetson")).includes("Couldn't pause"));

  // A read under way when something changes is thrown away for a newer one.
  let release, held = new Promise((r) => { release = r; }), reads = 0;
  answer = async (args, on) => { if (args[1] !== "list") return { code: 0 }; if (!on && reads++ === 0) { await held; return ok(here); } return ok(on ? remote : [here.find((r) => r.id === "rem--web1")]); };
  inbox.reminders.tick(cx);
  inbox.reminders.act(cx, inbox.reminders.list().find((r) => r.id === "rem--ai1"), "cancel");
  await jobs.at(-1);
  release(); await flush();
  assert.deepEqual(Object.keys(heads()).sort(), ["jetson/t1", "t5"], "the older answer doesn't bring a cancelled one back");

  // A machine that goes while it answers takes its reminders with it, however late the answer.
  held = new Promise((r) => { release = r; });
  answer = async (_a, on) => { if (on) { await held; return ok(remote); } return ok(local); };
  inbox.reminders.tick(cx);
  linked = [{ name: null, layout: "ready" }, { name: "jetson", layout: "unavailable" }];
  inbox.reminders.tick(cx); release(); await flush();
  assert.equal(inbox.reminders.list().filter((r) => r.on === "jetson").length, 0);
  assert.deepEqual(Object.keys(heads()).sort(), ["t1", "t5"]);
  local = here.map((r) => ({ ...r, status: "active" })); await poll();
  assert.deepEqual(heads(), {}, "run and scheduled again, no line on any card");
  local = [here[0]]; await poll();
  assert.deepEqual(heads(), { t1: "" }, "started, it's back");
  await inbox.close();
  finished = true;
  console.log("ok: reminders stand on their own project's card alone, through filters, machines and late answers, and act where they are");
})().catch((e) => { console.error(e); process.exit(1); });
