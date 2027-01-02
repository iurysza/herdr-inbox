// Lists filter (lists-filter.js): "Updated today" follows the clock it is asked at; Leads only and Project match proj's labels across spaces.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { strip } = require("./check-kit.js");

const store = {};
const context = vm.createContext({
  Date, Set, Map, Array, Math, Number, String, RegExp, Boolean, Object,
  KEY: { listsFilter: "nexus.listsFilter" }, shared: (k) => store[k], setShared: (k, v) => { store[k] = v; },
  normalizeGrouping: (v, d) => v ?? d, normalizeOrdering: (v, d) => v ?? d,
});
vm.runInContext(strip(fs.readFileSync(path.join(__dirname, "lists-filter.js"), "utf8")) + `
globalThis.f = { startOfLocalDay, matchesUpdated, projectLabels, chiefLabels, chiefFace, projectFacts, normalizeListsFilter, effectiveListsFilter,
  matchesAgentFilters, matchesSpaceFilters, hasActiveListsFilters, activeListsFilterCount, writeListsFilter, clearListsFilter, readListsFilter, visibleUpdatedOptions, visibleProjects, UPDATED_OPTIONS, pickCrew, crewFilterRows, crewFilterLabel };`, context);
const f = context.f;
const { startOfLocalDay, matchesUpdated } = f;
const plain = (x) => JSON.parse(JSON.stringify(x));
const at = (day, h, m = 0) => new Date(2026, 11, day, h, m).getTime();

assert.equal(startOfLocalDay(at(10, 14)), at(10, 0));
assert.equal(startOfLocalDay(at(10, 14)), at(10, 0), "asked again, same answer");
assert.equal(startOfLocalDay(at(11, 0, 5)), at(11, 0), "past midnight it's the new day");
assert.equal(startOfLocalDay(at(10, 23)), at(10, 0), "and back again");
assert.equal(matchesUpdated(at(10, 23, 50), "today", null, at(10, 23, 55)), true);
assert.equal(matchesUpdated(at(10, 23, 50), "today", null, at(11, 0, 1)), false, "yesterday's activity leaves Today at midnight");


// proj's labels: a Lead, its workers, a terminal outside any project.
assert.deepEqual(plain(f.projectLabels({ labels: { project: "inbox", "project.role": "lead" } })), { lead: true, projectSlug: "inbox" });
assert.deepEqual(plain(f.projectLabels({ labels: { project: "inbox", "project.role": "worker" } })), { lead: false, projectSlug: "inbox" });
assert.deepEqual(plain(f.projectLabels({ labels: { project: "" } })), { lead: false, projectSlug: "" }, "a cleared label is no project");
assert.deepEqual(plain(f.projectLabels(undefined)), { lead: false, projectSlug: "" });

const entry = (space, projectSlug, lead) => ({ title: "t", branch: "", space, spaceName: space, machine: "", programKey: "pi", notSeen: false, activityAt: 1, projectSlug, lead });
// demo-lab's Lead in s1, its workers in s2 and s3; another project's Lead in s1 too; s4 outside any project.
const entries = [entry("s1", "demo-lab", true), entry("s2", "demo-lab", false), entry("s3", "demo-lab", false), entry("s5", "other", true), entry("s4", "", false)];
const facts = f.projectFacts(entries);
const shown = (filters, omit) => entries.filter((e) => f.matchesAgentFilters(e, { ...facts, ...filters }, 0, omit)).map((e) => `${e.space}:${e.projectSlug}`);
assert.deepEqual(shown({ leadsOnly: true }), ["s1:demo-lab", "s5:other"], "Leads only keeps Leads");
assert.deepEqual(shown({ scope: ["s1"] }), ["s1:demo-lab", "s2:demo-lab", "s3:demo-lab"], "a Project keeps its space and its project's workers in other spaces");
assert.deepEqual(shown({ scope: ["s2"] }), ["s1:demo-lab", "s2:demo-lab", "s3:demo-lab"], "from a worker's space too");
assert.deepEqual(shown({ scope: ["s4"] }), ["s4:"], "a space with no project label is only itself");
assert.deepEqual(shown({ scope: ["s1"], leadsOnly: true }), ["s1:demo-lab"]);
assert.deepEqual(shown({ scope: ["s1"], leadsOnly: true }, "lead"), ["s1:demo-lab", "s2:demo-lab", "s3:demo-lab"], "a facet's own count leaves it out");
assert.deepEqual(shown({ scope: ["s1"] }, "scope"), ["s1:demo-lab", "s2:demo-lab", "s3:demo-lab", "s5:other", "s4:"]);
assert.equal(f.matchesAgentFilters(entry("s2", "demo-lab", false), { scope: ["s1"] }, 0), false, "with no facts, a Project is its space alone");

