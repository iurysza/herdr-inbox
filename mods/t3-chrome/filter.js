// Unified sidebar Filter, Grouping and Ordering popover in the brand bar, shared across Inbox, Spaces and Agents via t3.listsFilter.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Popover, Input, InputState, ScrollHandle } from "gpui-base";
import { agents, terminals, panes, spaces, machines, shared, setShared, checking, knownAgents, settings, props, run, closeOverlay, layout } from "herdr";
import { FILTER_CENTER, SETTINGS, t3Settings } from "./layout-settings.js";
import { FILTER_KEYS, escapeAction, typedChar, otherMode, rangeStep, matchProjects, filterNavOrder, submenuBlocksHover, submenuBlocksMove, submenuBlocksClick } from "./filter-mode.js";
import { projectMark } from "./project.js";
import { dormantProjects } from "./projects.js";
import { programIcon } from "./program.js";
import { glow, tip } from "./tip.js";
import { stop } from "./focus.js";
import { filterElements, withFixedSwitches } from "./ui-surface.js";
import { KEY } from "./store.js";
import { sidebarParts } from "./sidebar.js";
import { openMenu } from "./menu.js";
import { button, radiusOf, DISABLED } from "./button.js";
import { keycap } from "./palette.js";
import { alpha } from "./color.js";
import { modStatus, programOf, namer } from "./name.js";
import { choiceLabel, machineOf, machineChoices } from "./machine.js";
import { crewAgents, crewLabels, crewRuns, descendants, notNews, ownStatus, subAgents, treeStatus } from "./tree.js";
import { hoverRow, subOpened, subLeft } from "./submenu.js";
import { GROUPING_OPTIONS, ORDERING_OPTIONS, effectiveGrouping, groupingLabel, orderingLabel } from "./view-order.js";
import {
  FILTER_DAY, PROJECT_KEY_PREFIX, UPDATED_OPTIONS, formatIsoDate, parseDateRange, matchesUpdated, entryProgram,
  readListsFilter, writeListsFilter, clearListsFilter, effectiveListsFilter, chiefLabels,
  matchesAgentFilters, hasActiveListsFilters, activeListsFilterCount, projectLabels, projectFacts, inScope, visibleUpdatedOptions, visibleProjects,
  pickCrew, crewFilterRows, crewFilterLabel,
} from "./lists-filter.js";

const FILTER_ROW = 32;
const FILTER_MAX_H = 480;
// The last row ↑/↓ walk, while a filter is on.
const CLEAR = { id: "clear", kind: "clear", label: "Clear filters" };
// The center form's left column: Grouping, Sorting and the facets; the projects take the rest.
const CENTER_FACETS_W = 300;

// The grouping in effect in the list the sidebar shows: unless one is chosen, Inbox has none and Agents its old sort.
function groupingNow(filters, known) {
  const inbox = sidebarParts(layout()).stack?.active === "inbox";
  const fallback = inbox ? "none" : shared("agents.sort") === "grouped" ? "space" : "status";
  return effectiveGrouping(filters.grouping ?? fallback, known, fallback);
}

// All or Projects, kept across both forms and every copy (mods share one JS context), so flipping placement keeps it.
export const filterMode = () => globalThis.t3FilterMode === "projects" ? "projects" : "all";
export function setFilterMode(view, mode, cx) {
  globalThis.t3FilterMode = mode;
  view.filterAt = -1;
  view.filterKeys = false;
  view.subMenu = null;
  view.subAt = -1;
  view.subKeys = false;
  if (view.subState) subOpened(view.subState, null);
  view.customOpen = false;
  view.rangeFocused = false;
  (mode === "projects" ? view.projectSearch : view.titleInput)?.focus();
  cx.notify();
}
export const switchFilterMode = (view, cx) => setFilterMode(view, otherMode(filterMode()), cx);

const searchInput = (view) => filterMode() === "projects" ? view.projectSearch : view.titleInput;
const focusSearch = (view) => (searchInput(view) ?? view.filterFocus)?.focus();
// One press can reach the filter three ways (its key handler, its bound action, the mod: binding); the first acts.
function once(view, key) {
  const now = Date.now(), seen = (view.filterPressAt ??= {});
  if (now - (seen[key] ?? 0) < 60) return false;
  seen[key] = now;
  return true;
}
export function filterTab(view, cx, back = false) {
  if (!once(view, "tab")) return;
  if (!view.customOpen) return switchFilterMode(view, cx);
  const to = rangeStep(rangeStop(view) ?? "search", back);
  if (to === "search") { view.rangeFocused = false; focusSearch(view); } else focusRange(view, to);
  cx.notify();
}
export function filterClear(view, cx) {
  if (!once(view, "clear")) return;
  const dirty = hasActiveListsFilters(readListsFilter()) || Boolean(view.titleInput?.value?.()) || Boolean(view.projectSearch?.value?.());
  if (dirty) clearAllSidebarFilters(view, cx);
  focusSearch(view);
}
const closeSub = (view) => { view.subMenu = null; view.subAt = -1; view.subKeys = false; view.subOver = false; if (view.subState) subOpened(view.subState, null); };
// Where the keyboard is in the custom range: a field, a button, or null. An input can't be asked; its events keep rangeFocused.
const rangeStop = (view) => !view.customOpen ? null : ["cancel", "apply"].find((k) => view.rangeKeys[k].is_focused()) ?? (view.rangeFocused ? view.rangeAt : null);
function focusRange(view, at) {
  view.rangeAt = at;
  view.rangeFocused = at === "from" || at === "to";
  (at === "from" ? view.rangeFrom : at === "to" ? view.rangeTo : view.rangeKeys[at]).focus();
  const [scroll, index] = view.rangeScroll ?? [];
  scroll?.scroll_to_item(index);
}
// The range's fields go with it: the keyboard in one returns to the search box, or the arrows would reach nothing.
function closeRange(view) {
  const held = rangeStop(view) || view.rangeFocused;
  view.customOpen = false;
  view.customError = null;
  if (!held) return;
  view.rangeFocused = false;
  focusSearch(view);
}
// Escape pops one thing (filter-mode.js escapeAction); the search box keeps the keyboard until the filter closes.
export function filterEscape(view, cx, close) {
  if (!once(view, "escape")) return;
  const input = searchInput(view);
  const act = escapeAction({ subMenu: view.subMenu, customOpen: view.customOpen, query: input?.value?.() });
  if (act === "close") { close(); cx.notify(); return; }
  if (act === "submenu") closeSub(view);
  else if (act === "custom") closeRange(view);
  else { input.set_value(""); view.filterAt = -1; if (filterMode() === "all") writeListsFilter({ titleQuery: "" }); }
  focusSearch(view);
  cx.notify();
}
// A printable key pressed while the search box lost the keyboard (a click on the panel) goes into it.
function typeIntoSearch(view, e, cx) {
  const c = typedChar(e), input = searchInput(view);
  if (!c || !input) return false;
  closeSub(view);
  const next = input.value() + c;
  input.set_value(next);
  input.focus();
  input.set_selected_range({ start: next.length, end: next.length });
  view.filterAt = -1;
  if (filterMode() === "all") writeListsFilter({ titleQuery: next.trim() });
  cx.notify();
  return true;
}

const noMod = (e) => !e.modifiers?.control && !e.modifiers?.platform && !e.modifiers?.alt;
const ctrlOnly = (e) => Boolean(e.modifiers?.control) && !e.modifiers?.platform && !e.modifiers?.alt && !e.modifiers?.shift;
function navStep(e, at, n, allowVim = true) {
  if (!n) return -1;
  const down = e.key === "down" || (ctrlOnly(e) && (e.key === "j" || e.key === "n")) || (allowVim && noMod(e) && !e.modifiers?.shift && e.key === "j");
  const up = e.key === "up" || (ctrlOnly(e) && (e.key === "k" || e.key === "p")) || (allowVim && noMod(e) && !e.modifiers?.shift && e.key === "k");
  if (!down && !up) return -1;
  return down ? (at + 1) % n : (at <= 0 ? n : at) - 1;
}
const navRight = (e, allowVim = true) => (allowVim && (e.key === "right" || (noMod(e) && !e.modifiers?.shift && e.key === "l"))) || (ctrlOnly(e) && e.key === "l");
const navLeft = (e, allowVim = true) => (allowVim && (e.key === "left" || (noMod(e) && !e.modifiers?.shift && e.key === "h"))) || (ctrlOnly(e) && e.key === "h");

