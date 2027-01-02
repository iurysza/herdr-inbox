// Herdr's app tile in the brand bar, a way Home (docs/internals/specs/sidebar.md). Only the brand bar has it: with the sidebar
// hidden the tab row keeps just the toggle.
import { image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run } from "herdr";
import { stop } from "./focus.js";
import { glow, tip } from "./tip.js";

/**
 * From the sidebar toggle to the tile: the sidebar's one gap between icons, as the hidden tab row's 4 + 4 after the same toggle,
 * so hiding the sidebar puts the next mark where the tile was.
 */
export const BRAND_GAP = 8;

/** The tile in its own colours, as big as the 16px icons beside it, with no hover look of its own. */
export function brand(view, t) {
  return tip(view, t, "home", "Home", stop(view, t, "home", h_flex().id("home").h(28).flex_none().items_center().rounded(6)
    .role("button").accessibility_label("Home")
    .on_hover(glow(view, "home")).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click(() => run("nexus-tabs.home"))
    .child(image("frame/welcome/herdr.png").size(16).flex_none().rounded(4))), { action: "nexus-tabs.home", below: true });
}
