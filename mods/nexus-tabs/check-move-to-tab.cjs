// Moving a split terminal pane to its own tab (and splitting a tab into tabs) keeps the hc terminal alive in the same space.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const { strip, plain } = require("./check-kit.js");

const dir = __dirname;
const navCode = strip(fs.readFileSync(path.join(dir, "navigation.js"), "utf8")) + "\nglobalThis.navigation = navigation;";

function harness(initial) {
  const state = {
    spaces: structuredClone(initial.spaces),
    panes: structuredClone(initial.panes),
    agents: structuredClone(initial.agents ?? []),
    terminals: structuredClone(initial.terminals),
    machines: structuredClone(initial.machines ?? [{ name: null, layout: "ready" }]),
    focused: initial.focused ? structuredClone(initial.focused) : null,
    shared: {},
  };
  const calls = { run: [], hc: [], focus: [], notify: [] };
  const pendingTimers = [];
  const cx = {
    timer: {
      after(_ms, fn) {
        pendingTimers.push(fn);
        return { cancel() {} };
      },
    },
  };
  let paneSeq = 100;
  const adoptTab = (address, localSpace, localTab) => {
    const sp = state.spaces.find((s) => (s.machine ? `${s.machine}/${localSpace}` : localSpace) === s.id);
    if (!sp) return;
    const tabId = sp.machine ? `${sp.machine}/${localTab}` : localTab;
    // Simulate Herdr inserting adopted tab before the source tab (at index 0 or 1) so tab.move is exercised.
    sp.tabs.unshift({ id: tabId, name: "1", named: false, active: false });
    const newPane = `p-new-${++paneSeq}`;
    state.panes.push({ pane: newPane, terminal: address, tab: tabId, name: null, focused: false, zoomed: false });
    const t = state.terminals.find((k) => k.address === address);
    if (t) {
      t.keep = true;
      t.labels = { ...(t.labels ?? {}), "herdr.space": localSpace, "herdr.tab": localTab };
    }
  };
  const run = (name, args = {}) => {
    calls.run.push([name, plain(args)]);
    if (name === "terminal.park") {
      // Remove pane on next timer tick (async park).
      const target = args.terminal;
      state._onNextTick = () => {
        state.panes = state.panes.filter((p) => p.terminal !== target);
        const t = state.terminals.find((k) => k.address === target);
        if (t) {
          t.keep = false;
          delete t.labels?.["herdr.space"];
          delete t.labels?.["herdr.tab"];
        }
      };
    } else if (name === "tab.move") {
      for (const sp of state.spaces) {
        const i = sp.tabs.findIndex((c) => c.id === args.id);
        if (i >= 0) {
          const [moved] = sp.tabs.splice(i, 1);
          sp.tabs.splice(args.index - 1, 0, moved);
        }
      }
    } else if (name === "tab.rename") {
      for (const sp of state.spaces) {
        const tab = sp.tabs.find((c) => c.id === args.id);
        if (tab) { tab.name = args.name; tab.named = Boolean(args.name); }
      }
    }
  };
  const hc = async (args) => {
    calls.hc.push(plain(args));
    if (initial.hcFail) return { code: 1, stdout: "", stderr: "core offline" };
    if (args[0] === "label") {
      const address = args[1];
      const kv = Object.fromEntries(args.slice(2).map((s) => s.split("=")));
      if (kv["herdr.space"] && kv["herdr.tab"]) {
        adoptTab(address, kv["herdr.space"], kv["herdr.tab"]);
      }
    }
    return { code: 0, stdout: "", stderr: "" };
  };
  const ctx = vm.createContext({
    checking: () => false,
    exec: async () => ({ code: 0, stdout: "", stderr: "" }),
    spaces: () => state.spaces,
    panes: () => state.panes,
    agents: () => state.agents,
    terminals: () => state.terminals,
    machines: () => state.machines,
    run,
    openOverlay: () => "ov1",
    closeOverlay: () => {},
    focused: () => state.focused,
    hc,
    notify: (n) => calls.notify.push(n),
    layout: () => ({}),
    shared: (k) => state.shared[k],
    setShared: (k, v) => { state.shared[k] = v; },
    home: () => "/home",
    window: () => ({ active: true }),
    namer: () => (p) => p.name || p.terminal || "pane",
    programOf: () => ({}),
    isSubAgent: () => false,
    descendants: () => [],
    ownStatus: (s) => s,
    stillSettled: () => false,
    subAgents: () => () => [],
    terminalByAddress: (all) => new Map(all.map((k) => [k.address, k])),
    treeStatus: (s) => s,
    focusAgent: (a) => calls.focus.push(["agent", a]),
    focusPane: (p) => calls.focus.push(["pane", p]),
    sidebarParts: () => ({ stack: { active: "inbox" } }),
    agentStep: () => null,
    cycleStep: () => ({ to: null }),
    idleStep: () => null,
    newTab: () => {},
    placeOf: () => "/repo",
    rememberProjects: () => null,
    t3Settings: () => ({ afterAway: "home", homeMod: "nexus-home" }),
    KEY: { home: "nexus-tabs.home", inboxRows: "nexus-inbox.rows", projects: "nexus.projects" },
    writeLabel: async () => true,
    Math,
    Set,
    Map,
    Promise,
    Date,
    Object,
    Array,
    String,
    Number,
    Boolean,
  });
  vm.runInContext(navCode, ctx);
  const nav = ctx.navigation();
  const drain = async (promise) => {
    let done = false;
    promise.finally(() => { done = true; });
    for (let guard = 0; !done && guard < 100; guard++) {
      await new Promise((r) => setImmediate(r));
      if (state._onNextTick) { const fn = state._onNextTick; state._onNextTick = null; fn(); }
      while (pendingTimers.length) pendingTimers.shift()();
    }
    return promise;
  };
  return { state, calls, nav, cx, drain };
}

