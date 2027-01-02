// Keyboard focus invariants for nexus-chrome: Settings and Keyboard shortcuts Tab trapping, Chief name focus ring, and footer Undo recovery.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const kit = require("./check-kit.js");

const element = kit.elements({ args: "auto", adds: ["child", "content", "trigger"] });
const { find, walk, fire } = kit;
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
const ran = [];
const timers = [];
let currentProps = {};
const cx = {
  focus_handle: makeHandle,
  notify: noop,
  stop_propagation: noop,
  bind_keys: noop,
  spawn: noop,
  timer: {
    after: (ms, fn) => { const t = { ms, fn, cancel: noop }; timers.push(t); return t; },
    every: () => ({ cancel: noop }),
  },
};
const inputState = (opts = {}) => {
  let val = opts.value ?? "";
  const handlers = {};
  const st = {
    value: () => val,
    set_value: (v) => { val = v; },
    on(ev, fn) { (handlers[ev] ??= []).push(fn); },
    focus() { focusedHandle = st; (handlers.focus ?? []).forEach((f) => f({}, cx)); },
    blur() { if (focusedHandle === st) focusedHandle = null; (handlers.blur ?? []).forEach((f) => f({}, cx)); },
  };
  return st;
};
const scrolledTo = [];
const ctx = vm.createContext({
  View: class View {},
  div: () => element("div"), svg: (s) => element("svg", s), image: (s) => element("image", s), h_flex: () => element("h"), v_flex: () => element("v"),
  Popup: { new: (id, trigger) => element("popup").id(id).child(trigger) },
  Popover: { new: (id) => element("popover").id(id) },
  Select: { new: (id) => element("select").id(id) },
  Input: { new: (st) => element("input", st) },
  InputState: { new: inputState },
  ScrollHandle: { new: () => ({ scroll_to_item: (i) => scrolledTo.push(i), offset: () => ({ y: 0 }), viewport_size: () => ({ height: 400 }), release: noop }) },
  Buffer, createHash: noop,
  settings: () => ({ zoom: 1 }), props: () => currentProps, run: (...a) => ran.push(a),
  updates: () => ({ app: { ready: false } }), spaces: () => [],
  shared: (k) => sharedMap.get(k), setShared: (k, v) => sharedMap.set(k, v),
  checking: () => true, readTextFile: async () => "", writeTextFile: async () => {}, appHome: () => "/tmp",
  exec: async () => ({ code: 1, stdout: "" }), nextCommand: () => new Promise(noop),
  keys: () => [], theme: () => t, closeOverlay: noop, openOverlay: noop, layout: () => null, notify: noop,
  window: Object.assign(() => ({ platform: "macos", visible: true, active: true }), {
    mouse_position: () => ({ x: 0, y: 0 }),
    viewport_size: () => ({ width: 1200, height: 800 }),
  }),
  localStorage: { getItem: noop, setItem: noop },
});
vm.runInContext(kit.bundle(read, "main.js").replace("globalThis.Mod = class", "const drawButton = button, closableTab = tab;\nglobalThis.Mod = class") + "\nglobalThis.api = { initSettings, settingsView, settingsTab, initShortcuts, shortcutsView, shortcutsTab, onStop, focusStop };", ctx);
const { api, Mod: Chrome } = ctx;

// 1. Settings traps Tab / Shift-Tab inside the dialog and rings Chief name input.
{
  currentProps = { view: "settings", overlay: "ov-1" };
  const view = {};
  api.initSettings(view, cx);
  api.settingsView(view);

  const visited = [];
  for (let i = 0; i < 5; i++) {
    api.settingsTab(view, 1, cx);
    visited.push(api.onStop(view));
  }
  assert.deepEqual(visited, ["st-s-home", "st-s-sidebar", "st-afterAway", "st-homeMod", "st-s-home"], "Tab wraps inside Settings Home section");

  api.settingsTab(view, -1, cx);
  assert.equal(api.onStop(view), "st-homeMod", "Shift-Tab wraps from first control to last control");

  // Open a Select dropdown, then press Tab: dropdown closes and focus steps cleanly.
  view.picking = "homeMod";
  api.settingsTab(view, 1, cx);
  assert.equal(view.picking, null, "Tab closes open Select dropdown");
  assert.equal(api.onStop(view), "st-s-home", "Tab advances to first stop after closing dropdown");

  // Switch to Sidebar section and walk to Chief name text input.
  view.section = "sidebar";
  scrolledTo.length = 0;
  let reachedText = false;
  for (let i = 0; i < 15; i++) {
    api.settingsTab(view, 1, cx);
    if (view.textFocused === "chiefAlias") { reachedText = true; break; }
  }
  assert.ok(reachedText, "Tab reaches Chief name text input");
  const tree = api.settingsView(view);
  const inputNode = find(tree, "st-chiefAlias");
  assert.ok(inputNode, "Chief name input is rendered");
  const hasRing = walk(tree).some((n) => n.style?.border === 2 && n.style?.border_color === t.accent);
  assert.ok(hasRing, "Chief name draws a 2px accent focus ring while focused");
  assert.ok(scrolledTo.length > 0, "focusing Chief name scrolls its row into view");

  // Stepping past Chief name moves to Chief badge.
  api.settingsTab(view, 1, cx);
  assert.equal(view.textFocused, null, "leaving Chief name clears textFocused");
  assert.equal(api.onStop(view), "st-chiefIcon", "Tab advances from Chief name to Chief badge");
}

