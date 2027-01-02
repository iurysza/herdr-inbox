// The Context tab: who it is about on a rail (the project, its Lead, the Workers' defaults, each crew role, live workers), and that
// one's settings beside it as ruled cards. A file, skill, tool or server opens in the settings' place, or beside them where there's room.
// Narrow, the rail is one row that unfolds.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Input } from "gpui-base";
import { settings, home } from "herdr";
import { button } from "./button.js";
import { kbdBtn, kbdOpenName, kbdSegWrap, kbdStop, kbdToggle } from "./kbd.js";
import { alpha } from "./color.js";
import { LIMIT, estTokens, formatTokens, formatTokensShort, formatTokensDetail, segments, budgetLevel } from "./model.js";
import { crewBuiltIn, crewIsScheduled, crewScheduleOn, resolveLead } from "./room-model.js";
import { formatSchedule } from "./schedule.js";
import { tipped } from "./tipped.js";
import { badge, dot, field, sectionLabel as labelOf, segmented } from "./parts.js";
import { card, hairline, line, note, openRow, quiet, readout, ruled, sectionWith } from "./settings-card.js";
import {
  normalizeContextProfile, allToolPatterns, hasCustomOverrides,
  liveWorkerTargets, parseWorkerArgv, startupDocRows, resolveToolInfo, resolveMcpInfo,
  CHIEF_SKILL, THINKING, splitModel, activeHarnessContext, harnessDisplayName, crewSettings, harnessFileNode,
} from "./context-model.js";

const MOD = "mods/t3-project";
export const CONTEXT_SPLIT_WIDTH = 620;
/** From here a preview stands beside the settings instead of in their place. */
const BESIDE_WIDTH = 1080;
const RAIL = 196;
const SEG = {
  contract: "#545f6e",
  openWork: "#a8876e",
  onboarding: "#6e87a1",
  state: "#99a87a",
  memory: "#8a82a6",
  inlineLinks: "#7ca69c",
  artifacts: "#a1748f",
};
const WARN = "#d4a656", OVER = "#d46a6a", OK = "#7ca69c", PURPLE = "#8a82a6";

const mono = () => /** @type {string} */ (settings().font_family);
const low = (s) => String(s ?? "").trim().toLowerCase();
const domKey = (s) => String(s ?? "").replace(/[^a-zA-Z0-9_-]+/g, "_");
const iconPath = (name) => `${MOD}/icons/${name}.svg`;
const shortHome = (path) => { const h = home(); return h && path.startsWith(`${h}/`) ? `~/${path.slice(h.length + 1)}` : path; };
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function formatTokenCount(estimatedTokens, bytes) {
  const tok = Number.isFinite(Number(estimatedTokens)) && Number(estimatedTokens) > 0
    ? Math.round(Number(estimatedTokens))
    : estTokens(bytes);
  if (tok === 0) return "0 tok";
  return tok < 1000 ? `~${tok} tok` : `~${(tok / 1000).toFixed(1)}k tok`;
}

// ---- Rows ----

/** A setting: its name over what it means, and its control. */
const settingRow = (t, id, name, sub, control, bad = false) => (edge) => edge(line(id)).py(8).flex_wrap()
  .child(v_flex().flex_1().min_w(120).gap(1).child(div().text_size(13).child(name))
    .when(Boolean(sub), (el) => el.child(div().id(`${id}-sub`).text_size(11).line_height("16px").text_color(bad ? OVER : t.dim).child(sub))))
  .child(control);

/** A model: its value until pressed, then a field. `startEdit` keys it in view.editing. */
function modelRow(view, t, key, { value, sub, locked = false, busy = false, start, save }) {
  const id = "t3-ctx-model", editing = view.editing?.key === key, err = view.rowError[key];
  const control = editing
    ? h_flex().flex_1().min_w(180).max_w(380).gap(6).items_center()
      .child(div().flex_1().min_w(0).child(field(t, `${id}-field`, { focused: true }).child(Input.new(view.editing.input).flex_1().h_full().text_size(12).font_family(mono()))))
      .child(kbdBtn(view, t, `${id}-save`, button(t, `${id}-save`, { text: busy ? "Saving…" : "Save", size: "xs", variant: "primary", surface: "card", disabled: busy, act: save }), { disabled: busy }))
      .child(kbdBtn(view, t, `${id}-cancel`, button(t, `${id}-cancel`, { text: "Cancel", size: "xs", surface: "card", disabled: busy, act: (cx) => { view.stopEdit(); cx.notify(); } }), { disabled: busy }))
    : h_flex().min_w(0).max_w_full().gap(6).items_center()
      .child(div().id(`${id}-value`).min_w(0).truncate().font_family(mono()).text_size(11).text_color(t.muted).child(value || "nexus default"))
      .when(Boolean(start), (el) => el.child(kbdBtn(view, t, `${id}-edit`, button(t, `${id}-edit`, { icon: iconPath("pencil"), label: "Edit model", size: "micro", surface: "card", disabled: locked || busy, act: start }), { size: "micro", disabled: locked || busy })));
  return settingRow(t, id, "Model", err || sub, control, Boolean(err));
}

// ---- Whose context ----

/** Who the tab is about now: a live worker or crew role that has gone falls back to the Lead. */
export function resolveContextTarget(view, p, profile, liveTerms) {
  const lead = resolveLead(p, view.room, liveTerms);
  const liveWorkers = liveWorkerTargets(liveTerms, p.slug, lead?.terminal || p.lead?.terminal || "", view.room?.agents ?? []);
  const want = view.ctxTarget || "lead", at = want.indexOf(":"), kind = at < 0 ? want : want.slice(0, at), id = at < 0 ? "" : want.slice(at + 1);
  // The Chief hands work to Leads: it has no workers, so nothing to set for them.
  const chief = p.kind === "chief" || view.isChief();
  const base = { liveWorkers: chief ? [] : liveWorkers, liveInfo: null, live: null, crew: null, chief };
  if (kind === "live") {
    const live = base.liveWorkers.find((w) => w.address === id);
    if (live) return { ...base, activeTarget: want, kind, live, liveInfo: parseWorkerArgv(live.term, profile, live.agent) };
  } else if (kind === "crew") {
    const crew = view.room.crew.find((c) => c.id === id);
    if (crew) return { ...base, activeTarget: want, kind, crew };
  } else if (kind !== "worker" || !chief) return { ...base, activeTarget: want, kind };
  return { ...base, activeTarget: "lead", kind: "lead" };
}
/** The skills, tools and servers a target has: its own, or what a live worker was started with. */
export const contextRole = (profile, { kind, liveInfo }) => liveInfo ?? (kind === "lead" ? profile?.lead : profile?.workerDefaults);

function targetRow(view, t, activeTarget, key, id, label, { mark, tip = "" } = /** @type {any} */ ({})) {
  const on = activeTarget === key;
  return tipped(view, t, id, tip, kbdStop(view, t, id, h_flex().h(30).px(10).gap(8).flex_none().min_w(0).items_center().rounded(6).cursor_pointer().text_size(13)
    .text_color(on ? t.foreground : t.muted).when(on, (el) => el.font_medium().bg(alpha(t.foreground, "12")))
    .when(!on, (el) => el.hover((s) => s.text_color(t.foreground).bg(alpha(t.foreground, "08"))))
    .role("tab").aria_selected(on).accessibility_label(label)
    .on_click((_e, cx) => view.selectContextTarget(key, cx))
    .child(div().flex_1().min_w(0).truncate().child(label))
    .when(Boolean(mark), (el) => el.child(mark)), 6));
}

