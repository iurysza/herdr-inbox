// Clockwork's in-session reminders (`nexus remind`), from this computer and each linked machine: memory only.
// A machine whose nexus has no `remind`, or doesn't answer, simply has none.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { checking, exec, machines } from "herdr";
import { button, radiusOf } from "./button.js";
import { stop, within } from "./focus.js";
import { glow, tip, tipMark } from "./tip.js";
import { machineOf } from "./machine.js";
import { TEXT, ROW } from "./tokens.js";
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

/** `in 14m`, `due`, `paused` or `after t3xx`. */
export function reminderWhen(r, now) {
  if (r.status === "paused") return "paused";
  if (r.status === "waiting" || (r.kind === "after" && !r.next)) return r.watch ? `after ${r.watch}` : "waiting";
  if (!r.next) return r.schedule || "scheduled";
  if (r.next <= now) return "due";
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

/** Which cards' reminders are unfolded, kept by card address; folded by default. */
export function toggleCardReminders(view, address, open) {
  view.openReminders = { ...(view.openReminders ?? {}), [address]: open };
  if (!open) delete view.openReminders[address];
  localStorage.setItem("reminders.open", JSON.stringify(view.openReminders));
}

export const remindersFoldId = (address) => `reminders-fold-${address}`;

/** What the sidebar's keys walk under a card: its Reminders line, and each one while unfolded. */
export function cardReminderNav(view, address, list, { ps, go, scrollIndex }) {
  if (!list?.length) return [];
  const id = remindersFoldId(address), expanded = Boolean(view.openReminders?.[address]);
  return [{ id, parentId: `card-${address}`, expanded, toggle: (open) => toggleCardReminders(view, address, open), scrollIndex },
    ...(expanded ? list.map((r) => ({ id: `reminder-${r.key}`, parentId: id, activate: openReminder(view, r, ps, go), scrollIndex })) : [])];
}

const reminderArgs = (r, verb) => ["remind", verb, r.id, ...(verb === "snooze" ? ["+15m"] : [])];

export function remindersTracker() {
  /** @type {Map<string, any[]>} */ const lists = new Map();
  /** Reads under way, by machine; true: read again after, as something changed meanwhile. @type {Map<string, boolean>} */ const lanes = new Map();
  /** @type {Map<string, string>} */ const errors = new Map();
  const busy = new Set();
  let closed = false, all = [], byAddress = new Map(), ready = new Set([""]);

  const keep = (on, next) => {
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

/**
 * A reminder's line in its project's card: what it says and when. Hovered or on the keyboard, its actions take the time's
 * place. `open`: goes to its terminal. `ghost`: drawn inert, with the lifted card.
 * @param {any} view @param {any} t @param {any} r
 * @param {{ now: number, open: (cx: any) => void, ghost?: boolean, delay?: number, radius: number, details: () => any, hover: (on: boolean, cx: any) => void, move: (e: any) => void }} o
 */
export function reminderRow(view, t, r, { now, open, ghost = false, delay = 150, radius, details, hover, move }) {
  const id = `reminder-${r.key}`, ids = { snooze: `${id}-snooze`, pause: `${id}-pause`, cancel: `${id}-cancel` };
  const over = !ghost && (view.hovered === id || within(view, [id, ...Object.values(ids)]));
  const busy = Boolean(view.reminders?.busy(r.key)), error = view.reminders?.error(r.key), armed = view.reminderArmed === r.key;
  const paused = r.status === "paused", when = reminderWhen(r, now);
  const action = (key, icon, label, act, color) => {
    const at = ids[key];
    const el = button(t, at, { size: "micro", surface: "row", icon, label, color, disabled: busy, hot: view.hot === at }).on_hover(glow(view, at))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); if (!busy) act(cx); });
    return tip(view, t, at, label, stop(view, t, at, el, radiusOf("micro")), { delay });
  };
  const send = (verb) => (cx) => { view.reminderArmed = null; view.reminders.act(cx, r, verb); };
  // A cancelled reminder can't come back, so it takes a second press.
  const cancel = (cx) => {
    if (armed) return send("cancel")(cx);
    view.reminderArmed = r.key;
    cx.timer.after(REMINDER_ARMED, (cx) => { if (view.reminderArmed === r.key) { view.reminderArmed = null; cx.notify(); } });
    cx.notify();
  };
  const corner = over
    ? h_flex().id(`${id}-actions`).h(20).mr(-4).flex_none().items_center()
      .when(r.status === "active", (el) => el.child(action("snooze", "mods/t3-inbox/icons/alarm-clock.svg", "Snooze reminder 15m", send("snooze"))))
      .child(paused ? action("pause", "mods/t3-inbox/icons/play.svg", "Resume reminder", send("resume")) : action("pause", "mods/t3-inbox/icons/pause.svg", "Pause reminder", send("pause")))
      .child(action("cancel", "mods/t3-inbox/icons/x.svg", armed ? "Press again to cancel" : "Cancel reminder", cancel, armed ? t.ansi1 : undefined))
    : div().flex_none().whitespace_nowrap().text_size(TEXT.body).text_color(error ? t.ansi1 : when === "due" ? t.accent : t.dim).child(error || when);
  const line = h_flex().h(ROW.sm).pl(30).pr(6).gap(8).flex_none().items_center().rounded(radius).text_size(TEXT.title)
    .child(div().flex_1().min_w(0).truncate().text_color(over ? t.foreground : paused ? t.dim : t.muted).child(r.message))
    .when(!r.alive, (el) => el.child(div().flex_none().text_size(TEXT.label).text_color(t.blocked).child("closed")))
    .child(corner);
  if (ghost) return line;
  return stop(view, t, id, line.id(id).relative().role("button").accessibility_label(`Reminder ${when}: ${r.message}`)
    .hover((s) => s.bg(t.hover)).when(r.alive, (el) => el.cursor_pointer())
    .when([view.hovered, view.details, view.detailsOut].includes(id), (el) => el.child(details()))
    .on_hover((on, cx) => { if (!on && view.reminderArmed === r.key) view.reminderArmed = null; hover(on, cx); })
    .on_mouse_move(move)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => { cx.stop_propagation(); open(cx); }), radius);
}
