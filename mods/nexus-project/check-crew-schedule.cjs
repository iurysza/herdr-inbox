// A crew role made or rescheduled from the Crew tab: what each choice saves, and which are refused.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { strip, plain } = require("../../shared/check-kit.js");

const c = vm.createContext({});
vm.runInContext(["schedule.js", "room-model.js", "crew-schedule.js"].map((f) => strip(fs.readFileSync(path.join(__dirname, f), "utf8")).replace(/^const (str|num|arr|oneOf|count|ts) =/gm, "var $1 =")).join("\n"), c);
const m = vm.runInContext("({ CREW_PRESETS, presetOf, scheduleOf, crewIdFrom, crewNewArgs, withSchedule, quietNote, syncProblem, roleText })", c);

const custom = (text) => plain(m.scheduleOf("custom", text));
assert.deepEqual(["none", "daily", "6h", "weekly"].map((k) => m.scheduleOf(k, "").expr), ["", "0 9 * * *", "every 6h", "0 10 * * SUN"]);
assert.deepEqual(["", "every 6h", "0 9 * * *", "5 4 * * *"].map(m.presetOf), ["none", "6h", "daily", "custom"]);
// Clockwork's Sunday is 1, cron's is 0: names mean the same in both.
assert.deepEqual(["0 10 * * 0", "0 10 * * 7", "0 9 * * 1-5", "0 9 * * mon,3", "*/15 * * * *", " Every  30M "].map((x) => custom(x).expr),
  ["0 10 * * SUN", "0 10 * * SUN", "0 9 * * MON-FRI", "0 9 * * MON,WED", "*/15 * * * *", "every 30m"]);
for (const bad of ["", "every 0h", "every 2w", "daily", "0 9 * *", "0 9 * * * *", "0 9 * * $(x)"]) assert.ok(custom(bad).error, `refused: ${bad}`);

assert.deepEqual(["Docs gardener", "  Ünïcode -- & more! ", "x".repeat(60), "!!!"].map(m.crewIdFrom), ["docs-gardener", "unicode-more", "x".repeat(48), ""]);
const form = { title: " --Odd ", id: "docs", preset: "daily", custom: "", writes: "branch" };
assert.deepEqual(plain(m.crewNewArgs("ai", form)), { id: "docs", expr: "0 9 * * *", argv: ["crew", "add", "ai", "docs", "--title=--Odd", "--writes", "branch", "--schedule", "0 9 * * *", "--json"] });
assert.deepEqual(plain(m.crewNewArgs("ai", { ...form, preset: "none", writes: "x" }).argv), ["crew", "add", "ai", "docs", "--title=--Odd", "--writes", "none", "--json"], "on demand has no schedule");
for (const [over, why] of [[{ title: " " }, /title/], [{ id: "a--b" }, /single dashes/], [{ id: "../x" }, /lowercase/], [{ id: "" }, /lowercase/], [{ id: "had" }, /already/], [{ preset: "custom", custom: "x" }, /five fields/]])
  assert.match(m.crewNewArgs("ai", { ...form, ...over }, ["had"]).error, why);
assert.equal(m.roleText(" T ", "\nDo it.\n"), "# T\n\nDo it.\n");

// A new schedule keeps the rest of the role, its quiet hours and other triggers, its own or its template's.
const change = (role, resolved, expr) => JSON.parse(m.withSchedule(JSON.stringify(role), resolved, expr).text);
const scheduled = { triggers: [{ kind: "schedule", expr: "0 21 * * *", quiet: "06:00-18:00" }, { kind: "lead" }], quiet: false, model: "m" };
assert.deepEqual(change(scheduled, null, "every 6h"), { ...scheduled, triggers: [{ kind: "schedule", expr: "every 6h", quiet: "06:00-18:00" }, { kind: "lead" }] });
assert.deepEqual(change({ extends: "hunt" }, { triggers: scheduled.triggers }, "every 6h"), { extends: "hunt", triggers: [{ kind: "schedule", expr: "every 6h", quiet: "06:00-18:00" }, { kind: "lead" }] });
assert.deepEqual(change({}, { triggers: [{ kind: "lead" }] }, "every 6h"), { triggers: [{ kind: "schedule", expr: "every 6h" }, { kind: "lead" }], quiet: true }, "newly scheduled works in the background");
assert.deepEqual(change({ triggers: [{ kind: "schedule", expr: "x" }] }, null, ""), { triggers: [{ kind: "lead" }] }, "never empty, which would mean the template's");
// nexus v2 names a resolved role's triggers alone, its schedule beside them.
assert.deepEqual(change({ extends: "hunt" }, { triggers: ["schedule", "lead"], schedule: "0 21 * * *" }, "every 6h"), { extends: "hunt", triggers: [{ kind: "schedule", expr: "every 6h" }, { kind: "lead" }] });
assert.deepEqual(change({ extends: "hunt" }, { triggers: ["schedule", "event"] }, ""), { extends: "hunt", triggers: [{ kind: "event" }] });
assert.ok(m.withSchedule("{", null, "").error && m.withSchedule("[]", null, "").error);

const quiet = (hours) => ({ triggers: [{ kind: "schedule", quiet: hours }] });
assert.deepEqual([["06:00-18:00", "0 9 * * *"], ["06:00-18:00", "0 18 * * *"], ["23:00-07:00", "0 2 * * *"], ["23:00-07:00", "every 6h"]].map(([q, e]) => m.quietNote(quiet(q), e).never), [true, false, true, false]);
assert.equal(m.quietNote(quiet(undefined), "0 9 * * *"), null);

// The sync covers the project: only this role's own failure is this edit's.
const res = (error) => ({ code: 1, stderr: "x", stdout: JSON.stringify({ actions: [{ crewId: "a", error }, { crewId: "b", error: "bad" }] }) });
assert.deepEqual([m.syncProblem({ code: 0 }, "a", "why"), m.syncProblem(res(undefined), "a", "why"), m.syncProblem(res("bad"), "a", "why"), m.syncProblem({ code: 1, stdout: "" }, "a", "why")], ["", "", "why", "why"]);
console.log("ok: crew schedules save as Clockwork reads them, keep the rest of the role, and refuse what nexus would");
