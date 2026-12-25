// Inbox filter (filter.js matchesFilters, row-model.js inboxSections): a pin sorts first among what the filters keep, and a
// Project keeps its project's agents in other spaces.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { strip } = require("./check-kit.js");

const read = (f) => strip(fs.readFileSync(`${__dirname}/${f}`, "utf8"));
const filterSrc = fs.readFileSync(`${__dirname}/filter.js`, "utf8");
const filterFns = filterSrc.slice(filterSrc.indexOf("export function matchesFilters"), filterSrc.indexOf("/** @param {any} model")).replaceAll(/^export /gm, "");
const context = vm.createContext({ Date, Set, Map, Array, Math, Number, String, RegExp, Boolean, Object, Infinity,
  KEY: {}, shared: () => null, setShared: () => {}, normalizeGrouping: (v, d) => v ?? d, normalizeOrdering: (v, d) => v ?? d });
vm.runInContext([read("lists-filter.js"), read("tree.js"), read("machine.js"), read("view-order.js"), read("row-model.js"), filterFns,
  "globalThis.m = { matchesFilters, hasActiveFilters, activeFilterCount, inboxSections, projectFacts, inboxSubRows, crewFace, inboxCardFace, splitChief, chiefLabels, crewTucked, crewLabels, subAgents };"].join("\n"), context);
const { matchesFilters: matches, hasActiveFilters, activeFilterCount, inboxSections, projectFacts, inboxSubRows, crewFace, inboxCardFace, splitChief, chiefLabels, crewTucked, crewLabels } = context.m;

// demo-lab's Lead (pinned) in s1 and a worker in s2; a pinned agent in s3 outside the project; another in s1.
const row = (address, space, projectSlug = "", lead = false) => ({
  a: { address, space }, address, title: address, branch: "", machine: "", programKey: "pi", notSeen: false, activityAt: 1,
  since: 1, begun: 0, napUntil: 0, settledAt: null, hidden: false, working: false, viewing: false, statusBucket: "idle", projectSlug, lead,
});
const entries = [row("lead", "s1", "demo-lab", true), row("worker", "s2", "demo-lab"), row("stray", "s3"), row("local", "s1")];
const pins = ["stray", "lead"];
const facts = projectFacts(entries.map((x) => ({ space: x.a.space, projectSlug: x.projectSlug, lead: x.lead })));
const sections = (filters) => {
  const s = inboxSections(entries, { scope: filters.scope ?? [], pins, open: true, limit: 10, filter: (x) => matches(x, { ...facts, ...filters }, 0) });
  return { pinned: [...s.pinned.map((a) => a.address)], out: [...s.out.map((a) => a.address)] };
};

assert.deepEqual(sections({}), { pinned: ["stray", "lead"], out: ["local", "worker"] }, "no filter: every pin on top");
assert.deepEqual(sections({ scope: ["s1"] }), { pinned: ["lead"], out: ["local", "worker"] },
  "Project: the pin outside it goes, its worker in another space comes");
assert.deepEqual(sections({ leadsOnly: true }), { pinned: ["lead"], out: [] }, "Leads only: a pinned non-Lead goes");
assert.deepEqual(sections({ scope: ["s3"] }), { pinned: ["stray"], out: [] }, "a matching pin stays pinned");
assert.deepEqual(sections({ projectsOnly: true }), { pinned: ["lead"], out: ["worker"] }, "Projects only: the project's Lead and worker, nothing loose");
assert.deepEqual(sections({ projectsOnly: true, leadsOnly: true }), { pinned: ["lead"], out: [] }, "with Leads only: the Lead alone");