function targetList(view, t, { activeTarget, liveWorkers, chief }) {
  const crew = view.room.crew, heading = (text) => div().px(10).pt(14).pb(4).child(labelOf(t, text));
  const pending = Boolean(view.leadContextDirty?.dirty);
  return v_flex().id("t3-ctx-targets").flex_none().min_w(0).gap(1)
    .child(targetRow(view, t, activeTarget, "project", "t3-ctx-target-project", "Project"))
    .child(targetRow(view, t, activeTarget, "lead", "t3-ctx-target-lead", chief ? "Chief" : "Lead", { mark: pending && dot(WARN), tip: pending ? "It has changes to apply" : "" }))
    .when(!chief, (el) => el.child(targetRow(view, t, activeTarget, "worker", "t3-ctx-target-worker", "Workers")))
    .when(crew.length > 0, (el) => el.child(heading("Crew")).children(crew.map((c) => targetRow(view, t, activeTarget, `crew:${c.id}`, `t3-ctx-target-crew-${c.id}`, c.title))))
    .when(liveWorkers.length > 0, (el) => el.child(heading("Running now"))
      .children(liveWorkers.map((w) => targetRow(view, t, activeTarget, `live:${w.address}`, `t3-ctx-target-live-${domKey(w.address)}`, w.label, { mark: dot(OK), tip: `${w.label} (${w.address}), as it was started` }))));
}

/** Every target there is, in the rail's order: `{ key, label }`. */
export const contextTargets = (room, liveWorkers, chief = false) => [["project", "Project"], ["lead", chief ? "Chief" : "Lead"], ...(chief ? [] : [["worker", "Workers"]]), ...room.crew.map((c) => [`crew:${c.id}`, c.title]), ...liveWorkers.map((w) => [`live:${w.address}`, w.label])]
  .map(([key, label]) => ({ key, label }));
const targetName = ({ kind, crew, live, chief }) => crew?.title ?? live?.label ?? { project: "Project", lead: chief ? "Chief" : "Lead", worker: "Workers" }[kind];

/** Narrow: the one picked, which unfolds the list. */
function targetPicker(view, t, target) {
  const open = view.ctxPicking;
  return v_flex().id("t3-ctx-picker").flex_none().mx(8).mt(8).rounded(8).border(1).border_color(hairline(t)).bg(alpha(t.foreground, "06"))
    .child(kbdStop(view, t, "t3-ctx-picker-row", h_flex().id("t3-ctx-picker-row").h(36).px(12).gap(8).min_w(0).items_center().rounded(8).cursor_pointer().hover((s) => s.bg(alpha(t.foreground, "0a")))
      .role("button").accessibility_label(`Showing ${targetName(target)}. Choose whose context to show`)
      .on_click((_e, cx) => { view.ctxPicking = !open; cx.notify(); })
      .child(div().flex_1().min_w(0).truncate().text_size(13).font_medium().child(targetName(target)))
      .when(!open && Boolean(view.leadContextDirty?.dirty), (el) => el.child(dot(WARN)))
      .child(svg(iconPath(open ? "chevron-down" : "chevron-right")).size(12).flex_none().text_color(t.dim)), 8))
    .when(open, (el) => el.child(div().h(1).bg(hairline(t))).child(div().p(4).child(targetList(view, t, target))));
}

// ---- What a change needs ----

function applyBar(view, t, p, liveTerms, chief = false) {
  const reload = view.leadReload ?? { busy: false, error: "" }, pending = view.leadContextDirty ?? {};
  if (!pending.dirty && !reload.busy && !reload.error) return null;
  const live = Boolean(resolveLead(p, view.room, liveTerms)?.live), items = pending.items ?? [], off = Boolean(reload.busy || view.ctxSaving);
  const who = chief ? "Chief" : "Lead";
  const tone = reload.error ? OVER : WARN;
  return v_flex().id("t3-ctx-apply-bar").flex_none().min_w(0).mx(8).pl(12).pr(8).py(8).gap(6).rounded(8).border(1).border_color(alpha(tone, "55")).bg(alpha(tone, "0f"))
    .child(h_flex().min_w(0).gap_x(8).gap_y(6).items_center().flex_wrap()
      .child(v_flex().flex_1().min_w(150).gap(1)
        .child(div().id("t3-ctx-apply-text").text_size(12).font_medium().child(live ? `${who} context changed` : `Saved · applies when ${who} wakes`))
        .when(items.length > 0 && live, (el) => el.child(div().id("t3-ctx-apply-detail").min_w(0).truncate().text_size(11).text_color(t.dim).child(items.join(", ")))))
      .child(h_flex().id("t3-ctx-apply-actions").flex_none().gap(6).items_center()
        .when(Boolean(pending.hasConfigChanges), (el) => el.child(tipped(view, t, "t3-ctx-revert", `Undo ${who} skill, tool and MCP changes`, kbdBtn(view, t, "t3-ctx-revert", button(t, "t3-ctx-revert", {
          text: view.ctxSaving ? "Reverting…" : "Revert", variant: "outline", size: "xs", surface: "card", disabled: off, act: (cx) => view.revertLeadContext(cx) }), { disabled: off }))))
        .child(live
          ? tipped(view, t, "t3-ctx-apply", `Reload ${who} with updated context`, kbdBtn(view, t, "t3-ctx-apply", button(t, "t3-ctx-apply", {
            text: reload.busy ? "Reloading…" : "Apply changes", icon: iconPath(reload.busy ? "loader-circle" : "refresh-cw"), variant: "primary", size: "xs", disabled: off, act: (cx) => view.reloadLeadContext(cx) }), { disabled: off }))
          : tipped(view, t, "t3-ctx-wake-lead", `Start ${who} with updated context`, kbdBtn(view, t, "t3-ctx-wake-lead", button(t, "t3-ctx-wake-lead", {
            text: reload.busy ? "Waking…" : `Wake ${who}`, icon: iconPath(reload.busy ? "loader-circle" : "play"), variant: "outline", size: "xs", surface: "card", disabled: off, act: (cx) => view.wakeLeadContext(cx) }), { disabled: off })))
        .when(!reload.busy, (el) => el.child(tipped(view, t, "t3-ctx-apply-dismiss", "Dismiss notice", kbdBtn(view, t, "t3-ctx-apply-dismiss", button(t, "t3-ctx-apply-dismiss", { icon: iconPath("x"), label: "Dismiss", size: "micro", surface: "card", act: (cx) => view.dismissLeadContextBanner(cx) }), { size: "micro" }))))))
    .when(Boolean(reload.error), (el) => el.child(div().id("t3-ctx-apply-err").text_size(11).line_height("16px").text_color(OVER).child(reload.error)));
}

/** Over the page, not in it: a switch far down still shows what its press did. */
function notices(view, t, p, target, liveTerms) {
  const bar = ["lead", "project"].includes(target.kind) ? applyBar(view, t, p, liveTerms, Boolean(target.chief)) : null, saved = view.ctxSaved, undo = view.ctxUndo;
  if (!bar && !view.ctxError && !saved) return null;
  return v_flex().id("t3-ctx-notices").flex_none().w_full().max_w(760).mx_auto().min_w(0).pt(8).gap(6)
    .when(Boolean(bar), (el) => el.child(bar))
    .when(Boolean(view.ctxError), (el) => el.child(div().id("t3-ctx-err").mx(8).px(12).py(8).rounded(8).border(1).border_color(alpha(OVER, "55")).bg(alpha(OVER, "0f")).text_size(12).line_height("17px").text_color(OVER).child(view.ctxError)))
    .when(Boolean(saved) && !view.ctxError, (el) => el.child(h_flex().id("t3-ctx-saved").mx(8).min_h(32).pl(12).pr(6).gap(6).items_center().rounded(8).border(1).border_color(hairline(t)).bg(alpha(t.foreground, "06"))
      .child(svg(iconPath("check")).size(12).flex_none().text_color(OK))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).child(saved))
      .when(Boolean(undo), (e) => e.child(kbdBtn(view, t, "t3-ctx-undo", button(t, "t3-ctx-undo", { text: "Undo", size: "micro", surface: "card", disabled: view.ctxSaving, act: (cx) => view.undoCrewRole(cx) }), { size: "micro", disabled: view.ctxSaving })))
      .child(kbdBtn(view, t, "t3-ctx-saved-dismiss", button(t, "t3-ctx-saved-dismiss", { icon: iconPath("x"), label: "Dismiss", size: "micro", surface: "card", act: (cx) => { view.ctxSaved = ""; view.ctxUndo = null; cx.notify(); } }), { size: "micro" }))));
}

