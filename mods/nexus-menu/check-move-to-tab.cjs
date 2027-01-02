// Move to new tab / Split into tabs only appear when a tab has more than one pane and targets a terminal pane.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const { elements, find, strip, plain } = require("../nexus-pane/check-kit.js");

const root = path.join(__dirname, "..", "..");
const element = elements();
const menuSrc = strip(fs.readFileSync(path.join(root, "mods/nexus-menu/main.js"), "utf8")).replace("export default class", "globalThis.Mod = class");
const paneSrc = strip(fs.readFileSync(path.join(root, "mods/nexus-pane/main.js"), "utf8")).replace("export default class", "globalThis.Mod = class");

function loadMenu(state) {
  const ran = [];
  const c = vm.createContext({
    View: class {}, div: element, svg: (src) => element("svg", src), h_flex: () => element("h_flex"), v_flex: () => element("v_flex"),
    checking: () => true,
    run: (cmd, args) => ran.push([cmd, args === undefined ? undefined : plain(args)]),
    props: () => state.props,
    openOverlay: () => "ov", closeOverlay: () => {},
    theme: () => ({ popover: "#111", foreground: "#eee", muted: "#999", dim: "#666", border: "#333", ansi1: "#f00", accent: "#09f" }),
    keys: () => [],
    terminals: () => state.terminals ?? [],
    agents: () => state.agents ?? [],
    spaces: () => state.spaces ?? [],
    panes: () => state.panes ?? [],
    focused: () => state.focused ?? null,
    exec: async () => ({ code: 1, stdout: "", stderr: "" }),
    setShared: () => {},
    layout: () => ({}),
    settings: () => ({ font_family: "JetBrains Mono" }),
    menuKeys: () => () => {}, scrollList: () => element(), propsLit: () => -1,
    menuRow: (_v, _t, id, opts) => element("row", { id, ...opts }).id(id),
    menuRule: () => element("rule"), menuHint: () => element("hint"), MENU_ROW: 28,
    hoverRow: () => {}, subLeft: () => {},
    openBeside: () => {}, closeSub: () => {}, subGone: () => {}, closeChain: () => {}, menuClosed: () => {},
    presets: () => [],
    agentKids: () => [], kidStatus: () => "idle", ownStatus: (s) => s, stillSettled: () => false,
    subAgents: () => () => [], treeStatus: (s) => s,
    isSubAgent: () => false, namer: () => () => "agent", programOf: () => null, subAgentName: (k) => k?.name ?? "",
    programIcon: () => null, statusMark: () => element(), took: () => "1m",
    alpha: (c) => c, focusAgent: () => {}, focusPane: () => {},
    pinList: () => [], sidebarParts: () => ({ stack: { active: "inbox" } }),
    closedKey: (m, p) => `${m}.${p ?? "closed"}`, keyLabel: (k) => k, ghostButton: () => element(),
    JSON, Map, Set, Number, Boolean, Date, String, Array, Object,
  });
  vm.runInContext(menuSrc, c);
  return { c, ran };
}