// The Chief (project.role=chief, no project) leaves the rows for its own slot, whatever the filters; none, no slot.
{
  const term = (labels) => ({ labels });
  const chiefRow = { ...row("chief", "s9"), chief: chiefLabels(term({ "project.role": "chief" })) };
  const withChief = [...entries, chiefRow];
  const { chief, rest } = splitChief(withChief);
  assert.equal(chief.address, "chief");
  assert.equal(chief.chief.title, "Chief");
  assert.deepEqual([...rest.map((x) => x.address)], ["lead", "worker", "stray", "local"], "not among the rows");
  const s = inboxSections(rest, { scope: [], pins: ["chief", "lead"], open: true, limit: 10, filter: () => true });
  assert.deepEqual([...s.pinned.map((a) => a.address)], ["lead"], "a pin left on the Chief draws no card");
  assert.equal(splitChief(entries).chief, null, "no Chief, no slot");
  assert.equal(splitChief(entries).rest, entries);
  const inProject = { ...row("c2", "s1", "demo-lab"), chief: chiefLabels(term({ "project.role": "chief", project: "demo-lab" })) };
  assert.equal(splitChief([...entries, inProject]).chief, null, "a chief role inside a project is an ordinary card");
  // Hide Chief counts as an active filter in Inbox's own filter helpers too.
  assert.equal(hasActiveFilters({ hideChief: true }), true);
  assert.equal(activeFilterCount({ hideChief: true, projectsOnly: true }), 2);
  // Its badge (svg for shepherd/unknown, image for hal) + slot hiding.
  const { elements } = require("./check-kit.js");
  const el = elements();
  const cvCtx = vm.createContext({
    div: el, svg: (p) => el("svg", p), image: (p) => el("image", p), h_flex: () => el("h_flex"), v_flex: () => el("v_flex"),
    statusMark: () => el("mark"), STATUS_WORD: { idle: "Idle" }, focusAgent: () => {}, leaveSidebar: () => {}, SLIM: 36,
  });
  vm.runInContext(`${read("chief-view.js")}\nglobalThis.cv = { chiefBadge, chiefSlot };`, cvCtx);
  assert.equal(cvCtx.cv.chiefBadge({ icon: "shepherd" }, 16, "#fff").kind, "svg");
  assert.equal(cvCtx.cv.chiefBadge({ icon: "hal" }, 16, "#fff").kind, "image");
  assert.equal(cvCtx.cv.chiefBadge({ icon: "unknown" }, 16, "#fff").kind, "svg");
  assert.equal(cvCtx.cv.chiefSlot({}, { border: "#333" }, { chief: null, chiefFace: { title: "Chief", icon: "shepherd" } }), null, "hidden Chief draws neither card nor divider");
  const cardEl = el("chief-card");
  const slot = cvCtx.cv.chiefSlot({}, { border: "#333" }, { chief: { address: "chief" }, chiefFace: { title: "Shepherd", icon: "shepherd" }, state: () => "idle", viewing: () => false }, cardEl);
  assert.equal(slot.items[0], cardEl, "chiefSlot hosts the full card above its divider");
  assert.equal(slot.items.length, 2, "card + divider");
}

// A card's sub-agents (row-model.js inboxSubRows): the whole tree by default, none under Leads only, folded only the stuck ones.
{
  const pi = { name: "Pi", agent: true };
  const all = [
    { address: "L", state: "live", status: "idle", program: pi },
    { address: "w1", parent: "L", state: "live", status: "working", program: pi },
    { address: "sh", parent: "L", state: "live", status: null, program: { name: "zsh" } },
    { address: "w2", parent: "sh", state: "live", status: "blocked", program: pi },
    { address: "g", parent: "w1", state: "live", status: "idle", program: pi },
    { address: "gone", parent: "L", state: "exited", status: "done", program: pi },
  ];
  const addrs = (r) => [...r.rows.map((s) => s.k.address)];
  const open = inboxSubRows(all, "L");
  assert.deepEqual(addrs(open), ["w1", "g", "w2"], "live sub-agents depth first; a shell between isn't one, an exited one goes");
  assert.equal(open.count, 3);
  assert.equal(open.rows[1].depth, 1, "a grandchild sits a level in");
  assert.deepEqual(addrs(inboxSubRows(all, "L", { leadsOnly: true })), [], "Leads only: no sub-agent rows");
  assert.equal(inboxSubRows(all, "L", { leadsOnly: true }).count, 0, "Leads only: nothing to fold");
  const folded = inboxSubRows(all, "L", { folded: true });
  assert.deepEqual(addrs(folded), ["w2"], "folded: only the one that needs the person");
  assert.equal(folded.count, 3, "folded still counts the whole tree for its label");
  assert.deepEqual(addrs(inboxSubRows(all, "w2")), [], "no sub-agents, no rows");
  assert.deepEqual(addrs(inboxSubRows(all, "L", { projectsOnly: true })), ["w1", "g", "w2"], "Projects only keeps the sub-agents, foldable as ever");
}

