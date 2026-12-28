// Clockwork's in-session reminders (`nexus remind`), from this computer and each linked machine: memory only.
// A machine whose nexus has no `remind`, or doesn't answer, simply has none.
import { svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { checking, exec, machines } from "herdr";
import { tipMark } from "./tip.js";
import { machineOf } from "./machine.js";
import { TEXT } from "./tokens.js";
import { leaveSidebar } from "./sidebar-nav.js";

export const REMINDERS_FRESH = 15_000;
const REMINDERS_TIMEOUT = 10_000, REMINDER_ARMED = 4_000, REMINDER_MINUTE = 60_000;
const REMINDER_LIST_ARGS = ["remind", "list", "--all", "--json"];
const REMINDER_KINDS = ["oneshot", "routine", "after"], REMINDER_STATES = ["active", "paused", "waiting"];
export const REMINDER_ICON = { oneshot: "mods/t3-inbox/icons/clock.svg", routine: "mods/t3-inbox/icons/repeat.svg", after: "mods/t3-inbox/icons/hourglass.svg" };

const reminderText = (v) => (typeof v === "string" ? v.trim() : "");
const reminderTime = (v) => Date.parse(reminderText(v)) || 0;

/** One reminder as a card draws it, or null for what isn't one (a crew's `proj--*` job, an ended or malformed entry). `on`: "" is this computer. */
export function normalizeReminder(raw, on = "") {
  const id = reminderText(raw?.id), status = reminderText(raw?.status) || "active";
  if (!/^[a-z0-9]/i.test(id) || id.startsWith("proj--") || !REMINDER_STATES.includes(status)) return null;
  const terminal = reminderText(raw.terminal), watch = reminderText(raw.watchTerminal);
  return {
    id, on, status, key: `rem:${on}:${id}`,
    kind: REMINDER_KINDS.includes(raw.kind) ? raw.kind : "oneshot",
    schedule: reminderText(raw.schedule), next: reminderTime(raw.nextRunAt),
    terminal, watch, address: terminal && on && !terminal.includes("/") ? `${on}/${terminal}` : terminal,
    // Nothing is sent to a terminal at work or waiting on the person: it's tried again until it can be.
    held: ["working", "blocked"].includes(raw.terminalState), late: 0,
    alive: Boolean(terminal) && raw.terminalAlive !== false && raw.terminalState !== "dead",
    project: reminderText(raw.project), message: reminderText(raw.message).replace(/\s+/g, " ") || id,
  };
}

/** A `nexus remind list` answer's reminders; [] for any failure. */
export function parseReminders(res, on = "") {
  if (res?.code !== 0) return [];
  try {
    const list = JSON.parse(res.stdout)?.reminders;
    return Array.isArray(list) ? list.map((r) => normalizeReminder(r, on)).filter(Boolean) : [];
  } catch { return []; }
}

/** The next due first, then those waiting on a terminal, then the paused. */
export function orderReminders(list) {
  const rank = (r) => r.status === "paused" ? 2 : r.next && r.status === "active" ? 0 : 1;
  return [...list].sort((a, b) => rank(a) - rank(b) || a.next - b.next || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

// The most a retry is ahead: while a one-off is tried again, its next time is the next try's.
const REMINDER_RETRY = 60_000;
/** One read again: `late` is when it was first due, kept while its next time is only the next try's. */
export function carryLate(r, was, now) {
  const due = was && was.status === "active" && (was.late || was.next);
  return r.kind === "oneshot" && r.status === "active" && due && due <= now && r.next - now <= REMINDER_RETRY ? { ...r, late: due } : r;
}
/** @returns {"paused" | "retrying" | "scheduled"} */
export const reminderState = (r, now) => r.status === "paused" ? "paused"
  : r.held && r.status === "active" && (r.late > 0 || (r.next > 0 && r.next <= now)) ? "retrying" : "scheduled";

/** `in 14m`, `due`, `paused` or `after t3xx`. */
export function reminderWhen(r, now) {
  if (r.status === "paused") return "paused";
  if (r.status === "waiting" || (r.kind === "after" && !r.next)) return r.watch ? `after ${r.watch}` : "waiting";
  if (!r.next) return r.schedule || "scheduled";
  if (r.late || r.next <= now) return "due";
  const m = Math.ceil((r.next - now) / REMINDER_MINUTE);
  return m < 60 ? `in ${m}m` : m < 1440 ? `in ${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `in ${Math.ceil(m / 1440)}d`;
}

/** When a drawn countdown next reads differently (ms); Infinity if none will. */
export const remindersClock = (list, now) => Math.min(Infinity, ...list.filter((r) => r.status === "active" && r.next > now)
  .map((r) => r.next - (Math.ceil((r.next - now) / REMINDER_MINUTE) - 1) * REMINDER_MINUTE));

/**
 * Each project's reminders by its Lead's card: the same slug on the same machine, never by terminal, as one belongs to the
 * project that set it. One of no project, or whose Lead has no card in `drawn`, shows nowhere here; `nexus remind list` has it.
 * @param {any[]} list @param {any[]} entries the listed agents @param {Set<string>} drawn the addresses drawn as cards now
 */
export function remindersByCard(list, entries, drawn) {
  const leads = new Map(), by = new Map();
  for (const x of entries) {
    const key = `${x.machine}\0${x.projectSlug}`;
    if (x.lead && x.projectSlug && drawn.has(x.address) && !leads.has(key)) leads.set(key, x.address);
  }
  for (const r of list) {
    const home = r.project && leads.get(`${r.on}\0${r.project}`);
    if (home) by.set(home, [...(by.get(home) ?? []), r]);
  }
  return by;
}

/** Goes to a reminder's terminal, or peeks at one with no pane; a closed one goes nowhere. */
export const openReminder = (view, r, ps, go) => (cx) => {
  if (!r.alive) return;
  leaveSidebar(view, cx);
  go?.({ address: r.address, peek: !(ps ?? []).some((p) => p.terminal === r.address) });
};

const reminderArgs = (r, verb) => ["remind", verb, r.id, ...(verb === "snooze" ? ["+15m"] : [])];

export function remindersTracker() {
  /** @type {Map<string, any[]>} */ const lists = new Map();
  /** Reads under way, by machine; true: read again after, as something changed meanwhile. @type {Map<string, boolean>} */ const lanes = new Map();
  /** @type {Map<string, string>} */ const errors = new Map();
  const busy = new Set();
  let closed = false, all = [], byAddress = new Map(), ready = new Set([""]);

  const keep = (on, read) => {
    const now = Date.now(), before = new Map((lists.get(on) ?? []).map((r) => [r.key, r])), next = read.map((r) => carryLate(r, before.get(r.key), now));
    if (JSON.stringify(next) === JSON.stringify(lists.get(on) ?? [])) return false;
    lists.set(on, next);
    all = orderReminders([...lists.values()].flat());
    byAddress = new Map();
    for (const r of all) if (r.address && r.status !== "paused") byAddress.set(r.address, [...(byAddress.get(r.address) ?? []), r]);
    for (const key of errors.keys()) if (!all.some((r) => r.key === key)) errors.delete(key);
    return true;
  };
  const nexus = (on, args) => exec("nexus", args, { on: on || null, timeout: REMINDERS_TIMEOUT }).catch(() => null);

  function poll(cx, on) {
    if (lanes.has(on)) { lanes.set(on, true); return; }
    lanes.set(on, false);
    cx.spawn(async (cx) => {
      const res = await nexus(on, REMINDER_LIST_ARGS), again = lanes.get(on);
      lanes.delete(on);
      // Its machine went while it answered: its reminders are gone with it.
      if (closed || !ready.has(on)) return;
      // Asked for again meanwhile: this answer may predate the change.
      if (again) return poll(cx, on);
      if (keep(on, parseReminders(res, on))) cx.notify();
    });
  }

  return {
    list: () => all,
    /** The reminders still to come that a terminal's own project set for it, next due first. */
    forAddress: (address, slug) => slug ? (byAddress.get(address) ?? []).filter((r) => r.project === slug && r.on === machineOf(address)) : [],
    busy: (key) => busy.has(key),
    error: (key) => errors.get(key) ?? "",
    tick(cx) {
      if (closed || checking()) return;
      ready = new Set(["", ...machines().filter((m) => m.name && m.layout === "ready").map((m) => m.name)]);
      let gone = false;
      for (const on of lists.keys()) if (!ready.has(on)) gone = keep(on, []) || gone;
      if (gone) cx.notify();
      for (const on of ready) poll(cx, on);
    },
    /** @param {"snooze" | "pause" | "resume" | "cancel"} verb */
    act(cx, r, verb) {
      if (closed || busy.has(r.key)) return;
      busy.add(r.key);
      errors.delete(r.key);
      cx.notify();
      cx.spawn(async (cx) => {
        const res = await nexus(r.on, reminderArgs(r, verb));
        busy.delete(r.key);
        if (closed) return;
        if (res?.code !== 0) errors.set(r.key, `Couldn't ${verb}`);
        poll(cx, r.on);
        cx.notify();
      });
    },
    close() { closed = true; },
  };
}

