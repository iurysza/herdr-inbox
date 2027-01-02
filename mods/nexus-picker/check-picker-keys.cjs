// Go to by keyboard: Tab stays in the popup, between the search and the footer's button, and the arrows give Enter back to the list.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const kit = require("./check-kit.js");
const element = kit.elements();
let held = null, bound = [];
const handle = () => { const h = { focus() { held = h; }, is_focused: () => held === h }; return h; };
const cx = { notify() {}, stop_propagation() {}, focus_handle: handle, bind_keys: (b) => bound.push(...b), timer: { every: () => ({ cancel() {} }) } };
const pane = (p) => ({ pane: p, tab: "c", terminal: p, program: { name: p }, title: p });
const ps = [pane("a"), pane("b"), pane("c")], shared = {}, ran = [];
const c = vm.createContext({
  View: class {}, div: () => element(), h_flex: () => element(), v_flex: () => element(), svg: () => element(), image: () => element(), Input: { new: () => element("input") },
  InputState: { new: () => { const on = {}, h = handle(); return { on: (e, f) => { on[e] = f; }, value: () => "", focus: h.focus, submit: () => on.submit({}, cx) }; } },
  settings: () => ({ zoom: 1 }), spaces: () => [{ id: "s", name: "web", machine: null, active: true, tabs: [{ id: "c", name: "1", active: true }] }], panes: () => [...ps], agents: () => [], terminals: () => [],
  focused: () => ({ pane: "a" }), window: () => ({ platform: "macos" }), run: (...a) => ran.push(a), theme: () => new Proxy({}, { get: (_t, k) => String(k) }), props: () => ({ overlay: "o" }), closeOverlay() {},
  checking: () => true, shared: (k) => shared[k], setShared: (k, v) => { shared[k] = v; }, Buffer: {}, createHash() {}, exec() {}, readTextFile() {}, appHome: () => "",
});
vm.runInContext(kit.bundle((f) => fs.readFileSync(path.join(__dirname, f), "utf8")), c);
const m = new c.Mod();
m.init({}, cx);
const search = held, key = (k) => kit.fire(m.render(), "on_key_down", { key: k, modifiers: {} }, cx);
const tab = () => { kit.fire(m.render(), "on_action:nexus_picker_tab", {}, cx); kit.fire(m.render(), "on_key_up", { key: "tab" }, cx); };
const ringed = () => kit.walk(kit.find(m.render(), "picker-new")).some((n) => n.style?.border_color === "accent");

// The Input's own keymap takes Tab unless a deeper context has it.
for (const context of ["NexusPicker > Input", "NexusPicker"]) for (const keystroke of ["tab", "shift-tab"])
  assert.ok(bound.some((b) => b.context === context && b.keystroke === keystroke && b.action === "nexus_picker_tab"), `${keystroke} in ${context}`);
assert.equal(m.render().style.key_context, "NexusPicker");

assert.ok(search && !ringed(), "opens in the search");
tab();
assert.ok(held !== search && ringed(), "Tab: the button, ringed");
tab();
assert.ok(held === search && !ringed(), "Tab again: the search, never out of the popup");
tab(); key("down");
assert.ok(held === search && !ringed(), "an arrow on the button walks the list, so Enter is the list's again");
m.input.submit();
assert.equal(JSON.stringify(ran.at(-1)), JSON.stringify(["pane.focus", { pane: "c" }]));
console.log("ok: Go to's Tab stays in the popup");
