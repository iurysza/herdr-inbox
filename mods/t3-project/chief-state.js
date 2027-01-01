// The Chief page's one read, `nexus chief brief`, while the page is in front. It runs nothing else and writes nothing.
import { exec } from "herdr";
import { CHIEF_ARGS, readOverview } from "./chief-model.js";

const FRESH = 15000, WAIT = 10000;

export class ChiefState {
  constructor(page) { this.page = page; this.seq = 0; this.on = null; this.reset(); }

  reset() {
    this.seq++; this.reading = false; this.askedAt = 0;
    /** The last answer that wasn't a failure. @type {any} */ this.answer = null;
    this.answeredAt = 0;
    /** Why the latest read failed, "" when it didn't. */ this.problem = "";
  }

  /** Whether the last answer still stands: the latest read didn't fail, and the next isn't long overdue. */
  current() { return !this.problem && Date.now() - this.answeredAt < 2 * FRESH; }

  /** nexus answers for its machine, so another Chief on the same one keeps the answer. */
  tick(machine, cx) {
    if (machine !== this.on) { this.on = machine; this.reset(); }
    if (this.reading || Date.now() - this.askedAt < FRESH) return;
    const seq = ++this.seq;
    this.reading = true; this.askedAt = Date.now();
    cx.spawn(async (cx) => {
      const got = readOverview(await exec("nexus", CHIEF_ARGS, { on: machine, timeout: WAIT }).catch((e) => ({ code: -1, stdout: "", stderr: String(e?.message ?? e) })));
      if (this.page.closed || this.seq !== seq) return;
      this.reading = false;
      this.problem = got.kind === "failed" ? got.error : "";
      if (got.kind !== "failed") { this.answer = got; this.answeredAt = Date.now(); }
      cx.notify();
    });
  }
}
