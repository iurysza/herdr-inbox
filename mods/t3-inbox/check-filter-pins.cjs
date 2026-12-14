// Inbox filter (filter.js matchesFilters, row-model.js inboxSections): a pin sorts first among what the filters keep, and a
// Project keeps its project's agents in other spaces.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { strip } = require("./check-kit.js");

const read = (f) => strip(fs.readFileSync(`${__dirname}/${f}`, "utf8"));
const filterSrc = fs.readFileSync(`${__dirname}/filter.js`, "utf8");
const matchesFilters = filterSrc.slice(filterSrc.indexOf("export function matchesFilters"), filterSrc.indexOf("export function hasActiveFilters")).replace(/^export /, "");
const context = vm.createContext({ Date, Set, Map, Array, Math, Number, String, RegExp, Boolean, Object, Infinity,
  KEY: {}, shared: () => null, setShared: () => {}, normalizeGrouping: (v, d) => v ?? d, normalizeOrdering: (v, d) => v ?? d });
vm.runInContext([read("lists-filter.js"), read("tree.js"), read("machine.js"), read("view-order.js"), read("row-model.js"), matchesFilters,
  "globalThis.m = { matchesFilters, inboxSections, projectFacts, inboxSubRows };"].join("\n"), context);
const { matchesFilters: matches, inboxSections, projectFacts, inboxSubRows } = context.m;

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
}

console.log("ok: pins follow the filters; a Project keeps its project's agents across spaces.");
