// On-demand session title lookup (session-titles.js) in a fake herdr: probes only untitled/colliding agents,
// respects checking() and window visibility, caches until turn changes, and populates globalThis.t3SessionTitles.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { strip } = require("./check-kit.js");

let isChecking = false;
let isVisible = true;
const execCalls = [];
const hcCalls = [];
let execResponse = async () => ({ code: 0, stdout: "{}", stderr: "" });
let hcResponse = async () => ({ code: 0, stdout: "{}", stderr: "" });

const lists = {
  terminals: () => [],
  spaces: () => [],
  agents: () => [],
  shared: () => null,
  machines: () => [{ name: "jetson-nano", layout: "ready" }],
  checking: () => isChecking,
  window: () => ({ visible: isVisible }),
  exec: async (...args) => { execCalls.push(args); return execResponse(...args); },
  hc: async (...args) => { hcCalls.push(args); return hcResponse(...args); },
};

const context = vm.createContext({ ...lists, console, Date, Map, Set, Number, String, Array, Object, JSON, RegExp });
const code = strip(fs.readFileSync(path.join(__dirname, "name.js"), "utf8"))
  + "\n"
  + strip(fs.readFileSync(path.join(__dirname, "session-titles.js"), "utf8"))
  + "\nglobalThis.api = { namer, sessionTitlesTracker, sessionIdHint, normalizeHarness, normalizeResolvedTitle };";
vm.runInContext(code, context);
const { namer, sessionTitlesTracker, sessionIdHint, normalizeHarness, normalizeResolvedTitle } = context.api;

// Helper unit checks.
assert.equal(sessionIdHint({ title: "agy --conversation=cc8c662c-e5f5-4ed6-a568-8229189a1a0a" }, {}), "cc8c662c-e5f5-4ed6-a568-8229189a1a0a");
assert.equal(sessionIdHint({}, { labels: { "claude.session": "106be91e-e965-4700-8ee2-4490d04838e0" } }), "106be91e-e965-4700-8ee2-4490d04838e0");
assert.equal(normalizeHarness({ program: { key: "antigravity" } }, {}), "antigravity");
assert.equal(normalizeHarness({ app: "codex" }, {}), "codex");
assert.equal(normalizeResolvedTitle("Inbox And Artifacts Analysis", {}), "Inbox And Artifacts Analysis");
assert.equal(normalizeResolvedTitle("/implicit-state-machines", {}), "Implicit state machines");
assert.equal(normalizeResolvedTitle("agy --conversation=cc8c662c-e5f5-4ed6-a568-8229189a1a0a", {}), null);

const flushTimers = [];
let notified = 0;
const cx = {
  notify() { notified++; },
  spawn(fn) { return fn(cx); },
  timer: {
    after(_ms, fn) {
      let cancelled = false;
      flushTimers.push(() => { if (!cancelled) fn(cx); });
      return { cancel() { cancelled = true; } };
    },
  },
};

const agy = { name: "Antigravity", key: "antigravity", agent: true };
const sp = [
  { id: "s1", name: "new", tabs: [{ id: "tb-heavy", name: "Heavy Runners Research", named: true }] },
  { id: "s2", name: "agents2", tabs: [{ id: "tb-sync", name: "Sync Agents2 Macs", named: true }] },
];

