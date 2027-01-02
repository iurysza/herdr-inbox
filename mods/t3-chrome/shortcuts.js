// The Keyboard shortcuts dialog, opened by t3-tabs (`t3-tabs.shortcuts`): a reference, nothing in it runs. What it lists is shortcuts-model.js's.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Input, InputState, ScrollHandle } from "gpui-base";
import { theme, props, closeOverlay, shared, appHome, readTextFile, keys, window, settings } from "herdr";
import { shortcutGroups, configOfKeys, filterShortcuts, comboCaps, scrollStep, BUILT_IN } from "./shortcuts-model.js";
import { stopsInit, stop, focusRoot, focusStop, onStop } from "./focus.js";
import { ghostButton, radiusOf } from "./button.js";
import { keycap } from "./palette.js";
import { alpha } from "./color.js";

const SHORTCUTS_H = 640, SHORTCUT_ROW = 36, SHORTCUT_HEAD = 40;
const SHORTCUTS_KEYS = ["T3Shortcuts > Input", "T3Shortcuts"].flatMap((context) => [
  { keystroke: "tab", action: "t3_shortcuts_tab", context },
  { keystroke: "shift-tab", action: "t3_shortcuts_tab_back", context },
]);

export function initShortcuts(view, cx) {
  stopsInit(view, cx, "modal");
  view.keys = cx.focus_handle();
  view.keys.focus();
  cx.bind_keys?.(SHORTCUTS_KEYS);
  view.shortcutScroll = ScrollHandle.new();
  view.shortcutQuery = "";
  view.shortcutSearch = InputState.new({ placeholder: "Filter shortcuts…" });
  view.shortcutSearch.on("change", (_e, cx) => { view.shortcutQuery = view.shortcutSearch.value(); view.shortcutScroll.scroll_to_item(0); cx.notify(); });
  view.shortcutSearch.on("focus", (_e, cx) => { view.shortcutTyping = true; cx.notify(); });
  view.shortcutSearch.on("blur", (_e, cx) => { view.shortcutTyping = false; cx.notify(); });
  view.shortcutTyping = true;
  view.shortcutSearch.focus();
  cx.timer?.after(0, (cx) => { if (view.shortcutTyping) { view.shortcutSearch.focus(); cx.notify(); } });
  const layout = shared("layout") ?? "herdr-inbox";
  // Herdr's own reading of the bindings for the first frame, and for good when the file is missing or broken.
  view.shortcuts = shortcutGroups(configOfKeys(keys()), { layout });
  cx.spawn(async (cx) => {
    const home = appHome(), file = await readTextFile(`${home}/keys.json`).catch(() => null);
    const installed = (await Promise.all(BUILT_IN.map(async ({ mod }) => await readTextFile(`${home}/mods/${mod}/mod.json`).catch(() => null) ? mod : null))).filter(Boolean);
    let config = null;
    try { config = JSON.parse(file ?? "null"); } catch { /* Herdr says what's wrong with it. */ }
    view.shortcuts = shortcutGroups(config ?? configOfKeys(keys()), { layout, installed });
    cx.notify();
  });
}

// Keep Tab / Shift-Tab cycling inside Keyboard shortcuts so focus never escapes to the background window.
export function shortcutsTab(view, by, cx) {
  const order = ["shortcuts-close", "shortcuts-search", ...(view.shortcutQuery ? ["shortcuts-clear"] : [])];
  const cur = view.shortcutTyping ? "shortcuts-search" : onStop(view);
  const i = order.indexOf(cur);
  const next = i < 0 ? (by > 0 ? order[0] : order[order.length - 1]) : order[(i + by + order.length) % order.length];
  if (next === "shortcuts-search") {
    view.fs.keyboard = false;
    view.shortcutTyping = true;
    view.shortcutSearch.focus();
  } else {
    view.shortcutTyping = false;
    focusStop(view, next);
  }
  cx.notify();
}

