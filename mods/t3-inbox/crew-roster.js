// Each project's crew roles and their schedules (`nexus crew list`), from the machine its Lead is on: memory only. A nexus
// without `crew`, or that doesn't answer, leaves what was last known; crew at work shows by its terminal either way.
import { checking, exec, machines } from "herdr";
import { crewLabels } from "./tree.js";

const ROSTER_FRESH = 60_000, ROSTER_SOON = 15_000, ROSTER_TIMEOUT = 10_000, ROSTER_RUN_TIMEOUT = 45_000;
// Clockwork's words for a job that is on; "drift" is on only with a next run.
const ROSTER_ON = ["scheduled", "running", "enabled"];
const ROSTER_ID = /^[a-z0-9][\w.-]*$/i;
const rosterText = (v) => (typeof v === "string" ? v.trim() : "");
const rosterTime = (v) => Date.parse(rosterText(v)) || 0;
const rosterKey = (on, slug) => `${on}\0${slug}`;

/** One role, or null for what isn't one. `scheduled`: it runs by itself. */
function normalizeRole(raw, on, slug) {
  const id = rosterText(raw?.id), state = rosterText(raw?.clockworkState), schedule = rosterText(raw?.schedule), next = rosterTime(raw?.nextRunAt);
  if (!ROSTER_ID.test(id)) return null;
  return { id, on, slug, key: `${on}:${slug}:${id}`, title: rosterText(raw.title) || id, schedule, next,
    scheduled: Boolean(schedule) && (ROSTER_ON.includes(state) || (state === "drift" && next > 0)),
    paused: Boolean(raw.paused), running: Number(raw.running) > 0, failed: Number(raw.failStreak) > 0,
    lastAt: rosterTime(raw.lastRun?.at), result: rosterText(raw.lastRun?.verdict) || rosterText(raw.lastRun?.outcome) };
}

/** A `nexus crew list` answer's roles; null for a failure, or while its scheduler can't be read. */
export function parseRoster(res, on, slug) {
  if (res?.code !== 0) return null;
  try {
    const crew = JSON.parse(res.stdout)?.crew;
    if (!Array.isArray(crew) || crew.some((c) => c?.clockworkState === "unavailable")) return null;
    return crew.map((c) => normalizeRole(c, on, slug)).filter(Boolean);
  } catch { return null; }
}

const RUN_RANK = { blocked: 0, error: 0, working: 1 };
/**
 * A card's crew: each role on a schedule, with its live run if it has one, then any other crew at work or that needs the person.
 * `runs`: the live crew under the card (row-model.js inboxSubRows). `hide`: Hide crew, which leaves those that need the person.
 * @param {any[]} roles @param {{ k: any, st: string }[]} runs @param {{ hide?: boolean }} [o]
 */
export function crewItems(roles, runs, { hide = false } = {}) {
  const left = [...runs].sort((a, b) => (RUN_RANK[a.st] ?? 2) - (RUN_RANK[b.st] ?? 2));
  const take = (id) => { const i = left.findIndex((r) => crewLabels(r.k).crewId === id); return i < 0 ? null : left.splice(i, 1)[0]; };
  // Its terminal says best whether it runs; nexus's own count only counts with none.
  const state = (role, run) => run?.st === "blocked" ? "blocked" : run?.st === "error" ? "failed" : run?.st === "working" ? "live"
    : role.paused ? "paused" : role.running && !run ? "live" : role.failed ? "failed" : "scheduled";
  const items = roles.filter((r) => r.scheduled).map((role) => { const run = take(role.id); return { role, run, state: state(role, run) }; });
  for (const run of left) if (run.st in RUN_RANK) items.push({ role: roles.find((r) => r.id === crewLabels(run.k).crewId) ?? null, run, state: state(null, run) });
  return hide ? items.filter((x) => RUN_RANK[x.run?.st] === 0) : items;
}