// ---- The cards ----

/** Narrow, the picker over it already says whose page it is. */
const pageHead = (view, t, title, about, side = null, extra = null) => v_flex().id("t3-ctx-head").min_w(0).pl(21).pr(13).gap(4)
  .when(view.width >= CONTEXT_SPLIT_WIDTH, (el) => el.child(div().id("t3-ctx-title").min_w(0).truncate().text_size(18).line_height("24px").font_semibold().child(title)))
  .child(h_flex().gap(8).min_w(0).items_center()
    .child(div().id("t3-ctx-about").flex_1().min_w(0).text_size(12).line_height("18px").text_color(t.dim).child(about))
    .when(Boolean(side), (el) => el.child(side)))
  .when(Boolean(extra), (el) => el.child(extra));

function skillsSection(view, t, profile, target, { crew = null, locked = false, why = "" } = {}) {
  if (!profile) return sectionWith(t, "t3-ctx-sec-skills", "Skills", [readout("t3-ctx-sec-skills-right", "unavailable", t.dim)],
    ruled(t, "t3-ctx-skills", [quiet(t, "t3-ctx-skills-unavail", "Update nexus for skill and tool visibility.")]));
  const live = target.liveInfo, role = contextRole(profile, target), fixed = Boolean(live), off = locked || view.ctxSaving;
  const on = new Set(role.resolvedSkills.map(low)), named = new Set((live ? live.explicitSkills : role.skills).map(low)), start = crew && new Set(crew.inherited.map(low));
  const has = (s) => on.has(low(s.name));
  const query = low(view.ctxSkillInput.value()), preview = view.browser?.state?.preview?.id ?? "";
  const press = (what, name) => (cx) => (crew ? view.toggleCrewSkill(target.crew.id, what, name, cx)
    : what === "category" ? view.toggleContextCategory(target.kind, name, cx) : view.toggleContextSkill(target.kind, name, cx));
  const groups = profile.categories.map((cat) => {
    const list = profile.skills.filter((s) => s.category === cat), auto = list.filter((s) => !s.manualOnly), n = list.filter(has).length;
    return { cat, list, n, all: n > 0 && (auto.length ? auto.every(has) : n === list.length), shown: query ? list.filter((s) => low(s.name).includes(query)) : list };
  }).filter((g) => g.shown.length > 0);

  /** Whether the group's own switch turns it off: the skill the Chief keeps doesn't count. */
  const anyOn = (g) => g.list.some((s) => has(s) && !needed(s));
  const needed = (s) => Boolean(target.chief) && target.kind === "lead" && low(s.name) === CHIEF_SKILL;
  const skillRow = (s) => (edge) => {
    const has = on.has(low(s.name)), key = domKey(s.name), byName = fixed && has && named.has(low(s.name));
    return edge(line(`t3-ctx-skill-${key}`)).min_h(34).py(4).pl(36)
      .child(kbdOpenName(view, t, `t3-ctx-skill-open-${key}`, { tip: s.path ? `Preview ${shortHome(s.path)}` : "", label: `Preview ${s.name} SKILL.md`, on: Boolean(s.path) && preview === `skill:${s.dirName || s.name}`, act: s.path && ((cx) => view.openSkillFile(s, cx)) },
        div().min_w(0).truncate().text_size(12).text_color(has ? t.foreground : t.muted).child(s.name),
        s.manualOnly && badge(t, null, "manual"), s.projectLocal && badge(t, null, "local"), byName && badge(t, null, "by name")))
      .when(Boolean(start) && start.has(low(s.name)) !== has, (el) => el.child(readout(`t3-ctx-skill-own-${key}`, "changed", t.accent)))
      .child(kbdToggle(view, t, `t3-ctx-skill-toggle-${key}`, { on: has, label: fixed ? "Fixed when it started" : why || (needed(s) && has ? "The Chief needs this skill to run nexus, so it stays on" : `Turn ${s.name} ${has ? "off" : "on"}`), locked: fixed || off || (needed(s) && has), act: press("skill", s.name) }));
  };
  const groupRows = (g) => {
    const key = `cat:${g.cat}`, open = Boolean(query) || view.ctxOpen.has(key), id = domKey(g.cat);
    return [(edge) => edge(line(`t3-ctx-cat-${id}`))
      .child(kbdOpenName(view, t, `t3-ctx-cat-open-${id}`, { tip: "", label: `${open ? "Hide" : "Show"} ${g.cat} skills`, on: false, act: (cx) => view.toggleContextOpen(key, cx) },
        svg(iconPath(open ? "chevron-down" : "chevron-right")).size(12).flex_none().text_color(t.dim), div().min_w(0).truncate().text_size(13).text_color(g.n ? t.foreground : t.muted).child(g.cat)))
      .child(readout(`t3-ctx-cat-count-${id}`, `${g.n} of ${g.list.length}`, t.dim))
      .child(kbdToggle(view, t, `t3-ctx-cat-toggle-${id}`, { on: g.n > 0, mixed: g.n > 0 && !g.all, label: fixed ? "Fixed when it started" : why || `Turn all ${g.cat} skills ${anyOn(g) ? "off" : "on"}`, locked: fixed || off, act: press("category", g.cat) })),
    ...(open ? g.shown.map(skillRow) : [])];
  };
  // A live worker's can't be turned on, so the ones it lacks fold into one row.
  const without = fixed && !query ? groups.filter((g) => !g.n) : [], showWithout = view.ctxOpen.has("cat:__filtered");
  const rows = [
    (edge) => edge(line("t3-ctx-skill-find")).py(4).child(svg(iconPath("search")).size(14).flex_none().text_color(view.ctxFinding ? t.foreground : t.dim))
      .child(Input.new(view.ctxSkillInput).flex_1().min_w(0).h(26).text_size(12).text_color(t.foreground))
      .when(Boolean(query), (el) => el.child(kbdBtn(view, t, "t3-ctx-skill-find-clear", button(t, "t3-ctx-skill-find-clear", { icon: iconPath("x"), label: "Clear", size: "micro", surface: "card", act: (cx) => { view.ctxSkillInput.set_value(""); cx.notify(); } }), { size: "micro" }))),
    ...groups.filter((g) => !without.includes(g)).flatMap(groupRows),
    ...(without.length ? [(edge) => kbdStop(view, t, "t3-ctx-cats-filtered", openRow(t, "t3-ctx-cats-filtered", edge, { label: "Categories it was started without", act: (cx) => view.toggleContextOpen("cat:__filtered", cx) })
      .child(svg(iconPath(showWithout ? "chevron-down" : "chevron-right")).size(12).flex_none().text_color(t.dim))
      .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(t.muted).child(`Started without ${without.length === 1 ? "1 category" : `${without.length} categories`}`)), 8)] : []),
    ...(showWithout ? without.flatMap(groupRows) : []),
    ...(groups.length ? [] : [quiet(t, "t3-ctx-skills-none", query ? "No skill matches." : "No skills found.")]),
  ];
  const side = [readout("t3-ctx-sec-skills-right", `${on.size} of ${profile.skills.length} on`, t.dim),
    crew?.changed && kbdBtn(view, t, "t3-ctx-crew-reset", button(t, "t3-ctx-crew-reset", { text: crew.extends ? "Undo its changes" : "Use Workers' skills", label: "Clear this role's own skill changes", size: "micro", surface: "card", disabled: off, act: (cx) => view.resetCrewSkills(target.crew.id, cx) }), { size: "micro", disabled: off })];
  return sectionWith(t, "t3-ctx-sec-skills", "Skills", side, ruled(t, "t3-ctx-skills", rows))
    .when(Boolean(crew), (el) => el.child(note(t, "t3-ctx-skills-note", why || "It starts with the Workers' skills. Only what you change is saved with the role.")))
    .when(fixed, (el) => el.child(note(t, "t3-ctx-skills-note", live.inferred ? "Its command line can't be read, so these are the Workers' defaults." : "Read from the command it was started with.")));
}

