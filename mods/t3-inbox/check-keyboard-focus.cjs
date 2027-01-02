// Keyboard focus invariants for t3-inbox: navTab entry from the sidebar cursor, filter close clearing input focus flags.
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
vm.runInContext(kit.bundle(read, "main.js").replace("globalThis.Mod = class", "const pinAgent = pin;\nglobalThis.Mod = class") + "\nglobalThis.api = { inboxRowView, inboxActions, chiefSlot, initCustom, customView, customTab, snoozeButton, stopsInit, focusStop, onStop };", ctx);
const Inbox = ctx.Mod;
const { api } = ctx;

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

// 2. Pin, unpin, settle, and unsettle from the keyboard move focus onto a visible replacement stop, and navRows includes worker rows.
{
  const view = {};
  api.stopsInit(view, cx);
  sharedMap.set("t3.focus", view.fs.me);
  view.worktrees = { frame: () => ({ get: () => null, flush: noop }) };
  view.plannotator = { frame: () => ({ forAddress: () => null, cardFor: () => null, flush: noop }) };
  view.roster = { frame: () => ({ roles: () => [], flush: noop }) };
  view.foldedCards = {};
  view.foldedSubs = {};
  view.foldedAutomation = {};

  const a1 = { address: "t1", status: "idle", space: "s1", space_name: "Alpha", program: { name: "pi" } };
  const a2 = { address: "t2", status: "idle", space: "s1", space_name: "Alpha", program: { name: "pi" } };
  const w1 = { address: "w1", parent: "t1", state: "live", status: "working", name: "worker-1", program: { name: "pi" } };
  const baseModel = (pins = [], settled = false) => ({
    now: 1_000_000, ps: [], sp: [{ id: "s1", name: "Alpha", tabs: [] }], all: [a1, a2, w1], every: [a1, a2],
    term: new Map([[a1.address, a1], [a2.address, a2], [w1.address, w1]]),
    facts: () => ({ branch: "", machine: "", attention: null, failed: false }),
    state: () => "idle", viewing: () => false, running: () => false, woke: () => false, busy: () => false,
    pins, started: () => 0, since: () => 0, wake: noop, hidden: () => false, napUntil: () => 0,
    settledAt: () => (settled ? [999_000, 1] : null),
    pinned: pins.length ? [a1] : [], out: pins.length ? [a2] : [a1, a2], visibleOut: pins.length ? [a2] : [a1, a2], busyRows: [],
  });
  const actions = { settle: () => false, unsettle: noop, away: noop, pick: noop, unpinRow: noop, go: noop };
  const drag = { dragging: false, plan: null, verb: null, badge: noop, swept: () => false, row: (el) => el, open: () => noop, sweepFrom: () => noop, justDropped: () => false };

  // Pin from keyboard -> unpin-t1
  api.focusStop(view, "pin-t1");
  let rows = api.inboxRowView(view, t, baseModel([]), actions, drag);
  let cardEl = rows.card(a1, false);
  fire(find(cardEl, "pin-t1"), "on_click", {}, cx);
  assert.equal(api.onStop(view), "unpin-t1", "pinning by keyboard moves focus to unpin-t1");

  // Unpin from keyboard -> card-t1
  rows = api.inboxRowView(view, t, baseModel(["t1"]), actions, drag);
  cardEl = rows.card(a1, false);
  fire(find(cardEl, "unpin-t1"), "on_click", {}, cx);
  assert.equal(api.onStop(view), "card-t1", "unpinning by keyboard moves focus to card-t1");

  // Settle background card from keyboard -> neighbor card-t2
  api.focusStop(view, "settle-t1");
  rows = api.inboxRowView(view, t, baseModel([]), actions, drag);
  cardEl = rows.card(a1, false);
  fire(find(cardEl, "settle-t1"), "on_click", {}, cx);
  assert.equal(api.onStop(view), "card-t2", "settling a background card by keyboard moves focus to the next card");

  // Unsettle slim row from keyboard -> card-t1
  api.focusStop(view, "unsettle-t1");
  rows = api.inboxRowView(view, t, baseModel([], true), actions, drag);
  const slimEl = rows.slim(a1, false);
  fire(find(slimEl, "unsettle-t1"), "on_click", {}, cx);
  assert.equal(api.onStop(view), "card-t1", "unsettling a slim row by keyboard moves focus to card-t1");

  // navRows includes worker sub-agent rows under the card
  const nav = rows.navRows(a1, 3);
  assert.ok(nav.some((x) => x.id === "inbox-sub-w1" && x.parentId === "card-t1"), "worker sub-agent row is included in arrow navRows");

  // Compact Chief row in search is a focus stop
  const chiefEl = api.chiefSlot(view, t, { chief: a1, chiefFace: { title: "Chief", icon: "shepherd" }, state: () => "idle", viewing: () => false });
  const chiefBtn = find(chiefEl, "inbox-chief");
  assert.ok(chiefBtn, "compact Chief row renders");
  assert.equal(chiefBtn.style.tab_index, 0, "compact Chief row is a Tab stop in keyboard mode");
}

