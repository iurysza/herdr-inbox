// Full sidebar keyboard navigation (j/k/arrows, h/l/left/right collapse/expand, Enter, Esc) and explicit focus-on-request.
// Uses a dedicated FocusHandle on the list container + a 100ms init watcher (as shared/panel-focus.js) so explicit
// `requestSidebarFocus` calls (cmd-1 / cmd-b via nexus-tabs.toggle-sidebar, inbox/lists switch, Spaces<->Agents edge jump)
// land focus even when the sidebar was hidden; passive visibility changes (window blur/refocus, Option+Tab restore) never steal focus.
import { checking, focused, run, shared, setShared } from "herdr";
import { focusStop, onStop } from "./focus.js";
import { KEY } from "./store.js";

const FILTER_GRACE = 500;
const FOCUS_FRESH = 1500;
const WATCH_TICK = 100;

export function requestSidebarFocus(target, edge = "default") {
  const now = Date.now();
  setShared(KEY.sidebarFocus, { n: now, at: now, target, edge });
}

export function stopSidebarFocus(view) {
  view.navWatch?.cancel();
  view.navWatch = null;
  view.sidebarFocusTimer?.cancel();
  view.sidebarFocusTimer = null;
  view.navHandle?.release?.();
}

function isFilterRecent() {
  const filterAt = Number(shared("nexus.filterToggle")) || 0;
  return Date.now() - filterAt < FILTER_GRACE;
}

function pickTargetId(view, targetId, edge) {
  const items = view.navItems ?? [];
  if (edge === "first") return items[0]?.id ?? targetId?.() ?? null;
  if (edge === "last") return items[items.length - 1]?.id ?? targetId?.() ?? null;
  return targetId?.() ?? items[0]?.id ?? null;
}

export function enterSidebarNav(view, cx, id) {
  if (!view.navHandle) return false;
  if (id) view.navId = id;
  view.navKeyboard = true;
  view.navHandle.focus();
  const landed = Boolean(view.navHandle.is_focused());
  if (landed) {
    view.navFocusedWas = true;
    cx?.notify();
  }
  return landed;
}

export function leaveSidebar(view, cx) {
  view.navKeyboard = false;
  view.navWantUntil = 0;
  view.navFocusedWas = false;
  if (view.fs) {
    view.fs.keyboard = false;
    if (shared(KEY.focus) === view.fs.me) setShared(KEY.focus, null);
  }
  const f = focused();
  if (f?.pane) run("pane.focus", { pane: f.pane });
  else if (f?.terminal) run("pane.focus", { terminal: f.terminal });
  cx?.notify();
}

function checkFocusTrigger(view, { visible, mode }) {
  const vis = Boolean(visible);
  const closed = view.navWasVisible === true && !vis;
  view.navWasVisible = vis;

  const req = shared(KEY.sidebarFocus);
  const reqAt = req?.at ?? req?.n ?? 0;
  const reqMatch = Boolean(vis && req && req.target === mode && req.n !== view.navReqSeen && Date.now() - reqAt <= FOCUS_FRESH);
  if (reqMatch) view.navReqSeen = req.n;

  if (closed) {
    view.navWantUntil = 0;
    return { closed: true, want: false };
  }
  if (reqMatch && !isFilterRecent()) {
    view.navWantUntil = Date.now() + FOCUS_FRESH;
    view.navWantEdge = req.edge ?? "default";
    return { closed: false, want: true };
  }
  return { closed: false, want: vis && (view.navWantUntil ?? 0) > Date.now() };
}

function pendingFor(view, mode) {
  const req = shared(KEY.sidebarFocus);
  return Boolean(req && req.target === mode && req.n !== view.navReqSeen && Date.now() - (req.at ?? req.n ?? 0) <= FOCUS_FRESH);
}

const engaged = (view) => (view.navWantUntil ?? 0) > Date.now() || Boolean(view.navFocusedWas) || Boolean(view.navHandle?.is_focused()) || Boolean(onStop(view));

function attemptFocus(view, cx, targetId) {
  if (isFilterRecent()) { view.navWantUntil = 0; return false; }
  const id = pickTargetId(view, targetId, view.navWantEdge);
  if (enterSidebarNav(view, cx, id)) {
    view.navWantUntil = 0;
    return true;
  }
  return false;
}

// Called from init(): creates the list's FocusHandle and starts a 100ms watcher that runs even while the sidebar is hidden.
export function initSidebarNav(view, cx, { visible, mode, targetId }) {
  view.navHandle ??= cx.focus_handle();
  view.navId = null;
  view.navItems ??= [];
  view.navKeyboard = false;
  view.navFocusedWas = false;
  view.navWasVisible = null;
  view.navReqSeen = shared(KEY.sidebarFocus)?.n ?? 0;
  view.navWantUntil = 0;
  view.navWantEdge = "default";
  if (checking()) return;
  view.navWatch = cx.timer.every(WATCH_TICK, (cx) => {
    // visible() copies the whole layout: read it only with a request for this list or the list holding the keyboard.
    if (!pendingFor(view, mode) && !engaged(view)) return;
    const vis = Boolean(visible());
    const { closed, want } = checkFocusTrigger(view, { visible: vis, mode });
    if (closed) {
      if (view.navHandle?.is_focused() || onStop(view)) leaveSidebar(view, cx);
      return;
    }
    if (want) {
      attemptFocus(view, cx, targetId);
      return;
    }
    const hasFocus = Boolean(view.navHandle?.is_focused());
    if (hasFocus !== Boolean(view.navFocusedWas)) {
      view.navFocusedWas = hasFocus;
      if (!hasFocus) view.navKeyboard = false;
      cx.notify();
    }
  });
}

