// filter-mode.js: Tab's two modes, what each lists, and which copy of nexus-chrome answers Tab.
const assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm");
const src = fs.readFileSync(`${__dirname}/filter-mode.js`, "utf8").replace(/^export /gm, "");
const m = vm.runInNewContext(src + "\n({ otherMode, matchProjects, filterNavOrder, tabAction, escapeAction, typedChar, FILTER_KEYS, rangeStep, SUB_CLICK_GUARD, pointInBox, submenuBlocksHover, submenuBlocksMove, submenuBlocksClick, FILTER_TRIGGER_BASE_W, FILTER_TRIGGER_BADGE_W, POPOVER_ALL_BODY_H, POPOVER_DISPLAY_H, filterTriggerWidth, popoverAnchorShift, popoverBodyHeight });");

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
assert.equal(m.tabAction({ view: "shortcuts", sidebarHidden: true }), "walk", "Keyboard shortcuts walks as Settings does");
assert.equal(m.tabAction({ sidebarHidden: true }), "none", "a hidden brand copy never walks");
// Escape pops one thing at a time, the filter last.
assert.equal(m.escapeAction({ subMenu: "grouping", customOpen: true, query: "x" }), "submenu");
assert.equal(m.escapeAction({ subMenu: null, customOpen: true, query: "x" }), "custom");
assert.equal(m.escapeAction({ subMenu: null, customOpen: false, query: "her" }), "clear", "text in the box: Escape clears it");
assert.equal(m.escapeAction({ subMenu: null, customOpen: false, query: "" }), "close");
assert.equal(m.escapeAction({}), "close");

// Typing always searches: printable keys type, bare letters too; chords, arrows and whitespace don't.
const key = (key, key_char, modifiers = {}) => ({ key, key_char, modifiers });
assert.equal(m.typedChar(key("j", "j")), "j", "bare j types, it doesn't walk");
assert.equal(m.typedChar(key("a", "A", { shift: true })), "A");
assert.equal(m.typedChar(key("j", "j", { control: true })), null, "ctrl-j walks");
assert.equal(m.typedChar(key("k", "k", { platform: true })), null);
assert.equal(m.typedChar(key("down", undefined)), null);
assert.equal(m.typedChar(key("space", " ")), null);
assert.equal(m.typedChar(key("tab", "\t")), null);

// Tab, Escape, Cmd+K (close) and Cmd+Shift+Backspace (clear) are bound in the filter's context, inside its inputs too.
for (const ctx of ["NexusFilter > Input", "NexusFilter"]) {
  for (const [k, act] of [["tab", "nexus_filter_mode"], ["shift-tab", "nexus_filter_mode_back"], ["escape", "nexus_filter_escape"], ["cmd-k", "nexus_filter_close"], ["cmd-shift-backspace", "nexus_filter_clear"]])
    assert.ok(m.FILTER_KEYS.some((b) => b.context === ctx && b.keystroke === k && b.action === act), `${k} -> ${act} bound in ${ctx}`);
}
for (const k of ["enter", "space"]) assert.ok(m.FILTER_KEYS.some((b) => b.context === "NexusFilterButton" && b.keystroke === k), `${k} presses a button before the Popover takes it`);
// Tab with the custom range open: the search, both dates, both buttons, and round.
const walk = (back) => { const seen = []; let s = "search"; do { s = m.rangeStep(s, back); seen.push(s); } while (s !== "search"); return seen; };
assert.deepEqual(walk(false), ["from", "to", "cancel", "apply", "search"]);
assert.deepEqual(walk(true), ["apply", "cancel", "to", "from", "search"]);
// Center-mode Grouping/Sorting submenu isolates hover, move, and click from project rows behind it.
const subBox = { x: 300, y: 80, width: 204, height: 104 };
const inside = { x: 360, y: 120 }, outside = { x: 360, y: 260 };
assert.equal(m.pointInBox(inside, subBox), true);
assert.equal(m.pointInBox(outside, subBox), false);
assert.equal(m.pointInBox(null, subBox), false);

