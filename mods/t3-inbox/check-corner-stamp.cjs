// row-view.js: a Project's own card wears its Inbox as the Corner Stamp on its mark, ringed in the row's ground; every
// other row (a Space's card, a Project in a grouped Space, a slim row, the Chief) keeps the inline mail mark.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const kit = require("./check-kit.js");

const element = kit.elements({ args: "auto", adds: ["child", "content", "trigger"] });
const { find, walk, strings, fire } = kit;
const t = { foreground: "#f4f4f6", muted: "#a9a9b4", dim: "#77777f", accent: "#6b93ff", chrome: "#18181b", popover: "#1c1c1f",
  border: "#2c2c2f", selected: "#2c2c2f", hover: "#202024", input: "#26262a", solid: "#ffffff", solid_foreground: "#000000", raised: "#252529",
  working: "#6b93ff", blocked: "#e0a84a", ansi1: "#e06c6c", ansi2: "#8bc47a", idle: "#77777f" };

const src = kit.bundle((f) => fs.readFileSync(path.join(__dirname, f), "utf8"), "row-view.js") + "\nglobalThis.api = { inboxRowView };";
const noop = () => null;
const ran = [];
let layoutSettings;
const handle = () => ({ is_focused: () => false, focus() {} });
const ctx = vm.createContext({
  div: () => element("div"), svg: (s) => element("svg", s), image: (s) => element("image", s),
  h_flex: () => element("h"), v_flex: () => element("v"),
  Popup: { new: (id, trigger) => element("popup").id(id).child(trigger) },
  Popover: { new: (id) => element("popover").id(id) },
  Select: {}, Input: {}, NumberInput: {}, InputState: {},
  settings: () => ({ zoom: 1 }), props: () => ({}), run: (...a) => { ran.push(a); }, terminals: () => [], spaces: () => [], shared: (key) => (key === "t3.settings" ? layoutSettings : null), setShared: noop,
  agents: () => [], checking: () => false, exec: async () => ({ code: 1, stdout: "" }), readTextFile: async () => "", appHome: () => "/tmp",
  panes: () => [], Buffer, createHash: noop, keys: () => [], theme: () => t, closeOverlay: noop, layout: () => null, machines: () => [],
  openOverlay: noop, focused: () => null, hc: async () => ({ code: 1 }), notify: noop,
  window: Object.assign(() => ({ platform: "macos", visible: true, active: true }), { mouse_position: () => ({ x: 0, y: 0 }), viewport_size: () => ({ width: 1200, height: 800 }) }),
  localStorage: { getItem: noop, setItem: noop },
});
vm.runInContext(src, ctx);

const inbox = { threads: [], actionable: [], doneCount: 0, projectName: "demo", projectInboxUrl: "http://localhost:61726/#project=prj_D" };
const proj = { address: "t1", space: "s1", space_name: "demo", status: "idle", program: null };
const plain = { address: "t2", space: "s1", space_name: "demo", status: "idle", program: null };
const labels = { t1: { project: "demo", "project.title": "Demo", "project.role": "lead" }, t2: {} };

