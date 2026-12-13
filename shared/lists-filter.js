// Shared Lists filter state (t3.listsFilter) and matching rules for Spaces and Agents.
import { shared, setShared } from "herdr";
import { KEY } from "./store.js";
import { normalizeGrouping, normalizeOrdering } from "./view-order.js";

export const FILTER_DAY = 86400000;
export const PROJECT_KEY_PREFIX = "project:";

export const UPDATED_OPTIONS = [
  { id: "today", label: "Today" },
  { id: "3d", label: "Last 3 days" },
  { id: "7d", label: "Last 7 days" },
  { id: "30d", label: "Last 30 days" },
  { id: "custom", label: "Custom range..." },
];

export const EMPTY_LISTS_FILTER = Object.freeze({
  titleQuery: "",
  notSeen: false,
  updated: null,
  customRange: null,
  agentFilter: [],
  machine: [],
  scope: [],
  leadsOnly: false,
  projectSlug: [],
  grouping: null,
  ordering: "priority",
});

export const fold = (text) => String(text ?? "").normalize("NFC").toLowerCase().trim().replace(/\s+/gu, " ");
const letterOrDigit = /[\p{L}\p{N}]/u;
const cjk = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/u;

export function matchQuality(value, query, midWord) {
  const text = fold(value ?? "");
  if (!query) return 1;
  if (text === query) return 1.5;
  let best = 0;
  for (let i = text.indexOf(query); i !== -1; i = text.indexOf(query, i + 1)) {
    if (i === 0 || cjk.test(text[i]) || !letterOrDigit.test(text[i - 1]) || !letterOrDigit.test(query[0])) {
      const end = i + query.length;
      if (end === text.length || cjk.test(text[end]) || !letterOrDigit.test(text[end])) return 1;
      best = Math.max(best, 0.8);
    } else if (midWord && query.length >= 4) best = Math.max(best, 0.3);
  }
  return best;
}

export function normalizeMachines(value) {
  if (Array.isArray(value)) return [...new Set(value.filter((m) => typeof m === "string"))];
  if (typeof value === "string") return [value];
  return [];
}

export function activeMachines(selected, known) {
  return known.length > 1 ? normalizeMachines(selected).filter((m) => known.includes(m)) : [];
}

// The filter counts call this per entry per row with one `now`; two Dates each is most of the filter's render cost.
let dayFor = NaN, dayStart = 0;
export function startOfLocalDay(ms) {
  if (ms === dayFor) return dayStart;
  const d = new Date(ms);
  dayFor = ms;
  dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return dayStart;
}

export function formatIsoDate(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDateRange(fromStr, toStr) {
  const parse = (s, endOfDay) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((s ?? "").trim());
    if (!m) return null;
    const y = Number(m[1]), mo = Number(m[2]) - 1, d = Number(m[3]);
    const dt = endOfDay ? new Date(y, mo, d, 23, 59, 59, 999) : new Date(y, mo, d, 0, 0, 0, 0);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo || dt.getDate() !== d) return null;
    return dt.getTime();
  };
  const from = parse(fromStr, false), to = parse(toStr, true);
  if (from === null || to === null || from > to) return null;
  return { from, to, fromText: fromStr.trim(), toText: toStr.trim() };
}

export function matchesUpdated(activityAt, updated, customRange, now) {
  if (!updated) return true;
  if (!activityAt || activityAt <= 0) return false;
  if (updated === "today") return activityAt >= startOfLocalDay(now);
  if (updated === "3d") return activityAt >= now - 3 * FILTER_DAY;
  if (updated === "7d") return activityAt >= now - 7 * FILTER_DAY;
  if (updated === "30d") return activityAt >= now - 30 * FILTER_DAY;
  if (updated === "custom") return Boolean(customRange && activityAt >= customRange.from && activityAt <= customRange.to);
  return true;
}

export function entryProgram(a) {
  const key = a.program?.key || a.app || "agent";
  const name = a.program?.name || a.app || "Agent";
  return { key, name, icon: a.program?.icon ?? null, tint: Boolean(a.program?.tint) };
}

// What `proj` labels a terminal with: `project=<slug>` on a project's Lead and workers, `project.role=lead` on its Lead.
export function projectLabels(term) {
  const labels = term?.labels ?? {};
  return { lead: labels["project.role"] === "lead", projectSlug: typeof labels.project === "string" ? labels.project.trim() : "" };
}

