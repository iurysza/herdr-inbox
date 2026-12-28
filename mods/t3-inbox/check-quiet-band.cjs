// A Project's card at rest, at work, folded and hovered: its header, its workers, its one Automation band, and what its crew's roster does.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const kit = require("./check-kit.js");

const element = kit.elements({ args: "auto", adds: ["child", "content", "trigger"] });
const { find, walk, strings, fire, plain } = kit;
const t = { foreground: "#eeeeef", muted: "#96989c", dim: "#65696f", accent: "#96b2d7", chrome: "#111720", background: "#111720", popover: "#1c1c1f",
  border: "#2c2c2f", selected: "#ffffff24", hover: "#ffffff14", input: "#26262a", solid: "#ffffff", solid_foreground: "#000000", raised: "#252529",
  working: "#e5c07b", blocked: "#d46a6a", ansi1: "#d46a6a", ansi3: "#d4a656", ansi2: "#8bc47a", idle: "#65696f" };
const noop = () => null, ran = [], execs = [], stored = {};
let layoutSettings, linked = [], answer = async () => ({ code: 1, stdout: "" });
const handle = () => ({ is_focused: () => false, focus() {} });
const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const ctx = vm.createContext({
  div: () => element("div"), svg: (s) => element("svg", s), image: (s) => element("image", s), h_flex: () => element("h"), v_flex: () => element("v"),
  Popup: { new: (id, trigger) => element("popup").id(id).child(trigger) }, Popover: { new: (id) => element("popover").id(id) },
  Select: {}, Input: {}, NumberInput: {}, InputState: {}, Buffer, createHash: noop,
  settings: () => ({ zoom: 1 }), props: () => ({}), run: (...a) => { ran.push(a); }, terminals: () => [], spaces: () => [], panes: () => [], agents: () => [],
  shared: (key) => (key === "t3.settings" ? layoutSettings : null), setShared: noop, checking: () => false, readTextFile: async () => "", appHome: () => "/tmp",
  exec: async (cmd, args, o) => { if (cmd !== "nexus") return { code: 1, stdout: "" }; execs.push([args.join(" "), o.on]); return answer(args, o.on); },
  keys: () => [], theme: () => t, closeOverlay: noop, openOverlay: noop, layout: () => null, machines: () => linked, focused: () => null, hc: async () => ({ code: 1 }), notify: noop,
  window: Object.assign(() => ({ platform: "macos", visible: true, active: true }), { mouse_position: () => ({ x: 0, y: 0 }), viewport_size: () => ({ width: 1200, height: 800 }) }),
  localStorage: { getItem: noop, setItem: (k, v) => { stored[k] = v; } },
});
vm.runInContext(kit.bundle(read, "row-view.js") + "\nglobalThis.api = { inboxRowView, rollup, elapsed, contrast, metaColor, opaqueOver, parseRoster, crewItems, nextClock, rosterTracker, carryLate, reminderState, sinceSeen };", ctx);
const { api } = ctx;

const now = Date.parse("2026-12-28T12:00:00Z"), MIN = 60000;
const role = (id, o = {}) => ({ id, title: id, triggers: ["schedule"], schedule: "0 22 * * *", clockworkState: "scheduled", nextRunAt: new Date(now + 8 * 3600000).toISOString(), paused: false, running: 0, failStreak: 0, lastRun: null, ...o });
const rosterOf = (crew) => ({ code: 0, stdout: JSON.stringify({ crew }) });
const roles = (...crew) => api.parseRoster(rosterOf(crew), "", "demo");

// Option D: a glyph alone for one, its count from 2 up; the bare total only when nothing is active.
{
  const xs = (...states) => states.map((state, i) => ({ name: `n${i}`, state })), of = (...states) => { const r = api.rollup(xs(...states)); return [plain(r.active.map((g) => g.state + g.count)), r.total]; };
  assert.deepEqual(of("live"), [["live"], ""]);
  assert.deepEqual(of("retrying", "failed", "live", "blocked", "live", "scheduled"), [["live2", "blocked", "failed", "retrying"], ""]);
  assert.deepEqual(of("scheduled", "paused", "rest"), [[], "3"]);
  assert.deepEqual([of("scheduled"), of()], [[[], ""], [[], ""]]);
  assert.equal(api.rollup(xs("live", "blocked", "blocked", "scheduled")).says, "1 running, 2 need you, 1 scheduled", "the words are for the hover");
  assert.deepEqual([0, 59, 60, 125, 3000].map((m) => api.elapsed(now - m * MIN, now)), ["<1m", "59m", "1h", "2h 5m", "2d"]);
  assert.deepEqual([api.elapsed(0, now), api.elapsed(Infinity, now)], ["", ""], "unknown says nothing");
}