// proj crew on a card: all of it, whoever started it, in the footer, which folds apart from the workers.
{
  const pi = { name: "Pi", agent: true };
  const term = (address, role, labels = {}, o = {}) => ({ address, parent: null, state: "live", status: "idle", program: pi, labels: { project: "p", "project.role": role, ...labels }, ...o });
  const quiet = { "project.crew": "janitor", "project.crew.trigger": "schedule", "project.crew.quiet": "true" };
  const special = { "project.crew": "reviewer", "project.crew.trigger": "lead", "project.crew.quiet": "false", "parent.task": "tsk_1" };
  const L = term("L", "lead"), w = term("w", "worker", { "task.id": "tsk_1" }, { parent: "L" }), r = term("r", "crew", special);
  const hand = term("h", "crew", { ...special, "project.crew.trigger": "manual", "parent.task": "" });
  const s1 = term("s1", "crew", quiet, { status: "working" }), s2 = term("s2", "crew", quiet);
  const all = [L, s1, w, r, s2], drawn = (rows) => [...rows.map((x) => `${x.lines.join("")}${x.k.address}`)];

  const shut = inboxSubRows(all, "L");
  assert.deepEqual(drawn(shut.rows), ["└w"], "the workers alone, their guides ending with them");
  assert.deepEqual({ ...shut.crew, rows: shut.crew.rows.length }, { count: 3, running: 1, open: false, rows: 0 }, "scheduled crew and the one following a worker, folded");
  assert.equal(shut.count, 1, "the fold chip counts the workers it folds");
  assert.deepEqual(drawn(inboxSubRows([L, hand], "L", { crewOpen: true }).crew.rows), ["h"], "one started by hand is crew too");
  assert.equal(inboxSubRows([L, hand], "L").count, 0, "crew alone leaves no workers to fold");
  assert.deepEqual([...drawn(inboxSubRows(all, "L", { crewOpen: true }).crew.rows)].sort(), ["r", "s1", "s2"]);
  for (const crewOpen of [true, false]) {
    const folded = inboxSubRows(all, "L", { folded: true, crewOpen });
    assert.deepEqual([folded.rows.length, folded.count, folded.crew.rows.length], [0, 1, crewOpen ? 3 : 0], "folding the workers leaves the crew as it was");
  }
  assert.deepEqual(drawn(inboxSubRows([L, s1, { ...s2, status: "error" }], "L").crew.rows), ["s2"], "folded, one that failed still shows");
  assert.deepEqual(drawn(inboxSubRows(all, "L", { shown: "s2" }).crew.rows), ["s2"], "and the one the person is in");
  assert.deepEqual(drawn(inboxSubRows([L, { ...w, status: "blocked" }, s2], "L", { folded: true }).rows), ["└w"], "folded, a stuck worker still shows");
  assert.equal(inboxSubRows([L, w], "L").crew, null, "no crew, no footer");
  const under = { address: "x", parent: "s1", state: "live", status: "working", program: pi }, brought = inboxSubRows([L, s1, under], "L", { crewOpen: true });
  assert.deepEqual([brought.crew.count, drawn(brought.crew.rows), brought.count], [1, ["s1", "└x"], 0], "what crew started hangs from it, neither crew nor a worker");
  const hidden = inboxSubRows(all, "L", { hideCrew: true });
  assert.deepEqual([drawn(hidden.rows), hidden.crew], [["└w"], null], "Hide crew leaves the workers");
  assert.deepEqual(drawn(inboxSubRows([L, { ...r, status: "blocked" }], "L", { hideCrew: true }).crew.rows), ["r"], "but not one that needs the person");

  const face = (labels) => { const f = crewFace({ labels: { "project.role": "crew", ...labels } }); return [f.role, f.target, f.hint]; };
  assert.deepEqual(face({ "project.crew": "project-janitor", "project.crew.trigger": "schedule" }), ["Project janitor", "", "sched"]);
  assert.deepEqual(face({ "project.crew": "reviewer", "project.crew.target": "pilot-tags", "project.crew.trigger": "lead" }), ["Reviewer", "pilot-tags", "manual"]);
  assert.deepEqual(face({}), ["", "", ""], "with no role, the view falls back to its name");

  const cards = new Set(["L", "w", "r", "s1"]);
  assert.equal(crewTucked(all, cards, "r", true), true, "crew under a card has no card of its own");
  assert.equal(crewTucked(all, cards, "w", false), false, "a worker isn't crew");
  assert.equal(crewTucked([s1], cards, "s1", false), true, "the Lead stopped: background crew stays out of the list");
  assert.equal(crewTucked([s1], cards, "s1", true), false, "until it needs the person");
  assert.equal(crewTucked([r], cards, "r", false), false, "a specialist with no Lead is a card");

  const crewRow = (k, tucked) => ({ ...row(k.address, "s1", "p"), ...crewLabels(k), crewTucked: tucked }), list = [row("lead", "s1", "p", true), crewRow(s1, true), crewRow(r, true)];
  const kept = (filters) => [...list.filter((x) => matches(x, filters, 0)).map((x) => x.address)];
  assert.deepEqual(kept({}), ["lead"], "tucked crew is no card");
  assert.deepEqual(kept({ crew: "only" }), ["s1", "r"], "the Crew filter lists it, and nothing else");
  assert.deepEqual(kept({ crew: "only", crewKind: "scheduled" }), ["s1"]);
  assert.equal(activeFilterCount({ crew: "only" }), 1);
  assert.equal(hasActiveFilters({ crew: "hide" }), true);
}

