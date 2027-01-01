// The Chief's overview: what each answer of nexus's sorts into, and what the page says of it, a stale or partial one included.
const assert = require("node:assert/strict");
const { find, strings, plain, walk } = require("../../shared/check-kit.js");
const { loadMod, makeCx, THEME } = require("./harness.cjs");

const MIN = 60000, at = (min) => new Date(Date.now() + min * MIN).toISOString();
const ok = (o) => ({ code: 0, stdout: JSON.stringify(o), stderr: "" }), no = (stderr) => ({ code: 1, stdout: "", stderr });
const item = (id, status, more = {}) => ({ id, project: "ai", title: `T ${id}`, kind: "request", status, ...more });
const v1 = (o = {}) => ok({ projects: [{ slug: "ai", name: "Agent Infra" }], overview: { version: 1, commitments: [], upcoming: [], warnings: [], ...o } });

(async () => {
  let answer = () => v1();
  const asked = [], env = { runs: [], herdr: { home: () => "/h", settings: () => ({ zoom: 1, font_family: "m" }), exec: async (cmd, args, opts) => { asked.push([cmd, ...args, opts.on]); return answer(); } } };
  const { readOverview, itemWords } = loadMod(env, "./chief-model.js"), ids = (list) => plain(list.map((x) => x.id));

  const full = readOverview(v1({ commitments: [item("b", "blocked"), item("o", "open"), item("u", "uncertain"), item("n", "needs-iury"), item("d", "done"), item("o", "open")],
    upcoming: [item("p", "paused", { at: at(1) }), item("x", "scheduled"), item("l", "scheduled", { at: at(90) }), item("s", "scheduled", { at: at(5) }), item("f", "failed")] }));
  assert.deepEqual([ids(full.needs), ids(full.active), ids(full.next), plain(full.gaps)], [["b", "u", "n", "f"], ["o"], ["s", "l", "x", "p"], []], "failed and uncertain need a look, paused goes last, one id shows once");

  const kind = (res) => readOverview(res).kind;
  assert.deepEqual([kind(ok({ projects: [] })), kind(no("Error [USAGE]: unknown command \"chief\"")), kind(ok({ overview: { version: 2 } })), kind(no("Error [OFFLINE]: down")), kind({ code: 0, stdout: "{", stderr: "" })], ["legacy", "legacy", "newer", "failed", "failed"]);
  const partial = readOverview(v1({ upcoming: undefined, commitments: [item("o", "open"), { id: "", title: "x" }], warnings: ["Clockwork is down"] }));
  assert.deepEqual(plain(partial.gaps), ["Clockwork is down", "nexus didn't report its upcoming items.", "1 item couldn't be read."], "what is missing is said, never counted as none");

  // ---- The producer's own brief (nexus `chief-brief-v1.json`) ----
  const brief = () => structuredClone(require("../../scripts/demo/chief-brief-v1.json")), NOW = Date.parse("2026-12-13T19:00:00Z");
  const made = readOverview(ok(brief())), wordsOf = (id, soon) => itemWords([...made.needs, ...made.active, ...made.next].find((x) => x.id === id), made.names, { soon, now: NOW });
  assert.deepEqual([ids(made.needs), ids(made.active), ids(made.next)], [["request:beta:tsk_pick", "request:beta:tsk_wait", "request:beta:tsk_fail", "request:alpha:tsk_cut", "job::demo-import"],
    ["request:alpha:tsk_open"], ["job::demo-late", "reminder:alpha:rem--alpha--a1b2c3", "crew:alpha:docs", "job::demo-off"]]);
  assert.deepEqual(plain([made.gaps, made.scope]), [[], ["Google Tasks and Calendar are not read here"]], "scope is no gap");
  const late = wordsOf("job::demo-late", true);
  assert.deepEqual([late.late, late.time, late.badge], [true, "Due 1h ago", ""], "overdue is said once");
  assert.equal(wordsOf("job::demo-import").time, "Next in 3h", "a failed job's time to come is its next run, not the failure");
  assert.deepEqual(plain(wordsOf("request:beta:tsk_pick").about), ["Proj beta", "Request", "with its Lead", "from Nexus requests"]);

  const running = readOverview(v1({ upcoming: [item("r", "running", { at: at(-30) })] }));
  assert.deepEqual([ids(running.active), ids(running.next)], [["r"], []], "what runs now isn't coming up");
  for (const [status, min, want] of [["running", -30, false], ["some-new", -30, false], ["scheduled", -1, false], ["scheduled", -3, true], ["overdue", -1, true]]) {
    assert.equal(itemWords({ status, at: Date.parse(at(min)), kind: "", project: "", owner: "", source: "" }, {}, { soon: true }).late, want, `${status} ${min}m`);
  }

  const say = (x, o) => { const w = itemWords({ kind: "", project: "", owner: "", source: "", at: 0, ...x }, {}, o); return [w.badge, w.time]; };
  const past = Date.now() - 4 * MIN;
  assert.deepEqual([say({ status: "scheduled", at: past }, { soon: true }), say({ status: "open", at: past }), say({ status: "paused", at: past }, { soon: true }), say({ status: "some_new-state" })], [["", "Due 4m ago"], ["", "4m ago"], ["Paused", ""], ["Some new state", ""]]);

  // ---- The page ----
  const { ChiefState } = loadMod(env, "./chief-state.js"), { renderChief } = loadMod(env, "./chief-view.js"), cx = makeCx();
  const page = { closed: false }, s = page.chiefState = new ChiefState(page), chief = { address: "t1", title: "Shepherd", status: "idle", machine: null, folder: "/h/chief" };
  const draw = () => renderChief(page, THEME, chief), said = () => strings(draw()).join(" | ");
  const read = async (next, machine = null) => { answer = next; s.askedAt = 0; s.tick(machine, cx); await cx.flush(); return said(); };
  assert.match(said(), /Reading the overview/);
  assert.match(await read(() => no("Error [OFFLINE]: store down")), /Couldn't read the overview \| store down/);
  assert.match(await read(() => v1()), /All clear/);
  assert.match(await read(() => ok({ projects: [] })), /No overview from this nexus/);
  const half = await read(() => v1({ warnings: ["Clockwork is down"] }));
  assert.ok(/This overview is incomplete \| Clockwork is down/.test(half) && !/All clear|Nothing needs you|Nothing is scheduled/.test(half), "a partial answer never says there is nothing");
  const clear = brief(); Object.assign(clear.overview, { commitments: [], upcoming: [] });
  const bounded = await read(() => ok(clear));
  assert.match(bounded, /Coming up \| Nexus has nothing coming up\. \| Google Tasks and Calendar are not read here/, "a healthy empty answer says what it leaves out");
  assert.ok(!/All clear|incomplete|couldn't/i.test(bounded), "and neither claims everything nor warns");
  clear.overview.warnings = ["Clockwork is unavailable"];
  assert.match(await read(() => ok(clear)), /This overview is incomplete \| Clockwork is unavailable \| Needs you.*Coming up.*not everything could be read\. \| Google Tasks/, "a warning and a scope stay apart");
  const busy = () => v1({ commitments: [item("n", "needs-iury", { source: "rm -rf /", owner: "Lead" })] });
  assert.match(await read(busy), /Needs you \| 1 \| T n \| Agent Infra · Request · with Lead · from rm -rf \//);
  assert.ok(!walk(draw()).some((n) => Object.keys(n.handlers).some((k) => /^on_(click|mouse_down|mouse_up|action|key)/.test(k))), "it only tells");
  assert.match(await read(() => no("Error [OFFLINE]: store down")), /Couldn't refresh: store down\. Last read.*T n.*None at the last read/, "the last answer stays, and says it is old");
  await read(() => v1());
  const lost = await read(() => no("Error [OFFLINE]: store down"));
  assert.ok(/Couldn't read the overview/.test(lost) && !/All clear/.test(lost), "an old empty answer never says all clear");

  // Another machine's Chief: nothing of this one's is left, and a late answer from here is dropped.
  let release; const slow = new Promise((r) => { release = r; });
  answer = () => slow.then(busy); s.askedAt = 0; s.tick(null, cx); await cx.flush();
  answer = () => v1(); s.tick("box", cx);
  assert.match(said(), /Reading the overview/);
  release(); await cx.flush();
  assert.ok(/All clear/.test(said()) && !/T n/.test(said()));
  const count = asked.length;
  s.tick("box", cx);
  assert.equal(asked.length, count, "not again while fresh");
  assert.ok(asked.every((a) => a.slice(0, 4).join(" ") === "nexus chief brief --json") && asked.at(-1)[4] === "box", "one read-only command, on the Chief's machine");
  assert.ok(find(draw(), "t3-project-chief-identity"));
  console.log("ok: the Chief's overview sorts, reports gaps, keeps a stale answer and stays read-only");
})().catch((e) => { console.error(e); process.exit(1); });