export function initSidebarFilter(view, cx) {
  view.filterScroll = ScrollHandle.new();
  view.projectScroll = ScrollHandle.new();
  view.filterFocus = cx.focus_handle();
  view.rangeKeys = { cancel: cx.focus_handle(), apply: cx.focus_handle() };
  view.rangeAt = null;
  if (!globalThis.t3FilterKeys) { globalThis.t3FilterKeys = true; cx.bind_keys(FILTER_KEYS); }
  view.filterOpen = false;
  view.filterToggleSeen = shared("t3.filterToggle") ?? 0;
  view.filterAt = -1;
  view.filterKeys = false;
  view.subMenu = null;
  view.subAt = -1;
  view.subKeys = false;
  view.subOver = false;
  view.subClickAt = 0;
  view.lastPointer = null;
  view.subState = {};
  view.subRows = {};
  view.customOpen = false;
  view.customError = null;
  view.titleFocused = false;
  view.projectSearching = false;
  view.rangeFocused = false;
  view.knownAgents = [];
  view.knownAgentsAt = 0;
  view.knownAgentsLoading = false;
  if (view.fs) view.fs.hold = () => Boolean(view.filterOpen && (view.filterFocus?.is_focused() || view.titleFocused || view.projectSearching || view.rangeFocused || rangeStop(view)));
  view.titleInput = InputState.new({ placeholder: "Search title, branch, space..." });
  view.titleInput.on("focus", (_e, cx) => { view.titleFocused = true; cx.notify(); });
  view.titleInput.on("blur", (_e, cx) => { view.titleFocused = false; cx.notify(); });
  view.titleInput.on("change", (_e, cx) => { view.filterAt = -1; writeListsFilter({ titleQuery: view.titleInput.value().trim() }); cx.notify(); });
  view.titleInput.set_value(readListsFilter().titleQuery ?? "");
  view.titleInput.on("submit", (_e, cx) => {
    view.filterHandledSubmitAt = Date.now();
    const model = sidebarFilterModel();
    const items = sidebarFilterItems(view, model);
    if (view.subMenu && view.subKeys && view.subAt >= 0) {
      const knownMachines = model.known ?? [""];
      const opts = view.subMenu === "grouping" ? GROUPING_OPTIONS.filter((o) => o.id !== "machine" || knownMachines.length > 1) : ORDERING_OPTIONS;
      const opt = opts[view.subAt];
      if (opt && view.subMenu === "grouping") pickSidebarGrouping(view, opt.id, cx, groupingNow(model.filters, knownMachines));
      else if (opt) pickSidebarOrdering(view, opt.id, cx);
      return;
    }
    const item = view.filterAt >= 0 ? items[view.filterAt] : null;
    if (item?.kind === "submenu") {
      const knownMachines = model.known ?? [""];
      const opts = item.value === "grouping"
        ? GROUPING_OPTIONS.filter((o) => o.id !== "machine" || knownMachines.length > 1)
        : ORDERING_OPTIONS;
      const curId = item.value === "grouping"
        ? groupingNow(model.filters, knownMachines)
        : (model.filters.ordering ?? "priority");
      const hit = opts.findIndex((o) => o.id === curId);
      view.subMenu = item.value;
      view.subAt = hit >= 0 ? hit : 0;
      view.subKeys = true;
      if (view.subState) subOpened(view.subState, item.value, null, "right");
      cx.notify();
    } else if (item) {
      activateSidebarFilterItem(view, item, cx);
    }
  });
  view.projectSearch = InputState.new({ placeholder: "Find a project" });
  view.projectSearch.on("focus", (_e, cx) => { view.projectSearching = true; cx.notify(); });
  view.projectSearch.on("blur", (_e, cx) => { view.projectSearching = false; cx.notify(); });
  view.projectSearch.on("change", (_e, cx) => { view.filterAt = -1; cx.notify(); });
  view.projectSearch.on("submit", (_e, cx) => {
    view.filterHandledSubmitAt = Date.now();
    const items = sidebarFilterItems(view, sidebarFilterModel());
    const item = view.filterAt >= 0 ? items[view.filterAt] : items.find((x) => x.kind === "project");
    if (item) activateSidebarFilterItem(view, item, cx);
  });
  const rangeField = (at) => {
    const input = InputState.new({ placeholder: "YYYY-MM-DD" });
    input.on("focus", (_e, cx) => { view.rangeFocused = true; view.rangeAt = at; cx.notify(); });
    // From one field to the other, this may come after the other's focus.
    input.on("blur", (_e, cx) => { if (view.rangeAt === at) view.rangeFocused = false; cx.notify(); });
    input.on("change", (_e, cx) => { if (view.customError) { view.customError = null; cx.notify(); } });
    input.on("submit", (_e, cx) => applySidebarCustomRange(view, cx));
    return input;
  };
  view.rangeFrom = rangeField("from");
  view.rangeTo = rangeField("to");
  refreshSidebarKnownAgents(view, cx);
}

export function closeSidebarFilter(view) {
  if (view.subState) subLeft(view.subState);
  view.filterScroll?.release();
  view.filterScroll = null;
  view.projectScroll?.release();
  view.projectScroll = null;
}

export function toggleSidebarFilter(view, cx, { deferFocus = false } = {}) {
  view.filterOpen = !view.filterOpen;
  if (view.subState) subLeft(view.subState);
  view.subState = {};
  if (view.filterOpen) {
    view.filterAt = -1;
    view.filterKeys = false;
    view.subMenu = null;
    view.subAt = -1;
    view.subKeys = false;
    view.titleInput?.set_value(readListsFilter().titleQuery ?? "");
    view.projectSearch?.set_value("");
    if (cx) refreshSidebarKnownAgents(view, cx);
    const focusSearch = () => { if (view.filterOpen && !view.titleFocused && !view.projectSearching) ((filterMode() === "projects" ? view.projectSearch : view.titleInput) ?? view.filterFocus)?.focus(); };
    if (deferFocus) cx?.timer?.after(0, focusSearch);
    else focusSearch();
    cx?.timer?.after(50, focusSearch);
  } else {
    view.subMenu = null;
    view.subAt = -1;
    view.subKeys = false;
    view.customOpen = false;
    view.customError = null;
    view.rangeFocused = false;
  }
  if (!deferFocus) cx?.notify();
}

function sidebarKnownMachines(linked, ags, sp) {
  const withSpaces = [...ags, ...sp.filter((s) => s.machine).map((s) => ({ address: `${s.machine}/` }))];
  return machineChoices(linked, withSpaces);
}

function sidebarEntries(sp, ps, now) {
  const runs = agents(), all = terminals(), pins = shared(KEY.pins) ?? [];
  const homeSpace = shared(KEY.home);
  const pinSet = new Set(Array.isArray(pins) ? pins : []);
  const nested = new Set(runs.flatMap((a) => descendants(all, a.address).map((k) => k.address)));
  // Crew alone lists every crew there is, each on its own, not under who it works for.
  const topRuns = readListsFilter().crew === "only" ? crewAgents(runs, all) : runs.filter((a) => pinSet.has(a.address) || !nested.has(a.address));
  const modPanes = new Map();
  for (const p of ps) if (p.mod) { const xs = modPanes.get(p.tab); if (xs) xs.push(p); else modPanes.set(p.tab, [p]); }
  const modCards = sp.filter((s) => s.id !== homeSpace).flatMap((s) => (s.tabs ?? []).flatMap((c) =>
    (modPanes.get(c.id) ?? []).filter((x) => programOf(x)?.inbox).map((p) => ({
      ...p, address: `pane:${p.pane}`, status: modStatus(p) ?? "idle",
      space: s.id, space_name: s.name, program: { name: p.title, ...programOf(p) },
    }))));
  const byAddress = new Map(all.map((k) => [k.address, k]));
  const paneById = new Map(ps.map((p) => [p.pane, p]));
  const spMachine = new Map(sp.map((s) => [s.id, s.machine ?? ""]));
  const tabChanged = new Map(sp.flatMap((s) => (s.tabs ?? []).map((c) => [c.id, c.changed_at || 0])));
  const under = subAgents(runs, all);
  const nameOf = namer({ terminals: all, spaces: sp });
  return [...topRuns, ...modCards].map((a) => {
    const isMod = Boolean(/** @type {any} */ (a).mod);
    const kids = isMod ? [] : under(a.address);
    const own = isMod ? a.status : ownStatus(a.status, a.address, all);
    const st = isMod ? a.status : treeStatus(own, kids);
    const term = byAddress.get(a.address);
    const visibleSt = st === "done" && !isMod && notNews(term, own, kids) ? "idle" : st;
    const program = entryProgram(a);
    const changed = tabChanged.get(a.tab) || 0;
    const statusMs = term?.status_ms || 0;
    const created = term?.created_ms || 0;
    const activityAt = st === "working"
      ? Math.max(statusMs, changed, created) || now
      : (changed || statusMs || created || 0);
    return {
      a,
      address: a.address,
      title: nameOf(a),
      branch: paneById.get(a.pane)?.branch ?? "",
      space: a.space,
      spaceName: a.space_name ?? "",
      machine: isMod ? (spMachine.get(a.space) ?? "") : machineOf(a.address),
      program,
      programKey: program.key,
      notSeen: visibleSt === "blocked" || visibleSt === "done",
      activityAt,
      ...projectLabels(term),
      ...crewLabels(term),
    };
  });
}

