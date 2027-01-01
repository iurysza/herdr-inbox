// The Chief's overview, `nexus chief brief --json`'s `overview` v1, sorted into what the page says. Pure.
// Every string in it is text to show: `source` is a label, never something to open or run.
import { cliError, parseJson, relAge } from "./model.js";
import { untilText } from "./room-model.js";
import { clockText, dayText } from "./schedule-model.js";

export const CHIEF_ARGS = ["chief", "brief", "--json"];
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

/**
 * A run of CHIEF_ARGS as one of: `ok` with its sections; `legacy`, a nexus from before the overview; `newer`, one this page
 * can't read; `failed` with why. `gaps` is what couldn't be read: while there are any, an empty section isn't known to be empty.
 * `scope` is what nexus leaves out by design: no failure, but nothing here speaks for it.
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
  return { kind: "ok", names, gaps, scope, needs: [...commitments, ...upcoming].filter(waits), active: [...commitments.filter((x) => !waits(x)), ...upcoming.filter(runs)],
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
    about: [x.project && (names[x.project] || x.project), words(x.kind), owner && `with ${owner}`, x.source && `from ${x.source}`].filter(Boolean),
  };
}
