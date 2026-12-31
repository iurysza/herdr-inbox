// The Crew tab's own seam: `nexus log`, every reminder, and Clockwork's jobs that are no project's, read into what the tab says.
// Pure; the room's crew and reminders are room-model.js's.
import { crewIsScheduled, crewResult, crewScheduleOn, untilText } from "./room-model.js";
import { formatSchedule } from "./schedule.js";
import { relAge } from "./model.js";

export const SCHEDULE_VIEWS = [["agents", "Agents"], ["reminders", "Reminders"], ["log", "Log"]];
export const SCHEDULE_SCOPES = [["project", "This project"], ["all", "All projects"]];
export const LOG_KINDS = [["all", "All"], ["crew", "Crew"], ["reminder", "Reminders"], ["task", "Jobs"], ["press", "Press"]];
export const KIND_BADGE = { crew: "Crew", reminder: "Reminder", task: "Job", press: "Press" };

const str = (v) => (typeof v === "string" ? v.trim() : "");
const arr = (v) => (Array.isArray(v) ? v : []);
const at = (iso) => Date.parse(str(iso)) || 0;

// ---- `nexus log` ----

/** `slug` "" is every project. Jobs (nexus's kind `task`) and Press belong to none, so a project's log never has them. */
export const logArgs = (slug, kind = "all") => ["log", ...(slug ? ["--project", slug] : []), ...(kind === "all" ? [] : ["--kind", kind]), "--limit", "100", "--json"];
// --all: without it, listing deletes the ones that have ended.
export const REMINDERS_ARGS = ["remind", "list", "--all", "--json"];
export const TASKS_ARGS = ["job", "list", "--json"];

function normalizeEntry(e) {
  const kind = str(e?.kind), when = at(e?.ts), artifact = str(e?.artifact);
  if (!(kind in KIND_BADGE) || !when) return null;
  return { kind, at: when, ts: str(e.ts), project: str(e.project), name: str(e.name), status: str(e.status), summary: str(e.summary), ms: Math.max(0, Number(e.durationMs) || 0), artifact: artifact.startsWith("/") ? artifact : "", runId: str(e.runId) };
}
/** `{ entries, warnings }`, newest first as nexus gives them; null for what isn't a log. */
export const normalizeLog = (raw) => (Array.isArray(raw?.entries) ? { entries: raw.entries.map(normalizeEntry).filter(Boolean), warnings: arr(raw.warnings).map(str).filter(Boolean) } : null);

const TONES = { ok: "good", fired: "good", skipped: "warn", deferred: "warn", blocked: "warn", failed: "bad", running: "accent" };
/** The word an entry ended on and its tone. A blocked run is still `running` to nexus, but it waits on someone. */
export function entryStatus(e) {
  const word = e.status === "running" && e.summary.startsWith("blocked: ") ? "blocked" : e.status;
  return { word, tone: TONES[word] ?? "dim" };
}

const SKIPS = {
  unchanged_head: "nothing changed since its last run", max_runs_per_day: "it had its runs for the day", max_concurrent_recurring: "too many scheduled runs were active",
  noop_backoff: "it found nothing lately, so it runs less often", quiet_hours: "it was in its quiet hours", paused: "it was paused",
};
/** nexus's `<reason>` or `<reason>: <detail>` in words, `brief` without the detail; any other summary as it is. */
export function entryText(e, brief = false) {
  if (e.status === "running") return e.summary.replace(/^blocked: /, "");
  const m = e.status === "skipped" && /^([a-z]+(?:_[a-z]+)*)(?:: (.+))?$/.exec(e.summary);
  if (!m) return e.summary;
  const why = SKIPS[m[1]] ?? m[1].replace(/_/g, " ");
  return `${why.charAt(0).toUpperCase()}${why.slice(1)}${m[2] && !brief ? ` (${m[2]})` : ""}`;
}
/** Whose it is. `titles` has the roles' own, by `<slug>/<id>`, for those read; a reminder's id is `rem--<slug>--<code>`. */
export const entryName = (e, titles = {}) => e.kind === "crew" ? titles[`${e.project}/${e.name}`] || e.name.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ")
  : e.kind === "reminder" ? `Reminder ${e.name.split("--").at(-1)}`
    : e.kind === "press" ? { "front-page": "Front Page", weekly: "Weekly Edition" }[e.name] ?? e.name : e.name;