function loadPane(state) {
  const ran = [];
  const c = vm.createContext({
    View: class {}, div: element, svg: (src) => element("svg", src), h_flex: () => element("h_flex"), v_flex: () => element("v_flex"),
    panes: () => state.panes, terminals: () => state.terminals ?? [], agents: () => state.agents ?? [],
    spaces: () => state.spaces, props: () => state.props,
    run: (cmd, args) => ran.push([cmd, args === undefined ? undefined : plain(args)]),
    theme: () => ({ background: "#111", foreground: "#eee", muted: "#999", dim: "#666", blocked: "#fa0", popover: "#222" }),
    home: () => "/home", openOverlay: () => "ov", closeOverlay: () => {},
    settings: () => ({ font_family: "JetBrains Mono" }), shared: () => null, setShared: () => {}, layout: () => ({}),
    namer: () => () => "Shell", programOf: () => ({ name: "zsh" }), subAgentName: (k) => k?.name ?? "",
    kidStatus: () => "idle", kidTree: () => [], subAgents: () => () => [],
    statusMark: () => element(), STATUS_WORD: {}, took: () => "1m", programIcon: () => null,
    tip: (_v, _t, _id, _label, el) => el, glow: () => () => {}, POINTER_WATCH: 100, pointerAt: () => null, pointerGone: () => false, pointerMoved: () => {},
    stopsInit: () => {}, stopsEnd: () => {}, stop: (_v, _t, _id, el) => el, focusRoot: (_v, el) => el, within: () => false,
    trigger: () => element(), hang: () => ({}), menuJump: () => -1, scrollList: () => element(), litProp: () => ({}), propsLit: () => -1,
    menuRow: () => element(), menuHint: () => element(), MENU_ROW: 28,
    sidebarParts: () => ({ stack: { active: "lists" } }), KEY: { home: "nexus-tabs.home" }, closedKey: () => "closed", openMenu: () => {},
    drawButton: (_t, id, opts) => element("button", opts).id(id), radiusOf: () => 6, GROUP_GAP: 4,
    Boolean, String, Map, Set, Array, Object, Date,
  });
  vm.runInContext(paneSrc, c);
  return { c, ran };
}

// 1. Single-pane tab: hidden everywhere.
{
  const state = {
    spaces: [{ id: "sp1", active: true, tabs: [{ id: "tb1", name: "1", active: true }] }],
    panes: [{ pane: "p1", terminal: "t1", tab: "tb1", focused: true, zoomed: false }],
    terminals: [{ address: "t1", state: "live", labels: {}, turn: 1 }],
    agents: [{ address: "t1", pane: "p1", tab: "tb1", status: "idle", focused: true }],
  };
  const { c } = loadMenu(state);
  assert.ok(!c.items({ tab: "pane", target: { pane: "p1", terminal: "t1" } }, null).some((it) => it[0] === "Move to new tab"));
  assert.ok(!c.items({ tab: "agent", target: { address: "t1" } }, null).some((it) => it[0] === "Move to new tab"));
  assert.ok(!c.items({ tab: "tab", target: { id: "tb1", space: "sp1" } }, null).some((it) => it[0] === "Split into tabs"));

  const { c: pc } = loadPane({ ...state, props: { pane: "p1" } });
  const v = new pc.Mod();
  v.hovered = true;
  assert.equal(find(v.render(), "ph-t-p1"), null);
}