// A time reads on every ground, in dark and light: 4.5:1.
for (const th of [t, { foreground: "#17191d", dim: "#a1a6b0", chrome: "#f4f4f5" }]) for (const wash of ["#ffffff14", "#00000014"]) {
  const ground = api.opaqueOver(wash, th.chrome);
  assert.ok(api.contrast(api.metaColor(th, ground), ground) >= 4.5, `${th.chrome} under ${wash}`);
}

// Which crew stands in Automation: what's on a schedule, and any other only while it runs or needs the person.
{
  const all = roles(role("on"), role("off", { clockworkState: "disabled", nextRunAt: null }), role("reviewer", { schedule: null, clockworkState: "none" }), role("none", { clockworkState: "none" }),
    role("moved", { clockworkState: "drift" }), role("moved-off", { clockworkState: "drift", nextRunAt: null }), role("held", { paused: true }), role("broke", { failStreak: 2 }), role("away", { running: 1 }), { id: "--yes" });
  const run = (crew, st, address = crew) => ({ k: { address, labels: { "project.role": "crew", "project.crew": crew } }, st });
  const got = (runs, o) => plain(api.crewItems(all, runs, o).map((x) => `${x.role?.id ?? x.run.k.address}:${x.state}`));
  const rest = ["on:scheduled", "moved:scheduled", "held:paused", "broke:failed", "away:live"];
  assert.deepEqual(got([]), rest, "disabled, unscheduled and on-demand crew stay out");
  assert.deepEqual(got([run("reviewer", "working"), run("off", "done"), run("stray", "blocked")]), [...rest, "stray:blocked", "reviewer:live"], "at work it shows, finished it goes");
  assert.deepEqual(got([run("on", "idle", "t1"), run("on", "working", "t2"), run("broke", "working"), run("away", "done")]), ["on:live", "moved:scheduled", "held:paused", "broke:live", "away:scheduled"], "its terminal's own word wins, once each");
  assert.deepEqual(got([run("on", "blocked"), run("reviewer", "working")], { hide: true }), ["on:blocked"], "Hide crew leaves who needs the person");
  for (const bad of [null, { code: 2, stdout: "" }, { code: 0, stdout: "x" }, rosterOf([role("a", { clockworkState: "unavailable" })])]) assert.equal(api.parseRoster(bad, "", "p"), null, "a failure isn't an empty crew");
  const at = (h) => { const d = new Date(now); d.setHours(d.getHours() + h, 0, 0, 0); return d.getTime(); }, start = new Date(now).setMinutes(0, 0, 0);
  assert.match(api.nextClock(at(8), start), /^\d\d:00$/);
  assert.match(api.nextClock(at(24 * 3), start), /^[A-Z][a-z]{2} \d\d:00$/);
  assert.match(api.nextClock(at(24 * 20), start), /^\d+ Jan$/, "past a week, its date");
  assert.equal(api.nextClock(0, now), "");
}

// Retrying: due, and its terminal is at work or waiting. A one-off's next time is then its next try's, so when it was due is kept.
{
  const r = (o) => ({ key: "a", kind: "oneshot", status: "active", held: true, late: 0, next: now - 1, ...o }), state = (o) => api.reminderState(r(o), now);
  assert.deepEqual([state(), state({ next: now + MIN }), state({ held: false }), state({ status: "paused" }), state({ late: now - MIN, next: now + 9000 })], ["retrying", "scheduled", "scheduled", "paused", "retrying"]);
  const again = api.carryLate(r({ next: now + 20000 }), r(), now);
  assert.equal(again.late, now - 1);
  assert.equal(api.carryLate(r({ next: now + 15000 }), again, now).late, now - 1, "through every try");
  assert.equal(api.carryLate(r({ next: now + 15 * MIN }), again, now).late, 0, "snoozed, it's due anew");
  assert.equal(api.carryLate(r({ kind: "routine", next: now + 20000 }), r(), now).late, 0, "a routine's next time is its next run");
}

