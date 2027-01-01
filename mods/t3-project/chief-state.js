// The Chief's Overview: its reads (`nexus chief brief`, and the open requests' answers) while the tab is in front, and what its
// rows can do. Nothing is written but by a press.
import { exec } from "herdr";
import { CHIEF_ARGS, REQUESTS_ARGS, closeRequestArgs, readOverview, readRequests, wakeArgs } from "./chief-model.js";
import { cliError } from "./model.js";

const FRESH = 15000, WAIT = 10000, WAKE_WAIT = 45000;

export class ChiefState {
  constructor(page) { this.page = page; this.seq = 0; this.on = null; this.reset(); }

  reset() {
    this.seq++; this.reading = false; this.askedAt = 0;
    /** The last answer that wasn't a failure. @type {any} */ this.answer = null;
    this.answeredAt = 0;
    /** Why the latest read failed, "" when it didn't. */ this.problem = "";
    /** Leads' answers by item id. @type {Map<string, { reply: string, status: string, cardId: string }>} */ this.replies = new Map();
    /** The request whose Close was pressed once. */ this.armed = "";
    /** What is under way, `wake:<slug>` or an item's id, and why one failed. */ this.busy = new Set();
    /** @type {Record<string, string>} */ this.errors = {};
  }

  /** Whether the last answer still stands: the latest read didn't fail, and the next isn't long overdue. */
  current() { return !this.problem && Date.now() - this.answeredAt < 2 * FRESH; }

  /** nexus answers for its machine, so another Chief on the same one keeps the answer. */
  tick(machine, cx) {
    if (machine !== this.on) { this.on = machine; this.reset(); }
    if (this.reading || Date.now() - this.askedAt < FRESH) return;
    this.read(cx);
  }

  /** Reads now; an answer still on its way is dropped, as it may be from before what asked. */
  refresh(cx) { this.read(cx); cx.notify(); }

  run(args, timeout = WAIT) {
    return exec("nexus", args, { on: this.on, timeout }).catch((e) => ({ code: -1, stdout: "", stderr: String(e?.message ?? e) }));
  }

  read(cx) {
    const seq = ++this.seq;
    this.reading = true; this.askedAt = Date.now();
    cx.spawn(async (cx) => {
      const [brief, requests] = await Promise.all([this.run(CHIEF_ARGS), this.run(REQUESTS_ARGS)]);
      if (this.page.closed || this.seq !== seq) return;
      const got = readOverview(brief);
      this.reading = false;
      this.problem = got.kind === "failed" ? got.error : "";
      if (got.kind !== "failed") { this.answer = got; this.answeredAt = Date.now(); this.replies = readRequests(requests) ?? new Map(); }
      cx.notify();
    });
  }

  /** One press of a row: `key` is busy until nexus answers, its error stays under the row, and the page is read again. */
  act(key, { argv = null, error = "" }, timeout, cx) {
    if (this.busy.has(key)) return;
    this.armed = "";
    delete this.errors[key];
    if (!argv) { this.errors[key] = error; cx.notify(); return; }
    const on = this.on, busy = this.busy;
    busy.add(key);
    cx.notify();
    cx.spawn(async (cx) => {
      const res = await this.run(argv, timeout);
      busy.delete(key);
      if (this.page.closed || this.on !== on || this.busy !== busy) return;
      if (res.code !== 0) this.errors[key] = cliError(res);
      this.refresh(cx);
    });
  }

  wake(slug, cx) { this.act(`wake:${slug}`, wakeArgs(slug), WAKE_WAIT, cx); }

  /** A closed request can't be reopened, so the first press only arms it. */
  close(id, cx) {
    if (this.armed !== id) { this.armed = id; cx.notify(); return; }
    this.act(id, closeRequestArgs(id), WAIT, cx);
  }
}
