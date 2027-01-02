// + 's menu and the docked Open a surface page (main.js surfaceView), drawn by the real mod in a fake kit: the launcher's rows
// in order with their number, and a row's number or letter opening that page in the panel.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const kit = require("./check-kit.js");

const element = kit.elements(), { find, strings } = kit;
const src = kit.bundle((f) => fs.readFileSync(path.join(__dirname, f), "utf8"));

function harness(part, live = {}) {
  const node = (id, extra = {}) => ({ id, ...extra });
  const root = node("root", { children: [
    node("sidebar", { children: [node("sidebar-lists", { active: "inbox", children: [] })] }),
    node("panel", { hidden: true, children: [node("panel-body", { active: "panel-empty",
      children: ["files", "project", "routes", "mentions", "chats", "review", "panel-empty"].map((id) => node(id)) })] }),
  ] });
  const findNode = (n, id) => n.id === id ? n : (n.children ?? []).map((c) => findNode(c, id)).find(Boolean);
  const state = { shared: {}, runs: [], closed: [] };
  const run = (name, args = {}) => {
    state.runs.push([name, kit.plain(args)]);
    if (name === "layout.show") findNode(root, args.id).hidden = false;
    else if (name === "layout.hide") findNode(root, args.id).hidden = true;
    else if (name === "layout.select") findNode(root, args.stack).active = args.child;
  };
  const focusHandle = { focus() {}, is_focused: () => false };
  const c = vm.createContext({
    View: class {}, div: () => element(), h_flex: () => element(), v_flex: () => element(), svg: (s) => element("svg", s), image: (s) => element("image", s),
    Popup: { new: (id, child) => { const p = element("popup"); p.key = id; p.items.push(child); return p; } },
    checking: () => true, theme: () => new Proxy({}, { get: (_t, k) => String(k) }), run, layout: () => root, updates: () => ({ app: {} }),
    props: () => ({ part, overlay: "ov1", lit: 0 }), shared: (k) => state.shared[k], setShared: (k, v) => { state.shared[k] = v; },
    spaces: () => [{ id: "s1", active: true, tabs: [{ id: "tb1", active: true }] }], panes: () => [], terminals: () => [], agents: () => [],
    focused: () => ({ space: "s1", tab: "tb1", pane: "p1" }), window: () => ({}), settings: () => ({ zoom: 1 }), keys: () => [],
    appHome: () => "/tmp", readTextFile: async () => null, writeTextFile: async () => {}, exec: async () => ({ code: 1 }), notify: () => "n",
    openOverlay: () => "ov2", closeOverlay: (id) => { state.closed.push(id); }, nextCommand: () => new Promise(() => {}),
    machines: () => [], pointerAt: () => null, localStorage: { getItem: () => null, setItem() {} }, ...live,
  });
  vm.runInContext(src, c);
  const view = new c.Mod();
  view.surfaceKeys = focusHandle; view.surfaceAt = 0; view.reviewReason = "";
  const cx = { notify() {}, stop_propagation() {}, focus_handle: () => focusHandle, spawn() {}, timer: { after: () => ({ cancel() {} }), every: () => ({ cancel() {} }) } };
  const draw = () => view.surfaceView(c.theme());
  return { view, cx, draw, root, findNode, state };
}

for (const part of ["surface-menu", "surface-empty"]) {
  const h = harness(part), tree = h.draw();
  const rows = [0, 1, 2, 3, 4, 5].map((i) => find(tree, `surface-option-${i}`));
  assert.deepEqual(rows.map((r) => strings(r)), [["Nexus", "1"], ["Artifacts", "2"], ["Chats", "3"], ["Ports", "4"], ["Files", "F"], ["Review", "R"]],
    `${part}: the rows in order, each with its key`);

  const keyDown = (key) => find(h.draw(), part).handlers.on_key_down({ key, keystroke: key, key_char: key, modifiers: {} }, h.cx);
  for (const [key, page] of [["1", "project"], ["2", "mentions"], ["3", "chats"], ["4", "routes"], ["m", "mentions"], ["p", "project"], ["c", "chats"], ["o", "routes"]]) {
    keyDown(key);
    assert.equal(h.findNode(h.root, "panel").hidden, false, `${part} ${key}: the panel shows`);
    assert.equal(h.findNode(h.root, "panel-body").active, page, `${part} ${key}: ${page} is selected`);
    assert.equal(h.state.shared["nexus.panelFocus"]?.slot, page, `${part} ${key}: ${page} takes the keyboard`);
  }
  assert.equal(h.state.closed.length, part === "surface-menu" ? 8 : 0, `${part}: the popup closes as it picks; the docked page stays`);
}

// A command goes to one waiter of a copy: the panel's head waits once, or ⌘T opens its menu every other press.
{
  let waiting = 0, opened = 0, hear;
  const h = harness("panel", { checking: () => false, nextCommand: () => { waiting++; return new Promise((r) => { hear = r; }); } });
  const cx = { ...h.cx, spawn: (fn) => { fn(h.cx); } };
  h.view.init({}, cx);
  assert.equal(waiting, 1);
  h.view.openSurfaceMenu = () => { opened++; };
  (async () => {
    for (let i = 0; i < 2; i++) { hear("surface-menu"); await new Promise(setImmediate); }
    assert.equal(opened, 2);
    console.log("ok check-surface-menu");
  })().catch((e) => { console.error(e); process.exit(1); });
}