function toolsSection(view, t, profile, target) {
  if (!profile) return null;
  const live = target.liveInfo, excluded = contextRole(profile, target).effectiveExcludeTools, out = new Set(excluded.map(low)), preview = view.browser?.state?.preview?.id ?? "";
  const known = new Map((profile.knownTools ?? []).map((k) => [low(k.pattern), k]));
  const rows = allToolPatterns(profile, live ? excluded : []).map((pat) => (edge) => {
    const on = !out.has(low(pat)), key = domKey(pat), about = known.get(low(pat))?.summary ?? "";
    return edge(line(`t3-ctx-tool-${key}`))
      .child(kbdOpenName(view, t, `t3-ctx-tool-open-${key}`, { tip: about ? "" : `Inspect ${pat}`, label: `Inspect tool policy ${pat}`, on: preview === `tool:${low(pat)}`, act: (cx) => view.openToolInfo(pat, cx), sub: about },
        div().min_w(0).truncate().font_family(mono()).text_size(12).text_color(on ? t.foreground : t.muted).child(pat)))
      .child(kbdToggle(view, t, `t3-ctx-tool-toggle-${key}`, { on, label: live ? "Fixed when it started" : on ? `Exclude ${pat}` : `Allow ${pat}`, locked: Boolean(live) || view.ctxSaving, act: (cx) => view.toggleContextTool(target.kind, pat, cx) }));
  });
  return sectionWith(t, "t3-ctx-sec-tools", "Tools", [readout("t3-ctx-sec-tools-right", excluded.length ? `${excluded.length} excluded` : "nothing excluded", t.dim)], ruled(t, "t3-ctx-tools", rows));
}

function mcpSection(view, t, profile, target) {
  if (!profile) return null;
  const live = target.liveInfo, { resolvedMcps = [], noMcp } = contextRole(profile, target), servers = profile.mcpServers ?? [], has = new Set(resolvedMcps.map(low)), preview = view.browser?.state?.preview?.id ?? "";
  const rows = servers.map((srv) => (edge) => {
    const on = has.has(low(srv.name)), key = domKey(srv.name);
    return edge(line(`t3-ctx-mcp-${key}`))
      .child(kbdOpenName(view, t, `t3-ctx-mcp-open-${key}`, { tip: "", label: `Inspect MCP server ${srv.name}`, on: preview === `mcp:${low(srv.name)}`, act: (cx) => view.openMcpInfo(srv.name, cx), sub: srv.description || srv.target },
        div().min_w(0).truncate().text_size(12).text_color(on ? t.foreground : t.muted).child(srv.name)))
      .child(kbdToggle(view, t, `t3-ctx-mcp-toggle-${key}`, { on, label: live ? "Fixed when it started" : `Turn ${srv.name} ${on ? "off" : "on"}`, locked: Boolean(live) || view.ctxSaving, act: (cx) => view.toggleContextMcp(target.kind, srv.name, cx) }));
  });
  const text = servers.length ? `${resolvedMcps.length} of ${servers.length}${noMcp ? " · off" : ""}` : "0 configured";
  return sectionWith(t, "t3-ctx-sec-mcps", "MCP servers", [readout("t3-ctx-sec-mcps-right", text, t.dim)],
    ruled(t, "t3-ctx-mcps", rows.length ? rows : [quiet(t, "t3-ctx-mcps-empty", "No MCP servers configured in ~/.pi/agent/mcp.json")]));
}

/** What nexus adds to the first prompt, as a share of its limit. */
function startSection(view, t, p, isLead, chief = false) {
  const b = p.budget, limit = b.limit || LIMIT, parts = segments(b), free = Math.max(0, 1 - parts.reduce((a, s) => a + s.share, 0));
  const warn = budgetLevel(b) !== "ok" || b.warnings.length > 0, preview = view.browser?.state?.preview?.id ?? "", role = isLead ? "lead" : "worker", name = chief ? "Chief" : isLead ? "Lead" : "Worker";
  const bar = (edge) => edge(v_flex().id("t3-ctx-budget")).px(12).py(10).gap(6)
    .child(h_flex().id("t3-ctx-budget-bar").h(6).rounded(4).overflow_hidden().bg(alpha(t.foreground, "10"))
      .children(parts.map((s) => tipped(view, t, `t3-ctx-seg-${s.key}`, `${s.label}: ${formatTokensDetail(s.bytes)}`, div().w_full().h(6).bg(SEG[s.key])).w(/** @type {`${number}%`} */ (`${Number((s.share * 100).toFixed(2))}%`))))
      .when(free > 0, (el) => el.child(div().flex_1())))
    .child(tipped(view, t, "t3-ctx-sec-start-right", `Added on top by nexus · ${formatTokensDetail(b.total)} of ${formatTokensDetail(limit)}`,
      div().text_size(11).text_color(warn ? WARN : t.dim).child(`${formatTokensShort(b.total)} / ${formatTokensShort(limit)} tok`)));
  const rows = startupDocRows(p, isLead).map((r) => (edge) => {
    const node = r.file ? `core:${r.file.abs || r.file.name}` : "", open = r.file ? (cx) => view.openContextFile(node, cx) : r.generated ? (cx) => view.previewCompiledPrompt(role, cx) : null;
    const tip = [r.generated && `Written by nexus: opens the whole ${name} prompt`, formatTokensDetail(r.bytes), r.warn && "near or over its cap"].filter(Boolean).join(" · ");
    const row = openRow(t, `t3-ctx-doc-${r.key}`, edge, { on: Boolean(node) && preview === node, label: r.generated ? `Preview compiled ${name} prompt (${r.label})` : `Preview ${r.label}`, act: open })
      .child(div().size(8).flex_none().rounded(2).bg(SEG[r.key] ?? t.dim).when(!r.bytes, (el) => el.opacity(0.38)))
      .child(div().flex_none().max_w_full().truncate().text_size(13).text_color(r.bytes ? t.foreground : t.dim).child(r.label))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(r.src || ""))
      .when(r.warn, (el) => el.child(dot(WARN)))
      .child(readout(null, formatTokens(r.bytes), t.dim));
    return tipped(view, t, `t3-ctx-doc-${r.key}`, tip, open ? kbdStop(view, t, `t3-ctx-doc-${r.key}`, row, 8) : row);
  });
  return sectionWith(t, "t3-ctx-sec-start", "Starts with", [kbdBtn(view, t, "t3-ctx-preview-prompt", button(t, "t3-ctx-preview-prompt", { text: view.ctxCompiling ? "Compiling…" : `Preview ${name} prompt`, icon: iconPath(view.ctxCompiling ? "loader-circle" : "eye"), size: "micro", surface: "card",
    on: preview === `prompt:${role}`, disabled: Boolean(view.ctxCompiling), act: (cx) => view.previewCompiledPrompt(role, cx) }), { size: "micro", disabled: Boolean(view.ctxCompiling) })], ruled(t, "t3-ctx-start", [bar, ...rows]))
    .when(Boolean(view.ctxCompileError), (el) => el.child(div().id("t3-ctx-compile-err").px(21).text_size(11).text_color(OVER).child(view.ctxCompileError)));
}

