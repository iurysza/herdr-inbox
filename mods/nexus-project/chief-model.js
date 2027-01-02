// The Chief's overview, `nexus chief brief --json`'s `overview` v1, sorted into what the page says. Pure.
// Every string in it is text to show: `source` is a label, never something to open or run.
import { cliError, parseJson, relAge } from "./model.js";
import { safeHttpUrl, untilText } from "./room-model.js";
import { clockText, dayText } from "./schedule-model.js";

export const CHIEF_ARGS = ["chief", "brief", "--json"];
/** The open requests with their Leads' answers, which the brief leaves out. An older nexus refuses it. */
export const REQUESTS_ARGS = ["requests", "--all", "--open", "--json"];
const VERSION = 1;

const str = (v, max = 400) => {
  const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};
const words = (s) => s.replace(/[_-]+/g, " ").trim().replace(/^./, (c) => c.toUpperCase());

const TONES = { blocked: "warn", "needs-iury": "warn", uncertain: "warn", failed: "bad" };
const ENDED = ["done", "completed", "cancelled", "expired"];
/** What its section's name already says of it. */
const PLAIN = ["needs-iury", "open", "scheduled"];
/** nexus's own allowance before a run that hasn't started is overdue. */
const LATE = 2 * 60000;

const normalizeItem = (raw) => {
  const id = str(raw?.id), title = str(raw?.title);
  return id && title ? { id, title, project: str(raw.project), kind: str(raw.kind), status: str(raw.status).toLowerCase(), at: Date.parse(str(raw.at)) || 0, owner: str(raw.owner), source: str(raw.source) } : null;
};

const SLUG = /^[a-z0-9][a-z0-9._-]*$/i;

/** The project and task of a request's item id, `request:<slug>:<task>`; null for any other item. */
export function requestOf(id) {
  const m = /^request:([^:]+):([^\s:]+)$/.exec(id);
  return m && SLUG.test(m[1]) && !m[2].startsWith("-") ? { slug: m[1], task: m[2] } : null;
}

/** nexus has no way to reopen a request, so the page asks for a second press before running this. */
export function closeRequestArgs(id) {
  const r = requestOf(id);
  return r ? { argv: ["requests", r.slug, "--close", r.task, "--reason", "Closed from the Chief's page", "--json"] } : { error: "This item isn't a request." };
}

/** Starts a stopped Lead where it lives, leaving the person on this page. */
export const wakeArgs = (slug) => (SLUG.test(slug) ? { argv: ["lead", slug, "--no-focus", "--json"] } : { error: "Invalid project slug." });

/** REQUESTS_ARGS's answer by item id; null when it can't be read. */
export function readRequests(res) {
  const raw = parseJson(res);
  if (!Array.isArray(raw?.requests)) return null;
  return new Map(raw.requests.filter((r) => str(r?.project) && str(r?.taskId)).map((r) => [`request:${str(r.project)}:${str(r.taskId)}`,
    { reply: str(r.replySummary, 2000), status: str(r.replyStatus), cardId: str(r.cardId) }]));
}

/** The brief's roster without the Chief itself: who leads each project, and the question that waits there. */
const normalizeProjects = (list) => (Array.isArray(list) ? list : []).filter((p) => SLUG.test(str(p?.slug)) && p.slug !== "chief" && p.kind !== "chief").map((p) => ({
  slug: str(p.slug), name: str(p.name) || str(p.slug), state: str(p.state).toLowerCase(), lead: str(p.lead), summary: str(p.summary),
  question: str(p.waitingQuestion), blocked: str(p.blockedReason), thread: safeHttpUrl(p.inboxThreadUrl) }));

const ZONED = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/i;

/**
 * What nexus's `advice` says puts its top item first, null unless every stated part can be read and named. Its `reasons` are
 * prose with raw ids, so only `basis` counts. `priorityFrom` and `dueFrom` are the items it blocks that lend it theirs.
 */
function readFirst(advice, ranked, shown) {
  const top = advice?.ranked?.[0], b = top?.basis, item = ranked.find((x) => x.id === str(top?.id));
  if (!b || typeof b !== "object" || !item || item.status === "uncertain" || advice.warnings?.length) return null;
  const { priority = "", dueAt = "", unblocks = 0 } = b, due = ZONED.test(dueAt) ? Date.parse(dueAt) : 0;
  if (!["", "high", "normal", "low"].includes(priority) || (dueAt !== "" && !due) || !Number.isInteger(unblocks) || unblocks < 0) return null;
  if ((b.priorityFrom && !priority) || (b.dueFrom && !due)) return null;
  const nameOf = (from) => { if (!from || from === item.id) return ""; const x = shown.find((y) => y.id === from); return x && x.title !== x.id ? x.title : null; };
  // Only a high priority puts anything first.
  const high = priority === "high", highFor = nameOf(b.priorityFrom), dueFor = nameOf(b.dueFrom);
  return highFor === null || dueFor === null || !(high || due || unblocks) ? null : { id: item.id, high, highFor, due, dueFor, unblocks };
}

const sentence = (parts) => parts.filter(Boolean).join(" · ").replace(/^./, (c) => c.toUpperCase());
const cut = (title, max) => { const c = [...title]; return c.length > max ? `${c.slice(0, max - 1).join("").trimEnd()}…` : title; };
const counted = (n) => `unblocks ${n} ${n === 1 ? "item" : "items"}`;

