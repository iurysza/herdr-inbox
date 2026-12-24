const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "tree.js"), "utf8").replace(/^export /gm, "");
const { agentKids, descendants, kidStatus, kidTree, subAgents, ownStatus, terminalByAddress, treeStatus, crewLabels, crewRuns, crewAgents, parentOf } = vm.runInThisContext("(() => {" + source + "\nreturn { agentKids, descendants, kidStatus, kidTree, subAgents, ownStatus, terminalByAddress, treeStatus, crewLabels, crewRuns, crewAgents, parentOf }; })()");

// A sub-agent's done is a dot only until it's read, as a top-level agent's (GLOSSARY: unread done).
assert.equal(kidStatus({ address: "reply", status: "done" }, new Map([["reply", "done"]])), "done", "unread, as agents() says");
assert.equal(kidStatus({ address: "reply", status: "done" }, new Map([["reply", "idle"]])), "idle", "read in its pane");
assert.equal(kidStatus({ address: "reply", status: "done", turn: 3, labels: {} }, new Map()), "done", "no pane, its turn not seen yet");
assert.equal(kidStatus({ address: "reply", status: "done", turn: 3, labels: { "herdr.seen": "3" } }, new Map()), "idle", "no pane, seen when peeked");
assert.equal(kidStatus({ address: "reply", status: "error" }, new Map([["reply", "idle"]])), "error", "a failed one says so");
assert.deepEqual(subAgents([], [{ address: "top", state: "live" }, { address: "f", parent: "top", state: "live", status: "error" }])("top"), ["blocked"],
  "put together, a failure needs the person");

// An agent ran two commands in shells of its own (`hc run --bg`); one of them started an agent.
const agent = (address, parent, status = "working") => ({ address, parent, state: "live", status, program: { agent: true } });
const shell = (address, parent) => ({ address, parent, state: "live", status: null, program: { shell: true, agent: false } });
const all = [agent("top", null), agent("a", "top"), shell("job", "top"), agent("b", "job", "idle"), shell("job2", "a"),
  { ...agent("gone", "top"), state: "exited" },
  // Before its first report an agent has no status, but the program table knows it.
  { ...agent("new", "top"), status: null }];
const names = (ks) => ks.map((k) => k.address);

assert.deepEqual(names(agentKids(all, "top")), ["a", "b", "new"], "a shell isn't one; what it started stands where it would have");
assert.deepEqual(names(agentKids(all, "a")), [], "nor is a shell with nothing under it");
assert.deepEqual(names(descendants(all, "top")), ["a", "b", "new"], "all the way down");
const byAt = terminalByAddress(all);
assert.equal(byAt.get("top")?.address, "top");
assert.equal(byAt.get("gone")?.state, "exited", "index includes non-live terminals");
assert.equal(byAt.get("missing"), undefined);
const deep = [agent("top", null), agent("a", "top"), agent("a1", "a"), agent("b", "top")];
assert.deepEqual(kidTree(deep, "top").map((r) => [r.k.address, r.depth, r.lines.join("")]), [["a", 0, "├"], ["a1", 1, "│└"], ["b", 0, "└"]],
  "tree order, each a level in from its parent");

// A loop in the parents ends, before it comes back to where it was asked from.
const loop = [agent("x", "y"), shell("y", "x")];
assert.deepEqual(names(descendants(loop, "x")), []);
const ring = [agent("top", "grandchild"), agent("child", "top"), agent("grandchild", "child")];
assert.deepEqual(names(descendants(ring, "top")), ["child", "grandchild"], "a live parent cycle stops before returning the root");

// Every agent's sub-agents, as Tabs, Agents and the Inbox ask each render, read the list a bounded number of times: a filter of
// every terminal per agent runs past Herdr's script limit.
{
  const big = [];
  for (let i = 0; i < 200; i++) big.push(agent(`top${i}`, null));
  for (let i = 0; i < 1800; i++) big.push(i % 5 === 4 ? shell(`k${i}`, i < 200 ? `top${i}` : `k${i - 200}`) : agent(`k${i}`, i < 200 ? `top${i}` : `k${i - 200}`));
  let reads = 0;
  const counted = new Proxy(big, { get(t, key) { if (typeof key === "string" && /^\d+$/.test(key)) reads++; return Reflect.get(t, key); } });
  const under = subAgents([], counted);
  const words = big.slice(0, 200).map((a) => under(a.address));
  assert.equal(words.flat().length, 1800 - 360, "every agent under one, shells left out");
  assert.ok(reads <= 3 * big.length, `${reads} reads of ${big.length} terminals for 200 agents`);
  // A sub-agent's own lookup (ownStatus), terminalByAddress and the tree for the menu read the same index.
  reads = 0;
  const byAddr = terminalByAddress(counted);
  for (const a of big.slice(0, 200)) { ownStatus(a.status, a.address, counted); assert.equal(byAddr.get(a.address)?.address, a.address); }
  kidTree(counted, "top0");
  assert.ok(reads <= 3 * big.length, `${reads} reads for 200 lookups and a tree`);
}