// Projects only keeps every agent in a project, Lead and workers alike; with Leads only, the Leads alone.
assert.deepEqual(shown({ projectsOnly: true }), ["s1:demo-lab", "s2:demo-lab", "s3:demo-lab", "s5:other"], "Projects only drops the agent in no project");
assert.deepEqual(shown({ projectsOnly: true, leadsOnly: true }), ["s1:demo-lab", "s5:other"], "with Leads only: the Project Leads");
assert.deepEqual(shown({ projectsOnly: true }, "project"), ["s1:demo-lab", "s2:demo-lab", "s3:demo-lab", "s5:other", "s4:"], "its own count leaves it out");

// proj's Chief: project.role=chief in no project, named by project.title, else Chief.
assert.deepEqual(plain(f.chiefLabels({ labels: { "project.role": "chief" } })), { title: "Chief" });
assert.deepEqual(plain(f.chiefLabels({ labels: { "project.role": "chief", "project.title": " Chief of Staff " } })), { title: "Chief of Staff" });
assert.deepEqual(plain(f.chiefLabels({ labels: { "project.role": "chief", "project.title": "  " } })), { title: "Chief" }, "a blank title is Chief");
assert.deepEqual(plain(f.chiefLabels({ labels: { "project.role": "chief", project: "chief", "project.title": "Shepherd" } })), { title: "Shepherd" }, "the Chief's own project");
assert.equal(f.chiefLabels({ labels: { "project.role": "chief", project: "inbox" } }), null, "one in another project isn't the Chief");
assert.equal(f.chiefLabels({ labels: { "project.role": "lead", project: "inbox" } }), null);
assert.equal(f.chiefLabels(undefined), null);
// Its face (nexus.settings chiefAlias, chiefIcon): the alias over the title, Shepherd for a badge it doesn't know.
assert.deepEqual(plain(f.chiefFace("Chief of Staff")), { title: "Chief of Staff", icon: "shepherd" });
assert.deepEqual(plain(f.chiefFace("Chief of Staff", { chiefAlias: " Shepherd ", chiefIcon: "hal" })), { title: "Shepherd", icon: "hal" });
assert.equal(f.chiefFace("Chief of Staff", { chiefAlias: "   " }).title, "Chief of Staff", "a blank alias keeps the title");
assert.equal(f.chiefFace("", { chiefAlias: null }).title, "Chief");
assert.equal(f.chiefFace("Chief", { chiefIcon: "robot" }).icon, "shepherd", "an unknown badge is Shepherd's");

// Spaces: a Project keeps the spaces its project's agents are in; Leads only keeps spaces with a Lead.
const space = (id) => ({ id, name: id, machine: null });
const spacesShown = (filters) => ["s1", "s2", "s3", "s4", "s5"].filter((id) => f.matchesSpaceFilters(space(id), {}, { ...facts, ...filters }));
assert.deepEqual(spacesShown({ scope: ["s1"] }), ["s1", "s2", "s3"], "a project's sibling spaces");
assert.deepEqual(spacesShown({ leadsOnly: true }), ["s1", "s5"], "Leads only keeps spaces with a Lead");
assert.deepEqual(spacesShown({ scope: ["s1"], leadsOnly: true }), ["s1"]);
assert.deepEqual(spacesShown({ projectsOnly: true }), ["s1", "s2", "s3", "s5"], "Projects only keeps spaces holding a project's agent");
assert.deepEqual(spacesShown({}), ["s1", "s2", "s3", "s4", "s5"]);

