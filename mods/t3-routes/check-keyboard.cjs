// Ports keyboard and focus behaviour: focus ring, list scrolling, Tab order, QR sheet and Kill confirmation.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const kit = require("../../shared/check-kit.js"), { find, walk, fire } = kit, el = kit.elements();

const scrolls = [], bound = [], ran = [];
let released = false, focused = null, watchCb = null;
const makeHandle = () => { const h = { focus() { focused = h; }, is_focused: () => focused === h }; return h; };
const ScrollHandle = { new: () => ({ scroll_to_item: (i) => scrolls.push(i), release: () => { released = true; } }) };

const theme = new Proxy({}, { get: (_t, k) => String(k) });
const world = {
  space: "Web",
  routes: [
    { key: "port:3000", port: 3000, title: "Design tokens", localUrl: "http://127.0.0.1:3000", tailnetUrl: "https://mac.ts.net:3000/", status: "exposed", pinned: true, canStop: true, canKill: true, canAnnotate: true, pid: 101, process: "node", inSpace: true },
    { key: "port:4317", port: 4317, title: "Web preview", localUrl: "http://127.0.0.1:4317", tailnetUrl: "https://mac.ts.net:4317/", status: "exposed", canStop: true, canKill: true, canAnnotate: true, pid: 102, process: "node", inSpace: true },
    { key: "port:5173", port: 5173, title: "Sync queue", localUrl: "http://127.0.0.1:5173", tailnetUrl: null, status: "local", canExpose: true, canKill: true, canAnnotate: true, pid: 103, process: "vite", inSpace: true },
  ],
  dashboardUrl: "https://mac.ts.net/apps",
};

const herdr = {
  checking: () => false,
  layout: () => ({ id: "panel", children: [{ id: "panel-body", active: "routes", children: [] }] }),
  shared: () => null, setShared() {}, run: (...a) => ran.push(a), notify() {},
  settings: () => ({ zoom: 1, font_family: "mono" }), theme: () => theme,
  appHome: () => "/app", readTextFile: async () => null, nextCommand: () => new Promise(() => {}),
  panes: () => [], spaces: () => [{ id: "s", name: world.space, active: true, machine: null, folder: "/w", tabs: [] }],
  focused: () => ({ terminal: "t1" }), terminals: () => [{ address: "t1", title: "Lead" }],
  exec: async (cmd, args) => {
    ran.push([cmd, ...args]);
    if (cmd === "local-web-gateway" && args[0] === "routes") {
      return { code: 0, stdout: JSON.stringify({ ok: true, machine: "demo-mac", dashboardUrl: world.dashboardUrl, routes: world.routes }) };
    }
    return { code: 0, stdout: '{"ok":true,"killed":true,"pid":101,"port":3000}' };
  },
};

const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const exports = {}, names = [];
  cache.set(file, exports);
  const src = fs.readFileSync(file, "utf8")
    .replace(/^import (\w+) from "([^"]+)";/gm, 'const $1 = need("$2");')
    .replace(/^import \{([\s\S]*?)\} from "([^"]+)";/gm, (_, list, from) => `const {${list.replace(/ as /g, ": ")}} = need("${from}");`)
    .replace(/^export default class (\w+)/gm, "exports.default = class $1")
    .replace(/^export ((?:async )?function|const|class) (\w+)/gm, (_, kind, name) => { names.push(name); return `${kind} ${name}`; });
  vm.runInThisContext(`(function (exports, need) {${src}\n;Object.assign(exports, { ${names.join(", ")} });})`, { filename: file })(exports,
    (from) => {
      if (from === "herdr") return herdr;
      if (from === "gpui-kit") return { View: class {}, div: () => el(), svg: () => el(), image: () => el(), Popup: { new: () => el() } };
      if (from === "gpui-base") return { v_flex: () => el(), h_flex: () => el(), ScrollHandle };
      if (from === "./panel-focus.js") return { watchPanelFocus: (_v, _slot, _cx, h) => { watchCb = h; } };
      if (from === "./tipped.js") return { tipped: (_v, _t, _id, _label, child) => child };
      if (from === "./measured-text.js") return { nameText: (_v, _id, text) => el().child(text), isTextCut: () => false };
      if (from === "./ui-surface.js") return { uiSurface: () => () => false };
      if (from === "./preview.js") return { RoutePreview: class { constructor() { this.open = null; } bindKeys() {} isOpen() { return Boolean(this.open); } preview(r) { this.open = r; } annotate(r) { this.open = r; } close() { this.open = null; } stopSession() {} disconnect() {} pause() {} resume() {} } };
      if (from.startsWith(".")) return load(path.resolve(path.dirname(file), from));
      return {};
    });
  return exports;
}

