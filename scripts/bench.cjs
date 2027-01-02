// Benchmarks the always-mounted nexus-* mods in a fake Herdr: each mod's real code, one vm per mod (as Herdr gives each its own
// QuickJS runtime), a virtual clock, and a world of N terminals in M spaces. Not a check: numbers, not pass or fail.
//   node scripts/bench.cjs [--agents 40] [--spaces 25] [--minutes 1] [--renders 50] [--only <mod>] [--json]
// Per mod it reports: render ms (mean of --renders draws), and over --minutes of idle (nothing changes) the timer wakeups,
// setShared writes, exec/hc spawns, cx.notify() redraws and host list reads (terminals/panes/spaces/agents/layout);
// and the first minute's (cold) setShared writes and spawns, as at startup.
// Run from an installed Herdr App home is not needed: nothing here touches Herdr.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");
const { elements } = require("../shared/check-kit.js");

// Each mod bundled as Herdr loads it (its own folder's files), its host modules left as require()s the vm answers.
const bundled = new Map();
function bundleMod(dir) {
  if (!bundled.has(dir)) bundled.set(dir, execFileSync("bun", ["build", path.join(dir, "main.js"), "--target", "node", "--format", "cjs",
    ...["herdr", "gpui-kit", "gpui-base", "buffer", "crypto", "net", "node:fs/promises", "fs"].flatMap((e) => ["-e", e])], { encoding: "utf8", maxBuffer: 64 << 20 }));
  return bundled.get(dir);
}

const arg = (name, d) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const AGENTS = arg("agents", 40), SPACES = arg("spaces", 25), MINUTES = arg("minutes", 1), RENDERS = arg("renders", 50);
const JSON_OUT = process.argv.includes("--json");
const ONLY = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : null;
const root = path.join(__dirname, "..");
const layoutDoc = JSON.parse(fs.readFileSync(path.join(root, "layouts/nexus.json"), "utf8"));

// One world every mod reads; each call returns fresh copies, as Herdr's do (tree.js indexes by list identity).
function world() {
  const sp = [], ps = [], ts = [], ag = [];
  const t0 = 1_766_300_000_000;
  for (let s = 0; s < SPACES; s++) sp.push({ id: `s${s}`, name: `space-${s}`, machine: null, folder: `/Users/me/dev/p${s}`, named: true,
    active: s === 0, status: null, branch: "main", tabs: [] });
  for (let i = 0; i < AGENTS; i++) {
    const s = sp[i % SPACES], tab = { id: `tb${i}`, name: `tab ${i}`, named: false, active: s.tabs.length === 0, changed_at: t0 - i * 60_000 };
    s.tabs.push(tab);
    const address = `t${i}`, status = ["working", "idle", "done", "blocked"][i % 4];
    const labels = i % 5 === 0 ? { project: `proj-${i % 7}`, "project.title": `Project ${i % 7}`, "project.role": i % 10 === 0 ? "lead" : "worker" } : {};
    ps.push({ pane: `p${i}`, tab: tab.id, terminal: address, focused: i === 0, cwd: `${s.folder}/sub${i}`, branch: `feat-${i}`, mod: null,
      title: `pi ${i}`, status, program: { name: "pi", key: "pi", agent: true }, zoomed: false, movable: false });
    ts.push({ address, id: address, name: `agent ${i}`, title: `Fix bug ${i}`, argv: ["pi"], state: "live", status, turn: i, created_ms: t0 - i * 3_600_000,
      status_ms: t0 - i * 30_000, parent: i % 9 === 8 ? `t${i - 1}` : null, labels, cwd: `${s.folder}/sub${i}`, program: { name: "pi", key: "pi", agent: true }, pid: 1000 + i });
    if (i % 9 !== 8) ag.push({ address, tab: tab.id, pane: `p${i}`, space: s.id, space_name: s.name, status, focused: i === 0, seq: i,
      program: { name: "pi", key: "pi", agent: true }, cwd: `${s.folder}/sub${i}` });
  }
  const copy = (x) => JSON.parse(JSON.stringify(x));
  return { spaces: () => copy(sp), panes: () => copy(ps), terminals: () => copy(ts), agents: () => copy(ag) };
}