// Stored, counted, cleared; Project team's old projectSlug is dropped.
assert.equal("projectSlug" in f.normalizeListsFilter({ projectSlug: ["a"] }), false, "an old Project team choice is forgotten");
assert.equal(f.normalizeListsFilter({ leadsOnly: 1 }).leadsOnly, true);
assert.equal(f.normalizeListsFilter(null).leadsOnly, false);
assert.equal(f.hasActiveListsFilters(f.normalizeListsFilter({})), false);
assert.equal(f.hasActiveListsFilters({ leadsOnly: true }), true);
assert.equal(f.activeListsFilterCount({ leadsOnly: true, scope: ["a", "b"], notSeen: true }), 4);
const eff = f.effectiveListsFilter({ leadsOnly: true }, [""], [{ id: "s1" }]);
assert.equal(eff.leadsOnly, true);
f.writeListsFilter({ leadsOnly: true, grouping: "space" });
assert.equal(f.readListsFilter().leadsOnly, true);
const cleared = f.clearListsFilter();
assert.equal(cleared.leadsOnly, false);
assert.equal(f.normalizeListsFilter({ projectsOnly: 1 }).projectsOnly, true);
assert.equal(f.normalizeListsFilter(null).projectsOnly, false);
assert.equal(f.activeListsFilterCount({ projectsOnly: true, leadsOnly: true }), 2, "the badge counts Projects only");
f.writeListsFilter({ projectsOnly: true });
assert.equal(f.readListsFilter().projectsOnly, true);
assert.equal(f.clearListsFilter().projectsOnly, false, "Clear filters clears Projects only");
// Hide Chief: off by default, kept, counted in the badge and cleared with the rest.
assert.equal(f.normalizeListsFilter(null).hideChief, false, "the Chief shows by default");
assert.equal(f.normalizeListsFilter({ hideChief: 1 }).hideChief, true);
assert.equal(f.hasActiveListsFilters(f.normalizeListsFilter({ hideChief: true })), true);
assert.equal(f.activeListsFilterCount({ hideChief: true, projectsOnly: true }), 2, "the badge counts Hide Chief");
f.writeListsFilter({ hideChief: true });
assert.equal(f.readListsFilter().hideChief, true);
assert.equal(f.clearListsFilter().hideChief, false, "Clear filters shows the Chief again");
assert.equal(cleared.grouping, "space", "Clear filters keeps Grouping");