// Fast-path during render(): if a focus request arrived or didn't land before the container painted, retry on the very next frame.
export function syncSidebarFocus(view, cx, { visible, mode, targetId }) {
  const { want } = checkFocusTrigger(view, { visible, mode });
  if (visible && view.navHandle?.is_focused() && view.navItems?.length) {
    if (!view.navId || !view.navItems.some((x) => x.id === view.navId)) {
      view.navId = pickTargetId(view, targetId, "default");
    }
  }
  if (!want || view.navHandle?.is_focused()) return;
  view.sidebarFocusTimer?.cancel();
  view.sidebarFocusTimer = cx.timer.after(0, (cx) => {
    view.sidebarFocusTimer = null;
    if ((view.navWantUntil ?? 0) > Date.now()) attemptFocus(view, cx, targetId);
  });
}

/**
 * Shared keydown handler for Inbox, Agents and Spaces lists.
 * Works both with the dedicated `view.navHandle` and with `focus.js` stops (Tab / pane.go).
 * @param {any} view
 * @param {any} e
 * @param {any} cx
 * @param {{ items: { id: string, parentId?: string, expanded?: boolean, toggle?: (open: boolean, cx: any) => void, activate?: (cx: any) => void, scrollIndex?: number, key?: string }[], reveal?: (item: any, cx: any) => void, onSearch?: (cx: any) => void, onEdgeUp?: (cx: any) => void, onEdgeDown?: (cx: any) => void }} opts
 */
export function sidebarKeyDown(view, e, cx, { items, reveal, onSearch, onEdgeUp, onEdgeDown }) {
  if (!items?.length || view.fs?.hold?.()) return false;
  if (e.modifiers?.control || e.modifiers?.platform || e.modifiers?.alt) return false;
  const viaNav = Boolean(view.navHandle?.is_focused());
  const stopId = viaNav ? null : onStop(view);
  if (!viaNav && !stopId) return false;

  const curId = viaNav ? (view.navId ?? items[0].id) : stopId;
  const key = e.key;
  const shift = Boolean(e.modifiers?.shift);
  const idx = items.findIndex((x) => x.id === curId);

  const moveTo = (target) => {
    if (!target) return false;
    if (viaNav) {
      view.navId = target.id;
      view.navKeyboard = true;
    } else {
      focusStop(view, target.id);
      view.fs.last = target.id;
    }
    reveal?.(target, cx);
    cx.stop_propagation();
    cx.notify();
    return true;
  };

  if (key === "escape") {
    cx.stop_propagation();
    leaveSidebar(view, cx);
    return true;
  }
  if (onSearch && !shift && key === "/") {
    cx.stop_propagation();
    onSearch(cx);
    cx.notify();
    return true;
  }
  if (key === "down" || (!shift && key === "j")) {
    if (idx === items.length - 1 && onEdgeDown) {
      cx.stop_propagation();
      onEdgeDown(cx);
      return true;
    }
    return moveTo(items[idx < 0 ? 0 : Math.min(items.length - 1, idx + 1)]);
  }
  if (key === "up" || (!shift && key === "k")) {
    if (idx === 0 && onEdgeUp) {
      cx.stop_propagation();
      onEdgeUp(cx);
      return true;
    }
    return moveTo(items[idx < 0 ? items.length - 1 : Math.max(0, idx - 1)]);
  }
  if (key === "home" || (!shift && key === "g")) {
    return moveTo(items[0]);
  }
  if (key === "end" || (shift && key === "g")) {
    return moveTo(items[items.length - 1]);
  }
  if (idx < 0) return false;
  const cur = items[idx];
  if (key === "left" || (!shift && key === "h")) {
    if (cur.toggle && cur.expanded) {
      cur.toggle(false, cx);
      if (viaNav) view.navKeyboard = true;
      cx.stop_propagation();
      cx.notify();
      return true;
    }
    if (cur.parentId) {
      const parent = items.find((x) => x.id === cur.parentId);
      if (parent) return moveTo(parent);
    }
    return false;
  }
  if (key === "right" || (!shift && key === "l")) {
    if (cur.toggle && !cur.expanded) {
      cur.toggle(true, cx);
      if (viaNav) view.navKeyboard = true;
      cx.stop_propagation();
      cx.notify();
      return true;
    }
    if (cur.expanded && items[idx + 1]?.parentId === cur.id) {
      return moveTo(items[idx + 1]);
    }
    return false;
  }
  if (key === "enter") {
    if (cur.activate) {
      cx.stop_propagation();
      cur.activate(cx);
      return true;
    }
    if (cur.toggle) {
      cur.toggle(!cur.expanded, cx);
      if (viaNav) view.navKeyboard = true;
      cx.stop_propagation();
      cx.notify();
      return true;
    }
  }
  return false;
}