(async () => {
  // 1. Lone pane is a no-op.
  {
    const h = harness({
      spaces: [{ id: "sp1", machine: null, active: true, tabs: [{ id: "tb1", name: "1", active: true }] }],
      panes: [{ pane: "p1", terminal: "t1", tab: "tb1", name: null, focused: true }],
      terminals: [{ address: "t1", state: "live", keep: true, labels: { "herdr.space": "sp1", "herdr.tab": "tb1" } }],
      focused: { space: "sp1", tab: "tb1", pane: "p1", terminal: "t1" },
    });
    await h.drain(h.nav.handle("move-to-tab:p1", h.cx));
    assert.deepEqual(h.calls.run, []);
    assert.deepEqual(h.calls.hc, []);
  }

  // 2. Mod pane in a split is a no-op.
  {
    const h = harness({
      spaces: [{ id: "sp1", machine: null, active: true, tabs: [{ id: "tb1", name: "1", active: true }] }],
      panes: [
        { pane: "p1", terminal: null, mod: "review", tab: "tb1", name: null, focused: true },
        { pane: "p2", terminal: "t2", tab: "tb1", name: null, focused: false },
      ],
      terminals: [{ address: "t2", state: "live", keep: true, labels: { "herdr.space": "sp1", "herdr.tab": "tb1" } }],
      focused: { space: "sp1", tab: "tb1", pane: "p1", terminal: null },
    });
    await h.drain(h.nav.handle("move-to-tab:p1", h.cx));
    assert.deepEqual(h.calls.run, []);
    assert.deepEqual(h.calls.hc, []);
  }

  // 3. Active split pane moves to a new tab right after source tab, preserves pane name, re-enables keep, and takes focus.
  {
    const h = harness({
      spaces: [{
        id: "sp1", machine: null, active: true,
        tabs: [
          { id: "tb0", name: "First", named: true, active: false },
          { id: "tb1", name: "Stage 2", named: true, active: true },
          { id: "tb2", name: "Last", named: true, active: false },
        ],
      }],
      panes: [
        { pane: "p0", terminal: "t0", tab: "tb0", name: null, focused: false },
        { pane: "p1", terminal: "t1", tab: "tb1", name: null, focused: false },
        { pane: "p2", terminal: "t2", tab: "tb1", name: "Worker 2", focused: true },
        { pane: "p3", terminal: "t3", tab: "tb2", name: null, focused: false },
      ],
      terminals: [
        { address: "t0", state: "live", keep: true, labels: { "herdr.space": "sp1", "herdr.tab": "tb0" } },
        { address: "t1", state: "live", keep: true, labels: { "herdr.space": "sp1", "herdr.tab": "tb1" } },
        { address: "t2", state: "live", keep: true, labels: { "herdr.space": "sp1", "herdr.tab": "tb1" } },
        { address: "t3", state: "live", keep: true, labels: { "herdr.space": "sp1", "herdr.tab": "tb2" } },
      ],
      focused: { space: "sp1", tab: "tb1", pane: "p2", terminal: "t2" },
    });
    await h.drain(h.nav.handle("move-to-tab:p2", h.cx));
    assert.equal(h.calls.run[0][0], "terminal.park");
    assert.deepEqual(h.calls.run[0][1], { terminal: "t2" });
    assert.equal(h.calls.hc.length, 1);
    assert.equal(h.calls.hc[0][0], "label");
    assert.equal(h.calls.hc[0][1], "t2");
    assert.equal(h.calls.hc[0][2], "herdr.space=sp1");
    assert.match(h.calls.hc[0][3], /^herdr\.tab=tb[0-9a-f]{32}$/);
    const newTabId = h.calls.hc[0][3].slice("herdr.tab=".length);
    // Placed right after tb1: [tb0, tb1, newTabId, tb2].
    assert.deepEqual(h.state.spaces[0].tabs.map((c) => c.id), ["tb0", "tb1", newTabId, "tb2"]);
    // Explicit pane name carried onto the new tab.
    assert.equal(h.state.spaces[0].tabs.find((c) => c.id === newTabId).name, "Worker 2");
    // Remaining pane stays in tb1; t2 lives in newTabId with keep restored.
    assert.deepEqual(h.state.panes.filter((p) => p.tab === "tb1").map((p) => p.terminal), ["t1"]);
    const movedPane = h.state.panes.find((p) => p.terminal === "t2");
    assert.equal(movedPane.tab, newTabId);
    assert.equal(h.state.terminals.find((k) => k.address === "t2").keep, true);
    assert.deepEqual(h.calls.focus, [["pane", movedPane.pane]]);
  }

  // 4. Background split pane does not steal focus.
  {
    const h = harness({
      spaces: [{
        id: "sp1", machine: null, active: true,
        tabs: [
          { id: "tb0", name: "Active", active: true },
          { id: "tb1", name: "BgSplit", active: false },
        ],
      }],
      panes: [
        { pane: "p0", terminal: "t0", tab: "tb0", name: null, focused: true },
        { pane: "p1", terminal: "t1", tab: "tb1", name: null, focused: false },
        { pane: "p2", terminal: "t2", tab: "tb1", name: null, focused: false },
      ],
      terminals: [
        { address: "t0", state: "live", keep: true, labels: {} },
        { address: "t1", state: "live", keep: true, labels: {} },
        { address: "t2", state: "live", keep: true, labels: {} },
      ],
      focused: { space: "sp1", tab: "tb0", pane: "p0", terminal: "t0" },
    });
    await h.drain(h.nav.handle("move-to-tab:p2", h.cx));
    assert.deepEqual(h.calls.focus, []);
    assert.equal(h.state.spaces[0].tabs.length, 3);
  }

  // 5. Remote space strips machine prefix when writing herdr.space and herdr.tab labels.
  {
    const h = harness({
      spaces: [{ id: "jetson-nano/sp9", machine: "jetson-nano", active: true, tabs: [{ id: "jetson-nano/tb1", name: "1", active: true }] }],
      panes: [
        { pane: "jetson-nano/p1", terminal: "jetson-nano/t1", tab: "jetson-nano/tb1", name: null, focused: false },
        { pane: "jetson-nano/p2", terminal: "jetson-nano/t2", tab: "jetson-nano/tb1", name: null, focused: true },
      ],
      terminals: [
        { address: "jetson-nano/t1", state: "live", keep: true, labels: {} },
        { address: "jetson-nano/t2", state: "live", keep: true, labels: {} },
      ],
      machines: [{ name: "jetson-nano", layout: "ready" }],
      focused: { space: "jetson-nano/sp9", tab: "jetson-nano/tb1", pane: "jetson-nano/p2", terminal: "jetson-nano/t2" },
    });
    await h.drain(h.nav.handle("move-to-tab:jetson-nano/p2", h.cx));
    assert.equal(h.calls.hc[0][1], "jetson-nano/t2");
    assert.equal(h.calls.hc[0][2], "herdr.space=sp9");
    assert.match(h.calls.hc[0][3], /^herdr\.tab=tb[0-9a-f]{32}$/);
    const localTab = h.calls.hc[0][3].slice("herdr.tab=".length);
    assert.deepEqual(h.state.spaces[0].tabs.map((c) => c.id), ["jetson-nano/tb1", `jetson-nano/${localTab}`]);
    assert.equal(h.calls.focus.length, 1);
  }

  // 6. Concurrent call for same terminal is ignored while move is in flight.
  {
    const h = harness({
      spaces: [{ id: "sp1", machine: null, active: true, tabs: [{ id: "tb1", name: "1", active: true }] }],
      panes: [
        { pane: "p1", terminal: "t1", tab: "tb1", name: null, focused: false },
        { pane: "p2", terminal: "t2", tab: "tb1", name: null, focused: true },
      ],
      terminals: [
        { address: "t1", state: "live", keep: true, labels: {} },
        { address: "t2", state: "live", keep: true, labels: {} },
      ],
      focused: { space: "sp1", tab: "tb1", pane: "p2", terminal: "t2" },
    });
    const first = h.nav.handle("move-to-tab:p2", h.cx);
    const second = h.nav.handle("move-to-tab:p2", h.cx);
    await h.drain(Promise.all([first, second]));
    assert.equal(h.calls.hc.length, 1);
    assert.equal(h.calls.run.filter(([n]) => n === "terminal.park").length, 1);
  }

  // 7. hc label failure notifies an error and does not focus or reorder tabs.
  {
    const h = harness({
      hcFail: true,
      spaces: [{ id: "sp1", machine: null, active: true, tabs: [{ id: "tb1", name: "1", active: true }] }],
      panes: [
        { pane: "p1", terminal: "t1", tab: "tb1", name: null, focused: false },
        { pane: "p2", terminal: "t2", tab: "tb1", name: null, focused: true },
      ],
      terminals: [
        { address: "t1", state: "live", keep: true, labels: {} },
        { address: "t2", state: "live", keep: true, labels: {} },
      ],
      focused: { space: "sp1", tab: "tb1", pane: "p2", terminal: "t2" },
    });
    await h.drain(h.nav.handle("move-to-tab:p2", h.cx));
    assert.equal(h.calls.notify.length, 1);
    assert.equal(h.calls.notify[0].level, "error");
    assert.deepEqual(h.calls.focus, []);
  }

  // 8. split-tab on 3-pane split keeps first pane, moves 2nd & 3rd in order right after it, and follows focus if a moved pane was focused.
  {
    const h = harness({
      spaces: [{ id: "sp1", machine: null, active: true, tabs: [{ id: "tb1", name: "Split", active: true }, { id: "tbEnd", name: "End", active: false }] }],
      panes: [
        { pane: "p1", terminal: "t1", tab: "tb1", name: null, focused: false },
        { pane: "p2", terminal: "t2", tab: "tb1", name: null, focused: true },
        { pane: "p3", terminal: "t3", tab: "tb1", name: null, focused: false },
        { pane: "pEnd", terminal: "tEnd", tab: "tbEnd", name: null, focused: false },
      ],
      terminals: [
        { address: "t1", state: "live", keep: true, labels: {} },
        { address: "t2", state: "live", keep: true, labels: {} },
        { address: "t3", state: "live", keep: true, labels: {} },
        { address: "tEnd", state: "live", keep: true, labels: {} },
      ],
      focused: { space: "sp1", tab: "tb1", pane: "p2", terminal: "t2" },
    });
    await h.drain(h.nav.handle("split-tab:tb1", h.cx));
    assert.equal(h.calls.hc.length, 2);
    const tab2 = h.calls.hc[0][3].slice("herdr.tab=".length);
    const tab3 = h.calls.hc[1][3].slice("herdr.tab=".length);
    assert.deepEqual(h.state.spaces[0].tabs.map((c) => c.id), ["tb1", tab2, tab3, "tbEnd"]);
    const newP2 = h.state.panes.find((p) => p.terminal === "t2");
    assert.deepEqual(h.calls.focus, [["pane", newP2.pane]]);
  }

  // 9. split-tab on mixed mod + terminal split keeps the mod pane in place and moves the terminal pane.
  {
    const h = harness({
      spaces: [{ id: "sp1", machine: null, active: true, tabs: [{ id: "tb1", name: "Mixed", active: true }] }],
      panes: [
        { pane: "pMod", terminal: null, mod: "review", tab: "tb1", name: null, focused: true },
        { pane: "p2", terminal: "t2", tab: "tb1", name: null, focused: false },
      ],
      terminals: [{ address: "t2", state: "live", keep: true, labels: {} }],
      focused: { space: "sp1", tab: "tb1", pane: "pMod", terminal: null },
    });
    await h.drain(h.nav.handle("split-tab:tb1", h.cx));
    assert.equal(h.calls.hc.length, 1);
    assert.deepEqual(h.state.panes.filter((p) => p.tab === "tb1").map((p) => p.pane), ["pMod"]);
    // Focus stayed on pMod since it stayed in tb1.
    assert.deepEqual(h.calls.focus, []);
  }

  console.log("ok: nexus-tabs move-to-tab and split-tab");
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