export function projectSlugChoices(entries, selected = []) {
  const slugs = new Set(selected);
  for (const e of entries) if (e.projectSlug) slugs.add(e.projectSlug);
  return [...slugs].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

const strings = (value) => Array.isArray(value) ? [...new Set(value.filter((v) => typeof v === "string" && v))] : [];

export function normalizeListsFilter(raw) {
  if (!raw || typeof raw !== "object") return { ...EMPTY_LISTS_FILTER, agentFilter: [], machine: [], scope: [], projectSlug: [] };
  const customRange = raw.customRange && typeof raw.customRange === "object" && typeof raw.customRange.from === "number" && typeof raw.customRange.to === "number"
    ? raw.customRange : null;
  const updated = typeof raw.updated === "string" && raw.updated && (raw.updated !== "custom" || customRange) ? raw.updated : null;
  return {
    titleQuery: typeof raw.titleQuery === "string" ? raw.titleQuery : "",
    notSeen: Boolean(raw.notSeen),
    updated,
    customRange,
    agentFilter: Array.isArray(raw.agentFilter) ? [...new Set(raw.agentFilter.filter((k) => typeof k === "string"))] : [],
    machine: normalizeMachines(raw.machine),
    scope: Array.isArray(raw.scope) ? [...new Set(raw.scope.filter((id) => typeof id === "string"))] : [],
    leadsOnly: Boolean(raw.leadsOnly),
    projectSlug: strings(raw.projectSlug),
    grouping: raw.grouping == null ? null : normalizeGrouping(raw.grouping, null),
    ordering: normalizeOrdering(raw.ordering, "priority"),
  };
}

export function readListsFilter() {
  return normalizeListsFilter(shared(KEY.listsFilter));
}

export function writeListsFilter(patch) {
  const next = normalizeListsFilter({ ...readListsFilter(), ...patch });
  setShared(KEY.listsFilter, next);
  return next;
}

export function clearListsFilter() {
  const cur = readListsFilter();
  const next = { ...EMPTY_LISTS_FILTER, agentFilter: [], machine: [], scope: [], projectSlug: [], grouping: cur.grouping, ordering: cur.ordering };
  setShared(KEY.listsFilter, next);
  return next;
}

export function effectiveListsFilter(raw, known, sp) {
  const f = normalizeListsFilter(raw);
  const liveIds = new Set(sp.map((s) => s.id));
  return {
    ...f,
    machine: activeMachines(f.machine, known),
    scope: f.scope.filter((id) => id.startsWith(PROJECT_KEY_PREFIX) || liveIds.has(id)),
  };
}

export function matchesAgentFilters(entry, filters, now, omit = null) {
  const { machine = [], scope = [], titleQuery = "", notSeen = false, updated = null, customRange = null, agentFilter = [] } = filters;
  const machines = normalizeMachines(machine);
  if (omit !== "machine" && machines.length && !machines.includes(entry.machine)) return false;
  if (omit !== "title" && titleQuery) {
    const q = fold(titleQuery);
    if (q && matchQuality(entry.title, q, true) === 0 && matchQuality(entry.branch, q, false) === 0 && matchQuality(entry.spaceName, q, false) === 0) return false;
  }
  if (!matchesProjectLabels(entry, filters, omit)) return false;
  if (omit !== "notSeen" && notSeen && !entry.notSeen) return false;
  if (omit !== "updated" && updated && !matchesUpdated(entry.activityAt, updated, customRange, now)) return false;
  if (omit !== "agent" && agentFilter.length && !agentFilter.includes(entry.programKey)) return false;
  if (omit !== "scope" && scope.length && !scope.includes(entry.space)) return false;
  return true;
}

// Leads only and Project team: label facets, so they match across spaces and machines.
export function matchesProjectLabels(entry, { leadsOnly = false, projectSlug = [] }, omit = null) {
  if (omit !== "lead" && leadsOnly && !entry.lead) return false;
  if (omit !== "projectSlug" && projectSlug?.length && !projectSlug.includes(entry.projectSlug)) return false;
  return true;
}

export function matchesSpaceFilters(space, { branch = "", repoName = "" } = {}, filters) {
  const { machine = [], scope = [], titleQuery = "" } = filters;
  const machines = normalizeMachines(machine);
  if (machines.length && !machines.includes(space.machine ?? "")) return false;
  if (scope.length && !scope.includes(space.id)) return false;
  if (titleQuery) {
    const q = fold(titleQuery);
    if (q && matchQuality(space.name, q, true) === 0 && matchQuality(branch, q, false) === 0 && matchQuality(repoName, q, false) === 0) return false;
  }
  return true;
}

export function hasActiveListsFilters(filters) {
  if (!filters) return false;
  return Boolean(filters.titleQuery || filters.notSeen || filters.leadsOnly || filters.updated || filters.agentFilter?.length || filters.scope?.length || filters.projectSlug?.length || normalizeMachines(filters.machine).length);
}

export function activeListsFilterCount(filters) {
  if (!filters) return 0;
  return (filters.titleQuery ? 1 : 0)
    + (filters.notSeen ? 1 : 0)
    + (filters.leadsOnly ? 1 : 0)
    + (filters.updated ? 1 : 0)
    + (filters.agentFilter?.length ?? 0)
    + (filters.scope?.length ?? 0)
    + (filters.projectSlug?.length ?? 0)
    + normalizeMachines(filters.machine).length;
}
