// The settings dialog: the sidebar's one settings button leads on to Herdr's own Settings and Keyboard shortcuts.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const kit = require("./check-kit.js");
const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const element = kit.elements({ args: "auto", adds: ["child", "content", "trigger"] }), did = [];
const handle = () => ({ focus() {}, is_focused: () => false });
const c = vm.createContext({ div: () => element(), svg: (s) => element("svg", s), image: (s) => element("image", s), h_flex: () => element(), v_flex: () => element(),
  Popup: { new: () => element() }, Select: { new: (id) => element("select").id(id) }, Input: { new: () => element("input") }, InputState: { new: () => ({ on() {}, set_value() {}, value: () => "" }) },
  ScrollHandle: { new: () => ({ scroll_to_item() {} }) }, theme: () => ({ foreground: "#ffffff", accent: "#0000ff", border: "#222222" }), props: () => ({ overlay: "ov" }),
  closeOverlay: (id) => did.push(["close", id]), run: (command) => did.push(["run", command]), shared: () => undefined, setShared() {}, appHome: () => "/app", readTextFile: async () => null, exec: async () => ({ stdout: "" }),
  layout: () => null, keys: () => [], window: () => ({ platform: "macos" }), settings: () => ({ zoom: 1 }) });
vm.runInContext(kit.bundle(read, "settings.js") + "\nglobalThis.api = { initSettings, settingsView };", c);
const cx = { notify() {}, stop_propagation() {}, focus_handle: handle, spawn() {}, timer: { after() {}, every() {} } }, view = {};
c.api.initSettings(view, cx);
for (const [id, command] of [["st-e-shortcuts", "nexus-tabs.shortcuts"], ["st-e-herdr", "app.settings"]]) {
  kit.fire(kit.find(c.api.settingsView(view), id), "on_click", {}, cx);
  assert.deepEqual(kit.plain(did.splice(0)), [["close", "ov"], ["run", command]], "this dialog goes first, so the next isn't under it");
}
console.log("ok: settings leads on to Keyboard shortcuts and Herdr's own Settings");
