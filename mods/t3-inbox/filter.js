import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Popover, Input } from "gpui-base";
import { shared, run, props, settings } from "herdr";
import { projectMark } from "./project.js";
import { dormantProjects } from "./projects.js";
import { programIcon } from "./program.js";
import { newSpaceButton } from "./new-space.js";
import { glow, tip } from "./tip.js";
import { stop } from "./focus.js";
import { FIRST } from "./row-model.js";
import { KEY, closedKey } from "./store.js";
import { openMenu } from "./menu.js";
import { button, radiusOf, DISABLED } from "./button.js";
import { trigger } from "./trigger.js";
import { namer } from "./name.js";
import { choiceLabel } from "./machine.js";
import { alpha } from "./color.js";
import { hoverRow, subOpened, subLeft } from "./submenu.js";
import { GROUPING_OPTIONS, ORDERING_OPTIONS, groupingLabel, orderingLabel } from "./view-order.js";
import {
  FILTER_DAY, PROJECT_KEY_PREFIX, UPDATED_OPTIONS, fold, matchQuality, formatIsoDate, parseDateRange,
  matchesUpdated, normalizeMachines, inScope, visibleUpdatedOptions, visibleProjects,
  matchesCrew, pickCrew, crewFilterRows, crewFilterLabel,
} from "./lists-filter.js";

const FILTER_ROW = 32;
const QUICK_ICON = { leadsOnly: "mods/t3-inbox/icons/crown.svg", projectsOnly: "mods/t3-inbox/icons/folder-kanban.svg", hideChief: "mods/t3-inbox/icons/chief-shepherd.svg",
  crew: "mods/t3-inbox/icons/refresh-cw.svg", crewKind: "mods/t3-inbox/icons/refresh-cw.svg" };
const FILTER_MAX_H = 480;
// The last row ↑/↓ walk, while a filter is on.
const CLEAR = { id: "clear", kind: "clear", label: "Clear filters" };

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

export const SEARCH_KEYS = ["up", "down", "escape"].map((keystroke) => ({
  keystroke, action: `t3_inbox_search_${keystroke}`, context: "InboxSearch > Input",
})).concat(
  ["T3InboxFilter > Input", "T3InboxFilter"].flatMap((context) => [
    { keystroke: "tab", action: "t3_inbox_filter_tab", context },
    { keystroke: "shift-tab", action: "t3_inbox_filter_tab_back", context },
  ]),
  ["enter", "space"].map((keystroke) => ({ keystroke, action: "t3_inbox_filter_press", context: "T3InboxFilterButton" })),
);

const RANGE_STOPS = ["search", "from", "to", "cancel", "apply"];
const rangeStep = (at, back) => RANGE_STOPS[(Math.max(RANGE_STOPS.indexOf(at), 0) + (back ? RANGE_STOPS.length - 1 : 1)) % RANGE_STOPS.length];
const rangeStop = (view) => !view.customOpen ? null : ["cancel", "apply"].find((k) => view.rangeKeys?.[k]?.is_focused()) ?? (view.rangeFocused ? view.rangeAt : null);
function focusRange(view, at) {
  view.rangeAt = at;
  view.rangeFocused = at === "from" || at === "to";
  (at === "from" ? view.rangeFrom : at === "to" ? view.rangeTo : view.rangeKeys?.[at])?.focus();
  if (view.rangeScrollIndex !== undefined) view.filterScroll?.scroll_to_item(view.rangeScrollIndex);
}
function filterTab(view, cx, back = false) {
  if (!view.customOpen) return;
  const to = rangeStep(rangeStop(view) ?? "search", back);
  if (to === "search") { view.rangeFocused = false; (view.titleInput ?? view.filterFocus)?.focus(); }
  else focusRange(view, to);
  cx.notify();
}

export function matchesFilters(entry, filters, now, omit = null) {
  const { machine = [], scope = [], titleQuery = "", notSeen = false, updated = null, customRange = null, agentFilter = [] } = filters;
  const machines = normalizeMachines(machine);
  if (omit !== "machine" && machines.length && !machines.includes(entry.machine)) return false;
  if (omit !== "title" && titleQuery) {
    const q = fold(titleQuery);
    if (q && matchQuality(entry.title, q, true) === 0 && matchQuality(entry.branch, q, false) === 0 && matchQuality(entry.a?.space_name ?? "", q, false) === 0) return false;
  }
  if (omit !== "notSeen" && notSeen && !entry.notSeen) return false;
  if (omit !== "lead" && filters.leadsOnly && !entry.lead) return false;
  if (omit !== "project" && filters.projectsOnly && !entry.projectSlug) return false;
  // Crew a card already holds, or that has nothing to say (row-model.js crewTucked), is a card only when asked for.
  if (filters.crew !== "only" && entry.crewTucked) return false;
  if (omit !== "crew" && !matchesCrew(entry, filters)) return false;
  if (omit !== "updated" && updated && !matchesUpdated(entry.activityAt, updated, customRange, now)) return false;
  if (omit !== "agent" && agentFilter.length && !agentFilter.includes(entry.programKey)) return false;
  if (omit !== "scope" && scope.length && !inScope(entry.a.space, entry.projectSlug, scope, filters.spaceSlugs)) return false;
  return true;
}

export function hasActiveFilters(filters) {
  if (!filters) return false;
  return Boolean(filters.titleQuery || filters.notSeen || filters.leadsOnly || filters.projectsOnly || filters.hideChief || filters.crew || filters.updated || filters.agentFilter?.length || filters.scope?.length || normalizeMachines(filters.machine).length);
}

export function activeFilterCount(filters) {
  if (!filters) return 0;
  return (filters.titleQuery ? 1 : 0)
    + (filters.notSeen ? 1 : 0)
    + (filters.leadsOnly ? 1 : 0)
    + (filters.projectsOnly ? 1 : 0)
    + (filters.hideChief ? 1 : 0)
    + (filters.crew ? 1 : 0)
    + (filters.updated ? 1 : 0)
    + (filters.agentFilter?.length ?? 0)
    + (filters.scope?.length ?? 0)
    + normalizeMachines(filters.machine).length;
}

