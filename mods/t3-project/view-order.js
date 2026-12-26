// Shared Grouping and Ordering definitions and day-based Updated buckets for Inbox and Lists.

const VIEW_ORDER_DAY = 86400000;

export const GROUPING_OPTIONS = [
  { id: "space", label: "Space", icon: "folder" },
  { id: "updated", label: "Updated", icon: "clock" },
  { id: "status", label: "Status", icon: "circle-dashed" },
  { id: "machine", label: "Machine", icon: "server" },
];

export const ORDERING_OPTIONS = [
  { id: "priority", label: "Priority", icon: "arrow-up-wide-narrow" },
  { id: "updated", label: "Updated", icon: "clock" },
];

export const UPDATED_BUCKETS = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "3d", label: "Last 3 days" },
  { id: "7d", label: "Last 7 days" },
  { id: "older", label: "Older" },
];

const VALID_GROUPING = new Set(["none", ...GROUPING_OPTIONS.map((o) => o.id)]);
const VALID_ORDERING = new Set(ORDERING_OPTIONS.map((o) => o.id));

export function normalizeGrouping(value, fallback = "none") {
  return typeof value === "string" && VALID_GROUPING.has(value) ? value : fallback;
}

export function normalizeOrdering(value, fallback = "priority") {
  if (value === "status") return "priority";
  return typeof value === "string" && VALID_ORDERING.has(value) ? value : fallback;
}

export function effectiveGrouping(value, knownMachines, fallback = "none") {
  const g = normalizeGrouping(value, fallback);
  return g === "machine" && (knownMachines?.length ?? 0) <= 1 ? fallback : g;
}

export function groupingLabel(id) {
  return GROUPING_OPTIONS.find((o) => o.id === id)?.label ?? "None";
}

export function orderingLabel(id) {
  const norm = normalizeOrdering(id, "priority");
  return ORDERING_OPTIONS.find((o) => o.id === norm)?.label ?? "Priority";
}

function localDayStart(ms) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function updatedBucket(ms, now) {
  if (!ms || ms <= 0) return UPDATED_BUCKETS[4];
  const today = localDayStart(now);
  if (ms >= today) return UPDATED_BUCKETS[0];
  if (ms >= today - VIEW_ORDER_DAY) return UPDATED_BUCKETS[1];
  if (ms >= today - 3 * VIEW_ORDER_DAY) return UPDATED_BUCKETS[2];
  if (ms >= today - 7 * VIEW_ORDER_DAY) return UPDATED_BUCKETS[3];
  return UPDATED_BUCKETS[4];
}
