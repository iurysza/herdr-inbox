// End-to-end UI & overlay integration checks for t3-project Control Room (`main.js` + `inspector.js`).
// Runs under scripts/render-guard.cjs against synthetic fixtures (full room, legacy proj, offline/stale,
// no-session, expired session, cross-project isolation, Lead CLI affordances, bidirectional navigation).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { elements, find, strings, fire, plain } = require("../../shared/check-kit.js");

const dir = __dirname;

// Minimal ESM-to-CJS module loader so each mod file runs in its own isolated scope with fake `herdr`/`gpui-*`.
function loadMod(env, file = "") {
  const cache = new Map();
  const el = elements();
  const makeInput = (opts = {}) => {
    let val = opts.value ?? "";
    const handlers = {};
    return {
      value: () => val,
      set_value: (v) => { val = String(v ?? ""); },
      on: (ev, fn) => { handlers[ev] = fn; },
      emit: (ev, cx) => handlers[ev]?.({}, cx),
      focus: () => {},
      release: () => {},
    };
  };
  const builtins = {
    "gpui-kit": {
      View: class View {},
      div: () => el("div"),
      svg: (src) => el("svg", src),
    },
    "gpui-base": {
      v_flex: () => el("v_flex"),
      h_flex: () => el("h_flex"),
      Popover: { new: (id) => el("Popover").id(id) },
      InputState: { new: makeInput },
      Input: { new: (state) => el("Input", state) },
      EditorState: { new: makeInput },
      Editor: { new: (state) => el("Editor", state) },
    },
    herdr: env.herdr,
  };

  function resolve(file) {
    if (file in builtins) return builtins[file];
    const abs = path.resolve(dir, file);
    if (cache.has(abs)) return cache.get(abs);
    if (file === "./fb/fb-view.js") {
      const stub = {
        FileBrowser: class FileBrowser {
          constructor() { this.listFocus = { focus() {}, is_focused: () => true }; }
          setRoots() {}
          isExpanded() { return false; }
          isPreviewOpen() { return false; }
          closePreview() {}
          openPreview() {}
          focusList() {}
          key() { return false; }
          render() { return el("FileBrowser"); }
        },
      };
      cache.set(abs, stub);
      return stub;
    }
    if (file === "./panel-focus.js") {
      const stub = { watchPanelFocus() {} };
      cache.set(abs, stub);
      return stub;
    }
    if (file === "./panel.js") {
      const stub = { closeSurface: () => env.runs.push(["closeSurface", {}]) };
      cache.set(abs, stub);
      return stub;
    }

    let code = fs.readFileSync(abs, "utf8");
    // Transform ES module imports & exports into CommonJS inside isolated function wrapper.
    const exportedFns = [];
    code = code
      .replace(/import\s+default\s+(\w+)\s+from\s+["']([^"']+)["'];?/g, 'const $1 = __req("$2").default;')
      .replace(/import\s+\{([\s\S]*?)\}\s+from\s+["']([^"']+)["'];?/g, (_, names, mod) => {
        const mapped = names
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
          .map((s) => s.replace(/\s+as\s+/, ": "))
          .join(", ");
        return `const { ${mapped} } = __req("${mod}");`;
      })
      .replace(/export\s+default\s+class\s+(\w+)/g, "class $1")
      .replace(/export\s+(async\s+)?function\s+(\w+)/g, (_, a, name) => { exportedFns.push(name); return `${a || ""}function ${name}`; })
      .replace(/export\s+const\s+(\w+)/g, "const $1 = exports.$1")
      .replace(/export\s+\{([^}]+)\};?/g, (_, names) =>
        names
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
          .map((n) => `exports.${n} = ${n};`)
          .join("\n"),
      );
    if (exportedFns.length) code += "\n" + exportedFns.map((n) => `exports.${n} = ${n};`).join("\n");
    if (/class Project extends View/.test(code)) code += "\nexports.default = Project;";

    const exports = {};
    cache.set(abs, exports);
    const fn = vm.runInNewContext(`(function(exports, __req) {\n${code}\n})`, {
      console, Date, Math, Number, String, Array, Object, JSON, RegExp, Boolean, Set, Map, Promise, encodeURIComponent,
      setTimeout, clearTimeout,
    }, { filename: abs });
    fn(exports, (req) => {
      if (req in builtins) return builtins[req];
      const next = path.relative(dir, path.resolve(path.dirname(abs), req));
      return resolve("./" + next);
    });
    return exports;
  }

  return file ? resolve(file) : resolve("./main.js").default;
}

const THEME = {
  background: "#17191d", popover: "#1d2026", chrome: "#111315", foreground: "#eeeeee",
  muted: "#aaaaaa", dim: "#777777", border: "#2a2e38", input: "#232730",
  accent: "#5e9eff", working: "#5e9eff", solid: "#eeeeee", solid_foreground: "#111111", raised: "#252932",
};

function makeCx() {
  const cx = {
    focus_handle: () => ({ focus() {}, is_focused: () => true }),
    timer: { every: () => {}, after: () => {} },
    spawn: (fn) => { Promise.resolve().then(() => fn(cx)); },
    notify: () => {},
    stop_propagation: () => {},
    write_to_clipboard: (text) => { cx.copied = text; },
    copied: "",
    flush: async () => {
      for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r));
    },
  };
  return cx;
}

