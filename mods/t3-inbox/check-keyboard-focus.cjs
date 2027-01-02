// Keyboard focus invariants for t3-inbox: navTab entry from the sidebar cursor, filter close clearing input focus flags.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const kit = require("./check-kit.js");

const element = kit.elements({ args: "auto", adds: ["child", "content", "trigger"] });
const { find } = kit;
const t = {
  foreground: "#eeeeef", muted: "#96989c", dim: "#65696f", accent: "#96b2d7", chrome: "#111720", background: "#111720", popover: "#1c1c1f",
  border: "#2c2c2f", selected: "#ffffff24", hover: "#ffffff14", input: "#26262a", solid: "#ffffff", solid_foreground: "#000000", raised: "#252529",
  working: "#e5c07b", blocked: "#d46a6a", ansi1: "#d46a6a", ansi3: "#d4a656", ansi2: "#8bc47a", idle: "#65696f",
};
const noop = () => null;
const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");

let focusedHandle = null;
const makeHandle = () => {
  const h = {
    is_focused: () => focusedHandle === h,
    focus() { focusedHandle = h; },
    release() { if (focusedHandle === h) focusedHandle = null; },
  };
  return h;
};
const sharedMap = new Map();
const winCalls = [];
const timers = [];
const cx = {
  focus_handle: makeHandle,
  notify: noop,
  stop_propagation: noop,
  bind_keys: noop,
  spawn: noop,
  timer: {
    after(ms, fn) { const t = { ms, fn, cancel() {} }; timers.push(t); return t; },
    every() { return { cancel() {} }; },
  },
};
const inputState = (opts = {}) => {
  let val = opts.value ?? "";
  const handlers = {};
  const st = {
    value: () => val,
    set_value: (v) => { val = v; },
    set_min: noop,
    on(ev, fn) { (handlers[ev] ??= []).push(fn); },
    focus() { focusedHandle = st; (handlers.focus ?? []).forEach((f) => f({}, cx)); },
    blur() { if (focusedHandle === st) focusedHandle = null; (handlers.blur ?? []).forEach((f) => f({}, cx)); },
  };
  return st;
};

let pendingCmds = [];
const ctx = vm.createContext({
  View: class View {},
  div: () => element("div"), svg: (s) => element("svg", s), image: (s) => element("image", s), h_flex: () => element("h"), v_flex: () => element("v"),
  Popup: { new: (id, trigger) => element("popup").id(id).child(trigger) },
  Popover: { new: (id) => element("popover").id(id) },
  Select: { new: (id) => element("select").id(id) },
  Input: { new: (st) => element("input", st) },
  NumberInput: { new: (st) => element("number-input", st) },
  InputState: { new: inputState },
  ScrollHandle: { new: () => ({ scroll_to_item: noop, release: noop }) },
  Buffer, createHash: noop,
  settings: () => ({ zoom: 1 }), props: () => ({}), run: noop, terminals: () => [], spaces: () => [], panes: () => [], agents: () => [],
  shared: (k) => sharedMap.get(k), setShared: (k, v) => sharedMap.set(k, v), setAgentOrder: noop,
  checking: () => true, readTextFile: async () => "", appHome: () => "/tmp",
  exec: async () => ({ code: 1, stdout: "" }), knownAgents: async () => [],
  nextCommand: () => new Promise((r) => { pendingCmds.push(r); }),
  keys: () => [], theme: () => t, closeOverlay: noop, openOverlay: noop, layout: () => null, machines: () => [], focused: () => null, hc: async () => ({ code: 1 }), notify: noop,
  window: Object.assign(() => ({ platform: "macos", visible: true, active: true }), {
    mouse_position: () => ({ x: 0, y: 0 }),
    viewport_size: () => ({ width: 1200, height: 800 }),
    focus_next: () => winCalls.push("next"),
    focus_prev: () => winCalls.push("prev"),
  }),
  localStorage: { getItem: noop, setItem: noop },
});
vm.runInContext(kit.bundle(read, "main.js"), ctx);
const Inbox = ctx.Mod;

// 1. navTab enters keyboard focus mode on the cursor's row, clears navKeyboard, and advances after TAB_DRAWN.
{
  const view = new Inbox();
  view.init({}, cx);
  view.navItems = [{ id: "card-t1" }, { id: "card-t2" }];
  view.navId = "card-t2";
  view.navKeyboard = true;
  view.navHandle.focus();
  timers.length = 0;
  winCalls.length = 0;

  view.navTab(1, cx);
  assert.equal(view.navKeyboard, false, "navKeyboard turns off once Tab enters focus-stop mode");
  assert.equal(view.fs.keyboard, true, "focus-stop keyboard mode is active");
  assert.ok(sharedMap.get("t3.focus"), "shared focus mode is set");
  assert.equal(timers.length, 1, "schedules focus_next after stop is drawn");
  timers[0].fn(cx);
  assert.deepEqual(winCalls, ["next"], "Tab advances via focus_next");

  // When navHandle is not focused (already on a stop), navTab steps immediately.
  winCalls.length = 0;
  view.navTab(-1, cx);
  assert.deepEqual(winCalls, ["prev"], "Shift-Tab steps back immediately when already on a stop");

  // navWrap is not itself a tab stop (tab_stop(false)) and binds InboxNav context.
  const tree = view.render(cx);
  const wrap = find(tree, "inbox-nav-wrap");
  assert.ok(wrap, "inbox-nav-wrap is rendered");
  assert.equal(wrap.style.tab_stop, false, "inbox-nav-wrap disables tab_stop");
  assert.equal(wrap.style.key_context, "InboxNav", "inbox-nav-wrap sets InboxNav key_context");
}

console.log("ok: t3-inbox keyboard focus invariants");