assert.equal(m.submenuBlocksHover({ center: true, inProjects: true, subMenu: "grouping", subOver: false }), true, "center open submenu blocks project hover");
assert.equal(m.submenuBlocksHover({ center: true, inProjects: true, subMenu: "ordering", subOver: true }), true, "center hovered submenu blocks project hover");
assert.equal(m.submenuBlocksHover({ center: true, inProjects: false, subMenu: "grouping", subOver: false }), false, "left-column facets stay hoverable");
assert.equal(m.submenuBlocksHover({ center: false, inProjects: true, subMenu: "grouping", subOver: false }), false, "sidebar popover has no overlapping projects column");
assert.equal(m.submenuBlocksHover({ center: true, inProjects: true, subMenu: null, subOver: false }), false, "closed submenu allows project hover");

assert.equal(m.submenuBlocksMove({ center: true, inProjects: true, subMenu: "grouping", subOver: false, pos: inside, subBox }), true, "move inside submenu box does not close submenu via project row");
assert.equal(m.submenuBlocksMove({ center: true, inProjects: true, subMenu: "grouping", subOver: true, pos: outside, subBox }), true, "move while subOver does not close submenu");
assert.equal(m.submenuBlocksMove({ center: true, inProjects: true, subMenu: "grouping", subOver: false, pos: outside, subBox }), false, "move onto project row outside submenu can dismiss submenu");

assert.equal(m.submenuBlocksClick({ center: true, inProjects: true, subMenu: "grouping", subOver: true, subClickAt: 0, now: 1000, pos: inside, subBox }), true, "click while over submenu does not toggle project behind it");
assert.equal(m.submenuBlocksClick({ center: true, inProjects: true, subMenu: null, subOver: false, subClickAt: 980, now: 1000, pos: inside, subBox }), true, "same-click close race after submenu option click still blocks project toggle");
assert.equal(m.submenuBlocksClick({ center: true, inProjects: true, subMenu: "ordering", subOver: false, subClickAt: 0, now: 1000, pos: inside, subBox }), true, "click inside submenu bounds blocks project toggle even before subOver");
assert.equal(m.submenuBlocksClick({ center: true, inProjects: true, subMenu: "grouping", subOver: false, subClickAt: 0, now: 1000, pos: outside, subBox }), false, "click on project row outside submenu works");
assert.equal(m.submenuBlocksClick({ center: true, inProjects: true, subMenu: null, subOver: false, subClickAt: 800, now: 1000, pos: inside, subBox }), false, "click after guard expires works once submenu is closed");

// Popover layout-shift guards: fixed trigger widths, horizontal anchor compensation, and equal All/Projects height.
assert.equal(m.filterTriggerWidth({}), m.FILTER_TRIGGER_BASE_W);
assert.equal(m.filterTriggerWidth({ hasCountBadge: true }), m.FILTER_TRIGGER_BADGE_W);
assert.equal(m.filterTriggerWidth({ multiSpaces: true, shownSpacesCount: 2, extraSpaces: 0 }), 40);
assert.equal(m.filterTriggerWidth({ multiSpaces: true, shownSpacesCount: 3, extraSpaces: 2 }), 76);
assert.equal(m.popoverAnchorShift(m.FILTER_TRIGGER_BASE_W), 0);
assert.equal(m.popoverAnchorShift(m.FILTER_TRIGGER_BADGE_W), m.FILTER_TRIGGER_BADGE_W - m.FILTER_TRIGGER_BASE_W);
assert.equal(m.popoverAnchorShift(20), 0, "never shifts left when narrower than base");
assert.equal(m.popoverBodyHeight(false) + m.POPOVER_DISPLAY_H, m.popoverBodyHeight(true), "All and Projects reserve the same total popover height");

console.log("ok: filter modes, project search, walk order, the one copy that answers Tab, Escape's pops, Cmd+K/clear keys, typing to search, submenu bleed isolation and popover layout stability");
