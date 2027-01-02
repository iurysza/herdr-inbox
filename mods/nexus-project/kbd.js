// Keyboard focus helpers for mods/nexus-project: adopts shared focus.js, arms keyboard mode when entering the panel or
// pressing Tab from its root/inputs, and wraps buttons, switches, segmented cells and rows with T3's 2px accent ring.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { shared, setShared } from "herdr";
import { alpha } from "./color.js";
import { stopsInit, stopsEnd, enter, focusRoot, focusStop, onStop, stop, within } from "./focus.js";
import { radiusOf } from "./button.js";
import { TONE } from "./settings-card.js";
import { tipped } from "./tipped.js";
import { KEY } from "./store.js";

export { stopsEnd, enter, focusRoot, focusStop, onStop, stop, within };

const MODE = KEY.focus;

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

/** A settings-card toggleSwitch wrapped with a pill-shaped focus ring when unlocked. */
export function kbdToggle(view, t, id, { on, mixed = false, label, locked = false, act, name = "" }) {
  const inner = h_flex().w(34).h(20).px(3).flex_none().rounded_full().items_center()
    .bg(mixed || on ? TONE.good : alpha(t.foreground, "1c")).when(mixed, (el) => el.justify_center()).when(on && !mixed, (el) => el.justify_end()).when(!on && !mixed, (el) => el.justify_start())
    .when(locked, (el) => el.opacity(0.55))
    .role("switch").accessibility_label(name ? `${label}: ${name}` : label)
    .when(!locked, (el) => el.cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); act(cx); }))
    .child(mixed ? div().w(12).h(4).flex_none().rounded(2).bg("#ffffff") : div().size(14).flex_none().rounded_full().bg(on ? "#ffffff" : t.foreground));
  return tipped(view, t, id, label, !locked && view?.fs ? stop(view, t, id, inner, 10) : inner);
}

/** A settings-card openName wrapped as a focus stop when actionable. */
export function kbdOpenName(view, t, id, { tip, label, on, act, sub = "" }, ...items) {
  const inner = v_flex().flex_1().min_w(0).ml(-6).px(6).py(3).rounded(6)
    .when(on, (el) => el.bg(alpha(t.foreground, "12")))
    .when(Boolean(act), (el) => el.cursor_pointer().when(!on, (e) => e.hover((s) => s.bg(alpha(t.foreground, "0a")))).role("button").accessibility_label(label).on_click((_e, cx) => act(cx)))
    .child(h_flex().min_w(0).gap(6).items_center().children(items.filter(Boolean)))
    .when(Boolean(sub), (el) => el.child(div().min_w(0).truncate().text_size(11).line_height("16px").text_color(t.dim).child(sub)));
  return tipped(view, t, id, tip, act && view?.fs ? stop(view, t, id, inner, 6) : inner, { grow: true });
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