// A card's face (row-model.js inboxCardFace): a proj Lead is a Project and never says its name twice; the rest are Spaces.
{
  const face = (o) => ({ ...inboxCardFace(o) });
  const lead = { lead: true, projectSlug: "thoughtbox-rs" };
  assert.deepEqual(face({ ...lead, title: "👑 Thoughtbox Lead", spaceName: "Thoughtbox RS", branch: "main" }),
    { project: true, name: "Thoughtbox RS", detail: "", branch: null }, "\"<space> Lead\" collapses into the project's name; main says nothing");
  assert.deepEqual(face({ lead: true, projectSlug: "agent-infra", title: "👑 Agent Infra Lead", spaceName: "Agent Infra" }).detail, "",
    "the same name exactly");
  assert.deepEqual(face({ lead: true, projectSlug: "herdr-t3", title: "👑 Project Layer Lead", spaceName: "Personal Assistant" }),
    { project: true, name: "Personal Assistant", detail: "Project Layer", branch: null }, "a title that says more stays, as the detail");
  assert.deepEqual(face({ lead: true, projectSlug: "herdling", title: "Herdling Lead", spaceName: "pa1", branch: "feat/x" }),
    { project: true, name: "Herdling", detail: "pa1", branch: "feat/x" }, "named for its project: the project leads, the space is the detail; a feature branch stays");
  assert.deepEqual(face({ lead: true, projectSlug: "x", title: "", spaceName: "X Space" }).name, "X Space", "no title: the space names it");
  assert.deepEqual(face({ title: "Lock Router Architecture", spaceName: "chief", branch: "main" }),
    { project: false, name: "chief", detail: "Lock Router Architecture", branch: "main" }, "no proj labels: a Space card, unchanged");
  assert.equal(face({ projectSlug: "herdr-t3", title: "Worker", spaceName: "s" }).project, false, "a proj worker isn't a Project card");
}

console.log("ok: pins follow the filters; a Project keeps its project's agents across spaces; a Lead's card is its Project's.");
