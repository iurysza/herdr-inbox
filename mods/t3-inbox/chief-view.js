import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { statusMark, STATUS_WORD } from "./status-mark.js";
import { focusAgent } from "./zoom.js";
import { leaveSidebar } from "./sidebar-nav.js";
import { SLIM } from "./list-view.js";

// `proj`'s Chief, above the list whatever the filters: its state, its name, a click to it. Nothing at all without one.
export function chiefSlot(view, t, model) {
  const { chief: a, chiefTitle, state, viewing } = model;
  if (!a) return null;
  const st = state(a), on = viewing(a);
  // Idle has no mark (status-mark.js); a quiet dot keeps the name where it is.
  const mark = statusMark("mods/t3-inbox", t, st) ?? div().size(6).flex_none().rounded_full().bg(t.dim);
  const row = h_flex().id("inbox-chief").h(SLIM).px(8).gap(10).flex_none().items_center().rounded(6).cursor_pointer()
    .role("button").accessibility_label(`${chiefTitle}, ${STATUS_WORD[st] ?? "Idle"}`).aria_selected(on)
    .when(on, (el) => el.bg(t.selected)).when(!on, (el) => el.hover((s) => s.bg(t.hover)))
    .on_click((_e, cx) => { leaveSidebar(view, cx); focusAgent(a.address); })
    .child(h_flex().w(12).flex_none().justify_center().child(mark))
    .child(div().flex_1().min_w(0).truncate().text_size(14).font_medium().text_color(on ? t.foreground : t.muted).child(chiefTitle));
  return v_flex().id("inbox-chief-slot").flex_none().px(8).pt(8)
    .child(row)
    .child(div().mt(8).mx(2).h(1).flex_none().bg(t.border));
}
