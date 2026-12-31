// The Press tab and the Crew tab's forms on the real page: what each click runs, and what is drawn while it does and after.
const assert = require("node:assert/strict");
const { find, walk, strings, fire, plain } = require("../../shared/check-kit.js");
const { loadMod, makeCx, THEME } = require("./harness.cjs");

const DIR = "/h/.projects/ai", FRONT = "/h/.projects/_journal/front-page";
const ok = (o) => ({ code: 0, stdout: typeof o === "string" ? o : JSON.stringify(o), stderr: "" });
const BINS = "B\tpress-daily\t/b/press-daily\nB\tpress-weekly\t/b/press-weekly\n";
const TWO = `F\tfront\t100\t2026-12-27.html\nF\tfront\t100\t2026-12-27.md\nF\tfront\t100\t2026-12-28.html\nF\tfront\t100\t2026-12-28.md\nH\tfront\t2026-12-28.md\tNewest\nH\tfront\t2026-12-27.md\tOlder\n${BINS}`;

(async () => {
  const crew = [{ id: "janitor", title: "Janitor", writes: "branch", triggers: ["schedule", "lead"], schedule: "0 21 * * *", clockworkState: "enabled", nextRunAt: "2099-01-01T00:00:00Z" },
    { id: "reviewer", title: "Reviewer", writes: "none", triggers: ["lead"], schedule: null, clockworkState: "none" }];
  const role = { id: "janitor", triggers: [{ kind: "schedule", expr: "0 21 * * *", quiet: "06:00-18:00" }, { kind: "lead" }] };
  const files = { [`${DIR}/crew/janitor/role.json`]: JSON.stringify(role), [`${DIR}/crew/reviewer/role.json`]: '{"id":"reviewer"}',
    "/app/data/mentions-browser/state.json": '{"port":1,"version":9}', "/app/data/mentions-browser/token": "tok" };
  const jobs = {}, log = [], sent = [], inbox = [];
  let disk = TWO, crewAnswer = () => ok("{}"), theme = THEME, wake = null;
  const env = { runs: [], openedPreviews: [], connect: async () => ({ write: async (s) => { sent.push(JSON.parse(s)); }, close() {}, read: () => new Promise((r) => { wake = r; }) }) };
  env.herdr = {
    checking: () => false, layout: () => null, spaces: () => [{ id: "s", name: "AI", active: true, machine: null, tabs: [] }], panes: () => [], terminals: () => [],
    focused: () => ({ terminal: "", pane: "", cwd: DIR }), nextCommand: () => new Promise(() => {}), run() {}, notify: (n) => inbox.push(n), props: () => null,
    theme: () => theme, settings: () => ({ zoom: 1, font_family: "m" }), home: () => "/h",
    readTextFile: async (f) => files[f] ?? null,
    writeTextFile: async (f, text, was) => { if ((files[f] ?? null) !== was) throw new Error("stale"); log.push(["write", f]); files[f] = text; },
    exec: async (cmd, args) => {
      if (cmd === "sh") {
        if (args[3] === "/h/.projects") return ok(disk);
        if (args[2] === "press") { log.push(["start", ...args.slice(4)]); return ok(""); }
        return ok("/bin/node");
      }
      if (cmd === "clockwork") {
        if (args[1] === "list") return ok({ jobs: Object.entries(jobs).map(([job, on]) => ({ job, activation: on ? "enabled" : "disabled", schedule: "45 6 * * *", state: { type: on ? "scheduled" : "disabled" } })) });
        if (args[1] === "history") return ok({ runs: [] });
        log.push(["clockwork", ...args]);
        if (args.includes("--dry-run")) return ok({ revision: "rev_1" });
        jobs[args[2]] = args[1] !== "disable";
        return ok({ ok: true });
      }
      if (cmd !== "nexus") return ok("");
      if (args[0] === "list") return ok([{ slug: "ai", name: "AI", folders: [DIR], spaces: ["AI"] }]);
      if (args[0] === "show") return ok({ dir: DIR, manifest: { slug: "ai", name: "AI" }, config: {}, files: { core: [], links: [], artifacts: [] }, board: { available: false } });
      if (args[0] === "room") return ok({ version: 1, project: "ai", agents: [], crew });
      log.push(args);
      return crewAnswer(args);
    },
  };
  const Project = loadMod(env), p = new Project(), cx = makeCx();
  p.init({}, cx); p.look(cx); await cx.flush();
  p.look(cx); await cx.flush();
  const draw = () => p.render(cx), press = (id) => fire(find(draw(), id), "on_click", { }, cx), text = (id) => strings(find(draw(), id)).join(" ");
  const opened = () => sent.filter((m) => m.t === "open").map((m) => m.url), calls = () => plain(log.splice(0));
  const tick = async (shown = true) => { p.press.tick(shown, cx); await cx.flush(); };

  // ---- Reading: the newest opens by itself, live and in the window's scheme ----
  p.width = 1000; p.setTab("press", cx); await cx.flush();
  assert.ok(find(draw(), "t3-press-split") && find(draw(), "t3-press-page"));
  assert.deepEqual(plain(sent.filter((m) => m.t === "open").map((m) => [m.url, m.scheme])), [[`file://${FRONT}/2026-12-28.html`, "dark"]]);
  assert.match(text("t3-press-edition-front-2026-12-28"), /Mon 28 Dec.* Newest/);
  assert.match(text("t3-press-crew"), /2 roles · 1 scheduled Open Crew/);
  assert.equal(find(draw(), "t3-press-newer").handlers.on_click, undefined, "nothing newer");
  press("t3-press-older"); await cx.flush();
  assert.equal(opened().at(-1), `file://${FRONT}/2026-12-27.html`);
  await tick(); assert.equal(opened().length, 2, "a look doesn't load it again");
  theme = { ...THEME, background: "#ffffff" }; await tick();
  assert.equal(sent.filter((m) => m.t === "open").at(-1).scheme, "light", "the window turned light");
  await tick(false); assert.equal(sent.at(-1).t, "pause", "hidden, it stops drawing");
  await tick(); assert.equal(opened().length, 4, "and comes back");
  // A link in the page to another edition moves the list; any other page offers the way back.
  const say = async (m) => { const line = `${JSON.stringify(m)}\n`; wake(Uint8Array.from(Buffer.from(line))); await cx.flush(); };
  await say({ t: "nav", url: `file://${FRONT}/2026-12-28.html` });
  assert.equal(p.press.current().key, "2026-12-28");
  await tick(); assert.equal(opened().length, 4, "the page is there already");
  await say({ t: "nav", url: "https://example.com/", title: "Elsewhere" });
  assert.ok(find(draw(), "t3-press-return") && text("t3-press-title") === "Elsewhere");
  press("t3-press-return"); await cx.flush();
  assert.equal(opened().at(-1), `file://${FRONT}/2026-12-28.html`);

  // ---- Empty scopes, and Markdown where there is no page ----
  press("t3-press-scope-project"); await cx.flush();
  assert.match(text("t3-press-empty"), /No journal for AI yet/);
  press("t3-press-empty-front"); assert.equal(p.press.scope, "front");
  disk = `F\tfront\t200\t2026-12-29.md\nH\tfront\t2026-12-29.md\tText only\n${BINS}`; files[`${FRONT}/2026-12-29.md`] = "---\na: b\n---\n# Hello";
  p.press.refresh(cx); await cx.flush();
  assert.equal(walk(find(draw(), "t3-press-text-front-2026-12-29")).find((n) => n.kind === "markdown").source, "# Hello", "without its front matter");
  disk = TWO; p.press.refresh(cx); await cx.flush();

  // ---- The switch: made as press-schedule has it and turned on, then off, then on, each with Clockwork's own revision ----
  calls();
  assert.match(text("t3-press-daily"), /Daily at 06:45 .·. No runs yet/);
  press("t3-press-daily-toggle");
  assert.equal(find(draw(), "t3-press-daily-toggle").handlers.on_click, undefined, "one press at a time");
  await cx.flush();
  const create = ["clockwork", "job", "create", "press-daily", "--schedule", "45 6 * * *", "--command", "/b/press-daily --catch-up", "--timeout", "3600", "--lifecycle-exit-codes", "--tag", "press", "--enable"];
  assert.deepEqual(calls(), [[...create, "--dry-run", "--json"], [...create, "--yes", "--if-revision", "rev_1", "--json"]]);
  for (const verb of ["disable", "enable"]) {
    press("t3-press-daily-toggle"); await cx.flush();
    assert.deepEqual(calls().at(-1), ["clockwork", "job", verb, "press-daily", "--yes", "--if-revision", "rev_1", "--json"]);
  }

  // ---- Run now: the program itself, never the job; what it wrote opens ----
  press("t3-press-older"); await cx.flush();
  disk = `${TWO}R\tpress-daily\trunning\t100\t\n`;
  press("t3-press-daily-run"); await cx.flush();
  assert.deepEqual(calls(), [["start", "press-daily", "--catch-up"]]);
  assert.match(find(draw(), "t3-press-daily-run").style.accessibility_label, /is running/); assert.match(text("t3-press-daily"), /running now/);
  assert.equal(find(draw(), "t3-press-weekly-run").handlers.on_click, undefined, "Press runs one at a time");
  disk = `${TWO}F\tfront\t300\t2026-12-29.html\nR\tpress-daily\t0\t400\t\n`;
  p.press.refresh(cx); await cx.flush();
  assert.equal(opened().at(-1), `file://${FRONT}/2026-12-29.html`);
  assert.match(text("t3-press-daily"), /ran \d+\w+ ago/);

  // ---- Narrow: the list, then the page with a way back ----
  p.width = 500; press("t3-press-back"); press("t3-press-edition-front-2026-12-28"); await cx.flush();
  assert.ok(find(draw(), "t3-press-page") && !find(draw(), "t3-press-rail"));
  press("t3-press-back"); assert.ok(find(draw(), "t3-press-rail"));

  // ---- Prompts: a template fills the editor, and Save, Reset and Undo change only their own entry of press.json ----
  const CONFIG = "/h/.projects/_journal/press.json", other = { template: "ship-log", prompt: "O" }, saved = () => JSON.parse(files[CONFIG]);
  const again = async () => { p.press.refresh(cx); await cx.flush(); }, box = () => p.press.form.text;
  files[CONFIG] = JSON.stringify({ timeZone: "Europe/Berlin", extra: [1], projectPrompts: { other } });
  p.width = 1000; await again(); calls();
  assert.match(text("t3-press-prompt-daily"), /^Daily Default$/);
  assert.match(text("t3-press-prompt-project"), /^This project Default$/);
  press("t3-press-prompt-daily"); await cx.flush();
  assert.ok(find(draw(), "t3-press-form") && find(draw(), "t3-press-rail") && !find(draw(), "t3-press-page"), "in the page's place, beside the list");
  assert.equal(sent.at(-1).t, "pause", "the page under it stops drawing");
  assert.match(text("t3-press-form-templates"), /News desk Executive brief Ship log Finance & ops Research & notes/);
  assert.match(box().value(), /balanced/, "starts from the default template");
  assert.equal(find(draw(), "t3-press-form-reset").handlers.on_click, undefined, "nothing to reset");
  press("t3-press-form-template-finance-ops");
  assert.match(box().value(), /deadline/);
  assert.equal(find(draw(), "t3-press-form-restore"), null, "an untouched template needs no way back");
  box().set_value("My own words"); press("t3-press-form-template-ship-log"); press("t3-press-form-restore");
  assert.deepEqual([box().value(), p.press.form.template], ["My own words", "finance-ops"], "written words come back");
  press("t3-press-edition-front-2026-12-27"); press("t3-press-prompt-weekly");
  assert.equal(p.press.form.target, "daily", "neither an edition nor another prompt throws them away");
  assert.equal(inbox.splice(0).length, 2);
  box().set_value("  "); press("t3-press-form-save"); await cx.flush();
  assert.match(text("t3-press-form-err"), /Write a prompt/); assert.deepEqual(calls(), []);
  box().set_value("My own words"); press("t3-press-form-save");
  assert.match(text("t3-press-form-save"), /Saving…/);
  await cx.flush();
  assert.deepEqual(calls(), [["write", CONFIG]]);
  assert.deepEqual(saved(), { timeZone: "Europe/Berlin", extra: [1], projectPrompts: { other }, prompts: { daily: { template: "finance-ops", prompt: "My own words" } } });
  assert.match(text("t3-press-prompt-daily"), /Saved for the next run/);
  assert.ok(!p.press.form && find(draw(), "t3-press-page"));

  // This project's, narrow: in the list's place, and Cancel writes nothing.
  p.width = 500; press("t3-press-prompt-project");
  assert.ok(find(draw(), "t3-press-form") && !find(draw(), "t3-press-rail"));
  assert.match(text("t3-press-form-title"), /^AI prompt$/);
  press("t3-press-form-cancel"); assert.ok(find(draw(), "t3-press-rail"));
  press("t3-press-prompt-project"); press("t3-press-form-template-research-digest"); press("t3-press-form-save"); await cx.flush();
  assert.deepEqual([saved().projectPrompts.other, saved().projectPrompts.ai.template, saved().prompts.daily.prompt], [other, "research-digest", "My own words"]);
  p.press.said = null; assert.match(text("t3-press-prompt-project"), /Research & notes/);

  // Reset takes its entry out, and Undo puts it back.
  press("t3-press-prompt-daily"); press("t3-press-form-reset"); await cx.flush();
  assert.equal(saved().prompts, undefined); assert.equal(Object.keys(saved().projectPrompts).length, 2);
  let kept = 0; fire(find(draw(), "t3-press-prompt-daily-undo"), "on_click", {}, { ...cx, stop_propagation: () => { kept++; } });
  assert.ok(kept && !p.press.form, "Undo's click isn't the row's"); await cx.flush();
  assert.deepEqual(saved().prompts.daily, { template: "finance-ops", prompt: "My own words" });

  // Changed or broken under the open editor: said there, with the words still in it, and the file left alone.
  for (const [now, why] of [[{ ...saved(), prompts: { daily: other } }, /changed on disk/], ["{ nope", /isn't valid JSON/]]) {
    press("t3-press-prompt-daily"); box().set_value("Kept");
    files[CONFIG] = typeof now === "string" ? now : JSON.stringify(now); const before = files[CONFIG];
    press("t3-press-form-save"); await cx.flush();
    assert.match(text("t3-press-form-err"), why);
    assert.deepEqual([files[CONFIG], box().value()], [before, "Kept"]);
    press("t3-press-form-cancel"); await again();
  }
  assert.match(text("t3-press-prompt-daily"), /Can't read press\.json/);
  press("t3-press-prompt-daily"); assert.doesNotMatch(text("t3-press-form-hint"), /In use/, "what's in use isn't known"); press("t3-press-form-cancel");
  delete files[CONFIG]; p.press.said = null; await again(); inbox.length = 0;

  // ---- Crew: a new agent ----
  p.width = 1000; p.setTab("crew", cx); await cx.flush(); calls();
  assert.match(text("t3-crew-press"), /Daily on · latest Tue 29 Dec Open Press/);
  press("t3-crew-new-open");
  p.crewForm.title.set_value("Docs gardener"); p.crewForm.title.emit("change", cx);
  assert.equal(p.crewForm.id.value(), "docs-gardener");
  p.crewForm.id.set_value("docs"); p.crewForm.title.set_value("Docs"); p.crewForm.title.emit("change", cx);
  assert.equal(p.crewForm.id.value(), "docs", "an ID written by hand stays");
  p.crewForm.title.set_value(""); press("t3-crew-new-save");
  assert.match(text("t3-crew-new-err"), /title/); assert.deepEqual(calls(), []);
  p.crewForm.title.set_value("Docs"); p.crewForm.instructions.set_value("Keep them true.");
  press("t3-crew-new-writes-branch");
  crewAnswer = (a) => { if (a[1] === "add") { files[`${DIR}/crew/docs/ROLE.md`] = "# scaffold\n"; crew.push({ id: "docs", title: "Docs", writes: "branch", triggers: ["schedule", "lead"], schedule: "0 9 * * *", clockworkState: "disabled" }); } return ok("{}"); };
  press("t3-crew-new-save"); await cx.flush();
  assert.deepEqual(calls(), [["crew", "add", "ai", "docs", "--title=Docs", "--writes", "branch", "--schedule", "0 9 * * *", "--json"], ["write", `${DIR}/crew/docs/ROLE.md`], ["crew", "sync", "ai", "--apply", "--json"]], "never enabled");
  assert.equal(files[`${DIR}/crew/docs/ROLE.md`], "# Docs\n\nKeep them true.\n");
  assert.ok(find(draw(), "t3-crew-detail-docs") && !p.crewForm);

  // ---- Crew: a role's schedule ----
  const edit = async (preset, answer = () => ok("{}")) => {
    p.pickCrew("janitor", cx); await cx.flush(); calls();
    crewAnswer = (a) => (a[1] === "show" ? ok({ role }) : answer(a));
    press("t3-crew-schedule-edit"); await cx.flush();
    press(`t3-crew-sched-preset-${preset}`);
    const drawn = text("t3-crew-sched");
    press("t3-crew-sched-save"); await cx.flush();
    return { drawn, ran: calls() };
  };
  const file = `${DIR}/crew/janitor/role.json`, SYNC = ["crew", "sync", "ai", "--apply", "--json"], SHOW = ["crew", "show", "ai", "janitor", "--json"];
  let got = await edit("daily", (a) => (a[1] === "sync" ? { code: 1, stdout: "", stderr: "Error [RUNTIME]: down" } : ok("{}")));
  assert.match(got.drawn, /It would never run/, "09:00 is in its quiet hours");
  assert.deepEqual(got.ran, [SHOW, ["write", file], SYNC, ["write", file]]);
  assert.equal(files[file], JSON.stringify(role), "a refused schedule is put back");
  assert.match(text("t3-crew-sched-err"), /down/);
  got = await edit("6h");
  assert.deepEqual(got.ran, [SHOW, ["write", file], SYNC], "neither enabled nor disabled");
  assert.deepEqual(JSON.parse(files[file]).triggers[0], { kind: "schedule", expr: "every 6h", quiet: "06:00-18:00" });
  got = await edit("none");
  assert.deepEqual(got.ran, [SHOW, ["crew", "disable", "ai", "janitor", "--json"], ["write", file]], "its job is off before its schedule goes");
  assert.deepEqual(JSON.parse(files[file]).triggers, [{ kind: "lead" }]);
  assert.deepEqual(inbox, []);
  console.log("ok: Press reads, runs and schedules through the real commands and edits its prompts, and Crew adds an agent and changes a schedule without turning one on");
})().catch((e) => { console.error(e); process.exit(1); });