/** `first` in full, for the hover label; "" without one. */
export function whyFirstFull(first, now = Date.now()) {
  if (!first) return "";
  const { high, highFor, due, dueFor, unblocks } = first, lent = (title) => (title ? ` for “${title}”` : "");
  const when = due && `${due < now ? "overdue since" : "due"} ${dayText(due, now).replace(/^(Today|Yesterday)$/, (d) => d.toLowerCase())} ${clockText(due)}`;
  const stated = high && due && highFor === dueFor ? [`high priority, ${when}${lent(dueFor)}`] : [high && `high priority${lent(highFor)}`, due && `${when}${lent(dueFor)}`];
  return sentence([...stated, unblocks && counted(unblocks)]);
}

/** `first` short enough for two lines of the narrowest panel: what it blocks is named with what that lends it, and long titles are cut. */
export function whyFirst(first, now = Date.now()) {
  if (!first) return "";
  const { high, highFor, due, dueFor, unblocks } = first, day = due ? dayText(due, now) : "";
  const date = day === "Today" ? `today ${clockText(due)}` : day.replace(/^\w+ (?=\d)/, ""), late = due && due < now;
  const own = [high && !highFor && "high priority", due && !dueFor && (late ? "overdue" : `due ${date}`)].filter(Boolean).join(", ");
  const lenders = [...new Set([high && highFor, due && dueFor].filter(Boolean))], more = lenders.length > 1 ? 0 : unblocks - lenders.length;
  const named = lenders.map((title) => `“${cut(title, lenders.length > 1 ? 16 : 24)}” (${[title === highFor && "high priority", title === dueFor && (late ? "overdue" : date)].filter(Boolean).join(", ")})`);
  return sentence([own, lenders.length ? `blocks ${named.join(" and ")}${more > 0 ? ` and ${more} more` : ""}` : unblocks && counted(unblocks)]);
}

/**
 * A run of CHIEF_ARGS as one of: `ok` with its sections; `legacy`, a nexus from before the overview; `newer`, one this page
 * can't read; `failed` with why. `gaps` is what couldn't be read: while there are any, an empty section isn't known to be empty.
 * `scope` is what nexus leaves out by design: no failure, but nothing here speaks for it. `first` is readFirst's.
 */
export function readOverview(res) {
  const raw = parseJson(res);
  if (!raw || typeof raw !== "object") {
    if (res?.code === 0) return { kind: "failed", error: "nexus's answer couldn't be read." };
    return /unknown (chief )?(sub)?command/i.test(res?.stderr ?? "") ? { kind: "legacy" } : { kind: "failed", error: cliError(res) };
  }
  const o = raw.overview;
  if (!o || typeof o !== "object") return { kind: "legacy" };
  if (o.version !== VERSION) return { kind: "newer" };
  const texts = (v) => (Array.isArray(v) ? v : []).map((x) => str(x).replace(/^./, (c) => c.toUpperCase())).filter(Boolean);
  const gaps = texts(o.warnings), scope = texts(o.scope), seen = new Set();
  let unread = 0;
  const take = (key) => {
    if (!Array.isArray(o[key])) { gaps.push(`nexus didn't report its ${key === "upcoming" ? "upcoming items" : key}.`); return []; }
    return o[key].map(normalizeItem).filter((x) => {
      if (!x) unread++;
      if (!x || seen.has(x.id) || ENDED.includes(x.status)) return false;
      return Boolean(seen.add(x.id));
    });
  };
  const commitments = take("commitments"), upcoming = take("upcoming"), waits = (x) => x.status in TONES, runs = (x) => x.status === "running";
  if (unread) gaps.push(`${unread} ${unread === 1 ? "item" : "items"} couldn't be read.`);
  const names = Object.fromEntries((Array.isArray(raw.projects) ? raw.projects : []).map((p) => [str(p?.slug), str(p?.name)]));
  const order = (x) => (x.status === "paused" ? 2 : x.at ? 0 : 1);
  const needs = [...commitments, ...upcoming].filter(waits), active = [...commitments.filter((x) => !waits(x)), ...upcoming.filter(runs)];
  return { kind: "ok", names, projects: normalizeProjects(raw.projects), gaps, scope, needs, active, first: gaps.length ? null : readFirst(raw.advice, [...needs, ...active], [...commitments, ...upcoming]),
    next: upcoming.filter((x) => !waits(x) && !runs(x)).sort((a, b) => order(a) - order(b) || a.at - b.at) };
}

/** An item in words. `soon`: it is in Coming up, where a run that should have started is late. */
export function itemWords(x, names = {}, { soon = false, now = Date.now() } = {}) {
  const age = x.at && x.at <= now ? relAge(new Date(x.at).toISOString(), now) : "", ago = age && (age === "now" ? "just now" : `${age} ago`);
  const paused = x.status === "paused", due = soon && Boolean(ago) && ["scheduled", "overdue"].includes(x.status);
  const late = soon && (x.status === "overdue" || (due && now - x.at > LATE)), lead = /^lead:(.+)$/.exec(x.owner)?.[1];
  const owner = !lead ? x.owner : lead === x.project ? "its Lead" : `${names[lead] || lead} Lead`;
  return {
    tone: TONES[x.status] ?? "dim", badge: PLAIN.includes(x.status) || (late && due) ? "" : words(x.status), late,
    time: !x.at || paused ? "" : ago ? (due ? `Due ${ago}` : ago) : `${x.status === "failed" ? "Next " : ""}${untilText(new Date(x.at).toISOString(), now)}`,
    clock: x.at ? `${dayText(x.at, now)} ${clockText(x.at)}` : "",
    // A request is what most are, and its own Lead has it; the hover label says all of it.
    about: [x.project && (names[x.project] || x.project), x.kind !== "request" && words(x.kind), owner && owner !== "its Lead" && `with ${owner}`].filter(Boolean),
    full: [x.project && (names[x.project] || x.project), words(x.kind), owner && `with ${owner}`, x.source && `from ${x.source}`].filter(Boolean),
  };
}
