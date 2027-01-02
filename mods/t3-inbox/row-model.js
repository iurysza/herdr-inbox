import { crewLabels, kidStatus, kidTree, ownStatus, parentOf, subAgents, terminalByAddress, treeStatus } from "./tree.js";
import { choiceLabel } from "./machine.js";
import { UPDATED_BUCKETS, updatedBucket } from "./view-order.js";

// The settled tail opens on this many, then grows by MORE.
export const FIRST = 10, MORE = 25;

// As T3's sidebar times: no "ago", nothing past days.
export function ago(ms, now) {
  const m = Math.floor((now - ms) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m`;
  if (m < 1440) return `${Math.floor(m / 60)}h`;
  return `${Math.floor(m / 1440)}d`;
}
// A run that stops stays on the Working shelf this long (ms), as in T3: a quick continuation doesn't move it twice.
const GRACE = 2000;
const BUSY = new Set(["working", "blocked"]);
// The last word when times tie, so the order doesn't follow the order the data came in.
const byAddress = (x, y) => x.address.localeCompare(y.address);
const PRIORITY_RANK = { blocked: 2, done: 1, idle: 0 };
const priorityOf = (x) => PRIORITY_RANK[x.statusBucket] ?? (x.blocked ? 2 : 0);
export const byRecent = (x, y) => (y.activityAt ?? y.since) - (x.activityAt ?? x.since) || byAddress(x, y);
// Priority: Needs you / Failed first, then unread Done, then Idle; newest activity breaks ties.
export const byCard = (x, y) => priorityOf(y) - priorityOf(x) || byRecent(x, y);

// Takes each agent's state as working, blocked or idle (done counts as idle: looking at it isn't news).
// A run's place in Working is when it started, as T3's: a pause for the person, or a stop that goes on within the grace, is the
// same run; pinned and settled ones skip the grace. A turn ended while we weren't watching is news too. Hidden, it goes by
// `changed`; a time no later than the last we saw is about something else, so then it's now.
export function trackInboxRows(previous, list, all, now) {
  const changes = { ...previous }, waits = [];
  let dirty = false;
  for (const { address, s, turn, excluded, first, changed, returned } of list) {
    if (returned) {
      changes[address] = { s, at: now, turn, start: null };
      dirty = true;
      continue;
    }
    let was = changes[address];
    // The grace ran out: back with the person as of then, so it lands on top, and the run is over.
    if (was?.s === "idle" && was.start != null && (excluded || now - was.at >= GRACE)) {
      was = changes[address] = { s: "idle", at: excluded ? now : was.at + GRACE, turn: was.turn };
      dirty = true;
    }
    if (was?.s === s && (s !== "idle" || turn <= (was.turn ?? turn))) continue;
    const when = changed > (was?.at ?? 0) ? changed : now;
    const grace = was?.s === "working" && s === "idle" && !excluded && now - when < GRACE;
    if (grace) waits.push(GRACE - (now - when));
    changes[address] = !was ? { s, at: first ?? 0, turn } // First sight says nothing about when it changed.
      : s === "working" ? { s, at: was.start ?? when, turn }
      // A pause for the person, stuck or replying while its sub-agents work: the run keeps its start.
      : s === "blocked" || s === "done" ? { s, at: when, turn, start: was.s === "working" ? was.at : was.start }
      : grace ? { s, at: when, turn, start: was.at } // Stopped: the grace begins.
      : was.start != null && was.s === "idle" ? { ...was, turn } // The turn's end arriving within it.
      : { s, at: when, turn };
    dirty = true;
  }
  if (!dirty) return { changes, waits, dirty };
  // Only ended agents lose their record: one missing from the list for a moment comes back to its place.
  const listed = new Set(list.map((a) => a.address));
  const ended = new Set(all.filter((k) => k.state !== "live").map((k) => k.address));
  for (const [k, c] of Object.entries(changes)) if (!listed.has(k) && (ended.has(k) || k.startsWith("pane:") || now - c.at > 30 * 86400000)) delete changes[k];
  return { changes, waits, dirty };
}

export function inboxInView(every, all, f) {
  // The row in view: the focused agent's, or for a sub-agent with no row of its own (shown in a block, a peek), its
  // nearest listed ancestor's, as T3's resolveSidebarRowThreadId lights the parent of an open sub-agent.
  const card = every.find((a) => a.mod && a.pane === f?.pane);
  if (card) return card.address;
  const own = every.find((a) => a.focused);
  if (own) return own.address;
  const byAddress = new Map(all.map((k) => [k.address, k])), seen = new Set();
  const up = (k) => byAddress.get(parentOf(all, k.address));
  // A mod pane has no agent of its own: it stands for the one beside it in its tab, if any. Herdr's agent is the
  // chosen one, else the first of all, so it counts only there, or for an agent block, which has no pane.
  if (f?.pane && !f.terminal) {
    const here = every.filter((a) => a.tab === f.tab);
    return (here.find((a) => a.address === f.agent) ?? here[0])?.address ?? null;
  }
  let k = byAddress.get(f?.pane ? f.terminal : f?.agent ?? f?.terminal);
  while (k && !every.some((a) => a.address === k.address) && !seen.has(k.address)) { seen.add(k.address); k = up(k); }
  return k && every.some((a) => a.address === k.address) ? k.address : null;
}

// Which crew gets no card of its own unless the Crew filter asks: any under a listed agent, whose card holds its row, and
// background crew with none (its Lead stopped) until it needs the person. `cards`: the listed addresses.
export function crewTucked(all, cards, address, blocked) {
  const crew = crewLabels(terminalByAddress(all).get(address));
  if (!crew.isCrew) return false;
  const seen = new Set([address]);
  for (let up = parentOf(all, address); up && !seen.has(up); up = parentOf(all, up)) {
    if (cards.has(up)) return true;
    seen.add(up);
  }
  return crew.crewBackground && !blocked;
}

/** The pointer is on a row inside a card (a sub-agent's, a crew's, a reminder's), which has details of its own. */
export const overSubRow = (view) => /^(inbox-sub|crew-row|reminder)-/.test(view.hovered ?? "");

const needsPerson = (s) => s.st === "blocked" || s.st === "error";

// A card's sub-agent rows: the whole tree open, folded only the ones that need the person. Leads only shows the Leads themselves.
// `count` is that tree's. Crew, whoever started it and whichever worker it follows, is out of the tree: `crew` has each run with
// its own state and that of what it started, for the card's Automation (crew-roster.js crewItems).
/** @returns {{ count: number, rows: any[], crew: { k: any, st: string }[] }} */
export function inboxSubRows(all, address, { leadsOnly = false, folded = false, listed = new Map() } = {}) {
  if (leadsOnly) return { count: 0, rows: [], crew: [] };
  const marked = (rows) => rows.map((s) => ({ ...s, st: kidStatus(s.k, listed) }));
  const isCrew = (k) => crewLabels(k).isCrew, workers = marked(kidTree(all, address, { skip: isCrew }));
  const crew = [];
  let within = Infinity;
  for (const s of marked(kidTree(all, address))) {
    // Depth first, so what follows a deeper crew row is under it.
    if (s.depth > within) { const run = crew.at(-1); if (needsPerson(s) || (s.st === "working" && !needsPerson(run))) run.st = s.st; continue; }
    within = isCrew(s.k) ? s.depth : Infinity;
    if (isCrew(s.k)) crew.push({ k: s.k, st: s.st });
  }
  return { count: workers.length, rows: folded ? workers.filter(needsPerson).map((s) => ({ ...s, depth: 0 })) : workers, crew };
}

// Since when each terminal has been in its state: agents() says so live; terminals() only as of the app's start, so for one
// without a pane a change is timed as it's seen. `seen` is kept from draw to draw.
/** @param {Map<string, { status: any, at: number }>} seen */
export function sinceSeen(seen, all, every, now) {
  const own = new Map(every.map((a) => [a.address, a.since])), live = new Set();
  for (const k of all) {
    if (k.state !== "live") continue;
    live.add(k.address);
    const was = seen.get(k.address);
    if (!was || was.status !== k.status) seen.set(k.address, { status: k.status, at: was ? now : Number(k.status_ms) || 0 });
  }
  for (const address of seen.keys()) if (!live.has(address)) seen.delete(address);
  return (address) => own.get(address) || seen.get(address)?.at || 0;
}

// What a crew run is: its role, what it was pointed at, and how it came to run.
const TRIGGERS = { schedule: "Started on schedule", lead: "Started by the Lead", manual: "Started by hand", flow: "Started by a flow", event: "Started by an event" };
export function crewFace(k) {
  const { crewId, crewTarget, crewTrigger } = crewLabels(k), role = crewId.replace(/[-_\s]+/g, " ").trim();
  return { role: role ? role[0].toUpperCase() + role.slice(1) : "", target: role ? crewTarget : "", started: TRIGGERS[crewTrigger] ?? "" };
}

const words = (s) => String(s ?? "").normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const TRUNK = new Set(["main", "master", "trunk"]);

// What a card's lines say. A `proj` Lead (project=<slug>, project.role=lead) is a Project: the project's name leads, and a
// title that only repeats it ("Thoughtbox Lead" in Thoughtbox RS) goes. Anything else is a Space card: space above, title below.
/** @returns {{ project: boolean, name: string, detail: string, branch: string | null }} */
export function inboxCardFace({ title = "", spaceName = "", projectSlug = "", lead = false, branch = null } = {}) {
  if (!lead || !projectSlug) return { project: false, name: spaceName, detail: title, branch };
  const own = String(title).replace(/^[^\p{L}\p{N}]+/u, "").replace(/\s+lead$/iu, "").trim(), w = words(own);
  const same = (n) => Boolean(n) && (n === w || n.startsWith(`${w} `) || w.startsWith(`${n} `));
  // A Lead on the trunk says nothing by its branch; a worktree's branch still tells it apart.
  const face = (name, detail) => ({ project: true, name, detail, branch: branch && !TRUNK.has(branch) ? branch : null });
  if (!w || same(words(spaceName))) return face(spaceName || own || projectSlug, "");
  // Named for its project, not its space: the project leads, the space it runs in is the detail.
  if (same(words(projectSlug))) return face(own, spaceName);
  return face(spaceName || projectSlug, own);
}

// All fields read the same snapshot; labels, focus and run records stay live for handlers drawn from it.
export function inboxFields({ every, all, term, pending, changed, now, inView }) {
  // Read live on the agent itself, so a key or click right after focus moves goes by where it is now.
  const cardInView = every.some(a => a.mod && a.address === inView);
  const stoodIn = inView !== null && !every.some(a => a.focused && a.address === inView);
  const viewing = (a) => cardInView ? a.address === inView : a.focused || (stoodIn && a.address === inView);
  const settledAt = (a) => {
    const v = pending.settled[a.address] ?? term.get(a.address)?.labels?.settled;
    return v ? v.split(":").map(Number) : null;
  };
  const listed = new Map(every.map((a) => [a.address, a.status]));
  const under = subAgents(every, all), kids = new Map(every.map((a) => [a.address, under(a.address)]));
  // It, or anything under it, is working or needs the person.
  const busy = (a) => BUSY.has(ownStatus(a.status, a.address, all)) || kids.get(a.address).some((s) => BUSY.has(s));
  // It with what's under it (tree.js).
  const state = (a) => treeStatus(ownStatus(a.status, a.address, all), kids.get(a.address));
  const running = (a) => state(a) === "working";
  // When a snooze ends (0: none). Past it, the label stays as "woke, not looked at yet".
  const napUntil = (a) => Number(pending.snoozed[a.address] ?? term.get(a.address)?.labels?.snoozed) || 0;
  // Out of sight until then, unless it needs the person.
  const hidden = (a) => !settledAt(a) && napUntil(a) > now && state(a) !== "blocked";
  const woke = (a) => napUntil(a) > 0 && napUntil(a) <= now;
  const mark = (a) => changed[a.address];
  // Seen changing, then; before that, the core's time of its last change. terminals() only has that as of
  // the app's start (status_ms isn't updated live), so it serves only until we see a change ourselves.
  const since = (a) => mark(a)?.at || term.get(a.address)?.status_ms || 0;
  // Just stopped: it shows its state now but keeps its Working place until the grace is out.
  const lingering = (a) => mark(a)?.s === "idle" && mark(a).start != null;
  // T3's Working shelf.
  const working = (a) => running(a) || lingering(a);
  const begun = (a) => (lingering(a) ? mark(a).start || term.get(a.address)?.status_ms || 0 : since(a));
  // Working since: seen set going; before that, its own report, or for a parent waiting on sub-agents the
  // longest-working one's.
  const started = (a) => mark(a)?.at || (a.status === "working" ? term.get(a.address)?.status_ms
    : Math.min(Infinity, ...kidTree(all, a.address).filter(({ k, quiet }) => !quiet && kidStatus(k, listed) === "working").map(({ k }) => k.status_ms).filter(Boolean)));

  return { viewing, settledAt, kids, busy, state, running, napUntil, hidden, woke, since, working, begun, started };
}

function groupActive(out, { grouping = "none", now = 0, known = [""] }) {
  if (!out.length || grouping === "none") return [{ id: "all", headless: true, members: out }];
  if (grouping === "space") {
    const byId = new Map();
    for (const x of out) {
      const id = x.a.space ?? "";
      let g = byId.get(id);
      if (!g) { g = { id: `sp-${id}`, kind: "space", space: id, label: x.a.space_name || id || "Space", members: [] }; byId.set(id, g); }
      g.members.push(x);
    }
    return [...byId.values()];
  }
  if (grouping === "updated") {
    const byId = new Map(UPDATED_BUCKETS.map((b) => [b.id, { id: `upd-${b.id}`, kind: "updated", label: b.label, members: [] }]));
    for (const x of out) {
      const b = updatedBucket(x.activityAt ?? x.since, now);
      byId.get(b.id).members.push(x);
    }
    return [...byId.values()].filter((g) => g.members.length > 0);
  }
  if (grouping === "status") {
    const order = [
      { id: "blocked", label: "Needs you" },
      { id: "done", label: "Done" },
      { id: "idle", label: "Idle" },
    ];
    const byId = new Map(order.map((o) => [o.id, { id: `st-${o.id}`, kind: "status", label: o.label, members: [] }]));
    for (const x of out) {
      const key = x.blocked ? "blocked" : x.statusBucket === "done" ? "done" : "idle";
      byId.get(key).members.push(x);
    }
    return [...byId.values()].filter((g) => g.members.length > 0);
  }
  if (grouping === "machine") {
    const byId = new Map();
    for (const m of known) byId.set(m, { id: `mach-${m}`, kind: "machine", machine: m, label: choiceLabel(m), members: [] });
    for (const x of out) {
      const m = x.machine ?? "";
      if (!byId.has(m)) byId.set(m, { id: `mach-${m}`, kind: "machine", machine: m, label: choiceLabel(m), members: [] });
      byId.get(m).members.push(x);
    }
    return [...byId.values()].filter((g) => g.members.length > 0);
  }
  return [{ id: "all", headless: true, members: out }];
}

// `proj`'s Chief (an entry with `chief`, lists-filter.js chiefLabels) lives in its own slot above the list, whatever the
// filters: the first one is taken out of the rows; any other stays a card, so nothing is lost.
export function splitChief(entries) {
  const chief = entries.find((x) => x.chief) ?? null;
  return { chief, rest: chief ? entries.filter((x) => x !== chief) : entries };
}

// Plain row facts in; ordered sections, visible pages and the next wake out. No storage, commands or timers.
/** @returns {any} */
export function inboxSections(every, { scope, machine = [], pins, workOpen, napOpen, open, limit, filter = null, recentSort = false, ordering = null, grouping = "none", now = 0, known = [""] }) {
  const machines = Array.isArray(machine) ? machine : (typeof machine === "string" ? [machine] : []);
  const list = filter
    ? every.filter(filter)
    : every.filter((x) => (!machines.length || machines.includes(x.machine)) && (!scope.length || scope.includes(x.a.space)));
  // A pin sorts first among what the filters keep; it doesn't keep itself.
  const pinned = pins.map((p) => list.find((x) => x.address === p)).filter((x) => x && !x.hidden);
  const rest = list.filter((x) => !pins.includes(x.address));
  const order = ordering ?? (recentSort ? "updated" : "priority");
  // Active sorted by Priority (Needs you > Done > Idle) or Updated (recent activity first), then optionally grouped.
  const sortedOut = rest.filter((x) => !x.settledAt && !x.hidden && !x.working).sort(order === "updated" ? byRecent : byCard);
  const rawGroups = groupActive(sortedOut, { grouping, now, known });
  const out = rawGroups.flatMap((g) => g.members);
  const outGroups = rawGroups.map((g) => ({ ...g, members: g.members.map((x) => x.a) }));
  const work = rest.filter((x) => !x.settledAt && !x.hidden && x.working).sort((x, y) => y.begun - x.begun || byAddress(x, y));
  // Soonest back first; pinned ones too: they wake back to their pin.
  const nap = list.filter((x) => x.hidden).sort((x, y) => x.napUntil - y.napUntil || byAddress(x, y));
  const put = rest.filter((x) => x.settledAt).sort((x, y) => y.settledAt[0] - x.settledAt[0] || byAddress(x, y));
  // Shelves fold by default on this screen; the one in view stays out even folded or past the page, so it's never lost.
  const busyRows = workOpen ? work : work.filter((x) => x.viewing);
  const napRows = napOpen ? nap : nap.filter((x) => x.viewing);
  const page = open ? put.slice(0, limit) : [];
  const rows = [...page, ...put.filter((x) => x.viewing && !page.includes(x))];
  const next = Math.min(Infinity, ...every.filter((x) => x.hidden).map((x) => x.napUntil));
  return { next, outGroups, ...Object.fromEntries(Object.entries({ list, pinned, out, work, nap, put, busyRows, napRows, rows }).map(([key, xs]) => [key, xs.map((x) => x.a)])) };
}