const SHOW_FIXTURE = {
  dir: "/h/.projects/ai",
  plannotatorProjectPath: "/h/.projects/ai",
  manifest: { slug: "ai", name: "Agent Infra", onboarding: "ONBOARDING.md", knowledge: [] },
  config: { "lead.model": "agy/gemini-4-neon", "workerDefaults.model": "agy/gemini-4-neon", "herdr.workerMode": "tab", "herdr.defaultWorktree": true, "herdr.spaceName": "Agent Infra", "policy.blockedModels": [] },
  contextBudget: { limitBytes: 16384, totalBytes: 8192, truncated: false, warnings: [], sections: { contract: 4000, openWork: 1000, onboarding: 2000, state: 500, memory: 692, inlineLinks: 0, artifacts: 0 }, links: [] },
  files: { core: [{ name: "STATE.md", relPath: "STATE.md", absPath: "/h/.projects/ai/STATE.md", bytes: 500, exists: true, editable: true }], links: [], artifacts: [{ name: "control-room.md", relPath: "artifacts/handoffs/control-room.md", absPath: "/h/.projects/ai/artifacts/handoffs/control-room.md", bytes: 1200, exists: true, editable: true }] },
  board: {
    available: true,
    boardUrl: "http://127.0.0.1:61726/#board&project=prj_ai",
    counts: { in_progress: 1, in_review: 1 },
    staleCount: 0,
    uncardedWorkers: 0,
    cards: [
      { id: "crd_01", title: "Control Room UI", column: "in_progress", say: "Building floating inspector", heardAt: "2026-12-18T11:30:00Z", workers: [{ terminal: "t29a", name: "ui-worker", status: "working" }], artifacts: ["artifacts/handoffs/control-room.md"] },
      { id: "crd_02", title: "Pilot inspect-session", column: "in_review", you: "Confirm byte cap", heardAt: "2026-12-18T10:00:00Z", workers: [], artifacts: [] },
    ],
  },
  lead: { terminal: "t28c", status: "running" },
  workers: [{ terminal: "t29a", card: "crd_01" }],
};

const ROOM_FIXTURE = {
  version: 1,
  agents: [
    {
      taskId: "tsk_lead_1", title: "Lead shift #4", role: "lead", status: "running", cardId: "crd_01", cardTitle: "Control Room UI",
      sessionId: "ses_lead", harness: "pi", model: "agy/gemini-4-neon", terminal: "t28c", startedAt: "2026-12-18T09:00:00Z",
      brief: "Orchestrate Control Room.", report: "Shift in progress.", artifacts: ["artifacts/handoffs/control-room.md"],
      learnings: [{ kind: "decision", text: "Shared seam v1 locked." }], consolidation: "pending", canResume: true,
    },
    {
      taskId: "tsk_w1", title: "Build t3-project UI", role: "worker", status: "running", cardId: "crd_01", cardTitle: "Control Room UI",
      sessionId: "ses_w1", harness: "pi", model: "agy/gemini-4-neon", terminal: "t29a", parentTaskId: "tsk_lead_1",
      startedAt: "2026-12-18T11:00:00Z", brief: "Implement Control Room tabs.", report: "", artifacts: ["artifacts/handoffs/control-room.md"],
      learnings: [], consolidation: "none", canResume: false,
    },
    {
      taskId: "tsk_w2", title: "Audit Pilot adapter", role: "worker", status: "done", cardId: "crd_02", cardTitle: "Pilot inspect-session",
      sessionId: "ses_w2", harness: "pi", model: "agy/gemini-4-neon", terminal: "t27z", parentTaskId: "tsk_lead_1",
      startedAt: "2026-12-17T14:00:00Z", finishedAt: "2026-12-17T14:30:00Z",
      brief: "Audit session tag check.", report: "Verified tag-based isolation.", artifacts: [],
      learnings: [{ kind: "learned", text: "Always verify project tag." }], consolidation: "processed", canResume: true,
    },
    {
      taskId: "tsk_w3", title: "Legacy no-session task", role: "worker", status: "failed", cardId: "crd_02", cardTitle: "Pilot inspect-session",
      sessionId: "", harness: "shell", model: "", terminal: "", parentTaskId: "tsk_lead_1",
      startedAt: "2026-12-16T09:00:00Z", finishedAt: "2026-12-16T09:05:00Z",
      report: "Failed with exit 1.", artifacts: [], learnings: [{ kind: "failed", text: "Missing fixture." }], consolidation: "pending", canResume: false,
    },
  ],
  memory: [
    { id: "mem_1", category: "decision", text: "Never run sync.sh live.", state: "current", taskId: "tsk_lead_1", cardId: "crd_01", threadUrl: "http://127.0.0.1:61726/#thread=t1", createdAt: "2026-12-17T12:00:00Z", sourceIds: ["tsk_lead_1"] },
    { id: "mem_2", category: "implementation", text: "Inspector uses kind:window.", state: "proposed", reason: "Shadow batch candidate.", taskId: "tsk_w1", cardId: "crd_01", createdAt: "2026-12-18T11:30:00Z", sourceIds: ["tsk_w1"] },
    { id: "mem_3", category: "decision", text: "Stale: read raw session jsonl.", state: "conflict", reason: "Conflicts with Pilot adapter rule.", taskId: "tsk_w2", cardId: "crd_02", threadUrl: "http://127.0.0.1:61726/#thread=t2", sourceUrl: "javascript:bad()", createdAt: "2026-12-18T11:45:00Z", sourceIds: ["tsk_w2"] },
  ],
  consolidator: { status: "idle", model: "agy/gemini-4-neon", pending: 2, lastRunAt: "2026-12-18T11:46:00Z", terminal: "", summary: "Proposed 1 item, flagged 1 conflict.", costUsd: 0.012 },
};

