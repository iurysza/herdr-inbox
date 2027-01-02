// The Keyboard shortcuts dialog: keys.json's bindings as grouped, named rows, the search over them, and the dialog drawn from the file.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const kit = require("./check-kit.js");
const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const m = vm.runInNewContext(kit.strip(read("shortcuts-model.js")) + "\n({ parseStroke, comboCaps, shortcutGroups, configOfKeys, filterShortcuts, scrollStep, SHORTCUT_NAMES });");
const caps = (combo, mac = true) => m.comboCaps(combo, mac).join(" ");
const stroke = (s, mac = true) => caps([m.parseStroke(s)], mac);
const rowsOf = (groups) => groups.flatMap((g) => g.rows.map((r) => [g.id, r.label + (r.where ? ` (${r.where})` : ""), ...r.combos.map((c) => caps(c))]));
const plain = kit.plain;

// Keys, a `-` among them, on both platforms.
assert.deepEqual(["cmd-shift-k", "cmd-enter", "ctrl--", "ctrl-minus", "cmd-alt-left", "ctrl-\\", "f2", "G"].map((s) => stroke(s)),
  ["⇧ ⌘ K", "⌘ ↵", "⌃ -", "⌃ -", "⌥ ⌘ ←", "⌃ \\", "F2", "⇧ G"]);
assert.equal(stroke("cmd-shift-k", false), "Shift Super K");

const config = {
  global: { "cmd-b": "layout.toggle:sidebar", "cmd-p": "mod.open:picker", "cmd-t": "tab.new", "ctrl-n": "tab.new", "ctrl-minus": "pane.split:down", "ctrl--": "pane.split:down",
    "cmd-2": "terminal", "alt-z": "mod.open:my-timer", "ctrl-1": "space.select:1",
    ...Object.fromEntries([["h", "left"], ["j", "down"], ["k", "up"], ["l", "right"]].map(([k, direction]) => [`ctrl-alt-${k}`, { command: "pane.resize", args: { direction, px: 40 } }])),
    "cmd-alt-left": "pane.go:left" },
  terminal: { "cmd-left": "send:\u0001" },
  "layout:nexus": { "cmd-b": "nexus-tabs.toggle-sidebar", "cmd-1": "nexus-tabs.toggle-sidebar", "cmd-2": "nexus-tabs.mentions", "alt-1": "nexus-tabs.surface:mentions", "cmd-p": "mod.open:nexus-picker",
    "cmd-enter": "nexus-tabs.panel-wide", "cmd-4": "nexus-tabs.tab:4", "cmd-5": "nexus-tabs.tab:5", "cmd-6": "nexus-tabs.tab:6", "cmd-9": "nexus-tabs.tab:9", "cmd-t": "nexus-tabs.new", "cmd-shift-a": "nexus-tabs.view" },
  "layout:other": { "cmd-9": "app.quit" },
  "mod:nexus-chats": { "cmd-w": "nexus-tabs.panel-close-surface", "ctrl-alt-h": "nexus-tabs.panel-resize:40" },
  "mod:nexus-artifacts": { "cmd-w": "nexus-tabs.panel-close-surface" },
  "mod:nexus-menu": { "cmd-w": "overlay.close" }, "mod:help": { "cmd-w": "overlay.close" },
};
const groups = m.shortcutGroups(config);
assert.deepEqual(plain(rowsOf(groups)), [
  ["panel", "Expand or restore panel", "⌘ ↵"],
  ["panel", "Artifacts", "⌘ 2", "⌥ 1"],
  ["panel", "Close panel tab (in the panel)", "⌘ W"],
  ["panel", "Widen panel (in the panel)", "⌃ ⌥ H"],
  ["nav", "Show or hide sidebar", "⌘ B", "⌘ 1"],
  ["nav", "Go to", "⌘ P"],
  ["nav", "New tab", "⌘ T", "⌃ N"],
  ["nav", "Go to space 1", "⌃ 1"],
  ["nav", "Go to tab 9", "⌘ 9"],
  ["nav", "Go to tab by number", "⌘ 4–6"],
  ["panes", "Split down", "⌃ -"],
  ["panes", "Focus pane left", "⌥ ⌘ ←"],
  ["panes", "Resize pane left, down, up or right", "⌃ ⌥ H J K L"],
  ["tools", "Close the open dialog or menu", "⌘ W"],
  ["tools", "Open My timer", "⌥ Z"],
  ["terminal", "Line start", "⌘ ←"],
], "the layout's keys win over global's, another layout's and a removed command's are left out, aliases share a row, families fold");

// Every binding the layout ships has a name of its own, and none shows its id.
const shipped = JSON.parse(fs.readFileSync(path.join(__dirname, "../../keys.json"), "utf8"));
const FAMILY = /^nexus-tabs\.(tab|space):\d$/, SIGNED = /^(nexus-tabs\.(?:sidebar|panel)-resize:)(-?).*$/;
for (const action of new Set(Object.values(shipped).flatMap((s) => Object.values(s))))
  assert.ok(FAMILY.test(action) || m.SHORTCUT_NAMES[action.replace(SIGNED, (_a, n, s) => n + (s || "+")).replace("mod.open:", "open:")], `${action} has no name in shortcuts-model.js`);
for (const [, label] of rowsOf(m.shortcutGroups(shipped))) assert.doesNotMatch(label, /nexus-|mod\.open|[a-z]\.[a-z]/, label);