// 3. Custom snooze traps Tab/Shift-Tab, rings Time and Duration inputs, and restores focus from the calendar.
{
  const view = {};
  api.initCustom(view, cx);
  assert.equal(view.timeFocused, true, "Custom snooze starts focused on Time input");
  let tree = api.customView(view);
  assert.ok(walk(tree).some((n) => n.style?.border === 2 && n.style?.border_color === t.accent), "Time input draws a 2px accent focus ring");

  const visited = [];
  for (let i = 0; i < 6; i++) {
    api.customTab(view, 1, cx);
    visited.push(view.timeFocused ? "custom-time" : api.onStop(view));
  }
  assert.deepEqual(visited, ["custom-cancel", "custom-submit", "mode-date", "mode-duration", "custom-date-button", "custom-time"], "Tab wraps cleanly inside Custom snooze Date mode");

  // Duration mode cycles through Duration input (with focus ring on its wrapper, not NumberInput) and Unit select.
  view.mode = "duration";
  view.timeFocused = false;
  view.amountFocused = true;
  tree = api.customView(view);
  const numInput = walk(tree).find((n) => n.kind === "number-input");
  assert.ok(numInput, "Duration NumberInput is rendered");
  assert.equal(numInput.style.relative, undefined, "NumberInput itself does not attach .relative()");
  assert.equal(walk(numInput).some((n) => n.style?.border === 2 && n.style?.border_color === t.accent), false, "focus ring is not attached directly as a child of NumberInput");
  const numWrap = walk(tree).find((n) => n.kind === "div" && n.style?.relative && n.items?.includes(numInput));
  assert.ok(numWrap, "NumberInput is wrapped in a relative div container");
  assert.ok(numWrap.items.some((n) => n.style?.border === 2 && n.style?.border_color === t.accent), "wrapper container draws the 2px accent focus ring");
  api.customTab(view, 1, cx);
  assert.equal(api.onStop(view), "custom-unit-button", "Tab advances from Duration to Unit");

  // Calendar opening initializes dayAt to current date; Tab to month buttons hides day ring (no double ring); closing restores focus.
  view.mode = "date";
  view.amountFocused = false;
  tree = api.customView(view);
  const pop = find(tree, "custom-date");
  fire(pop, "on_open_change", true, cx);
  assert.ok(view.dayAt, "opening calendar initializes dayAt for visible keyboard highlight");
  view.dayKeys.focus();
  const countRings = (el) => walk(el).filter((n) => n.style?.border === 2 && n.style?.border_color === t.accent).length;
  const dayId = `day-${view.dayAt.getFullYear()}-${view.dayAt.getMonth() + 1}-${view.dayAt.getDate()}`;
  tree = api.customView(view);
  assert.equal(countRings(find(tree, dayId)), 1, "focused day cell draws the 2px accent ring");
  assert.equal(countRings(tree), 1, "only one focus ring is drawn while on the day grid");

  api.customTab(view, 1, cx);
  assert.equal(api.onStop(view), "month-back", "Tab moves from day grid to month-back");
  tree = api.customView(view);
  assert.equal(countRings(find(tree, dayId)), 0, "day cell does not draw a ring while month-back is focused");
  assert.equal(countRings(tree), 1, "no double focus ring when month-back is focused");

  api.customTab(view, 1, cx);
  assert.equal(api.onStop(view), "month-on", "Tab moves from month-back to month-on");
  tree = api.customView(view);
  assert.equal(countRings(find(tree, dayId)), 0, "day cell does not draw a ring while month-on is focused");
  assert.equal(countRings(tree), 1, "no double focus ring when month-on is focused");

  api.customTab(view, 1, cx);
  assert.equal(api.onStop(view), null, "Tab wraps from month-on back to the day grid");
  tree = api.customView(view);
  assert.equal(countRings(find(tree, dayId)), 1, "day cell ring returns when focus returns to the day grid");

  fire(pop, "on_open_change", false, cx);
  assert.equal(api.onStop(view), "custom-date-button", "closing calendar restores focus to Date button");
}

// 4. Snooze popover menu closes cleanly on Tab and returns focus to its trigger; snoozing a background card moves focus to its neighbor.
{
  const view = { napMenu: "t1", napAt: 0, napKeys: makeHandle(), remember: () => ({ drop: noop }), setLabel: noop };
  api.stopsInit(view, cx);
  sharedMap.set("t3.focus", view.fs.me);
  view.fs.keyboard = true;
  const a1 = { address: "t1", status: "idle" }, a2 = { address: "t2", status: "idle" };
  const btn = api.snoozeButton(view, t, a1, { now: 1_000_000, offer: true, delay: 0 }, noop);
  const panel = find(btn, "snooze-panel-t1");
  fire(panel, "on_action:t3_inbox_snooze_tab", {}, cx);
  assert.equal(view.napMenu, null, "Tab closes Snooze menu");
  assert.equal(api.onStop(view), "snooze-t1", "Tab returns focus to Snooze trigger");

  const acts = api.inboxActions(view, {
    every: [a1, a2], viewing: () => false, term: new Map(), napUntil: () => 0, wake: noop,
    state: () => "idle", settledAt: () => null, busy: () => false, chief: null, pinned: [], out: [a1, a2], visibleOut: [a1, a2], busyRows: [],
  });
  acts.pick(a1, { hours: 1 }, cx);
  assert.equal(api.onStop(view), "card-t2", "snoozing a background card from keyboard moves focus to the next card");
}

console.log("ok: t3-inbox keyboard focus invariants");
