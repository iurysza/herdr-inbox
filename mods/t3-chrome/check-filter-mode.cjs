// filter-mode.js: Tab's two modes, what each lists, and which copy of t3-chrome answers Tab.
const assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm");
const src = fs.readFileSync(`${__dirname}/filter-mode.js`, "utf8").replace(/^export /gm, "");
const m = vm.runInNewContext(src + "\n({ otherMode, matchProjects, filterNavOrder, tabAction });");

assert.equal(m.otherMode("all"), "projects");
assert.equal(m.otherMode("projects"), "all");
assert.equal(m.otherMode(undefined), "projects", "a filter with no mode yet is All");

const projects = [{ id: "a", name: "Herdr" }, { id: "b", name: "pi-stuff" }, { id: "c", name: "herdling" }];
assert.deepEqual([...m.matchProjects(projects, " HERD ").map((p) => p.id)], ["a", "c"], "case and spaces ignored");
assert.deepEqual([...m.matchProjects(projects, "").map((p) => p.id)], ["a", "b", "c"]);
assert.deepEqual([...m.matchProjects(projects, null).map((p) => p.id)], ["a", "b", "c"]);

const s = { quick: [{ id: "q" }], updated: [{ id: "u" }], agentRows: [{ id: "g" }], machineRows: [{ id: "m" }], projects: [{ id: "p1" }, { id: "p2" }] };
assert.deepEqual([...m.filterNavOrder("all", s).map((i) => i.id)], ["grouping", "ordering", "q", "u", "g", "m", "p1", "p2"]);
assert.deepEqual([...m.filterNavOrder("projects", s).map((i) => i.id)], ["p1", "p2"], "Projects walks only projects");

// Every copy hears Tab: exactly one acts.
const copies = (state) => [...[{}, { footer: true }, { part: "panel" }, { part: "filter" }].filter((c) => c.part !== "filter" || state.centerOpen)
  .map((c) => m.tabAction({ ...c, ...state })).filter((a) => a !== "none")];
assert.deepEqual(copies({ filterOpen: false, centerOpen: false }), ["walk"], "no filter: the brand copy walks the focus");
assert.deepEqual(copies({ filterOpen: true, centerOpen: false }), ["mode"], "the sidebar filter switches mode");
assert.deepEqual(copies({ filterOpen: false, centerOpen: true }), ["mode"], "the center filter switches mode, nothing walks");
// A hidden sidebar's brand copy hears nothing: Settings' copy walks instead, and only then.
const settingsCopies = (state) => [...[{ view: "settings" }, ...(state.sidebarHidden ? [] : [{}])]
  .map((c) => m.tabAction({ ...c, ...state })).filter((a) => a !== "none")];
assert.deepEqual(settingsCopies({ sidebarHidden: false }), ["walk"], "sidebar shown: one walk, from the brand copy");
assert.deepEqual(settingsCopies({ sidebarHidden: true }), ["walk"], "sidebar hidden: Settings walks");
assert.equal(m.tabAction({ view: "settings", sidebarHidden: false }), "none", "Settings leaves the walk to the brand copy");
assert.equal(m.tabAction({ sidebarHidden: true }), "none", "a hidden brand copy never walks");
console.log("ok: filter modes, project search, walk order and the one copy that answers Tab");
