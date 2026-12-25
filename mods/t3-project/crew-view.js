// What the tabs share of crew: a run's badges (Sessions, Tasks, Crew, inspector).
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { settings } from "herdr";
import { alpha } from "./color.js";
import { relAge } from "./model.js";
import { tipped } from "./tipped.js";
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