// Broken or odd input lists what it can.
assert.deepEqual(plain(m.shortcutGroups(null)), []);
assert.deepEqual(plain(rowsOf(m.shortcutGroups({ global: { "cmd-x": null, "cmd-y": { args: {} }, "cmd-z": "send:hi" } }))), [["terminal", 'Type "hi"', "⌘ Z"]]);
assert.deepEqual(plain(m.configOfKeys([{ section: "global", keys: "cmd-q", action: "app.quit" }])), { global: { "cmd-q": "app.quit" } });

// A mod's own keys show only with the mod installed.
assert.deepEqual(plain(m.shortcutGroups({}, { installed: ["nexus-artifacts"] }).map((g) => g.title)), ["In Artifacts"]);

const found = (q) => plain(rowsOf(m.filterShortcuts(groups, q)).map((r) => r[1]));
assert.equal(m.filterShortcuts(groups, "  "), groups);
assert.deepEqual(found("cmd enter"), ["Expand or restore panel"]);
assert.deepEqual(found("⌘↵"), ["Expand or restore panel"]);
assert.deepEqual(found("ctrl--"), ["Split down"]);
assert.deepEqual(found("cmd-5"), ["Go to tab by number"], "a key inside a folded run");
assert.deepEqual(found("toggle-sidebar"), ["Show or hide sidebar"], "a command");
assert.deepEqual(found("terminal"), ["Line start"], "a group");
assert.deepEqual(found("maximize"), ["Expand or restore panel"], "another word for it");
assert.deepEqual(found("zzz"), []);

assert.equal(m.scrollStep([28, 36, 36, 36], 0, 64, 20), 2);
assert.equal(m.scrollStep([28, 36, 36, 36], 72, 64, -36), 1);
assert.equal(m.scrollStep([28, 36, 36, 36], 72, 64, 500), 3);

// Drawn: the file's keys once read, Herdr's own reading of them when it can't be; Esc and × close; a search with no match says so.
async function dialog(file, zoom = 1, scrolled = []) {
  const element = kit.elements(), jobs = [], closed = [], on = {};
  const c = vm.createContext({ div: () => element(), svg: (s) => element("svg", s), h_flex: () => element(), v_flex: () => element(), image: (s) => element("image", s), Popup: { new: () => element() },
    Input: { new: () => element("input") }, InputState: { new: () => ({ on: (e, f) => { on[e] = f; }, focus() {}, value: () => c.typed, set_value(v) { c.typed = v; } }) },
    ScrollHandle: { new: () => ({ scroll_to_item: (i) => scrolled.push(i), offset: () => ({ y: 0 }), viewport_size: () => ({ height: 400 }) }) },
    theme: () => ({ foreground: "#ffffff", accent: "#0000ff", border: "#222222" }), props: () => ({ overlay: "ov" }), closeOverlay: (id) => closed.push(id), shared: () => undefined, setShared() {},
    appHome: () => "/app", readTextFile: async (p) => p === "/app/keys.json" ? file : p.includes("/nexus-chats/") ? "{}" : null, keys: () => [{ section: "global", keys: "cmd-q", action: "app.quit" }],
    window: () => ({ platform: "macos" }), settings: () => ({ zoom }), viewport_size: () => ({ height: 900, width: 1400 }), typed: "" });
  vm.runInContext(kit.bundle(read, "shortcuts.js") + "\nglobalThis.api = { initShortcuts, shortcutsView };", c);
  c.window = Object.assign(() => ({ platform: "macos" }), { viewport_size: () => ({ height: 900, width: 1400 }) });
  const cx = { notify() {}, stop_propagation() {}, focus_handle: () => ({ focus() {}, is_focused: () => false }), spawn: (f) => jobs.push(f(cx)) }, view = {};
  c.api.initShortcuts(view, cx);
  await Promise.all(jobs);
  return { draw: () => c.api.shortcutsView(view), type: (q) => { c.typed = q; on.change({}, cx); }, closed, cx };
}
(async () => {
  const h = await dialog(JSON.stringify(config));
  assert.ok(kit.strings(h.draw()).includes("Expand or restore panel") && kit.strings(h.draw()).includes("In Chats") && !kit.strings(h.draw()).includes("In Ports"));
  // The handle's numbers are the px written, whatever the zoom: one key, one step.
  const steps = [];
  for (const zoom of [1, 2]) { const at = []; (await dialog(JSON.stringify(shipped), zoom, at)).draw().handlers.on_key_down({ key: "pagedown" }, h.cx); steps.push(at.at(-1)); }
  assert.equal(steps[0], steps[1]);
  h.type("nothing here");
  assert.ok(kit.strings(h.draw()).some((s) => s.startsWith("No shortcuts match")));
  h.draw().handlers.on_key_down({ key: "escape" }, h.cx);
  kit.fire(kit.find(h.draw(), "shortcuts-close"), "on_click", {}, h.cx);
  assert.deepEqual(h.closed, ["ov", "ov"]);
  for (const bad of [null, "{ broken"]) assert.ok(kit.strings((await dialog(bad)).draw()).includes("Quit Herdr"), "falls back to Herdr's bindings");
  console.log("ok: Keyboard shortcuts names, groups, folds and finds what keys.json binds");
})().catch((e) => { console.error(e); process.exit(1); });