// How long a terminal has been in its state, from when it's seen to change.
{
  const seen = new Map(), k = (status) => [{ address: "w", state: "live", status, status_ms: 5 }];
  assert.equal(api.sinceSeen(seen, k("idle"), [], 100)("w"), 5);
  assert.equal(api.sinceSeen(seen, k("working"), [], 200)("w"), 200, "the core's own time is only as of the app's start");
  assert.equal(api.sinceSeen(seen, k("working"), [], 300)("w"), 200);
  assert.equal(api.sinceSeen(seen, k("working"), [{ address: "w", since: 250 }], 300)("w"), 250);
  api.sinceSeen(seen, [], [], 400);
  assert.equal(seen.size, 0);
}

const jobs = [], cx = { notify: noop, stop_propagation: noop, spawn: (fn) => { jobs.push(fn(cx)); }, timer: { after: (_ms, fn) => { fn(cx); return { cancel: noop }; }, every: () => ({ cancel: noop }) } };
const flush = async () => { while (jobs.length) await jobs.shift(); };

// The card.
const pi = { name: "Pi", agent: true, icon: "pi.svg" }, went = [];
const lead = { address: "t1", space: "s1", space_name: "Demo", status: "idle", state: "live", program: pi, labels: { project: "demo", "project.role": "lead" } };
const solo = { address: "solo", space: "s1", space_name: "Demo", status: "idle", state: "live", program: pi, labels: {} };
const worker = (address, status, o = {}) => ({ address, parent: "t1", state: "live", status, name: address, program: pi, labels: { project: "demo", "project.role": "worker" }, ...o });
const crew = (address, id, status) => ({ address, parent: null, state: "live", status, name: address, program: pi, labels: { project: "demo", "project.role": "crew", "project.crew": id, "project.crew.trigger": "schedule", "project.crew.quiet": "true" } });
const waits = { subject: "Merge?", openCount: 1, needsAttention: true, url: "u" };
let world = {};
const acts = [], drawnView = { fs: { handles: new Map(), free: [], own: new Set(), modal: false }, plannotatorKeys: handle(), worktrees: { frame: () => ({ get: () => null, flush: noop }) },
  roster: { frame: () => ({ roles: (_on, slug) => slug === "demo" ? world.roles : [], flush: noop }), busy: () => false, error: () => "", act: (_cx, r, verb) => acts.push(`${r.id} ${verb}`) },
  reminders: { forAddress: () => [], busy: () => false, error: () => "", act: (_cx, r, verb) => acts.push(`${r.id} ${verb}`) },
  plannotator: { frame: () => ({ forAddress: () => ({ threads: [], actionable: world.waiting ? [waits] : [], doneCount: 0, projectName: "demo", projectInboxUrl: "http://x/" }), cardFor: (a) => a === "w1" ? { id: "crd_1", url: "http://x/#board", title: "Fix it" } : null, flush: noop }) } };
const view = drawnView;
const scene = (o = {}) => { world = { kids: [], roles: [], reminders: [], waiting: false, branch: null, ...o }; Object.assign(view, { hot: null, hovered: null, plannotatorMenu: null, openAutomation: {}, foldedCards: {}, foldedSubs: {}, reminderArmed: null }); };
const rowsFor = () => {
  const all = [{ ...lead, status: world.lead ?? "idle" }, solo, ...world.kids];
  const model = { nameOf: Object.assign((x) => x.space_name ?? x.address, { parts: (x) => ({ title: x.address }) }), chiefFace: null, now, ps: [], sp: [{ id: "s1", name: "Demo" }], all, every: [all[0], solo, ...world.kids.filter((k) => k.pane)], pins: [], chief: null, inView: world.inView ?? null,
    term: new Map(all.map((x) => [x.address, x])), reminders: new Map([["t1", world.reminders]]), filters: world.filters, sinceOf: () => now - 6 * MIN,
    facts: () => ({ machine: null, attention: null, failed: false, branch: world.branch }), state: () => "idle", viewing: (x) => x.address === world.inView, running: () => false, woke: () => false, busy: () => false,
    started: () => 0, since: () => 0, wake: noop, hidden: () => false, napUntil: () => 0, settledAt: () => null };
  const drag = { dragging: false, plan: null, verb: null, badge: () => element("div"), swept: () => false, row: (el) => el, open: () => noop, sweepFrom: () => noop, justDropped: () => false };
  return api.inboxRowView(view, t, model, { settle: noop, unsettle: noop, away: noop, pick: noop, unpinRow: noop, go: (a) => went.push(a.address) }, drag);
};
const card = (o, ghost = false) => rowsFor().card(world.kids.concat(lead, solo).find((x) => x.address === (o?.a ?? "t1")), ghost, o);
const icons = (el) => walk(el).map((n) => n.source).filter(Boolean).map((s) => s.split("/").pop().replace(".svg", ""));
const HOVER_ONLY = new Set(["popup"]);
/** The words a row or header itself prints, without its popups'. */
const printed = (el) => typeof el === "string" ? [el] : el && typeof el === "object" && !(HOVER_ONLY.has(el.kind) && /^details-/.test(el.key ?? "")) ? el.items.flatMap(printed) : [];
const gutterOf = (row) => row.items[0].items.length;

