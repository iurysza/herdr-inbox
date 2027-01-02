// Sidebar keyboard navigation (shared/sidebar-nav.js): j/k/arrows, h/l/left/right collapse-expand, Enter, Esc, /,
// 100ms init watcher for hidden->visible toggles (cmd-1), retry until focused, Spaces<->Agents edge jump, and cmd-k filter grace.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const sharedState = {};
const ran = [];
let now = 10000;
let currentFocused = { pane: "p-main", terminal: "t1" };
let activeStop = null;
const focusStops = [];

function makeHandle(landsRef) {
  let focused = false;
  return {
    focuses: 0,
    focus() { this.focuses++; focused = Boolean(landsRef.value); },
    is_focused() { return focused; },
    blur() { focused = false; },
    release() { focused = false; },
  };
}

const landsRef = { value: true };
const ticks = [];
const afters = [];

const cx = {
  stopped: 0,
  notified: 0,
  stop_propagation() { this.stopped++; },
  notify() { this.notified++; },
  focus_handle() { return makeHandle(landsRef); },
  timer: {
    every(ms, fn) { const entry = { ms, fn, active: true }; ticks.push(entry); return { cancel() { entry.active = false; } }; },
    after(ms, fn) { const entry = { ms, fn, active: true }; afters.push(entry); return { cancel() { entry.active = false; } }; },
  },
};

function runTick() {
  for (const t of [...ticks]) if (t.active) t.fn(cx);
}
function flushAfters() {
  while (afters.length) {
    const a = afters.shift();
    if (a.active) a.fn(cx);
  }
}

const code = fs.readFileSync(`${__dirname}/sidebar-nav.js`, "utf8")
  .replace(/^import\s+[^;]+;\n/gm, "")
  .replace(/^export\s+/gm, "");

const ctx = vm.createContext({
  Date: { now: () => now },
  KEY: { focus: "nexus.focus", sidebarFocus: "nexus.sidebarFocus" },
  checking: () => false,
  focused: () => currentFocused,
  run: (cmd, args) => ran.push([cmd, args ? { ...args } : args]),
  shared: (k) => sharedState[k],
  setShared: (k, v) => { sharedState[k] = v; },
  onStop: () => activeStop,
  focusStop: (_view, id) => { activeStop = id; focusStops.push(id); },
});
vm.runInContext(code, ctx);

const { initSidebarNav, requestSidebarFocus, stopSidebarFocus, syncSidebarFocus, sidebarKeyDown } = ctx;

// 1. Passive visibility flips (window blur/refocus, screenshot overlays, Option+Tab restore) NEVER steal focus;
//    explicit requestSidebarFocus (cmd-1 / cmd-b via nexus-tabs.toggle-sidebar) lands focus and retries if not yet painted.
{
  let vis = true;
  const view = { fs: { me: "inbox", keyboard: false, last: null } };
  initSidebarNav(view, cx, { visible: () => vis, mode: "inbox", targetId: () => "card-a2" });
  view.navItems = [{ id: "card-a1" }, { id: "card-a2" }];

  // First tick records initial visibility without stealing focus on startup.
  runTick();
  assert.equal(view.navHandle.focuses, 0, "startup does not steal terminal focus");

  // Passive hide -> show (e.g. window blur/refocus or Option+Tab restore) must NOT steal focus.
  vis = false;
  runTick();
  vis = true;
  runTick();
  assert.equal(view.navHandle.focuses, 0, "passive visibility flip does not steal focus");
  assert.equal(view.navHandle.is_focused(), false);

  // Sidebar hides, then reopens via explicit requestSidebarFocus while container hasn't painted yet.
  vis = false;
  runTick();
  landsRef.value = false;
  now += 50;
  requestSidebarFocus("inbox");
  vis = true;
  runTick();
  assert.equal(view.navHandle.focuses, 1, "first focus attempt runs on explicit requestSidebarFocus");
  assert.equal(view.navHandle.is_focused(), false, "didn't land before paint");

  // Next render schedules fast-path retry after(0) and container is now mounted.
  landsRef.value = true;
  syncSidebarFocus(view, cx, { visible: true, mode: "inbox", targetId: () => "card-a2" });
  flushAfters();
  assert.equal(view.navHandle.is_focused(), true, "retry lands focus on next frame");
  assert.equal(view.navId, "card-a2", "focuses active agent target");
  assert.equal(view.navKeyboard, true);

  // Hiding sidebar while focused returns focus to terminal pane.
  ran.length = 0;
  vis = false;
  runTick();
  assert.deepEqual(ran, [["pane.focus", { pane: "p-main" }]], "hiding sidebar returns focus to terminal");
  stopSidebarFocus(view);
}