// proj crew: hangs from its project whoever started it, and quiet crew says only that it needs the person.
{
  const mate = (address, role, labels = {}, o = {}) => ({ ...agent(address, null, "idle"), labels: { project: "p", "project.role": role, ...labels }, ...o });
  const crew = (address, labels = {}, o = {}) => mate(address, "crew", { "project.crew": "reviewer", "project.crew.trigger": "lead", "project.crew.quiet": "false", ...labels }, o);
  const quiet = { "project.crew.trigger": "schedule", "project.crew.quiet": "true" };
  const lead = mate("L", "lead"), w1 = mate("w1", "worker", { "task.id": "tsk_1", card: "crd_a" }, { parent: "L" }), w2 = mate("w2", "worker", { "task.id": "tsk_2", card: "crd_b" }, { parent: "L" });

  assert.deepEqual(crewLabels(crew("c", { "project.crew.target": "tags", "project.crew.run": "crun_1", "parent.task": "tsk_1" })),
    { isCrew: true, crewId: "reviewer", crewTarget: "tags", crewTrigger: "lead", crewQuiet: false, crewRun: "crun_1", parentTask: "tsk_1", crewBackground: false });
  assert.equal(crewLabels(mate("w", "worker", { "project.crew.quiet": "true" })).isCrew, false, "a worker with a stray crew label isn't crew");
  assert.equal(crewLabels(undefined).isCrew, false);
  assert.equal(crewLabels(crew("c", { "project.crew.trigger": "schedule" })).crewBackground, true, "scheduled is background, quiet or not");

  const at = (list, address) => parentOf(list, address);
  assert.equal(at([lead, w1, w2, crew("c", { "parent.task": "tsk_2", card: "crd_a" })], "c"), "w2", "its upstream task beats its card");
  assert.equal(at([lead, w1, w2, crew("c", { card: "crd_a" })], "c"), "w1", "else the worker on its card");
  assert.equal(at([lead, w1, crew("c", { "parent.task": "tsk_gone" })], "c"), "L", "else the Lead");
  assert.equal(at([lead, { ...w1, state: "exited" }, crew("c", { "parent.task": "tsk_1" })], "c"), "L", "an ended worker holds nothing");
  assert.equal(at([lead, w1, crew("c", { ...quiet, card: "crd_a" })], "c"), "L", "background crew is the project's, not a worker's");
  assert.equal(at([{ ...lead, labels: { ...lead.labels, project: "other" } }, crew("c")], "c"), null, "another project's Lead isn't its");
  assert.equal(at([mate("far/L", "lead", {}, { created_ms: 9 }), lead, crew("c")], "c"), "L", "its own machine's Lead first");
  assert.deepEqual(names(descendants([crew("c", { "parent.task": "tsk_1" }), { ...w1, parent: "c" }], "c")), ["w1"], "crew never hangs from what it started");

  const word = (list) => treeStatus("idle", subAgents([], list)("L"));
  for (const st of ["working", "done"]) assert.equal(word([lead, crew("c", quiet, { status: st })]), "idle", `quiet crew's ${st} stays with it`);
  for (const st of ["blocked", "error"]) assert.equal(word([lead, crew("c", quiet, { status: st })]), "blocked", `quiet crew's ${st} calls the person`);
  assert.equal(word([lead, crew("c", quiet), agent("under", "c")]), "idle", "what quiet crew started is hushed with it");
  assert.equal(word([lead, crew("c", quiet), agent("under", "c", "blocked")]), "blocked", "unless it's stuck");
  assert.equal(word([lead, crew("c", {}, { status: "working" })]), "working", "a specialist speaks as any sub-agent");

  const runs = [lead, crew("c1", quiet, { status: "working" }), crew("c2", quiet), agent("under", "c2"), crew("c3", {}, { state: "exited", status: "working" })];
  assert.deepEqual(crewRuns([], runs).map((r) => [r.k.address, r.running]), [["c1", true], ["c2", true]], "live crew at work, itself or below");
  const listed = crewAgents([{ address: "L", space: "s1", space_name: "One", status: "idle" }], runs);
  assert.deepEqual(listed.map((a) => [a.address, a.space, a.peek]), [["c1", "s1", true], ["c2", "s1", true]], "paneless crew stands in its Lead's space");
  assert.equal(crewAgents([], [crew("c")])[0].space, "crew:p", "with no Lead, in its project's own");
  assert.deepEqual(kidTree(runs, "L", { skip: (k) => k.address === "c2" }).map((r) => r.k.address), ["c1"], "a skipped one goes with all under it");
}

console.log("ok: sub-agents: a shell an agent ran is skipped, what it started counts; ended ones and loops don't.");