export function shortcutsView(view) {
  const t = theme(), mac = window()?.platform !== "windows" && window()?.platform !== "linux", zoom = Number(settings()?.zoom) || 1;
  const room = (globalThis.window.viewport_size?.().height ?? Infinity) / zoom - 48;
  const groups = filterShortcuts(view.shortcuts, view.shortcutQuery);
  const done = () => closeOverlay(props().overlay);
  const clear = (cx) => { view.shortcutSearch.set_value(""); view.shortcutQuery = ""; view.shortcutSearch.focus(); cx.notify(); };
  const iconButton = (id, label, act, size) => stop(view, t, id, ghostButton(view, t, id, { icon: "mods/t3-chrome/icons/x.svg", label, act, size }), radiusOf(size));
  const caps = (combo) => h_flex().flex_none().gap(2).items_center().children(comboCaps(combo, mac).map((c) => keycap(t, c)));
  const head = (g) => h_flex().h(SHORTCUT_HEAD).flex_none().px(2).pb(8).gap(8).items_end().text_size(12)
    .child(div().flex_none().font_medium().text_color(t.muted).child(g.title))
    .when(Boolean(g.note), (el) => el.child(div().flex_1().min_w(0).truncate().text_right().text_color(t.dim).child(g.note)));
  // Rows are the scroll area's own children, so a step can bring one into view; the first and last close their card.
  const row = (r, i, all) => h_flex().id(`shortcut-${r.id}`).h(SHORTCUT_ROW).flex_none().px(12).gap(12).items_center()
    .bg(alpha(t.foreground, "05")).border_color(t.border).border_l(1).border_r(1).border_b(1)
    .when(i === 0, (el) => el.border_t(1).rounded_t(8)).when(i === all.length - 1, (el) => el.rounded_b(8))
    .hover((s) => s.bg(alpha(t.foreground, "0d")))
    .child(h_flex().flex_1().min_w(0).gap(6).items_center()
      .child(div().min_w(0).truncate().text_color(t.foreground).child(r.label))
      .when(Boolean(r.where), (el) => el.child(div().flex_none().text_size(12).text_color(t.dim).child(r.where))))
    .child(h_flex().flex_none().gap(10).items_center().children(r.combos.map(caps)));
  const heights = groups.flatMap((g) => [SHORTCUT_HEAD, ...g.rows.map(() => SHORTCUT_ROW)]);
  const scroll = (pages) => {
    const at = view.shortcutScroll, high = at.viewport_size().height / zoom;
    at.scroll_to_item(scrollStep(heights, at.offset().y / zoom, high, pages * high));
  };
  const STEPS = { down: 0.2, up: -0.2, pagedown: 0.9, pageup: -0.9 };
  return focusRoot(view, v_flex().id("shortcuts").track_focus(view.keys).key_context("T3Shortcuts")
    .on_action("t3_shortcuts_tab", (_e, cx) => shortcutsTab(view, 1, cx))
    .on_action("t3_shortcuts_tab_back", (_e, cx) => shortcutsTab(view, -1, cx))
    .w_full().h(Math.max(200, Math.min(SHORTCUTS_H, room))).min_h(0).text_size(14).text_color(t.foreground)
    .on_key_down((e, cx) => {
      if (e.key === "escape") done();
      else if (STEPS[e.key] && heights.length) scroll(STEPS[e.key]);
      else return;
      cx.stop_propagation();
      cx.notify();
    })
    .child(h_flex().flex_none().pl(20).pr(12).pt(12).gap(8).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(16).font_semibold().child("Keyboard shortcuts"))
      .child(iconButton("shortcuts-close", "Close", done, "sm")))
    .child(h_flex().flex_none().mx(20).mt(8).mb(12).h(32).pl(10).pr(6).gap(8).items_center().rounded(8).border_1()
      .border_color(t.border).bg(t.raised)
      .child(svg("mods/t3-chrome/icons/search.svg").size(14).flex_none().text_color(t.dim))
      .child(Input.new(view.shortcutSearch).id("shortcuts-search").flex_1().min_w(0).h_full().text_size(14).text_color(t.foreground).accessibility_label("Filter shortcuts"))
      .when(Boolean(view.shortcutQuery), (el) => el.child(iconButton("shortcuts-clear", "Clear filter", clear, "micro")))
      .when(view.shortcutTyping, (el) => el.relative().child(div().absolute().inset_0().rounded(8).border(2).border_color(t.accent))))
    .child(v_flex().id("shortcuts-list").flex_1().min_h(0).px(20).pb(20).border_t(1).border_color(t.border).overflow_y_scrollbar().track_scroll(view.shortcutScroll)
      .children(groups.flatMap((g) => [head(g), ...g.rows.map(row)]))
      .when(!groups.length, (el) => el.child(div().py(40).text_center().text_color(t.dim).child(`No shortcuts match “${view.shortcutQuery.trim()}”.`)))));
}