// Crew: only its kind, or none of it; counted once in the badge, kept, cleared. A kind can't outlive Crew.
{
  const special = { ...entry("s1", "demo-lab", false), isCrew: true, crewBackground: false }, sched = { ...entry("s2", "demo-lab", false), isCrew: true, crewBackground: true };
  const all = [entry("s1", "demo-lab", true), special, sched], kept = (filters, omit) => all.map((e) => f.matchesAgentFilters(e, filters, 0, omit));
  assert.deepEqual(kept({}), [true, true, true]);
  assert.deepEqual(kept({ crew: "only" }), [false, true, true], "Crew keeps crew and nothing else");
  assert.deepEqual(kept({ crew: "only", crewKind: "scheduled" }), [false, false, true]);
  assert.deepEqual(kept({ crew: "only", crewKind: "specialist" }), [false, true, false]);
  assert.deepEqual(kept({ crew: "hide" }), [true, false, false]);
  assert.deepEqual(kept({ crew: "only" }, "crew"), [true, true, true], "its own count leaves it out");
  const crewFacts = f.projectFacts(all), keeps = (filters) => ["s1", "s2", "s3"].filter((id) => f.matchesSpaceFilters(space(id), {}, { ...crewFacts, ...filters }));
  assert.deepEqual(keeps({ crew: "only" }), ["s1", "s2"], "Spaces keeps those holding crew");
  assert.deepEqual(keeps({ crew: "only", crewKind: "scheduled" }), ["s2"]);
  assert.deepEqual(keeps({ crew: "hide" }), ["s1", "s2", "s3"], "hiding crew hides no space");

  const norm = (raw) => { const { crew, crewKind } = f.normalizeListsFilter(raw); return { crew, crewKind }; };
  assert.deepEqual(norm(null), { crew: null, crewKind: null });
  assert.deepEqual(norm({ crew: "bogus", crewKind: "scheduled" }), { crew: null, crewKind: null });
  assert.deepEqual(norm({ crew: "only", crewKind: "scheduled" }), { crew: "only", crewKind: "scheduled" });
  assert.equal(f.activeListsFilterCount({ crew: "only", crewKind: "scheduled" }), 1);
  assert.equal(f.hasActiveListsFilters({ crew: "hide" }), true);
  f.writeListsFilter({ crew: "only" });
  assert.equal(f.readListsFilter().crew, "only");
  assert.equal(f.clearListsFilter().crew, null, "Clear filters clears Crew");

  const pick = (cur, item) => plain(f.pickCrew(cur, item)), only = { kind: "crew", value: "only" }, kind = { kind: "crewKind", value: "scheduled" };
  assert.deepEqual(pick({}, only), { crew: "only", crewKind: null });
  assert.deepEqual(pick({ crew: "only", crewKind: "scheduled" }, only), { crew: null, crewKind: null }, "again: off, kind too");
  assert.deepEqual(pick({ crew: "hide" }, kind), { crew: "only", crewKind: "scheduled" }, "a kind asks for crew");
  assert.deepEqual(pick({ crew: "only", crewKind: "scheduled" }, kind), { crew: "only", crewKind: null });

  const rowsOf = (runs, cur) => plain(f.crewFilterRows(runs, cur).map((r) => [r.label, r.rowCount, r.checked]));
  assert.deepEqual(rowsOf([], {}), [], "no crew, no rows");
  assert.deepEqual(rowsOf([], { crew: "only" }), [["Crew", 0, true], ["Hide crew", null, false]], "a chosen one can always be unchosen");
  assert.deepEqual(rowsOf([{ ...sched, running: true }, { ...sched, running: false }], {}), [["Crew", 1, false], ["Scheduled", 2, false], ["Hide crew", null, false]], "Crew counts what's running");
}

// Updated: a wider window counting what the last shown one does is no choice; nor is one counting none; the chosen one stays.
{
  const ids = (counts, sel = null) => plain(f.visibleUpdatedOptions(f.UPDATED_OPTIONS, counts, sel).map((o) => o.id));
  const allIds = plain(f.UPDATED_OPTIONS.map((o) => o.id));
  const windows = allIds.filter((id) => id !== "custom");
  const same = Object.fromEntries(windows.map((id, i) => [id, i === 0 ? 0 : 4]));
  assert.deepEqual(ids(same), [windows[1], "custom"], "four in each wider window: only the narrowest that has them");
  assert.deepEqual(ids(same, windows.at(-1)), [windows[1], windows.at(-1), "custom"], "the chosen one stays, so it can be unchosen");
  const grow = Object.fromEntries(windows.map((id, i) => [id, i + 1]));
  assert.deepEqual(ids(grow), allIds, "each window adding rows keeps them all");
}
// Projects: one with no match goes, unless chosen.
assert.deepEqual(plain(f.visibleProjects([{ id: "a", rowCount: 2 }, { id: "b", rowCount: 0 }, { id: "c", rowCount: null }, { id: "d", rowCount: 0, checked: true }]).map((p) => p.id)), ["a", "d"]);

console.log("ok: Updated today follows the clock; Leads only and Project follow proj's labels.");