function harnessSection(view, t, profile, target) {
  if (!profile?.harnessContext) return null;
  const isLead = target.kind === "lead", role = activeHarnessContext(profile, isLead ? "lead" : "worker"), preview = view.browser?.state?.preview?.id ?? "";
  const name = harnessDisplayName(role?.harness || target.liveInfo?.harness || (isLead ? profile.lead.harness : profile.workerDefaults.harness)), files = role?.files ?? [];
  const rows = files.map((f, i) => (edge) => {
    const skipped = Boolean(f.skippedReason), from = f.scope === "folder" ? (isLead ? "From folders in nexus.json (--add-dir)" : "From primary folder in nexus.json") : "";
    const tip = [f.path, from, skipped && `Skipped: ${f.skippedReason}`, (!skipped || f.bytes > 0) && formatTokensDetail(f.bytes)].filter(Boolean).join(" · ");
    const row = openRow(t, `t3-ctx-hf-${i}`, edge, { on: Boolean(f.path) && preview === `harness:file:${f.path}`, label: `Preview ${f.label}`, act: f.path && ((cx) => view.openHarnessFile(f, "file", cx)) })
      .child(div().min_w(0).truncate().text_size(13).text_color(skipped ? t.dim : t.foreground).child(f.label))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(f.scope))
      .when(skipped, (el) => el.child(badge(t, `t3-ctx-hf-skip-${i}`, "skipped", { color: WARN })))
      .child(readout(`t3-ctx-hf-tok-${i}`, skipped ? "0 tok" : formatTokenCount(f.estimatedTokens, f.bytes), t.dim));
    return tipped(view, t, `t3-ctx-hf-${i}`, tip, f.path ? kbdStop(view, t, `t3-ctx-hf-${i}`, row, 8) : row);
  });
  return sectionWith(t, "t3-ctx-sec-harness", `Loaded by ${name || "the harness"}`, [tipped(view, t, "t3-ctx-sec-harness-right", formatTokensDetail(role?.totalBytes ?? 0), readout("t3-ctx-sec-harness-right", formatTokenCount(role?.estimatedTokens ?? 0, role?.totalBytes ?? 0), t.dim))],
    ruled(t, "t3-ctx-harness", rows.length ? rows : [quiet(t, "t3-ctx-hf-empty", "No instruction files found.")]))
    .when(!isLead, (el) => el.child(note(t, "t3-ctx-harness-worker-note", "Plus AGENTS.md from the spawned worker repo/worktree.")));
}

// ---- The pages ----

function rolePage(view, t, p, profile, target) {
  const isLead = target.kind === "lead", live = target.liveInfo, key = isLead ? "lead.model" : "workerDefaults.model", role = contextRole(profile, target);
  const model = live ? live.model || live.harness : p.config[key] || role?.model || role?.harness || "";
  const reset = !live && profile && hasCustomOverrides(profile, target.kind) && tipped(view, t, "t3-ctx-reset", `Clear every skill, tool and MCP change made to ${target.chief ? "the Chief" : isLead ? "the Lead" : "the Workers"}`,
    kbdBtn(view, t, "t3-ctx-reset", button(t, "t3-ctx-reset", { text: "Reset defaults", size: "xs", variant: "outline", surface: "card", disabled: view.ctxSaving, act: (cx) => view.resetContextTarget(target.kind, cx) }), { disabled: view.ctxSaving }));
  const reloadBtn = target.chief && isLead && tipped(view, t, "t3-ctx-chief-reload", "Restart Chief in a fresh terminal with current settings",
    kbdBtn(view, t, "t3-ctx-chief-reload", button(t, "t3-ctx-chief-reload", { text: view.leadReload?.busy ? "Reloading…" : "Reload Chief", icon: iconPath(view.leadReload?.busy ? "loader-circle" : "refresh-cw"), size: "xs", variant: "outline", surface: "card", disabled: Boolean(view.leadReload?.busy || view.ctxSaving), act: (cx) => view.reloadLeadContext(cx) }), { disabled: Boolean(view.leadReload?.busy || view.ctxSaving) }));
  const headActions = reset || reloadBtn ? h_flex().gap(6).items_center().when(Boolean(reset), (el) => el.child(reset)).when(Boolean(reloadBtn), (el) => el.child(reloadBtn)) : null;
  const about = target.chief ? "Hands work to each project's Lead and talks to you. Changes apply when it reloads." : isLead ? "Plans the work and talks to you. Changes apply when it reloads." : live ? `Running in ${live.address}. Its setup was fixed when it started, so it can only be read.`
    : "The defaults for every new worker. Crew roles start from these skills too.";
  // pi takes the level from the model's ending.
  const { base, level } = splitModel(model), levels = ["low", "medium", "high", "xhigh", "max"], shown = !level || levels.includes(level) ? levels : THINKING.filter((x) => x === level || levels.includes(x));
  const thinking = target.chief && isLead && base && settingRow(t, "t3-ctx-thinking", "Thinking", level ? "How long it thinks before it answers" : "The harness's default. Pick a level to set one.",
    segmented(t, "t3-ctx-thinking-seg", { items: shown.map((x) => ({ key: x, label: x })), value: level, disabled: view.busy.has(key), cellId: (x) => `t3-ctx-thinking-${x}`, pick: (x, cx) => { if (x !== level) view.setConfig(cx, key, `${base}:${x}`); }, wrap: kbdSegWrap(view, t, (x) => `t3-ctx-thinking-${x}`, { disabled: view.busy.has(key) }) }));
  const chips = live?.diffChips?.length ? h_flex().id("t3-ctx-live-diffs").pt(4).flex_wrap().gap(4).children(live.diffChips.map((d, i) => badge(t, `t3-ctx-live-diff-${i}`, d, { color: WARN }))) : null;
  return [pageHead(view, t, targetName(target), about, headActions, chips),
    sectionWith(t, "t3-ctx-sec-settings", "Settings", [], ruled(t, "t3-ctx-settings", [modelRow(view, t, key, { value: model, sub: "", busy: view.busy.has(key),
      start: live ? null : (cx) => view.startEdit(cx, key), save: (cx) => view.setConfig(cx, key, view.editing.input.value()) }), ...(thinking ? [thinking] : [])])),
    skillsSection(view, t, profile, target), toolsSection(view, t, profile, target), mcpSection(view, t, profile, target), startSection(view, t, p, isLead, target.chief), harnessSection(view, t, profile, target)];
}