async function run() {
  const tracker = sessionTitlesTracker();

  // 1. Control case: lone agy in a named tab triggers ZERO exec or hc probes.
  const loneTerm = { address: "t1j7", state: "live", status: "idle", turn: 3, program: agy, title: "agy", cwd: "/repo/agents2", labels: {} };
  const loneAgent = { address: "t1j7", tab: "tb-sync", space_name: "agents2", status: "idle", program: agy, title: "agy" };
  tracker.frame([loneTerm], sp, [loneAgent]).flush(cx);
  while (flushTimers.length) flushTimers.shift()();
  await new Promise((r) => setImmediate(r));
  assert.equal(execCalls.length, 0, "lone named tab spawns no session-title probe");
  assert.equal(hcCalls.length, 0, "lone named tab spawns no hc pid probe");

  // 2. Two untitled agy agents in one named tab: fetches missing PID for t1jd, probes machine, populates globalThis.t3SessionTitles.
  const t1jd = { address: "t1jd", state: "live", status: "done", turn: 12, created_ms: 1000, program: agy, title: "agy", cwd: "/repo/new", labels: {} };
  const t1jk = { address: "t1jk", state: "live", status: "idle", turn: 2, created_ms: 2000, program: agy, title: "agy --conversation=cc8c662c-e5f5-4ed6-a568-8229189a1a0a", cwd: "/repo/new", labels: {} };
  const ags = [
    { address: "t1jd", tab: "tb-heavy", space_name: "new", status: "done", program: agy, title: t1jd.title },
    { address: "t1jk", tab: "tb-heavy", space_name: "new", status: "idle", program: agy, title: t1jk.title },
  ];
  hcResponse = async () => ({ code: 0, stdout: JSON.stringify({ pid: 17042, foreground: { pid: 17244 } }), stderr: "" });
  execResponse = async (_cmd, args) => {
    const targets = JSON.parse(args[4]);
    const out = {};
    for (const t of targets) {
      if (t.address === "t1jd" && t.fgPid === 17244) out.t1jd = "Inbox And Artifacts Analysis";
      if (t.address === "t1jk" && t.session === "cc8c662c-e5f5-4ed6-a568-8229189a1a0a") out.t1jk = "/implicit-state-machines";
    }
    return { code: 0, stdout: JSON.stringify(out), stderr: "" };
  };

  tracker.frame([t1jd, t1jk], sp, ags).flush(cx);
  while (flushTimers.length) flushTimers.shift()();
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  // First pass discovered t1jk immediately and fetched t1jd's PID; second frame re-probes with t1jd's PID.
  assert.equal(hcCalls.length, 1, "only t1jd needed hc pid lookup (t1jk had --conversation UUID)");
  tracker.frame([t1jd, t1jk], sp, ags).flush(cx);
  while (flushTimers.length) flushTimers.shift()();
  await new Promise((r) => setImmediate(r));

  const label = namer({ terminals: [t1jd, t1jk], spaces: sp, agents: ags });
  assert.equal(context.t3SessionTitles.byAddress.t1jd, "Inbox And Artifacts Analysis", "t1jd's session title resolved");
  assert.equal(label(ags[0]), "Heavy Runners Research", "the tab's first agent still shows the tab name");
  assert.equal(label(ags[1]), "Implicit state machines");
  assert.ok(notified >= 2, "notified when resolved titles updated");

  // 3. No redundant probe on unchanged frame while cache is fresh.
  const prevExecs = execCalls.length;
  tracker.frame([t1jd, t1jk], sp, ags).flush(cx);
  while (flushTimers.length) flushTimers.shift()();
  await new Promise((r) => setImmediate(r));
  assert.equal(execCalls.length, prevExecs, "fresh resolved titles do not re-probe");

  // 4. Hidden window skips tick(); checking() blocks all side effects.
  isVisible = false;
  tracker.tick(cx);
  assert.equal(execCalls.length, prevExecs, "hidden window skips tick");
  isVisible = true;
  isChecking = true;
  tracker.frame([t1jd, t1jk], sp, ags).flush(cx);
  assert.equal(flushTimers.length, 0, "checking() schedules nothing");
  isChecking = false;

  // 5. Exited terminals are pruned from globalThis.t3SessionTitles.
  tracker.frame([t1jk], sp, [ags[1]]).flush(cx);
  assert.equal(context.t3SessionTitles.byAddress.t1jd, undefined, "exited terminal pruned");
  assert.equal(context.t3SessionTitles.byAddress.t1jk, "Implicit state machines", "live terminal retained");

  tracker.close();
  console.log("ok: session-titles resolves untitled/colliding agents on demand and stays idle otherwise.");
}

run().catch((e) => { console.error(e); process.exitCode = 1; });
