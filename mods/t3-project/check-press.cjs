// Press's seam: PRESS_READ and PRESS_START run for real in a throwaway home, the Clockwork commands match press-schedule's, and what a card says.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { spawnSync } = require("node:child_process");
const { strip, plain } = require("../../shared/check-kit.js");

const c = vm.createContext({ encodeURIComponent });
vm.runInContext(["schedule.js", "press-model.js"].map((f) => strip(fs.readFileSync(path.join(__dirname, f), "utf8"))).join("\n"), c);
const m = vm.runInContext("({ PRESS_JOBS, pressReadArgs, pressRunArgs, parsePress, pressCreateArgs, pressEnableArgs, pressDisableArgs, previewArgs, applyArgs, revisionOf, clockworkError, parseJobs, parseHistory, lastRun, runNote, runText, scheduleText, editionLabel, editionAt, fileUrl, pressText, PRESS_TEMPLATES, parsePressConfig, pressConfigPath, promptOf, promptLabel, withPrompt })", c);
const [daily, weekly] = m.PRESS_JOBS;

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "press-check-")));
process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));
const root = path.join(tmp, "pro jects"), dir = path.join(root, "ai"), home = path.join(tmp, "home"), bin = path.join(home, ".local/bin");
const put = (file, text, mode) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text, { mode }); };
const sh = (args) => spawnSync("/bin/sh", args, { encoding: "utf8", env: { HOME: home, PATH: "/usr/bin:/bin" } });
const read = () => { const r = sh(m.pressReadArgs(root, dir)); assert.deepEqual([r.status, r.stderr], [0, ""]); return plain(m.parsePress(r.stdout, dir)); };

// ---- Editions ----
fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(home);
assert.deepEqual(read(), { editions: { front: [], project: [], weekly: [] }, bins: {}, runs: {}, locked: false }, "no journal at all");
const front = path.join(root, "_journal/front-page");
put(`${front}/2026-12-27.html`, "<p>"); put(`${front}/2026-12-27.md`, "---\ndate: x\n---\n\n# Front Page\n\n**First, with *stars* in it**\n\n**Not this**\n");
put(`${front}/2026-12-28.md`, "**Second**\n"); put(`${front}/2026-12-28.json`, "{}"); put(`${front}/notes.md`, "**No**\n");
put(`${dir}/journal/2026-12-28.html`, "<p>");
put(`${root}/_journal/weekly/2026-W52.md`, "**A week**\n");
let got = read();
assert.deepEqual(got.editions.front.map((e) => [e.key, Boolean(e.html), Boolean(e.md), e.headline]), [["2026-12-28", false, true, "Second"], ["2026-12-27", true, true, "First, with *stars* in it"]], "newest first, only editions");
assert.deepEqual(got.editions.project.map((e) => [e.id, e.html, e.headline]), [["project:2026-12-28", `${dir}/journal/2026-12-28.html`, ""]]);
assert.deepEqual(got.editions.weekly.map((e) => [e.key, e.headline]), [["2026-W52", "A week"]]);
assert.ok(got.editions.front.every((e) => e.stamp > 1e9));

// ---- A run started here ----
const wait = (done) => { for (let i = 0; i < 400; i++) { if (done()) return; spawnSync("sleep", ["0.02"]); } assert.fail("the run never got there"); };
assert.equal(sh(m.pressRunArgs(daily)).status, 127, "not installed");
const go = path.join(tmp, "go");
put(`${bin}/press-daily`, `#!/bin/sh\necho "$*" > "${tmp}/args"\nwhile [ ! -f "${go}" ]; do sleep 0.02; done\necho "Left out: x" >&2\necho "press-daily: no\tmodel" >&2\nexit 1\n`, 0o755);
assert.equal(sh(m.pressRunArgs(daily)).status, 0);
wait(() => fs.existsSync(`${tmp}/args`));
got = read();
assert.deepEqual([got.runs["press-daily"].state, got.bins["press-daily"]], ["running", `${bin}/press-daily`]);
assert.equal(fs.readFileSync(`${tmp}/args`, "utf8").trim(), "--catch-up");
put(go, "");
wait(() => read().runs["press-daily"].state === "ended");
const failed = read().runs["press-daily"];
assert.deepEqual([failed.code, failed.line], [1, "press-daily: no model"]);
assert.equal(m.runNote(failed), "no model");
fs.rmSync(`${home}/.local/state/herdr-press/press-daily.exit`); put(`${home}/.local/state/herdr-press/press-daily.pid`, "999999\n");
assert.equal(read().runs["press-daily"].state, "lost", "killed, or the Mac restarted");
put(`${root}/_journal/.press.lock`, String(process.pid)); assert.equal(read().locked, true);
put(`${root}/_journal/.press.lock`, "999999"); assert.equal(read().locked, false, "a dead run's lock");

