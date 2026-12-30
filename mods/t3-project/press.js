// What the Press tab knows and does: Press's editions and jobs, read while the tab or Crew is in front, and the page beside them.
import { TextareaState } from "gpui-base";
import { exec, notify, readTextFile, writeTextFile } from "herdr";
import { BrowserView } from "./browser-view.js";
import { openInBrowser } from "./fb/fb-actions.js";
import {
  PRESS_JOBS, pressReadArgs, pressRoot, pressRunArgs, parsePress, pressListArgs, pressHistoryArgs, pressCreateArgs, pressEnableArgs, pressDisableArgs, previewArgs, applyArgs,
  revisionOf, clockworkError, parseJobs, parseHistory, editionAt, fileUrl, pressText,
  PRESS_TEMPLATES, isTemplateText, parsePressConfig, pressConfigPath, promptEntry, promptOf, withPrompt,
} from "./press-model.js";

export const PRESS_SPLIT_WIDTH = 860;
const FRESH = 15000, BUSY = 3000, WAIT = 15000, SAID = 8000;
const EMPTY = { editions: { front: [], project: [], weekly: [] }, bins: {}, runs: {}, locked: false };
const answer = (command, args, on) => exec(command, args, { on, timeout: WAIT }).catch((e) => ({ code: -1, stdout: "", stderr: String(e?.message ?? e) }));

export class Press {
  constructor(view, cx) {
    this.view = view;
    this.focus = cx.focus_handle();
    this.page = new BrowserView({ focus: this.focus, isClosed: () => Boolean(view.closed), keyContext: "PressBrowser", keyActions: "press-browser" });
    this.page.onEscape = (cx) => this.back(cx);
    this.page.onNav = (cx) => this.followPage(cx);
    this.scope = "front";
    this.reset("");
  }

  reset(key) {
    this.key = key; this.seq = (this.seq ?? 0) + 1; this.readSeq = 0;
    this.data = EMPTY; this.jobs = null; this.history = {};
    this.loaded = false; this.reading = false; this.readAt = 0; this.problem = "";
    /** By scope, the edition picked; none is the newest, which a new one then replaces. */ this.picked = {};
    /** Narrow: the page stands in the list's place. */ this.opened = false;
    /** The edition the browser was last sent to, with its file's time. */ this.live = "";
    /** @type {{ id: string, text: string | null } | null} */ this.text = null; this.asText = false;
    this.busy = new Set(); this.errors = {}; this.started = new Set();
    /** press.json as last read (parsePressConfig). */ this.config = { doc: {}, error: "" };
    /** What the last save or reset did, for a while, on its row. @type {{ target: string, text: string, bad?: boolean, undo?: any } | null} */ this.said = null;
    this.dropForm();
  }

  wide() { return this.view.width >= PRESS_SPLIT_WIDTH; }
  list() { return this.data.editions[this.scope]; }
  current() { return this.list().find((e) => e.key === this.picked[this.scope]) ?? this.list()[0] ?? null; }
  /** The page followed a link to something that isn't an edition here. */
  away() { return this.live !== "" && !["", "about:blank"].includes(this.page.nav.url) && !editionAt(this.data.editions, this.page.nav.url); }
  running(id) { const spec = PRESS_JOBS.find((x) => x.id === id); return this.data.runs[spec.name]?.state === "running" || Boolean(this.jobs?.[id]?.running) || this.busy.has(`run:${id}`); }
  anyRunning() { return this.data.locked || PRESS_JOBS.some((x) => this.running(x.id)); }

  /** Another project, or another machine's: nothing read for the last one stays. */
  turn() {
    const v = this.view, p = v.chief ? null : v.project, key = p ? `${v.machine ?? ""}|${p.dir}` : "";
    if (key !== this.key) { this.page.pause(); this.reset(key); }
  }

  // Every look, shown or not: hidden, nothing is read and the browser stops drawing.
  tick(shown, cx) {
    const v = this.view;
    this.turn();
    if (shown && this.key && (v.tab === "press" || v.tab === "crew") && !this.reading && Date.now() - this.readAt > (this.anyRunning() ? BUSY : FRESH)) this.read(cx);
    this.follow(shown, cx);
  }

