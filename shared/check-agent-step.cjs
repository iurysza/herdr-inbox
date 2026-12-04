// agent-step.js: Next/Previous stop at the ends; Ctrl+Tab goes around the Inbox's agents, or the tabs in Lists mode.
const assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm");
const src = ["sidebar.js", "store.js", "agent-step.js"].map((f) => fs.readFileSync(`${__dirname}/${f}`, "utf8")
  .replace(/^import .*$/gm, "").replace(/^export /gm, "")).join("\n");
const m = vm.runInNewContext(src + "\n({ agentStep, cycleStep, KEY });");

const root = (active) => ({ id: "root", children: [{ id: "sidebar-lists", active }] });
const read = (rows) => (k) => k === m.KEY.inboxRows ? rows : k === m.KEY.agentsRows ? { order: ["L1", "L2"], view: "L1" } : null;
const spaces = [{ id: "sp1", active: true, machine: null }];
const rows = (view) => ({ order: ["a", "b", "c"], view });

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
console.log("ok: Next stops at the ends, Ctrl+Tab goes around the Inbox's agents or Lists' tabs");