// ---- Clockwork ----
assert.deepEqual(plain(m.pressCreateArgs(daily, "/b/press-daily")), ["job", "create", "press-daily", "--schedule", "45 6 * * *", "--command", "/b/press-daily --catch-up", "--timeout", "3600", "--lifecycle-exit-codes", "--tag", "press", "--enable"]);
assert.deepEqual(plain(m.pressCreateArgs(weekly, "/b/press-weekly")), ["job", "create", "press-weekly", "--schedule", "0 7 * * MON", "--command", "/b/press-weekly --wait", "--timeout", "3600", "--stale-after", "12h", "--lifecycle-exit-codes", "--tag", "press", "--enable"]);
assert.deepEqual(plain(m.previewArgs(m.pressEnableArgs(daily))), ["job", "enable", "press-daily", "--dry-run", "--json"]);
assert.deepEqual(plain(m.applyArgs(m.pressDisableArgs(weekly), "rev_1")), ["job", "disable", "press-weekly", "--yes", "--if-revision", "rev_1", "--json"]);
const ok = (o) => ({ code: 0, stdout: JSON.stringify(o), stderr: "" });
assert.equal(m.revisionOf(ok({ revision: "rev_1" })), "rev_1");
const refused = { code: 2, stdout: JSON.stringify({ ok: false, error: { message: "Error: Invalid cron\n  ^" } }), stderr: "" };
assert.deepEqual([m.revisionOf(refused), m.clockworkError(refused), m.clockworkError({ code: -1, stdout: "", stderr: "" })], ["", "Invalid cron", "Clockwork didn't answer."]);
assert.equal(m.parseJobs({ code: 1, stdout: "", stderr: "x" }), null);
const jobs = plain(m.parseJobs(ok({ jobs: [{ job: "press-daily", activation: "enabled", schedule: "45 6 * * *", state: { type: "scheduled", next_run: "2026-12-31T05:45:00Z" } }, { job: "other" }] })));
assert.deepEqual(jobs, { daily: { on: true, running: false, schedule: "45 6 * * *", next: Date.parse("2026-12-31T05:45:00Z") }, weekly: null });
assert.deepEqual([m.scheduleText(daily, jobs.daily), m.scheduleText(weekly, null)], ["Daily at 06:45", "Mondays at 07:00"]);

// ---- The last run: the newer of Clockwork's and one's own ----
const history = plain(m.parseHistory(ok({ runs: [{ status: "deferred", started_at: "2026-12-30T05:45:00Z", finished_at: "2026-12-30T05:46:00Z" }] })));
assert.equal(m.parseHistory(ok({ runs: [] })), null);
const mine = (over) => ({ state: "ended", code: 0, at: history.at + 1, line: "", ...over });
assert.equal(m.lastRun(history, null).word, "waiting to retry");
assert.equal(m.lastRun(history, mine({ at: history.at - 1 })).word, "waiting to retry");
assert.deepEqual([m.lastRun(history, mine()).word, m.lastRun(null, mine({ code: 75 })).tone, m.lastRun(null, mine({ code: 1 })).word, m.lastRun(null, mine({ state: "lost" })).word], ["succeeded", "warn", "failed", "stopped early"]);
assert.equal(m.lastRun(null, mine({ state: "running" })), null);
const said = (last, running = false) => m.runText(last, running, () => "2h ago");
assert.deepEqual([said(null), said(m.lastRun(null, mine())), said(m.lastRun(null, mine({ code: 1 }))), said(m.lastRun({ at: 1, status: "skipped_stale" }, null)), said(m.lastRun(null, mine()), true)],
  ["No runs yet", "ran 2h ago", "failed 2h ago", "skipped", "running now"]);