  read(cx) {
    const dir = this.view.project?.dir, on = this.view.machine, seq = this.seq;
    if (!dir || this.reading) return;
    const n = ++this.readSeq;
    this.reading = true;
    cx.spawn(async (cx) => {
      const [files, config, list] = await Promise.all([answer("sh", pressReadArgs(pressRoot(dir), dir), on),
        readTextFile(pressConfigPath(dir), { on }).then(parsePressConfig).catch((e) => ({ doc: null, error: `Couldn't read press.json: ${e?.message ?? e}` })), answer("clockwork", pressListArgs(), on)]);
      const jobs = parseJobs(list), history = {};
      await Promise.all(PRESS_JOBS.filter((x) => jobs?.[x.id]).map(async (x) => { history[x.id] = parseHistory(await answer("clockwork", pressHistoryArgs(x), on)); }));
      if (this.view.closed || this.seq !== seq || this.readSeq !== n) return;
      this.reading = false; this.readAt = Date.now(); this.loaded = true;
      this.problem = files.code === 0 ? "" : files.stderr.trim() || "Couldn't read the editions.";
      if (files.code === 0) this.data = parsePress(files.stdout, dir);
      this.jobs = jobs; this.history = history; this.config = config;
      for (const id of [...this.started]) if (!this.running(id)) { this.started.delete(id); this.picked = {}; }
      this.follow(true, cx);
      cx.notify();
    });
  }

  /** Reads now; a read under way may have missed what just changed, so its answer is dropped. */
  refresh(cx) { this.turn(); this.reading = false; this.read(cx); }

  // The page beside the list: the browser for HTML on this computer, else the Markdown.
  follow(shown, cx) {
    const v = this.view, e = this.current(), seen = shown && v.tab === "press" && !this.form && Boolean(e) && (this.wide() || this.opened);
    if (!seen || !this.asPage(e)) {
      if (this.live) { this.page.pause(); this.live = ""; }
      if (seen) this.readText(e, cx);
      return;
    }
    const want = `${e.id}@${e.stamp}`, dropped = !this.page.sock && !this.page.connecting && !this.page.error && !this.page.loading;
    if (this.live !== want || dropped) { this.live = want; this.page.load(fileUrl(e.html), cx); }
    else if (this.page.schemeChanged()) this.page.load(this.page.nav.url, cx);
  }

  asPage(e) { return Boolean(e.html) && !this.view.machine && !(this.asText && e.md); }

  readText(e, cx) {
    const id = `${e.id}@${e.stamp}`, seq = this.seq, on = this.view.machine;
    if (this.text?.id === id || !e.md) return;
    this.text = { id, text: null };
    cx.spawn(async (cx) => {
      const text = await readTextFile(e.md, { on }).catch(() => null);
      if (this.view.closed || this.seq !== seq || this.text?.id !== id) return;
      this.text = { id, text: pressText(text ?? "") };
      cx.notify();
    });
  }

  // A link in the page to another edition moves the list with it.
  followPage(_cx) {
    const e = this.live && editionAt(this.data.editions, this.page.nav.url);
    if (!e || e.id === this.current()?.id) return;
    this.scope = e.scope;
    this.mark(e);
    this.live = `${e.id}@${e.stamp}`;
  }

  mark(e) { this.picked = { ...this.picked, [e.scope]: e.key === this.data.editions[e.scope][0]?.key ? "" : e.key }; }