/** A row's mark for the reminders its project (`slug`) set for its terminal: a clock, with how many when there are several. Null for none. */
export function reminderMark(view, t, address, { slug, now, delay = 150, ghost = false }) {
  const list = view.reminders?.forAddress(address, slug) ?? [];
  if (!list.length) return null;
  const when = reminderWhen(list[0], now), label = list.length === 1 ? `Reminder ${when}: ${list[0].message}` : `${list.length} reminders, next ${when}`;
  const el = h_flex().h(16).gap(2).flex_none().items_center().text_size(TEXT.body).text_color(t.dim)
    .child(svg("mods/t3-inbox/icons/clock.svg").size(12).flex_none().text_color(t.dim))
    .when(list.length > 1, (m) => m.child(String(list.length)));
  return ghost ? el : tipMark(view, t, `reminder-mark-${address}`, label, el.role("image").accessibility_label(label), { delay });
}

/** Cancel's press: the first arms it for a moment, the second cancels. */
export function pressCancel(view, cx, r) {
  if (view.reminderArmed === r.key) { view.reminderArmed = null; return view.reminders.act(cx, r, "cancel"); }
  view.reminderArmed = r.key;
  cx.timer.after(REMINDER_ARMED, (cx) => { if (view.reminderArmed === r.key) { view.reminderArmed = null; cx.notify(); } });
  cx.notify();
}
