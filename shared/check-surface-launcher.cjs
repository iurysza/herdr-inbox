// The space panel's launcher (surface-launcher.js): its order, which rows a layout offers, and which key picks which row.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const src = fs.readFileSync(`${__dirname}/surface-launcher.js`, "utf8").replace(/^export /gm, "");
const m = vm.runInNewContext(src + "\n({ launcherItems, launcherPick, launcherSize, launcherLabel });");
const ids = (items) => [...items.map((it) => it.id)];

const all = ["files", "project", "routes", "mentions", "chats", "review", "panel-empty"];
const items = m.launcherItems(all);
assert.deepEqual(ids(items), ["mentions", "project", "chats", "routes", "files", "review"], "numbered first, then Files and Review");
assert.deepEqual([...items.map((it) => it.label)], ["Mentions", "Project", "Agent Chat", "Routes", "Files", "Review"]);
assert.deepEqual([...items.slice(0, 4).map((it) => it.key)], ["1", "2", "3", "4"]);

const key = (k, mods = {}) => ({ key: k, modifiers: mods });
for (const [k, id] of [["1", "mentions"], ["2", "project"], ["3", "chats"], ["4", "routes"], ["m", "mentions"], ["p", "project"], ["c", "chats"], ["o", "routes"], ["f", "files"], ["r", "review"]])
  assert.equal(items[m.launcherPick(items, key(k))].id, id, `${k} picks ${id}`);
assert.equal(m.launcherPick(items, key("5")), -1);
assert.equal(m.launcherPick(items, key("1", { alt: true })), -1, "⌥1 is the app's key, not the row's");
assert.equal(m.launcherPick(items, key("t", { alt: true })), -1);

// A missing page leaves no gap, and the others keep their number.
const some = m.launcherItems(["files", "project", "routes", "panel-empty"]);
assert.deepEqual(ids(some), ["project", "routes", "files"]);
assert.equal(some[m.launcherPick(some, key("2"))].id, "project");
assert.equal(m.launcherPick(some, key("1")), -1);
assert.deepEqual(ids(m.launcherItems(undefined)), ["files"], "Files is always offered");

assert.deepEqual({ ...m.launcherSize(5) }, { width: 220, height: 148 });
assert.equal(m.launcherLabel("chats"), "Agent Chat");

console.log("ok check-surface-launcher");
