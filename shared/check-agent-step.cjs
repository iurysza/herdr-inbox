// agent-step.js: Next/Previous stop at the ends; Ctrl+Tab goes around the Inbox's agents, or the tabs in Lists mode.
const assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm");
const src = ["sidebar.js", "store.js", "agent-step.js"].map((f) => fs.readFileSync(`${__dirname}/${f}`, "utf8")
  .replace(/^import .*$/gm, "").replace(/^export /gm, "")).join("\n");
const m = vm.runInNewContext(src + "\n({ agentStep, cycleStep, idleStep, KEY });");

const root = (active) => ({ id: "root", children: [{ id: "sidebar-lists", active }] });
const read = (rows, agentsRows = { order: ["L1", "L2"], idle: ["L2"], view: "L1" }, home = null) => (k) =>
  k === m.KEY.inboxRows ? rows : k === m.KEY.agentsRows ? agentsRows : k === m.KEY.home ? home : null;
const spaces = [{ id: "sp1", active: true, machine: null }];
const rows = (view, idle = ["b", "c"]) => ({ order: ["a", "b", "c"], idle, view });

assert.equal(m.agentStep(root("inbox"), read(rows("c")), spaces, 1), null, "Next stops after the last agent");
assert.equal(m.agentStep(root("inbox"), read(rows("c")), spaces, 1, true), "a", "wrap: after the last, the first");
assert.equal(m.agentStep(root("inbox"), read(rows("a")), spaces, -1, true), "c", "wrap: before the first, the last");
assert.equal(m.agentStep(root("inbox"), read(rows("b")), spaces, 1, true), "c");
assert.equal(m.agentStep(root("inbox"), read(rows(null)), spaces, -1, true), "c", "nothing in view: from the end");
assert.equal(m.agentStep(root("inbox"), read({ order: [], view: null }), spaces, 1, true), null, "no agents: nowhere");

assert.equal(m.cycleStep(root("inbox"), read(rows("c")), spaces, 1).to, "a", "Inbox mode cycles the agents");
assert.equal(m.cycleStep(root("inbox"), read(rows("a")), spaces, -1).to, "c");
assert.equal(m.cycleStep(root("lists"), read(rows("c")), spaces, 1).tabs, 1, "Lists mode walks the tabs");
assert.equal(m.cycleStep(root("lists"), read(rows("c")), spaces, -1).tabs, -1);

assert.equal(m.idleStep(root("inbox"), read(rows("a", ["b", "c"])), spaces), "b", "viewing working/blocked jumps to first idle");
assert.equal(m.idleStep(root("inbox"), read(rows("b", ["b", "c"])), spaces), "c", "cycles to next idle");
assert.equal(m.idleStep(root("inbox"), read(rows("c", ["b", "c"])), spaces), "b", "wraps around to first idle");
assert.equal(m.idleStep(root("inbox"), read(rows("b", ["b", "c"]), undefined, "sp1"), spaces), "b", "on Home: jumps to first idle");
assert.equal(m.idleStep(root("inbox"), read(rows("a", [])), spaces), null, "no idle agents: null");
assert.equal(m.idleStep(root("lists"), read(rows("a"), { order: ["L1", "L2", "L3"], idle: ["L2", "L3"], view: "L2" }), spaces), "L3", "Lists mode cycles agentsRows.idle");
console.log("ok: Next stops at the ends, Ctrl+Tab goes around, and Cmd+. cycles visible idle agents");
