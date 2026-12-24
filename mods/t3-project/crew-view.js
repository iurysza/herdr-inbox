// What the tabs share of crew: a run's badges (Agents, Cards, Crew, inspector) and the log of context edits.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { settings } from "herdr";
import { alpha } from "./color.js";
import { relAge } from "./model.js";
import { crewTriggerBadge, crewTriggerTip, crewResult, crewResultTip, crewResultTone } from "./room-model.js";

const MOD = "mods/t3-project";
export const TONE = { good: "#8bc47a", warn: "#d4a656", bad: "#d46a6a", info: "#6e87a1" };

const mono = () => /** @type {string} */ (settings().font_family);
const toneOf = (t, tone) => TONE[tone] ?? t.dim;
// ⟳ is drawn, not typed: the fonts' own is too small to read.
export const cycle = (color, size) => svg(`${MOD}/icons/refresh-cw.svg`).size(size).flex_none().text_color(color);
export const pill = (id, text, color) => h_flex().id(id).h(16).px(5).gap(4).flex_none().items_center().rounded(4).whitespace_nowrap()
  .font_family(mono()).text_size(10).bg(alpha(color, "20")).text_color(color)
  .when(text.startsWith("⟳ "), (el) => el.child(cycle(color, 10))).child(text.replace("⟳ ", ""));
/** `last`: beside a role's name, where the word alone doesn't say it's a run's. */
export const resultPill = (t, id, run, { last = false } = {}) => {
  const word = crewResult(run);
  return word ? pill(id, word, toneOf(t, crewResultTone(word))).tooltip(`${last ? "Last run · " : ""}${crewResultTip(run)}`) : null;
};
export const ageText = (iso) => { const age = relAge(iso); return !age ? "" : age === "now" ? "just now" : `${age} ago`; };

/** How a run started, what it was pointed at and how it ended. */
export function crewBadges(t, id, a) {
  const trigger = crewTriggerBadge(a.crewTrigger), result = resultPill(t, `${id}-result`, a);
  return h_flex().id(`${id}-badges`).flex_none().max_w_full().min_w(0).gap(4).items_center()
    .when(Boolean(trigger), (el) => el.child(pill(`${id}-trigger`, trigger, t.dim).tooltip(crewTriggerTip(a.crewTrigger))))
    .when(Boolean(a.crewTarget), (el) => el.child(div().id(`${id}-target`).max_w(120).min_w(0).truncate().font_family(mono()).text_size(10).text_color(t.muted)
      .tooltip(`Target: ${a.crewTarget}`).child(a.crewTarget)))
    .when(Boolean(result), (el) => el.child(result));
}

/** One context edit: its summary, where and by whom. `scope` off where the page is already that scope's. */
export function eventRow(view, t, e, id, { px = 10, scope = true } = {}) {
  const on = view.tab === "context" && view.browser?.state?.preview?.id === `ctxfile:${e.path}`;
  return v_flex().id(id).px(px).py(5).gap(2).flex_none().min_w(0).rounded(7).cursor_pointer()
    .when(on, (el) => el.bg(alpha(t.foreground, "14"))).when(!on, (el) => el.hover((s) => s.bg(alpha(t.foreground, "08"))))
    .role("button").accessibility_label(`Preview ${e.path}`)
    .on_click((_e, cx) => view.openProjectPath(e.path, cx))
    .child(div().id(`${id}-summary`).min_w(0).text_size(12).line_height("17px").text_color(t.foreground).child(e.summary || `${e.action} ${e.path}`))
    .child(h_flex().gap(6).min_w(0).items_center().text_size(10)
      .when(scope, (el) => el.child(pill(`${id}-scope`, e.scope, t.muted)))
      .child(div().id(`${id}-path`).flex_1().min_w(0).truncate().font_family(mono()).text_color(t.dim).tooltip(e.path).child(e.path))
      .child(div().id(`${id}-delta`).flex_none().font_family(mono()).text_color(t.muted).child(`+${e.linesAdded}/-${e.linesRemoved}`)))
    .child(div().id(`${id}-by`).min_w(0).truncate().text_size(10).text_color(t.dim).when(Boolean(e.ts), (el) => el.tooltip(e.ts))
      .child([e.actor, ageText(e.ts)].filter(Boolean).join(" · ")));
}

export function renderEventsSection(view, t, sectionHead) {
  const events = view.room?.contextEvents ?? [];
  return v_flex().id("t3-ctx-sec-events-wrap").flex_none().w_full().min_w(0).overflow_hidden()
    .child(sectionHead(view, t, "events", "Context edits", String(events.length), false, "Every edit to this project's context, newest first"))
    .when(view.ctxOpen.has("events"), (el) => el.child(v_flex().id("t3-ctx-events-rows").pb(4).gap(1)
      .when(!events.length, (b) => b.child(h_flex().px(28).py(4).gap(6).items_center()
        .child(svg(`${MOD}/icons/clock.svg`).size(12).flex_none().text_color(t.dim))
        .child(div().id("t3-ctx-events-empty").text_size(11).text_color(t.dim).child("No context edits recorded yet."))))
      .children(events.map((e, i) => eventRow(view, t, e, `t3-ctx-event-${i}`).mx(8).pl(20)))));
}
