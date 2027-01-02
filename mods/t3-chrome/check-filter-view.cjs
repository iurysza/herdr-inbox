// The brand bar's filter (filter.js) in a fake kit: what its rows say and do matches the sidebar list it filters.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const kit = require("./check-kit.js");
const element = kit.elements(), { find, strings } = kit;
const src = kit.bundle((f) => fs.readFileSync(path.join(__dirname, f), "utf8"), "filter.js");

const cx = { notify() {}, stop_propagation() {}, bind_keys() {}, spawn() {}, focus_handle: () => ({ focus() {}, is_focused: () => false }), timer: { after: () => ({ cancel() {} }) } };
function open({ active = "inbox", agents = [], terminals = agents, panes = [], spaces = [], shared = {}, form = "center" } = {}) {
  const reads = {}, read = (name, list) => () => { reads[name] = (reads[name] ?? 0) + 1; return list; };
  const c = vm.createContext({
    div: () => element(), h_flex: () => element(), v_flex: () => element(), svg: (s) => element("svg", s), image: (s) => element("image", s),
    Popup: { new: (_id, child) => element("popup").child(child) }, Popover: { new: (id) => element("popover").id(id) }, Input: { new: () => element("input") }, ScrollHandle: { new: () => ({ scroll_to_item() {}, release() {} }) },
    InputState: { new: () => { const on = {}; let value = ""; return { on(e, f) { on[e] = f; }, fire: (e) => on[e]({}, cx), value: () => value, set_value(v) { value = v; }, type(v) { value = v; on.change({}, cx); },
      focus() { c.focused = this; }, set_selected_range() {} }; } },
    agents: read("agents", agents), terminals: read("terminals", terminals), panes: () => panes, spaces: () => spaces, machines: () => [], checking: () => true,
    settings: () => ({ zoom: 1 }), props: () => ({}), run() {}, closeOverlay() {}, window: () => ({}), keys: () => [],
    layout: () => ({ id: "sidebar", children: [{ id: "sidebar-lists", active, children: [] }] }),
    shared: (k) => shared[k], setShared: (k, v) => { shared[k] = v; },
  });
  vm.runInContext(`${src}\nglobalThis.m = { initSidebarFilter, filterBody, sidebarFilterModel, sidebarFilterItems, sidebarFilterTrigger, toggleSidebarFilter, activateSidebarFilterItem, applySidebarCustomRange, setFilterMode, readListsFilter };`, c);
  const view = { fs: { modal: true, handles: new Map(), free: [], own: new Set() } }, t = new Proxy({}, { get: (_t, k) => String(k) });
  c.m.initSidebarFilter(view, cx);
  const draw = () => c.m.filterBody(view, t, c.m.sidebarFilterModel(), { form });
  return { c, m: c.m, view, t, shared, reads, draw, press: (key) => draw().handlers.on_key_down({ key, modifiers: {} }, cx) };
}
const pi = { key: "pi", name: "Pi", agent: true };
const agent = (address, o = {}) => ({ address, pane: `p-${address}`, tab: `tab-${address}`, space: "s1", space_name: "web", state: "live", status: "idle", program: pi, title: address, labels: {}, ...o });