export function durationText(ms) {
  const s = Math.round(ms / 1000), m = Math.floor(s / 60);
  return !ms ? "" : s < 1 ? "<1s" : s < 60 ? `${s}s` : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (n) => String(n).padStart(2, "0");
export const clockText = (ms) => { const d = new Date(ms); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
export function dayText(ms, now = Date.now()) {
  const d = new Date(ms), n = new Date(now), ago = (days) => new Date(n.getFullYear(), n.getMonth(), n.getDate() - days).toDateString() === d.toDateString();
  return ago(0) ? "Today" : ago(1) ? "Yesterday" : `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() === n.getFullYear() ? "" : ` ${d.getFullYear()}`}`;
}
/** The log by day, on this computer's clock. */
export function logDays(entries, now = Date.now()) {
  const days = [];
  for (const e of entries) {
    const title = dayText(e.at, now);
    if (days.at(-1)?.title !== title) days.push({ title, entries: [] });
    days.at(-1).entries.push(e);
  }
  return days;
}

// ---- What a role or a task says of itself ----

/** When it runs: its schedule in words, and what stands in the way or comes next. */
export function crewWhen(c, now = Date.now()) {
  const on = crewScheduleOn(c), until = at(c.pausedUntil);
  const paused = c.paused && `paused${until ? ` until ${dayText(until, now) === "Today" ? "" : `${dayText(until, now)} `}${clockText(until)}` : ""}`;
  if (!crewIsScheduled(c)) return [c.triggers.includes("event") && !c.triggers.includes("lead") ? "On events" : "When the Lead asks", paused].filter(Boolean).join(", ");
  const next = untilText(c.nextRunAt, now);
  const state = paused || (c.clockworkState === "unavailable" ? "scheduler unavailable" : c.clockworkState === "drift" ? "change not applied yet" : !on ? "off" : next && `next ${next}`);
  return [formatSchedule(c.schedule) || "On a schedule", state].filter(Boolean).join(", ");
}

const ago = (ms, now) => { const age = relAge(new Date(ms).toISOString(), now); return age === "now" ? "just now" : `${age} ago`; };
const ENDED = { skipped: "Skipped", failed: "Failed", blocked: "Blocked", deferred: "Put off" };
/** How it last went, from its newest log entry. The room's `lastRun` leaves out skips, so it is only for a run the log doesn't reach. */
export function lastRunText(entry, lastRun, now = Date.now()) {
  const ran = at(lastRun?.at), result = crewResult(lastRun);
  // nexus's times have whole seconds, and the two are taken a moment apart.
  if (!entry || ran > entry.at + 60000) return ran ? { text: `Ran ${ago(ran, now)}${result ? `: ${result}` : ""}`, tone: result === "violated" ? "bad" : "dim" } : { text: "Never run", tone: "dim" };
  const { word, tone } = entryStatus(entry);
  if (word === "running") return { text: `Started ${ago(entry.at, now)}`, tone };
  if (!(word in ENDED)) return { text: `Ran ${ago(entry.at, now)}${result && lastRun.runId === entry.runId ? `: ${result}` : ""}`, tone: "dim" };
  const why = entryText(entry, true);
  return { text: `${ENDED[word]} ${ago(entry.at, now)}${why ? `: ${why.charAt(0).toLowerCase()}${why.slice(1)}` : ""}`, tone };
}

// ---- Clockwork's own jobs ----

/** The jobs that are neither a crew role's (`proj--`) nor a reminder's (`rem--`): on first, then by name. Null when it didn't answer. */
export function normalizeTasks(raw) {
  if (!Array.isArray(raw?.jobs)) return null;
  return raw.jobs.map((j) => ({ id: str(j?.job), on: j?.activation === "enabled", schedule: str(j?.schedule), next: str(j?.state?.next_run) }))
    .filter((j) => j.id && !/^(proj|rem)--/.test(j.id)).sort((a, b) => Number(b.on) - Number(a.on) || (a.id < b.id ? -1 : 1));
}
export function taskWhen(task, now = Date.now()) {
  const next = untilText(task.next, now);
  return [formatSchedule(task.schedule) || "On a schedule", !task.on ? "off" : next && `next ${next}`].filter(Boolean).join(", ");
}