function run(mod, props = {}) {
  const w = world(), element = elements({ args: "auto" });
  const stats = { wakeups: 0, setShared: 0, setSharedKeys: {}, exec: 0, hc: 0, notify: 0, reads: 0, renders: 0, readsByName: {}, spawnsBy: {} };
  let now = 1_766_300_000_000;
  const timers = []; // { at, every, fn, cancelled }
  const shared = { layout: "nexus", "nexus.home": null };
  const count = (name, fn) => (...a) => { stats.reads++; stats.readsByName[name] = (stats.readsByName[name] ?? 0) + 1; return fn(...a); };
  const lay = JSON.parse(JSON.stringify(layoutDoc));
  const task = (t) => ({ cancel() { t.cancelled = true; }, is_done: () => t.cancelled || (!t.every && t.ran) });
  const cx = {
    notify() { stats.notify++; },
    spawn(fn) { const t = { cancelled: false }; Promise.resolve().then(() => fn(cx)).catch(() => {}); return task(t); },
    timer: {
      after(ms, fn) { const t = { at: now + ms, fn, cancelled: false }; timers.push(t); return task(t); },
      every(ms, fn) { const t = { at: now + ms, every: ms, fn, cancelled: false }; timers.push(t); return task(t); },
    },
    sleep: (ms) => new Promise((r) => cx.timer.after(ms, () => r(undefined))),
    focus_handle: () => ({ focus() {}, is_focused: () => false, release() {} }),
    bind_keys() {}, write_to_clipboard() {}, stop_propagation() {},
  };
  const input = () => { const h = { v: "", on() { return h; }, value: () => h.v, set_value(v) { h.v = v; }, focus() {} }; return h; };
  const ctx = {
    div: () => element("div"), svg: (s) => element("svg", s), image: (s) => element("image", s), h_flex: () => element("h"), v_flex: () => element("v"),
    View: class {}, Popup: { new: (id) => element("popup").id(id) }, Popover: { new: (id) => element("popover").id(id) },
    Select: { new: () => element("select") }, Input: { new: () => element("input") }, NumberInput: { new: () => element("input") },
    InputState: { new: input }, ScrollHandle: { new: () => ({ release() {}, scroll_to_item() {}, offset: () => ({ x: 0, y: 0 }) }) },
    Editor: { new: () => element("editor") }, EditorState: { new: () => ({}) }, TextView: { new: () => element("text") },
    Buffer, createHash: () => ({ update() { return this; }, digest: () => "x" }), net: {},
    spaces: count("spaces", w.spaces), panes: count("panes", w.panes), terminals: count("terminals", w.terminals), agents: count("agents", w.agents),
    layout: count("layout", () => JSON.parse(JSON.stringify(lay))), machines: () => [{ name: null, layout: "ready" }],
    focused: () => ({ space: "s0", tab: "tb0", pane: "p0", terminal: "t0", agent: "t0", cwd: "/Users/me/dev/p0" }),
    shared: (k) => shared[k] ?? null,
    setShared: (k, v) => { stats.setShared++; stats.setSharedKeys[k] = (stats.setSharedKeys[k] ?? 0) + 1; shared[k] = v; return null; },
    setAgentOrder: () => null, props: () => props, nextCommand: () => new Promise(() => {}), settings: () => ({ zoom: 1, font_family: "JetBrains Mono" }),
    theme: () => new Proxy({}, { get: () => "#202020" }),
    window: Object.assign(() => ({ platform: "macos", visible: true, active: true, titlebar: "none", fullscreen: false }),
      { mouse_position: () => ({ x: 0, y: 0 }), viewport_size: () => ({ width: 1400, height: 900 }), focus_next() {}, focus_prev() {} }),
    checking: () => false, knownAgents: async () => [],
    exec: async (cmd, args = []) => { stats.exec++; const k = `${cmd} ${cmd === "sh" ? (args[1] ?? "").slice(0, 40) : args.slice(0, 2).join(" ")}`; stats.spawnsBy[k] = (stats.spawnsBy[k] ?? 0) + 1; return { code: 1, stdout: "", stderr: "" }; },
    hc: async (args = []) => { stats.hc++; const k = `hc ${args.slice(0, 2).join(" ")}`; stats.spawnsBy[k] = (stats.spawnsBy[k] ?? 0) + 1; return { code: 1, stdout: "", stderr: "" }; },
    watchFolder: () => new Promise(() => {}), run: () => null, openOverlay: () => "ov", closeOverlay: () => null, notify: () => null,
    appHome: () => "/tmp/herdr-bench", home: () => "/Users/me", readTextFile: async () => null, writeTextFile: async () => true,
    keys: () => [], updates: () => null,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    console, Date: class extends Date { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } },
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  const dir = path.join(root, "mods", mod);
  ctx.module = { exports: {} }; ctx.exports = ctx.module.exports;
  ctx.require = (name) => name === "node:fs/promises" || name === "fs" ? { unlink: async () => {}, promises: { unlink: async () => {} } } : ctx;
  vm.runInContext(bundleMod(dir), ctx);
  const Mod = ctx.module.exports.default;
  const view = new Mod();
  view.init?.(props, cx);
  return { view, cx, stats, timers, advance: async (ms) => {
    const end = now + ms;
    for (;;) {
      await new Promise((r) => setImmediate(r));
      const due = timers.filter((t) => !t.cancelled && t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      now = due.at;
      stats.wakeups++;
      if (due.every) due.at = now + due.every; else due.cancelled = true;
      try { due.fn(cx); } catch { /* a fake world's gap; the count still counts */ }
    }
    now = end;
  } };
}

// The always-mounted copies in layouts/nexus.json (nexus-files and nexus-ports sit in the hidden panel: their timers still run).
const MODS = [
  ["nexus-inbox", { newMenu: "nexus-new-menu", home: "nexus-tabs.home", menu: "nexus-menu" }],
  ["nexus-agents", {}],
  ["nexus-spaces", { newMenu: "nexus-new-menu" }],
  ["nexus-tabs", {}],
  ["nexus-tabs", { part: "keys" }],
  ["nexus-chrome", {}],
  ["nexus-chrome", { footer: true }],
  ["nexus-files", {}],
  ["nexus-ports", {}],
];

(async () => {
  const rows = [];
  for (const [mod, props] of MODS) {
    if (ONLY && mod !== ONLY) continue;
    const label = `${mod}${props.part ? `:${props.part}` : props.footer ? ":footer" : ""}`;
    const h = run(mod, props);
    await h.advance(0);
    // Render cost: the mean of RENDERS draws after one warm-up.
    let ms = NaN;
    if (typeof h.view.render === "function") {
      try {
        h.view.render(h.cx);
        const t = process.hrtime.bigint();
        for (let i = 0; i < RENDERS; i++) h.view.render(h.cx);
        ms = Number(process.hrtime.bigint() - t) / 1e6 / RENDERS;
      } catch (e) { ms = NaN; if (!JSON_OUT) console.error(`${label}: render threw: ${e.message}`); }
    }
    // A minute to settle first (first looks, first probes), then idle: nothing changes for MINUTES; what the mod does anyway, per minute.
    await h.advance(60_000);
    const cold = { setShared: h.stats.setShared, spawns: h.stats.exec + h.stats.hc, setSharedKeys: { ...h.stats.setSharedKeys } };
    for (const k of ["wakeups", "setShared", "exec", "hc", "notify", "reads"]) h.stats[k] = 0;
    h.stats.setSharedKeys = {}; h.stats.readsByName = {}; h.stats.spawnsBy = {};
    await h.advance(MINUTES * 60_000);
    const per = (n) => Math.round(n / MINUTES);
    rows.push({ mod: label, renderMs: Number(ms.toFixed(3)), wakeupsPerMin: per(h.stats.wakeups), setSharedPerMin: per(h.stats.setShared),
      spawnsPerMin: per(h.stats.exec + h.stats.hc), notifyPerMin: per(h.stats.notify), hostReadsPerMin: per(h.stats.reads),
      coldSetShared: cold.setShared, coldSpawns: cold.spawns, coldSetSharedKeys: cold.setSharedKeys, setSharedKeys: h.stats.setSharedKeys, spawnsBy: h.stats.spawnsBy, reads: h.stats.readsByName });
  }
  if (JSON_OUT) { console.log(JSON.stringify({ agents: AGENTS, spaces: SPACES, minutes: MINUTES, rows }, null, 2)); return; }
  console.log(`${AGENTS} agents, ${SPACES} spaces, ${MINUTES} min idle`);
  console.log("mod                render ms  wakeups/min  setShared/min  spawns/min  notify/min  host reads/min  cold setShared  cold spawns");
  const tot = { wakeupsPerMin: 0, setSharedPerMin: 0, spawnsPerMin: 0, notifyPerMin: 0, hostReadsPerMin: 0 };
  for (const r of rows) {
    for (const k of Object.keys(tot)) tot[k] += r[k];
    console.log(`${r.mod.padEnd(18)} ${String(r.renderMs).padStart(9)}  ${String(r.wakeupsPerMin).padStart(11)}  ${String(r.setSharedPerMin).padStart(13)}  ${String(r.spawnsPerMin).padStart(10)}  ${String(r.notifyPerMin).padStart(10)}  ${String(r.hostReadsPerMin).padStart(14)}  ${String(r.coldSetShared).padStart(14)}  ${String(r.coldSpawns).padStart(11)}`);
  }
  console.log(`${"total".padEnd(18)} ${"".padStart(9)}  ${String(tot.wakeupsPerMin).padStart(11)}  ${String(tot.setSharedPerMin).padStart(13)}  ${String(tot.spawnsPerMin).padStart(10)}  ${String(tot.notifyPerMin).padStart(10)}  ${String(tot.hostReadsPerMin).padStart(14)}`);
})();