  pick(e, cx) {
    if (this.unsaved()) return;
    this.dropForm();
    this.mark(e);
    this.scope = e.scope; this.opened = true; this.asText = false;
    if (this.away()) this.live = "";
    this.follow(true, cx);
    cx.notify();
  }
  setScope(scope, cx) { this.scope = scope; this.asText = false; this.follow(true, cx); cx.notify(); }
  /** The next older (1) or newer (-1) edition; null at the end. */
  beside(step) { const list = this.list(), i = list.indexOf(this.current()); return i < 0 ? null : list[i + step] ?? null; }
  back(cx) { this.opened = false; this.view.handle.focus(); this.follow(true, cx); cx.notify(); }
  retry(cx) { this.live = ""; this.asText = false; this.follow(true, cx); cx.notify(); }
  showText(cx) { this.asText = true; this.follow(true, cx); cx.notify(); }
  reload(cx) { this.live = ""; this.text = null; this.refresh(cx); this.follow(true, cx); cx.notify(); }
  openOut() { const e = this.current(), url = this.away() ? this.page.nav.url : ""; if (url || e) openInBrowser(/^https?:/.test(url) ? url : url ? decodeURIComponent(url.replace(/^file:\/\//, "").replace(/[?#].*$/, "")) : e.html || e.md); }

  // ---- Prompts ----
  slug() { return this.view.project?.slug ?? ""; }
  promptIn(target) { return promptOf(this.config.doc, target, this.slug()); }

  dropForm() { this.form?.text.release(); /** @type {any} */ this.form = null; }
  closeForm(cx) { this.dropForm(); this.view.handle.focus(); this.follow(true, cx); cx.notify(); }
  /** Words of the person's own in the editor would be lost: says so instead. */
  unsaved() {
    const text = this.form?.text.value() ?? "", own = Boolean(this.form) && text.trim() !== "" && text !== this.form.opened && !isTemplateText(text);
    if (own) notify({ title: "Finish the open prompt first", body: "It has unsaved changes. Save or cancel it.", level: "warning" });
    return own;
  }

  /** Only this computer's files can be written. */
  canPrompt() { return this.loaded && !this.view.machine; }

  openPrompt(target, cx) {
    if (!this.canPrompt() || this.form?.target === target || this.form?.saving || this.unsaved()) return;
    this.dropForm();
    this.said = null;
    const used = this.promptIn(target), start = used ?? { template: PRESS_TEMPLATES[0].id, prompt: PRESS_TEMPLATES[0].prompt };
    const form = this.form = { target, template: start.template, opened: start.prompt, was: promptEntry(this.config.doc, target, this.slug()), kept: null, saving: "", error: this.config.error,
      text: TextareaState.new({ value: start.prompt, placeholder: "What to lead with, what to leave out, and how it should read" }) };
    form.text.on("change", (_e, cx) => cx.notify());
    form.text.focus();
    this.follow(true, cx);
    cx.notify();
  }

  /** Puts a template in the editor; what was written there by hand is kept for `restore`. */
  useTemplate(id, cx) {
    const form = this.form, tpl = PRESS_TEMPLATES.find((x) => x.id === id), text = form?.text.value() ?? "";
    if (!form || !tpl || form.saving) return;
    if (text.trim() && !isTemplateText(text)) form.kept = { template: form.template, prompt: text };
    form.template = id; form.error = this.config.error;
    form.text.set_value(tpl.prompt);
    form.text.focus();
    cx.notify();
  }
  restore(cx) {
    const form = this.form;
    if (!form?.kept || form.saving) return;
    form.template = form.kept.template;
    form.text.set_value(form.kept.prompt);
    form.kept = null;
    form.text.focus();
    cx.notify();
  }

  // Read afresh and written whole at once by Herdr, which refuses it if the file changed in between: Press's own settings and other prompts stay.
  async writePrompt(target, slug, dir, entry, was) {
    const file = pressConfigPath(dir), text = await readTextFile(file), next = withPrompt(text, target, slug, entry, was);
    if (next.error) return next;
    if (text === null) {
      const made = await answer("mkdir", ["-p", file.replace(/\/[^/]*$/, "")], null);
      if (made.code !== 0) return { error: made.stderr.trim() || "Couldn't make the _journal folder." };
    }
    await writeTextFile(file, next.text, text);
    return next;
  }
  putPrompt(target, entry, was, done, cx) {
    const slug = this.slug(), dir = this.view.project?.dir, seq = this.seq;
    cx.spawn(async (cx) => {
      /** @type {{ doc?: any, error: string }} */ const res = await this.writePrompt(target, slug, dir, entry, was).catch((e) => ({ error: `Couldn't save press.json: ${e?.message ?? e}` }));
      if (this.view.closed || this.seq !== seq) return;
      if (!res.error) this.config = { doc: res.doc, error: "" };
      done(res.error, cx);
      this.refresh(cx);
      cx.notify();
    });
  }
  say(said, cx) {
    this.said = said;
    cx.timer.after(SAID, (cx) => { if (this.said === said) { this.said = null; cx.notify(); } });
  }

  savePrompt(cx) {
    const form = this.form, prompt = form?.text.value().trim();
    if (!form || form.saving) return;
    form.error = prompt ? "" : "Write a prompt, or use Reset to default.";
    if (prompt) {
      form.saving = "save";
      this.putPrompt(form.target, { template: form.template || "custom", prompt }, form.was, (error, cx) => this.wrote(form, error, { target: form.target, text: "Saved for the next run" }, cx), cx);
    }
    cx.notify();
  }
  resetPrompt(cx) {
    const form = this.form;
    if (!form || form.saving || !form.was) return;
    form.saving = "reset"; form.error = "";
    this.putPrompt(form.target, null, form.was, (error, cx) => this.wrote(form, error, { target: form.target, text: "Reset to default", undo: form.was }, cx), cx);
    cx.notify();
  }
  wrote(form, error, said, cx) {
    form.saving = ""; form.error = error;
    if (error) return;
    if (this.form === form) this.closeForm(cx);
    this.say(said, cx);
  }
  undoReset(cx) {
    const said = this.said;
    if (!said?.undo) return;
    this.said = null;
    this.putPrompt(said.target, said.undo, null, (error, cx) => this.say({ target: said.target, text: error || "Prompt restored", bad: Boolean(error) }, cx), cx);
    cx.notify();
  }

  // ---- Jobs ----
  start(id, cx) {
    const spec = PRESS_JOBS.find((x) => x.id === id), key = `run:${id}`, on = this.view.machine, seq = this.seq;
    if (this.anyRunning()) return;
    this.busy.add(key); this.started.add(id); delete this.errors[id];
    cx.notify();
    cx.spawn(async (cx) => {
      const res = await answer("sh", pressRunArgs(spec), on);
      if (this.view.closed || this.seq !== seq) return;
      this.busy.delete(key);
      if (res.code !== 0) { this.started.delete(id); this.errors[id] = res.stderr.trim() || "It didn't start."; }
      // Shown as running at once: the next read, soon, says how it really is.
      else this.data = { ...this.data, runs: { ...this.data.runs, [spec.name]: { state: "running", code: NaN, at: Date.now(), line: "" } } };
      this.refresh(cx);
      cx.notify();
    });
  }

  /** The switch, and only a click on it: a job that isn't there is made as press-schedule has it, turned on. */
  toggle(id, cx) {
    const spec = PRESS_JOBS.find((x) => x.id === id), key = `job:${id}`, job = this.jobs?.[id], bin = this.data.bins[spec.name], on = this.view.machine, seq = this.seq;
    if (this.busy.has(key) || !this.jobs || (!job && !bin)) return;
    const args = !job ? pressCreateArgs(spec, bin) : job.on ? pressDisableArgs(spec) : pressEnableArgs(spec);
    this.busy.add(key); delete this.errors[id];
    cx.notify();
    cx.spawn(async (cx) => {
      const seen = await answer("clockwork", previewArgs(args), on), revision = revisionOf(seen);
      const res = revision ? await answer("clockwork", applyArgs(args, revision), on) : seen;
      const list = await answer("clockwork", pressListArgs(), on);
      if (this.view.closed || this.seq !== seq) return;
      this.busy.delete(key);
      if (!revision || res.code !== 0) this.errors[id] = clockworkError(res);
      this.jobs = parseJobs(list) ?? this.jobs;
      this.refresh(cx);
      cx.notify();
    });
  }
}
