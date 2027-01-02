import { div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { settings } from "herdr";
import { statusMark, STATUS_WORD } from "./status-mark.js";
import { focusAgent } from "./zoom.js";
import { leaveSidebar } from "./sidebar-nav.js";
import { stop } from "./focus.js";
import { SLIM } from "./list-view.js";

// Its badges (lists-filter.js chiefFace). HAL keeps its own colours, so it's an image; Shepherd is a glyph tinted as text.
const BADGES = {
  shepherd: { path: "mods/nexus-inbox/icons/chief-shepherd.svg", tint: true },
  hal: { path: "mods/nexus-inbox/icons/chief-hal.svg", tint: false },
};

export function chiefBadge(face, size, color) {
  const b = BADGES[face.icon] ?? BADGES.shepherd;
  return b.tint ? svg(b.path).size(size).flex_none().text_color(color) : image(b.path).w(size).h(size).flex_none();
}

// `nexus`'s Chief, above the list whatever the filters but Hide Chief: its card, as a Lead's, then a rule. `card` is
// row-view.js's card(a, false); in search, with no rows drawn, a compact row stands in.
export function chiefSlot(view, t, model, card = null) {
  const { chief: a, chiefFace: face, state, viewing } = model;
  if (!a) return null;
  return v_flex().id("inbox-chief-slot").flex_none().px(8).pt(8)
    .on_size_change((size) => { view.chiefH = size.height / (Number(settings()?.zoom) || 1); })
    .child(card ?? compact(view, t, a, face, state(a), viewing(a)))
    .child(div().mt(8).mx(2).h(1).flex_none().bg(t.border));
}

function compact(view, t, a, face, st, on) {
  const mark = statusMark("mods/nexus-inbox", t, st) ?? div().size(6).flex_none().rounded_full().bg(t.dim);
  return stop(view, t, "inbox-chief", h_flex().id("inbox-chief").h(SLIM).px(8).gap(10).flex_none().items_center().rounded(6).cursor_pointer()
    .role("button").accessibility_label(`${face.title}, ${STATUS_WORD[st] ?? "Idle"}`).aria_selected(on)
    .when(on, (el) => el.bg(t.selected)).when(!on, (el) => el.hover((s) => s.bg(t.hover)))
    .on_click((_e, cx) => { leaveSidebar(view, cx); focusAgent(a.address); })
    .child(chiefBadge(face, 16, on ? t.foreground : t.muted))
    .child(div().flex_1().min_w(0).truncate().text_size(14).font_medium().text_color(on ? t.foreground : t.muted).child(face.title))
    .child(h_flex().w(12).flex_none().justify_center().child(mark)));
}