/** @param {any} model The normal, scoped Inbox snapshot. */
export function inboxSearchResults(model, query) {
  query = fold(query);
  if (!query) return [];
  const name = namer({ terminals: model.all, spaces: model.sp, panes: model.ps });
  const branches = new Map(model.ps.map((p) => [p.pane, p.branch]));
  return [...model.pinned, ...model.out, ...model.work, ...model.nap, ...model.put].flatMap((a) => {
    const title = name(a);
    const score = Math.max(matchQuality(title, query, true), 0.6 * matchQuality(branches.get(a.pane), query, false));
    return score ? [{ a, title, score }] : [];
  }).sort((x, y) => y.score - x.score);
}

export function agentChoices(known, entries) {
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

export function projectChoices({ sp, ps, homeId, savedProjects, reportedMachines, machine, query = "" }) {
  const q = query.trim().toLowerCase();
  const machines = normalizeMachines(machine);
  const open = sp
    .filter((s) => s.id !== homeId && (!machines.length || machines.includes(s.machine ?? "")))
    .map((s) => ({ id: s.id, kind: "project", name: s.name || s.id, machine: s.machine ?? "", spaceId: s.id, dormant: false }));
  const dormant = dormantProjects(sp, ps, homeId, savedProjects, reportedMachines)
    .filter((p) => !machines.length || machines.includes(p.machine ?? ""))
    .map((p) => ({ id: `${PROJECT_KEY_PREFIX}${p.machine ?? ""}\0${p.folder}`, kind: "project", name: p.name, machine: p.machine ?? "", spaceId: null, dormant: true }));
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id.localeCompare(b.id);
  return [...open, ...dormant].sort(byName).filter((p) => !q || p.name.toLowerCase().includes(q));
}

export function visibleFilterSections(view, model) {
  const { now, sp, ps, scope = [], known = [""], machine = [], reportedMachines = [], entries = [], filters } = model;
  const selectedMachines = normalizeMachines(machine);
  const count = (omit, pred) => entries.filter((e) => matchesFilters(e, filters, now, omit) && pred(e)).length;
  const homeId = shared(KEY.home);
  const savedProjects = shared(KEY.projects) ?? [];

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
  quick.push(...crewFilterRows(model.crew ?? [], filters));
  // The Chief sits outside the rows the other filters count: hiding it takes its slot and rule away.
  if (model.chief || filters.hideChief) {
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

  const agents = agentChoices(view.knownAgents, entries).flatMap((p) => {
    const checked = filters.agentFilter.includes(p.key);
    const rowCount = count("agent", (e) => e.programKey === p.key);
    return rowCount > 0 || checked ? [{ id: `agent-${p.key}`, kind: "agent", value: p.key, program: p, label: p.name, rowCount, checked }] : [];
  });

  const machineRows = known.length > 1 ? known.map((c) => {
    const checked = selectedMachines.includes(c);
    const rowCount = count("machine", (e) => e.machine === c);
    return { id: `machine-${c}`, kind: "machine", machine: c, label: choiceLabel(c), rowCount, checked };
  }) : [];

  const allProjects = visibleProjects(projectChoices({ sp, ps, homeId, savedProjects, reportedMachines, machine: selectedMachines, query: "" }).map((p) => {
    const checked = scope.includes(p.id);
    const rowCount = p.spaceId ? count("scope", (e) => inScope(e.a.space, e.projectSlug, [p.spaceId], filters.spaceSlugs)) : 0;
    return { ...p, label: p.name, rowCount, checked };
  }));
  const q = view.search.value().trim().toLowerCase();
  const projects = q ? allProjects.filter((p) => p.name.toLowerCase().includes(q)) : allProjects;
  const showProjects = allProjects.length > 0 || Boolean(q);

  return { quick, updated, agents, machineRows, projects, showProjects };
}

export function inboxFilterItems(view, model) {
  const { quick, updated, agents, machineRows, projects } = visibleFilterSections(view, model);
  return [
    { id: "grouping", kind: "submenu", value: "grouping", label: "Grouping" },
    { id: "ordering", kind: "submenu", value: "ordering", label: "Sorting" },
    ...quick, ...updated, ...agents, ...machineRows, ...projects,
    ...(hasActiveFilters(model.filters) ? [CLEAR] : []),
  ];
}

export function pickInboxMachine(view, choice, cx) {
  const current = normalizeMachines(view.machine);
  view.machine = choice == null ? []
    : current.includes(choice) ? current.filter((m) => m !== choice) : [...current, choice];
  localStorage.setItem("machine", JSON.stringify(view.machine));
  view.limit = FIRST;
  cx.notify();
}

export function pickInboxSpace(view, s, _shift, cx) {
  if (!s) return;
  if (s.kind === "machine") return pickInboxMachine(view, s.machine, cx);
  if (!s.id) view.scope = [];
  else view.scope = view.scope.includes(s.id) ? view.scope.filter((id) => id !== s.id) : [...view.scope, s.id];
  localStorage.setItem("scope", JSON.stringify(view.scope));
  view.limit = FIRST;
  cx.notify();
}

export function toggleNotSeen(view, cx) {
  view.notSeen = !view.notSeen;
  localStorage.setItem("filter.notSeen", String(view.notSeen));
  view.limit = FIRST;
  cx.notify();
}

export function toggleLeadsOnly(view, cx) {
  view.leadsOnly = !view.leadsOnly;
  localStorage.setItem("filter.leads", String(view.leadsOnly));
  view.limit = FIRST;
  cx.notify();
}

export function toggleProjectsOnly(view, cx) {
  view.projectsOnly = !view.projectsOnly;
  localStorage.setItem("filter.projects", String(view.projectsOnly));
  view.limit = FIRST;
  cx.notify();
}

export function toggleHideChief(view, cx) {
  view.hideChief = !view.hideChief;
  localStorage.setItem("filter.chief", String(view.hideChief));
  cx.notify();
}

export function toggleCrew(view, item, cx) {
  const next = pickCrew(view, item);
  view.crew = next.crew;
  view.crewKind = next.crewKind;
  localStorage.setItem("filter.crew", JSON.stringify(next));
  view.limit = FIRST;
  cx.notify();
}

export function pickGrouping(view, value, cx) {
  const next = view.grouping === value ? "none" : value;
  view.grouping = next;
  localStorage.setItem("filter.grouping", next);
  view.subMenu = null;
  view.subAt = -1;
  view.subKeys = false;
  if (view.subState) subOpened(view.subState, null);
  cx.notify();
}

export function pickOrdering(view, value, cx) {
  view.ordering = value;
  localStorage.setItem("filter.ordering", value);
  view.subMenu = null;
  view.subAt = -1;
  view.subKeys = false;
  if (view.subState) subOpened(view.subState, null);
  cx.notify();
}

// Its fields go with it: the keyboard in one returns to the panel, or the arrows would reach nothing.
function closeRange(view) {
  const held = rangeStop(view) || view.rangeFocused;
  view.customOpen = false;
  view.customError = null;
  if (!held) return;
  view.rangeFocused = false;
  view.filterFocus?.focus();
}

export function pickUpdated(view, value, cx) {
  if (value === "custom") {
    if (view.customOpen) closeRange(view);
    else {
      view.customOpen = true;
      view.customError = null;
      const now = Date.now();
      const fromText = view.customRange?.fromText ?? formatIsoDate(now - 7 * FILTER_DAY);
      const toText = view.customRange?.toText ?? formatIsoDate(now);
      view.rangeFrom.set_value(fromText);
      view.rangeTo.set_value(toText);
      focusRange(view, "from");
    }
    cx.notify();
    return;
  }
  view.updated = view.updated === value ? null : value;
  closeRange(view);
  localStorage.setItem("filter.updated", view.updated ?? "");
  view.limit = FIRST;
  cx.notify();
}

export function applyCustomRange(view, cx) {
  const parsed = parseDateRange(view.rangeFrom.value(), view.rangeTo.value());
  if (!parsed) {
    view.customError = "Use YYYY-MM-DD with From on or before To.";
    cx.notify();
    return;
  }
  view.customRange = parsed;
  view.updated = "custom";
  closeRange(view);
  localStorage.setItem("filter.range", JSON.stringify(parsed));
  localStorage.setItem("filter.updated", "custom");
  view.limit = FIRST;
  cx.notify();
}

export function toggleAgentFilter(view, key, cx) {
  view.agentFilter = view.agentFilter.includes(key)
    ? view.agentFilter.filter((k) => k !== key)
    : [...view.agentFilter, key];
  localStorage.setItem("filter.agents", JSON.stringify(view.agentFilter));
  view.limit = FIRST;
  cx.notify();
}

export function clearAllFilters(view, cx) {
  // The rows come back in other places: the highlight would be on whichever took Clear's.
  view.scopeAt = -1;
  view.titleFilter = "";
  view.titleInput?.set_value("");
  view.search?.set_value("");
  view.notSeen = false;
  view.leadsOnly = false;
  view.projectsOnly = false;
  view.hideChief = false;
  view.crew = null;
  view.crewKind = null;
  view.updated = null;
  view.customRange = null;
  closeRange(view);
  view.agentFilter = [];
  view.scope = [];
  view.machine = [];
  view.limit = FIRST;
  localStorage.setItem("filter.notSeen", "false");
  localStorage.setItem("filter.leads", "false");
  localStorage.setItem("filter.projects", "false");
  localStorage.setItem("filter.chief", "false");
  localStorage.setItem("filter.crew", "null");
  localStorage.setItem("filter.updated", "");
  localStorage.setItem("filter.range", "null");
  localStorage.setItem("filter.agents", "[]");
  localStorage.setItem("scope", "[]");
  localStorage.setItem("machine", "[]");
  cx.notify();
}

export function activateFilterItem(view, item, cx) {
  if (!item) return;
  if (item.kind === "clear") return clearAllFilters(view, cx);
  if (item.kind === "submenu") {
    view.subMenu = view.subMenu === item.value ? null : item.value;
    view.subAt = view.subMenu ? 0 : -1;
    view.subKeys = Boolean(view.subMenu);
    cx.notify();
    return;
  }
  if (item.kind === "notSeen") return toggleNotSeen(view, cx);
  if (item.kind === "leadsOnly") return toggleLeadsOnly(view, cx);
  if (item.kind === "projectsOnly") return toggleProjectsOnly(view, cx);
  if (item.kind === "hideChief") return toggleHideChief(view, cx);
  if (item.kind === "crew" || item.kind === "crewKind") return toggleCrew(view, item, cx);
  if (item.kind === "updated") return pickUpdated(view, item.value, cx);
  if (item.kind === "agent") return toggleAgentFilter(view, item.value, cx);
  if (item.kind === "machine") return pickInboxMachine(view, item.machine, cx);
  if (item.kind === "project") return pickInboxSpace(view, item, false, cx);
}

function filterSummary(filters, sp, agents) {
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
  if (filters.agentFilter?.length) {
    const names = new Map(agents.map((a) => [a.key, a.name]));
    parts.push(...filters.agentFilter.map((k) => names.get(k) ?? k));
  }
  const selectedMachines = normalizeMachines(filters.machine);
  if (selectedMachines.length) parts.push(`on ${selectedMachines.map(choiceLabel).join(", ")}`);
  if (filters.scope?.length) {
    const names = new Map(sp.map((s) => [s.id, s.name]));
    parts.push(...filters.scope.map((id) => names.get(id) ?? (id.startsWith(PROJECT_KEY_PREFIX) ? id.split("\0").pop() : id)));
  }
  return parts.length ? `Filter: ${parts.join(", ")}` : "Filter";
}

export function inboxTop(view, t, model) {
  const { sp, ps, scope, machine = [], entries = [], filters } = model;
  const selectedMachines = normalizeMachines(machine);
  const onMachine = selectedMachines.length === 1 ? choiceLabel(selectedMachines[0]) : null;
  const avatar = (id, name, size) => projectMark("mods/t3-inbox", sp.find((s) => s.id === id) ?? { name: name ?? "" }, size, t, ps);
  const tool = (id, label, icon, options) => trigger(view, t, id, { icon: `mods/t3-inbox/icons/${icon}.svg`, label, ...options });
  const scopedItems = scope.map((id) => {
    const live = sp.find((s) => s.id === id);
    if (live) return { id, name: live.name || id };
    const raw = id.startsWith(PROJECT_KEY_PREFIX) ? id.slice(PROJECT_KEY_PREFIX.length) : id;
    const folder = raw.includes("\0") ? raw.slice(raw.indexOf("\0") + 1) : raw;
    const name = folder.replace(/\/+$/, "").split("/").pop() || id;
    return { id, name };
  });
  const agentsList = agentChoices(view.knownAgents, entries);
  const active = hasActiveFilters(filters);
  const countTotal = activeFilterCount(filters);
  const onlySpaces = active && scopedItems.length > 0 && countTotal === scopedItems.length;
  const onlyMachine = active && onMachine && countTotal === 1;
  const summary = filterSummary(filters, sp, agentsList);
  const hasCountBadge = active && !onlySpaces && !onlyMachine;
  const triggerSize = hasCountBadge ? "compact" : "sm";
  const multiSpaces = onlySpaces && scopedItems.length > 1;
  const shownSpaces = multiSpaces ? scopedItems.slice(0, scopedItems.length <= 4 ? scopedItems.length : 3) : [];
  const extraSpaces = multiSpaces ? scopedItems.length - shownSpaces.length : 0;
  const panel = () => {
    const { quick, updated, agents, machineRows, projects, showProjects } = visibleFilterSections(view, model);
    const knownMachines = model.known ?? [""];
    const groupingOptions = GROUPING_OPTIONS.filter((o) => o.id !== "machine" || knownMachines.length > 1);
    const activeGrouping = filters.grouping ?? "none";
    const activeOrdering = filters.ordering ?? "priority";
    const subOptions = view.subMenu === "grouping" ? groupingOptions : view.subMenu === "ordering" ? ORDERING_OPTIONS : [];
    const subIconPath = (icon) => icon === "folder" ? "mods/t3-inbox/icons/folder.svg"
      : icon === "clock" ? "mods/t3-inbox/icons/clock.svg"
      : icon === "server" ? "mods/t3-inbox/icons/server.svg"
      : icon === "arrow-up-wide-narrow" ? "mods/t3-inbox/icons/arrow-up-wide-narrow.svg"
      : "mods/t3-inbox/icons/circle-dashed.svg";

    const navItems = [];
    const scrollIndices = new Map();
    let childIndex = 0;

    const subState = (view.subState ??= {});
    const openSub = (kind, rowBounds, cx) => {
      if (!kind) {
        if (view.subMenu != null || subState.open != null) {
          view.subMenu = null;
          view.subAt = -1;
          view.subKeys = false;
          subOpened(subState, null);
          cx.notify();
        }
        return;
      }
      const z = Number(settings()?.zoom) || 1;
      const count = kind === "grouping" ? groupingOptions.length : ORDERING_OPTIONS.length;
      const sub = rowBounds ? { x: rowBounds.x + rowBounds.width + 4 * z, y: rowBounds.y - 4 * z, width: 200 * z, height: (count * FILTER_ROW + 8) * z } : null;
      subOpened(subState, kind, sub, "right");
      if (view.subMenu !== kind || view.subKeys) {
        view.subMenu = kind;
        view.subAt = -1;
        view.subKeys = false;
        cx.notify();
      }
    };

    const sectionHeader = (text) => div().px(10).pt(6).pb(4).flex_none().text_size(12).font_medium().text_color(t.dim)
      .on_mouse_move((e, cx) => { if (view.subMenu) hoverRow(subState, null, e, cx, openSub); })
      .child(text);
    const divider = () => div().h(1).my(4).flex_none().bg(t.border);

    const displayRow = (kind, label, valueLabel) => {
      const idx = navItems.length;
      const item = { id: kind, kind: "submenu", value: kind, label };
      navItems.push(item);
      const open = view.subMenu === kind;
      const lit = view.scopeAt === idx || open;
      const keyRing = view.scopeAt === idx && view.scopeKeys && !view.subKeys && !rangeStop(view);
      return h_flex().id(`filter-${kind}`).h(FILTER_ROW).mx(4).px(8).gap(8).flex_none().items_center().rounded(6).cursor_pointer()
        .when(lit && !keyRing, (r) => r.bg(t.selected))
        .when(keyRing, (r) => r.bg(t.selected).border(2).border_color(t.accent).px(6))
        .on_hover((over, cx) => {
          if (over) {
            if (view.scopeAt !== idx || view.scopeKeys) {
              view.scopeAt = idx;
              view.scopeKeys = false;
              cx.notify();
            }
          } else if (view.scopeAt === idx && !view.scopeKeys) {
            view.scopeAt = -1;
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
        .child(svg("mods/t3-inbox/icons/chevron-right.svg").size(14).flex_none().text_color(t.dim));
    };

    const displayHeader = v_flex().id("inbox-filter-display").flex_none()
      .child(displayRow("grouping", "Grouping", groupingLabel(activeGrouping)))
      .child(displayRow("ordering", "Sorting", orderingLabel(activeOrdering)))
      .child(divider());

    const filterRow = (item, { iconEl, label, rowCount = null, checked = false, medium = false, also = null }) => {
      const idx = navItems.length;
      navItems.push(item);
      scrollIndices.set(idx, childIndex);
      const lit = view.scopeAt === idx;
      const keyRing = lit && view.scopeKeys && !rangeStop(view);
      const el = h_flex().id(`filter-${item.id}`).h(FILTER_ROW).mx(4).px(8).gap(10).flex_none().items_center().rounded(6).cursor_pointer()
        .when(lit && !keyRing, (r) => r.bg(t.selected))
        .when(keyRing, (r) => r.bg(t.selected).border(2).border_color(t.accent).px(6))
        .on_hover((over, cx) => {
          if (over) {
            if (view.scopeAt !== idx || view.scopeKeys) {
              view.scopeAt = idx;
              view.scopeKeys = false;
              cx.notify();
            }
          } else if (view.scopeAt === idx && !view.scopeKeys) {
            view.scopeAt = -1;
            cx.notify();
          }
        })
        .on_mouse_move((e, cx) => { if (view.subMenu) hoverRow(subState, null, e, cx, openSub); })
        .role("button").accessibility_label(label).aria_selected(checked).when(keyRing, (r) => r.aria_active_descendant())
        .on_click((_e, cx) => { cx.stop_propagation(); subOpened(subState, null); view.subMenu = null; activateFilterItem(view, item, cx); })
        .child(h_flex().size(16).flex_none().items_center().justify_center().child(iconEl))
        .child(div().flex_1().min_w(0).truncate().when(medium || checked, (l) => l.font_medium()).text_color(checked || lit ? t.foreground : alpha(t.foreground, "e6")).child(label))
        .when(rowCount !== null, (r) => r.child(div().flex_none().text_size(12).text_color(t.dim).child(String(rowCount))))
        .child(h_flex().w(14).flex_none().items_center().justify_end()
          .when(checked, (c) => c.child(svg("mods/t3-inbox/icons/check.svg").size(14).text_color(t.foreground))));
      return also ? also(el) : el;
    };

    const titleBox = v_flex().id("inbox-filter-title-header").flex_none().pt(6).pb(2)
      .child(h_flex().id("filter-title-box").mx(4).h(34).px(10).gap(8).flex_none().items_center().rounded(8)
        .border_1().border_color(view.titleFocused ? alpha(t.accent, "99") : t.border).bg(view.titleFocused ? alpha(t.foreground, "08") : t.popover)
        .on_mouse_move((e, cx) => { if (view.subMenu) hoverRow(subState, null, e, cx, openSub); })
        .on_mouse_down("left", (_e, cx) => { subOpened(subState, null); view.subMenu = null; view.titleInput.focus(); cx.stop_propagation(); })
        .child(svg("mods/t3-inbox/icons/search.svg").size(16).flex_none().text_color(t.dim))
        .child(Input.new(view.titleInput).id("filter-title-input").flex_1().min_w(0).h_full().text_size(14).text_color(t.foreground).accessibility_label("Filter by title"))
        .when(Boolean(view.titleFilter), (el) => el.child(button(t, "filter-title-clear", { size: "micro", icon: "mods/t3-inbox/icons/x.svg", label: "Clear title filter", surface: "card", hot: view.hot === "filter-title-clear" })
          .mr(-4).on_hover(glow(view, "filter-title-clear")).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => { view.titleFilter = ""; view.titleInput.set_value(""); view.limit = FIRST; cx.notify(); }))));

    const scrollBody = v_flex().id("inbox-filter-scroll").max_h(FILTER_MAX_H - 124).overflow_y_scroll()
      .when(Boolean(view.filterScroll), (el) => el.track_scroll(view.filterScroll));
    const addChild = (el) => { scrollBody.child(el); childIndex++; };

    addChild(sectionHeader("Filters"));
    let firstSection = true;
    const addSection = (draw) => { if (!firstSection) addChild(divider()); firstSection = false; draw(); };

    // Top toggles: Not seen, Leads only and Projects only (each when count > 0 or active).
    if (quick.length > 0) {
      addSection(() => {
        for (const item of quick) {
          addChild(filterRow(item, {
            iconEl: svg(QUICK_ICON[item.kind] ?? "mods/t3-inbox/icons/mail.svg").size(16).text_color(item.checked ? t.foreground : t.muted),
            label: item.label,
            rowCount: item.rowCount,
            checked: item.checked,
          }));
        }
      });
    }

    // Updated section.
    if (updated.length > 0) {
      addSection(() => {
        addChild(sectionHeader("Updated"));
        for (const item of updated) {
          addChild(filterRow(item, {
            iconEl: svg("mods/t3-inbox/icons/clock.svg").size(16).text_color(item.checked ? t.foreground : t.muted),
            label: item.label,
            rowCount: item.rowCount,
            checked: item.checked,
          }));
        }
        if (view.customOpen) {
          view.rangeScrollIndex = childIndex;
          const onStop = rangeStop(view);
          const dateField = (id, name, state, ariaLabel) => h_flex().id(id).flex_1().min_w(0).h(28).px(8).rounded(6)
            .when(onStop === name, (f) => f.border(2).border_color(t.accent).px(7)).when(onStop !== name, (f) => f.border_1().border_color(t.border))
            .bg(t.input).items_center()
            .on_mouse_down("left", (_e, cx) => { focusRange(view, name); cx.stop_propagation(); cx.notify(); })
            .child(Input.new(state).flex_1().min_w(0).h_full().text_size(12).text_color(t.foreground).accessibility_label(ariaLabel));
          const rangeButton = (name, el, act) => el.cursor_pointer().when(Boolean(view.rangeKeys?.[name]), (b) => b.track_focus(view.rangeKeys[name])).tab_index(0).key_context("T3InboxFilterButton")
            .on_action("t3_inbox_filter_press", (_e, cx) => { cx.stop_propagation(); act(cx); }).on_click((_e, cx) => { cx.stop_propagation(); act(cx); })
            .relative().when(onStop === name, (b) => b.child(div().absolute().inset_0().rounded(radiusOf("xs")).border(2).border_color(t.accent)));
          addChild(v_flex().id("filter-custom-range").mx(8).my(4).p(8).gap(6).flex_none().rounded(6).border_1().border_color(t.border).bg(t.chrome)
            .child(h_flex().gap(6).items_center()
              .child(dateField("filter-range-from", "from", view.rangeFrom, "From date"))
              .child(div().text_size(12).text_color(t.dim).child("to"))
              .child(dateField("filter-range-to", "to", view.rangeTo, "To date")))
            .when(Boolean(view.customError), (el) => el.child(div().text_size(11).text_color(t.ansi1).child(view.customError)))
            .child(h_flex().gap(6).justify_end()
              .child(rangeButton("cancel", button(t, "filter-range-cancel", { text: "Cancel", variant: "outline", size: "xs", surface: "card" }), (cx) => { closeRange(view); cx.notify(); }))
              .child(rangeButton("apply", button(t, "filter-range-apply", { text: "Apply", variant: "primary", size: "xs", surface: "card" }), (cx) => applyCustomRange(view, cx)))));
        }
      });
    }

    // Agent section.
    if (agents.length > 0) {
      addSection(() => {
        addChild(sectionHeader("Agent"));
        for (const item of agents) {
          const pic = programIcon(item.program, 16, item.checked ? t.foreground : t.muted) ?? svg("mods/t3-inbox/icons/circle-dashed.svg").size(16).text_color(item.checked ? t.foreground : t.dim);
          addChild(filterRow(item, {
            iconEl: pic,
            label: item.label,
            rowCount: item.rowCount,
            checked: item.checked,
          }));
        }
      });
    }

    // Machine section (only when multiple machines are known and at least one has matches or is selected).
    if (machineRows.length > 0) {
      addSection(() => {
        addChild(sectionHeader("Machine"));
        for (const item of machineRows) {
          const iconPath = item.machine === "" ? "mods/t3-inbox/icons/monitor.svg" : "mods/t3-inbox/icons/server.svg";
          addChild(filterRow(item, {
            iconEl: svg(iconPath).size(16).text_color(item.checked ? t.foreground : t.muted),
            label: item.label,
            rowCount: item.rowCount,
            checked: item.checked,
          }));
        }
      });
    }

    // Project section.
    if (showProjects) {
      addSection(() => {
        addChild(sectionHeader("Project"));
        addChild(h_flex().id("filter-project-search").mx(10).mb(4).h(30).pb(4).gap(8).flex_none().items_center().border_b_1().border_color(t.border)
          .on_mouse_down("left", (_e, cx) => { view.search.focus(); cx.stop_propagation(); })
          .child(svg("mods/t3-inbox/icons/search.svg").size(16).flex_none().text_color(t.dim))
          .child(Input.new(view.search).id("filter-project-input").flex_1().min_w(0).h_full().text_size(14).text_color(t.foreground).accessibility_label("Find a project")));
        if (projects.length > 0) {
          for (const item of projects) {
            addChild(filterRow(item, {
              iconEl: avatar(item.spaceId, item.label, 16),
              label: item.label,
              rowCount: item.rowCount,
              checked: item.checked,
              medium: true,
              also: (el) => el.when(Boolean(item.spaceId && props()?.menu), (r) => r.on_mouse_down("right", (_e, cx) => {
                view.scopeOpen = false;
                openMenu(view, "space", { id: item.spaceId }, cx, props().menu);
                cx.notify();
              })),
            }));
          }
        } else {
          addChild(div().px(10).py(8).text_center().text_size(12).text_color(t.dim).child("No projects match"));
        }
      });
    }
    addChild(div().id("inbox-filter-bottom-pad").flex_none().h(4));

    // Sticky footer: Clear filters.
    const clearIdx = active ? navItems.length : -1;
    if (active) navItems.push(CLEAR);
    const clearLit = active && view.scopeAt === clearIdx;
    const clearKeyRing = clearLit && view.scopeKeys && !view.subKeys && !rangeStop(view);
    const clearRow = h_flex().id("filter-clear").h(FILTER_ROW).px(8).gap(10).flex_none().items_center().rounded(6)
      .role("button").accessibility_label("Clear filters").when(clearKeyRing, (el) => el.aria_active_descendant())
      .when(!active, (el) => el.opacity(DISABLED).text_color(t.dim))
      .when(active && clearLit && !clearKeyRing, (el) => el.bg(t.selected).text_color(t.foreground))
      .when(clearKeyRing, (el) => el.bg(t.selected).border(2).border_color(t.accent).px(6).text_color(t.foreground))
      .when(active, (el) => el.cursor_pointer().text_color(clearLit ? t.foreground : alpha(t.foreground, "e6"))
        .on_hover((over, cx) => {
          if (over) { if (view.scopeAt !== clearIdx || view.scopeKeys) { view.scopeAt = clearIdx; view.scopeKeys = false; cx.notify(); } }
          else if (view.scopeAt === clearIdx && !view.scopeKeys) { view.scopeAt = -1; cx.notify(); }
        })
        .on_click((_e, cx) => { cx.stop_propagation(); clearAllFilters(view, cx); }))
      .child(h_flex().size(16).flex_none().items_center().justify_center()
        .child(svg("mods/t3-inbox/icons/x.svg").size(14).text_color(active ? t.muted ?? t.foreground : t.dim)))
      .child(div().flex_1().min_w(0).truncate().child("Clear filters"));

    const menuKind = view.subMenu;
    const subPanel = menuKind && subOptions.length > 0 ? div().id(`filter-subwrap-${menuKind}`)
      .flex_none().mt(51 + (menuKind === "grouping" ? 0 : FILTER_ROW)).pl(4)
      .on_hover((over) => { if (over) subLeft(subState); })
      .on_mouse_move((e, cx) => { subLeft(subState); if (e?.bounds) subState.sub = e.bounds; cx.stop_propagation(); })
      .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); })
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); })
      .on_click((_e, cx) => { cx.stop_propagation(); })
      .on_scroll_wheel((_e, cx) => { cx.stop_propagation(); })
      .child(v_flex().id(`filter-submenu-${menuKind}`).w(196).p(4).rounded(8)
        .bg(t.popover).border_1().border_color(t.border).shadow_lg().text_size(14)
        .children(subOptions.map((opt, si) => {
          const checked = menuKind === "grouping" ? activeGrouping === opt.id : activeOrdering === opt.id;
          const lit = view.subAt === si;
          const keyRing = lit && view.subKeys;
          return h_flex().id(`filter-${menuKind}-${opt.id}`).h(FILTER_ROW).px(8).gap(10).flex_none().items_center().rounded(6).cursor_pointer()
            .when(lit && !keyRing, (r) => r.bg(t.selected))
            .when(keyRing, (r) => r.bg(t.selected).border(2).border_color(t.accent).px(6))
            .on_hover((over, cx) => {
              if (over) { subLeft(subState); if (view.subAt !== si || view.subKeys) { view.subAt = si; view.subKeys = false; cx.notify(); } }
              else if (view.subAt === si && !view.subKeys) { view.subAt = -1; cx.notify(); }
            })
            .role("button").accessibility_label(opt.label).aria_selected(checked).when(keyRing, (r) => r.aria_active_descendant())
            .on_click((_e, cx) => {
              cx.stop_propagation();
              subLeft(subState);
              if (menuKind === "grouping") pickGrouping(view, opt.id, cx);
              else if (menuKind === "ordering") pickOrdering(view, opt.id, cx);
            })
            .child(h_flex().size(16).flex_none().items_center().justify_center()
              .child(svg(subIconPath(opt.icon)).size(16).text_color(checked ? t.foreground : t.muted)))
            .child(div().flex_1().min_w(0).truncate().when(checked, (l) => l.font_medium()).text_color(checked || lit ? t.foreground : alpha(t.foreground, "e6")).child(opt.label))
            .child(h_flex().w(14).flex_none().items_center().justify_end()
              .when(checked, (c) => c.child(svg("mods/t3-inbox/icons/check.svg").size(14).text_color(t.foreground))));
        }))) : null;

    const enterSubmenu = (kind, cx) => {
      const opts = kind === "grouping" ? groupingOptions : ORDERING_OPTIONS;
      const curId = kind === "grouping" ? activeGrouping : activeOrdering;
      const hit = opts.findIndex((o) => o.id === curId);
      view.subMenu = kind;
      view.subAt = hit >= 0 ? hit : 0;
      view.subKeys = true;
      subOpened(subState, kind, null, "right");
      view.filterFocus?.focus();
      cx.stop_propagation();
      cx.notify();
    };

    const mainPanel = v_flex().id("inbox-scope-panel").w(288).mt(4).rounded(8)
      .bg(t.popover).border_1().border_color(t.border).shadow_lg().text_size(14)
      .when(Boolean(view.filterFocus), (el) => el.track_focus(view.filterFocus))
      .key_context("T3InboxFilter")
      .on_action("t3_inbox_filter_tab", (_e, cx) => { cx.stop_propagation(); filterTab(view, cx); })
      .on_action("t3_inbox_filter_tab_back", (_e, cx) => { cx.stop_propagation(); filterTab(view, cx, true); })
      .on_key_down((e, cx) => {
        // Asked of the panel: an input tells of its focus late, and a key both answered would act twice.
        const inInput = !view.filterFocus?.is_focused();
        if (e.key === "escape") {
          if (view.subMenu) { view.subMenu = null; view.subAt = -1; view.subKeys = false; subOpened(subState, null); cx.stop_propagation(); cx.notify(); return; }
          if (view.customOpen) { closeRange(view); view.filterFocus?.focus(); cx.stop_propagation(); cx.notify(); return; }
          if (inInput) {
            if (view.scopeAt < 0) view.scopeAt = 0;
            view.scopeKeys = true;
            view.filterFocus?.focus();
            cx.stop_propagation();
            cx.notify();
            return;
          }
          view.scopeOpen = false;
          cx.stop_propagation();
          cx.notify();
          return;
        }
        if (e.key === "tab" && noMod(e) && view.customOpen) { cx.stop_propagation(); filterTab(view, cx, Boolean(e.modifiers?.shift)); return; }
        if (rangeStop(view)) return;
        const allowVim = !inInput;
        const justSubmitted = Date.now() - (view.filterHandledSubmitAt ?? 0) < 50;
        if (allowVim && noMod(e) && e.key === "/") {
          view.titleInput?.focus();
          cx.stop_propagation();
          cx.notify();
          return;
        }
        if (view.subMenu && view.subKeys && subOptions.length > 0) {
          if (navLeft(e, allowVim)) {
            view.subMenu = null; view.subAt = -1; view.subKeys = false; subOpened(subState, null);
            cx.stop_propagation(); cx.notify(); return;
          }
          const subTo = navStep(e, view.subAt, subOptions.length, allowVim);
          if (subTo >= 0) {
            view.subAt = subTo;
            cx.stop_propagation(); cx.notify(); return;
          }
          if (!inInput && !justSubmitted && (e.key === "enter" || (allowVim && e.key === "space")) && view.subAt >= 0 && view.subAt < subOptions.length) {
            const opt = subOptions[view.subAt];
            if (view.subMenu === "grouping") pickGrouping(view, opt.id, cx);
            else pickOrdering(view, opt.id, cx);
            cx.stop_propagation(); return;
          }
        }
        if ((navRight(e, allowVim) || (inInput && e.key === "right")) && view.scopeAt >= 0 && navItems[view.scopeAt]?.kind === "submenu") {
          enterSubmenu(navItems[view.scopeAt].value, cx);
          return;
        }
        const to = navStep(e, view.scopeAt, navItems.length, allowVim);
        if (to >= 0) {
          view.scopeAt = to;
          view.scopeKeys = true;
          if (navItems[to]?.kind !== "submenu") { view.subMenu = null; view.subAt = -1; view.subKeys = false; subOpened(subState, null); }
          const scrollAt = scrollIndices.get(to);
          if (scrollAt !== undefined) view.filterScroll?.scroll_to_item(scrollAt);
          cx.stop_propagation();
          cx.notify();
          return;
        }
        if (!inInput && !justSubmitted && (e.key === "enter" || (allowVim && e.key === "space")) && view.scopeAt >= 0 && view.scopeAt < navItems.length) {
          const item = navItems[view.scopeAt];
          if (item.kind === "submenu") { enterSubmenu(item.value, cx); return; }
          activateFilterItem(view, item, cx);
          cx.stop_propagation();
        }
      })
      .child(titleBox)
      .child(divider())
      .child(displayHeader)
      .child(scrollBody)
      .child(v_flex().id("inbox-filter-footer").flex_none().border_t_1().border_color(t.border).p(4).child(clearRow));

    // Keep the submenu inside Popover's layout bounds so clicks in it are never treated as outside-click dismissals.
    return h_flex().id("inbox-scope-wrap").items_start().child(mainPanel).when(Boolean(subPanel), (el) => el.child(subPanel));
  };

  const filter = Popover.new("inbox-scope-menu").anchor("top_left").open(view.scopeOpen)
    .when(Boolean(view.filterFocus), (el) => el.track_focus(view.filterFocus))
    .on_open_change((open, cx) => {
      view.scopeOpen = open;
      if (view.subState) subLeft(view.subState);
      view.subState = {};
      if (open) {
        view.scopeAt = -1;
        view.scopeKeys = false;
        view.subMenu = null;
        view.subAt = -1;
        view.subKeys = false;
        view.titleInput.set_value(view.titleFilter ?? "");
        view.search.set_value("");
        view.refreshKnownAgents?.(cx);
        (view.titleInput ?? view.filterFocus)?.focus();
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
    .trigger(stop(view, t, "inbox-scope", button(t, "inbox-scope", {
      size: triggerSize,
      wide: multiSpaces,
      hot: view.hot === "inbox-scope",
      on: view.scopeOpen,
      label: summary,
      ...(onlyMachine ? { color: t.accent } : {}),
      ...(hasCountBadge ? { text: String(countTotal), color: t.accent } : {}),
      icon: onlySpaces ? undefined : onlyMachine ? (selectedMachines[0] === "" ? "mods/t3-inbox/icons/monitor.svg" : "mods/t3-inbox/icons/server.svg") : "mods/t3-inbox/icons/list-filter.svg",
    }).when(multiSpaces, (el) => el.px(5)).on_hover(glow(view, "inbox-scope"))
      .when(onlySpaces, (el) => el.child(multiSpaces
        ? h_flex().id("inbox-scope-spaces").gap(2).items_center()
          .children(shownSpaces.map((s) => avatar(s.id, s.name, 14)))
          .when(extraSpaces > 0, (row) => row.child(div().id("inbox-scope-spaces-more").flex_none().pl(1).text_size(11).font_medium().text_color(t.muted).child(`+${extraSpaces}`)))
        : avatar(scopedItems[0].id, scopedItems[0].name, 16))), radiusOf(triggerSize)))
    .when(view.scopeOpen, (el) => el.content(panel()));

  const search = stop(view, t, "inbox-search", h_flex().id("inbox-search-field").flex_1().min_w(0).h(32).px(8).gap(8)
    .items_center().rounded(6).text_size(14).font_medium().hover((s) => s.bg(t.hover))
    .when(view.inlineFocused, (el) => el.bg(t.hover))
    .on_mouse_down("left", (_e, cx) => { view.inlineInput.focus(); cx.stop_propagation(); })
    .when(Boolean(view.inline.query), (el) => el.key_context("InboxSearch")
      .on_action(SEARCH_KEYS[0].action, (_e, cx) => view.inlineStep("up", cx))
      .on_action(SEARCH_KEYS[1].action, (_e, cx) => view.inlineStep("down", cx))
      .on_action(SEARCH_KEYS[2].action, (_e, cx) => view.clearInline(cx, true)))
    .child(svg("mods/t3-inbox/icons/search.svg").size(16).flex_none().text_color(t.dim))
    .child(Input.new(view.inlineInput).id("inbox-search-input").flex_1().min_w(0).h_full().text_size(14)
      .text_color(t.foreground).accessibility_label("Search Inbox"))
    .when(Boolean(view.inline.query), (el) => el.child(stop(view, t, "inbox-search-clear", button(t, "inbox-search-clear", { size: "micro", icon: "mods/t3-inbox/icons/x.svg", label: "Clear search",
      hot: view.hot === "inbox-search-clear" }).mr(-4).on_hover(glow(view, "inbox-search-clear"))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => view.clearInline(cx, true)), radiusOf("micro")))),
    6, { enter: () => view.inlineInput.focus() });

  const idleCount = model.idle?.length ?? 0;
  const idleSize = idleCount > 0 ? "compact" : "sm";
  const idleLabel = idleCount > 0 ? `Next idle agent (${idleCount})` : "No idle agents";
  const idleBtn = tip(view, t, "inbox-idle-villager", idleLabel,
    stop(view, t, "inbox-idle-villager", button(t, "inbox-idle-villager", {
      size: idleSize,
      icon: "mods/t3-inbox/icons/idle-villager.svg",
      label: idleLabel,
      hot: view.hot === "inbox-idle-villager",
      disabled: idleCount === 0,
      ...(idleCount > 0 ? { text: String(idleCount), color: t.ansi3 } : {}),
    }).on_hover(glow(view, "inbox-idle-villager"))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .when(idleCount > 0, (el) => el.on_click((_e, cx) => { cx.stop_propagation(); run("t3-tabs.idle-next"); })),
    radiusOf(idleSize)),
    idleCount > 0 ? { action: "t3-tabs.idle-next", below: true } : { below: true });

  const top = h_flex().id("inbox-top").h(32).px(8).gap(4).flex_none().items_center()
    .child(search)
    .child(h_flex().flex_none().items_center()
      .when(!model.sharedFilter, (el) => el.child(tip(view, t, "inbox-scope", summary, filter, { off: view.scopeOpen, below: true })))
      .child(idleBtn)
      .child(tool("inbox-new-space", "New space", "folder-plus", newSpaceButton(props()?.newMenu, sp)))
      .child(tool("inbox-new-tab", "New tab in…", "square-pen", { closed: closedKey(props()?.newMenu ?? "new-menu"), onOpen: () => run("mod.open", { name: props()?.newMenu ?? "new-menu" }) })));

  return top;
}