function draw({ inView = null, hovered = null, plannotatorMenu = null, ghost = false, grouped = false, slim = false, a = proj } = {}) {
  const view = { hot: null, hovered, plannotatorMenu, plannotatorKeys: handle(), foldedSubs: {}, fs: { handles: new Map(), free: [], own: new Set(), modal: false } };
  view.worktrees = { frame: () => ({ get: () => null, flush: noop }) };
  view.plannotator = { frame: () => ({ forAddress: () => inbox, cardFor: () => null, flush: noop }) };
  const all = [proj, plain];
  const model = { nameOf: Object.assign((x) => x.address, { parts: (x) => ({ title: x.address }) }), chiefFace: null,
    now: 10_000, ps: [], sp: [{ id: "s1", name: "demo" }], all, every: all, pins: [], chief: null, inView,
    term: new Map(all.map((x) => [x.address, { labels: labels[x.address] }])),
    facts: () => ({ machine: null, attention: null, failed: false, branch: null }), state: () => "idle", viewing: (x) => x.address === inView,
    running: () => false, woke: () => false, busy: () => false, started: () => 0, since: () => 0, wake: noop, hidden: () => false,
    napUntil: () => 0, settledAt: () => [1],
  };
  const actions = { settle: noop, unsettle: noop, away: noop, pick: noop, unpinRow: noop, go: noop };
  const drag = { dragging: false, plan: null, verb: null, badge: () => element("div"), swept: () => false, row: (el) => el, open: () => noop,
    sweepFrom: () => noop, justDropped: () => false };
  const rows = ctx.api.inboxRowView(view, t, model, actions, drag);
  return slim ? rows.slim(a, ghost) : rows.card(a, ghost, { groupedSpace: grouped });
}
const stampRing = (el) => walk(el).find((n) => n.items.some((s) => s?.items?.some((x) => x?.source === "mods/t3-inbox/icons/mail-flap.svg")));
const mailIcons = (el) => walk(el).filter((n) => n.source === "mods/t3-inbox/icons/mail.svg").length;

// A Project's own card: the stamp on the mark, no inline mail.
{
  const el = draw();
  const ring = stampRing(el);
  assert.ok(ring, "the Project's card wears the stamp");
  assert.equal(ring.key, "plannotator-t1", "with the mail mark's id, so hover and keys keep the row lit");
  assert.equal(mailIcons(el), 0, "no inline mail mark beside it");
  assert.equal(ring.style.bg, t.chrome, "at rest the ring is the sidebar's chrome");
}
assert.equal(stampRing(draw({ hovered: "t1" })).style.bg, t.hover, "hovered row: the ring is the hover fill");
assert.equal(stampRing(draw({ plannotatorMenu: "t1" })).style.bg, t.hover, "its menu open: the row stays lit, the ring too");
assert.equal(stampRing(draw({ inView: "t1" })).style.bg, t.selected, "the row in view: selected");
{
  const el = draw({ ghost: true });
  const ring = stampRing(el);
  assert.ok(ring && ring.key === null, "the lifted copy keeps the stamp, without ids");
  assert.equal(ring.style.bg, t.selected, "on the ghost's selected ground");
}

// Everything else keeps the inline mail mark.
for (const [name, o] of [["a Space's card", { a: plain }], ["a Project in a grouped Space", { grouped: true }], ["a slim row", { slim: true }], ["a slim Project", { slim: true, a: plain }]]) {
  const el = draw(o);
  assert.equal(stampRing(el), undefined, `${name}: no stamp`);
  assert.equal(mailIcons(el), 1, `${name}: the inline mail mark`);
}

