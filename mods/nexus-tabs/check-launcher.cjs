// ⌥T, ⌥1…⌥4 and ⌥Esc (launcher.js), with the real panel.js over a fake layout that applies its layout.* runs.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { bundle, plain } = require("./check-kit.js");

const src = bundle((f) => fs.readFileSync(path.join(__dirname, f), "utf8"), "launcher.js")
  + "\nglobalThis.api = { openLauncher, openSurface, focusChat, zenStep, panelState };";

function harness({ left = true, right = false, pages = ["files", "project", "routes", "mentions", "chats", "panel-empty"] } = {}) {
  const node = (id, extra = {}) => ({ id, ...extra });
  const root = node("root", { children: [
    node("sidebar", { hidden: !left, children: [node("sidebar-lists", { active: "inbox", children: [node("inbox"), node("lists")] })] }),
    node("work", { children: [node("window-end", { size: { px: 0 } })] }),
    node("panel", { hidden: !right, size: { px: 540 }, children: [node("panel-body", { active: "panel-empty", children: pages.map((id) => node(id)) })] }),
  ] });
  const find = (n, id) => n.id === id ? n : (n.children ?? []).map((c) => find(c, id)).find(Boolean);
  const state = { shared: {}, runs: [], overlays: [], notes: [] };
  const run = (name, args = {}) => {
    state.runs.push([name, plain(args)]);
    if (name === "layout.hide") find(root, args.id).hidden = true;
    else if (name === "layout.show") find(root, args.id).hidden = false;
    else if (name === "layout.toggle") find(root, args.id).hidden = !find(root, args.id).hidden;
    else if (name === "layout.select") find(root, args.stack).active = args.child;
  };
  const c = vm.createContext({
    layout: () => root, run, window: () => ({}), exec: async () => ({ code: 1 }),
    spaces: () => [{ id: "s1", active: true, tabs: [{ id: "tb1", active: true }] }],
    panes: () => [{ pane: "p1", tab: "tb1", terminal: "t1", focused: true }],
    focused: () => ({ space: "s1", tab: "tb1", pane: "p1", terminal: "t1" }),
    shared: (k) => state.shared[k], setShared: (k, v) => { state.shared[k] = v; },
    openOverlay: (spec) => { state.overlays.push(plain(spec)); return "ov1"; },
    notify: (n) => { state.notes.push(plain(n)); return "n"; },
    terminals: () => [], props: () => null,
  });
  vm.runInContext(src, c);
  return { api: c.api, root, find, state, ran: (name, id) => state.runs.some(([n, a]) => n === name && (id === undefined || a.id === id)) };
}

// ⌥1…⌥4: the page shown and selected, the panel opened if it was closed, never put away when it already shows that page.
for (const page of ["mentions", "project", "chats", "routes"]) {
  const h = harness({ right: false });
  assert.equal(h.api.openSurface(page), true, `${page}: opens`);
  assert.equal(h.find(h.root, "panel").hidden, false, `${page}: the closed panel opens`);
  assert.equal(h.find(h.root, "panel-body").active, page, `${page}: its slot is selected`);
  assert.equal(h.api.panelState().active, page, `${page}: its tab is active`);
  assert.equal(h.state.shared["nexus.panelFocus"]?.slot, page, `${page}: the page is asked to take the keyboard`);
  assert.equal(h.api.openSurface(page), true, `${page}: again`);
  assert.equal(h.find(h.root, "panel").hidden, false, `${page}: pressed again it stays open (no toggle)`);
  assert.equal(h.find(h.root, "panel-body").active, page);
}
{
  const h = harness({ right: true });
  h.api.openSurface("mentions");
  h.api.openSurface("routes");
  assert.equal(h.find(h.root, "panel-body").active, "routes", "an open panel switches to the asked page");
  assert.deepEqual([...h.api.panelState().tabs.map((t) => t.id)], ["mentions", "routes"]);
}
{
  const h = harness({ pages: ["files", "panel-empty"] });
  assert.equal(h.api.openSurface("routes"), false, "a layout without the page");
  assert.equal(h.state.notes[0].level, "warning");
  assert.match(h.state.notes[0].title, /Ports unavailable/);
  assert.equal(h.find(h.root, "panel").hidden, true, "nothing opens");
}

// ⌥T: nexus-chrome's launcher popup, at the window's top right, with the panel hidden (nexus-chrome's head can't hear it then).
{
  const h = harness({ right: false });
  h.api.openLauncher({ width: 1200, height: 800 }, 1);
  const o = h.state.overlays[0];
  assert.equal(o.mod, "nexus-chrome");
  assert.equal(o.kind, "popup");
  assert.deepEqual(o.props, { part: "surface-menu", lit: 0 });
  assert.equal(o.height, 5 * 28 + 8, "Nexus, Artifacts, Chats, Ports and Files");
  assert.ok(o.at.x + o.width <= 1200 && o.at.x > 900, "right-aligned in the window");
  assert.equal(h.find(h.root, "panel").hidden, true, "opening the menu doesn't open the panel");
  h.api.openLauncher(undefined, 1);
  assert.equal(h.state.overlays[1].at, undefined, "without a viewport, the pointer");
}

// ⌥Esc: what shows goes and is remembered; with both gone, only what it put away comes back; a third press starts over.
assert.deepEqual(plain(harness().api.zenStep({ left: false, right: false }, null)), { hide: null, show: null, saved: null }, "nothing to restore: nothing");
{
  const h = harness({ left: true, right: true });
  h.api.openSurface("project");
  h.state.runs.length = 0;
  const fits = [];
  let saved = h.api.focusChat(null, (hidden) => fits.push(hidden));
  assert.deepEqual(plain(saved), { left: true, right: true });
  assert.equal(h.find(h.root, "sidebar").hidden, true, "the left sidebar goes");
  assert.equal(h.find(h.root, "panel").hidden, true, "the panel goes");
  assert.deepEqual(fits, [true], "the tab row is fitted for a hidden sidebar");
  assert.ok(h.ran("nexus-actions.dismiss-details"), "Details goes");
  assert.ok(h.state.runs.some(([n, a]) => n === "pane.focus" && a.pane === "p1"), "the keyboard goes to the terminal");

  h.state.runs.length = 0;
  saved = h.api.focusChat(saved, (hidden) => fits.push(hidden));
  assert.equal(saved, null, "restored: nothing left to restore");
  assert.equal(h.find(h.root, "sidebar").hidden, false, "the left sidebar comes back");
  assert.equal(h.find(h.root, "panel").hidden, false, "the panel comes back");
  assert.equal(h.find(h.root, "panel-body").active, "project", "on the page it showed");
  assert.deepEqual(fits, [true, false]);
}
{
  const h = harness({ left: false, right: true });
  h.api.openSurface("chats");
  let saved = h.api.focusChat(null, () => {});
  assert.deepEqual(plain(saved), { left: false, right: true }, "only the panel was showing");
  saved = h.api.focusChat(saved, () => {});
  assert.equal(h.find(h.root, "sidebar").hidden, true, "the left sidebar it didn't hide stays hidden");
  assert.equal(h.find(h.root, "panel").hidden, false);
}
{
  const h = harness({ left: true, right: false });
  let saved = h.api.focusChat(null, () => {});
  // Something else brings the sidebar back in between: the next press hides again rather than restoring.
  h.find(h.root, "sidebar").hidden = false;
  saved = h.api.focusChat(saved, () => {});
  assert.deepEqual(plain(saved), { left: true, right: false });
  assert.equal(h.find(h.root, "sidebar").hidden, true);
}

console.log("ok check-launcher");