// The header: the mark alone at the left, then name, envelope, time and chevron.
{
  scene({ kids: [worker("w1", "working")], waiting: true });
  const el = card(), line = find(el, "card-t1").items[0], order = walk(line).map((n) => n.key).filter((k) => ["plannotator-t1", "state-t1", "card-fold-t1"].includes(k));
  assert.deepEqual(order, ["plannotator-t1", "state-t1", "card-fold-t1"]);
  assert.ok(!icons(line.items[0]).some((i) => i.startsWith("mail")), "nothing is stamped on the project's mark");
  assert.equal(find(line, "plannotator-t1").style.text_color, t.accent, "blue while threads wait");
  assert.deepEqual(printed(line).filter((x) => x !== "D"), ["Demo", "6m"], "no status words");
  scene({ kids: [] });
  assert.equal(find(card(), "plannotator-t1").style.text_color, t.dim);
  assert.equal(find(card(), "card-fold-t1"), null, "nothing to fold, no chevron");
  assert.equal(find(card(), "card-workers-t1"), null, "no workers, no empty block");
  assert.equal(find(card(), "automation-t1"), null, "nor an empty band");
  assert.ok(find(card({ groupedSpace: true }), "plannotator-t1") && icons(card({ a: "solo" })).includes("mail"), "a grouped Project and a plain card have theirs too");
}

// At rest a card is the sidebar itself, a Project's as any other's; only the one in view is raised, and hover tints.
{
  const kids = [worker("w1", "idle")], crewOn = roles(role("nightly"));
  scene({ kids, roles: crewOn });
  for (const a of ["t1", "solo"]) for (const groupedSpace of [false, true]) {
    const el = find(card({ a, groupedSpace }), `card-${a}`);
    assert.deepEqual([el.style.bg, el.style.border_1, el.style.border_color, el.hoverStyle.bg], [undefined, undefined, undefined, t.hover], `${a} has no box at rest`);
  }
  // What the actions cover the name with is the ground they stand on, or they'd draw a box of their own.
  const corner = () => find(card(), "corner-t1").style.bg;
  view.hovered = "t1";
  assert.equal(corner(), api.opaqueOver(t.hover, t.chrome));
  scene({ kids, roles: crewOn, inView: "t1" });
  assert.equal(find(card(), "card-t1").style.bg, t.selected);
  view.hovered = "t1";
  assert.equal(corner(), api.opaqueOver(t.selected, t.chrome));
}

