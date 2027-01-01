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
  const { readOverview, itemWords, whyFirst, whyFirstFull } = loadMod(env, "./chief-model.js"), ids = (list) => plain(list.map((x) => x.id));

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

  // ---- Why first: nexus's advice, one line in the row it names ----
  const soonAt = new Date(2026, 11, 14, 9, 5).toISOString(), first = "request:beta:tsk_wait", other = "request:alpha:tsk_open";
  const advised = (basis, { id = first, advice = {}, ...o } = {}) => { const b = brief(); b.advice = { ranked: [{ id, reasons: [`due 2026-12-14T09:00:00Z, from ${other}`], basis }], warnings: [], ...advice }; Object.assign(b.overview, o); return ok(b); };
  const why = (...a) => whyFirst(readOverview(advised(...a)).first, NOW);
  assert.deepEqual([why({ priority: "high", dueAt: soonAt, unblocks: 2 }), why({ priority: "high", dueAt: soonAt, priorityFrom: other, dueFrom: other, unblocks: 1 }), why({ priority: "high", dueAt: soonAt, dueFrom: other }),
    why({ priority: "normal", dueAt: new Date(2026, 11, 11, 9, 5).toISOString(), dueFrom: first }), why({ priority: "low", unblocks: 1 })],
  ["High priority, due 14 Dec · unblocks 2 items", "Blocks “Draft the demo notes” (high priority, 14 Dec)", "High priority · blocks “Draft the demo notes” (14 Dec)",
    "Overdue", "Unblocks 1 item"], "local time, and another item by its title");
  const lent = { id: "x", high: true, highFor: "Review the whole launch checklist with everyone", due: Date.parse(soonAt), dueFor: "Draft the demo notes", unblocks: 4 };
  assert.equal(whyFirst(lent, NOW), "Blocks “Review the whol…” (high priority) and “Draft the demo…” (14 Dec)");
  assert.equal(whyFirst({ ...lent, high: false, highFor: "", dueFor: lent.highFor, unblocks: 3 }, Date.parse(soonAt) + MIN), "Blocks “Review the whole launch…” (overdue) and 2 more", "a long title is cut, never what follows it");
  assert.equal(whyFirstFull(lent, NOW), "High priority for “Review the whole launch checklist with everyone” · due Mon 14 Dec 09:05 for “Draft the demo notes” · unblocks 4 items", "the hover label has all of it");
  const far = readOverview(advised({ dueAt: soonAt })).first;
  assert.equal(whyFirst(far, Date.parse(soonAt) - MIN), "Due today 09:05");
  assert.equal(whyFirstFull(far, NOW), "Due Mon 14 Dec 09:05");
  for (const [name, ...a] of [["no basis", undefined], ["nothing in it", {}], ["nothing that ranks", { priority: "normal", unblocks: 0 }], ["an unknown priority", { priority: "asap", unblocks: 1 }], ["a time without its zone", { priority: "high", dueAt: "2026-12-14T09:00:00" }],
    ["a count that isn't one", { priority: "high", unblocks: 1.5 }], ["a source that isn't shown", { priority: "high", dueAt: soonAt, dueFrom: "request:beta:gone" }], ["a normal priority's source that isn't shown", { priority: "normal", dueAt: soonAt, priorityFrom: "request:beta:gone" }], ["a source of nothing", { priority: "high", dueFrom: other }],
    ["an item that isn't shown", { priority: "high" }, { id: "request:beta:gone" }], ["an uncertain item", { priority: "high" }, { id: "request:alpha:tsk_cut" }], ["a partial overview", { priority: "high" }, { warnings: ["Clockwork is down"] }],
    ["a doubted ranking", { priority: "high" }, { advice: { warnings: ["a fact was ignored"] } }]]) assert.equal(why(...a), "", name);
  assert.deepEqual(plain(readOverview(advised({ priority: "high" }, { advice: { warnings: ["x"] } })).gaps), [], "advice is no part of the overview's own gaps");

  // nexus's own `chief-advice-v1.json` (09c5251): a deadline inherited from the work it holds up.
  const real = require("../../scripts/demo/chief-advice-v1.json"), led = readOverview(ok({ projects: [], overview: real.overview, advice: real.advice }));
  assert.equal(led.first.id, "request:atlas:rehearsal-venue");
  assert.match(whyFirst(led.first, Date.parse(real.now)), /^Blocks “Launch the demo” \(\d+ Jan\)$/);
  assert.deepEqual(ids(led.active), real.overview.commitments.filter((x) => x.status === "open").map((x) => x.id), "and the order is the overview's");

  const plainPage = await read(() => ok(brief())), high = () => advised({ priority: "high" }), lined = await read(high);
  assert.ok(!/Why first/.test(plainPage));
  assert.equal(lined.replace(" | Why first: High priority", ""), plainPage, "one line more, and every row where it was");
  assert.match(strings(find(draw(), "t3-chief-needs-1")).join(" | "), /Publish the demo page.*Why first: High priority/);
  s.answeredAt -= MIN;
  assert.ok(!/Why first/.test(said()), "an old answer says nothing of what is first");
  await read(high);
  const unread = await read(() => no("Error [OFFLINE]: store down"));
  assert.ok(/Publish the demo page/.test(unread) && !/Why first/.test(unread), "nor does one that couldn't be refreshed");
  await read(busy);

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