// 1b. Idle, with no request and the keyboard elsewhere, a tick doesn't call visible() (a whole layout() copy, 10 a second).
{
  let calls = 0;
  const view = { fs: { me: "inbox", keyboard: false, last: null } };
  initSidebarNav(view, cx, { visible: () => { calls++; return true; }, mode: "inbox", targetId: () => "card-a1" });
  for (let i = 0; i < 5; i++) runTick();
  assert.equal(calls, 0, "idle ticks read no layout");
  now += 10;
  requestSidebarFocus("inbox");
  runTick();
  assert.ok(calls > 0, "a request for this list reads it");
  stopSidebarFocus(view);
}

// 2. cmd-k filter grace suppresses focus when opening sidebar for Filter popover.
{
  let vis = false;
  const view = { fs: { me: "inbox", keyboard: false, last: null } };
  initSidebarNav(view, cx, { visible: () => vis, mode: "inbox", targetId: () => "card-a1" });
  runTick();
  sharedState["nexus.filterToggle"] = now;
  now += 10;
  requestSidebarFocus("inbox");
  vis = true;
  runTick();
  assert.equal(view.navHandle.focuses, 0, "does not steal focus from filter popover");
  sharedState["nexus.filterToggle"] = 0;
  stopSidebarFocus(view);
}

// 3. Full keyboard nav via navHandle: j/k, arrows, h/l collapse/expand, g/G, Enter, /, Esc, and Spaces<->Agents edge jump.
{
  const events = [];
  let grpOpen = true;
  const view = { fs: { me: "inbox", keyboard: false, last: null } };
  landsRef.value = true;
  initSidebarNav(view, cx, { visible: () => true, mode: "inbox", targetId: () => "grp-1" });
  const items = () => [
    { id: "grp-1", expanded: grpOpen, toggle: (open) => { grpOpen = open; events.push(["toggle", open]); } },
    ...(grpOpen ? [
      { id: "card-a1", parentId: "grp-1", activate: () => events.push(["activate", "a1"]) },
      { id: "card-a2", parentId: "grp-1", activate: () => events.push(["activate", "a2"]) },
    ] : []),
  ];
  view.navItems = items();
  view.navHandle.focus();
  view.navId = "grp-1";
  view.navKeyboard = true;

  const press = (key, modifiers = {}, extra = {}) => sidebarKeyDown(view, { key, modifiers }, cx, {
    items: items(),
    reveal: (it) => events.push(["reveal", it.id]),
    onSearch: () => events.push(["search"]),
    ...extra,
  });

  // Down / j moves into first child
  assert.equal(press("down"), true);
  assert.equal(view.navId, "card-a1");
  assert.equal(press("j"), true);
  assert.equal(view.navId, "card-a2");

  // onEdgeDown fires at last item
  let edgedDown = 0;
  assert.equal(press("down", {}, { onEdgeDown: () => { edgedDown++; } }), true);
  assert.equal(edgedDown, 1);

  // h / left from child jumps up to parent header
  assert.equal(press("h"), true);
  assert.equal(view.navId, "grp-1");

  // onEdgeUp fires at first item
  let edgedUp = 0;
  assert.equal(press("up", {}, { onEdgeUp: () => { edgedUp++; } }), true);
  assert.equal(edgedUp, 1);

  // left on expanded header collapses it
  assert.equal(press("left"), true);
  assert.equal(grpOpen, false);

  // right / l on collapsed header expands it, then steps into first child
  assert.equal(press("l"), true);
  assert.equal(grpOpen, true);
  assert.equal(press("right"), true);
  assert.equal(view.navId, "card-a1");

  // G / g jump to end / start
  assert.equal(press("g", { shift: true }), true);
  assert.equal(view.navId, "card-a2");
  assert.equal(press("g"), true);
  assert.equal(view.navId, "grp-1");

  // Enter on card activates it
  assert.equal(press("down"), true);
  assert.equal(press("enter"), true);
  assert.deepEqual(events.at(-1), ["activate", "a1"]);

  // / focuses search
  assert.equal(press("/"), true);
  assert.deepEqual(events.at(-1), ["search"]);

  // Esc leaves sidebar and returns focus to terminal
  ran.length = 0;
  assert.equal(press("escape"), true);
  assert.equal(view.navKeyboard, false);
  assert.deepEqual(ran, [["pane.focus", { pane: "p-main" }]]);
  stopSidebarFocus(view);
}

// 4. Explicit requestSidebarFocus with edge ("first" / "last") for Spaces <-> Agents handoff.
{
  const view = { fs: { me: "spaces", keyboard: false, last: null } };
  landsRef.value = true;
  initSidebarNav(view, cx, { visible: () => true, mode: "spaces", targetId: () => "space-1" });
  view.navItems = [{ id: "space-1" }, { id: "space-2" }];
  runTick();
  assert.equal(view.navHandle.focuses, 0, "stays quiet without explicit requestSidebarFocus");

  now += 50;
  requestSidebarFocus("spaces", "last");
  runTick();
  assert.equal(view.navHandle.is_focused(), true, "explicit request focuses Spaces");
  assert.equal(view.navId, "space-2", "edge: last selects bottom space");
  stopSidebarFocus(view);
}

console.log("sidebar-nav checks passed");
