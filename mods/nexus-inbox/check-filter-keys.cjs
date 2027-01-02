// The standalone Inbox's filter (filter.js): the rows Enter acts on are the rows drawn, and what closes the date range keeps the keyboard.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const kit = require("./check-kit.js");
const element = kit.elements();

const c = vm.createContext({
  div: () => element(), h_flex: () => element(), v_flex: () => element(), svg: (s) => element("svg", s), image: (s) => element("image", s),
  Popup: { new: (_id, child) => element("popup").child(child) }, Popover: { new: (id) => element("popover").id(id) }, Input: { new: () => element("input") }, run() {}, machines: () => [], layout: () => ({}),
  terminals: () => [], agents: () => [], spaces: () => [], panes: () => [], shared: () => null, setShared() {}, props: () => ({}), settings: () => ({ zoom: 1 }), localStorage: { getItem: () => null, setItem() {} },
});
vm.runInContext(`${kit.bundle((f) => fs.readFileSync(path.join(__dirname, f), "utf8"), "filter.js")}
globalThis.m = { inboxFilterItems, activateFilterItem, applyCustomRange, inboxSearchResults, inboxTop };`, c);
const m = c.m, cx = { notify() {}, stop_propagation() {} };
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
  const v = view({ customOpen: true, rangeFocused: true, rangeFrom: input("2027-01-01"), rangeTo: input("2027-01-02"), filterFocus: { focus() { focused++; }, is_focused: () => focused > 0 } });
  m.applyCustomRange(v, cx);
  assert.deepEqual([v.updated, v.customOpen, v.rangeFocused, focused], ["custom", false, false, 1], "Enter in a date applies it and the panel has the keyboard");
  m.activateFilterItem(v, { kind: "updated", value: "today" }, cx);
  assert.equal(focused, 1, "the keyboard isn't moved when it wasn't in a date");
}
// A field taken away may never say it lost the keyboard: whatever takes it away says so, or the panel's keys stay dead.
{
  let focused = 0;
  const t = new Proxy({}, { get: (_t, k) => String(k) });
  const v = view({ fs: { modal: true, handles: new Map(), free: [], own: new Set() }, inline: { query: "", at: null }, scopeOpen: true, scopeAt: 0, customOpen: true, rangeFocused: true, rangeFrom: input(), rangeTo: input(), filterFocus: { focus() { focused++; }, is_focused: () => focused > 0 } });
  const draw = () => m.inboxTop(v, t, { ...model(), scope: [] });
  const press = (key) => kit.fire(kit.find(draw(), "inbox-scope-panel"), "on_key_down", { key, modifiers: {} }, cx);
  press("escape");
  assert.deepEqual([v.scopeOpen, v.customOpen, v.rangeFocused, focused > 0], [true, false, false, true], "Escape in a date closes the range alone");
  press("down");
  assert.equal(v.scopeAt, 1, "and the arrows walk the rows");
  v.customOpen = v.rangeFocused = true;
  kit.fire(kit.find(draw(), "inbox-scope-menu"), "on_open_change", false, cx);
  assert.deepEqual([v.customOpen, v.rangeFocused], [false, false], "closing the filter from a date");
}
// Search matches the names the cards show, a paneless crew's among them: the model's own, not a second reading of the lists.
{
  const a = { address: "t1", pane: null }, found = { nameOf: () => "Janitor · main", ps: [], pinned: [], out: [a], work: [], nap: [], put: [] };
  assert.deepEqual(kit.plain(m.inboxSearchResults(found, "janitor").map((r) => r.title)), ["Janitor · main"]);
}
// The standalone custom range by keys: picking it focuses From, Tab walks both dates and buttons with rings, and actions press them.
{
  let held = null;
  const focusable = (name) => ({ focus() { held = name; }, is_focused: () => held === name });
  const field = (name, value = "") => ({ ...focusable(name), value: () => value, set_value(v) { value = v; } });
  const t = new Proxy({}, { get: (_t, k) => String(k) });
  for (const [tabs, btnId, expectedUpdated] of [[3, "filter-range-apply", "custom"], [2, "filter-range-cancel", undefined]]) {
    held = null;
    const v = view({
      fs: { modal: true, handles: new Map(), free: [], own: new Set() },
      inline: { query: "", at: null },
      scopeOpen: true, scopeAt: 0, scopeKeys: true,
      titleInput: field("search"),
      rangeFrom: field("from"), rangeTo: field("to"),
      rangeKeys: { cancel: focusable("cancel"), apply: focusable("apply") },
      filterFocus: focusable("panel"),
    });
    const draw = () => m.inboxTop(v, t, { ...model({ notSeen: true }), scope: [] });
    m.activateFilterItem(v, { kind: "updated", value: "custom" }, cx);
    assert.deepEqual([v.customOpen, held], [true, "from"], "opening Custom range focuses From");
    assert.equal(kit.find(draw(), "filter-range-from").style.border_color, "accent");
    const ring = (id) => { const s = kit.find(draw(), id).style; return [s.border_color, "aria_active_descendant" in s]; };
    assert.deepEqual(ring("filter-grouping"), [undefined, false], "no ring on Grouping while range has focus");
    v.scopeAt = m.inboxFilterItems(v, model({ notSeen: true })).length - 1;
    assert.deepEqual(ring("filter-clear"), [undefined, false], "no ring on Clear filters while range has focus");
    for (let i = 0; i < tabs; i++) kit.fire(kit.find(draw(), "inbox-scope-panel"), "on_action:nexus_inbox_filter_tab", {}, cx);
    assert.equal(held, btnId.endsWith("apply") ? "apply" : "cancel", `Tab reaches ${btnId}`);
    kit.fire(kit.find(draw(), btnId), "on_action:nexus_inbox_filter_press", {}, cx);
    assert.deepEqual([v.customOpen, v.updated, held], [false, expectedUpdated, "panel"], `${btnId} closes range and returns focus to panel`);
  }
}
console.log("ok: the Inbox filter's keys");
