// What the tabs share of crew: a run's badges (Tasks, Cards, Crew, inspector).
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { settings } from "herdr";
import { alpha } from "./color.js";
import { badge } from "./parts.js";
import { relAge } from "./model.js";
import { tipped } from "./tipped.js";
import { crewTriggerBadge, crewTriggerTip, crewResult, crewResultTip, crewResultTone } from "./room-model.js";

const MOD = "mods/t3-project";
export const TONE = { good: "#8bc47a", warn: "#d4a656", bad: "#d46a6a", info: "#6e87a1" };

const mono = () => /** @type {string} */ (settings().font_family);
const toneOf = (t, tone) => TONE[tone] ?? t.dim;
// ⟳ is drawn, not typed: the fonts' own is too small to read.
export const cycle = (color, size) => svg(`${MOD}/icons/refresh-cw.svg`).size(size).flex_none().text_color(color);
export const pill = (id, text, color) => badge(null, id, text.replace("⟳ ", ""), { color, mono: true, icon: text.startsWith("⟳ ") ? `${MOD}/icons/refresh-cw.svg` : undefined });
/** A switch, 34 by 20; `locked` fades it and takes no press, `mixed` is a group with only some on. */
export const toggleSwitch = (view, t, id, { on, mixed = false, label, locked = false, act, name = "" }) => tipped(view, t, id, label, h_flex().w(34).h(20).px(3).flex_none().rounded_full().items_center()
  .bg(mixed || on ? TONE.good : alpha(t.foreground, "1c")).when(mixed, (el) => el.justify_center()).when(on && !mixed, (el) => el.justify_end()).when(!on && !mixed, (el) => el.justify_start())
  .when(locked, (el) => el.opacity(0.55))
  .role("switch").accessibility_label(name ? `${label}: ${name}` : label)
  .when(!locked, (el) => el.cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); act(cx); }))
  .child(mixed ? div().w(12).h(4).flex_none().rounded(2).bg("#ffffff") : div().size(14).flex_none().rounded_full().bg(on ? "#ffffff" : t.foreground)));
/** `last`: beside a role's name, where the word alone doesn't say it's a run's. */
export const resultPill = (view, t, id, run, { last = false } = {}) => {
  const word = crewResult(run);
  return word ? tipped(view, t, id, `${last ? "Last run · " : ""}${crewResultTip(run)}`, pill(id, word, toneOf(t, crewResultTone(word)))) : null;
};
export const ageText = (iso) => { const age = relAge(iso); return !age ? "" : age === "now" ? "just now" : `${age} ago`; };

/** How a run started, what it was pointed at and how it ended. */
export function crewBadges(view, t, id, a) {
  const trigger = crewTriggerBadge(a.crewTrigger), result = resultPill(view, t, `${id}-result`, a);
  return h_flex().id(`${id}-badges`).flex_none().max_w_full().min_w(0).gap(4).items_center()
    .when(Boolean(trigger), (el) => el.child(tipped(view, t, `${id}-trigger`, crewTriggerTip(a.crewTrigger), pill(`${id}-trigger`, trigger, t.dim))))
    .when(Boolean(a.crewTarget), (el) => el.child(tipped(view, t, `${id}-target`, `Target: ${a.crewTarget}`,
      div().max_w(120).min_w(0).truncate().font_family(mono()).text_size(10).text_color(t.muted).child(a.crewTarget), { shrink: true })))
    .when(Boolean(result), (el) => el.child(result));
}
