// Keyboard focus helpers for mods/t3-project: adopts shared focus.js, arms keyboard mode when entering the panel or
// pressing Tab from its root/inputs, and wraps buttons, switches, segmented cells and rows with T3's 2px accent ring.
import { shared, setShared } from "herdr";
import { stopsInit, stopsEnd, enter, focusRoot, focusStop, onStop, stop, within } from "./focus.js";
import { radiusOf } from "./button.js";
import { openName, toggleSwitch } from "./settings-card.js";
import { KEY } from "./store.js";

export { stopsEnd, enter, focusRoot, focusStop, onStop, stop, within };

const MODE = KEY.focus;

const onActivate = (view, id, act) => (k, cx) => {
  if ((k.keystroke !== "enter" && k.keystroke !== "space") || onStop(view) !== id) return;
  cx.stop_propagation();
  act(cx);
  cx.notify();
};

/**
 * Initialize focus.js on a Project view or Inspector overlay. Pre-allocates extra focus handles so dense views
 * (Context skills/tools/MCPs, large Tasks lists) never exhaust the 64-handle default pool on frame 1.
 * @param {any} view @param {any} cx @param {{ modal?: boolean, pool?: number, hold?: () => boolean }} [o]
 */
export function initProjectFocus(view, cx, { modal = false, pool = 256, hold } = {}) {
  stopsInit(view, cx, modal ? "modal" : undefined);
  while (view.fs.free.length < pool) {
    const h = cx.focus_handle();
    view.fs.own.add(h);
    view.fs.free.push(h);
  }
  if (hold) view.fs.hold = hold;
}

/** Ensure focus mode is armed so stop() mounts tab stops before native Tab traversal runs. */
export function armFocusMode(view, cx) {
  const s = view.fs;
  if (!s || s.modal) return;
  if (!shared(MODE)) setShared(MODE, s.me);
  if (!s.keyboard) {
    s.keyboard = true;
    cx?.notify?.();
  }
}

/**
 * Wrap a button (or any control sized like button.js) as a focus stop with the matching radius.
 * @param {any} view @param {any} t @param {string} id @param {any} el @param {{ size?: string, disabled?: boolean, radius?: number }} [o]
 */
export function kbdBtn(view, t, id, el, { size = "xs", disabled = false, radius } = {}) {
  if (disabled || !view?.fs) return el;
  return stop(view, t, id, el, radius ?? radiusOf(size));
}

/**
 * Wrap a clickable row or pill as a focus stop.
 * @param {any} view @param {any} t @param {string} id @param {any} el @param {number} [radius] @param {{ enter?: any, handle?: any }} [opts]
 */
export function kbdStop(view, t, id, el, radius = 6, opts) {
  if (!view?.fs) return el;
  return stop(view, t, id, el, radius, opts);
}

/** A settings-card toggleSwitch wrapped with a pill-shaped focus ring and Enter/Space activation when unlocked. */
export function kbdToggle(view, t, id, opts) {
  const el = toggleSwitch(view, t, id, opts);
  if (opts?.locked || !view?.fs) return el;
  return stop(view, t, id, el, 10).on_key_down(onActivate(view, id, (cx) => opts.act?.(cx)));
}

/** A settings-card openName wrapped as a focus stop with Enter/Space activation when actionable. */
export function kbdOpenName(view, t, id, opts, ...items) {
  const el = openName(view, t, id, opts, ...items);
  if (!opts?.act || !view?.fs) return el;
  return stop(view, t, id, el, 6).on_key_down(onActivate(view, id, opts.act));
}

/**
 * `wrap` callback for shared/parts.js segmented(): makes each cell a focus stop when not disabled.
 * @param {any} view @param {any} t @param {(key: string) => string} cellId @param {{ size?: string, disabled?: boolean, wrap?: (cell: any, item: any) => any }} [o]
 */
export function kbdSegWrap(view, t, cellId, { size = "md", disabled = false, wrap } = {}) {
  const r = size === "md" ? 6 : 4;
  return (cell, item) => {
    const inner = disabled || !view?.fs ? cell : stop(view, t, cellId(item.key), cell, r);
    return wrap ? wrap(inner, item) : inner;
  };
}

/** Move focus among an ordered list of stop IDs by delta (+1 / -1), wrapping around. */
export function moveStop(view, ids, delta, cx) {
  if (!ids.length || !view?.fs) return false;
  const cur = onStop(view);
  const at = cur ? ids.indexOf(cur) : -1;
  const next = at < 0 ? (delta > 0 ? 0 : ids.length - 1) : (at + delta + ids.length) % ids.length;
  focusStop(view, ids[next]);
  cx?.notify?.();
  return true;
}