// With no grouping chosen, each list has its own: the row names the one in view, and picking Status there turns it on.
for (const [active, says] of [["inbox", "None"], ["lists", "Status"]]) {
  const h = open({ active });
  assert.deepEqual(strings(find(h.draw(), "sidebar-filter-grouping")), ["Grouping", says], `${active}: the list's own grouping`);
}
for (const pick of ["click", "enter"]) {
  const h = open();
  h.view.subMenu = "grouping";
  if (pick === "click") find(h.draw(), "sidebar-filter-grouping-status").handlers.on_click({}, cx);
  else { h.view.subKeys = true; h.view.subAt = 2; h.view.titleInput.fire("submit"); }
  assert.equal(h.m.readListsFilter().grouping, "status", `Inbox, ${pick}: Status groups by status`);
}
// The highlight is a place in the walked rows: it stays on the row Enter toggled when others go, and never falls on another.
{
  const lead = agent("lead", { labels: { "project.role": "lead", project: "x" } }), done = agent("done", { status: "done" });
  const h = open({ agents: [done, lead] });
  const ids = () => h.m.sidebarFilterItems(h.view, h.m.sidebarFilterModel()).map((x) => x.id);
  h.view.filterAt = ids().indexOf("leads-only"); h.view.filterKeys = true;
  assert.ok(ids().includes("not-seen"));
  h.view.titleInput.fire("submit");
  assert.ok(!ids().includes("not-seen"), "nothing unseen among the Leads: that row goes");
  assert.equal(ids()[h.view.filterAt], "leads-only");
  h.view.titleInput.type("le");
  assert.equal(h.view.filterAt, -1, "a new search lights no row");
  // Projects has its own search box: Enter on Clear there clears too.
  h.m.setFilterMode(h.view, "projects", cx);
  h.view.filterAt = ids().length - 1; h.view.filterKeys = true;
  h.view.projectSearch.fire("submit");
  assert.deepEqual([h.m.readListsFilter().leadsOnly, h.view.filterAt], [false, -1]);
}
// Applying the range takes its fields away: the search box has the keyboard again.
{
  const h = open();
  h.view.customOpen = true; h.view.rangeFrom.set_value("2027-01-01"); h.view.rangeTo.set_value("2027-01-02");
  h.view.rangeFrom.fire("focus"); h.view.rangeFrom.fire("submit");
  assert.deepEqual([h.m.readListsFilter().updated, h.view.customOpen, h.view.rangeFocused], ["custom", false, false]);
  assert.equal(h.c.focused, h.view.titleInput);
}
// So do Tab and closing the filter: a field taken away may never say it lost the keyboard, and the arrows would stay dead.
{
  const h = open({ agents: [agent("a")], spaces: [{ id: "s1", name: "web", tabs: [] }] });
  const inDate = () => { h.view.customOpen = true; h.view.rangeTo.fire("focus"); assert.equal(h.view.rangeFocused, true); };
  inDate();
  h.press("tab");
  assert.deepEqual([h.view.customOpen, h.view.rangeFocused], [false, false], "Tab in a date");
  assert.equal(h.c.focused, h.view.projectSearch);
  h.press("down");
  assert.equal(h.view.filterAt, 0, "the arrows walk Projects");
  h.view.filterOpen = true; inDate();
  h.m.toggleSidebarFilter(h.view, cx);
  assert.deepEqual([h.view.filterOpen, h.view.rangeFocused], [false, false], "the filter's key closes it");
  h.view.filterOpen = true; inDate();
  kit.fire(kit.walk(h.m.filterBody(h.view, h.t, h.m.sidebarFilterModel(), { form: "popover" })).find((n) => n.handlers?.["on_action:t3_filter_close"]), "on_action:t3_filter_close", {}, cx);
  assert.deepEqual([h.view.filterOpen, h.view.rangeFocused], [false, false], "so does its close key");
  h.view.filterOpen = true; inDate();
  kit.fire(find(h.m.sidebarFilterTrigger(h.view, h.t, { cx }).trigger, "sidebar-filter-menu"), "on_open_change", false, cx);
  assert.deepEqual([h.view.filterOpen, h.view.rangeFocused], [false, false], "a press outside closes it");
}
// Counts read the agents as Agents does: a sub-agent's project counts for its space, and names are the cards'.
{
  const top = agent("top"), kid = agent("kid", { parent: "top", labels: { project: "x" } }), far = agent("far", { space: "s2", labels: { project: "x" } });
  const h = open({ agents: [top, kid, far], spaces: [{ id: "s1", name: "web", tabs: [] }, { id: "s2", name: "api", tabs: [] }] });
  const row = h.m.sidebarFilterItems(h.view, h.m.sidebarFilterModel()).find((x) => x.id === "s1");
  assert.equal(row.rowCount, 2, "the far agent is of the project the sub-agent is in");
}
{
  const both = ["a", "b"].map((x) => agent(x, { tab: "t", title: "Fix the login page" }));
  const h = open({ agents: both, panes: [{ pane: "p-a", tab: "t", terminal: "a", branch: "main" }, { pane: "p-b", tab: "t", terminal: "b", branch: "login" }] });
  assert.deepEqual(kit.plain(h.m.sidebarFilterModel().entries.map((e) => e.title)), ["Fix the login page · main", "Fix the login page · login"]);
}
// Closed, the button draws from the stored filter alone: the brand bar draws often, and the rows are for the open filter.
{
  const h = open({ agents: [agent("a")] });
  h.shared["t3.listsFilter"] = { notSeen: true };
  for (const k of Object.keys(h.reads)) delete h.reads[k];
  assert.ok(h.m.sidebarFilterTrigger(h.view, h.t, { cx }).filterW > 0);
  assert.equal(h.reads.terminals, undefined, "no terminal is read");
}
console.log("ok: the brand bar's filter");