// A Project's card with crew: every one in the recessed footer, which folds and unfolds apart from the workers.
{
  const crew = (address, trigger, o = {}) => ({ address, parent: null, state: "live", status: "idle", program: null, name: address,
    labels: { project: "demo", "project.role": "crew", "project.crew": "x", "project.crew.trigger": trigger, "project.crew.quiet": String(trigger === "schedule"), "project.title": address }, ...o });
  const lead = { ...proj, state: "live", program: { agent: true }, labels: labels.t1 }, went = [];
  const worker = { address: "w1", parent: "t1", state: "live", status: "idle", name: "w1", program: { agent: true, icon: { svg: "pi.svg" } }, labels: { project: "demo", "project.role": "worker" } };
  let all = [lead, worker, crew("reviewer-tags", "lead"), crew("Janitor", "schedule", { status: "working" })];
  const view = { hot: null, foldedSubs: {}, openCrew: {}, fs: { handles: new Map(), free: [], own: new Set(), modal: false },
    worktrees: { frame: () => ({ get: () => null, flush: noop }) }, plannotator: { frame: () => ({ forAddress: () => inbox, cardFor: () => null, flush: noop }) } };
  const cx = { notify: noop, stop_propagation: noop };
  const card = () => {
    const model = { nameOf: Object.assign((x) => x.address, { parts: (x) => ({ title: x.address }) }), chiefFace: null, now: 10_000, ps: [], sp: [{ id: "s1", name: "demo" }],
      all, every: [lead, { address: "reviewer-tags", status: "idle" }], pins: [], chief: null, inView: null, crewRunning: new Map([["demo", 1]]), term: new Map(all.map((x) => [x.address, x])),
      facts: () => ({ machine: null, attention: null, failed: false, branch: null }), state: () => "idle", viewing: () => false, running: () => false, woke: () => false, busy: () => false,
      started: () => 0, since: () => 0, wake: noop, hidden: () => false, napUntil: () => 0, settledAt: () => null };
    const actions = { settle: noop, unsettle: noop, away: noop, pick: noop, unpinRow: noop, go: (a) => went.push(a.address) };
    const drag = { dragging: false, plan: null, verb: null, badge: () => element("div"), swept: () => false, row: (el) => el, open: () => noop, sweepFrom: () => noop, justDropped: () => false };
    return ctx.api.inboxRowView(view, t, model, actions, drag).card(lead, false);
  };
  const band = (el) => find(el, "crew-band-t1");
  let el = card();
  assert.ok(!walk(el).some((n) => n.style.accessibility_label === "1 crew running"), "the footer says how many are at work, so no badge does");
  assert.ok(strings(find(band(el), "crew-fold-t1")).includes("1 live"));
  for (const id of ["inbox-sub-Janitor", "inbox-sub-reviewer-tags"]) assert.equal(find(el, id), null, "crew starts folded away, whoever started it");
  assert.ok(find(el, "inbox-sub-w1") && !find(band(el), "inbox-sub-w1"), "a worker stays above the footer");
  fire(find(el, "subs-fold-t1"), "on_click", {}, cx);
  el = card();
  assert.ok(!find(el, "inbox-sub-w1") && band(el), "folding the workers leaves the footer");
  fire(find(el, "crew-fold-t1"), "on_click", {}, cx);
  el = card();
  assert.ok(find(band(el), "inbox-sub-Janitor") && find(band(el), "inbox-sub-reviewer-tags"), "a click unfolds the crew, with the workers still folded");
  assert.ok(strings(find(el, "inbox-sub-Janitor")).includes("sched") && strings(find(el, "inbox-sub-reviewer-tags")).includes("manual"));
  const crewIcons = (n) => walk(n).filter((x) => x.source === "mods/t3-inbox/icons/refresh-cw.svg").length;
  assert.equal(crewIcons(find(band(el), "crew-fold-t1")), 1, "the Crew line has the crew icon");
  assert.equal(crewIcons(band(el)), 1, "and no row under it repeats it");
  fire(find(el, "inbox-sub-reviewer-tags"), "on_click", {}, cx);
  assert.deepEqual(went, ["reviewer-tags"], "crew with a pane opens there");
  fire(find(el, "inbox-sub-Janitor"), "on_click", {}, cx);
  assert.equal(JSON.stringify(ran.at(-1)), JSON.stringify(["terminal.peek", { terminal: "Janitor" }]), "one without peeks");
  fire(find(el, "crew-fold-t1"), "on_click", {}, cx);
  assert.equal(find(card(), "inbox-sub-Janitor"), null, "and folds back");
  fire(find(card(), "subs-fold-t1"), "on_click", {}, cx);
  assert.ok(find(card(), "inbox-sub-w1"), "the workers come back too");
  // A worker's program icon is a setting, off until it's turned on; its slot goes with it, and crew never has one.
  const slots = (id) => find(card(), id).items.filter((n) => n?.style?.size === 16).length;
  assert.equal(slots("inbox-sub-w1"), 0, "off by default, with no empty slot");
  layoutSettings = { workerHarnessIcon: true };
  assert.equal(slots("inbox-sub-w1"), 1, "on, the worker has its icon");
  fire(find(card(), "crew-fold-t1"), "on_click", {}, cx);
  assert.equal(slots("inbox-sub-Janitor"), 0, "crew has none either way");
  layoutSettings = undefined;
  all = [lead, worker];
  assert.equal(band(card()), null, "no crew, no footer");
}

console.log("ok: Corner Stamp on a Project's card, inline mail elsewhere");