// 2. Split tab: shown in pane, agent, tab menus and pane header (including when zoomed), hidden on mod pane.
{
  const state = {
    spaces: [{ id: "sp1", active: true, tabs: [{ id: "tb1", name: "1", active: true }] }],
    panes: [
      { pane: "p1", terminal: "t1", tab: "tb1", focused: true, zoomed: true },
      { pane: "p2", terminal: "t2", tab: "tb1", focused: false, zoomed: false },
      { pane: "pMod", terminal: null, mod: "review", tab: "tb1", focused: false, zoomed: false },
    ],
    terminals: [
      { address: "t1", state: "live", labels: {}, turn: 1 },
      { address: "t2", state: "live", labels: {}, turn: 1 },
    ],
    agents: [
      { address: "t1", pane: "p1", tab: "tb1", status: "idle", focused: true },
      { address: "t2", pane: "p2", tab: "tb1", status: "idle", focused: false },
    ],
  };
  const { c, ran } = loadMenu({ ...state, props: { tab: "pane", target: { pane: "p1", terminal: "t1" } } });
  const paneList = c.items({ tab: "pane", target: { pane: "p1", terminal: "t1" } }, null);
  const paneMove = paneList.find((it) => it[0] === "Move to new tab");
  assert.ok(paneMove, "pane menu offers Move to new tab in split");
  assert.equal(paneMove[1], "nexus-tabs.move-to-tab:p1");
  assert.equal(paneMove[4], 0, "Move to new tab sits in destination group");
  assert.equal(c.menuIcon(paneMove[1], paneMove[0], paneMove[2]), "mods/nexus-menu/icons/external-link.svg");

  const modList = c.items({ tab: "pane", target: { pane: "pMod" } }, null);
  assert.ok(!modList.some((it) => it[0] === "Move to new tab"), "mod pane hides Move to new tab");

  const agentList = c.items({ tab: "agent", target: { address: "t2" } }, null);
  const agentMove = agentList.find((it) => it[0] === "Move to new tab");
  assert.ok(agentMove, "agent menu offers Move to new tab in split");
  assert.equal(agentMove[1], "nexus-tabs.move-to-tab:p2");
  assert.equal(agentMove[4], 0);

  const tabList = c.items({ tab: "tab", target: { id: "tb1", space: "sp1" } }, null);
  const tabSplit = tabList.find((it) => it[0] === "Split into tabs");
  assert.ok(tabSplit, "tab menu offers Split into tabs in split");
  assert.equal(tabSplit[1], "nexus-tabs.split-tab:tb1");
  assert.equal(tabSplit[4], 0);
  assert.equal(c.menuIcon(tabSplit[1], tabSplit[0], tabSplit[2]), "mods/nexus-menu/icons/external-link.svg");

  // Choosing Move to new tab dispatches nexus-tabs.move-to-tab:<pane>.
  const menuView = new c.Mod();
  menuView.choose(JSON.stringify(paneMove.slice(0, 3)), { write_to_clipboard() {} });
  assert.deepEqual(ran, [["nexus-tabs.move-to-tab:p1", {}]]);

  // Pane header shows Move to new tab button on split terminal pane (even when zoomed), hides on mod pane.
  const { c: pc1, ran: pran1 } = loadPane({ ...state, props: { pane: "p1" } });
  const pv1 = new pc1.Mod();
  pv1.hovered = true;
  const btn = find(pv1.render(), "ph-t-p1");
  assert.ok(btn, "pane header shows Move to new tab button on split terminal pane");
  btn.handlers.on_click({}, { stop_propagation() {}, notify() {} });
  assert.deepEqual(pran1, [["nexus-tabs.move-to-tab:p1", undefined]]);

  const { c: pcMod } = loadPane({ ...state, props: { pane: "pMod" } });
  const pvMod = new pcMod.Mod();
  pvMod.hovered = true;
  assert.equal(find(pvMod.render(), "ph-t-pMod"), null, "mod pane header hides Move to new tab button");
}

// 3. Chief agent menu drops Pin and Snooze, while keeping Settle and Copy address, with nexus's project=chief label or without.
for (const own of [{}, { project: "chief" }]) {
  const state = {
    spaces: [{ id: "sp1", active: true, tabs: [{ id: "tb1", name: "Chief", active: true }] }],
    panes: [{ pane: "p1", terminal: "t204", tab: "tb1", focused: true, zoomed: false }],
    terminals: [{ address: "t204", state: "live", labels: { "project.role": "chief", ...own }, turn: 2 }],
    agents: [{ address: "t204", pane: "p1", tab: "tb1", status: "done", focused: true }],
  };
  const { c } = loadMenu(state);
  const labels = c.items({ tab: "agent", target: { address: "t204" } }, null).map((it) => it[0]);
  assert.ok(!labels.includes("Pin") && !labels.includes("Unpin"), "Chief cannot be pinned or unpinned");
  assert.ok(!labels.includes("Snooze") && !labels.includes("Wake"), "Chief cannot be snoozed");
  assert.ok(labels.includes("Settle"), "Chief still offers Settle");
  assert.ok(labels.includes("Copy address"), "Chief still offers Copy address");
}

console.log("ok: nexus-menu and nexus-pane Move to new tab / Split into tabs");