// 2. Keyboard shortcuts traps Tab / Shift-Tab inside the dialog and focuses the search input after mount.
{
  currentProps = { view: "shortcuts", overlay: "ov-2" };
  timers.length = 0;
  const view = {};
  api.initShortcuts(view, cx);
  assert.ok(view.keys, "initShortcuts creates a focus handle for #shortcuts");
  assert.equal(view.shortcutTyping, true, "opens with shortcutTyping active");
  const tree = api.shortcutsView(view);
  const root = find(tree, "shortcuts");
  assert.ok(root, "#shortcuts root is rendered");
  assert.equal(root.style.track_focus, view.keys, "#shortcuts tracks view.keys focus handle");
  assert.ok(walk(tree).some((n) => n.style?.border === 2 && n.style?.border_color === t.accent), "Filter shortcuts draws a 2px accent ring on open");
  assert.equal(timers.length, 1, "schedules post-mount timer to focus search input");
  // Simulate GPUI dropping pre-mount InputState.focus(), then running the post-mount timer.
  focusedHandle = null;
  timers[0].fn(cx);
  assert.equal(focusedHandle, view.shortcutSearch, "post-mount timer focuses shortcutSearch when still typing");

  api.shortcutsTab(view, 1, cx);
  assert.equal(api.onStop(view), "shortcuts-close", "Tab wraps from search to Close when query is empty");

  // If the timer fires after the user already tabbed away, it must not steal focus back.
  timers[0].fn(cx);
  assert.equal(api.onStop(view), "shortcuts-close", "post-mount timer does not steal focus when shortcutTyping is false");

  api.shortcutsTab(view, 1, cx);
  assert.equal(view.shortcutTyping, true, "Tab returns from Close to search");

  // With a query, Clear filter enters the cycle.
  view.shortcutQuery = "sidebar";
  api.shortcutsTab(view, 1, cx);
  assert.equal(api.onStop(view), "shortcuts-clear", "Tab reaches Clear filter when query is non-empty");
  api.shortcutsTab(view, 1, cx);
  assert.equal(api.onStop(view), "shortcuts-close", "Tab wraps from Clear filter to Close");
  api.shortcutsTab(view, -1, cx);
  assert.equal(api.onStop(view), "shortcuts-clear", "Shift-Tab wraps from Close to Clear filter");
}

// 3. Footer Undo recovers focus to clean-up when activated by keyboard or expired while focused.
{
  currentProps = { footer: true };
  sharedMap.set("nexus.focus", "me");
  sharedMap.set("nexus.notice", { action: "Settled", count: 1, live: true, shown: true, gen: 1, at: Date.now() });
  const footer = new Chrome();
  footer.init({}, cx);
  sharedMap.set("nexus.focus", footer.fs.me);
  let tree = footer.render(cx);
  api.focusStop(footer, "undo-notice-undo");
  tree = footer.render(cx);
  const undoBtn = find(tree, "undo-notice-undo");
  assert.ok(undoBtn, "Undo button is rendered");
  fire(undoBtn, "on_click", {}, cx);
  assert.equal(api.onStop(footer), "clean-up", "activating Undo by keyboard moves focus to clean-up");

  // Expiring notice while focused also recovers focus to clean-up.
  api.focusStop(footer, "undo-notice-undo");
  sharedMap.set("nexus.notice", { action: "Settled", count: 1, live: false, shown: false, gen: 1, at: Date.now() });
  timers.length = 0;
  footer.render(cx);
  while (timers.length) timers.shift().fn();
  assert.equal(api.onStop(footer), "clean-up", "expiring Undo notice moves focus to clean-up");
}

console.log("ok: nexus-chrome keyboard focus invariants");
