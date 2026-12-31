// The settings pages' ruled cards (Press, Context): quiet names over cards of rows, a line between each two.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { alpha } from "./color.js";
import { sectionLabel } from "./parts.js";

export const hairline = (t) => alpha(t.foreground, "14");
/** Settings rows in one ruled card, a line between each two. */
export const card = (t, id, rows) => v_flex().id(id).flex_none().mx(8).min_w(0).rounded(8).border(1).border_color(hairline(t)).bg(alpha(t.foreground, "06"))
  .children(rows.flatMap((row, i) => (i ? [div().h(1).flex_none().bg(hairline(t)), row] : [row])));
// Its words stand over the rows' own: the card's margin, border and padding.
export const section = (t, title, ...body) => v_flex().flex_none().min_w(0).gap(8).child(div().px(21).child(sectionLabel(t, title))).children(body);
/** A section whose name has something at the end of its line. */
export const sectionWith = (t, id, title, side, ...body) => v_flex().id(id).flex_none().min_w(0).gap(8)
  .child(h_flex().pl(21).pr(13).min_h(20).gap(8).min_w(0).items_center().child(sectionLabel(t, title)).child(div().flex_1()).children(side.filter(Boolean)))
  .children(body);