// Workers: flat and always there, blank at rest, a glyph and a bare time only at work.
{
  scene({ kids: [worker("w1", "working"), worker("w2", "blocked"), worker("w3", "error"), worker("w4", "done"), worker("w5", "idle")] });
  const row = (id) => find(card(), `inbox-sub-${id}`);
  assert.ok(!find(card(), "subs-fold-t1"), "no Workers drawer");
  assert.deepEqual(["w1", "w2", "w3", "w4", "w5"].map((id) => printed(row(id))), [["w1", "6m"], ["w2", "!"].reverse(), ["w3"], ["w4"], ["w5"]]);
  assert.deepEqual(["w1", "w2", "w3", "w4", "w5"].map((id) => gutterOf(row(id))), [1, 1, 1, 0, 0], "blank at rest");
  assert.ok(["w1", "w4"].every((id) => row(id).items[0].style.size === 16), "the gutter keeps its width");
  const arc = walk(row("w1")).find((n) => n.source?.endsWith("running-arc.svg"));
  assert.ok(arc.style.text_color === t.accent && arc.style.spin >= 100, "running turns, in blue");
  assert.ok(walk(row("w3")).some((n) => n.source?.endsWith("x.svg") && n.style.text_color === t.ansi1));
  assert.ok(walk(row("w2")).some((n) => n.style.text_color === t.ansi3), "waiting is amber where the theme's own blocked is red");
  // Its Board card: hovered only, only with one, over the time, which keeps its place.
  assert.equal(find(card(), "board-card-w1"), null, "hidden at rest");
  view.hovered = "inbox-sub-w1";
  const tray = find(card(), "inbox-sub-w1-tray");
  assert.ok(find(tray, "board-card-w1") && tray.style.absolute, "laid over, so nothing moves");
  assert.ok(printed(row("w1")).includes("6m"), "the time holds its width under it");
  view.hovered = "inbox-sub-w2";
  assert.equal(find(card(), "inbox-sub-w2-tray"), null, "a worker with no card offers none");
  fire(row("w2"), "on_click", {}, cx);
  assert.deepEqual(plain(ran.at(-1)), ["terminal.peek", { terminal: "w2" }]);
  assert.equal(find(card({}, true), "inbox-sub-w1"), null, "the lifted copy has no ids");
  layoutSettings = { workerHarnessIcon: true };
  assert.ok(icons(row("w1")).includes("pi"), "the harness icon stays a setting");
  layoutSettings = undefined;
}

// Folded to one row: glyphs, a count from 2 up, the words only on hover.
{
  scene({ kids: [worker("w1", "working"), worker("w2", "working"), worker("w3", "blocked"), worker("w4", "done")], roles: roles(role("janitor", { failStreak: 1 })), branch: "feat/x" });
  fire(find(card(), "card-fold-t1"), "on_click", {}, cx);
  assert.deepEqual(JSON.parse(stored["cards.folded"]), { t1: true });
  const el = card(), says = find(el, "card-says-t1");
  assert.deepEqual(printed(says), ["2", "!"]);
  assert.deepEqual(icons(says), ["running-arc"], "a crew's past failure is only in the words");
  assert.equal(walk(says).find((n) => n.style.accessibility_label).style.accessibility_label, "2 running, 1 needs you, 1 failed, 1 finished or idle");
  assert.ok(!find(el, "inbox-sub-w3") && !find(el, "automation-t1") && !strings(el).includes("feat/x"), "one row");
  assert.ok(find(el, "plannotator-t1") && find(el, "state-t1"), "its envelope and time stay");
  const nav = rowsFor();
  assert.equal(nav.navCard(lead).expanded, false);
  assert.deepEqual(plain(nav.navRows(lead, 3)), [], "the keys skip what's folded");
  nav.navCard(lead).toggle(true);
  assert.equal(find(card(), "card-says-t1"), null, "open, its rows say it");
}