function crewPage(view, t, profile, target) {
  const c = target.crew, docs = view.ctxRole?.id === c.id ? view.ctxRole : null, text = docs?.["role.json"], preview = view.browser?.state?.preview?.id ?? "";
  const head = (about) => pageHead(view, t, c.title, about);
  if (!docs || text === undefined) return [head("Reading…")];
  const role = text === null ? null : crewSettings(profile, text, docs.template), bad = role?.error ?? "", key = `crew:${c.id}:model`;
  const locked = Boolean(view.machine) || view.ctxSaving, there = view.machine ? "On another machine: change it there." : "";
  const doc = (name, what, side = "") => typeof docs[name] === "string" && ((edge) => {
    const node = view.crewDocNode(c.id, name), id = `t3-ctx-crew-doc-${name}`;
    return edge(line(id)).child(kbdOpenName(view, t, `${id}-open`, { tip: "", label: `Preview crew/${c.id}/${name}`, on: preview === node?.id, act: (cx) => view.openProjectPath(node.rel, cx, { node }), sub: what }, div().min_w(0).truncate().text_size(13).child(name)))
      .child(readout(null, side || formatTokens(docs.bytes[name]), t.dim))
      .child(tipped(view, t, `${id}-edit`, there || `Edit ${name}`, kbdBtn(view, t, `${id}-edit`, button(t, `${id}-edit`, { text: "Edit", icon: iconPath("pencil"), label: `Edit ${name}`, size: "micro", variant: "outline", surface: "card", disabled: Boolean(view.machine), act: (cx) => view.beginFileEdit(node, cx) }), { size: "micro", disabled: Boolean(view.machine) })));
  });
  const template = role?.extends && docs.templatePath && harnessFileNode({ label: `${role.extends} template`, path: docs.templatePath });
  const files = [doc("ROLE.md", "What this role does and how it reports"),
    template && ((edge) => edge(line("t3-ctx-crew-template")).child(kbdOpenName(view, t, "t3-ctx-crew-template-open", { tip: "", label: "Preview its template", on: preview === template.id, act: (cx) => view.openHarnessFile({ label: `${role.extends} template`, path: docs.templatePath }, "file", cx), sub: "Shared instructions its ROLE.md adds to" }, div().min_w(0).truncate().text_size(13).child("Template"))).child(readout(null, role.extends, t.dim))),
    doc("MEMORY.md", "What it keeps from one run to the next"), doc("role.json", "These settings, its schedule and its limits")].filter(Boolean);
  const instructions = sectionWith(t, "t3-ctx-sec-crew-files", "Instructions and files", [], ruled(t, "t3-ctx-crew-files", files.length ? files : [quiet(t, "t3-ctx-crew-files-none", "It has no files of its own.")]));
  if (!role) return [head(crewBuiltIn(c) ? "Built into nexus. It has no settings of its own." : `Couldn't read crew/${c.id}/role.json, so its settings can't be changed here.`), instructions];
  if (bad) return [head("A crew role of this project."), div().id("t3-ctx-crew-bad").px(21).text_size(12).line_height("18px").text_color(OVER).child(bad), instructions];

  const servers = profile?.workerDefaults.resolvedMcps ?? [], otherHarness = role.harness !== "pi" ? `It runs on ${harnessDisplayName(role.harness)}, which picks its own skills.` : "";
  const own = typeof role.own.model === "string" && role.own.model.trim();
  const settingsCard = ruled(t, "t3-ctx-settings", [
    modelRow(view, t, key, { value: c.model || role.own.model || role.base.model, sub: there || (own ? "Set for this role. Save it empty to use the default." : "The default. Set one for this role alone."), locked, busy: view.ctxSaving,
      start: (cx) => view.startCrewModel(c.id, own || "", cx), save: (cx) => view.saveCrewModel(c.id, cx) }),
    settingRow(t, "t3-ctx-writes", "File changes", (role.own.writes || role.base.writes) === "branch" ? "Commits to its own branch and never pushes" : "Reads the project and writes only its report",
      segmented(t, "t3-ctx-writes-seg", { items: [{ key: "none", label: "Read-only" }, { key: "branch", label: "Own branch" }], value: role.own.writes || role.base.writes, disabled: locked, cellId: (k) => `t3-ctx-writes-${k}`, pick: (k, cx) => view.setCrewWrites(c.id, k, cx), wrap: kbdSegWrap(view, t, (k) => `t3-ctx-writes-${k}`, { disabled: locked }) })),
    settingRow(t, "t3-ctx-runs", "Runs", crewIsScheduled(c) ? `${formatSchedule(c.schedule) || "On a schedule"}${c.paused ? ", paused" : crewScheduleOn(c) ? "" : ", off"}` : c.triggers.includes("event") ? "On events" : "When the Lead asks",
      kbdBtn(view, t, "t3-ctx-open-crew", button(t, "t3-ctx-open-crew", { text: "Open Crew", label: `Open ${c.title} in Crew`, size: "xs", variant: "outline", surface: "card", act: (cx) => view.openInCrew(c.id, cx) }))),
  ]);
  return [head("Changes apply to its next run."),
    sectionWith(t, "t3-ctx-sec-settings", "Settings", [], settingsCard),
    instructions,
    skillsSection(view, t, role.profile, target, { crew: role, locked: locked || Boolean(otherHarness), why: there || otherHarness }),
    sectionWith(t, "t3-ctx-sec-crew-tools", "Tools and MCP servers", [], ruled(t, "t3-ctx-crew-tools", [
      settingRow(t, "t3-ctx-crew-tools-row", "Tools", "The Workers' built-in list, changed by excludeTools and allowTools in role.json", div()),
      settingRow(t, "t3-ctx-crew-mcps-row", "MCP servers", `${target.chief ? "The default for crew" : "Same as Workers"}: ${servers.length ? servers.join(", ") : "none on"}`,
        target.chief ? div() : kbdBtn(view, t, "t3-ctx-open-workers", button(t, "t3-ctx-open-workers", { text: "Open Workers", size: "xs", variant: "outline", surface: "card", act: (cx) => view.selectContextTarget("worker", cx) }))),
    ]))];
}

function projectPage(view, t, p) {
  const preview = view.browser?.state?.preview?.id ?? "", links = p.files?.links ?? [], core = p.files?.core ?? [];
  const docs = core.map((f, i) => (edge) => {
    const node = `core:${f.abs || f.name}`, none = f.exists === false;
    return kbdStop(view, t, `t3-ctx-core-${i}`, openRow(t, `t3-ctx-core-${i}`, edge, { on: preview === node, label: `Preview ${f.name}`, act: (cx) => view.openContextFile(node, cx) })
      .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(none ? t.dim : t.foreground).child(f.name)).child(readout(null, none ? "not written yet" : formatTokens(f.bytes), t.dim)), 8);
  });
  const folders = (p.folders ?? []).map((path, i) => (edge) => {
    const row = openRow(t, `t3-ctx-folder-${i}`, edge, { label: `Open ${path}`, act: view.machine ? null : () => view.openOut(path) })
      .child(svg(iconPath("folder")).size(14).flex_none().text_color(t.dim)).child(div().flex_1().min_w(0).truncate().text_size(13).child(shortHome(path)));
    return tipped(view, t, `t3-ctx-folder-${i}`, view.machine ? "On another machine" : "Open in Finder", view.machine ? row : kbdStop(view, t, `t3-ctx-folder-${i}`, row, 8));
  });
  const linkRows = links.map((l, i) => (edge) => {
    const node = `link:${l.label || l.abs || l.url || l.name}`, where = l.abs || l.rel || l.name;
    return tipped(view, t, `t3-ctx-link-${i}`, l.url || (l.broken ? `${where} (broken)` : `${where} · ${formatTokensDetail(l.bytes)}`), kbdStop(view, t, `t3-ctx-link-${i}`, openRow(t, `t3-ctx-link-${i}`, edge, { on: !l.url && preview === node, label: `Open ${l.label || l.name}`, act: (cx) => (l.url ? view.openValidatedUrl(l.url) : view.openContextFile(node, cx)) })
      .child(svg(iconPath(l.url ? "external-link" : "link")).size(14).flex_none().text_color(t.dim))
      .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(l.broken ? t.dim : t.foreground).child(l.label || l.name))
      .when(l.load === "inline", (el) => el.child(badge(t, null, "inline", { color: OK })))
      .child(readout(null, l.url ? "url" : l.broken ? "broken" : formatTokens(l.bytes), l.broken ? WARN : t.dim)), 8));
  });
  return [pageHead(view, t, p.name || p.slug, "What the project keeps, and what its Lead and Workers can open."),
    sectionWith(t, "t3-ctx-sec-core", "Project documents", [], ruled(t, "t3-ctx-core", docs.length ? docs : [quiet(t, "t3-ctx-core-none", "No project documents.")])),
    sectionWith(t, "t3-ctx-sec-folders", "Folders", [], ruled(t, "t3-ctx-folders", folders.length ? folders : [quiet(t, "t3-ctx-folders-none", "No folders configured.")])),
    sectionWith(t, "t3-ctx-sec-links", "Links", [readout("t3-ctx-sec-links-right", "opened on demand", t.dim)], ruled(t, "t3-ctx-links", linkRows.length ? linkRows : [quiet(t, "t3-ctx-links-none", "No knowledge links configured.")])),
    filesSection(view, t, p)];
}

