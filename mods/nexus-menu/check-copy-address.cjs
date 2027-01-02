// Copy address copies the name the person sees beside the address, from the agent menu and the pane menu.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const { elements, strip, plain } = require("../nexus-pane/check-kit.js");

const root = path.join(__dirname, "..", "..");
const element = elements();
const menuSrc = strip(fs.readFileSync(path.join(root, "mods/nexus-menu/main.js"), "utf8")).replace("export default class", "globalThis.Mod = class");

// `names` stands in for name.js: what each address or pane reads as.
function loadMenu(state, names) {
  const named = (x) => names[x.address ?? x.terminal] ?? x.program?.name ?? x.address ?? x.terminal;
  const c = vm.createContext({
    View: class {}, div: element, svg: (src) => element("svg", src), h_flex: () => element("h_flex"), v_flex: () => element("v_flex"),
    checking: () => true, run: () => {}, props: () => null, openOverlay: () => "ov", closeOverlay: () => {},
    theme: () => ({}), keys: () => [],
    terminals: () => state.terminals, agents: () => state.agents, spaces: () => state.spaces, panes: () => state.panes,
    focused: () => null, exec: async () => ({ code: 1, stdout: "", stderr: "" }), setShared: () => {}, layout: () => ({}),
    settings: () => ({}),
    menuKeys: () => () => {}, scrollList: () => element(), propsLit: () => -1,
    menuRow: (_v, _t, id, opts) => element("row", { id, ...opts }).id(id), menuRule: () => element("rule"), menuHint: () => element("hint"), MENU_ROW: 28,
    hoverRow: () => {}, subLeft: () => {}, openBeside: () => {}, closeSub: () => {}, subGone: () => {}, closeChain: () => {}, menuClosed: () => {},
    presets: () => [], agentKids: () => [], kidStatus: () => "idle", ownStatus: (s) => s, stillSettled: () => false,
    subAgents: () => () => [], treeStatus: (s) => s, isSubAgent: () => false, namer: () => named, programOf: () => null,
    subAgentName: (k) => k?.labels?.["project.title"] || k?.name || k?.template || k?.program?.name || k?.address || "",
    programIcon: () => null, statusMark: () => element(), took: () => "1m", alpha: (c) => c, focusAgent: () => {}, focusPane: () => {},
    pinList: () => [], sidebarParts: () => ({ stack: { active: "inbox" } }),
    closedKey: (m, p) => `${m}.${p ?? "closed"}`, keyLabel: (k) => k, ghostButton: () => element(),
    JSON, Map, Set, Number, Boolean, Date, String, Array, Object,
  });
  vm.runInContext(menuSrc, c);
  return c;
}

const pi = { name: "Pi", key: "pi", agent: true }, zsh = { name: "zsh", key: "shell", shell: true };
const state = {
  spaces: [{ id: "sp1", active: true, tabs: [{ id: "tb1", name: "1" }] }],
  panes: [
    { pane: "p1", terminal: "t28c", tab: "tb1", program: pi },
    { pane: "p2", terminal: "jetson/t7", tab: "tb1", program: pi },
    { pane: "p3", terminal: "t9", tab: "tb1", program: pi },
    { pane: "p4", terminal: "t4", tab: "tb1", program: zsh },
  ],
  terminals: [
    { address: "t28c", state: "live", labels: {}, program: pi },
    { address: "jetson/t7", state: "live", labels: {}, program: pi },
    { address: "t9", state: "live", labels: {}, program: pi },
    { address: "t4", state: "live", labels: {}, program: zsh },
    { address: "t5", state: "live", labels: {}, program: pi, name: "Paneless helper" },
    { address: "t2y8", state: "live", parent: "t28c", labels: { "project.title": "Reload Lead Review" }, program: pi, name: "reload-lead-review" },
  ],
  agents: [
    { address: "t28c", pane: "p1", tab: "tb1", status: "idle", program: pi },
    { address: "jetson/t7", pane: "p2", tab: "tb1", status: "idle", program: pi },
    { address: "t9", pane: "p3", tab: "tb1", status: "idle", program: pi },
  ],
};
const c = loadMenu(state, { "t28c": "👑 Project Layer Lead", "jetson/t7": "Nano bench", "t9": "t9", "t4": "  " });
const copied = (p) => plain(c.items(p, null).find((it) => it[0] === "Copy address")?.[2]);

// Named agent: its name, then the address hc takes.
assert.deepEqual(copied({ tab: "agent", target: { address: "t28c" } }), { text: "👑 Project Layer Lead (t28c)" });
assert.deepEqual(copied({ tab: "pane", target: { pane: "p1", terminal: "t28c" } }), { text: "👑 Project Layer Lead (t28c)" }, "the pane menu copies the same");
// Another machine's keeps its machine/ prefix.
assert.deepEqual(copied({ tab: "agent", target: { address: "jetson/t7" } }), { text: "Nano bench (jetson/t7)" });
// A name that is only the address, the program's or blank adds nothing: the bare address, no empty parentheses.
assert.deepEqual(copied({ tab: "agent", target: { address: "t9" } }), { text: "t9" });
assert.deepEqual(copied({ tab: "pane", target: { pane: "p4", terminal: "t4" } }), { text: "t4" });
// A terminal with no pane falls back to its sub-agent display name (project.title before raw slug).
assert.deepEqual(copied({ tab: "agent", target: { address: "t5" } }), { text: "Paneless helper (t5)" });
assert.deepEqual(copied({ tab: "agent", target: { address: "t2y8" } }), { text: "Reload Lead Review (t2y8)" });

console.log("ok: nexus-menu Copy address copies name and address");
