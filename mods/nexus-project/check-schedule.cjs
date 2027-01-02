// The Crew tab: what nexus and Clockwork answered in words, then the real page: its views and scopes, and what each click runs.
const assert = require("node:assert/strict");
const { find, walk, strings, fire, plain } = require("../../shared/check-kit.js");
const { loadMod, makeCx, THEME } = require("./harness.cjs");

const DIR = "/h/.projects/ai", MIN = 60000;
const ok = (o) => ({ code: 0, stdout: typeof o === "string" ? o : JSON.stringify(o), stderr: "" }), no = (stderr) => ({ code: 1, stdout: "", stderr });
const ago = (min) => new Date(Date.now() - min * MIN).toISOString();
const entry = (o) => ({ ts: ago(10), kind: "crew", project: "ai", name: "janitor", status: "ok", summary: "", durationMs: 0, artifact: "", runId: "", source: "nexus", ...o });

(async () => {
  const crew = [{ id: "janitor", title: "Janitor", writes: "branch", triggers: ["schedule", "lead"], schedule: "0 21 * * *", clockworkState: "scheduled", nextRunAt: "2099-01-01T00:00:00Z", lastRun: { runId: "crun_1", at: ago(2000), outcome: "changes" } },
    { id: "reviewer", title: "Reviewer", writes: "none", triggers: ["lead"], schedule: null, clockworkState: "none", lastRun: { runId: "crun_2", at: ago(50), verdict: "approve" } },
    { id: "memory-consolidator", title: "Memory consolidator", writes: "none", triggers: ["event"], schedule: null, clockworkState: "none" }];
  const press = { id: "composite-press", title: "Composite Press", writes: "none", triggers: ["schedule", "lead"], schedule: "45 6 * * *", clockworkState: "disabled" };
  const others = { "chief-bridge": { project: "chief-bridge", crew: [press, { id: "helper", title: "Helper", triggers: ["lead"] }] }, down: null };
  const jobs = { jobs: [{ job: "zeta-off", activation: "disabled", schedule: "0 9 * * *", state: {} }, { job: "nightly-backup", activation: "enabled", schedule: "0 2 * * *", state: { next_run: "2099-01-01T00:00:00Z" } }, { job: "proj--ai--janitor", activation: "enabled" }, { job: "rem--ai--1", activation: "enabled" }] };
  const reminders = [{ id: "rem--ai--aa", kind: "oneshot", status: "active", nextRunAt: new Date(Date.now() + 20 * MIN).toISOString(), terminal: "t7", terminalAlive: true, project: "ai", message: "Check CI" },
    { id: "rem--chief-bridge--bb", kind: "after", status: "waiting", watchTerminal: "t9", terminal: "t8", project: "chief-bridge", message: "Then merge" }, { id: "rem--cc", kind: "oneshot", status: "paused", terminal: "t6", project: null, message: "Whoever" }];
  const log = [entry({ status: "skipped", summary: "unchanged_head: all 3 tracked repo HEADs unchanged since last run", runId: "r_1" }), entry({ ts: ago(50), name: "reviewer", summary: "Looks right", durationMs: 125000, artifact: `${DIR}/artifacts/crew/reviewer/crun_2.md`, runId: "crun_2" }),
    entry({ ts: ago(60), kind: "reminder", name: "rem--ai--aa", status: "fired", summary: "Check CI" }), entry({ ts: ago(70), kind: "task", project: "", name: "nightly-backup", status: "failed", summary: "exit code 1", durationMs: 3816 }),
    entry({ ts: ago(80), kind: "press", project: "", name: "front-page", summary: "A headline", artifact: "/h/.projects/_journal/front-page/2026-12-28.html" }), entry({ ts: ago(90), project: "chief-bridge", name: "composite-press", status: "running", summary: "blocked: needs a key" })];
  const templates = [{ id: "hunt", title: "Hunt", summary: "Find it.", writes: "branch", triggers: ["schedule", "lead"], schedule: "0 10 * * 0", installed: false }, { id: "reviewer", title: "Reviewer", triggers: ["lead"], installed: true }];
  const role = { id: "janitor", triggers: [{ kind: "schedule", expr: "0 21 * * *", quiet: "06:00-18:00" }, { kind: "lead" }] };
  const files = { [`${DIR}/crew/janitor/role.json`]: JSON.stringify(role) };
  const env = { runs: [], openedPreviews: [] }, sent = [], notes = [];
  let crewAnswer = () => ok("{}"), logAnswer = null, gate = null;
  env.herdr = {
    checking: () => false, layout: () => null, spaces: () => [{ id: "s", name: "AI", active: true, machine: null, tabs: [] }], panes: () => [], terminals: () => [],
    focused: () => ({ terminal: "", pane: "", cwd: DIR }), nextCommand: () => new Promise(() => {}), run: (...a) => env.runs.push(a), notify: (n) => notes.push(n), props: () => null,
    theme: () => THEME, settings: () => ({ zoom: 1, font_family: "m" }), home: () => "/h", readTextFile: async (f) => files[f] ?? null,
    writeTextFile: async (f, text, was) => { if ((files[f] ?? null) !== was) throw new Error("stale"); sent.push(["write", f]); files[f] = text; },
    exec: async (cmd, args) => {
      if (cmd === "clockwork") { sent.push([cmd, ...args]); return ok(jobs); }
      if (cmd !== "nexus") { sent.push([cmd, ...args]); return ok(""); }
      if (args[0] === "list") return ok([{ slug: "ai", name: "AI", folders: [DIR], spaces: ["AI"] }, { slug: "chief-bridge", name: "Chief", folders: [] }, { slug: "down", name: "Down", folders: [] }]);
      if (args[0] === "show") return ok({ dir: DIR, manifest: { slug: "ai", name: "AI" }, config: {}, files: { core: [], links: [], artifacts: [] }, board: { available: false }, reminders });
      if (args[0] === "room") return ok({ version: 1, project: "ai", agents: [], crew, crewTemplates: templates });
      sent.push(args);
      if (gate) await gate;
      if (args[0] === "log") {
        if (logAnswer) return logAnswer();
        const at = (f) => args[args.indexOf(f) + 1], slug = args.includes("--project") ? at("--project") : "", kind = args.includes("--kind") ? at("--kind") : "";
        return ok({ entries: log.filter((e) => (!slug || e.project === slug) && (!kind || e.kind === kind)), warnings: [] });
      }
      if (args[0] === "remind") return args[1] === "list" ? ok({ reminders }) : ok("");
      if (args[1] === "list") return others[args[2]] ? ok(others[args[2]]) : no("Error [RUNTIME]: broken");
      return crewAnswer(args);
    },
  };

  // ---- In words ----
  const m = loadMod(env, "./schedule-model.js");
  assert.deepEqual([m.logArgs("ai"), m.logArgs("", "task")].map(plain), [["log", "--project", "ai", "--limit", "100", "--json"], ["log", "--kind", "task", "--limit", "100", "--json"]]);
  const read = m.normalizeLog({ entries: [...log, entry({ kind: "new" }), entry({ ts: "x" }), entry({ artifact: "relative.md" })], warnings: ["w"] });
  assert.deepEqual([read.entries.length, read.entries.at(-1).artifact, plain(read.warnings), m.normalizeLog({}), m.normalizeLog(null)], [log.length + 1, "", ["w"], null, null]);
  const text = (status, summary) => m.entryText({ status, summary });
  assert.deepEqual([text("skipped", "unchanged_head"), text("skipped", "max_runs_per_day: 1/1 runs today"), text("skipped", "some_new_guard"), text("skipped", "too late to start"), text("ok", "unchanged_head"), text("running", "blocked: needs a key")],
    ["Nothing changed since its last run", "It had its runs for the day (1/1 runs today)", "Some new guard", "too late to start", "unchanged_head", "needs a key"], "the real reason, never lost");
  assert.deepEqual(["ok", "skipped", "failed", "running", "fired", "expired", "cancelled", "deferred", "later"].map((status) => m.entryStatus({ status, summary: "" }).tone), ["good", "warn", "bad", "accent", "good", "dim", "dim", "warn", "dim"]);
  assert.deepEqual([m.entryName(entry({ name: "daily-press" })), m.entryName(entry({ name: "daily-press" }), { "ai/daily-press": "The daily" }), m.entryName(entry({ kind: "task", name: "sync-x" }))], ["Daily Press", "The daily", "sync-x"], "a role not read yet still has a name");
  assert.equal(m.entryStatus({ status: "running", summary: "blocked: x" }).word, "blocked");
  assert.deepEqual([0, 200, 3816, 125000, 5400000, 7200000].map(m.durationText), ["", "<1s", "4s", "2m", "1h 30m", "2h"]);
  const noon = new Date(2026, 11, 31, 12).getTime(), H = 60 * MIN;
  assert.deepEqual(plain(m.logDays([{ at: noon }, { at: noon - 13 * H }, { at: noon - 14 * H }, { at: noon - 72 * H }], noon).map((d) => [d.title, d.entries.length])), [["Today", 1], ["Yesterday", 2], ["Mon 28 Dec", 1]]);
  const job = (o) => m.crewWhen({ triggers: ["schedule"], schedule: "0 21 * * *", clockworkState: "enabled", nextRunAt: "", ...o }, noon);
  assert.deepEqual([job({ nextRunAt: new Date(noon + 6 * H).toISOString() }), job({ clockworkState: "disabled" }), job({ clockworkState: "drift" }), job({ clockworkState: "unavailable" }), job({ paused: true }), job({ paused: true, pausedUntil: new Date(noon + H).toISOString() }), job({ triggers: ["lead"], schedule: "" }), job({ triggers: ["event"], schedule: "" })],
    ["Daily at 21:00, next in 6h", "Daily at 21:00, off", "Daily at 21:00, change not applied yet", "Daily at 21:00, scheduler unavailable", "Daily at 21:00, paused", "Daily at 21:00, paused until 13:00", "When the Lead asks", "On events"]);
  const skip = { at: noon - H, status: "skipped", summary: "unchanged_head", runId: "r" }, ran = { at: new Date(noon - 3 * H).toISOString(), outcome: "changes", runId: "c" };
  assert.deepEqual([m.lastRunText(skip, ran, noon), m.lastRunText(null, ran, noon), m.lastRunText(null, null, noon), m.lastRunText({ ...skip, at: noon - 5 * H }, ran, noon), m.lastRunText({ at: noon - 3 * H, status: "ok", summary: "", runId: "c" }, ran, noon)].map((x) => x.text),
    ["Skipped 1h ago: nothing changed since its last run", "Ran 3h ago: changes", "Never run", "Ran 3h ago: changes", "Ran 3h ago: changes"], "a skip isn't a run, and an older entry doesn't hide a newer run");

  // ---- Agents, this project ----
  const Project = loadMod(env), p = new Project(), cx = makeCx();
  p.init({}, cx); p.look(cx); await cx.flush();
  p.look(cx); await cx.flush();
  const draw = () => p.render(cx), has = (id) => Boolean(find(draw(), id)), says = (id) => strings(find(draw(), id)).join(" "), calls = () => plain(sent.splice(0));
  const click = async (id) => { fire(find(draw(), id), "on_click", {}, cx); await cx.flush(); };
  const locked = (id) => find(draw(), id).handlers.on_click === undefined;
  p.width = 540;
  assert.deepEqual(plain(find(draw(), "nexus-project-toggle").items.map((n) => strings(n)[0])), ["Tasks", "Sessions", "Crew", "Context", "Changelog"]);
  p.setTab("schedule", cx); await cx.flush();
  assert.equal(p.tab, "crew", "either name opens it");
  assert.deepEqual(calls(), [["log", "--project", "ai", "--kind", "crew", "--limit", "100", "--json"]]);
  assert.match(says("nexus-sched-role-janitor"), /Janitor Daily at 21:00, next in .* Skipped 10m ago: nothing changed since its last run/);
  assert.match(says("nexus-sched-role-reviewer"), /Reviewer When the Lead asks\. Ran 50m ago: approve/);
  const janitor = p.room.crew.find((c) => c.id === "janitor"), had = { ...janitor };
  const lastColour = (text) => walk(find(draw(), "nexus-sched-role-janitor")).find((n) => n.items.some((x) => typeof x === "string" && x.startsWith(text))).style.text_color;
  assert.equal(lastColour("Skipped"), THEME.muted);
  janitor.running = 1;
  assert.equal(lastColour("Running now"), undefined, "a run under way has no colour from a skip before it");
  janitor.lastRun = { ...had.lastRun, at: ago(1), outcome: "violated" };
  assert.equal(lastColour("Running now"), undefined, "nor from a failure");
  janitor.running = 0;
  assert.equal(lastColour("Ran"), "#d46a6a", "which shows once nothing runs");
  Object.assign(janitor, had);
  assert.ok(find(find(draw(), "nexus-sched-scheduled"), "nexus-sched-role-janitor") && find(find(draw(), "nexus-sched-asked"), "nexus-sched-role-reviewer"), "a card each");
  assert.ok(has("nexus-sched-role-janitor-toggle") && !has("nexus-sched-role-reviewer-toggle"), "a switch only for a schedule");
  assert.ok(!has("nexus-sched-role-memory-consolidator-play"), "nexus's own can't be run as a role");
  assert.ok(!has("nexus-sched-tasks"), "Clockwork's tasks are no project's");
  await click("nexus-sched-role-reviewer-play");
  assert.deepEqual(calls()[0], ["crew", "run", "ai", "reviewer", "--trigger", "manual"]);
  await click("nexus-sched-role-janitor-open");
  assert.match(says("nexus-sched-role-janitor-runs"), /Nothing changed since its last run \(all 3 tracked/);
  for (const [act, args] of [["pause", ["crew", "pause", "ai", "janitor"]]]) { await click(`nexus-sched-role-janitor-${act}`); assert.deepEqual(calls()[0], args); }
  await click("nexus-sched-role-janitor-context");
  assert.deepEqual([p.tab, p.ctxTarget], ["context", "crew:janitor"], "its skills and instructions are Context's");
  p.schedule.view = "log"; p.schedule.scope = "all"; p.schedule.open = "";
  await click("nexus-ctx-open-crew");
  assert.deepEqual([p.tab, p.schedule.view, p.schedule.scope, p.schedule.open], ["crew", "agents", "project", "ai/janitor"], "and Open Crew comes back to it");
  await click("nexus-sched-role-janitor-open"); calls();

  // One run at a time; a refusal shows under its row and leaves it free.
  let release; gate = new Promise((done) => { release = done; });
  crewAnswer = () => no("Error [LOCKED]: already running");
  await click("nexus-sched-role-reviewer-play");
  assert.ok(locked("nexus-sched-role-reviewer-play")); p.crewAction("run", "reviewer", cx);
  gate = null; release(); await cx.flush();
  assert.equal(calls().filter((a) => a[1] === "run").length, 1);
  assert.match(says("nexus-sched-role-reviewer-err"), /already running/); assert.ok(!locked("nexus-sched-role-reviewer-play"));

  // ---- The switch: on or off at once, synced first when nexus wouldn't enable it ----
  const SYNC = ["crew", "sync", "ai", "--yes", "--json"], ENABLE = ["crew", "enable", "ai", "janitor", "--yes", "--json"], DISABLE = ["crew", "disable", "ai", "janitor", "--json"];
  const flip = async (state, answer = () => ok("{}")) => {
    crew[0].clockworkState = state; p.load(cx, true); await cx.flush(); calls(); crewAnswer = answer;
    fire(find(draw(), "nexus-sched-role-janitor-toggle"), "on_click", {}, cx);
    assert.ok(locked("nexus-sched-role-janitor-toggle") && locked("nexus-sched-role-janitor-play"), "locked while it runs");
    await cx.flush();
    return calls().filter((a) => a[0] === "crew");
  };
  assert.deepEqual(await flip("disabled"), [ENABLE]);
  for (const answer of [{ nextRunAt: "2099-02-02T00:00:00Z" }, { project: "ai", role: { nextRunAt: "2099-02-02T00:00:00Z" } }]) {
    p.reloadCrew = () => {};
    await flip("disabled", () => ok(answer));
    assert.equal(p.room.crew.find((c) => c.id === "janitor").nextRunAt, "2099-02-02T00:00:00Z", "the next run shows before the reload");
    delete p.reloadCrew;
  }
  for (const s of ["none", "drift"]) { crew[0].nextRunAt = ""; assert.deepEqual(await flip(s), [SYNC, ENABLE], s); }
  crew[0].nextRunAt = "2099-01-01T00:00:00Z";
  for (const s of ["scheduled", "running"]) assert.deepEqual(await flip(s), [DISABLE], s);
  assert.deepEqual(await flip("none", () => no("Error [RUNTIME]: clockwork is down")), [SYNC], "a failed sync enables nothing");
  assert.match(says("nexus-sched-role-janitor-err"), /clockwork is down/);
  let refused = false;
  assert.deepEqual(await flip("disabled", (a) => { if (a[1] !== "enable" || refused) return ok("{}"); refused = true; return no("Error [USAGE]: job differs\nhint: nexus crew sync ai --yes"); }), [ENABLE, SYNC, ENABLE], "out of date, which only nexus's refusal says");
  crew[0].clockworkState = "unavailable"; p.load(cx, true); await cx.flush();
  assert.ok(locked("nexus-sched-role-janitor-toggle"), "no scheduler, no switch");
  crew[0].clockworkState = "scheduled"; crewAnswer = () => ok("{}"); p.load(cx, true); await cx.flush(); calls();

  // Saving a scheduled role's role.json applies it, again if one was under way, and a failure stands by the schedules.
  gate = new Promise((done) => { release = done; });
  p.syncSavedRole({ abs: `${DIR}/crew/janitor/role.json` }, "{}", cx); p.syncSavedRole({ abs: `${DIR}/crew/janitor/role.json` }, "{}", cx);
  gate = null; release(); await cx.flush();
  assert.equal(calls().filter((a) => a[1] === "sync").length, 2);
  p.syncSavedRole({ abs: `${DIR}/crew/reviewer/ROLE.md` }, "x", cx); await cx.flush(); assert.deepEqual(calls(), []);
  crewAnswer = () => no("Error [RUNTIME]: down"); p.crewAction("sync", "janitor", cx); await cx.flush();
  assert.match(says("nexus-sched-scheduled-err"), /Schedules not updated: down/);

  // ---- Templates: only those it lacks; added with the schedule off ----
  assert.ok(has("nexus-crew-tpl-hunt") && !has("nexus-crew-tpl-reviewer")); calls();
  crewAnswer = () => no("Error [USAGE]: hunt is already there"); await click("nexus-crew-tpl-hunt-add");
  assert.match(says("nexus-crew-tpl-hunt-err"), /already there/);
  assert.deepEqual(calls().filter((a) => a[0] === "crew"), [["crew", "add", "ai", "hunt", "--from", "hunt", "--json"]], "no sync after a refusal");
  crewAnswer = (a) => { if (a[1] === "add") { crew.push({ id: "hunt", title: "Hunt", triggers: ["schedule"], schedule: "0 10 * * 0", clockworkState: "disabled" }); templates[0].installed = true; } return ok("{}"); };
  await click("nexus-crew-tpl-hunt-add");
  assert.deepEqual(calls().filter((a) => a[0] === "crew"), [["crew", "add", "ai", "hunt", "--from", "hunt", "--json"], SYNC], "never enabled");
  assert.ok(p.schedule.open === "ai/hunt" && has("nexus-sched-role-hunt-more") && !has("nexus-crew-tpl-hunt"), "its row unfolds");

  // ---- A new agent ----
  await click("nexus-crew-new-open");
  p.crewForm.title.set_value("Docs gardener"); p.crewForm.title.emit("change", cx);
  assert.equal(p.crewForm.id.value(), "docs-gardener");
  p.crewForm.id.set_value("docs"); p.crewForm.title.set_value("Docs"); p.crewForm.title.emit("change", cx);
  assert.equal(p.crewForm.id.value(), "docs", "an ID written by hand stays");
  p.crewForm.title.set_value(""); await click("nexus-crew-new-save");
  assert.match(says("nexus-crew-new-err"), /title/); assert.deepEqual(calls().filter((a) => a[0] === "crew"), []);
  p.crewForm.title.set_value("Docs"); p.crewForm.instructions.set_value("Keep them true."); await click("nexus-crew-new-writes-branch");
  crewAnswer = (a) => { if (a[1] === "add") { files[`${DIR}/crew/docs/ROLE.md`] = "# scaffold\n"; crew.push({ id: "docs", title: "Docs", triggers: ["schedule", "lead"], schedule: "0 9 * * *", clockworkState: "disabled" }); } return ok("{}"); };
  await click("nexus-crew-new-save");
  assert.deepEqual(calls().filter((a) => a[0] !== "log"), [["crew", "add", "ai", "docs", "--title=Docs", "--writes", "branch", "--schedule", "0 9 * * *", "--json"], ["write", `${DIR}/crew/docs/ROLE.md`], SYNC], "never enabled");
  assert.equal(files[`${DIR}/crew/docs/ROLE.md`], "# Docs\n\nKeep them true.\n");
  assert.ok(has("nexus-sched-role-docs-more") && !p.crewForm);

  // ---- A role's schedule, in its row ----
  const edit = async (preset, answer = () => ok("{}")) => {
    p.foldCrew("ai/janitor", cx); calls(); crewAnswer = (a) => (a[1] === "show" ? ok({ role }) : answer(a));
    await click("nexus-sched-role-janitor-edit"); await click(`nexus-crew-sched-preset-${preset}`);
    const drawn = says("nexus-crew-sched");
    await click("nexus-crew-sched-save");
    return { drawn, ran: calls().filter((a) => a[0] !== "log") };
  };
  const file = `${DIR}/crew/janitor/role.json`, SHOW = ["crew", "show", "ai", "janitor", "--json"];
  let got = await edit("daily", (a) => (a[1] === "sync" ? no("Error [RUNTIME]: down") : ok("{}")));
  assert.match(got.drawn, /It would never run/, "09:00 is in its quiet hours");
  assert.deepEqual(got.ran, [SHOW, ["write", file], SYNC, ["write", file]]);
  assert.equal(files[file], JSON.stringify(role), "a refused schedule is put back");
  assert.match(says("nexus-crew-sched-err"), /down/);
  got = await edit("6h");
  assert.deepEqual(got.ran, [SHOW, ["write", file], SYNC], "neither enabled nor disabled");
  assert.deepEqual(JSON.parse(files[file]).triggers[0], { kind: "schedule", expr: "every 6h", quiet: "06:00-18:00" });
  got = await edit("none");
  assert.deepEqual(got.ran, [SHOW, DISABLE, ["write", file]], "its job is off before its schedule goes");
  p.dropCrewForms(); crewAnswer = () => ok("{}"); p.load(cx, true); await cx.flush();

  // ---- All projects: every scheduled role by project, and Clockwork's own tasks ----
  p.schedule.open = ""; calls(); await click("nexus-sched-scope-all");
  const asked = calls().map((a) => a.join(" "));
  for (const want of ["log --kind crew --limit 100 --json", "log --kind task --limit 100 --json", "crew list chief-bridge --json", "crew list down --json", "clockwork job list --json"]) assert.ok(asked.includes(want), want);
  assert.ok(!asked.includes("crew list ai --json"), "this one is the room's");
  assert.match(says("nexus-sched-project-chief-bridge"), /^Chief Composite Press Daily at 06:45, off\. Blocked 1h ago: needs a key/);
  assert.ok(!has("nexus-sched-role-chief-bridge_helper") && !has("nexus-sched-asked"), "scheduled ones alone");
  assert.match(says("nexus-sched-missing"), /Couldn't read: Down/);
  assert.deepEqual(walk(find(draw(), "nexus-sched-tasks-card")).map((n) => n.key).filter((k) => /^nexus-sched-task-[a-z-]+$/.test(k ?? "") && !/-(when|last|state)$/.test(k)), ["nexus-sched-task-nightly-backup", "nexus-sched-task-zeta-off"], "on first; crew and reminders aren't tasks");
  assert.match(says("nexus-sched-task-nightly-backup"), /Daily at 02:00, next in .* Failed 1h ago: exit code 1$/);
  await click("nexus-sched-role-chief-bridge_composite-press-play");
  assert.deepEqual(calls()[0], ["crew", "run", "chief-bridge", "composite-press", "--trigger", "manual"], "in its own project");
  await click("nexus-sched-role-chief-bridge_composite-press-toggle");
  assert.deepEqual(calls()[0], ["crew", "enable", "chief-bridge", "composite-press", "--yes", "--json"]);
  await click("nexus-sched-role-chief-bridge_composite-press-open");
  assert.ok(!has("nexus-sched-role-chief-bridge_composite-press-edit") && !has("nexus-sched-role-chief-bridge_composite-press-context"), "its files are that project's page's");

  // ---- Reminders: agents' own; this project's, then everyone's ----
  await click("nexus-sched-view-reminders");
  assert.match(says("nexus-sched-reminders-card"), /Check CI In \d+m to t7 AI .*Then merge Waiting on t9 to t8 Chief .*Whoever Paused to t6 No project/);
  assert.ok(!strings(draw()).some((x) => /^(Done|Dismiss|Snooze)/.test(x)), "nothing here is the person's to do");
  await click("nexus-sched-scope-project");
  assert.ok(has("nexus-sched-reminder-rem--ai--aa") && !has("nexus-sched-reminder-rem--cc") && !/ AI /.test(says("nexus-sched-reminders-card"))); calls();
  await click("nexus-sched-reminder-rem--ai--aa-cancel"); assert.deepEqual(calls(), [], "Cancel takes a second press");
  await click("nexus-sched-reminder-rem--ai--aa-cancel"); assert.deepEqual(calls(), [["remind", "cancel", "rem--ai--aa"]]);
  reminders.length = 0; p.load(cx, true); await cx.flush();
  assert.match(says("nexus-sched-reminders-none"), /No open reminders/);

  // ---- Log ----
  calls(); await click("nexus-sched-view-log");
  assert.deepEqual(calls(), [["log", "--project", "ai", "--limit", "100", "--json"]]);
  assert.ok(!strings(draw()).includes("nightly-backup"));
  await click("nexus-sched-kind-task"); assert.match(says("nexus-sched-log-none"), /Jobs belong to no project All projects has them/); calls();
  await click("nexus-sched-log-all"); assert.deepEqual(calls(), [["log", "--kind", "task", "--limit", "100", "--json"]]);
  assert.match(says("nexus-sched-page"), /nightly-backup exit code 1 4s failed/);
  await click("nexus-sched-kind-all");
  const rows = () => walk(find(draw(), "nexus-sched-page")).filter((n) => /^nexus-sched-log-\d+-\d+$/.test(n.key ?? ""));
  assert.equal(rows().length, log.length);
  const rowOf = (name) => rows().find((n) => strings(n).includes(name));
  assert.match(strings(rowOf("Janitor")).join(" "), /Janitor AI Nothing changed since its last run \(all 3 .*\) skipped$/);
  assert.match(strings(rowOf("Reviewer")).join(" "), /Reviewer AI Looks right 2m$/);
  assert.match(strings(rowOf("Check CI")).join(" "), /Check CI AI$/);
  assert.match(strings(rowOf("Composite Press")).join(" "), /Chief needs a key blocked$/);
  assert.equal(rowOf("Janitor").handlers.on_click, undefined, "nothing to open");
  fire(rowOf("Front Page"), "on_click", {}, cx); await cx.flush();
  assert.deepEqual(calls().at(-1), ["open", "-b", "app.zen-browser.zen", "/h/.projects/_journal/front-page/2026-12-28.html"], "a page opens in the browser");
  fire(rowOf("Reviewer"), "on_click", {}, cx);
  assert.deepEqual([p.tab, p.browser.isExpanded(), p.browser.previewNode().path], ["context", true, `${DIR}/artifacts/crew/reviewer/crun_2.md`]);
  p.browser.closePreview(cx); await cx.flush();
  assert.deepEqual([p.tab, p.schedule.view, p.schedule.scope], ["crew", "log", "all"], "and closing it comes back");
  logAnswer = () => no("Error [RUNTIME]: no log"); p.schedule.refresh(cx); await cx.flush();
  assert.ok(rows().length === log.length && /Couldn't refresh the log: no log/.test(says("nexus-sched-page")), "the last good one stays");
  logAnswer = null;

  // An answer to the scope or project left behind is dropped, and nothing of it stays.
  gate = new Promise((done) => { release = done; }); p.schedule.pick("scope", "project", cx); p.schedule.reset(); gate = null; release(); await cx.flush();
  assert.equal(p.schedule.logs.size, 0);
  const elements = p.uiRead().elements.filter((e) => e.key.startsWith("schedule-"));
  assert.deepEqual(plain(elements.filter((e) => e.value).map((e) => e.key)), ["schedule-view:log", "schedule-scope:project", "schedule-kind:all"]);
  assert.deepEqual(notes, []);

  // The Chief's page opened first: it still knows the other projects, which its All projects reads.
  {
    const c = makeCx(), was = { focused: env.herdr.focused, terminals: env.herdr.terminals };
    env.herdr.terminals = () => [{ address: "t1", id: "t1", state: "live", labels: { project: "chief", "project.role": "chief" } }];
    env.herdr.focused = () => ({ terminal: "t1", pane: "", cwd: DIR });
    const q = new (loadMod(env))(); q.init({}, c); q.look(c); await c.flush();
    assert.ok(q.isChief());
    assert.deepEqual(plain(q.projects.map((x) => x.slug)), ["ai", "chief-bridge", "down"]);
    Object.assign(env.herdr, was);
  }
  console.log("ok: Crew says when agents run and why a run was skipped, runs only what is clicked in the right project, and shows agents' reminders and the log by scope and kind");
})().catch((e) => { console.error(e); process.exit(1); });
