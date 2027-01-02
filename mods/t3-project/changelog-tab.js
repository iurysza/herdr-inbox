// The Changelog tab: every edit to the project's context, newest first, kept to one scope when picked.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { settings } from "herdr";
import { alpha } from "./color.js";
import { kbdStop } from "./kbd.js";
import { ageText, pill } from "./crew-view.js";
import { eventScopes } from "./room-model.js";
import { tipped } from "./tipped.js";

const mono = () => /** @type {string} */ (settings().font_family);

/** One edit: its summary, where, how much and by whom. A click opens the file in Context, whose Back returns here. */
function eventRow(view, t, e) {
  const id = `t3-changelog-${e.id}`;
  return kbdStop(view, t, id, v_flex().id(id).mx(8).px(10).py(8).gap(3).flex_none().min_w(0).rounded(8).cursor_pointer().hover((s) => s.bg(alpha(t.foreground, "08")))
    .role("button").accessibility_label(`Preview ${e.path}`)
    .on_click((_e, cx) => view.openProjectPath(e.path, cx))
    .child(div().id(`${id}-summary`).min_w(0).text_size(13).line_height("18px").text_color(t.foreground).child(e.summary || `${e.action} ${e.path}`))
    .child(h_flex().gap(6).min_w(0).items_center().text_size(11)
      .child(pill(`${id}-scope`, e.scope, t.muted))
      .child(tipped(view, t, `${id}-path`, e.path, div().min_w(0).truncate().font_family(mono()).text_color(t.dim).child(e.path), { shrink: true }))
      .child(div().id(`${id}-delta`).flex_none().font_family(mono()).text_color(t.muted).child(`+${e.linesAdded}/-${e.linesRemoved}`)))
    .child(h_flex().min_w(0).child(tipped(view, t, `${id}-by`, e.ts, div().min_w(0).truncate().text_size(11).text_color(t.dim)
      .child([e.actor, ageText(e.ts)].filter(Boolean).join(" · ")), { shrink: true }))), 8);
}

export function renderChangelogTab(view, t) {
  const events = view.room.contextEvents, body = (el) => v_flex().id("t3-project-changelog-body").flex_1().min_h(0).min_w(0).w_full().child(el);
  if (!events.length) {
    const loading = !view.room.available && view.roomLoading;
    const [title, hint] = loading ? ["Loading changelog…", ""] : !view.room.available ? ["Changelog unavailable", view.room.error || "nexus didn't answer."]
      : ["No context edits yet", "Each change to this project's context is listed here."];
    return body(view.empty(t, title, hint, loading));
  }
  const scopes = eventScopes(events), scope = scopes.some((s) => s.scope === view.changelogScope) ? view.changelogScope : "";
  return body(div().id("t3-changelog-scroll").flex_1().min_h(0).w_full().overflow_y_scrollbar()
    .child(v_flex().id("t3-changelog-list").w_full().max_w(760).mx_auto().min_w(0).pt(8).pb(12).gap(2)
      .when(scopes.length > 1, (el) => el.child(h_flex().id("t3-changelog-scopes").px(10).pb(4).gap(4).flex_wrap()
        .child(view.pill(t, "t3-changelog-scope-all", "All", events.length, !scope, () => { view.changelogScope = ""; }))
        .children(scopes.map((s) => view.pill(t, `t3-changelog-scope-${s.scope}`, s.scope, s.count, scope === s.scope, () => { view.changelogScope = s.scope; })))))
      .children(events.filter((e) => !scope || e.scope === scope).map((e) => eventRow(view, t, e)))));
}