// The tree's rows stand in the page itself: fb-view's own scroll list would trap the wheel.
function filesSection(view, t, p) {
  const b = view.browser, rows = b?.rows ?? [], limit = view.ctxFilesLimit || 100, left = Math.max(0, rows.length - limit), picked = b?.selectedNode?.() ?? null;
  const tree = rows.length
    ? v_flex().id("t3-ctx-files-rows").w_full().min_w(0).children(rows.slice(0, limit).map((row, i) => b.renderRow(t, row, i)))
      .when(left > 0, (el) => el.child(h_flex().py(4).justify_center().child(kbdBtn(view, t, "t3-ctx-files-more", button(t, "t3-ctx-files-more", { text: `Show more (${left} remaining)`, size: "micro", surface: "card", act: (cx) => { view.ctxFilesLimit = limit + 100; cx.notify(); } }), { size: "micro" }))))
    : b?.renderEmpty ? div().h(96).w_full().child(b.renderEmpty(t)) : div();
  return sectionWith(t, "t3-ctx-sec-files", "Project files", [readout("t3-ctx-sec-files-right", plural(p.files?.artifacts?.length ?? 0, "artifact"), t.dim)],
    card(t, "t3-ctx-files", [b.renderFilterBar(t), div().py(4).child(tree), picked && picked.kind !== "folder" && b.renderActionBar(t, picked)].filter(Boolean)));
}

/** Read-only preview card rendered inside the FileBrowser preview pane when inspecting a Tool policy pattern. */
export function renderToolInfoPreview(view, node, preview, t, liveTerms, _cx) {
  const p = view.project;
  const profile = normalizeContextProfile(p?.contextProfile);
  const baseInfo = node?.data?.toolInfo ?? null;
  const pat = baseInfo?.pattern || node?.name || "";
  let info = baseInfo;
  if (p && profile && pat) {
    const target = resolveContextTarget(view, p, profile, liveTerms), liveInfo = target.liveInfo;
    const excluded = contextRole(profile, target).effectiveExcludeTools.some((x) => low(x) === low(pat));
    info = resolveToolInfo(pat, profile, {
      target: target.kind === "lead" ? "lead" : "worker",
      excluded,
      liveInfo,
    });
  }
  if (!info) return null;

  const badgeColor = info.excluded ? OVER : OK;
  const sectionLabel = (text) => labelOf(t, text);
  const prose = (id, text) => div().id(id).text_size(13).line_height("20px").text_color(alpha(t.foreground, "de")).child(text);

  const header = h_flex().id("t3-ctx-tool-pv-head").flex_none().h(34).px(8).gap(4).items_center()
    .border_b(1).border_color(t.border)
    .child(tipped(view, t, "t3-ctx-tool-pv-back", "Close preview (esc)", kbdBtn(view, t, "t3-ctx-tool-pv-back", button(t, "t3-ctx-tool-pv-back", { text: "Back", icon: iconPath("arrow-left"), label: "Close preview", size: "xs", surface: "card", act: (c) => view.browser.closePreview(c) }))))
    .child(div().id("t3-ctx-tool-pv-name").flex_1().min_w(0).px(4).truncate().font_family(mono()).text_size(12).font_medium().text_color(t.foreground).child(info.pattern))
    .child(tipped(view, t, "t3-ctx-tool-pv-expand", preview?.expanded ? "Split view (f)" : "Expand preview (f)", kbdBtn(view, t, "t3-ctx-tool-pv-expand", button(t, "t3-ctx-tool-pv-expand", { icon: iconPath(preview?.expanded ? "minimize-2" : "maximize-2"), label: preview?.expanded ? "Split view" : "Expand preview", size: "xs", surface: "card", act: (c) => view.browser.setExpanded(!preview?.expanded, c) }))));

  const body = div().id("t3-ctx-tool-pv-body").flex_1().min_h(0).w_full().overflow_y_scrollbar()
    .child(v_flex().w_full().max_w(640).px(20).py(18).gap(14)
      .child(v_flex().gap(8)
        .child(div().id("t3-ctx-tool-pv-pattern").font_family(mono()).text_size(16).font_semibold().text_color(t.foreground).child(info.pattern))
        .child(h_flex().items_center().gap(6).flex_wrap()
          .child(badge(t, "t3-ctx-tool-pv-status", info.status, { size: "md", color: badgeColor, mono: true, strong: true }))
          .child(badge(t, "t3-ctx-tool-pv-target", view.isChief() && info.target === "lead" ? "Chief" : info.targetLabel, { size: "md", ink: t.muted }))
          .when(!info.known, (el) => el.child(badge(t, "t3-ctx-tool-pv-custom", "custom pattern", { size: "md", color: PURPLE, ink: alpha(t.foreground, "c8"), mono: true })))))
      .child(v_flex().gap(4)
        .child(sectionLabel("What it controls"))
        .child(prose("t3-ctx-tool-pv-summary", info.summary || info.fallbackSummary)))
      .when(Boolean(info.workerDefaultReason), (el) => el.child(v_flex().gap(4)
        .child(sectionLabel("Why workers exclude it by default"))
        .child(prose("t3-ctx-tool-pv-reason", info.workerDefaultReason))))
      .when(info.envFlags.length > 0, (el) => el.child(v_flex().id("t3-ctx-tool-pv-env").gap(6)
        .child(sectionLabel("Environment flags when excluded"))
        .child(h_flex().flex_wrap().gap(6)
          .children(info.envFlags.map((flag, i) => badge(t, `t3-ctx-tool-pv-env-${i}`, flag, { size: "md", mono: true, ruled: true }))))))
      .child(v_flex().gap(4)
        .child(sectionLabel("Controlled by"))
        .child(div().id("t3-ctx-tool-pv-field").font_family(mono()).text_size(11).text_color(t.muted).child(info.controllingField))));

  return v_flex().id("t3-ctx-tool-pv").size_full().min_h(0).bg(t.background)
    .on_mouse_down("left", (_e, c) => { view.browser?.listFocus?.focus(); c.stop_propagation(); })
    .child(header)
    .child(body);
}

