// Lists filter (lists-filter.js): "Updated today" follows the clock it is asked at; Leads only and Project team match proj's labels.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { strip } = require("./check-kit.js");

const store = {};
const context = vm.createContext({
  Date, Set, Array, Math, Number, String, RegExp, Boolean, Object,
  KEY: { listsFilter: "t3.listsFilter" }, shared: (k) => store[k], setShared: (k, v) => { store[k] = v; },
  normalizeGrouping: (v, d) => v ?? d, normalizeOrdering: (v, d) => v ?? d,
});
vm.runInContext(strip(fs.readFileSync(path.join(__dirname, "lists-filter.js"), "utf8")) + `
globalThis.f = { startOfLocalDay, matchesUpdated, projectLabels, projectSlugChoices, normalizeListsFilter, effectiveListsFilter,
  matchesAgentFilters, hasActiveListsFilters, activeListsFilterCount, writeListsFilter, clearListsFilter, readListsFilter };`, context);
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
const entries = [entry("s1", "inbox", true), entry("s2", "inbox", false), entry("s3", "inbox", false), entry("s1", "proj", true), entry("s4", "", false)];
const shown = (filters, omit) => entries.filter((e) => f.matchesAgentFilters(e, filters, 0, omit)).map((e) => `${e.space}:${e.projectSlug}`);
assert.deepEqual(shown({ leadsOnly: true }), ["s1:inbox", "s1:proj"], "Leads only keeps Leads");
assert.deepEqual(shown({ projectSlug: ["inbox"] }), ["s1:inbox", "s2:inbox", "s3:inbox"], "a project's Lead and workers, across spaces");
assert.deepEqual(shown({ projectSlug: ["inbox", "proj"], leadsOnly: true }), ["s1:inbox", "s1:proj"]);
assert.deepEqual(shown({ projectSlug: ["inbox"], leadsOnly: true }, "lead"), ["s1:inbox", "s2:inbox", "s3:inbox"], "a facet's own count leaves it out");
assert.deepEqual(shown({ projectSlug: ["inbox"], scope: ["s2"] }), ["s2:inbox"], "and narrows with Space");
assert.deepEqual([...f.projectSlugChoices(entries)], ["inbox", "proj"], "each slug once, no empty");
assert.deepEqual([...f.projectSlugChoices(entries, ["gone"])], ["gone", "inbox", "proj"], "a chosen slug stays to be unchecked");

// Stored, counted, cleared.
assert.deepEqual(plain(f.normalizeListsFilter({ leadsOnly: 1, projectSlug: ["a", "a", "", 3, "b"] })).projectSlug, ["a", "b"]);
assert.equal(f.normalizeListsFilter({ leadsOnly: 1 }).leadsOnly, true);
assert.equal(f.normalizeListsFilter(null).leadsOnly, false);
assert.equal(f.hasActiveListsFilters(f.normalizeListsFilter({})), false);
assert.equal(f.hasActiveListsFilters({ leadsOnly: true }), true);
assert.equal(f.hasActiveListsFilters({ projectSlug: ["a"] }), true);
assert.equal(f.activeListsFilterCount({ leadsOnly: true, projectSlug: ["a", "b"], notSeen: true }), 4);
const eff = f.effectiveListsFilter({ leadsOnly: true, projectSlug: ["inbox"] }, [""], [{ id: "s1" }]);
assert.equal(eff.leadsOnly, true);
assert.deepEqual(plain(eff.projectSlug), ["inbox"], "a slug with no live terminal stays chosen until unchecked");
f.writeListsFilter({ leadsOnly: true, projectSlug: ["inbox"], grouping: "space" });
assert.equal(f.readListsFilter().leadsOnly, true);
const cleared = f.clearListsFilter();
assert.equal(cleared.leadsOnly, false);
assert.deepEqual(plain(cleared.projectSlug), []);
assert.equal(cleared.grouping, "space", "Clear filters keeps Grouping");

console.log("ok: Updated today follows the clock; Leads only and Project team follow proj's labels.");