(async () => {
  const env = {
    runs: [],
    overlays: [],
    closedOverlays: [],
    execs: [],
    notes: [],
    currentProps: {},
    roomResponse: () => ({ code: 0, stdout: JSON.stringify(ROOM_FIXTURE), stderr: "" }),
    sessionResponse: (taskId) => {
      if (taskId === "tsk_w2") return { code: 0, stdout: JSON.stringify({ messages: [{ role: "user", text: "Audit tags" }, { role: "assistant", text: "All verified." }], truncated: true }), stderr: "" };
      if (taskId === "tsk_lead_1") return { code: 1, stdout: "", stderr: "Error: session expired or purged" };
      return { code: 1, stdout: "", stderr: "Error: project mismatch" };
    },
    herdr: null,
  };

  env.herdr = {
    checking: () => false,
    spaces: () => [{ id: "sp1", name: "Agent Infra", active: true, machine: null, tabs: [{ id: "tab1" }] }],
    panes: () => [{ id: "p1", tab: "tab1", cwd: "/h/.projects/ai" }],
    terminals: () => [
      { address: "t28c", title: "Lead", labels: { project: "ai" } },
      { address: "t29a", title: "UI Worker", labels: { project: "ai" } },
    ],
    focused: () => ({ terminal: "t29a", pane: "p1", cwd: "/h/.projects/ai" }),
    nextCommand: () => new Promise(() => {}),
    exec: async (cmd, args) => {
      env.execs.push([cmd, args]);
      if (cmd === "hc") return { code: 0, stdout: "", stderr: "" };
      if (cmd === "git") return { code: 0, stdout: "200457a feat(keys): overlay close\nAuthor: Avery (1h ago)", stderr: "" };
      if (cmd !== "proj") return { code: 0, stdout: "", stderr: "" };
      if (args[0] === "list") return { code: 0, stdout: JSON.stringify([{ slug: "ai", name: "Agent Infra", folders: ["/h/.projects/ai"], spaces: ["Agent Infra"] }]), stderr: "" };
      if (args[0] === "show") return { code: 0, stdout: JSON.stringify(SHOW_FIXTURE), stderr: "" };
      if (args[0] === "room" && args.includes("--session")) return env.sessionResponse(args[args.indexOf("--session") + 1]);
      if (args[0] === "room" && args.includes("--resume")) return env.resumeResponse ? env.resumeResponse(args) : { code: 0, stdout: JSON.stringify({ project: "ai", taskId: args[args.indexOf("--resume") + 1], terminal: "t30r", status: "ok" }), stderr: "" };
      if (args[0] === "room") return env.roomResponse(args);
      if (args[0] === "follow-up") return { code: 0, stdout: JSON.stringify({ project: "ai", parentTaskId: args[args.indexOf("--from") + 1], cardId: "crd_02", brief: "ctx", spawn: { project: "ai", taskId: "tsk_fu_1", terminal: "t31f", card: "crd_02", status: "ok" } }), stderr: "" };
      if (args[0] === "memory" && args.includes("--consolidate")) return { code: 0, stdout: JSON.stringify({ slug: "ai", terminal: "t32c", alreadyProcessing: false, pendingTasks: ["tsk_lead_1"], status: { status: "processing", terminal: "t32c", pending: 1 } }), stderr: "" };
      if (args[0] === "memory" && args.includes("--approve")) return { code: 0, stdout: JSON.stringify({ ok: true, id: args[args.indexOf("--approve") + 1], state: "current" }), stderr: "" };
      if (args[0] === "memory" && args.includes("--reject")) return { code: 0, stdout: JSON.stringify({ ok: true, id: args[args.indexOf("--reject") + 1], state: "rejected" }), stderr: "" };
      return { code: 1, stdout: "", stderr: "Error: unexpected command" };
    },
    run: (name, args) => { env.runs.push([name, args]); return null; },
    readTextFile: async () => "",
    writeTextFile: async () => {},
    theme: () => THEME,
    settings: () => ({ zoom: 1, font_family: "monospace" }),
    home: () => "/h",
    notify: (n) => env.notes.push(n),
    props: () => env.currentProps,
    openOverlay: (spec) => { const id = `ov_${env.overlays.length + 1}`; env.overlays.push({ id, spec }); return id; },
    closeOverlay: (id) => { env.closedOverlays.push(id); return null; },
  };

  const Project = loadMod(env);

  // ---- 1. Main Control Room panel: persistent Lead + Consolidator + compact budget + 4 tabs + Config gear ----
  const panel = new Project();
  const cx = makeCx();
  panel.init({}, cx);
  panel.look(cx);
  await cx.flush();

  const treeCards = panel.render(cx);
  assert.ok(find(treeCards, "t3-project-lead-strip"), "persistent Lead strip rendered");
  assert.ok(find(treeCards, "t3-project-consolidator-bar"), "persistent Consolidator strip rendered");
  assert.ok(find(treeCards, "t3-project-config-gear"), "Config gear rendered in header");
  assert.ok(find(treeCards, "t3-project-tab-cards"), "Cards tab present");
  assert.ok(find(treeCards, "t3-project-tab-agents"), "Agents tab present");
  assert.ok(find(treeCards, "t3-project-tab-memory"), "Memory tab present");
  assert.ok(find(treeCards, "t3-project-tab-files"), "Files tab present");
  assert.equal(find(treeCards, "t3-project-budget-legend"), null, "budget is compact by default");

  // Expand compact budget on click
  fire(find(treeCards, "t3-project-budget-head"), "on_click", {}, cx);
  assert.ok(find(panel.render(cx), "t3-project-budget-legend"), "budget expands on click");

  // Click persistent Lead strip -> opens Floating Inspector for Lead CLI
  fire(find(treeCards, "t3-project-lead-strip"), "on_click", {}, cx);
  assert.equal(env.overlays.at(-1).spec.kind, "window");
  assert.equal(env.overlays.at(-1).spec.props.taskId, "tsk_lead_1");

  // Click Consolidator strip -> opens Consolidator Floating Inspector
  fire(find(treeCards, "t3-project-consolidator-open"), "on_click", {}, cx);
  assert.equal(env.overlays.at(-1).spec.props.overlayView, "consolidator");

  // Click Config gear -> switches to Config and back
  fire(find(treeCards, "t3-project-config-gear"), "on_click", {}, cx);
  assert.ok(find(panel.render(cx), "t3-project-config"), "Config gear opens project config");
  fire(find(panel.render(cx), "t3-project-config-gear"), "on_click", {}, cx);
  assert.equal(panel.tab, "cards", "Config gear toggles back to previous tab");

  // Bidirectional: Card -> Agents filter & Card -> Memory filter
  const cardTree = panel.render(cx);
  fire(find(cardTree, "t3-project-card-crd_01-agents"), "on_click", {}, cx);
  assert.equal(panel.tab, "agents");
  assert.equal(panel.agentFilter.cardId, "crd_01");
  const agentsFilteredTree = panel.render(cx);
  assert.ok(find(agentsFilteredTree, "t3-agent-tsk_lead_1"));
  assert.ok(find(agentsFilteredTree, "t3-agent-tsk_w1"));
  assert.equal(find(agentsFilteredTree, "t3-agent-tsk_w2"), null, "other card's task filtered out");

  // Clear card filter and check Memory tab (Quiet Index + Filter Popover + Split Dossier vs Narrow Floating Inspector)
  panel.agentFilter.cardId = "";
  panel.setTab("memory");
  const memKnowledge = panel.render(cx);
  assert.ok(find(memKnowledge, "t3-mem-mem_1"), "current entry in Knowledge");
  assert.ok(find(memKnowledge, "t3-mem-mem_2"), "proposed entry in Knowledge");
  assert.ok(strings(find(memKnowledge, "t3-mem-mem_2")).includes("Proposed"), "distinguishes Proposed vs Current");
  assert.equal(find(memKnowledge, "t3-mem-mem_3"), null, "conflict shown in Needs you/Activity, not Knowledge");
  assert.ok(find(memKnowledge, "t3-mem-filter-popover"), "compact category filter popover rendered");

  fire(find(memKnowledge, "t3-mem-sub-needs"), "on_click", {}, cx);
  const memNeeds = panel.render(cx);
  assert.ok(find(memNeeds, "t3-mem-grp-conflicts"), "Conflicts group shown in Needs you");
  assert.ok(find(memNeeds, "t3-mem-mem_3-thread"), "Plannotator deep link rendered for valid threadUrl");
  assert.equal(find(memNeeds, "t3-mem-mem_3-srcurl"), null, "unsafe javascript: sourceUrl never rendered");

  // Narrow width (< 720): clicking a memory row opens floating Memory Decision Dossier inspector
  panel.width = 380;
  fire(find(panel.render(cx), "t3-mem-mem_3"), "on_click", {}, cx);
  assert.equal(env.overlays.at(-1).spec.kind, "window");
  assert.equal(env.overlays.at(-1).spec.props.overlayView, "memory");
  assert.equal(env.overlays.at(-1).spec.props.entryId, "mem_3");

  // Render the floating Memory Decision Dossier overlay
  env.currentProps = { overlayView: "memory", slug: "ai", entryId: "mem_3", machine: null, overlay: "ov_mem_1" };
  const memOv = new Project();
  const mcx = makeCx();
  memOv.init({}, mcx);
  const memOvTree = memOv.render(mcx);
  assert.ok(find(memOvTree, "t3-memory-dossier"), "floating Memory Decision Dossier rendered");
  assert.ok(find(memOvTree, "t3-dossier-choice-incoming"), "conflict Keep incoming choice card rendered");
  assert.ok(find(memOvTree, "t3-dossier-choice-existing"), "conflict Keep existing choice card rendered");
  assert.ok(find(memOvTree, "t3-dossier-choice-lead"), "conflict Ask Lead choice card rendered");
  assert.ok(find(memOvTree, "t3-dossier-tab-evidence"), "Evidence tab rendered");
  assert.ok(find(memOvTree, "t3-dossier-tab-provenance"), "Provenance tab rendered");
  assert.ok(find(memOvTree, "t3-dossier-tab-raw"), "Raw record tab rendered");
  env.currentProps = {};

  // Wide width (>= 720): renders Quiet Index on left + live Split Decision Dossier on right
  panel.width = 1100;
  const wideMem = panel.render(cx);
  assert.ok(find(wideMem, "t3-mem-split"), "wide Memory renders Split View");
  assert.ok(find(wideMem, "t3-mem-index-pane"), "Quiet Index pane rendered on left");
  assert.ok(find(wideMem, "t3-mem-dossier-pane"), "live Split Dossier pane rendered on right");
  assert.ok(find(wideMem, "t3-dossier-confirm"), "Confirm decision button rendered in Split Dossier");
  assert.equal(panel.selectedMemId, "mem_3");
  panel.hoveredMemId = "mem_3";
  assert.equal(find(panel.render(cx), "t3-mem-mem_3-quick"), null, "the row whose Dossier is open beside it carries no duplicate quick actions");
  panel.hoveredMemId = "";

  // Confirm Keep incoming -> runs real `proj memory ai --approve mem_3 --json`
  fire(find(wideMem, "t3-dossier-confirm"), "on_click", {}, cx);
  await cx.flush();
  assert.ok(env.execs.some(([cmd, a]) => cmd === "proj" && a[0] === "memory" && a[1] === "ai" && a.includes("--approve") && a.includes("mem_3")), "Approve runs proj memory --approve --json");

  // Select Keep existing -> Confirm -> runs real `proj memory ai --reject mem_3 --reason ... --json`
  fire(find(panel.render(cx), "t3-dossier-choice-existing"), "on_click", {}, cx);
  fire(find(panel.render(cx), "t3-dossier-confirm"), "on_click", {}, cx);
  await cx.flush();
  assert.ok(env.execs.some(([cmd, a]) => cmd === "proj" && a[0] === "memory" && a[1] === "ai" && a.includes("--reject") && a.includes("mem_3") && a.includes("--reason")), "Reject runs proj memory --reject --reason --json");

  // Select Ask Lead -> Confirm -> sends prompt to live Lead terminal via `hc send t28c ...`
  fire(find(panel.render(cx), "t3-dossier-choice-lead"), "on_click", {}, cx);
  fire(find(panel.render(cx), "t3-dossier-confirm"), "on_click", {}, cx);
  await cx.flush();
  assert.ok(env.execs.some(([cmd, a]) => cmd === "hc" && a[0] === "send" && a[1] === "t28c"), "Ask Lead sends prompt to live Lead terminal via hc send");
  assert.ok(find(panel.render(cx), "t3-dossier-feedback-mem_3-lead"), "Ask Lead shows feedback banner");

  // Wide Agents: the list keeps its place and the picked task reads beside it; narrow still opens the floating inspector.
  panel.setTab("agents");
  const wideAgents = panel.render(cx);
  assert.ok(find(wideAgents, "t3-agents-split"), "wide Agents renders list + preview");
  assert.ok(find(wideAgents, "t3-agent-preview-tsk_lead_1"), "first shown task previews by default");
  const overlaysBefore = env.overlays.length;
  fire(find(wideAgents, "t3-agent-tsk_w2"), "on_click", {}, cx);
  assert.equal(env.overlays.length, overlaysBefore, "wide row click selects instead of opening an overlay");
  assert.ok(find(panel.render(cx), "t3-agent-preview-tsk_w2"), "clicked task shows in the preview pane");

  // Agents controls: one search row with a filter popover; rows stay calm and the preview carries the tucked metadata.
  {
    const svgs = (node, out = []) => { if (node && typeof node === "object") { if (node.kind === "svg") out.push(node.source); (node.items ?? []).forEach((c) => svgs(c, out)); } return out; };
    let tree = panel.render(cx);
    assert.ok(find(tree, "t3-agent-filter-popover") && find(tree, "t3-agent-filter-btn"), "Agents filter is one popover trigger");
    assert.ok(svgs(find(tree, "t3-agent-filter-btn")).some((s) => s.endsWith("list-filter.svg")), "trigger shows list-filter icon");
    for (const id of ["t3-af-all", "t3-af-active", "t3-af-failed", "t3-af-done", "t3-ar-all", "t3-ar-lead", "t3-ar-worker"]) assert.ok(find(tree, id), `filter menu offers ${id}`);
    assert.equal(find(tree, "t3-af-blocked"), null, "Blocked row hidden when no task is blocked");
    assert.equal(find(tree, "t3-af-reset"), null, "no Reset while filters are default");
    panel.agentFilterOpen = true;
    fire(find(tree, "t3-ar-lead"), "on_click", {}, cx);
    assert.equal(panel.agentFilter.role, "lead");
    assert.equal(panel.agentFilterOpen, false, "picking a filter closes the popover");
    tree = panel.render(cx);
    assert.ok(strings(find(tree, "t3-agent-filter-btn")).includes("Lead"), "trigger names the active filter");
    assert.equal(find(tree, "t3-agent-tsk_w1"), null, "role filter applied");
    fire(find(tree, "t3-af-reset"), "on_click", {}, cx);
    assert.deepEqual([panel.agentFilter.status, panel.agentFilter.role], ["all", "all"], "Reset filters restores defaults");

    // Load more never shows under Active: older history is all finished work.
    panel.roomHasMore = true;
    assert.ok(find(panel.render(cx), "t3-agents-more"), "Load more under All when more history exists");
    panel.agentFilter.status = "active";
    assert.equal(find(panel.render(cx), "t3-agents-more"), null, "Load more hidden under Active");
    panel.agentFilter.status = "all"; panel.roomHasMore = false;

    // Once Load more ran dry, a page-0 refresh that probes "more" (here: limit 2 of 4) keeps the button gone; Refresh rearms it.
    const limitWas = panel.roomLimit;
    panel.roomExhausted = true; panel.roomLimit = 2;
    panel.load(cx, true);
    await cx.flush();
    assert.equal(panel.roomHasMore, false, "exhausted history stays exhausted across periodic refresh");
    assert.equal(find(panel.render(cx), "t3-agents-more"), null, "Load more stays hidden after refresh");
    fire(find(panel.render(cx), "t3-project-refresh"), "on_click", {}, cx);
    await cx.flush();
    assert.equal(panel.roomExhausted, false, "manual Refresh clears exhaustion");
    assert.equal(panel.roomHasMore, true, "manual Refresh can offer Load more again");
    panel.roomLimit = limitWas;
    panel.load(cx, true);
    await cx.flush();

    // Row: card chip with kanban icon only; no harness, consolidation, resumable, learnings or artifacts.
    tree = panel.render(cx);
    const row = find(tree, "t3-agent-tsk_lead_1");
    const rowText = strings(row).join(" ");
    for (const gone of ["pending consolidation", "resumable", "learning", "artifact", " pi"]) assert.ok(!rowText.includes(gone), `row omits "${gone}"`);
    assert.equal(find(row, "t3-agent-tsk_lead_1-learn"), null);
    assert.equal(find(row, "t3-agent-tsk_lead_1-arts"), null);
    assert.ok(strings(find(row, "t3-agent-tsk_lead_1-meta")).includes("Lead · t28c live · gemini-4-neon"), "row subtitle is role, terminal, short model");
    const chip = find(row, "t3-agent-tsk_lead_1-card");
    assert.ok(svgs(chip).some((s) => s.endsWith("/kanban.svg")), "card chip carries a kanban icon");
    assert.equal(chip.style.tooltip, "Open card on Plannotator Board: Control Room UI");
    const openedCards = [], realOpenP = panel.openPlannotator;
    panel.openPlannotator = (_c, where) => openedCards.push(where);
    fire(chip, "on_click", {}, cx);
    assert.deepEqual(plain(openedCards), [{ card: "crd_01" }], "card chip opens the card on the Plannotator Board");
    assert.equal(panel.tab, "agents", "card chip no longer switches to the Cards tab");
    panel.handlePanelLink({ action: "open-card", slug: "ai", target: "crd_02" }, cx);
    assert.deepEqual(plain(openedCards.at(-1)), { card: "crd_02" }, "inspector open-card link opens on the Board");
    panel.openPlannotator = realOpenP;
    // Preview: card chip plus pending consolidation and resumable badges.
    panel.selectedAgentId = "tsk_lead_1";
    tree = panel.render(cx);
    assert.ok(svgs(find(tree, "t3-ap-card")).some((s) => s.endsWith("/kanban.svg")), "preview shows the card chip");
    assert.ok(find(tree, "t3-ap-pending") && find(tree, "t3-ap-resumable"), "preview surfaces consolidation and resumable badges");
    panel.selectedAgentId = "tsk_w2";
  }
  panel.setTab("cards");
  assert.ok(find(panel.render(cx), "t3-project-cards-columns"), "wide Cards lays its groups out as columns");
  panel.width = 380;
  assert.equal(find(panel.render(cx), "t3-project-cards-columns"), null, "narrow Cards stays one list");
  panel.setTab("agents");
  assert.equal(find(panel.render(cx), "t3-agents-split"), null, "narrow Agents has no preview pane");

  // ---- 2. Floating Agent Inspector: Overview / Report / Learnings / Artifacts / Session / Resume / Follow-up ----
  env.currentProps = { overlayView: "inspector", slug: "ai", taskId: "tsk_w2", tab: "overview", followUp: false, machine: null, overlay: "ov_ins_1" };
  const ins = new Project();
  const icx = makeCx();
  ins.init({}, icx);
  const insTree = ins.render(icx);
  assert.ok(find(insTree, "t3-ins-overview"), "Overview tab rendered");
  assert.ok(find(insTree, "t3-ins-resume"), "Resume action rendered");
  assert.equal(find(insTree, "t3-ins-peek"), null, "non-live terminal has no Peek live button");

  // Explicit Resume on resumable task
  fire(find(insTree, "t3-ins-resume"), "on_click", {}, icx);
  await icx.flush();
  assert.deepEqual(plain(env.execs.at(-1)), ["proj", ["room", "ai", "--resume", "tsk_w2", "--json"]]);

  // Switch to Session tab -> lazy bounded read-only fetch
  fire(find(ins.render(icx), "t3-ins-tab-session"), "on_click", {}, icx);
  await icx.flush();
  const sesTree = ins.render(icx);
  assert.ok(find(sesTree, "t3-ins-session"), "bounded session dialogue rendered");
  assert.ok(find(sesTree, "t3-ins-session-trunc"), "truncated warning banner rendered");

  // Switch to Follow-up drawer -> defaults to same card crd_02, hides misleading "No card", submits proj follow-up, parses nested spawn result
  fire(find(sesTree, "t3-ins-followup"), "on_click", {}, icx);
  const fuOpenTree = ins.render(icx);
  assert.equal(find(fuOpenTree, "t3-fu-mode-none"), null, "No card mode hidden when parent has a card (proj follow-up inherits parent card)");
  // Switching to New card title with empty title keeps submit blocked
  fire(find(fuOpenTree, "t3-fu-mode-new"), "on_click", {}, icx);
  ins.insFollowUp.taskInput.set_value("Re-verify tag edge case");
  assert.equal(find(ins.render(icx), "t3-fu-submit").handlers?.on_click, undefined, "new card mode without title disables submit");
  fire(find(ins.render(icx), "t3-fu-mode-same"), "on_click", {}, icx);
  fire(find(ins.render(icx), "t3-fu-submit"), "on_click", {}, icx);
  await icx.flush();
  assert.deepEqual(plain(env.execs.at(-1)), [
    "proj",
    ["follow-up", "ai", "--from", "tsk_w2", "--task", "Re-verify tag edge case", "--card", "crd_02", "--json"],
  ]);
  const fuDoneTree = ins.render(icx);
  assert.ok(find(fuDoneTree, "t3-fu-peek"), "nested spawn.terminal renders Peek button");
  assert.ok(find(fuDoneTree, "t3-fu-inspect"), "nested spawn.taskId renders Inspect button");

  // Stale-task guard during in-flight Resume: switching task discards late Resume response
  let releaseResume;
  env.resumeResponse = () => new Promise((resolve) => { releaseResume = resolve; });
  fire(find(ins.render(icx), "t3-ins-resume"), "on_click", {}, icx);
  await new Promise((r) => setImmediate(r));
  assert.equal(ins.insResume.busy, true);
  // Switch inspector to parent task tsk_lead_1 before resume resolves
  fire(find(ins.render(icx), "t3-ins-tab-overview"), "on_click", {}, icx);
  fire(find(ins.render(icx), "t3-ins-parent"), "on_click", {}, icx);
  assert.equal(ins.insTaskId, "tsk_lead_1");
  releaseResume({ code: 0, stdout: JSON.stringify({ project: "ai", taskId: "tsk_w2", terminal: "t_stale", status: "ok" }), stderr: "" });
  await icx.flush();
  assert.equal(ins.insResume.terminal, "", "stale resume response from prior task never leaks onto switched task");
  env.resumeResponse = null;

  // Lead CLI inspector: expired session error + same Resume & Follow-up affordances + live Peek
  env.currentProps = { overlayView: "inspector", slug: "ai", taskId: "tsk_lead_1", tab: "session", followUp: false, machine: null, overlay: "ov_ins_lead" };
  const leadIns = new Project();
  const lcx = makeCx();
  leadIns.init({}, lcx);
  await lcx.flush();
  const leadTree = leadIns.render(lcx);
  assert.ok(find(leadTree, "t3-ins-peek"), "live Lead terminal shows Peek live");
  assert.ok(find(leadTree, "t3-ins-focus"), "live Lead terminal shows Focus");
  assert.ok(find(leadTree, "t3-ins-session-err"), "expired session shows honest error state");
  assert.ok(strings(find(leadTree, "t3-ins-session-err")).includes("Session expired"));

  // No-session task: never calls --session automatically, Resume disabled
  const execCountBefore = env.execs.length;
  env.currentProps = { overlayView: "inspector", slug: "ai", taskId: "tsk_w3", tab: "session", followUp: false, machine: null, overlay: "ov_ins_noses" };
  const noSesIns = new Project();
  const ncx = makeCx();
  noSesIns.init({}, ncx);
  await ncx.flush();
  assert.equal(env.execs.length, execCountBefore, "no-session task does not auto-invoke --session");
  assert.ok(find(noSesIns.render(ncx), "t3-ins-session-none"), "shows honest No session attached state");

  // ---- 3. Consolidator Floating Inspector: Changes, Pending, Manual Run ----
  env.currentProps = { overlayView: "consolidator", slug: "ai", machine: null, overlay: "ov_con_1" };
  const con = new Project();
  const ccx = makeCx();
  con.init({}, ccx);
  const conTree = con.render(ccx);
  assert.ok(find(conTree, "t3-con-change-0"), "Consolidator changes rendered");
  fire(find(conTree, "t3-con-run"), "on_click", {}, ccx);
  await ccx.flush();
  assert.deepEqual(plain(env.execs.at(-1)), ["proj", ["memory", "ai", "--consolidate", "--json"]]);

  // ---- 4. Stale / Offline resilience & Legacy proj fallback ----
  env.currentProps = {};
  env.roomResponse = () => ({ code: -1, stdout: "", stderr: "Error: timed out" });
  panel.load(cx, true);
  await cx.flush();
  assert.equal(panel.room.available, true, "keeps last good room snapshot on transient offline error");
  assert.ok(panel.roomStaleError, "records honest stale error banner");

  // Fresh panel against legacy proj (unknown command "room")
  env.roomResponse = () => ({ code: 2, stdout: "", stderr: 'Error [USAGE]: unknown command "room"' });
  const legacyPanel = new Project();
  const lgcx = makeCx();
  legacyPanel.init({}, lgcx);
  legacyPanel.look(lgcx);
  await lgcx.flush();
  assert.equal(legacyPanel.room.legacy, true);
  assert.ok(find(legacyPanel.render(lgcx), "t3-project-card-crd_01"), "Cards tab keeps working on legacy proj");
  legacyPanel.setTab("agents");
  const legacyAgentsTree = legacyPanel.render(lgcx);
  assert.ok(find(legacyAgentsTree, "t3-agents-unavail"), "Agents tab shows honest legacy state");
  assert.ok(find(legacyAgentsTree, "t3-legacy-term-0"), "Legacy fallback lists live terminals only, no fake tasks");

  // Cross-project isolation on fresh panel
  env.roomResponse = () => ({ code: 0, stdout: JSON.stringify({ ...ROOM_FIXTURE, slug: "other-project" }), stderr: "" });
  const isoPanel = new Project();
  const icx2 = makeCx();
  isoPanel.init({}, icx2);
  isoPanel.look(icx2);
  await icx2.flush();
  assert.equal(isoPanel.room.available, false, "cross-project room payload rejected fail-closed");
  assert.equal(isoPanel.room.agents.length, 0);

  // ---- 5. Click propagation stop on nested icon buttons & scoped overlay links on project switch ----
  env.roomResponse = () => ({ code: 0, stdout: JSON.stringify(ROOM_FIXTURE), stderr: "" });
  const propPanel = new Project();
  const pcx = makeCx();
  let stopped = 0;
  pcx.stop_propagation = () => { stopped++; };
  propPanel.init({}, pcx);
  propPanel.look(pcx);
  await pcx.flush();
  const leadTree2 = propPanel.render(pcx);
  assert.equal(find(leadTree2, "t3-project-lead-peek"), null, "the header carries no peek icon; Peek lives in the Lead inspector the pill opens");
  fire(find(leadTree2, "t3-project-card-crd_01-board"), "on_click", {}, pcx);
  assert.ok(stopped >= 1, "a row's nested icon button stops click propagation so it does not also trigger the row");

  // Scoped overlay link from another project refuses to mutate the active project
  propPanel.agentQueryInput.set_value("stale-query");
  propPanel.handlePanelLink({ action: "focus-card", slug: "other-proj", target: "crd_99" }, pcx);
  assert.equal(propPanel.highlightCard, "", "overlay link from another project does not mutate active project");
  propPanel.handlePanelLink({ action: "focus-agents-card", slug: "ai", target: "crd_01" }, pcx);
  assert.equal(propPanel.tab, "agents");
  assert.equal(propPanel.agentQueryInput.value(), "", "cross-link clears stale search query");

  // focus-memory-card routes to Needs you when the card has conflicts, else Knowledge
  propPanel.handlePanelLink({ action: "focus-memory-card", slug: "ai", target: "crd_02" }, pcx);
  assert.equal(propPanel.tab, "memory");
  assert.equal(propPanel.memSubTab, "needs", "conflict card jumps straight to Needs you sub-tab");
  propPanel.handlePanelLink({ action: "focus-memory-card", slug: "ai", target: "crd_01" }, pcx);
  assert.equal(propPanel.memSubTab, "knowledge", "non-conflict card jumps to Knowledge sub-tab");

  // Highlight from Memory/Agents: an open card is tinted in place; a closed one says so and still opens on the Board.
  const opened = [];
  const realOpen = propPanel.openPlannotator;
  propPanel.openPlannotator = (_cx, where) => opened.push(where);
  propPanel.width = 380;
  propPanel.highlightCard = "crd_02";
  propPanel.setTab("cards");
  let hl = propPanel.render(pcx);
  assert.ok(strings(find(hl, "t3-project-card-focus-bar")).includes("Highlighted: Pilot inspect-session"), "open highlight names the card");
  assert.ok(find(hl, "t3-project-card-focus-board") && find(hl, "t3-project-card-focus-clear"), "open highlight offers Open on Board and Clear");
  assert.equal(find(hl, "t3-project-card-crd_02").style.border_color, "#5e9eff66", "highlighted row carries the accent border");
  assert.equal(find(hl, "t3-project-card-crd_01").style.border_color, undefined, "other rows stay plain");
  propPanel.highlightCard = "crd_01MA4KKATEJNXYQQBEYX5JVRNT";
  hl = propPanel.render(pcx);
  assert.ok(strings(find(hl, "t3-project-card-focus-bar")).includes("crd_01MA4KKATEJNXYQQBEYX5JVRNT is closed (not in open cards)"), "closed highlight says it isn't open");
  fire(find(hl, "t3-project-card-focus-board"), "on_click", {}, pcx);
  assert.deepEqual(plain(opened), [{ card: "crd_01MA4KKATEJNXYQQBEYX5JVRNT" }], "Open on Board opens the closed card");
  fire(find(hl, "t3-project-card-focus-clear"), "on_click", {}, pcx);
  assert.equal(propPanel.highlightCard, "", "Clear drops the highlight");
  assert.equal(find(propPanel.render(pcx), "t3-project-card-focus-bar"), null, "no focus bar once cleared");
  propPanel.openPlannotator = realOpen;

  // Narrow-width (360px) layout omits inline cost suffix in Consolidator strip and keeps all controls intact
  propPanel.width = 360;
  propPanel.setTab("cards");
  const narrowCards = propPanel.render(pcx);
  assert.ok(!strings(find(narrowCards, "t3-project-consolidator-bar")).join(" ").includes("$0.012"), "narrow Consolidator strip omits inline cost suffix");
  propPanel.setTab("agents");
  const narrowAgents = propPanel.render(pcx);
  assert.ok(find(narrowAgents, "t3-af-all") && find(narrowAgents, "t3-ar-lead"), "narrow Agents tab offers status and role filters in its popover");

  // ---- Commit evidence: the repo is found among proj's folders, and Review opens the commit in Plannotator for the Lead ----
  {
    const denv = { runs: [], execs: [], notes: [], herdr: null };
    denv.herdr = {
      ...env.herdr,
      appHome: () => "/app",
      notify: (n) => denv.notes.push(n),
      exec: async (cmd, args, opts = {}) => {
        denv.execs.push([cmd, args, opts.cwd ?? ""]);
        if (cmd === "git") return opts.cwd === "/t/herdr/inbox" && args.at(-1) === "200457a"
          ? { code: 0, stdout: "200457a feat(keys): overlay close\nAuthor: Avery (1h ago)\n", stderr: "" }
          : { code: 128, stdout: "", stderr: "fatal: bad object" };
        if (cmd === "node") return { code: 0, stdout: JSON.stringify({ ok: true, id: "s1", url: "http://127.0.0.1:5151/", stateFile: "/app/s1.json" }), stderr: "" };
        return { code: 0, stdout: "", stderr: "" };
      },
    };
    const D = loadMod(denv, "./dossier.js");
    const R = loadMod(denv, "./room-model.js");
    const entry = { id: "mem_c", category: "decision", text: "Overlay closes on cmd-w.", state: "current", createdAt: "2026-12-18T10:00:00Z",
      sourceIds: ["commit:herdr-inbox@200457a", "commit:nowhere@abcdef1"] };
    const project = { slug: "ai", name: "Agent Infra", dir: "/h/.projects/ai", folders: ["/t/agents2", "/t/herdr"], board: { cards: [] }, lead: { terminal: "t28c", status: "running" } };
    const room = { agents: [{ taskId: "tsk_l", role: "lead", status: "running", terminal: "t28c", startedAt: "2026-12-18T09:00:00Z" }], memory: [entry] };
    const [hit, miss] = R.parseMemorySources(entry, room, project).filter((s) => s.kind === "commit");
    const state = D.createDossierState(), view = { hot: null }, dcx = makeCx();
    const draw = () => D.renderMemoryDossier({ view, t: THEME, cx: dcx, slug: "ai", machine: null, project, room, liveTerms: [{ address: "t28c" }], entry, state });

    assert.ok(find(draw(), `t3-dossier-src-review-${hit.id}`), "a commit row offers Review in Plannotator before its chevron");
    fire(find(draw(), `t3-dossier-src-${hit.id}`), "on_click", {}, dcx);
    await dcx.flush();
    assert.equal(denv.execs.find(([c]) => c === "git")[2], "/t/herdr/inbox", "herdr-inbox is looked up in herdr/inbox first, not the project folder");
    const info = state.commitCache.get(hit.target);
    assert.equal(info.found, true); assert.equal(info.cwd, "/t/herdr/inbox"); assert.equal(info.subject, "feat(keys): overlay close");
    assert.ok(strings(find(draw(), `t3-dossier-src-detail-${hit.id}`)).join(" ").includes("Author: Avery"), "summary shows the commit");

    fire(find(draw(), `t3-dossier-src-review-btn-${hit.id}`), "on_click", {}, dcx);
    assert.equal(state.reviewBusy, hit.id);
    assert.ok(strings(find(draw(), `t3-dossier-src-review-btn-${hit.id}`)).includes("Opening…"), "busy while Plannotator starts");
    await dcx.flush();
    const start = denv.execs.find(([c]) => c === "node")[1];
    assert.ok(start[0].endsWith("/app/mods/t3-project/fb/plannotator-session.mjs") && start[1] === "start");
    const arg = (k) => start[start.indexOf(k) + 1];
    assert.equal(arg("--mode"), "review"); assert.equal(arg("--commit"), "200457a"); assert.equal(arg("--cwd"), "/t/herdr/inbox");
    assert.equal(arg("--terminal"), "t28c", "review comments go to the Lead");
    assert.equal(arg("--title"), "herdr-inbox@200457a · feat(keys): overlay close");
    assert.ok(!start.includes("--target") && !start.includes("--machine"), "a local review names no target or machine");
    assert.ok(denv.execs.some(([c, a]) => c === "/usr/bin/open" && a.includes("http://127.0.0.1:5151/")), "the review opens in the browser");
    assert.equal(state.reviewBusy, "");

    // A commit in none of the project's repos: every candidate probed, said plainly, and Review is off.
    state.selectedSourceId = "";
    fire(find(draw(), `t3-dossier-src-${miss.id}`), "on_click", {}, dcx);
    await dcx.flush();
    const missInfo = state.commitCache.get(miss.target);
    assert.equal(missInfo.found, false);
    assert.ok(missInfo.text.endsWith("Local git object not found in Agent Infra repos."));
    assert.equal(find(draw(), `t3-dossier-src-review-btn-${miss.id}`).handlers?.on_click, undefined, "Review is off for a commit not found");
    const nodeCalls = denv.execs.filter(([c]) => c === "node").length;
    fire(find(draw(), `t3-dossier-src-review-${miss.id}`), "on_click", {}, dcx);
    await dcx.flush();
    assert.equal(denv.execs.filter(([c]) => c === "node").length, nodeCalls, "no session for a missing commit");
    assert.equal(denv.notes.at(-1)?.title, "Commit not found");
  }

  console.log("ok: t3-project Control Room UI, floating Agent & Consolidator inspectors, session states, follow-up/resume/consolidate actions, legacy fallback and cross-project isolation verified");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