/** Read-only preview card rendered inside the FileBrowser preview pane when inspecting an MCP server. */
export function renderMcpInfoPreview(view, node, preview, t, liveTerms, _cx) {
  const p = view.project;
  const profile = normalizeContextProfile(p?.contextProfile);
  const baseInfo = node?.data?.mcpInfo ?? null;
  const name = baseInfo?.name || node?.name || "";
  let info = baseInfo;
  if (p && profile && name) {
    const target = resolveContextTarget(view, p, profile, liveTerms), liveInfo = target.liveInfo;
    const { resolvedMcps: resolved = [], noMcp } = contextRole(profile, target);
    const enabled = resolved.some((x) => low(x) === low(name));
    info = resolveMcpInfo(name, profile, {
      target: target.kind === "lead" ? "lead" : "worker",
      enabled,
      noMcp: Boolean(noMcp),
      liveInfo,
      homeDir: home(),
      projectDir: p.dir || "",
    });
  }
  if (!info) return null;

  const sectionLabel = (text) => labelOf(t, text);
  const prose = (id, text) => div().id(id).text_size(13).line_height("20px").text_color(alpha(t.foreground, "de")).child(text);

  const header = h_flex().id("t3-ctx-mcp-pv-head").flex_none().h(34).px(8).gap(4).items_center()
    .border_b(1).border_color(t.border)
    .child(tipped(view, t, "t3-ctx-mcp-pv-back", "Close preview (esc)", kbdBtn(view, t, "t3-ctx-mcp-pv-back", button(t, "t3-ctx-mcp-pv-back", { text: "Back", icon: iconPath("arrow-left"), label: "Close preview", size: "xs", surface: "card", act: (c) => view.browser.closePreview(c) }))))
    .child(div().id("t3-ctx-mcp-pv-name").flex_1().min_w(0).px(4).truncate().font_family(mono()).text_size(12).font_medium().text_color(t.foreground).child(info.name))
    .child(tipped(view, t, "t3-ctx-mcp-pv-expand", preview?.expanded ? "Split view (f)" : "Expand preview (f)", kbdBtn(view, t, "t3-ctx-mcp-pv-expand", button(t, "t3-ctx-mcp-pv-expand", { icon: iconPath(preview?.expanded ? "minimize-2" : "maximize-2"), label: preview?.expanded ? "Split view" : "Expand preview", size: "xs", surface: "card", act: (c) => view.browser.setExpanded(!preview?.expanded, c) }))));

  const body = div().id("t3-ctx-mcp-pv-body").flex_1().min_h(0).w_full().overflow_y_scrollbar()
    .child(v_flex().w_full().max_w(640).px(20).py(18).gap(14)
      .child(v_flex().gap(8)
        .child(div().id("t3-ctx-mcp-pv-server").font_family(mono()).text_size(16).font_semibold().text_color(t.foreground).child(info.name))
        .child(h_flex().items_center().gap(6).flex_wrap()
          .child(badge(t, "t3-ctx-mcp-pv-status", info.status, { size: "md", color: info.enabled ? OK : undefined, mono: true, strong: true }))
          .child(badge(t, "t3-ctx-mcp-pv-target", view.isChief() && info.targetKind === "lead" ? "Chief" : info.targetLabel, { size: "md", ink: t.muted }))
          .when(info.noMcp, (el) => el.child(badge(t, "t3-ctx-mcp-pv-nomcp", "--no-mcp", { size: "md", color: WARN, mono: true })))))
      .when(info.noMcp, (el) => el.child(div().id("t3-ctx-mcp-pv-nomcp-note").text_size(12).line_height("18px").text_color(t.dim)
        .child("All MCP servers are off for this target (--no-mcp), so Pi opens zero MCP connections.")))
      .when(Boolean(info.description), (el) => el.child(v_flex().gap(4)
        .child(sectionLabel("Description"))
        .child(prose("t3-ctx-mcp-pv-desc", info.description))))
      .when(Boolean(info.transport || info.target), (el) => el.child(v_flex().gap(6)
        .child(sectionLabel("Transport"))
        .child(h_flex().items_center().gap(8).flex_wrap()
          .when(Boolean(info.transport), (b) => b.child(badge(t, "t3-ctx-mcp-pv-transport", info.transport, { size: "md", mono: true, ruled: true })))
          .when(Boolean(info.target), (b) => b.child(div().id("t3-ctx-mcp-pv-endpoint").min_w(0).font_family(mono()).text_size(12).text_color(alpha(t.foreground, "de")).child(info.target))))))
      .child(v_flex().gap(6)
        .child(sectionLabel("Tool namespace"))
        .child(h_flex().items_center().gap(8).flex_wrap()
          .child(badge(t, "t3-ctx-mcp-pv-pattern", info.toolPattern, { size: "md", mono: true, ruled: true }))
          .when(Boolean(info.exposure), (b) => b.child(badge(t, "t3-ctx-mcp-pv-exposure", info.exposure, { size: "md", color: PURPLE, ink: alpha(t.foreground, "c8"), mono: true })))))
      .when(Boolean(info.source || info.displaySourcePath), (el) => el.child(v_flex().gap(6)
        .child(sectionLabel("Source"))
        .child(h_flex().items_center().gap(8).flex_wrap()
          .when(Boolean(info.source), (b) => b.child(badge(t, "t3-ctx-mcp-pv-source", info.source, { size: "md", ink: t.muted, mono: true })))
          .when(Boolean(info.displaySourcePath), (b) => b.child(tipped(view, t, "t3-ctx-mcp-pv-source-path", info.sourcePath,
            div().min_w(0).font_family(mono()).text_size(11).text_color(t.muted).child(info.displaySourcePath), { shrink: true }))))))
      .child(v_flex().gap(4)
        .child(sectionLabel("Controlled by"))
        .child(div().id("t3-ctx-mcp-pv-field").font_family(mono()).text_size(11).text_color(t.muted).child(info.controllingField))));

  return v_flex().id("t3-ctx-mcp-pv").size_full().min_h(0).bg(t.background)
    .on_mouse_down("left", (_e, c) => { view.browser?.listFocus?.focus(); c.stop_propagation(); })
    .child(header)
    .child(body);
}

export function renderContextTab(view, t, p, liveTerms, cx) {
  const profile = normalizeContextProfile(p.contextProfile), target = resolveContextTarget(view, p, profile, liveTerms);
  const wide = view.width >= CONTEXT_SPLIT_WIDTH, preview = view.browser?.state?.preview ?? null, node = preview ? view.browser.previewNode() : null;
  const body = () => v_flex().id("t3-project-context-body").flex_1().min_h(0).min_w(0).w_full().overflow_hidden();
  const pane = () => view.browser.renderPreviewPane(t, node, preview, cx);
  if (node && (preview.expanded || !wide)) return body().child(pane());

  const page = target.kind === "project" ? projectPage(view, t, p) : target.kind === "crew" ? crewPage(view, t, profile, target) : rolePage(view, t, p, profile, target);
  const notice = notices(view, t, p, target, liveTerms);
  // Keyed by whose it is, so each opens at its top.
  const detail = () => v_flex().id("t3-ctx-detail").size_full().min_h(0).min_w(0)
    .when(Boolean(notice), (el) => el.child(notice))
    .child(div().id(`t3-ctx-scroll-${domKey(target.activeTarget)}`).flex_1().min_h(0).min_w(0).w_full().overflow_y_scrollbar()
      .child(v_flex().id("t3-ctx-page").w_full().min_w(0).max_w(760).mx_auto().px(wide ? 12 : 0).pt(wide ? 20 : 14).pb(28).gap(20).children(page.filter(Boolean))));
  if (!wide) return body().child(targetPicker(view, t, target)).child(div().flex_1().min_h(0).w_full().child(detail()));

  const beside = Boolean(node) && view.width >= BESIDE_WIDTH;
  return body().child(h_flex().id("t3-ctx-split").size_full().min_h(0).min_w(0).items_stretch().overflow_hidden()
    .child(div().id("t3-ctx-rail").w(RAIL).flex_none().h_full().min_h(0).overflow_y_scrollbar().child(div().px(8).pt(12).pb(16).child(targetList(view, t, target))))
    .when(!node || beside, (el) => el.child(view.canvas(t, "t3-ctx-detail-pane").child(detail())))
    .when(Boolean(node), (el) => el.child(view.canvas(t, "t3-ctx-preview-pane").child(pane()))));
}
