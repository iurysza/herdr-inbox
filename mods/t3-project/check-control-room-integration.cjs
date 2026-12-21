// Cross-repo integration check: real t3-project UI (main.js + inspector.js + room-model.js + model.js)
// driven against a temporary `proj` binary built from the control-room-integrate worktree AND the real
// Pilot `pilot-sessions-native` binary, using only isolated synthetic projects & stub hc/herdr-app/plannotator.
// Zero live config, zero live projects, zero network, zero model calls, zero live Herdr/Pilot state.
const assert = require("node:assert/strict");
const { execFile, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { elements, find, strings, fire } = require("../../shared/check-kit.js");

const dir = __dirname;
const repoRoot = path.resolve(dir, "../..");

const PROJ_SRC = process.env.CONTROL_ROOM_PROJ_DIR || "/Users/iurysouza/dev/worktrees/proj/control-room-integrate";
const PILOT_BIN = process.env.CONTROL_ROOM_PILOT_BIN || "/Users/iurysouza/dev/worktrees/pilot/control-room/bin/pilot-sessions-native";

if (!fs.existsSync(path.join(PROJ_SRC, "cmd/proj/main.go")) || !fs.existsSync(PILOT_BIN)) {
  console.log(`skip: cross-repo integration check skipped (proj=${PROJ_SRC}, pilot=${PILOT_BIN} not both present)`);
  process.exit(0);
}

// Minimal ESM-to-CJS loader matching check-ui.cjs so real main.js + inspector.js run under render-guard.cjs.
function loadMod(env) {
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
      TextView: { markdown: (id, text) => el("markdown", text).id(id) },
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
          constructor(opts = {}) {
            this.adapter = opts.adapter ?? {};
            this.listFocus = { focus() {}, is_focused: () => true };
            this.opened = [];
            this.roots = [];
            this.rows = [];
            this.state = { preview: null, sel: null, query: "" };
          }
          _find(id, list = this.roots) {
            for (const n of list ?? []) {
              if (n.id === id) return n;
              if (n.children?.length) {
                const hit = this._find(id, n.children);
                if (hit) return hit;
              }
            }
            return null;
          }
          setRoots(r) { this.roots = r ?? []; }
          isExpanded() { return Boolean(this.state.preview?.expanded); }
          isPreviewOpen() { return Boolean(this.state.preview); }
          previewNode() { return this.state.preview ? this._find(this.state.preview.id) : null; }
          selectedNode() { return this.state.sel ? this._find(this.state.sel) : null; }
          closePreview(cx) { this.state.preview = null; this.adapter.onClosePreview?.(cx); }
          openPreview(id, _cx, opts = {}) {
            const key = typeof id === "string" ? id : id?.id;
            this.opened.push(key);
            env.openedPreviews.push(key);
            this.state.preview = { id: key, expanded: Boolean(opts.expanded), mode: opts.mode ?? "preview" };
          }
          focusList() {}
          release() {}
          key() { return false; }
          renderFilterBar() { return el("div"); }
          renderTree() { return el("div"); }
          renderEmpty() { return el("div"); }
          renderActionBar() { return el("div"); }
          renderPreviewPane(_t, node, preview, cx) {
            const custom = this.adapter.renderPreview?.(node, { preview }, THEME, cx);
            if (custom) return custom;
            return el("div").id("t3-fb-preview-stub").child(node?.name ?? "");
          }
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
    const exportedFns = [];
    code = code
      .replace(/import\s+default\s+(\w+)\s+from\s+["']([^"']+)["'];?/g, 'const $1 = __req("$2").default;')
      .replace(/import\s+\{([\s\S]*?)\}\s+from\s+["']([^"']+)["'];?/g, (_, names, mod) => {
        const mapped = names.split(",").map((s) => s.trim()).filter(Boolean).map((s) => s.replace(/\s+as\s+/, ": ")).join(", ");
        return `const { ${mapped} } = __req("${mod}");`;
      })
      .replace(/export\s+default\s+class\s+(\w+)/g, "class $1")
      .replace(/export\s+(async\s+)?function\s+(\w+)/g, (_, a, name) => { exportedFns.push(name); return `${a || ""}function ${name}`; })
      .replace(/export\s+const\s+(\w+)/g, "const $1 = exports.$1")
      .replace(/export\s+\{([^}]+)\};?/g, (_, names) =>
        names.split(",").map((s) => s.trim()).filter(Boolean).map((n) => `exports.${n} = ${n};`).join("\n"),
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

  return resolve("./main.js").default;
}

const THEME = {
  background: "#17191d", popover: "#1d2026", chrome: "#111315", foreground: "#eeeeee",
  muted: "#aaaaaa", dim: "#777777", border: "#2a2e38", input: "#232730",
  accent: "#5e9eff", working: "#5e9eff", solid: "#eeeeee", solid_foreground: "#111111", raised: "#252932",
};

function makeCx(waitExecs) {
  const cx = {
    focus_handle: () => ({ focus() {}, is_focused: () => true }),
    timer: { every: () => {} },
    spawn: (fn) => { Promise.resolve().then(() => fn(cx)); },
    notify: () => {},
    stop_propagation: () => {},
    write_to_clipboard: (text) => { cx.copied = text; },
    copied: "",
    drain: async () => {
      for (let i = 0; i < 16; i++) {
        await waitExecs();
        await new Promise((r) => setImmediate(r));
      }
    },
  };
  return cx;
}

function collectSvgPaths(node, out = new Set()) {
  if (!node || typeof node !== "object") return out;
  if (node.kind === "svg" && typeof node.source === "string") out.add(node.source);
  for (const ch of node.items ?? []) collectSvgPaths(ch, out);
  return out;
}

function writeExecutable(filePath, content) {
  fs.writeFileSync(filePath, content, { mode: 0o755 });
}

function setupIsolatedStubs(tmpDir, stateFile, alphaDir, betaDir) {
  const binDir = path.join(tmpDir, "bin");
  fs.mkdirSync(binDir, { recursive: true });
  const nodeBin = process.execPath;

  // Deterministic isolated `hc` stub backed by a temp JSON file (never touches live Herdr core).
  writeExecutable(path.join(binDir, "hc"), `#!${nodeBin}
const fs = require("node:fs");
const stateFile = ${JSON.stringify(stateFile)};
const read = () => JSON.parse(fs.readFileSync(stateFile, "utf8"));
const write = (s) => fs.writeFileSync(stateFile, JSON.stringify(s, null, 2));
const args = process.argv.slice(2);
const cmd = args[0];

if (cmd === "ls") {
  const s = read();
  let list = s.terminals;
  const li = args.indexOf("--label");
  if (li >= 0 && args[li + 1]) {
    const [k, ...rest] = args[li + 1].split("=");
    const v = rest.join("=");
    list = list.filter((t) => (t.labels || {})[k] === v);
  }
  console.log(JSON.stringify({ terminals: list }));
  process.exit(0);
}
if (cmd === "get") {
  const addr = args[1];
  const s = read();
  const t = s.terminals.find((x) => x.address === addr);
  if (!t) { console.error("terminal not found: " + addr); process.exit(1); }
  console.log(JSON.stringify({
    ...t,
    status: { app: t.app || "pi", state: t.statusState || "working", reason: "" },
    foreground: { argv: [t.app || "pi"] },
    first_message: { sent: true, reason: "" },
    turn: 1,
    created_ms: t.created_ms || 1734520000000,
  }));
  process.exit(0);
}
if (cmd === "run") {
  const s = read();
  const addr = "t" + (s.nextTerm++);
  const labels = {};
  let parent = "", name = "", cwd = "";
  for (let i = 1; i < args.length; i++) {
    if (args[i] === "--") break;
    if (args[i] === "--parent") parent = args[++i] || "";
    else if (args[i] === "--name") name = args[++i] || "";
    else if (args[i] === "--cwd") cwd = args[++i] || "";
    else if (args[i] === "--label") {
      const pair = args[++i] || "";
      const eq = pair.indexOf("=");
      if (eq > 0) labels[pair.slice(0, eq)] = pair.slice(eq + 1);
    }
  }
  const sep = args.indexOf("--");
  const argv = sep >= 0 ? args.slice(sep + 1) : [];
  const app = argv[0] || "pi";
  s.terminals.push({
    address: addr, name: name || addr, parent, state: "live", status: "working", statusState: "working",
    app, agent: app, cwd, labels, argv, created_ms: Date.now(),
  });
  write(s);
  console.log(JSON.stringify({ address: addr }));
  process.exit(0);
}
if (cmd === "label") {
  const s = read();
  const t = s.terminals.find((x) => x.address === args[1]);
  if (t) {
    t.labels = t.labels || {};
    for (const pair of args.slice(2)) {
      const eq = pair.indexOf("=");
      if (eq > 0) t.labels[pair.slice(0, eq)] = pair.slice(eq + 1);
    }
    write(s);
  }
  process.exit(0);
}
if (cmd === "send") {
  const s = read();
  s.sent = s.sent || [];
  s.sent.push({ terminal: args[1], text: args[2] || "" });
  write(s);
  process.exit(0);
}
console.error("unsupported fake hc command: " + args.join(" "));
process.exit(1);
`);

  // Deterministic isolated `herdr-app` stub (never touches live Herdr app).
  writeExecutable(path.join(binDir, "herdr-app"), `#!${nodeBin}
const fs = require("node:fs");
const stateFile = ${JSON.stringify(stateFile)};
const read = () => JSON.parse(fs.readFileSync(stateFile, "utf8"));
const write = (s) => fs.writeFileSync(stateFile, JSON.stringify(s, null, 2));
const args = process.argv.slice(2);

if (args[0] === "ls") {
  console.log(JSON.stringify({ spaces: read().spaces }));
  process.exit(0);
}
if (args[0] === "do" && (args[1] === "tab.new" || args[1] === "space.new")) {
  const s = read();
  const addr = "t" + (s.nextTerm++);
  let name = "Tab", folder = "", space = s.spaces[0]?.id || "sp_alpha", argv = ["pi"];
  for (let i = 2; i < args.length; i++) {
    if (args[i] === "--name" || args[i] === "--tab") name = args[++i] || name;
    else if (args[i] === "--folder") folder = args[++i] || folder;
    else if (args[i] === "--space") space = args[++i] || space;
    else if (args[i] === "--argv") { try { argv = JSON.parse(args[++i] || "[]"); } catch {} }
  }
  const app = argv[0] || "pi";
  s.terminals.push({
    address: addr, name, parent: "", state: "live", status: "working", statusState: "working",
    app, agent: app, cwd: folder, labels: {}, argv, created_ms: Date.now(),
  });
  const sp = s.spaces.find((x) => x.id === space) || s.spaces[0];
  if (sp) {
    sp.tabs = sp.tabs || [];
    sp.tabs.push({ id: "tab_" + addr, name, active: true, terminals: [{ terminal: addr, pane: "p_" + addr, status: "working", app }] });
  }
  write(s);
  console.log(JSON.stringify({ space, tab: "tab_" + addr, terminal: addr }));
  process.exit(0);
}
console.log(JSON.stringify({ ok: true }));
`);

  // Deterministic isolated `plannotator` stub (never touches live Plannotator).
  writeExecutable(path.join(binDir, "plannotator"), `#!${nodeBin}
const args = process.argv.slice(2);
const alphaDir = ${JSON.stringify(alphaDir)};
const betaDir = ${JSON.stringify(betaDir)};
if (args[0] === "card" && args[1] === "list") {
  const pi = args.indexOf("--project");
  const projPath = pi >= 0 ? args[pi + 1] : "";
  if (projPath === alphaDir) {
    console.log(JSON.stringify({ cards: [
      { id: "crd_alpha_1", title: "Control Room Integration", column: "in_progress", say: "Validating live seam", updated_at: "2026-12-18T11:30:00Z" },
      { id: "crd_alpha_2", title: "Pilot Session Adapter", column: "in_review", you: "Confirm redaction bounds", updated_at: "2026-12-18T10:00:00Z" },
    ] }));
    process.exit(0);
  }
  if (projPath === betaDir) {
    console.log(JSON.stringify({ cards: [
      { id: "crd_beta_1", title: "Beta Isolated Card", column: "todo", say: "Waiting on spec", updated_at: "2026-12-18T09:00:00Z" },
    ] }));
    process.exit(0);
  }
  console.log(JSON.stringify({ cards: [] }));
  process.exit(0);
}
if (args[0] === "card" && args[1] === "create") {
  console.log(JSON.stringify({ card: { id: "crd_created_1", title: args[2] || "New Card", column: "in_progress" } }));
  process.exit(0);
}
if (args[0] === "card" && args[1] === "update") {
  console.log(JSON.stringify({ ok: true }));
  process.exit(0);
}
if (args[0] === "inbox" && args[1] === "projects") {
  console.log(JSON.stringify({ projects: [
    { id: "prj_alpha", root: alphaDir },
    { id: "prj_beta", root: betaDir },
  ] }));
  process.exit(0);
}
console.log(JSON.stringify({ ok: true }));
`);

  // Dummy harness executables so exec.LookPath succeeds if needed (never executed live; stub hc records argv only).
  for (const h of ["pi", "agy", "claude"]) {
    writeExecutable(path.join(binDir, h), "#!/bin/sh\nexit 0\n");
  }

  return binDir;
}

function seedProject({ projRoot, slug, name, workDir, tasks, memory, consolidator }) {
  const pDir = path.join(projRoot, slug);
  fs.mkdirSync(path.join(pDir, ".runtime"), { recursive: true });
  fs.mkdirSync(path.join(pDir, "artifacts", "reports"), { recursive: true });
  fs.mkdirSync(workDir, { recursive: true });

  fs.writeFileSync(path.join(pDir, "project.json"), JSON.stringify({
    schemaVersion: 1,
    slug,
    name,
    summary: `Synthetic project ${slug} for Control Room integration tests.`,
    folders: [{ path: workDir, role: "primary", git: false }],
    onboarding: "ONBOARDING.md",
    state: "STATE.md",
    memory: "MEMORY.md",
    lead: { harness: "pi", model: "agy/gemini-4-neon" },
    workerDefaults: { harness: "pi", model: "agy/gemini-4-neon" },
    herdr: { spaceName: name, workerMode: "subagent", defaultWorktree: false },
    plannotator: { projectPath: pDir },
    knowledge: [],
  }, null, 2));
  fs.writeFileSync(path.join(pDir, "ONBOARDING.md"), `# ${name}\nSynthetic onboarding.\n`);
  fs.writeFileSync(path.join(pDir, "STATE.md"), `# ${name} state\nSynthetic state.\n`);
  fs.writeFileSync(path.join(pDir, "MEMORY.md"), `# ${name} memory\nSynthetic memory.\n`);
  fs.writeFileSync(path.join(pDir, "artifacts", "reports", "audit.md"), `# Audit\nSynthetic artifact for ${slug}.\n`);
  fs.writeFileSync(path.join(pDir, ".runtime", "tasks.jsonl"), tasks.map((t) => JSON.stringify(t)).join("\n") + "\n");
  if (memory.length) {
    fs.writeFileSync(path.join(pDir, ".runtime", "memory.jsonl"), memory.map((m) => JSON.stringify(m)).join("\n") + "\n");
  }
  if (consolidator) {
    fs.writeFileSync(path.join(pDir, ".runtime", "consolidator-state.json"), JSON.stringify(consolidator, null, 2));
  }
  return pDir;
}

(async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "herdr-t3-cr-int-"));
  try {
    const fakeHome = path.join(tmpDir, "home");
    const projRoot = path.join(fakeHome, ".projects");
    const xdgCache = path.join(tmpDir, "xdg-cache");
    const xdgState = path.join(tmpDir, "xdg-state");
    const workAlpha = path.join(tmpDir, "work", "alpha");
    const workBeta = path.join(tmpDir, "work", "beta");
    for (const d of [fakeHome, projRoot, xdgCache, xdgState, workAlpha, workBeta]) fs.mkdirSync(d, { recursive: true });

    const alphaDir = path.join(projRoot, "alpha");
    const betaDir = path.join(projRoot, "beta");
    const stateFile = path.join(tmpDir, "fake-herdr.json");
    const binDir = setupIsolatedStubs(tmpDir, stateFile, alphaDir, betaDir);

    // 1. Build temporary `proj` binary from control-room-integrate worktree (unset GOROOT so Homebrew Go matches).
    const projBin = path.join(binDir, "proj");
    const buildEnv = { ...process.env };
    delete buildEnv.GOROOT;
    execFileSync("go", ["-C", PROJ_SRC, "build", "-o", projBin, "./cmd/proj"], { env: buildEnv, stdio: "pipe" });

    // 2. Seed synthetic transcripts and index them with the REAL `pilot-sessions-native` binary into isolated XDG_CACHE_HOME.
    const piDir = path.join(fakeHome, ".pi", "agent", "sessions", "--work-alpha--");
    fs.mkdirSync(piDir, { recursive: true });
    const piW2File = path.join(piDir, "2026-12-18T10-00-00-000Z_pi-alpha-w2.jsonl");
    fs.writeFileSync(piW2File, [
      JSON.stringify({ type: "session", id: "pi-alpha-w2", cwd: workAlpha, timestamp: "2026-12-18T10:00:00.000Z" }),
      JSON.stringify({ type: "message", timestamp: "2026-12-18T10:00:01.000Z", message: { role: "user", content: "Verify Pilot inspect-session with secret ghp_1234567890abcdefghij1234567890" } }),
      JSON.stringify({
        type: "message",
        timestamp: "2026-12-18T10:00:02.000Z",
        message: {
          role: "assistant",
          content: [
            { type: "thinking", thinking: "PRIVATE_CHAIN_OF_THOUGHT" },
            { type: "toolCall", name: "bash", arguments: { cmd: "env" } },
            { type: "text", text: "<thinking>INLINE_HIDDEN</thinking>Verified tag isolation. Authorization: Bearer TopSecretToken9876543210." },
          ],
        },
      }),
      JSON.stringify({ type: "message", timestamp: "2026-12-18T10:00:03.000Z", message: { role: "toolResult", content: "RAW_TOOL_RESULT_LEAK" } }),
    ].join("\n") + "\n");

    const piExpFile = path.join(piDir, "2026-12-18T09-00-00-000Z_pi-alpha-exp.jsonl");
    fs.writeFileSync(piExpFile, [
      JSON.stringify({ type: "session", id: "pi-alpha-exp", cwd: workAlpha, timestamp: "2026-12-18T09:00:00.000Z" }),
      JSON.stringify({ type: "message", timestamp: "2026-12-18T09:00:01.000Z", message: { role: "user", content: "Check expired session dialogue" } }),
      JSON.stringify({ type: "message", timestamp: "2026-12-18T09:00:02.000Z", message: { role: "assistant", content: [{ type: "text", text: "Dialogue remains readable after file deletion." }] } }),
    ].join("\n") + "\n");

    const claudeDir = path.join(fakeHome, ".claude", "projects", "-work-beta");
    fs.mkdirSync(claudeDir, { recursive: true });
    const claudeBetaFile = path.join(claudeDir, "claude-beta-1.jsonl");
    fs.writeFileSync(claudeBetaFile, [
      JSON.stringify({ type: "user", cwd: workBeta, timestamp: "2026-12-18T10:05:00.000Z", message: { content: "BETA_CONFIDENTIAL_SECRET_PROMPT" } }),
      JSON.stringify({ type: "assistant", timestamp: "2026-12-18T10:05:01.000Z", message: { model: "claude-opus", content: [{ type: "text", text: "Beta secret response." }] } }),
    ].join("\n") + "\n");

    const pilotDb = path.join(xdgCache, "pilot", "sessions.sqlite");
    const tagsFile = path.join(xdgState, "session-tags", "tags.jsonl");
    fs.mkdirSync(path.dirname(pilotDb), { recursive: true });
    fs.mkdirSync(path.dirname(tagsFile), { recursive: true });

    const isolatedEnv = {
      ...process.env,
      HOME: fakeHome,
      PROJ_ROOT: projRoot,
      XDG_CACHE_HOME: xdgCache,
      XDG_STATE_HOME: xdgState,
      PROJ_PILOT_INSPECT_BIN: PILOT_BIN,
      PROJ_VERIFY_WAIT_SEC: "2",
      PATH: `${binDir}:/usr/bin:/bin`,
    };
    delete isolatedEnv.GOROOT;

    execFileSync(PILOT_BIN, ["sync", "--db", pilotDb, "--home", fakeHome, "--no-hc", "--tags-file", tagsFile], { env: isolatedEnv, stdio: "pipe" });
    execFileSync(PILOT_BIN, ["tag", "--db", pilotDb, "--tags-file", tagsFile, "--agent", "pi", "--id", "pi-alpha-w2", "--tag", "project=alpha"], { env: isolatedEnv, stdio: "pipe" });
    execFileSync(PILOT_BIN, ["tag", "--db", pilotDb, "--tags-file", tagsFile, "--agent", "pi", "--id", "pi-alpha-exp", "--tag", "project=alpha"], { env: isolatedEnv, stdio: "pipe" });
    execFileSync(PILOT_BIN, ["tag", "--db", pilotDb, "--tags-file", tagsFile, "--agent", "claude", "--id", "claude-beta-1", "--tag", "project=beta"], { env: isolatedEnv, stdio: "pipe" });
    // Expire pi-alpha-exp by deleting its JSONL transcript after indexing.
    fs.unlinkSync(piExpFile);

    // 3. Seed synthetic projects: alpha (45 tasks -> 2 pages) and beta (40 tasks -> exact page 1 boundary).
    const alphaTasks = [
      { event: "lead_shift", taskId: "tsk_lead_1", title: "Alpha Lead shift #1", role: "lead", status: "running", cardId: "crd_alpha_1", harness: "pi", model: "agy/gemini-4-neon", terminal: "t28c", ts: "2026-12-18T11:55:00Z", brief: "Lead alpha integration." },
      { event: "spawn", taskId: "tsk_w1", title: "Active worker", role: "worker", status: "running", cardId: "crd_alpha_1", harness: "pi", model: "agy/gemini-4-neon", terminal: "t29a", parentTaskId: "tsk_lead_1", delegatedBy: "macbook/t28c", ts: "2026-12-18T11:50:00Z", brief: "Verify live room." },
      { event: "spawn", taskId: "tsk_w2", title: "Pilot session worker", role: "worker", status: "running", cardId: "crd_alpha_2", sessionId: "pi-alpha-w2", harness: "pi", model: "agy/gemini-4-neon", terminal: "t27z", parentTaskId: "tsk_lead_1", delegatedBy: "macbook/t28c", ts: "2026-12-18T11:40:00Z", brief: "Audit Pilot inspect-session." },
      { event: "report", taskId: "tsk_w2", role: "worker", status: "done", outcome: "done", cardId: "crd_alpha_2", terminal: "t27z", ts: "2026-12-18T11:45:00Z", originalReport: "Verbatim worker report: all Pilot tag checks passed.", artifacts: ["reports/audit.md"], learnings: [{ kind: "learned", text: "Tag verification rejects cwd-only matches." }, { kind: "decision", text: "Always use pilot-sessions-native." }] },
      { event: "spawn", taskId: "tsk_w_exp", title: "Expired session worker", role: "worker", status: "done", cardId: "crd_alpha_2", sessionId: "pi-alpha-exp", harness: "pi", model: "agy/gemini-4-neon", terminal: "t26e", parentTaskId: "tsk_lead_1", ts: "2026-12-18T11:30:00Z", originalReport: "Finished before transcript expired." },
      { event: "spawn", taskId: "tsk_w_cross", title: "Cross-project probe task", role: "worker", status: "done", cardId: "crd_alpha_2", sessionId: "claude-beta-1", harness: "claude", model: "claude-opus", terminal: "t25c", parentTaskId: "tsk_lead_1", ts: "2026-12-18T11:25:00Z" },
      { event: "spawn", taskId: "tsk_w_legacy", title: "Legacy sessionless task", role: "worker", status: "failed", cardId: "crd_alpha_2", harness: "shell", ts: "2026-12-18T11:20:00Z", originalReport: "Exited 1 on missing fixture.", learnings: [{ kind: "failed", text: "Seed sqlite fixture first." }] },
    ];
    for (let i = 1; i <= 39; i++) {
      const mm = String(i).padStart(2, "0");
      alphaTasks.push({
        event: "spawn",
        taskId: `tsk_hist_${mm}`,
        title: `Historical worker #${mm}`,
        role: "worker",
        status: "done",
        cardId: "crd_alpha_1",
        harness: "pi",
        model: "agy/gemini-4-neon",
        ts: `2026-12-17T10:${mm}:00Z`,
        originalReport: `Completed historical slice #${mm}.`,
      });
    }

    const alphaMemory = [
      { id: "mem_a1", category: "decision", text: "Never read raw session files directly.", state: "current", taskId: "tsk_w2", cardId: "crd_alpha_2", threadUrl: "http://127.0.0.1:61726/#project=prj_alpha&thread=thr_1", createdAt: "2026-12-18T11:46:00Z", sourceIds: ["tsk_w2"] },
      { id: "mem_a2", category: "implementation", text: "Pagination uses N+1 probe capped at 200.", state: "proposed", reason: "Shadow proposal from worker.", taskId: "tsk_w1", cardId: "crd_alpha_1", createdAt: "2026-12-18T11:51:00Z", sourceIds: ["tsk_w1"] },
      { id: "mem_a3", category: "decision", text: "Stale claim: resume auto-runs on click.", state: "conflict", reason: "Conflicts with explicit-resume-only human rule.", taskId: "tsk_w2", cardId: "crd_alpha_2", threadUrl: "http://127.0.0.1:61726/#project=prj_alpha&thread=thr_2", sourceUrl: "javascript:alert(1)", createdAt: "2026-12-18T11:52:00Z", sourceIds: ["tsk_w2", "mem_a1"] },
    ];

    seedProject({
      projRoot,
      slug: "alpha",
      name: "Alpha Control Room",
      workDir: workAlpha,
      tasks: alphaTasks,
      memory: alphaMemory,
      consolidator: {
        schemaVersion: 1,
        slug: "alpha",
        model: "agy/gemini-4-neon",
        status: "idle",
        lastRunAt: "2026-12-18T11:53:00Z",
        lastTaskIds: ["tsk_hist_01"],
        summary: "Proposed 1 implementation note, flagged 1 stale conflict.",
        costUsd: 0.014,
        pendingCount: 2,
      },
    });

    const betaTasks = Array.from({ length: 40 }, (_, i) => {
      const mm = String(i + 1).padStart(2, "0");
      return {
        event: "spawn",
        taskId: `tsk_beta_${mm}`,
        title: `Beta task #${mm}`,
        role: i === 0 ? "lead" : "worker",
        status: i === 0 ? "running" : "done",
        cardId: "crd_beta_1",
        harness: "pi",
        model: "agy/gemini-4-neon",
        terminal: i === 0 ? "t50b" : "",
        ts: `2026-12-18T08:${mm}:00Z`,
      };
    });
    seedProject({
      projRoot,
      slug: "beta",
      name: "Beta Project",
      workDir: workBeta,
      tasks: betaTasks,
      memory: [{ id: "mem_b1", category: "project", text: "Beta only memory.", state: "current", taskId: "tsk_beta_01", cardId: "crd_beta_1", createdAt: "2026-12-18T08:45:00Z", sourceIds: ["tsk_beta_01"] }],
      consolidator: { schemaVersion: 1, slug: "beta", model: "agy/gemini-4-neon", status: "idle", lastTaskIds: [], pendingCount: 0 },
    });

    fs.writeFileSync(stateFile, JSON.stringify({
      nextTerm: 90,
      spaces: [
        {
          id: "sp_alpha", name: "Alpha Control Room", folder: workAlpha, active: true,
          tabs: [{ id: "tab_a1", name: "Alpha", active: true, terminals: [{ terminal: "t28c", pane: "p_a0", status: "working", app: "pi" }, { terminal: "t29a", pane: "p_a1", status: "working", app: "pi" }] }],
        },
        {
          id: "sp_beta", name: "Beta Project", folder: workBeta, active: false,
          tabs: [{ id: "tab_b1", name: "Beta", active: true, terminals: [{ terminal: "t50b", pane: "p_b1", status: "working", app: "pi" }] }],
        },
      ],
      terminals: [
        { address: "t28c", name: "Alpha Lead", parent: "", state: "live", status: "working", statusState: "working", app: "pi", agent: "pi", cwd: workAlpha, labels: { project: "alpha", "project.role": "lead", "project.title": "Alpha Lead shift #1" } },
        { address: "t29a", name: "Active worker", parent: "t28c", state: "live", status: "working", statusState: "working", app: "pi", agent: "pi", cwd: workAlpha, labels: { project: "alpha", "project.role": "worker", card: "crd_alpha_1" } },
        { address: "t50b", name: "Beta Lead", parent: "", state: "live", status: "working", statusState: "working", app: "pi", agent: "pi", cwd: workBeta, labels: { project: "beta", "project.role": "lead" } },
      ],
      sent: [],
    }, null, 2));

    // Real subprocess runner bridged into fake `herdr.exec` (optional hook to test async races).
    let activeProject = "alpha";
    let execHook = null;
    const activeExecs = new Set();
    const waitExecs = async () => {
      while (activeExecs.size > 0) await Promise.allSettled([...activeExecs]);
    };
    const execRealProj = (cmd, args) => new Promise((resolve) => {
      if (cmd !== "proj") { resolve({ code: 0, stdout: "", stderr: "" }); return; }
      const runNow = () => {
        let done;
        const p = new Promise((r) => { done = r; });
        activeExecs.add(p);
        execFile(projBin, args, { env: isolatedEnv, timeout: 10000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
          activeExecs.delete(p);
          done();
          const code = err ? (typeof err.code === "number" ? err.code : 1) : 0;
          resolve({ code, stdout: String(stdout ?? ""), stderr: String(stderr ?? "") });
        });
      };
      if (execHook) execHook(args, runNow, resolve);
      else runNow();
    });

    const env = {
      runs: [],
      overlays: [],
      closedOverlays: [],
      notes: [],
      openedPreviews: [],
      currentProps: {},
      herdr: null,
    };

    env.herdr = {
      checking: () => false,
      spaces: () => activeProject === "alpha"
        ? [{ id: "sp_alpha", name: "Alpha Control Room", active: true, machine: null, folder: workAlpha, tabs: [{ id: "tab_a1" }] }]
        : [{ id: "sp_beta", name: "Beta Project", active: true, machine: null, folder: workBeta, tabs: [{ id: "tab_b1" }] }],
      panes: () => activeProject === "alpha"
        ? [{ id: "p_a1", tab: "tab_a1", cwd: workAlpha }]
        : [{ id: "p_b1", tab: "tab_b1", cwd: workBeta }],
      terminals: () => JSON.parse(fs.readFileSync(stateFile, "utf8")).terminals,
      focused: () => activeProject === "alpha"
        ? { terminal: "t29a", pane: "p_a1", cwd: workAlpha }
        : { terminal: "t50b", pane: "p_b1", cwd: workBeta },
      nextCommand: () => new Promise(() => {}),
      exec: execRealProj,
      run: (name, args) => { env.runs.push([name, args]); return null; },
      readTextFile: async (p) => fs.readFileSync(p, "utf8"),
      writeTextFile: async () => {},
      theme: () => THEME,
      settings: () => ({ zoom: 1, font_family: "monospace" }),
      home: () => fakeHome,
      notify: (n) => env.notes.push(n),
      props: () => env.currentProps,
      openOverlay: (spec) => { const id = `ov_${env.overlays.length + 1}`; env.overlays.push({ id, spec }); return id; },
      closeOverlay: (id) => { env.closedOverlays.push(id); return null; },
    };

    const Project = loadMod(env);

    // ---- 1. Real proj show + proj room pagination (45 tasks -> 40 on page 1, Load more -> 45 total, no phantom Load more) ----
    const panel = new Project();
    const cx = makeCx(waitExecs);
    panel.init({}, cx);
    panel.look(cx);
    await cx.drain();

    assert.equal(panel.project.slug, "alpha");
    assert.equal(panel.room.available, true);
    assert.equal(panel.room.agents.length, 40, "page 1 returns exactly 40 of 45 tasks via N+1 probe");
    assert.equal(panel.roomHasMore, true, "roomHasMore is true when 45 tasks exist");
    assert.equal(panel.room.consolidator.status, "idle");
    assert.equal(panel.room.consolidator.model, "agy/gemini-4-neon");
    assert.equal(panel.room.memory.length, 3);

    // Verify Cards, Agents, Context, Config render cleanly at 360px & 540px and all referenced SVGs exist.
    const seenIcons = new Set();
    for (const width of [360, 540]) {
      panel.width = width;
      for (const tab of ["cards", "agents", "context", "config"]) {
        panel.setTab(tab, cx);
        const tree = panel.render(cx);
        collectSvgPaths(tree, seenIcons);
        if (tab === "context") {
          assert.ok(strings(find(tree, "t3-project-budget-readout")).some((s) => s.includes("tok")), "header budget uses token estimates");
          assert.ok(strings(find(tree, "t3-ctx-sec-start-right")).some((s) => s.includes("tok")), "Context startup header uses token estimates");
          assert.ok(find(tree, "t3-ctx-preview-prompt"), "Context tab shows Preview prompt button");
        }
      }
    }
    // When running against a proj binary with `context --write` and `knownTools`, verify real compiled prompt preview & tool explainer too.
    if (Array.isArray(panel.project?.contextProfile?.knownTools) && panel.project.contextProfile.knownTools.length > 0) {
      panel.width = 960;
      panel.setTab("context", cx);
      fire(find(panel.render(cx), "t3-ctx-preview-prompt"), "on_click", {}, cx);
      await cx.drain();
      const pNode = panel.browser.previewNode();
      assert.equal(pNode?.id, "prompt:lead", "real proj context --role lead --write opened compiled prompt preview");
      assert.equal(pNode?.editable, false, "compiled prompt preview is read-only");
      assert.ok(pNode?.path && fs.existsSync(pNode.path), "real compiled prompt file exists on disk");
      fire(find(panel.render(cx), "t3-ctx-sec-tools"), "on_click", {}, cx);
      fire(find(panel.render(cx), "t3-ctx-tool-open-plannotator_"), "on_click", {}, cx);
      const toolPv = find(panel.render(cx), "t3-ctx-tool-pv");
      assert.ok(toolPv, "real knownTools renders tool explainer card");
      collectSvgPaths(toolPv, seenIcons);
      panel.browser.closePreview(cx);
    }
    panel.setTab("agents");
    const page1Tree = panel.render(cx);
    assert.ok(find(page1Tree, "t3-agents-more"), "Load more history button shown on page 1");
    fire(find(page1Tree, "t3-agents-more"), "on_click", {}, cx);
    await cx.drain();
    assert.equal(panel.room.agents.length, 45, "Load more fetches remaining 5 historical tasks");
    assert.equal(panel.roomHasMore, false, "roomHasMore clears once all 45 tasks are loaded");
    assert.equal(panel.roomExhausted, true, "final short page marks history exhausted");
    assert.equal(find(panel.render(cx), "t3-agents-more"), null, "Load more button hidden after final page");

    // Refresh preserves all 45 loaded tasks and keeps roomHasMore=false.
    panel.load(cx, true);
    await cx.drain();
    assert.equal(panel.room.agents.length, 45, "refresh preserves loaded 45-task window");
    assert.equal(panel.roomHasMore, false, "refresh does not resurrect phantom Load more");

    // ---- 2. Bidirectional links: artifact without `artifacts/` prefix, Card -> Agents ----
    panel.openFile("reports/audit.md", cx);
    assert.equal(panel.tab, "context");
    assert.ok(env.openedPreviews.at(-1).includes("artifacts/reports/audit.md"), "artifact without artifacts/ prefix resolves to project file");

    // ---- 3. Real Agent Inspector against REAL proj + REAL pilot-sessions-native ----
    env.currentProps = { overlayView: "inspector", slug: "alpha", taskId: "tsk_w2", tab: "overview", followUp: false, machine: null, overlay: "ov_w2" };
    const ins = new Project();
    const icx = makeCx(waitExecs);
    ins.init({}, icx);
    const w2Overview = ins.render(icx);
    collectSvgPaths(w2Overview, seenIcons);

    // Delegator `macbook/t28c` resolves to Lead task `tsk_lead_1` (not a broken --task macbook/t28c call).
    const delChip = find(w2Overview, "t3-ins-delegator");
    assert.ok(delChip, "delegatedBy chip rendered");
    assert.ok(strings(delChip).some((s) => s.includes("Alpha Lead shift #1")), "qualified terminal delegator resolved to Lead title");

    // Tab: Session -> real `proj room alpha --session tsk_w2 --json` -> real `pilot-sessions-native`!
    fire(find(w2Overview, "t3-ins-tab-session"), "on_click", {}, icx);
    await icx.drain();
    const w2SessionTree = ins.render(icx);
    assert.ok(find(w2SessionTree, "t3-ins-session"), "real Pilot session dialogue rendered");
    const sesText = strings(w2SessionTree).join(" ");
    assert.ok(sesText.includes("Verified tag isolation"), "real assistant dialogue shown");
    for (const secret of ["PRIVATE_CHAIN_OF_THOUGHT", "INLINE_HIDDEN", "RAW_TOOL_RESULT_LEAK", "ghp_1234567890abcdefghij1234567890", "TopSecretToken9876543210"]) {
      assert.ok(!sesText.includes(secret), `session UI must never show leaked secret/internal text: ${secret}`);
    }

    // Explicit Resume -> real `proj room alpha --resume tsk_w2 --json` -> real Pilot resumeArgv validation + stub hc!
    fire(find(w2SessionTree, "t3-ins-resume"), "on_click", {}, icx);
    await icx.drain();
    const w2ResumedTree = ins.render(icx);
    assert.ok(find(w2ResumedTree, "t3-ins-resume-ok"), "real proj --resume succeeded and rendered visible terminal confirmation");
    assert.ok(find(w2ResumedTree, "t3-ins-resume-peek"), "Peek button rendered for resumed terminal");
    assert.match(ins.insResume.terminal, /^t\d+$/, "resumed terminal address parsed from real RoomResumeResult");

    // Explicit Follow-up -> real `proj follow-up alpha --from tsk_w2 --task ... --card crd_alpha_2 --json`!
    fire(find(w2ResumedTree, "t3-ins-followup"), "on_click", {}, icx);
    const fuForm = ins.render(icx);
    assert.equal(find(fuForm, "t3-fu-mode-none"), null, "No card pill hidden when parent has a card");
    ins.insFollowUp.taskInput.set_value("Verify follow-up lineage from integration test");
    fire(find(ins.render(icx), "t3-fu-submit"), "on_click", {}, icx);
    await icx.drain();
    const fuDone = ins.render(icx);
    assert.ok(find(fuDone, "t3-fu-ok"), "real proj follow-up succeeded");
    assert.ok(find(fuDone, "t3-fu-peek"), "real nested spawn.terminal renders Peek button");
    assert.ok(find(fuDone, "t3-fu-inspect"), "real nested spawn.taskId renders Inspect button");
    assert.match(ins.insFollowUp.result.terminal, /^t\d+$/, "nested spawn.terminal parsed");
    assert.match(ins.insFollowUp.result.taskId, /^tsk_/, "nested spawn.taskId parsed");

    // ---- 4. Expired session, Cross-project session rejection, and Sessionless task against real proj + Pilot ----
    // 4a. Expired session: dialogue still readable, explicit Resume fails cleanly.
    env.currentProps = { overlayView: "inspector", slug: "alpha", taskId: "tsk_w_exp", tab: "session", followUp: false, machine: null, overlay: "ov_exp" };
    const expIns = new Project();
    const ecx = makeCx(waitExecs);
    expIns.init({}, ecx);
    await ecx.drain();
    assert.ok(find(expIns.render(ecx), "t3-ins-session"), "expired session dialogue remains readable");
    fire(find(expIns.render(ecx), "t3-ins-resume"), "on_click", {}, ecx);
    await ecx.drain();
    assert.ok(find(expIns.render(ecx), "t3-ins-resume-err"), "resuming expired session fails closed with honest error");
    assert.match(expIns.insResume.error, /cannot be resumed|expired|unresumable/i);

    // 4b. Cross-project session (claude-beta-1 tagged project=beta requested under alpha): fails closed as `isolated`!
    env.currentProps = { overlayView: "inspector", slug: "alpha", taskId: "tsk_w_cross", tab: "session", followUp: false, machine: null, overlay: "ov_cross" };
    const crossIns = new Project();
    const ccx = makeCx(waitExecs);
    crossIns.init({}, ccx);
    await ccx.drain();
    const crossTree = crossIns.render(ccx);
    assert.ok(find(crossTree, "t3-ins-session-err"), "cross-project session rejected");
    assert.equal(crossIns.insSession.kind, "isolated", "real proj/pilot cross-project rejection classified as isolated");
    assert.ok(!strings(crossTree).join(" ").includes("BETA_CONFIDENTIAL_SECRET_PROMPT"), "beta dialogue never leaked");

    // 4c. Legacy sessionless task: no auto-fetch; manual probe classifies real proj error as `none`.
    env.currentProps = { overlayView: "inspector", slug: "alpha", taskId: "tsk_w_legacy", tab: "session", followUp: false, machine: null, overlay: "ov_leg" };
    const legIns = new Project();
    const lcx = makeCx(waitExecs);
    legIns.init({}, lcx);
    await lcx.drain();
    assert.ok(find(legIns.render(lcx), "t3-ins-session-none"), "sessionless task shows No session attached without auto-fetching");
    fire(find(legIns.render(lcx), "t3-ins-session-probe"), "on_click", {}, lcx);
    await lcx.drain();
    assert.equal(legIns.insSession.kind, "none", "real proj sessionless error classified as none");

    // ---- 6. Stale project switch (alpha -> beta mid-flight) + exact-40 pagination boundary on beta ----
    env.currentProps = {};
    panel.agentQueryInput.set_value("alpha-only-query");

    // Hold alpha's refresh in flight while switching to beta!
    const heldAlpha = [];
    execHook = (args, runNow) => {
      if (args[1] === "alpha") heldAlpha.push(runNow);
      else runNow();
    };
    panel.load(cx, true);
    await new Promise((r) => setImmediate(r));
    assert.ok(heldAlpha.length >= 1, "alpha refresh is in flight");

    // Switch focused terminal/space to beta BEFORE alpha resolves.
    activeProject = "beta";
    panel.look(cx);
    await cx.drain();

    assert.equal(panel.project.slug, "beta", "panel switched cleanly to beta");
    assert.equal(panel.agentQueryInput.value(), "", "search query cleared on project switch");
    assert.equal(panel.room.agents.length, 40, "beta loaded all 40 agents");
    assert.equal(panel.roomHasMore, false, "exact-40 project has roomHasMore=false (no phantom Load more)");

    // Now release stale alpha in-flight responses and verify beta is completely untouched!
    execHook = null;
    for (const resume of heldAlpha) resume();
    await cx.drain();
    assert.equal(panel.project.slug, "beta", "stale alpha show response discarded");
    assert.ok(panel.room.agents.every((a) => a.taskId.startsWith("tsk_beta_")), "stale alpha room agents never leaked into beta");
    assert.ok(panel.room.memory.every((m) => m.id === "mem_b1"), "stale alpha memory never leaked into beta");

    // Clicking a link inside alpha's still-open inspector sends a scoped command that refuses to mutate beta.
    env.runs.length = 0;
    fire(find(w2Overview, "t3-ins-card"), "on_click", {}, icx);
    const cmdName = env.runs.at(-1)[0];
    assert.equal(cmdName, "t3-project.open-card@alpha:crd_alpha_2", "inspector emits project-scoped open-card command");
    const wrongBoard = [], realOpenP = panel.openPlannotator;
    panel.openPlannotator = (_c, where) => wrongBoard.push(where);
    panel.handlePanelLink({ action: "open-card", slug: "alpha", target: "crd_alpha_2" }, cx);
    assert.equal(wrongBoard.length, 0, "alpha open-card link never opens a card from beta's Board");
    panel.openPlannotator = realOpenP;
    panel.handlePanelLink({ action: "focus-card", slug: "alpha", target: "crd_alpha_2" }, cx);
    assert.equal(panel.highlightCard, "", "alpha overlay link does not highlight a card in beta");

    // ---- 7. Verify every rendered SVG icon path exists on disk ----
    assert.ok(seenIcons.size >= 8, "inspected rendered sidebar and inspector SVG icon paths");
    for (const relSvg of seenIcons) {
      assert.ok(fs.existsSync(path.join(repoRoot, relSvg)), `rendered icon exists on disk: ${relSvg}`);
    }

    console.log("ok: cross-repo integration verified real t3-project UI against real proj (control-room-integrate) + real pilot-sessions-native (pagination, stale switches, links, session/resume/follow-up/consolidate)");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
