// What the Crew tab shows and has read: the view, the scope, the log, and in All projects the other projects' crew, every
// reminder and Clockwork's tasks. This project's crew and reminders are the room's, which main.js keeps.
import { exec } from "herdr";
import { cliError, parseJson } from "./model.js";
import { normalizeCrewList, normalizeReminders, remindersOn } from "./room-model.js";
import { REMINDERS_ARGS, TASKS_ARGS, logArgs, normalizeLog, normalizeTasks } from "./schedule-model.js";

// All projects runs nexus once for each, so it is read less often.
const FRESH = 15000, FRESH_ALL = 60000, WAIT = 15000, LANES = 4;

export class ScheduleState {
  constructor(view) {
    this.page = view;
    this.view = "agents"; this.scope = "project"; this.kind = "all"; this.seq = 0;
    this.reset();
  }

  /** Another project, or another machine's: nothing read for the last one stays. */
  reset() {
    this.seq++; this.reading = false; this.readAt = 0;
    /** The role unfolded, `<slug>/<id>`. */ this.open = "";
    /** By `<scope>|<kind>`. @type {Map<string, { entries: any[], warnings: string[] }>} */ this.logs = new Map();
    /** By slug; one that didn't answer keeps what it had. @type {Map<string, any[]>} */ this.crews = new Map();
    /** @type {string[]} */ this.missing = [];
    /** @type {any[] | null} */ this.tasks = null;
    /** @type {any[] | null} */ this.reminders = null;
    /** By what was read: `log`, `tasks`, `reminders`. */ this.problems = {};
  }

  all() { return this.scope === "all"; }
  /** Until a kind has been read by itself, what the whole log has of it. */
  log(kind) {
    const own = this.logs.get(`${this.scope}|${kind}`), whole = this.logs.get(`${this.scope}|all`);
    return own ?? (whole ? { ...whole, entries: whole.entries.filter((e) => e.kind === kind) } : null);
  }
  /** A role's or a task's own entries, newest first. */
  runsOf(kind, project, name) { return (this.log(kind)?.entries ?? []).filter((e) => e.project === project && e.name === name); }

  /** @param {"view" | "scope" | "kind"} what */
  pick(what, value, cx) {
    if (this[what] === value) return;
    this[what] = value;
    this.refresh(cx);
    cx.notify();
  }

  tick(shown, cx) {
    if (shown && this.page.tab === "crew" && this.page.project && !this.reading && Date.now() - this.readAt > (this.all() && this.view === "agents" ? FRESH_ALL : FRESH)) this.refresh(cx);
  }

  /** Reads what the view in front needs; an answer to an earlier read is dropped. */
  refresh(cx) {
    const page = this.page, on = page.machine, slug = page.project?.slug, all = this.all(), scope = this.scope;
    if (!slug || page.tab !== "crew") return;
    const seq = ++this.seq;
    const answer = (command, args) => exec(command, args, { on, timeout: WAIT }).catch((e) => ({ code: -1, stdout: "", stderr: String(e?.message ?? e) }));
    const gone = () => page.closed || this.seq !== seq;
    const take = async (what, command, args, normalize, keep) => {
      const res = await answer(command, args), value = normalize(parseJson(res));
      if (gone()) return;
      if (value) { keep(value); delete this.problems[what]; } else this.problems[what] = cliError(res);
      cx.notify();
    };
    const log = (kind) => take("log", "nexus", logArgs(all ? "" : slug, kind), normalizeLog, (v) => this.logs.set(`${scope}|${kind}`, v));
    const crews = async () => {
      const left = page.projects.map((p) => p.slug).filter((s) => s !== slug), missing = [];
      const lane = async () => {
        for (let s; !gone() && (s = left.shift());) {
          const roles = normalizeCrewList(parseJson(await answer("nexus", ["crew", "list", s, "--json"])), s);
          if (gone()) return;
          if (roles) this.crews.set(s, roles); else missing.push(s);
          cx.notify();
        }
      };
      await Promise.all(Array.from({ length: LANES }, lane));
      if (!gone()) this.missing = missing.sort();
    };
    this.reading = true;
    cx.spawn(async (cx) => {
      await Promise.all(this.view === "log" ? [log(this.kind)]
        : this.view === "reminders" ? (all ? [take("reminders", "nexus", REMINDERS_ARGS, (raw) => (Array.isArray(raw?.reminders) ? normalizeReminders(raw.reminders, null) : null), (v) => { this.reminders = remindersOn(on, v); })] : [])
          : [log("crew"), ...(all ? [log("task"), crews(), take("tasks", "clockwork", TASKS_ARGS, normalizeTasks, (v) => { this.tasks = v; })] : [])]);
      if (gone()) return;
      this.reading = false; this.readAt = Date.now();
      cx.notify();
    });
  }
}
