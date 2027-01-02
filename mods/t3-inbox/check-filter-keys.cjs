// The standalone Inbox's filter (filter.js): the rows Enter acts on are the rows drawn, and what closes the date range keeps the keyboard.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const kit = require("./check-kit.js");

const c = vm.createContext({ terminals: () => [], agents: () => [], spaces: () => [], panes: () => [], shared: () => null, setShared() {}, props: () => ({}), settings: () => ({ zoom: 1 }), localStorage: { getItem: () => null, setItem() {} } });
vm.runInContext(`${kit.bundle((f) => fs.readFileSync(path.join(__dirname, f), "utf8"), "filter.js")}
globalThis.m = { inboxFilterItems, activateFilterItem, applyCustomRange, inboxSearchResults };`, c);
const m = c.m, cx = { notify() {} };
const input = (value = "") => ({ value: () => value, set_value(v) { value = v; } });
const filters = (o = {}) => ({ machine: [], scope: [], titleQuery: "", agentFilter: [], ...o });
const model = (o) => ({ now: 0, sp: [], ps: [], entries: [], filters: filters(o) });
const view = (o = {}) => ({ search: input(), titleInput: input(), knownAgents: [], customOpen: false, ...o });

// Enter in the search box looks the highlighted row up here: Clear is the last one while a filter is on.
assert.deepEqual(kit.plain(m.inboxFilterItems(view(), model()).map((x) => x.id)), ["grouping", "ordering"]);
const items = m.inboxFilterItems(view(), model({ notSeen: true }));
assert.equal(items.at(-1).kind, "clear", "Clear filters can be entered");
{
  const v = view({ notSeen: true, scopeAt: items.length - 1 });
  m.activateFilterItem(v, items.at(-1), cx);
  assert.deepEqual([v.notSeen, v.scopeAt], [false, -1], "cleared, with no row lit in Clear's place");
}
{
  let focused = 0;
  const v = view({ customOpen: true, rangeFocused: true, rangeFrom: input("2027-01-01"), rangeTo: input("2027-01-02"), filterFocus: { focus() { focused++; } } });
  m.applyCustomRange(v, cx);
  assert.deepEqual([v.updated, v.customOpen, v.rangeFocused, focused], ["custom", false, false, 1], "Enter in a date applies it and the panel has the keyboard");
  m.activateFilterItem(v, { kind: "updated", value: "today" }, cx);
  assert.equal(focused, 1, "the keyboard isn't moved when it wasn't in a date");
}
// Search matches the names the cards show, a paneless crew's among them: the model's own, not a second reading of the lists.
{
  const a = { address: "t1", pane: null }, found = { nameOf: () => "Janitor · main", ps: [], pinned: [], out: [a], work: [], nap: [], put: [] };
  assert.deepEqual(kit.plain(m.inboxSearchResults(found, "janitor").map((r) => r.title)), ["Janitor · main"]);
}
console.log("ok: the Inbox filter's keys");