function agentChoices(known, entries) {
  const byKey = new Map();
  for (const p of Array.isArray(known) ? known : []) {
    if (!p?.key || p.installed === false) continue;
    byKey.set(p.key, { key: p.key, name: p.name || p.key, icon: p.icon ?? null, tint: Boolean(p.tint) });
  }
  for (const entry of entries) {
    if (!entry.program?.key || byKey.has(entry.program.key)) continue;
    byKey.set(entry.program.key, entry.program);
  }
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

function refreshSidebarKnownAgents(view, cx) {
  if (checking() || typeof knownAgents !== "function" || view.knownAgentsLoading || Date.now() - (view.knownAgentsAt ?? 0) < 60000) return;
  view.knownAgentsLoading = true;
  cx.spawn(async (cx) => {
    try {
      const list = await knownAgents().catch(() => null);
      if (Array.isArray(list)) {
        view.knownAgents = list;
        view.knownAgentsAt = Date.now();
        cx.notify();
      }
    } finally {
      view.knownAgentsLoading = false;
    }
  });
}

function projectChoices({ sp, ps, homeId, savedProjects, reportedMachines, machine }) {
  const open = sp
    .filter((s) => s.id !== homeId && (!machine.length || machine.includes(s.machine ?? "")))
    .map((s) => ({ id: s.id, kind: "project", name: s.name || s.id, machine: s.machine ?? "", spaceId: s.id, dormant: false }));
  const dormant = dormantProjects(sp, ps, homeId, savedProjects, reportedMachines)
    .filter((p) => !machine.length || machine.includes(p.machine ?? ""))
    .map((p) => ({ id: `${PROJECT_KEY_PREFIX}${p.machine ?? ""}\0${p.folder}`, kind: "project", name: p.name, machine: p.machine ?? "", spaceId: null, dormant: true }));
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id.localeCompare(b.id);
  return [...open, ...dormant].sort(byName);
}

export function sidebarFilterModel() {
  const now = Date.now();
  const sp = spaces(), ps = panes(), ags = agents(), reportedMachines = machines();
  const known = sidebarKnownMachines(reportedMachines, ags, sp);
  const entries = sidebarEntries(sp, ps, now);
  const filters = { ...effectiveListsFilter(readListsFilter(), known, sp), ...projectFacts(entries) };
  return { now, sp, ps, known, reportedMachines, entries, filters };
}

function sidebarFilterSections(view, { now, sp, ps, known, reportedMachines, entries, filters }) {
  const count = (omit, pred) => entries.filter((e) => matchesAgentFilters(e, filters, now, omit) && pred(e)).length;
  const homeId = shared(KEY.home);
  const savedProjects = shared(KEY.projects) ?? [];
  const selectedMachines = filters.machine;

  /** @type {any[]} */ const quick = [];
  const notSeenCount = count("notSeen", (e) => e.notSeen);
  if (notSeenCount > 0 || filters.notSeen) {
    quick.push({ id: "not-seen", kind: "notSeen", label: "Not seen", rowCount: notSeenCount, checked: Boolean(filters.notSeen) });
  }
  const leadCount = count("lead", (e) => e.lead);
  if (leadCount > 0 || filters.leadsOnly) {
    quick.push({ id: "leads-only", kind: "leadsOnly", label: "Leads only", rowCount: leadCount, checked: Boolean(filters.leadsOnly) });
  }
  const projectCount = count("project", (e) => Boolean(e.projectSlug));
  if (projectCount > 0 || filters.projectsOnly) {
    quick.push({ id: "projects-only", kind: "projectsOnly", label: "Projects only", rowCount: projectCount, checked: Boolean(filters.projectsOnly) });
  }
  quick.push(...crewFilterRows(crewRuns(agents(), terminals()), filters));
  // The Chief sits outside the rows the other filters count: hiding it takes its slot and rule away.
  if (filters.hideChief || terminals().some((k) => k.state === "live" && chiefLabels(k))) {
    quick.push({ id: "hide-chief", kind: "hideChief", label: "Hide Chief", rowCount: null, checked: Boolean(filters.hideChief) });
  }

  /** @type {any[]} */ const updated = [];
  const updatedCounts = Object.fromEntries(UPDATED_OPTIONS.filter((o) => o.id !== "custom").map((o) => [o.id, count("updated", (e) => matchesUpdated(e.activityAt, o.id, null, now))]));
  for (const opt of visibleUpdatedOptions(UPDATED_OPTIONS, updatedCounts, filters.updated)) {
    const isCustom = opt.id === "custom";
    const checked = filters.updated === opt.id;
    if (isCustom) {
      if (entries.length > 0 || checked || view.customOpen) {
        const label = checked && filters.customRange ? `${filters.customRange.fromText} – ${filters.customRange.toText}` : opt.label;
        const rowCount = checked && filters.customRange ? count("updated", (e) => matchesUpdated(e.activityAt, "custom", filters.customRange, now)) : null;
        updated.push({ id: `updated-${opt.id}`, kind: "updated", value: opt.id, label, rowCount, checked });
      }
      continue;
    }
    updated.push({ id: `updated-${opt.id}`, kind: "updated", value: opt.id, label: opt.label, rowCount: updatedCounts[opt.id], checked });
  }

  const agentRows = agentChoices(view.knownAgents, entries).flatMap((p) => {
    const checked = filters.agentFilter.includes(p.key);
    const rowCount = count("agent", (e) => e.programKey === p.key);
    return rowCount > 0 || checked ? [{ id: `agent-${p.key}`, kind: "agent", value: p.key, program: p, label: p.name, rowCount, checked }] : [];
  });

  const machineRows = known.length > 1 ? known.map((c) => {
    const checked = selectedMachines.includes(c);
    const rowCount = count("machine", (e) => e.machine === c);
    return { id: `machine-${c}`, kind: "machine", machine: c, label: choiceLabel(c), rowCount, checked };
  }) : [];

  const allProjects = visibleProjects(projectChoices({ sp, ps, homeId, savedProjects, reportedMachines, machine: selectedMachines }).map((p) => {
    const checked = filters.scope.includes(p.id);
    const n = p.spaceId ? count("scope", (e) => inScope(e.space, e.projectSlug, [p.spaceId], filters.spaceSlugs)) : 0;
    return { ...p, label: p.name, rowCount: n > 0 ? n : null, checked };
  }));
  const projects = filterMode() === "projects" ? matchProjects(allProjects, view.projectSearch?.value?.()) : allProjects;
  const showProjects = allProjects.length > 0;

  return { quick, updated, agentRows, machineRows, projects, showProjects };
}

export function sidebarFilterItems(view, model) {
  const rows = filterNavOrder(filterMode(), sidebarFilterSections(view, model));
  return hasActiveListsFilters(model.filters) ? [...rows, CLEAR] : rows;
}

/** The filter for herdr-ctl (ui-surface.js): every switch the open filter lists, and the title search. Left alone while it is open. */
export function sidebarFilterElements(view) {
  const model = sidebarFilterModel();
  const busy = view.filterOpen || shared(FILTER_CENTER) ? "the filter is open" : undefined;
  return { elements: [
    { key: "title", role: "textbox", label: "Search titles", value: model.filters.titleQuery ?? "",
      fill: (text) => { view.titleInput.set_value(text); writeListsFilter({ titleQuery: text }); } },
    ...filterElements(withFixedSwitches((filters) => filterNavOrder("all", sidebarFilterSections(view, { ...model, filters })), model.filters), (item, cx) => activateSidebarFilterItem(view, item, cx)),
  ].map((el) => ({ ...el, busy })) };
}

export function pickSidebarGrouping(view, value, cx, current) {
  const next = current === value ? "none" : value;
  writeListsFilter({ grouping: next });
  if (next === "space") setShared("agents.sort", "grouped");
  else if (next === "status") setShared("agents.sort", "priority");
  view.subMenu = null;
  view.subAt = -1;
  view.subKeys = false;
  if (view.subState) subOpened(view.subState, null);
  cx.notify();
}

export function pickSidebarOrdering(view, value, cx) {
  writeListsFilter({ ordering: value });
  view.subMenu = null;
  view.subAt = -1;
  view.subKeys = false;
  if (view.subState) subOpened(view.subState, null);
  cx.notify();
}

export function applySidebarCustomRange(view, cx) {
  const parsed = parseDateRange(view.rangeFrom.value(), view.rangeTo.value());
  if (!parsed) {
    view.customError = "Use YYYY-MM-DD with From on or before To.";
    cx.notify();
    return;
  }
  closeRange(view);
  writeListsFilter({ updated: "custom", customRange: parsed });
  cx.notify();
}

export function clearAllSidebarFilters(view, cx) {
  view.filterAt = -1;
  view.titleInput?.set_value("");
  view.projectSearch?.set_value("");
  closeRange(view);
  clearListsFilter();
  cx.notify();
}

export function activateSidebarFilterItem(view, item, cx) {
  if (!item) return;
  applyFilterItem(view, item, cx);
  // Rows come and go with the counts: the keys' highlight stays on the row they toggled.
  if (view.filterKeys && view.filterAt >= 0) view.filterAt = sidebarFilterItems(view, sidebarFilterModel()).findIndex((x) => x.id === item.id);
}

function applyFilterItem(view, item, cx) {
  if (item.kind === "clear") return clearAllSidebarFilters(view, cx);
  if (item.kind === "submenu") {
    view.subMenu = view.subMenu === item.value ? null : item.value;
    view.subAt = view.subMenu ? 0 : -1;
    view.subKeys = Boolean(view.subMenu);
    cx.notify();
    return;
  }
  const cur = readListsFilter();
  if (item.kind === "notSeen") {
    writeListsFilter({ notSeen: !cur.notSeen });
    cx.notify();
    return;
  }
  if (item.kind === "leadsOnly") {
    writeListsFilter({ leadsOnly: !cur.leadsOnly });
    cx.notify();
    return;
  }
  if (item.kind === "projectsOnly") {
    writeListsFilter({ projectsOnly: !cur.projectsOnly });
    cx.notify();
    return;
  }
  if (item.kind === "hideChief") {
    writeListsFilter({ hideChief: !cur.hideChief });
    cx.notify();
    return;
  }
  if (item.kind === "crew" || item.kind === "crewKind") {
    writeListsFilter(pickCrew(cur, item));
    cx.notify();
    return;
  }
  if (item.kind === "updated") {
    if (item.value === "custom") {
      if (view.customOpen) closeRange(view);
      else {
        view.customOpen = true;
        view.customError = null;
        const now = Date.now();
        view.rangeFrom.set_value(cur.customRange?.fromText ?? formatIsoDate(now - 7 * FILTER_DAY));
        view.rangeTo.set_value(cur.customRange?.toText ?? formatIsoDate(now));
        // Opened by keys, they go into it, and it's scrolled to once drawn: its row is often the last one showing.
        if (view.filterKeys) {
          view.rangeScroll = null;
          focusRange(view, "from");
          cx.timer?.after(50, (cx) => { const at = rangeStop(view); if (at) { focusRange(view, at); cx.notify(); } });
        }
      }
      cx.notify();
      return;
    }
    closeRange(view);
    writeListsFilter({ updated: cur.updated === item.value ? null : item.value });
    cx.notify();
    return;
  }
  if (item.kind === "agent") {
    const next = cur.agentFilter.includes(item.value)
      ? cur.agentFilter.filter((k) => k !== item.value)
      : [...cur.agentFilter, item.value];
    writeListsFilter({ agentFilter: next });
    cx.notify();
    return;
  }
  if (item.kind === "machine") {
    const next = cur.machine.includes(item.machine)
      ? cur.machine.filter((m) => m !== item.machine)
      : [...cur.machine, item.machine];
    writeListsFilter({ machine: next });
    cx.notify();
    return;
  }
  if (item.kind === "project") {
    const next = cur.scope.includes(item.id)
      ? cur.scope.filter((id) => id !== item.id)
      : [...cur.scope, item.id];
    writeListsFilter({ scope: next });
    cx.notify();
  }
}

function filterSummary(filters, sp, agentsList) {
  const parts = [];
  if (filters.titleQuery) parts.push(`"${filters.titleQuery}"`);
  if (filters.notSeen) parts.push("Not seen");
  if (filters.leadsOnly) parts.push("Leads only");
  if (filters.projectsOnly) parts.push("Projects only");
  if (filters.hideChief) parts.push("Chief hidden");
  if (filters.crew) parts.push(crewFilterLabel(filters));
  if (filters.updated) {
    if (filters.updated === "custom" && filters.customRange) parts.push(`${filters.customRange.fromText}..${filters.customRange.toText}`);
    else parts.push(UPDATED_OPTIONS.find((o) => o.id === filters.updated)?.label ?? filters.updated);
  }
  if (filters.agentFilter.length) {
    const names = new Map(agentsList.map((a) => [a.key, a.name]));
    parts.push(...filters.agentFilter.map((k) => names.get(k) ?? k));
  }
  if (filters.machine.length) parts.push(`on ${filters.machine.map(choiceLabel).join(", ")}`);
  if (filters.scope.length) {
    const names = new Map(sp.map((s) => [s.id, s.name]));
    parts.push(...filters.scope.map((id) => names.get(id) ?? (id.startsWith(PROJECT_KEY_PREFIX) ? id.split("\0").pop() : id)));
  }
  return parts.length ? `Filter: ${parts.join(", ")}` : "Filter";
}

export function sidebarFilterTrigger(view, t, { cx = null } = /** @type {{ inbox?: boolean, cx?: any }} */ ({})) {
  const toggleAt = shared("t3.filterToggle") ?? 0;
  if (toggleAt && toggleAt !== (view.filterToggleSeen ?? 0)) {
    view.filterToggleSeen = toggleAt;
    toggleSidebarFilter(view, cx, { deferFocus: true });
  }
  const model = sidebarFilterModel();
  const { sp, ps, filters, entries } = model;
  const avatar = (id, name, size) => projectMark("mods/t3-chrome", sp.find((s) => s.id === id) ?? { name: name ?? "" }, size, t, ps);
  const scopedItems = filters.scope.map((id) => {
    const live = sp.find((s) => s.id === id);
    if (live) return { id, name: live.name || id };
    const raw = id.startsWith(PROJECT_KEY_PREFIX) ? id.slice(PROJECT_KEY_PREFIX.length) : id;
    const folder = raw.includes("\0") ? raw.slice(raw.indexOf("\0") + 1) : raw;
    const name = folder.replace(/\/+$/, "").split("/").pop() || id;
    return { id, name };
  });
  const agentsList = agentChoices(view.knownAgents, entries);
  const active = hasActiveListsFilters(filters);
  const countTotal = activeListsFilterCount(filters);
  const onlySpaces = active && scopedItems.length > 0 && countTotal === scopedItems.length;
  const onlyMachine = active && filters.machine.length === 1 && countTotal === 1;
  const hasCountBadge = active && !onlySpaces && !onlyMachine;
  const summary = filterSummary(filters, sp, agentsList);
  const triggerSize = hasCountBadge ? "compact" : "sm";
  const multiSpaces = onlySpaces && scopedItems.length > 1;
  const shownSpaces = multiSpaces ? scopedItems.slice(0, scopedItems.length <= 4 ? scopedItems.length : 3) : [];
  const extraSpaces = multiSpaces ? scopedItems.length - shownSpaces.length : 0;
  const filterW = hasCountBadge ? 42
    : multiSpaces ? 10 + shownSpaces.length * 14 + Math.max(0, shownSpaces.length - 1) * 2 + (extraSpaces > 0 ? 20 : 0)
      : 28;

  const triggerBtn = stop(view, t, "sidebar-filter", button(t, "sidebar-filter", {
    size: triggerSize,
    wide: multiSpaces,
    hot: view.hot === "sidebar-filter",
    on: view.filterOpen,
    label: summary,
    ...(onlyMachine ? { color: t.accent } : {}),
    ...(hasCountBadge ? { text: String(countTotal), color: t.accent } : {}),
    icon: onlySpaces ? undefined : onlyMachine ? (filters.machine[0] === "" ? "mods/t3-chrome/icons/monitor.svg" : "mods/t3-chrome/icons/server.svg") : "mods/t3-chrome/icons/list-filter.svg",
  }).flex_none().when(multiSpaces, (el) => el.px(5)).on_hover(glow(view, "sidebar-filter"))
    .when(onlySpaces, (el) => el.child(multiSpaces
      ? h_flex().id("sidebar-filter-spaces").gap(2).items_center()
        .children(shownSpaces.map((s) => avatar(s.id, s.name, 14)))
        .when(extraSpaces > 0, (row) => row.child(div().id("sidebar-filter-spaces-more").flex_none().pl(1).text_size(11).font_medium().text_color(t.muted).child(`+${extraSpaces}`)))
      : avatar(scopedItems[0].id, scopedItems[0].name, 16))), radiusOf(triggerSize));

  const popover = Popover.new("sidebar-filter-menu").anchor("top_left").open(Boolean(view.filterOpen))
    .when(Boolean(view.filterFocus), (el) => el.track_focus(view.filterFocus))
    .on_open_change((open, cx) => {
      // Placed in the center, the button opens that instead (t3-tabs.filter); the popover stays shut.
      if (open && t3Settings().filterPlacement === "center") { view.filterOpen = false; run("t3-tabs.filter"); cx.notify(); return; }
      view.filterOpen = open;
      if (view.subState) subLeft(view.subState);
      view.subState = {};
      if (open) {
        view.filterAt = -1;
        view.filterKeys = false;
        view.subMenu = null;
        view.subAt = -1;
        view.subKeys = false;
        view.titleInput?.set_value(readListsFilter().titleQuery ?? "");
        view.projectSearch?.set_value("");
        refreshSidebarKnownAgents(view, cx);
        ((filterMode() === "projects" ? view.projectSearch : view.titleInput) ?? view.filterFocus)?.focus();
      } else {
        view.subMenu = null;
        view.subAt = -1;
        view.subKeys = false;
        view.customOpen = false;
        view.customError = null;
        view.rangeFocused = false;
      }
      cx.notify();
    })
    .trigger(triggerBtn)
    .when(Boolean(view.filterOpen && view.titleInput), (el) => el.content(filterBody(view, t, model, { form: "popover" })));

  return { filters, filterW, trigger: tip(view, t, "sidebar-filter", summary, popover, { action: "t3-tabs.filter", off: Boolean(view.filterOpen), below: true }) };
}

// The filter's body, one for both forms: "popover" hangs under the brand bar's button, "center" is the popup t3-tabs opens
// (filterPlacement). Same rows, keys and modes; the center form lays All out in two columns and gives Projects the whole list.
export function filterBody(view, t, model, { form = "popover" } = {}) {
  const { sp, ps, filters } = model, center = form === "center", mode = filterMode(), projectsMode = mode === "projects";
  const active = hasActiveListsFilters(filters);
  const avatar = (id, name, size) => projectMark("mods/t3-chrome", sp.find((s) => s.id === id) ?? { name: name ?? "" }, size, t, ps);
  const close = () => { if (center) closeOverlay(props().overlay); else { view.filterOpen = false; view.rangeFocused = false; } };
  const { quick, updated, agentRows, machineRows, projects, showProjects } = sidebarFilterSections(view, model);
  const knownMachines = model.known ?? [""];
  const groupingOptions = GROUPING_OPTIONS.filter((o) => o.id !== "machine" || knownMachines.length > 1);
  const activeGrouping = groupingNow(filters, knownMachines);
  const activeOrdering = filters.ordering ?? "priority";
  const subOptions = view.subMenu === "grouping" ? groupingOptions : view.subMenu === "ordering" ? ORDERING_OPTIONS : [];
  const subIconPath = (icon) => icon === "folder" ? "mods/t3-chrome/icons/folder.svg"
    : icon === "clock" ? "mods/t3-chrome/icons/clock.svg"
    : icon === "server" ? "mods/t3-chrome/icons/server.svg"
    : icon === "arrow-up-wide-narrow" ? "mods/t3-chrome/icons/arrow-up-wide-narrow.svg"
    : "mods/t3-chrome/icons/circle-dashed.svg";

  const navItems = [];
  // Each walked row's scroller and its place in it, so ↑/↓ keep it in view; center All has two.
  const scrollIndices = new Map();

  const subState = (view.subState ??= {});
  const openSub = (kind, rowBounds, cx) => {
    if (!kind) {
      if (view.subMenu != null || subState.open != null) {
        view.subMenu = null;
        view.subAt = -1;
        view.subKeys = false;
        view.subOver = false;
        subOpened(subState, null);
        cx.notify();
      }
      return;
    }
    const z = Number(settings()?.zoom) || 1;
    const count = kind === "grouping" ? groupingOptions.length : ORDERING_OPTIONS.length;
    const sub = rowBounds ? { x: rowBounds.x + rowBounds.width, y: rowBounds.y - 4 * z, width: 204 * z, height: (count * FILTER_ROW + 8) * z } : null;
    subOpened(subState, kind, sub, "right");
    if (view.subMenu !== kind || view.subKeys) {
      view.subMenu = kind;
      view.subAt = -1;
      view.subKeys = false;
      view.subOver = false;
      cx.notify();
    }
  };

  const sectionHeader = (text, inProjects = false) => div().px(10).pt(6).pb(4).flex_none().text_size(12).font_medium().text_color(t.dim)
    .on_mouse_move((e, cx) => {
      if (e?.position) view.lastPointer = e.position;
      if (submenuBlocksMove({ center, inProjects, subMenu: view.subMenu, subOver: view.subOver, pos: e?.position, subBox: subState.sub })) return;
      if (view.subMenu) hoverRow(subState, null, e, cx, openSub);
    })
    .child(text);
  const divider = () => div().h(1).my(4).flex_none().bg(t.border);

  const displayRow = (kind, label, valueLabel) => {
    const idx = navItems.length;
    const item = { id: kind, kind: "submenu", value: kind, label };
    navItems.push(item);
    const open = view.subMenu === kind;
    const lit = view.filterAt === idx || open;
    const keyRing = view.filterAt === idx && view.filterKeys && !view.subKeys && !rangeStop(view);
    return h_flex().id(`sidebar-filter-${kind}`).h(FILTER_ROW).mx(4).px(8).gap(8).flex_none().items_center().rounded(6).cursor_pointer()
      .when(lit && !keyRing, (r) => r.bg(t.selected))
      .when(keyRing, (r) => r.bg(t.selected).border(2).border_color(t.accent).px(6))
      .on_hover((over, cx) => {
        if (over) {
          if (view.filterAt !== idx || view.filterKeys) {
            view.filterAt = idx;
            view.filterKeys = false;
            cx.notify();
          }
        } else if (view.filterAt === idx && !view.filterKeys) {
          view.filterAt = -1;
          cx.notify();
        }
      })
      .on_mouse_move((e, cx) => {
        (view.subRows ??= {})[kind] = e.bounds;
        hoverRow(subState, kind, e, cx, openSub);
      })
      .role("button").accessibility_label(`${label}: ${valueLabel}`).when(keyRing, (r) => r.aria_active_descendant())
      .on_click((_e, cx) => {
        cx.stop_propagation();
        openSub(kind, view.subRows?.[kind], cx);
      })
      .child(div().flex_1().min_w(0).truncate().text_color(lit ? t.foreground : alpha(t.foreground, "e6")).child(label))
      .child(div().flex_none().text_size(13).text_color(t.dim).child(valueLabel))
      .child(svg("mods/t3-chrome/icons/chevron-right.svg").size(14).flex_none().text_color(t.dim));
  };

  const displayHeader = projectsMode ? null : v_flex().id("sidebar-filter-display").flex_none()
    .child(displayRow("grouping", "Grouping", groupingLabel(activeGrouping)))
    .child(displayRow("ordering", "Sorting", orderingLabel(activeOrdering)))
    .child(divider());

  const filterRow = (item, { iconEl, label, rowCount = null, checked = false, medium = false, also = null, inProjects = false }) => {
    const idx = navItems.length;
    navItems.push(item);
    scrollIndices.set(idx, at());
    const hoverBlocked = submenuBlocksHover({ center, inProjects, subMenu: view.subMenu, subOver: view.subOver });
    const lit = view.filterAt === idx && !hoverBlocked;
    const keyRing = lit && view.filterKeys && !rangeStop(view);
    const el = h_flex().id(`sidebar-filter-${item.id}`).h(FILTER_ROW).mx(4).px(8).gap(10).flex_none().items_center().rounded(6).cursor_pointer()
      .when(lit && !keyRing, (r) => r.bg(t.selected))
      .when(keyRing, (r) => r.bg(t.selected).border(2).border_color(t.accent).px(6))
      .on_hover((over, cx) => {
        if (over) {
          if (submenuBlocksHover({ center, inProjects, subMenu: view.subMenu, subOver: view.subOver })) return;
          if (view.filterAt !== idx || view.filterKeys) {
            view.filterAt = idx;
            view.filterKeys = false;
            cx.notify();
          }
        } else if (view.filterAt === idx && !view.filterKeys) {
          view.filterAt = -1;
          cx.notify();
        }
      })
      .on_mouse_move((e, cx) => {
        if (e?.position) view.lastPointer = e.position;
        if (submenuBlocksMove({ center, inProjects, subMenu: view.subMenu, subOver: view.subOver, pos: e?.position, subBox: subState.sub })) return;
        if (view.subMenu) hoverRow(subState, null, e, cx, openSub);
      })
      .on_mouse_down("left", (e) => { if (e?.position) view.lastPointer = e.position; })
      .role("button").accessibility_label(label).aria_selected(checked).when(keyRing, (r) => r.aria_active_descendant())
      .on_click((_e, cx) => {
        if (submenuBlocksClick({ center, inProjects, subMenu: view.subMenu, subOver: view.subOver, subClickAt: view.subClickAt, now: Date.now(), pos: view.lastPointer, subBox: subState.sub })) return;
        cx.stop_propagation(); subOpened(subState, null); view.subMenu = null; view.subOver = false; activateSidebarFilterItem(view, item, cx);
      })
      .child(h_flex().size(16).flex_none().items_center().justify_center().child(iconEl))
      .child(div().flex_1().min_w(0).truncate().when(medium || checked, (l) => l.font_medium()).text_color(checked || lit ? t.foreground : alpha(t.foreground, "e6")).child(label))
      .when(rowCount !== null, (r) => r.child(div().flex_none().text_size(12).text_color(t.dim).child(String(rowCount))))
      .child(h_flex().w(14).flex_none().items_center().justify_end()
        .when(checked, (c) => c.child(svg("mods/t3-chrome/icons/check.svg").size(14).text_color(t.foreground))));
    return also ? also(el) : el;
  };

  const input = projectsMode ? view.projectSearch : view.titleInput;
  const query = projectsMode ? (view.projectSearch?.value?.() ?? "") : filters.titleQuery;
  const focusedInput = projectsMode ? view.projectSearching : view.titleFocused;
  const placeTo = center ? "sidebar" : "center", placeLabel = center ? "Open filter in sidebar" : "Open filter in center";
  const titleBox = h_flex().id("sidebar-filter-title-header").flex_none().pt(6).pb(2).gap(4).pr(4)
    .child(h_flex().id("sidebar-filter-title-box").ml(4).flex_1().min_w(0).h(34).px(10).gap(8).items_center().rounded(8)
      .border_1().border_color(focusedInput ? alpha(t.accent, "99") : t.border).bg(focusedInput ? alpha(t.foreground, "08") : t.popover)
      .on_mouse_move((e, cx) => { if (view.subMenu) hoverRow(subState, null, e, cx, openSub); })
      .on_mouse_down("left", (_e, cx) => { subOpened(subState, null); view.subMenu = null; input?.focus(); cx.stop_propagation(); })
      .child(svg("mods/t3-chrome/icons/search.svg").size(16).flex_none().text_color(t.dim))
      .child(Input.new(input).id(projectsMode ? "sidebar-filter-project-input" : "sidebar-filter-title-input").flex_1().min_w(0).h_full().text_size(14).text_color(t.foreground)
        .accessibility_label(projectsMode ? "Find a project" : "Filter by title"))
      .when(Boolean(query), (el) => el.child(button(t, "sidebar-filter-title-clear", { size: "micro", icon: "mods/t3-chrome/icons/x.svg", label: projectsMode ? "Clear project search" : "Clear title filter", surface: "card", hot: view.hot === "sidebar-filter-title-clear" })
        .mr(-4).on_hover(glow(view, "sidebar-filter-title-clear")).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { input?.set_value(""); if (!projectsMode) writeListsFilter({ titleQuery: "" }); cx.notify(); }))))
    .child(tip(view, t, "sidebar-filter-place", placeLabel, button(t, "sidebar-filter-place", { size: "sm", icon: center ? "mods/t3-chrome/icons/minimize-2.svg" : "mods/t3-chrome/icons/maximize-2.svg", label: placeLabel, surface: "card", hot: view.hot === "sidebar-filter-place" })
      .flex_none().on_hover(glow(view, "sidebar-filter-place")).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); setShared(SETTINGS, { ...shared(SETTINGS), filterPlacement: placeTo }); close(); cx.notify(); run("t3-tabs.filter"); }), { below: true }));

  const modeTab = (id, label) => button(t, `sidebar-filter-mode-${id}`, { size: "xs", text: label, surface: "card", on: mode === id, hot: view.hot === `sidebar-filter-mode-${id}` })
    .on_hover(glow(view, `sidebar-filter-mode-${id}`)).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => { cx.stop_propagation(); setFilterMode(view, id, cx); });
  const modeRow = h_flex().id("sidebar-filter-modes").flex_none().mx(4).pb(4).gap(4).items_center()
    .child(modeTab("all", "All")).child(modeTab("projects", "Projects"))
    .child(div().flex_1())
    .when(!center, (el) => el.child(div().px(4).text_size(12).text_color(t.dim).child("Tab switches")));

  // Popover: one scroller under Grouping and Sorting. Center: All's facets on the left, the projects on the right, each scrolling.
  const scroller = (id, handle) => v_flex().id(id).overflow_y_scroll().when(Boolean(handle), (el) => el.track_scroll(handle));
  const facetsBody = center ? scroller("sidebar-filter-scroll", view.filterScroll).flex_1().min_h(0)
    : scroller("sidebar-filter-scroll", view.filterScroll).max_h(projectsMode ? FILTER_MAX_H - 96 : FILTER_MAX_H - 150);
  const projectsBody = center ? scroller("sidebar-filter-projects", view.projectScroll).flex_1().min_h(0) : facetsBody;
  const counts = new Map();
  let into = facetsBody;
  const addChild = (el) => { into.child(el); counts.set(into, (counts.get(into) ?? 0) + 1); };
  const at = () => [into === facetsBody ? view.filterScroll : view.projectScroll, (counts.get(into) ?? 0)];

  if (!projectsMode) addChild(sectionHeader("Filters"));
  let firstSection = true;
  const addSection = (draw) => { if (!firstSection) addChild(divider()); firstSection = false; draw(); };

  if (!projectsMode && quick.length > 0) {
    addSection(() => {
      for (const item of quick) {
        addChild(filterRow(item, {
          iconEl: svg(item.kind === "leadsOnly" ? "mods/t3-chrome/icons/crown.svg" : item.kind === "projectsOnly" ? "mods/t3-chrome/icons/folder-kanban.svg" : item.kind === "hideChief" ? "mods/t3-chrome/icons/chief-shepherd.svg" : item.kind === "crew" || item.kind === "crewKind" ? "mods/t3-chrome/icons/refresh-cw.svg" : "mods/t3-chrome/icons/mail.svg").size(16).text_color(item.checked ? t.foreground : t.muted),
          label: item.label,
          rowCount: item.rowCount,
          checked: item.checked,
        }));
      }
    });
  }

  if (!projectsMode && updated.length > 0) {
    addSection(() => {
      addChild(sectionHeader("Updated"));
      for (const item of updated) {
        addChild(filterRow(item, {
          iconEl: svg("mods/t3-chrome/icons/clock.svg").size(16).text_color(item.checked ? t.foreground : t.muted),
          label: item.label,
          rowCount: item.rowCount,
          checked: item.checked,
        }));
      }
      if (view.customOpen) {
        const onStop = rangeStop(view);
        view.rangeScroll = at();
        const dateField = (id, name, state, ariaLabel) => h_flex().id(id).flex_1().min_w(0).h(28).px(8).rounded(6)
          .when(onStop === name, (f) => f.border(2).border_color(t.accent).px(7)).when(onStop !== name, (f) => f.border_1().border_color(t.border))
          .bg(t.input).items_center()
          .on_mouse_down("left", (_e, cx) => { focusRange(view, name); cx.stop_propagation(); cx.notify(); })
          .child(Input.new(state).flex_1().min_w(0).h_full().text_size(12).text_color(t.foreground).accessibility_label(ariaLabel));
        // Enter and Space are bound here: under the button the Popover has them, and would only close.
        const rangeButton = (name, el, act) => el.cursor_pointer().track_focus(view.rangeKeys[name]).tab_index(0).key_context("T3FilterButton")
          .on_action("t3_filter_press", (_e, cx) => { cx.stop_propagation(); act(cx); }).on_click((_e, cx) => { cx.stop_propagation(); act(cx); })
          .relative().when(onStop === name, (b) => b.child(div().absolute().inset_0().rounded(radiusOf("xs")).border(2).border_color(t.accent)));
        addChild(v_flex().id("sidebar-filter-custom-range").mx(8).my(4).p(8).gap(6).flex_none().rounded(6).border_1().border_color(t.border).bg(t.chrome)
          .child(h_flex().gap(6).items_center()
            .child(dateField("sidebar-filter-range-from", "from", view.rangeFrom, "From date"))
            .child(div().text_size(12).text_color(t.dim).child("to"))
            .child(dateField("sidebar-filter-range-to", "to", view.rangeTo, "To date")))
          .when(Boolean(view.customError), (el) => el.child(div().text_size(11).text_color(t.ansi1).child(view.customError)))
          .child(h_flex().gap(6).justify_end()
            .child(rangeButton("cancel", button(t, "sidebar-filter-range-cancel", { text: "Cancel", variant: "outline", size: "xs", surface: "card" }), (cx) => { closeRange(view); cx.notify(); }))
            .child(rangeButton("apply", button(t, "sidebar-filter-range-apply", { text: "Apply", variant: "primary", size: "xs", surface: "card" }), (cx) => applySidebarCustomRange(view, cx)))));
      }
    });
  }

  if (!projectsMode && agentRows.length > 0) {
    addSection(() => {
      addChild(sectionHeader("Agent"));
      for (const item of agentRows) {
        const pic = programIcon(item.program, 16, item.checked ? t.foreground : t.muted) ?? svg("mods/t3-chrome/icons/circle-dashed.svg").size(16).text_color(item.checked ? t.foreground : t.dim);
        addChild(filterRow(item, {
          iconEl: pic,
          label: item.label,
          rowCount: item.rowCount,
          checked: item.checked,
        }));
      }
    });
  }

  if (!projectsMode && machineRows.length > 0) {
    addSection(() => {
      addChild(sectionHeader("Machine"));
      for (const item of machineRows) {
        const iconPath = item.machine === "" ? "mods/t3-chrome/icons/monitor.svg" : "mods/t3-chrome/icons/server.svg";
        addChild(filterRow(item, {
          iconEl: svg(iconPath).size(16).text_color(item.checked ? t.foreground : t.muted),
          label: item.label,
          rowCount: item.rowCount,
          checked: item.checked,
        }));
      }
    });
  }

  if (showProjects || projectsMode) {
    if (center) { into = projectsBody; firstSection = true; }
    const inProjects = center && !projectsMode;
    // Spacers, not padding: pt/pb on a scroller adds that much spurious scroll in GPUI.
    if (center && projectsMode) addChild(div().id("sidebar-filter-projects-top-pad").flex_none().h(6));
    addSection(() => {
      if (!projectsMode) addChild(sectionHeader("Project", inProjects));
      if (projects.length > 0) {
        for (const item of projects) {
          addChild(filterRow(item, {
            iconEl: avatar(item.spaceId, item.label, 16),
            label: item.label,
            rowCount: item.rowCount,
            checked: item.checked,
            medium: true,
            inProjects,
            also: (el) => el.when(Boolean(item.spaceId), (r) => r.on_mouse_down("right", (e, cx) => {
              if (submenuBlocksClick({ center, inProjects, subMenu: view.subMenu, subOver: view.subOver, subClickAt: view.subClickAt, now: Date.now(), pos: e?.position ?? view.lastPointer, subBox: subState.sub })) return;
              close();
              openMenu(view, "space", { id: item.spaceId }, cx);
              cx.notify();
            })),
          }));
        }
      } else {
        addChild(div().px(10).py(8).text_center().text_size(12).text_color(t.dim).child("No projects match"));
      }
    });
  }
  if (center && (showProjects || projectsMode)) addChild(div().id("sidebar-filter-projects-bottom-pad").flex_none().h(projectsMode ? 6 : 4));
  into = facetsBody;
  addChild(div().id("sidebar-filter-bottom-pad").flex_none().h(4));

  const clearIdx = active ? navItems.length : -1;
  if (active) navItems.push(CLEAR);
  const clearLit = active && view.filterAt === clearIdx;
  const clearKeyRing = clearLit && view.filterKeys && !view.subKeys && !rangeStop(view);
  const clearRow = h_flex().id("sidebar-filter-clear").h(FILTER_ROW).px(8).gap(center ? 8 : 10).flex_none().items_center().rounded(6)
    .role("button").accessibility_label("Clear filters").when(clearKeyRing, (el) => el.aria_active_descendant())
    .when(!active, (el) => el.opacity(DISABLED).text_color(t.dim))
    .when(active && clearLit && !clearKeyRing, (el) => el.bg(t.selected).text_color(t.foreground))
    .when(clearKeyRing, (el) => el.bg(t.selected).border(2).border_color(t.accent).px(6).text_color(t.foreground))
    .when(active, (el) => el.cursor_pointer().text_color(clearLit ? t.foreground : alpha(t.foreground, "e6"))
      .on_hover((over, cx) => {
        if (over) { if (view.filterAt !== clearIdx || view.filterKeys) { view.filterAt = clearIdx; view.filterKeys = false; cx.notify(); } }
        else if (view.filterAt === clearIdx && !view.filterKeys) { view.filterAt = -1; cx.notify(); }
      })
      .on_click((_e, cx) => { cx.stop_propagation(); clearAllSidebarFilters(view, cx); focusSearch(view); }))
    .child(h_flex().size(16).flex_none().items_center().justify_center()
      .child(svg("mods/t3-chrome/icons/x.svg").size(14).text_color(active ? t.muted ?? t.foreground : t.dim)))
    .child(div().when(!center, (el) => el.flex_1().min_w(0)).truncate().child("Clear filters"))
    .child(center ? keycap(t, "⇧⌘⌫") : div().flex_none().text_size(12).font_medium().text_color(t.dim).child("⇧⌘⌫"));

  const centerHints = center ? h_flex().id("sidebar-filter-hints").gap(12).px(4).flex_none().items_center().text_size(12).text_color(t.dim)
    .children([["Tab", "Mode"], ["Esc", "Pop"], ["⌘K", "Close"]].map(([k, what]) =>
      h_flex().gap(4).items_center().child(keycap(t, k)).child(what))) : null;

  const menuKind = view.subMenu;
  const subPanel = menuKind && subOptions.length > 0 ? div().id(`sidebar-filter-subwrap-${menuKind}`)
    .flex_none().when(!center, (el) => el.mt(83 + (menuKind === "grouping" ? 0 : FILTER_ROW)).pl(4))
    .when(center, (el) => el.absolute().left(CENTER_FACETS_W).top(83 + (menuKind === "grouping" ? 0 : FILTER_ROW)).pl(4))
    .on_hover((over, cx) => {
      view.subOver = Boolean(over);
      if (over) {
        subLeft(subState);
        if (center && view.filterAt >= 0 && navItems[view.filterAt]?.kind === "project") { view.filterAt = -1; cx.notify(); }
      }
    })
    .on_mouse_move((e, cx) => {
      view.subOver = true;
      if (e?.position) view.lastPointer = e.position;
      subLeft(subState);
      if (e?.bounds) subState.sub = e.bounds;
      cx.stop_propagation();
    })
    .on_mouse_down("left", (e, cx) => {
      view.subOver = true;
      view.subClickAt = Date.now();
      if (e?.position) view.lastPointer = e.position;
      cx.stop_propagation();
    })
    .on_mouse_down("right", (e, cx) => {
      view.subOver = true;
      view.subClickAt = Date.now();
      if (e?.position) view.lastPointer = e.position;
      cx.stop_propagation();
    })
    .on_click((_e, cx) => { view.subClickAt = Date.now(); cx.stop_propagation(); })
    .on_scroll_wheel((_e, cx) => { cx.stop_propagation(); })
    .child(v_flex().id(`sidebar-filter-submenu-${menuKind}`).w(196).p(4).rounded(8)
      .bg(t.popover).border_1().border_color(t.border).shadow_lg().text_size(14)
      .children(subOptions.map((opt, si) => {
        const checked = menuKind === "grouping" ? activeGrouping === opt.id : activeOrdering === opt.id;
        const lit = view.subAt === si;
        const keyRing = lit && view.subKeys;
        return h_flex().id(`sidebar-filter-${menuKind}-${opt.id}`).h(FILTER_ROW).px(8).gap(10).flex_none().items_center().rounded(6).cursor_pointer()
          .when(lit && !keyRing, (r) => r.bg(t.selected))
          .when(keyRing, (r) => r.bg(t.selected).border(2).border_color(t.accent).px(6))
          .on_hover((over, cx) => {
            if (over) { view.subOver = true; subLeft(subState); if (view.subAt !== si || view.subKeys) { view.subAt = si; view.subKeys = false; cx.notify(); } }
            else if (view.subAt === si && !view.subKeys) { view.subAt = -1; cx.notify(); }
          })
          .role("button").accessibility_label(opt.label).aria_selected(checked).when(keyRing, (r) => r.aria_active_descendant())
          .on_click((_e, cx) => {
            cx.stop_propagation();
            view.subClickAt = Date.now();
            view.subOver = false;
            subLeft(subState);
            if (menuKind === "grouping") pickSidebarGrouping(view, opt.id, cx, activeGrouping);
            else if (menuKind === "ordering") pickSidebarOrdering(view, opt.id, cx);
          })
          .child(h_flex().size(16).flex_none().items_center().justify_center()
            .child(svg(subIconPath(opt.icon)).size(16).text_color(checked ? t.foreground : t.muted)))
          .child(div().flex_1().min_w(0).truncate().when(checked, (l) => l.font_medium()).text_color(checked || lit ? t.foreground : alpha(t.foreground, "e6")).child(opt.label))
          .child(h_flex().w(14).flex_none().items_center().justify_end()
            .when(checked, (c) => c.child(svg("mods/t3-chrome/icons/check.svg").size(14).text_color(t.foreground))));
      }))) : null;

  const enterSubmenu = (kind, cx) => {
    const opts = kind === "grouping" ? groupingOptions : ORDERING_OPTIONS;
    const curId = kind === "grouping" ? activeGrouping : activeOrdering;
    const hit = opts.findIndex((o) => o.id === curId);
    view.subMenu = kind;
    view.subAt = hit >= 0 ? hit : 0;
    view.subKeys = true;
    subOpened(subState, kind, null, "right");
    cx.stop_propagation();
    cx.notify();
  };

  const mainPanel = v_flex().id("sidebar-filter-panel").when(!center, (el) => el.w(288).mt(4)).when(center, (el) => el.size_full().relative()).rounded(8)
    .bg(t.popover).border_1().border_color(t.border).shadow_lg().text_size(14)
    .when(Boolean(view.filterFocus), (el) => el.track_focus(view.filterFocus))
    .key_context("T3Filter")
    .on_action("t3_filter_mode", (_e, cx) => { cx.stop_propagation(); filterTab(view, cx); })
    .on_action("t3_filter_mode_back", (_e, cx) => { cx.stop_propagation(); filterTab(view, cx, true); })
    .on_action("t3_filter_escape", (_e, cx) => { cx.stop_propagation(); filterEscape(view, cx, close); })
    .on_action("t3_filter_close", (_e, cx) => { cx.stop_propagation(); if (once(view, "close")) { close(); cx.notify(); } })
    .on_action("t3_filter_clear", (_e, cx) => { cx.stop_propagation(); filterClear(view, cx); })
    .on_mouse_up("left", () => { if (view.filterOpen && !rangeStop(view) && !view.titleFocused && !view.projectSearching) focusSearch(view); })
    .on_key_down((e, cx) => {
      // Asked of the panel: an input tells of its focus late, and a key both answered would act twice.
      const inInput = !view.filterFocus?.is_focused();
      if (e.key === "escape") { cx.stop_propagation(); filterEscape(view, cx, close); return; }
      if (e.key === "tab" && !e.modifiers?.control && !e.modifiers?.platform && !e.modifiers?.alt) { cx.stop_propagation(); filterTab(view, cx, Boolean(e.modifiers?.shift)); return; }
      if (rangeStop(view)) return;
      // Bare letters type into the search box; rows walk by arrows and ctrl-j/k/n/p.
      const allowVim = false;
      const justSubmitted = Date.now() - (view.filterHandledSubmitAt ?? 0) < 50;
      if (!inInput && typeIntoSearch(view, e, cx)) { cx.stop_propagation(); return; }
      if (view.subMenu && view.subKeys && subOptions.length > 0) {
        if (navLeft(e, allowVim) || e.key === "left") {
          view.subMenu = null; view.subAt = -1; view.subKeys = false; subOpened(subState, null);
          cx.stop_propagation(); cx.notify(); return;
        }
        const subTo = navStep(e, view.subAt, subOptions.length, allowVim);
        if (subTo >= 0) {
          view.subAt = subTo;
          cx.stop_propagation(); cx.notify(); return;
        }
        if (!inInput && !justSubmitted && e.key === "enter" && view.subAt >= 0 && view.subAt < subOptions.length) {
          const opt = subOptions[view.subAt];
          if (view.subMenu === "grouping") pickSidebarGrouping(view, opt.id, cx, activeGrouping);
          else pickSidebarOrdering(view, opt.id, cx);
          cx.stop_propagation(); return;
        }
      }
      if ((navRight(e, allowVim) || e.key === "right") && view.filterAt >= 0 && navItems[view.filterAt]?.kind === "submenu") {
        enterSubmenu(navItems[view.filterAt].value, cx);
        return;
      }
      const to = navStep(e, view.filterAt, navItems.length, allowVim);
      if (to >= 0) {
        view.filterAt = to;
        view.filterKeys = true;
        if (navItems[to]?.kind !== "submenu") { view.subMenu = null; view.subAt = -1; view.subKeys = false; subOpened(subState, null); }
        const [scroll, scrollAt] = scrollIndices.get(to) ?? [];
        if (scrollAt !== undefined) scroll?.scroll_to_item(scrollAt);
        cx.stop_propagation();
        cx.notify();
        return;
      }
      if (!inInput && !justSubmitted && e.key === "enter" && view.filterAt >= 0 && view.filterAt < navItems.length) {
        const item = navItems[view.filterAt];
        if (item.kind === "submenu") { enterSubmenu(item.value, cx); return; }
        activateSidebarFilterItem(view, item, cx);
        cx.stop_propagation();
      }
    })
    .child(titleBox)
    .child(modeRow)
    .child(divider())
    .when(!center && !projectsMode, (el) => el.child(displayHeader))
    .when(!center, (el) => el.child(facetsBody))
    .when(center && projectsMode, (el) => el.child(projectsBody))
    .when(center && !projectsMode, (el) => el.child(h_flex().id("sidebar-filter-columns").flex_1().min_h(0).items_start()
      .child(v_flex().id("sidebar-filter-facets").w(CENTER_FACETS_W).h_full().flex_none().border_r_1().border_color(t.border).child(displayHeader).child(facetsBody))
      .child(v_flex().id("sidebar-filter-projects-col").flex_1().min_w(0).h_full().child(projectsBody))))
    .when(center && Boolean(subPanel), (el) => el.child(subPanel))
    .when(!center, (el) => el.child(v_flex().id("sidebar-filter-footer").flex_none().border_t_1().border_color(t.border).p(4).child(clearRow)))
    .when(center, (el) => el.child(h_flex().id("sidebar-filter-footer").flex_none().border_t_1().border_color(t.border).px(8).py(6).gap(8).items_center().justify_between().child(clearRow).child(centerHints)));

  // Keep the submenu inside Popover's layout bounds so clicks in it are never treated as outside-click dismissals.
  if (center) return mainPanel;
  return h_flex().id("sidebar-filter-wrap").items_start()
    .on_mouse_up("left", () => { if (view.filterOpen && !rangeStop(view) && !view.titleFocused && !view.projectSearching) focusSearch(view); })
    .child(mainPanel).when(Boolean(subPanel), (el) => el.child(subPanel));
}