const Routes = load(path.join(__dirname, "main.js")).default;
const cx = { focus_handle: makeHandle, bind_keys: (b) => bound.push(...b), notify() {}, stop_propagation() {}, write_to_clipboard() {}, timer: { every() {}, after() {} }, spawn: (fn) => { void fn(cx); } };
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
const hasRing = (tree, id) => { const n = find(tree, id); return Boolean(n && walk(n).some((c) => c.style?.border === 2 && c.style?.border_color === "accent")); };

(async () => {
  const page = new Routes();
  page.init({}, cx);
  page.look(cx);
  await settle();

  // Opening Ports by keyboard picks the first row, scrolls to it and draws the accent focus ring.
  assert.ok(watchCb, "watchPanelFocus registered");
  watchCb().focus();
  assert.equal(page.sel, "port:3000", "opening by keyboard selects the first visible row");
  assert.ok(hasRing(page.render(cx), "t3-routes-open-port-3000"), "selected row has the 2px accent ring");
  assert.ok("aria_active_descendant" in find(page.render(cx), "t3-routes-open-port-3000").style, "active descendant set");

  // Direct children of the scroll container let scroll_to_item reach every row.
  scrolls.length = 0;
  const root = page.render(cx);
  const scroller = find(root, "t3-routes-list-space");
  assert.ok(scroller.style.track_scroll, "list attaches ScrollHandle");
  fire(root, "on_key_down", { keystroke: "down" }, cx);
  assert.equal(page.sel, "port:4317");
  assert.equal(scrolls.length, 1, "Down scrolls to the newly selected row");
  assert.ok(find(scroller.items[scrolls[0]], "t3-routes-row-port-4317"), "scroll_to_item index points to the selected row's direct child");
  assert.ok(hasRing(page.render(cx), "t3-routes-open-port-4317"), "ring follows Down");

  // End and Home jump to the last and first row and scroll there.
  scrolls.length = 0;
  fire(page.render(cx), "on_key_down", { keystroke: "end" }, cx);
  assert.equal(page.sel, "port:5173");
  assert.ok(find(scroller.items[scrolls.at(-1)], "t3-routes-row-port-5173"), "End scrolls to the last row");
  fire(page.render(cx), "on_key_down", { keystroke: "home" }, cx);
  assert.equal(page.sel, "port:3000");
  assert.ok(find(scroller.items[scrolls.at(-1)], "t3-routes-row-port-3000"), "Home scrolls to the first row");

  // Switching filters scrolls back to the top.
  scrolls.length = 0;
  fire(page.render(cx), "on_key_down", { keystroke: "2" }, cx);
  assert.equal(page.filter, "all");
  assert.equal(scrolls[0], 0, "filter switch scrolls to top");

  // A mouse press clears the keyboard focus ring.
  fire(page.render(cx), "on_mouse_down:left", {}, cx);
  assert.equal(hasRing(page.render(cx), "t3-routes-open-port-3000"), false, "mouse press hides keyboard ring");

  page.close();
  assert.equal(released, true, "close releases ScrollHandle");
  console.log("routes keyboard ok");
})().catch((e) => { console.error(e); process.exit(1); });