// Automation: one band for the crew on a schedule and the reminders.
{
  const rem = (id, o = {}) => ({ id, key: `rem::${id}`, on: "", kind: "oneshot", status: "active", next: now + 4 * MIN, late: 0, held: false, alive: true, address: "t1", watch: "", schedule: "", project: "demo", message: `say ${id}`, ...o });
  scene({ roles: roles(role("nightly"), role("off", { clockworkState: "disabled", nextRunAt: null }), role("reviewer", { schedule: null, clockworkState: "none" })), reminders: [rem("a"), rem("b", { status: "paused" })] });
  const band = () => find(card(), "automation-t1"), head = () => find(band(), "automation-fold-t1"), line = (id) => find(band(), id);
  assert.deepEqual(printed(head()), ["Automation", "3"], "folded and quiet: a bare count, no clocks");
  assert.ok(icons(head()).includes("zap"));
  assert.equal(band().style.bg, undefined, "on the card's own ground");
  assert.equal(line("reminder-rem::a"), null, "folded by default");
  fire(head(), "on_click", {}, cx);
  assert.deepEqual(JSON.parse(stored["automation.open"]), { t1: true });
  assert.deepEqual([printed(head()), icons(head()).filter((i) => !i.startsWith("chevron"))], [["Automation"], ["zap"]], "open, only the icon, the label and the chevron");
  const rows = () => walk(band()).map((n) => n.key).filter((k) => /^(crew-row-[^-]*:|reminder-rem::)[\w:]+$/.test(k ?? ""));
  assert.deepEqual(rows(), ["crew-row-:demo:nightly", "reminder-rem::a", "reminder-rem::b"], "crew first; the disabled and the on-demand stay out");
  assert.equal(walk(band()).filter((n) => n.style.h === 1).length, 1, "a hairline between the two");
  const nightly = line("crew-row-:demo:nightly"), clock = printed(nightly);
  assert.ok(clock.length === 2 && clock[0] === "nightly" && /^\d\d:\d\d$/.test(clock[1]), "its name and its time");
  assert.deepEqual(printed(line("reminder-rem::a")), ["say a", "in 4m"]);
  assert.deepEqual([nightly, line("reminder-rem::a"), line("reminder-rem::b")].map(gutterOf), [0, 0, 0], "no idle clocks");
  assert.ok(icons(line("reminder-rem::b")).includes("pause") && printed(line("reminder-rem::b")).length === 1, "paused: the mark stands where the time was");
  const meta = walk(nightly).find((n) => n.style.text_size === 11).style.text_color;
  assert.ok(api.contrast(meta, api.opaqueOver(t.hover, t.chrome)) >= 4.5);

  // The actions, over the time.
  const tray = (id) => { view.hovered = id; return Object.fromEntries(walk(find(card(), `${id}-tray`)).filter((n) => n.style.accessibility_label && n.handlers.on_click).map((n) => [n.style.accessibility_label, n])); };
  let on = tray("crew-row-:demo:nightly");
  assert.deepEqual(Object.keys(on), ["Run now", "Pause schedule"]);
  fire(on["Run now"], "on_click", {}, cx); fire(on["Pause schedule"], "on_click", {}, cx);
  on = tray("reminder-rem::a");
  assert.deepEqual(Object.keys(on), ["Snooze reminder 15m", "Pause reminder", "Cancel reminder"]);
  fire(on["Snooze reminder 15m"], "on_click", {}, cx);
  assert.deepEqual(Object.keys(tray("reminder-rem::b")), ["Resume reminder", "Cancel reminder"]);
  assert.deepEqual(acts.splice(0), ["nightly run", "nightly pause", "a snooze"]);

  // A past failure is for the hover: not on the row, the folded band or the folded card. A worker's own still shows.
  scene({ kids: [worker("w1", "idle")], roles: roles(role("broke", { failStreak: 3 }), role("nightly")) });
  assert.deepEqual([printed(head()), icons(head()).filter((i) => !i.startsWith("chevron"))], [["Automation", "2"], ["zap"]]);
  assert.ok(walk(head()).some((n) => /1 failed/.test(n.style.accessibility_label ?? "")), "its words still say so");
  view.foldedCards = { t1: true };
  assert.deepEqual(icons(find(card(), "card-says-t1") ?? element("div")), []);
  world.kids = [worker("w1", "error")];
  assert.deepEqual([icons(find(card(), "card-says-t1")), printed(find(card(), "card-says-t1"))], [["x"], []], "the worker's alone, uncounted with the crew's");
  view.foldedCards = {}; view.openAutomation = { t1: true };
  const failedRow = "crew-row-:demo:broke";
  assert.deepEqual([gutterOf(line(failedRow)), icons(line(failedRow))], [0, []]);
  view.details = failedRow;
  assert.ok(strings(line(failedRow)).includes("Last run failed") && icons(line(failedRow)).includes("x"), "hovered, it says so");
  view.details = null;

  // At work, retrying, failed; and crew that is only here while it runs.
  scene({ kids: [crew("c1", "nightly", "working"), { ...crew("c2", "reviewer", "working"), pane: "p" }],
    roles: roles(role("nightly", { running: 1 }), role("broke", { failStreak: 1 }), role("held", { paused: true }), role("reviewer", { schedule: null, clockworkState: "none" })), reminders: [rem("a", { held: true, next: now - 1 })] });
  assert.deepEqual([printed(head()), icons(head()).filter((i) => !i.startsWith("chevron"))], [["Automation", "2"], ["zap", "running-arc"]], "only what runs is marked");
  fire(head(), "on_click", {}, cx);
  assert.equal(find(card(), "card-workers-t1"), null, "crew is no worker");
  assert.deepEqual([printed(line("crew-row-:demo:nightly")), printed(line("crew-row-:demo:reviewer"))], [["nightly", "6m"], ["reviewer", "6m"]]);
  assert.deepEqual(["crew-row-:demo:nightly", "crew-row-:demo:broke", "crew-row-:demo:held", "reminder-rem::a"].map((id) => gutterOf(line(id))), [1, 0, 0, 0]);
  assert.deepEqual([Object.keys(tray("crew-row-:demo:nightly")), Object.keys(tray("crew-row-:demo:broke")), Object.keys(tray("crew-row-:demo:held")), Object.keys(tray("crew-row-:demo:reviewer") ?? {})],
    [["Pause schedule"], ["Run again", "Pause schedule"], ["Resume schedule"], []], "nexus won't run a paused role, and one with no schedule has none to pause");
  fire(line("crew-row-:demo:reviewer"), "on_click", {}, cx);
  assert.equal(went.at(-1), "c2", "crew with a pane opens there");
  fire(line("crew-row-:demo:nightly"), "on_click", {}, cx);
  assert.deepEqual(plain(ran.at(-1)), ["terminal.peek", { terminal: "c1" }], "one without peeks");
  assert.deepEqual(plain(rowsFor().navRows(lead, 3).map((x) => x.parentId)), ["card-t1", ...Array(5).fill("automation-fold-t1")]);
  world.filters = { leadsOnly: true };
  assert.equal(find(card(), "automation-t1") && strings(band()).includes("nightly"), false, "Leads only leaves the crew out");
}