assert.equal(m.runNote(mine({ line: "Every day already has a Front Page" })), "Every day already has a Front Page.");

// ---- Words and addresses ----
assert.deepEqual(["2026-12-28", "2025-01-03", "2026-W53", "2026-W01"].map((k) => m.editionLabel(k, 2026)), ["Mon 28 Dec", "Fri 3 Jan 2025", "Week 53 · 28 Dec to 3 Jan", "Week 1 · 29 Dec to 4 Jan"]);
const page = m.fileUrl(`${dir}/journal/2026-12-28.html`);
assert.ok(page.includes("pro%20jects"));
assert.equal(m.editionAt(got.editions, `${page}#top`).id, "project:2026-12-28");
assert.equal(m.editionAt(got.editions, "https://example.com/"), null);
assert.equal(m.pressText("---\na: b\n---\n\n# T\n\n---\n"), "\n# T\n\n---\n");

// ---- Prompts: one is set or taken out of press.json, and all else in it stays ----
assert.equal(m.pressConfigPath(dir), `${root}/_journal/press.json`);
const CONFIG = { timeZone: "Europe/Berlin", model: "m", future: { a: [1] }, prompts: { weekly: { template: "weekly-digest", prompt: "W", note: "n" } }, projectPrompts: { other: { template: "ship-log", prompt: "O" } } };
const set = (doc, ...a) => plain(m.withPrompt(typeof doc === "string" || doc === null ? doc : JSON.stringify(doc), ...a)), P = { template: "finance-ops", prompt: "Mine" };
assert.deepEqual(JSON.parse(set(CONFIG, "daily", "ai", P, null).text), { ...CONFIG, prompts: { ...CONFIG.prompts, daily: P } });
assert.deepEqual(Object.keys(JSON.parse(set(CONFIG, "daily", "ai", P, null).text)), Object.keys(CONFIG), "in the order it had");
assert.deepEqual(JSON.parse(set(CONFIG, "project", "ai", P, null).text).projectPrompts, { ...CONFIG.projectPrompts, ai: P });
assert.deepEqual(JSON.parse(set(CONFIG, "weekly", "ai", P, CONFIG.prompts.weekly).text).prompts.weekly, { ...P, note: "n" }, "a field it doesn't know stays");
assert.deepEqual(JSON.parse(set(CONFIG, "weekly", "ai", null, CONFIG.prompts.weekly).text), { timeZone: "Europe/Berlin", model: "m", future: { a: [1] }, projectPrompts: CONFIG.projectPrompts });
assert.deepEqual(JSON.parse(set(null, "daily", "ai", P, null).text), { prompts: { daily: P } }, "no file yet");
assert.match(set(CONFIG, "weekly", "ai", P, null).error, /changed on disk/);
assert.match(set("{ nope", "daily", "ai", P, null).error, /isn't valid JSON/);
assert.match(set("[]", "daily", "ai", P, null).error, /isn't a JSON object/);
assert.match(set({ prompts: [] }, "daily", "ai", P, null).error, /"prompts" in press\.json/);
const used = (target, slug = "ai") => m.promptLabel(m.promptOf(CONFIG, target, slug));
assert.deepEqual([used("daily"), used("weekly"), used("project"), used("project", "other"), used("project", "toString")], ["Default", "Weekly digest", "Default", "Ship log, edited", "Default"]);
assert.equal(m.promptOf({ prompts: { daily: { template: "ship-log", prompt: " " } } }, "daily", "ai"), null, "Press ignores a template without a prompt");
assert.deepEqual([m.promptLabel({ template: "finance-ops", prompt: m.PRESS_TEMPLATES[3].prompt }), m.promptLabel({ template: "custom", prompt: "x" })], ["Finance & ops", "Custom"]);
console.log("ok: Press finds its editions and runs, writes press-schedule's jobs with Clockwork's own revision, says how each stands, and changes one prompt in press.json without touching the rest");