/** When a role runs next, on this machine's clock: `22:00`, within a week `Sun 10:00`, else `3 Jan`. */
export function nextClock(at, now) {
  if (!at) return "";
  const d = new Date(at), two = (n) => String(n).padStart(2, "0"), time = `${two(d.getHours())}:${two(d.getMinutes())}`;
  if (at - now < 86400000) return time;
  return at - now < 6 * 86400000 ? `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()]} ${time}`
    : `${d.getDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()]}`;
}

const ROSTER_ARGS = { run: (r) => ["crew", "run", r.slug, r.id, "--trigger", "manual"], pause: (r) => ["crew", "pause", r.slug, r.id], resume: (r) => ["crew", "resume", r.slug, r.id] };

export function rosterTracker() {
  /** @type {Map<string, { roles: any[], until: number, changes: number }>} */ const lists = new Map();
  /** @type {Map<string, string>} */ const errors = new Map();
  const busy = new Set(), lanes = new Set();
  /** @type {Map<string, { on: string, slug: string }>} */ let wanted = new Map();
  let closed = false, timer = null;
  const due = (key) => (lists.get(key)?.until ?? 0) <= Date.now();
  const nexus = (on, args, timeout) => exec("nexus", args, { on: on || null, timeout }).catch(() => null);

  async function read(cx, key, { on, slug }) {
    const was = lists.get(key), changes = was?.changes ?? 0;
    const roles = parseRoster(await nexus(on, ["crew", "list", slug, "--json"], ROSTER_TIMEOUT), on, slug);
    if (closed) return;
    const now = Date.now(), kept = roles ?? was?.roles ?? [], entry = lists.get(key);
    // Something was done to it meanwhile, which this answer may predate: read it again.
    if ((entry?.changes ?? 0) !== changes) return;
    lists.set(key, { roles: kept, changes, until: now + (kept.some((r) => r.running || (r.scheduled && r.next && r.next <= now)) ? ROSTER_SOON : ROSTER_FRESH) });
    if (JSON.stringify(kept) !== JSON.stringify(was?.roles ?? [])) cx.notify();
  }
  // One at a time on each machine.
  function drain(cx) {
    timer = null;
    if (closed || checking()) return;
    const ready = new Set(["", ...machines().filter((m) => m.name && m.layout === "ready").map((m) => m.name)]);
    const next = (on) => [...wanted].find(([key, w]) => w.on === on && due(key));
    for (const on of ready) {
      if (lanes.has(on) || !next(on)) continue;
      lanes.add(on);
      cx.spawn(async (cx) => {
        try { for (let w; !closed && (w = next(on));) await read(cx, ...w); } finally { lanes.delete(on); }
      });
    }
  }

  return {
    /** A draw's: what it asks for is what's read. */
    frame() {
      /** @type {typeof wanted} */ const asked = new Map();
      return {
        roles(on, slug, need = true) {
          const key = rosterKey(on, slug);
          if (need && slug) asked.set(key, { on, slug });
          return lists.get(key)?.roles ?? [];
        },
        flush(cx) {
          if (closed || checking()) return;
          wanted = asked;
          for (const key of lists.keys()) if (!asked.has(key) && due(key)) lists.delete(key);
          if (!timer && [...asked.keys()].some(due)) timer = cx.timer.after(0, drain);
        },
      };
    },
    tick: drain,
    busy: (key) => busy.has(key),
    error: (key) => errors.get(key) ?? "",
    /** @param {"run" | "pause" | "resume"} verb */
    act(cx, role, verb) {
      if (closed || busy.has(role.key)) return;
      busy.add(role.key);
      errors.delete(role.key);
      cx.notify();
      cx.spawn(async (cx) => {
        const res = await nexus(role.on, ROSTER_ARGS[verb](role), ROSTER_RUN_TIMEOUT);
        busy.delete(role.key);
        if (closed) return;
        if (res?.code !== 0) errors.set(role.key, `Couldn't ${verb}`);
        const key = rosterKey(role.on, role.slug), entry = lists.get(key);
        if (entry) lists.set(key, { ...entry, until: 0, changes: entry.changes + 1 });
        drain(cx);
        cx.notify();
      });
    },
    close() { closed = true; timer?.cancel(); },
  };
}