// The roster: asked of the Lead's own machine, what's known kept through a failure, an action read back.
(async () => {
  linked = [{ name: null, layout: "ready" }, { name: "jetson", layout: "ready" }, { name: "off", layout: "unavailable" }];
  const tracker = api.rosterTracker(), ask = (...xs) => { const f = tracker.frame(), got = xs.map(([on, slug]) => f.roles(on, slug)); f.flush(cx); return got; };
  const every = [["", "demo"], ["jetson", "demo"], ["off", "demo"]];
  answer = async (_a, on) => rosterOf([role(on ?? "here")]);
  assert.deepEqual(plain(ask(...every)), [[], [], []]);
  await flush();
  assert.deepEqual(plain(ask(...every).map((r) => r.map((x) => x.id))), [["here"], ["jetson"], []], "the same slug on two machines is two projects");
  assert.deepEqual(execs.splice(0), [["crew list demo --json", null], ["crew list demo --json", "jetson"]], "and one not reachable isn't asked");
  await flush();
  assert.equal(execs.length, 0, "fresh, it isn't asked again");
  const [[mine]] = ask(...every);
  answer = async (a) => a[1] === "list" ? { code: 1, stdout: "" } : { code: 1, stdout: "" };
  tracker.act(cx, mine, "pause");
  assert.ok(tracker.busy(mine.key));
  await flush();
  assert.deepEqual(execs.splice(0), [["crew pause demo here", null], ["crew list demo --json", null]]);
  assert.equal(tracker.error(mine.key), "Couldn't pause", "refused, its row says so");
  assert.equal(ask(...every)[0].length, 1, "a failed read keeps what was known");
  // A read under way as something is done may predate it.
  let release; const held = new Promise((r) => { release = r; }); let reads = 0;
  answer = async (a) => { if (a[1] !== "list") return { code: 0, stdout: "" }; if (!reads++) { await held; return rosterOf([role("old")]); } return rosterOf([role("new")]); };
  tracker.act(cx, mine, "run"); await new Promise(setImmediate);
  tracker.act(cx, mine, "resume"); await new Promise(setImmediate);
  release(); await flush();
  assert.equal(ask(["", "demo"])[0][0].id, "new");
  assert.deepEqual(execs.splice(0).map((e) => e[0]).filter((a) => !a.includes("list")), ["crew run demo here --trigger manual", "crew resume demo here"]);
  tracker.close();
  console.log("ok: a Project's card is quiet at rest, rolls up to glyphs, and keeps crew and reminders in one Automation band");
})().catch((e) => { console.error(e); process.exit(1); });
