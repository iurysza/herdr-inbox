// The ruled cards of the settings pages (Schedule, Context) and Ports: quiet names over cards of rows, a line between each two.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { alpha } from "./color.js";
import { sectionLabel } from "./parts.js";
import { tipped } from "./tipped.js";

/** What a state's words and switches are drawn in, the same in every theme. */
export const TONE = { good: "#8bc47a", warn: "#d4a656", bad: "#d46a6a", info: "#6e87a1" };
export const hairline = (t) => alpha(t.foreground, "14");
/** Settings rows in one ruled card, a line between each two. */
export const card = (t, id, rows) => v_flex().id(id).flex_none().mx(8).min_w(0).rounded(8).border(1).border_color(hairline(t)).bg(alpha(t.foreground, "06"))
  .children(rows.flatMap((row, i) => (i ? [div().h(1).flex_none().bg(hairline(t)), row] : [row])));
/** A section, its name over the rows' own words (the card's margin, border and padding), with `side` at the end of its line. */
export const sectionWith = (t, id, title, side, ...body) => v_flex().id(id).flex_none().min_w(0).gap(8)
  .child(h_flex().pl(21).pr(13).min_h(20).gap(8).min_w(0).items_center().child(sectionLabel(t, title)).child(div().flex_1()).children(side.filter(Boolean)))
  .children(body);

/** A card of rows, each given what rounds its own fill to the card's corners. @param {((edge: (el: any) => any) => any)[]} rows */
export const ruled = (t, id, rows) => card(t, id, rows.map((row, i) => row((el) => el.when(i === 0, (e) => e.rounded_t(8)).when(i === rows.length - 1, (e) => e.rounded_b(8)))));
export const readout = (id, text, color) => div().when(Boolean(id), (el) => el.id(id)).flex_none().text_size(11).text_color(color).child(text);
export const line = (id) => h_flex().id(id).min_h(38).px(12).py(6).gap(10).flex_none().min_w(0).items_center();
export const quiet = (t, id, text) => () => div().id(id).px(12).py(10).text_size(12).line_height("17px").text_color(t.dim).child(text);
export const note = (t, id, text) => div().id(id).px(21).text_size(11).line_height("16px").text_color(t.dim).child(text);

/** A whole row that opens something. `act` missing: it only tells. */
export const openRow = (t, id, edge, { on = false, label, act }) => edge(line(id))
  .when(on, (el) => el.bg(alpha(t.foreground, "12")))
  .when(Boolean(act), (el) => el.cursor_pointer().when(!on, (e) => e.hover((s) => s.bg(alpha(t.foreground, "0a"))))
    .role("button").accessibility_label(label).on_click((_e, cx) => act(cx)));

/** The part of a row that opens its page, beside the row's own switch. */
export const openName = (view, t, id, { tip, label, on, act, sub = "" }, ...items) => tipped(view, t, id, tip, v_flex().flex_1().min_w(0).ml(-6).px(6).py(3).rounded(6)
  .when(on, (el) => el.bg(alpha(t.foreground, "12")))
  .when(Boolean(act), (el) => el.cursor_pointer().when(!on, (e) => e.hover((s) => s.bg(alpha(t.foreground, "0a")))).role("button").accessibility_label(label).on_click((_e, cx) => act(cx)))
  .child(h_flex().min_w(0).gap(6).items_center().children(items.filter(Boolean)))
  .when(Boolean(sub), (el) => el.child(div().min_w(0).truncate().text_size(11).line_height("16px").text_color(t.dim).child(sub))), { grow: true });

/** A switch, 34 by 20; `locked` fades it and takes no press, `mixed` is a group with only some on. */
export const toggleSwitch = (view, t, id, { on, mixed = false, label, locked = false, act, name = "" }) => tipped(view, t, id, label, h_flex().w(34).h(20).px(3).flex_none().rounded_full().items_center()
  .bg(mixed || on ? TONE.good : alpha(t.foreground, "1c")).when(mixed, (el) => el.justify_center()).when(on && !mixed, (el) => el.justify_end()).when(!on && !mixed, (el) => el.justify_start())
  .when(locked, (el) => el.opacity(0.55))
  .role("switch").accessibility_label(name ? `${label}: ${name}` : label)
  .when(!locked, (el) => el.cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); act(cx); }))
  .child(mixed ? div().w(12).h(4).flex_none().rounded(2).bg("#ffffff") : div().size(14).flex_none().rounded_full().bg(on ? "#ffffff" : t.foreground)));
