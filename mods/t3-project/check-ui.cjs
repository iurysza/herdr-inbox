// End-to-end UI & overlay integration checks for t3-project Control Room (`main.js` + `inspector.js`).
// Runs under scripts/render-guard.cjs against synthetic fixtures (full room, legacy nexus, offline/stale,
// no-session, expired session, cross-project isolation, Lead CLI affordances, bidirectional navigation).
const assert = require("node:assert/strict");
const { find, walk, strings, fire, plain } = require("../../shared/check-kit.js");
const fs = require("node:fs");
const path = require("node:path");
const { loadMod, makeCx, labelCard, labelOf, THEME } = require("./harness.cjs");

const CONTEXT_PROFILE_FIXTURE = {
  skills: [
    { name: "coding-standards", dirName: "coding-standards", category: "development", manualOnly: false, projectLocal: false, path: "/h/.pi/agent/skills/coding-standards/SKILL.md" },
    { name: "git-worktrees", dirName: "git-worktrees", category: "development-workflow", manualOnly: false, projectLocal: false, path: "/h/.pi/agent/skills/git-worktrees/SKILL.md" },
    { name: "frontend-design", dirName: "frontend-design", category: "visual-media", manualOnly: false, projectLocal: false, path: "/h/.pi/agent/skills/frontend-design/SKILL.md" },
    { name: "writing", dirName: "writing", category: "writing-style", manualOnly: false, projectLocal: false, path: "/h/.pi/agent/skills/writing/SKILL.md" },
    { name: "hidden-dev", dirName: "hidden-dev", category: "development", manualOnly: true, projectLocal: false, path: "/h/.pi/agent/skills/hidden-dev/SKILL.md" },
    { name: "local-helper", dirName: "local-helper", category: "development", manualOnly: false, projectLocal: true, path: "/h/.projects/ai/skills/local-helper/SKILL.md" },
  ],
  categories: ["development", "development-workflow", "visual-media", "writing-style"],
  defaultWorkerCategories: ["development", "development-workflow"],
  knownToolPatterns: ["plannotator*", "ask_user", "talkto_*", "mpl_render"],
  knownTools: [
    {
      pattern: "plannotator*",
      summary: "Plannotator Inbox questions, Board cards and agent review tools.",
      workerDefaultReason: "The Lead owns the Inbox and Board; workers report via nexus report instead.",
      envFlags: ["PLANNOTATOR_INBOX_TOOL=0", "PLANNOTATOR_AGENT_TOOL=0"],
    },
    {
      pattern: "ask_user",
      summary: "Blocking question prompt shown to Iury in the agent pane.",
      workerDefaultReason: "Workers run unattended; questions go to the Lead, which routes them to the Inbox.",
    },
    {
      pattern: "talkto_*",
      summary: "TalkTo channels and direct messages shared with other agents and people.",
      workerDefaultReason: "External messaging stays with the Lead or Chief (single deliverer).",
    },
    {
      pattern: "mpl_render",
      summary: "Render matplotlib charts to images.",
      workerDefaultReason: "Rarely needed for code work; trimmed to keep the worker prompt small.",
    },
  ],
  mcpServers: [
    {
      name: "cloudflare-docs",
      namespace: "mcp__cloudflare_docs",
      toolPattern: "mcp__cloudflare_docs__*",
      transport: "http",
      target: "https://docs.mcp.cloudflare.com/mcp",
      description: "Cloudflare developer documentation",
      exposure: "codemode",
      source: "global",
      sourcePath: "/h/.pi/agent/mcp.json",
    },
    {
      name: "notion",
      namespace: "mcp__notion",
      toolPattern: "mcp__notion__*",
      transport: "http",
      target: "https://mcp.notion.com/mcp",
      exposure: "codemode",
      source: "global",
      sourcePath: "/h/.pi/agent/mcp.json",
    },
    {
      name: "tldraw",
      namespace: "mcp__tldraw",
      toolPattern: "mcp__tldraw__*",
      transport: "stdio",
      target: "npx -y @tldraw/mcp",
      exposure: "direct",
      source: "project",
      sourcePath: "/h/.projects/ai/.pi/mcp.json",
    },
  ],
  lead: {
    harness: "pi",
    model: "agy/gemini-4-neon",
    skillMode: "all",
    skillCategories: [],
    skills: [],
    excludeSkills: [],
    resolvedSkills: ["coding-standards", "git-worktrees", "frontend-design", "writing", "local-helper"],
    excludeTools: [],
    allowTools: [],
    effectiveExcludeTools: [],
    mcp: "",
    mcpServers: [],
    excludeMcps: [],
    resolvedMcps: ["cloudflare-docs", "notion", "tldraw"],
    noMcp: false,
  },
  workerDefaults: {
    harness: "pi",
    model: "agy/gemini-4-neon",
    skillMode: "filtered",
    skillCategories: [],
    effectiveSkillCategories: ["development", "development-workflow"],
    skills: [],
    excludeSkills: [],
    resolvedSkills: ["coding-standards", "git-worktrees", "local-helper"],
    excludeTools: [],
    allowTools: [],
    effectiveExcludeTools: ["plannotator*", "ask_user", "talkto_*", "mpl_render"],
    mcp: "none",
    mcpServers: [],
    excludeMcps: [],
    resolvedMcps: [],
    noMcp: true,
  },
  harnessContext: {
    lead: {
      harness: "pi",
      totalBytes: 7400,
      estimatedTokens: 1850,
      files: [
        { label: "Global AGENTS.md", kind: "global-instructions", scope: "global", path: "/h/.pi/agent/AGENTS.md", bytes: 4200, estimatedTokens: 1050, skippedReason: "" },
        { label: "SOUL.md", kind: "persona", scope: "global", path: "/h/.agents/SOUL.md", bytes: 1800, estimatedTokens: 450, skippedReason: "budget model" },
        { label: "agents2/AGENTS.md", kind: "repo-instructions", scope: "folder", path: "/h/dev/agents2/AGENTS.md", bytes: 3200, estimatedTokens: 800 },
      ],
    },
    workerDefaults: {
      harness: "pi",
      totalBytes: 4200,
      estimatedTokens: 1050,
      files: [
        { label: "Global AGENTS.md", kind: "global-instructions", scope: "global", path: "/h/.pi/agent/AGENTS.md", bytes: 4200, estimatedTokens: 1050, skippedReason: "" },
      ],
    },
    extensions: {
      globalSettingsPath: "/h/.pi/agent/settings.json",
      projectSettingsPath: "/h/.projects/ai/.pi/settings.json",
      local: [{ name: "soul", path: "/h/.pi/agent/extensions/soul.ts" }],
      packages: [
        { name: "pi-extensions", source: "/h/dev/pi-extensions", extensionCount: 29, enabled: true },
        { name: "skill-diet", source: "/h/.local/share/skill-diet", extensionCount: 0, enabled: false },
      ],
    },
    prompts: [
      { name: "spawn-lead", scope: "global", path: "/h/.pi/agent/prompts/spawn-lead.md", bytes: 900, estimatedTokens: 225 },
    ],
  },
};

const SHOW_FIXTURE = {
  dir: "/h/.projects/ai",
  plannotatorProjectPath: "/h/.projects/ai",
  manifest: { slug: "ai", name: "Agent Infra", onboarding: "ONBOARDING.md", knowledge: [] },
  config: { "lead.model": "agy/gemini-4-neon", "workerDefaults.model": "agy/gemini-4-neon", "herdr.workerMode": "tab", "herdr.defaultWorktree": true, "herdr.spaceName": "Agent Infra", "policy.blockedModels": [] },
  contextBudget: { limitBytes: 16384, totalBytes: 8192, truncated: false, warnings: [], sections: { contract: 4000, openWork: 1000, onboarding: 2000, state: 500, memory: 692, inlineLinks: 0, artifacts: 0 }, links: [] },
  contextProfile: CONTEXT_PROFILE_FIXTURE,
  files: {
    core: [
      { name: "ONBOARDING.md", relPath: "ONBOARDING.md", absPath: "/h/.projects/ai/ONBOARDING.md", bytes: 2000, exists: true, editable: true },
      { name: "STATE.md", relPath: "STATE.md", absPath: "/h/.projects/ai/STATE.md", bytes: 500, exists: true, editable: true },
      { name: "MEMORY.md", relPath: "MEMORY.md", absPath: "/h/.projects/ai/MEMORY.md", bytes: 692, exists: true, editable: true },
    ],
    links: [{ name: "tools.md", label: "tools.md", relPath: "/h/.agents/guides/tools.md", absPath: "/h/.agents/guides/tools.md", bytes: 900, exists: true, editable: false, load: "reference" }],
    artifacts: [{ name: "control-room.md", relPath: "artifacts/handoffs/control-room.md", absPath: "/h/.projects/ai/artifacts/handoffs/control-room.md", bytes: 1200, exists: true, editable: true }],
  },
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

// An await nothing settles would end the process quietly, as if all had passed.
let finished = false;
process.on("exit", (code) => { if (!code && !finished) { console.error("the check stopped before its end"); process.exitCode = 1; } });

(async () => {
  const env = {
    runs: [],
    overlays: [],
    closedOverlays: [],
    execs: [],
    execOpts: [],
    notes: [],
    currentProps: {},
    liveTerminals: [
      { address: "t28c", title: "Lead", labels: { project: "ai", "project.role": "lead" }, argv: ["pi", "--model", "agy/gemini-4-neon"] },
      {
        address: "t29a", title: "UI Worker", labels: { project: "ai", "project.role": "worker", "project.title": "UI Worker" },
        argv: ["pi", "--model", "claude-code/claude-fable-5-2:high", "--exclude-tools", "plannotator*,ask_user,mcp__cloudflare_docs__*", "--no-skills", "--skill", "/h/.pi/agent/skills/coding-standards", "--skill", "/h/.agents/skills/frontend-design"],
      },
    ],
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
    layout: () => env.layout ?? null,
    spaces: () => [{ id: "sp1", name: "Agent Infra", active: true, machine: null, tabs: [{ id: "tab1" }] }],
    panes: () => [{ id: "p1", tab: "tab1", cwd: "/h/.projects/ai" }],
    terminals: () => env.liveTerminals,
    focused: () => ({ terminal: "t29a", pane: "p1", cwd: "/h/.projects/ai" }),
    nextCommand: () => new Promise(() => {}),
    exec: async (cmd, args, opts) => {
      env.execs.push([cmd, args]);
      env.execOpts.push([cmd, args, opts]);
      if (cmd === "nexus" && env.gate) await env.gate;
      if (cmd === "hc") return { code: 0, stdout: "", stderr: "" };
      if (cmd === "git") return { code: 0, stdout: "200457a feat(keys): overlay close\nAuthor: Avery (1h ago)", stderr: "" };
      if (cmd !== "nexus") return { code: 0, stdout: "", stderr: "" };
      if (args[0] === "list") return { code: 0, stdout: JSON.stringify([{ slug: "ai", name: "Agent Infra", folders: ["/h/.projects/ai"], spaces: ["Agent Infra"] }]), stderr: "" };
      if (args[0] === "show") return { code: 0, stdout: JSON.stringify(SHOW_FIXTURE), stderr: "" };
      if (args[0] === "context") {
        if (env.contextResponse) return env.contextResponse(args);
        const role = args.includes("lead") ? "lead" : "worker";
        return {
          code: 0,
          stdout: JSON.stringify({
            slug: args[1] || "ai",
            role,
            path: `/tmp/nexus-context-${args[1] || "ai"}-${role}.md`,
            bytes: role === "lead" ? 16363 : 13664,
            estimatedTokens: role === "lead" ? 4091 : 3416,
            limitBytes: 16384,
            limitTokens: 4096,
            truncated: false,
            warnings: [],
          }),
          stderr: "",
        };
      }
      if (args[0] === "config" && args[1] === "set") return env.configSetResponse ? env.configSetResponse(args) : { code: 0, stdout: JSON.stringify({ slug: args[2], key: args[3], changed: true, contextProfile: SHOW_FIXTURE.contextProfile, contextBudget: SHOW_FIXTURE.contextBudget }), stderr: "" };
      if (args[0] === "lead") return env.leadResponse ? env.leadResponse(args, opts) : { code: 0, stdout: JSON.stringify({ slug: "ai", terminal: "t35a", taskId: "tsk_lead_2", status: "ok", woken: true }), stderr: "" };
      if (args[0] === "room" && args[1] === "resolve") return env.resolveResponse ? env.resolveResponse(args) : { code: 0, stdout: JSON.stringify({ project: args[2], taskId: args[3], previousStatus: "blocked", status: args[args.indexOf("--status") + 1] || "done", note: "" }), stderr: "" };
      if (args[0] === "room" && args.includes("--session")) return env.sessionResponse(args[args.indexOf("--session") + 1]);
      if (args[0] === "room" && args.includes("--resume")) return env.resumeResponse ? env.resumeResponse(args) : { code: 0, stdout: JSON.stringify({ project: "ai", taskId: args[args.indexOf("--resume") + 1], terminal: "t30r", status: "ok" }), stderr: "" };
      if (args[0] === "room") return env.roomResponse(args);
      if (args[0] === "crew") return env.crewResponse(args);
      if (args[0] === "follow-up") return { code: 0, stdout: JSON.stringify({ project: "ai", parentTaskId: args[args.indexOf("--from") + 1], cardId: "crd_02", brief: "ctx", spawn: { project: "ai", taskId: "tsk_fu_1", terminal: "t31f", card: "crd_02", status: "ok" } }), stderr: "" };
      if (args[0] === "memory" && args.includes("--consolidate")) return { code: 0, stdout: JSON.stringify({ slug: "ai", terminal: "t32c", alreadyProcessing: false, pendingTasks: ["tsk_lead_1"], status: { status: "processing", terminal: "t32c", pending: 1 } }), stderr: "" };
      if (args[0] === "memory" && args.includes("--approve")) return { code: 0, stdout: JSON.stringify({ ok: true, id: args[args.indexOf("--approve") + 1], state: "current" }), stderr: "" };
      if (args[0] === "memory" && args.includes("--reject")) return { code: 0, stdout: JSON.stringify({ ok: true, id: args[args.indexOf("--reject") + 1], state: "rejected" }), stderr: "" };
      return { code: 1, stdout: "", stderr: "Error: unexpected command" };
    },
    run: (name, args) => { env.runs.push([name, args]); return null; },
    readTextFile: async (file) => (env.readFile ? env.readFile(file) : ""),
    writeTextFile: async (...a) => env.writeFile?.(...a),
    theme: () => THEME,
    settings: () => ({ zoom: 1, font_family: "monospace" }),
    home: () => "/h",
    notify: (n) => env.notes.push(n),
    props: () => env.currentProps,
    openOverlay: (spec) => { const id = `ov_${env.overlays.length + 1}`; env.overlays.push({ id, spec }); return id; },
    closeOverlay: (id) => { env.closedOverlays.push(id); return null; },
  };

  const Project = loadMod(env);
  const tabLabels = (bar) => walk(bar).filter((n) => n.style.role === "tab").map((n) => strings(n)[0]);

  // Herdr's own `.tooltip()` is one line however long: every label here goes through tipped.js.
  for (const f of ["", "fb"].flatMap((d) => fs.readdirSync(path.join(__dirname, d)).map((n) => path.join(d, n))).filter((n) => /\.js$/.test(n))) {
    const code = fs.readFileSync(path.join(__dirname, f), "utf8").replace(/^\s*\/\/.*$/gm, "");
    assert.ok(!code.includes(".tooltip("), `${f} has a label that can't wrap`);
  }

  // ---- 1. Main Control Room panel: persistent Lead + compact budget + 4 tabs + Config gear ----
  const panel = new Project();
  const cx = makeCx();
  panel.init({}, cx);
  panel.look(cx);
  await cx.flush();

  const treeCards = panel.render(cx);
  assert.ok(find(treeCards, "t3-project-lead-strip"), "persistent Lead strip rendered");
  assert.ok(find(treeCards, "t3-project-config-gear"), "Config gear rendered in header");
  assert.deepEqual(tabLabels(find(treeCards, "t3-project-toggle")), ["Cards", "Tasks", "Crew", "Press", "Context", "Changelog"], "the page's tabs, in order");
  assert.equal(find(treeCards, "t3-project-budget-legend"), null, "budget is compact by default");
  assert.ok(strings(find(treeCards, "t3-project-budget-readout")).includes("~2.0k/~4.1k tok"), "header budget pill displays estimated tokens");
  assert.match(labelOf(panel, "t3-project-budget-head", cx), /~2,048 tokens \(8\.0 KB, ~4 B\/tok\)/, "header budget tooltip includes exact tokens and KB");

  // Expand compact budget on click
  fire(find(treeCards, "t3-project-budget-head"), "on_click", {}, cx);
  const expandedBudgetTree = panel.render(cx);
  assert.ok(find(expandedBudgetTree, "t3-project-budget-legend"), "budget expands on click");
  assert.ok(strings(find(expandedBudgetTree, "t3-project-budget-drawer-readout")).includes("~2.0k / ~4.1k tok"), "budget drawer header uses estimated tokens");
  assert.ok(strings(find(expandedBudgetTree, "t3-project-legend-contract")).includes("Contract ~1.0k tok"), "budget drawer legend uses estimated tokens");

  // Click persistent Lead strip -> opens Floating Inspector for Lead CLI
  fire(find(treeCards, "t3-project-lead-strip"), "on_click", {}, cx);
  assert.equal(env.overlays.at(-1).spec.kind, "window");
  assert.equal(env.overlays.at(-1).spec.props.taskId, "tsk_lead_1");

  // Click Config gear -> switches to Config and back
  fire(find(treeCards, "t3-project-config-gear"), "on_click", {}, cx);
  assert.ok(find(panel.render(cx), "t3-project-config"), "Config gear opens project config");
  fire(find(panel.render(cx), "t3-project-config-gear"), "on_click", {}, cx);
  assert.equal(panel.tab, "cards", "Config gear toggles back to previous tab");

  // herdr-ctl's read of Cards: cards told apart by id, each worker by its card and terminal, and asking changes nothing.
  {
    const cards = panel.project.board.cards, shown = panel.tab, on = panel.machine, runs = env.runs.length, execs = env.execs.length;
    const worker = (terminal, status) => ({ terminal, name: "w", status });
    panel.tab = "cards";
    panel.project.board.cards = [{ ...cards[0], id: "crd_a", title: "Same", workers: [worker("t29a", "blocked"), worker("t0", "blocked")] }, { ...cards[0], id: "crd_b", title: "Same", workers: [worker("t28c", "blocked")] }];
    const said = () => plain(panel.uiRead().elements.filter((e) => e.role !== "tab").map((e) => [e.role, e.label, e.value, e.detail]));
    assert.deepEqual(said(), [
      ["row", "Same", cards[0].column, "crd_a"], ["worker", "t29a w", "blocked", "on crd_a"], ["worker", "t0 w", "not live", "on crd_a"],
      ["row", "Same", cards[0].column, "crd_b"], ["worker", "t28c w", "blocked", "on crd_b"]]);
    assert.ok(panel.uiRead().elements.every((e) => e.role === "tab" || (!e.act && !e.fill)), "read only");
    const lit = panel.highlightCard;
    panel.highlightCard = "crd_b";
    assert.deepEqual(plain(panel.uiRead().elements.filter((e) => e.selected).map((e) => e.key)), ["card:crd_b"], "the highlighted card, by id");
    panel.highlightCard = lit;
    panel.machine = "box";
    assert.equal(said()[2][2], "blocked", "another machine's terminals aren't called gone");
    assert.deepEqual([env.runs.length, env.execs.length, panel.tab], [runs, execs, "cards"]);
    panel.project.board.cards = cards; panel.tab = shown; panel.machine = on;
  }

  // Card -> its tasks
  const cardTree = panel.render(cx);
  assert.deepEqual(plain(strings(find(cardTree, "t3-project-card-crd_01-agents"))), ["2 tasks"]);
  assert.equal(labelOf(panel, "t3-project-card-crd_01-agents", cx), "Show this card's tasks");
  fire(find(cardTree, "t3-project-card-crd_01-agents"), "on_click", {}, cx);
  assert.equal(panel.tab, "agents");
  assert.equal(panel.agentFilter.cardId, "crd_01");
  const agentsFilteredTree = panel.render(cx);
  assert.ok(find(agentsFilteredTree, "t3-agent-tsk_lead_1"));
  assert.ok(find(agentsFilteredTree, "t3-agent-tsk_w1"));
  assert.equal(find(agentsFilteredTree, "t3-agent-tsk_w2"), null, "other card's task filtered out");
  assert.ok(strings(find(agentsFilteredTree, "t3-agents-card-filter")).includes("Filtered to card: crd_01"), "the filter names a card");
  assert.equal(panel.uiRead().elements.find((e) => e.key === "query").label, "Search tasks");
  panel.agentQueryInput.set_value("nothing-has-this");
  assert.ok(strings(find(panel.render(cx), "t3-agents-empty")).includes("No tasks match"));
  panel.agentQueryInput.set_value("");
  {
    const { board } = panel.project;
    panel.setTab("cards");
    panel.project.board = { ...board, cards: [] };
    assert.ok(strings(panel.render(cx)).includes("No open cards"));
    panel.project.board = board;
    panel.setTab("agents");
  }

  panel.agentFilter.cardId = "";
  panel.width = 1100;

  // Wide Tasks: the list keeps its place and the picked task reads beside it; narrow still opens the floating inspector.
  panel.setTab("agents");
  const wideAgents = panel.render(cx);
  assert.ok(find(wideAgents, "t3-agents-split"), "wide Tasks renders list + preview");
  assert.ok(find(wideAgents, "t3-agent-preview-tsk_lead_1"), "first shown task previews by default");
  const overlaysBefore = env.overlays.length;
  fire(find(wideAgents, "t3-agent-tsk_w2"), "on_click", {}, cx);
  assert.equal(env.overlays.length, overlaysBefore, "wide row click selects instead of opening an overlay");
  assert.ok(find(panel.render(cx), "t3-agent-preview-tsk_w2"), "clicked task shows in the preview pane");

  // Tasks controls: one search row with a filter popover; rows stay calm and the preview carries the tucked metadata.
  {
    const svgs = (node, out = []) => { if (node && typeof node === "object") { if (node.kind === "svg") out.push(node.source); (node.items ?? []).forEach((c) => svgs(c, out)); } return out; };
    let tree = panel.render(cx);
    assert.ok(find(tree, "t3-agent-filter-popover") && find(tree, "t3-agent-filter-btn"), "Tasks filter is one popover trigger");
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

    // Row: no card id; the card is a kanban icon among the hover actions. No harness, consolidation, resumable, learnings or artifacts.
    tree = panel.render(cx);
    const row = find(tree, "t3-agent-tsk_lead_1");
    const rowText = strings(row).join(" ");
    for (const gone of ["pending consolidation", "resumable", "learning", "artifact", " pi"]) assert.ok(!rowText.includes(gone), `row omits "${gone}"`);
    assert.ok(strings(find(row, "t3-agent-tsk_lead_1-meta")).includes("Lead · t28c live · gemini-4-neon"), "row subtitle is role, terminal, short model");
    assert.equal(find(row, "t3-agent-tsk_lead_1-card"), null, "row at rest shows no card chip");
    assert.ok(!rowText.includes("crd_01") && !rowText.includes("Control Room UI"), "row never prints the card id or title");
    panel.hoveredAgentId = "tsk_lead_1";
    const chip = find(panel.render(cx), "t3-agent-tsk_lead_1-card"), chipLabel = labelOf(panel, "t3-agent-tsk_lead_1-card", cx);
    panel.hoveredAgentId = "";
    assert.ok(svgs(chip).some((s) => s.endsWith("/kanban.svg")), "hovered row offers a kanban card icon");
    assert.ok(!strings(chip).join("").includes("crd_01"), "card icon carries no id text");
    assert.equal(chipLabel, "Open card on Plannotator Board: Control Room UI");
    const openedCards = [], realOpenP = panel.openPlannotator;
    panel.openPlannotator = (_c, where) => openedCards.push(where);
    fire(chip, "on_click", {}, cx);
    assert.deepEqual(plain(openedCards), [{ card: "crd_01" }], "card chip opens the card on the Plannotator Board");
    assert.equal(panel.tab, "agents", "card chip no longer switches to the Cards tab");
    panel.handlePanelLink({ action: "open-card", slug: "ai", target: "crd_02" }, cx);
    assert.deepEqual(plain(openedCards.at(-1)), { card: "crd_02" }, "inspector open-card link opens on the Board");
    panel.openPlannotator = realOpenP;
    // Preview: a Card button beside the other actions, plus the resumable badge.
    panel.selectedAgentId = "tsk_lead_1";
    tree = panel.render(cx);
    const apCard = find(tree, "t3-ap-card");
    assert.ok(svgs(apCard).some((s) => s.endsWith("/kanban.svg")), "preview shows the Card button");
    assert.ok(strings(apCard).includes("Card") && !strings(apCard).join("").includes("crd_01"), "Card button is labelled Card, not the id");
    assert.equal(labelOf(panel, "t3-ap-card", cx), "Open card on Plannotator Board: Control Room UI");
    assert.ok(find(tree, "t3-ap-resumable"), "preview surfaces the resumable badge");
    assert.ok(!strings(tree).some((s) => s.includes("Shared seam v1 locked")), "no learnings in the preview");
    panel.selectedAgentId = "tsk_w2";
  }
  panel.setTab("cards");
  assert.ok(find(panel.render(cx), "t3-project-cards-columns"), "wide Cards lays its groups out as columns");
  panel.width = 380;
  assert.equal(find(panel.render(cx), "t3-project-cards-columns"), null, "narrow Cards stays one list");
  panel.setTab("agents");
  assert.equal(find(panel.render(cx), "t3-agents-split"), null, "narrow Tasks has no preview pane");

  // ---- 2. Floating Agent Inspector: Overview / Report / Artifacts / Session / Resume / Follow-up ----
  env.currentProps = { overlayView: "inspector", slug: "ai", taskId: "tsk_w2", tab: "overview", followUp: false, machine: null, overlay: "ov_ins_1" };
  const ins = new Project();
  const icx = makeCx();
  ins.init({}, icx);
  const insTree = ins.render(icx);
  assert.ok(find(insTree, "t3-ins-overview"), "Overview tab rendered");
  assert.deepEqual(tabLabels(find(insTree, "t3-ins-tabs")), ["Overview", "Report", "Artifacts (0)", "Session"], "the inspector's tabs, in order");
  assert.equal(find(insTree, "t3-ins-brief-body-md")?.kind, "markdown", "Inspector Brief renders through TextView.markdown");
  assert.ok(find(insTree, "t3-ins-resume"), "Resume action rendered");
  assert.equal(find(insTree, "t3-ins-peek"), null, "non-live terminal has no Peek live button");

  // Explicit Resume on resumable task
  fire(find(insTree, "t3-ins-resume"), "on_click", {}, icx);
  await icx.flush();
  assert.deepEqual(plain(env.execs.at(-1)), ["nexus", ["room", "ai", "--resume", "tsk_w2", "--json"]]);

  // Switch to Session tab -> lazy bounded read-only fetch
  fire(find(ins.render(icx), "t3-ins-tab-session"), "on_click", {}, icx);
  await icx.flush();
  const sesTree = ins.render(icx);
  assert.ok(find(sesTree, "t3-ins-session"), "bounded session dialogue rendered");
  assert.ok(find(sesTree, "t3-ins-session-trunc"), "truncated warning banner rendered");

  // Switch to Follow-up drawer -> defaults to same card crd_02, hides misleading "No card", submits nexus follow-up, parses nested spawn result
  fire(find(sesTree, "t3-ins-followup"), "on_click", {}, icx);
  const fuOpenTree = ins.render(icx);
  assert.equal(find(fuOpenTree, "t3-fu-mode-none"), null, "No card mode hidden when parent has a card (nexus follow-up inherits parent card)");
  // Switching to New card title with empty title keeps submit blocked
  fire(find(fuOpenTree, "t3-fu-mode-new"), "on_click", {}, icx);
  ins.insFollowUp.taskInput.set_value("Re-verify tag edge case");
  assert.equal(find(ins.render(icx), "t3-fu-submit").handlers?.on_click, undefined, "new card mode without title disables submit");
  fire(find(ins.render(icx), "t3-fu-mode-same"), "on_click", {}, icx);
  fire(find(ins.render(icx), "t3-fu-submit"), "on_click", {}, icx);
  await icx.flush();
  assert.deepEqual(plain(env.execs.at(-1)), [
    "nexus",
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

  // A window kind this version dropped (a panel still on older code can ask for one) closes itself and draws nothing.
  env.currentProps = { overlayView: "consolidator", slug: "ai", machine: null, overlay: "ov_gone_1" };
  const gone = new Project();
  const gcx = makeCx();
  gone.init({}, gcx);
  assert.ok(env.closedOverlays.includes("ov_gone_1"), "a dropped overlay kind closes itself");
  assert.ok(find(gone.render(gcx), "t3-project-overlay-gone"), "and renders an empty element instead of throwing");
  env.currentProps = {};

  // ---- 4. Stale / Offline resilience & Legacy nexus fallback ----
  env.currentProps = {};
  env.roomResponse = () => ({ code: -1, stdout: "", stderr: "Error: timed out" });
  panel.load(cx, true);
  await cx.flush();
  assert.equal(panel.room.available, true, "keeps last good room snapshot on transient offline error");
  assert.ok(panel.roomStaleError, "records honest stale error banner");

  // Fresh panel against legacy nexus (unknown command "room")
  env.roomResponse = () => ({ code: 2, stdout: "", stderr: 'Error [USAGE]: unknown command "room"' });
  const legacyPanel = new Project();
  const lgcx = makeCx();
  legacyPanel.init({}, lgcx);
  legacyPanel.look(lgcx);
  await lgcx.flush();
  assert.equal(legacyPanel.room.legacy, true);
  assert.ok(find(legacyPanel.render(lgcx), "t3-project-card-crd_01"), "Cards tab keeps working on legacy nexus");
  legacyPanel.setTab("agents");
  const legacyAgentsTree = legacyPanel.render(lgcx);
  assert.ok(find(legacyAgentsTree, "t3-agents-unavail"), "Tasks tab shows honest legacy state");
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
  fire(find(leadTree2, "t3-project-card-crd_01-board"), "on_click", {}, pcx);
  assert.ok(stopped >= 1, "a row's nested icon button stops click propagation so it does not also trigger the row");

  // Scoped overlay link from another project refuses to mutate the active project
  propPanel.agentQueryInput.set_value("stale-query");
  propPanel.handlePanelLink({ action: "focus-card", slug: "other-proj", target: "crd_99" }, pcx);
  assert.equal(propPanel.highlightCard, "", "overlay link from another project does not mutate active project");
  propPanel.handlePanelLink({ action: "focus-agents-card", slug: "ai", target: "crd_01" }, pcx);
  assert.equal(propPanel.tab, "agents");
  assert.equal(propPanel.agentQueryInput.value(), "", "cross-link clears stale search query");

  // Highlight from Tasks: an open card is tinted in place; a closed one says so and still opens on the Board.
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

  // Narrow-width (360px) layout keeps all controls intact
  propPanel.width = 360;
  propPanel.setTab("cards");
  propPanel.setTab("agents");
  const narrowAgents = propPanel.render(pcx);
  assert.ok(find(narrowAgents, "t3-af-all") && find(narrowAgents, "t3-ar-lead"), "narrow Tasks tab offers status and role filters in its popover");

  // ---- 6. Closed blocked worker goes to History (not Active) and offers Resolve in Dossier ----
  const BLOCKED_FIXTURE = {
    ...ROOM_FIXTURE,
    agents: [
      ...ROOM_FIXTURE.agents,
      {
        taskId: "tsk_blk_closed",
        title: "TalkTo Better Auth Deploy",
        role: "worker",
        status: "blocked",
        cardId: "crd_01",
        terminal: "t2wm",
        startedAt: "2026-12-19T09:02:26Z",
        finishedAt: "2026-12-19T09:04:24Z",
        report: "BLOCKER: Access app intercepts edge.",
        artifacts: [],
        learnings: [],
        consolidation: "pending",
        canResume: true,
      },
    ],
  };
  env.roomResponse = () => ({ code: 0, stdout: JSON.stringify(BLOCKED_FIXTURE), stderr: "" });
  const blkPanel = new Project();
  const bcx = makeCx();
  blkPanel.init({}, bcx);
  blkPanel.look(bcx);
  await bcx.flush();
  blkPanel.setTab("agents");
  const blkTree = blkPanel.render(bcx);
  assert.equal(find(find(blkTree, "t3-agents-group-active"), "t3-agent-tsk_blk_closed"), null, "closed blocked worker is NOT in Active");
  assert.ok(find(find(blkTree, "t3-agents-group-history"), "t3-agent-tsk_blk_closed"), "closed blocked worker appears in Recent & former");

  // Inspector shows Resolve button for closed blocked worker and clicking it resolves to done.
  env.currentProps = { overlayView: "inspector", overlay: "ov_blk", slug: "ai", taskId: "tsk_blk_closed", tab: "overview" };
  const blkIns = new Project();
  const bicx = makeCx();
  blkIns.init({}, bicx);
  await bicx.flush();
  const blkInsTree = blkIns.render(bicx);
  assert.ok(find(blkInsTree, "t3-ins-resolve"), "closed blocked worker shows Resolve button in inspector");
  fire(find(blkInsTree, "t3-ins-resolve"), "on_click", {}, bicx);
  await bicx.flush();
  const resolvedExec = env.execs.find(([c, a]) => c === "nexus" && a[0] === "room" && a[1] === "resolve" && a[3] === "tsk_blk_closed");
  assert.ok(resolvedExec, "clicking Resolve runs nexus room resolve");
  const afterResolveTree = blkIns.render(bicx);
  assert.equal(find(afterResolveTree, "t3-ins-resolve"), null, "Resolve button disappears once marked done");
  assert.ok(strings(find(afterResolveTree, "t3-ins-status")).includes("done"), "Inspector status pill updates to done");
  env.currentProps = {};

  // ---- 7. Cards omit artifact chips & yellow You text; agentPreview puts Artifacts above Report; Back returns to origin tab ----
  {
    const navPanel = new Project();
    const ncx = makeCx();
    navPanel.init({}, ncx);
    navPanel.look(ncx);
    await ncx.flush();
    navPanel.setTab("cards");
    const cTree = navPanel.render(ncx);
    assert.ok(!strings(find(cTree, "t3-project-card-crd_01")).some((s) => s.includes("control-room.md")), "a card doesn't list its artifacts");
    assert.ok(find(cTree, "t3-project-card-crd_02-you"), "You line rendered on in_review card");

    // Wide Tasks preview puts Artifacts above Report and Brief
    navPanel.width = 960;
    navPanel.setTab("agents");
    navPanel.selectedAgentId = "tsk_lead_1";
    const apTree = find(navPanel.render(ncx), "t3-agent-preview-tsk_lead_1");
    const apText = strings(apTree);
    const iArt = apText.indexOf("Artifacts (1)");
    const iRep = apText.indexOf("Report");
    const iBrf = apText.indexOf("Brief");
    assert.ok(iArt >= 0 && iRep > iArt && iBrf > iRep, "Artifacts appear above Report and Brief in agent preview");

    // Brief and Report are Markdown drawn by TextView, never raw `##` / `**` / backtick text in a plain div
    const md = ["## Reference", "1. Read `specs/plannotator.ts`.", "   - **CRITICAL BUG FIX:** keep `<hc from=\"x\">` literal",
      "> quoted", "```ts", "const a = 1;", "```", "[link](https://example.com)"].join("\r\n");
    navPanel.room = { ...navPanel.room, agents: navPanel.room.agents.map((a) => (a.taskId === "tsk_lead_1" ? { ...a, brief: md, report: "**Done**" } : a)) };
    const mdTree = find(navPanel.render(ncx), "t3-agent-preview-tsk_lead_1");
    const briefMd = find(mdTree, "t3-ap-brief-md");
    assert.equal(briefMd?.kind, "markdown", "Brief renders through TextView.markdown");
    assert.equal(briefMd.source, md.replace(/\r\n/g, "\n"), "the whole brief reaches the Markdown renderer");
    assert.equal(briefMd.style.raw_html, false, "raw HTML in a brief stays literal");
    assert.equal(briefMd.style.scrollable, false, "the brief scrolls with the pane, not on its own");
    assert.ok(!strings(find(mdTree, "t3-ap-brief")).some((s) => /##|\*\*|`/.test(s)), "no raw Markdown text in the Brief");
    assert.equal(find(mdTree, "t3-ap-report-md")?.source, "**Done**", "Report renders through TextView.markdown");
    assert.equal(find(navPanel.render(ncx), "t3-ap-brief-md").source, briefMd.source, "a re-render hands TextView the same source");

    // The Markdown source is kept per text, so repeated renders don't prepare it again
    const prose = loadMod(env, "./prose.js");
    const s1 = prose.markdownSource(md);
    const before = prose.markdownSourceStats().misses;
    for (let i = 0; i < 5; i++) assert.equal(prose.markdownSource(md), s1);
    assert.equal(prose.markdownSourceStats().misses, before, "same brief is prepared once");
    for (let i = 0; i < 70; i++) prose.markdownSource(`brief ${i}`);
    assert.ok(prose.markdownSourceStats().size <= 64, "the cache stays bounded");

    // Opening a file from Tasks and pressing Back returns to Tasks (not Context)
    navPanel.openFile("artifacts/handoffs/control-room.md", ncx);
    assert.equal(navPanel.tab, "context", "openFile switches to Context preview");
    assert.equal(navPanel.previewReturnTab, "agents", "openFile remembers originating tab");
    navPanel.browser.closePreview(ncx);
    assert.equal(navPanel.tab, "agents", "Back from file preview returns to Tasks");
    assert.equal(navPanel.previewReturnTab, null, "return tab cleared after Back");

    // tab:files alias resolves cleanly to context, and opening a file while already on Context stays on Context when closing preview
    navPanel.setTab("files", ncx);
    assert.equal(navPanel.tab, "context", "tab:files alias maps to context");
    navPanel.openFile("artifacts/handoffs/control-room.md", ncx);
    assert.equal(navPanel.previewReturnTab, null, "opening from Context has no return tab");
    navPanel.browser.closePreview(ncx);
    assert.equal(navPanel.tab, "context", "Back from Context preview stays on Context");
  }

  // ---- 8. Reload Lead in Agent Inspector: live Lead only, 45s timeout, busy/error states, refresh & re-point ----
  {
    const svgs = (node, out = []) => { if (node && typeof node === "object") { if (node.kind === "svg") out.push(node.source); (node.items ?? []).forEach((c) => svgs(c, out)); } return out; };

    // Live worker: no Reload Lead button
    env.currentProps = { overlayView: "inspector", slug: "ai", taskId: "tsk_w1", tab: "overview", followUp: false, machine: null, overlay: "ov_ins_w1" };
    const wIns = new Project();
    const wcx = makeCx();
    wIns.init({}, wcx);
    assert.equal(find(wIns.render(wcx), "t3-ins-reload-lead"), null, "live worker does NOT show Reload Lead");

    // Closed Lead (terminal not live): no Reload Lead button
    const prevTerms = env.liveTerminals;
    env.liveTerminals = [{ address: "t29a", title: "UI Worker", labels: { project: "ai" } }];
    env.currentProps = { overlayView: "inspector", slug: "ai", taskId: "tsk_lead_1", tab: "overview", followUp: false, machine: null, overlay: "ov_ins_closed_lead" };
    const closedLeadIns = new Project();
    const clcx = makeCx();
    closedLeadIns.init({}, clcx);
    assert.equal(find(closedLeadIns.render(clcx), "t3-ins-reload-lead"), null, "closed Lead does NOT show Reload Lead");
    env.liveTerminals = prevTerms;

    // Live Lead: shows Reload Lead button with refresh-cw icon
    env.currentProps = { overlayView: "inspector", slug: "ai", taskId: "tsk_lead_1", tab: "overview", followUp: false, machine: null, overlay: "ov_ins_reload_lead" };
    const rlIns = new Project();
    const rlcx = makeCx();
    rlIns.init({}, rlcx);
    const rlTree = rlIns.render(rlcx);
    const rlBtn = find(rlTree, "t3-ins-reload-lead");
    assert.ok(rlBtn, "live Lead shows Reload Lead button");
    assert.ok(strings(rlBtn).includes("Reload Lead"), "button is labelled Reload Lead");
    assert.ok(svgs(rlBtn).some((s) => s.endsWith("/refresh-cw.svg")), "button uses refresh-cw icon");

    // Busy state + 45000ms timeout + error banner on failure
    let releaseReload;
    env.leadResponse = () => new Promise((resolve) => { releaseReload = resolve; });
    fire(rlBtn, "on_click", {}, rlcx);
    await new Promise((r) => setImmediate(r));
    assert.equal(rlIns.insReload.busy, true, "Reload Lead enters busy state");
    const busyBtn = find(rlIns.render(rlcx), "t3-ins-reload-lead");
    assert.ok(strings(busyBtn).includes("Reloading…"), "busy button shows Reloading…");
    assert.ok(svgs(busyBtn).some((s) => s.endsWith("/loader-circle.svg")), "busy button shows loader-circle icon");
    assert.equal(busyBtn.handlers?.on_click, undefined, "busy button is disabled");

    const reloadCall = env.execOpts.findLast(([c, a]) => c === "nexus" && a[0] === "lead");
    assert.deepEqual(plain(reloadCall[1]), ["lead", "ai", "--reload", "--focus", "--json"], "invokes nexus lead <slug> --reload --focus --json");
    assert.ok(reloadCall[2]?.timeout >= 45000, `reload timeout is >= 45000ms (got ${reloadCall[2]?.timeout})`);

    releaseReload({ code: 1, stdout: "", stderr: "Error [CONFLICT]: cannot reload Lead while 1 worker is live\nNext: close workers first" });
    await rlcx.flush();
    assert.equal(rlIns.insReload.busy, false, "busy clears on error");
    const errNode = find(rlIns.render(rlcx), "t3-ins-reload-err");
    assert.ok(errNode, "error banner renders on reload failure");
    assert.ok(strings(errNode).includes("cannot reload Lead while 1 worker is live"), "error banner displays cleaned nexus error");

    // Success with new taskId: clears error, emits panel refresh, re-points inspector to new live Lead
    const freshLead = {
      taskId: "tsk_lead_2", title: "Lead shift #5", role: "lead", status: "running", cardId: "crd_01", cardTitle: "Control Room UI",
      sessionId: "ses_lead_2", harness: "pi", model: "agy/gemini-4-neon", terminal: "t35a", startedAt: "2026-12-20T12:00:00Z",
      brief: "Fresh Lead shift.", report: "", artifacts: [], learnings: [], consolidation: "none", canResume: true,
    };
    env.roomResponse = () => ({ code: 0, stdout: JSON.stringify({ ...ROOM_FIXTURE, agents: [freshLead, ...ROOM_FIXTURE.agents] }), stderr: "" });
    env.leadResponse = () => {
      env.liveTerminals = [
        { address: "t35a", title: "Lead", labels: { project: "ai" } },
        { address: "t29a", title: "UI Worker", labels: { project: "ai" } },
      ];
      return { code: 0, stdout: JSON.stringify({ slug: "ai", terminal: "t35a", taskId: "tsk_lead_2", status: "ok", woken: true }), stderr: "" };
    };
    env.runs.length = 0;
    fire(find(rlIns.render(rlcx), "t3-ins-reload-lead"), "on_click", {}, rlcx);
    await rlcx.flush();
    assert.equal(find(rlIns.render(rlcx), "t3-ins-reload-err"), null, "error banner cleared after successful reload");
    assert.ok(env.runs.some(([name]) => name === "t3-project.refresh@ai"), "successful reload triggers panel refresh");
    assert.equal(rlIns.insTaskId, "tsk_lead_2", "inspector re-points to newly reloaded Lead taskId");
    assert.ok(strings(find(rlIns.render(rlcx), "t3-ins-title")).includes("Lead shift #5"), "inspector renders new Lead title");

    // Success without taskId (terminal only): refreshes room and re-points to live Lead matching returned terminal
    const freshLead3 = { ...freshLead, taskId: "term:t35b", title: "Lead shift #6", terminal: "t35b" };
    env.roomResponse = () => ({ code: 0, stdout: JSON.stringify({ ...ROOM_FIXTURE, agents: [freshLead3, ...ROOM_FIXTURE.agents] }), stderr: "" });
    env.leadResponse = () => {
      env.liveTerminals = [{ address: "t35b", title: "Lead", labels: { project: "ai" } }];
      return { code: 0, stdout: JSON.stringify({ slug: "ai", terminal: "t35b", status: "ok", woken: true }), stderr: "" };
    };
    fire(find(rlIns.render(rlcx), "t3-ins-reload-lead"), "on_click", {}, rlcx);
    await rlcx.flush();
    assert.equal(rlIns.insTaskId, "term:t35b", "inspector resolves and re-points to live Lead by terminal when taskId omitted");
    assert.ok(strings(find(rlIns.render(rlcx), "t3-ins-title")).includes("Lead shift #6"), "inspector renders terminal-matched Lead");

    env.liveTerminals = prevTerms;
    env.leadResponse = null;
    env.roomResponse = () => ({ code: 0, stdout: JSON.stringify(ROOM_FIXTURE), stderr: "" });
    env.currentProps = {};
  }

  // ---- 9. Option 2 Context tab: wide split, narrow preview, interactive Lead/Worker toggles, Apply changes & Reload Lead ----
  {
    let liveProfile = JSON.parse(JSON.stringify(CONTEXT_PROFILE_FIXTURE));
    const recomputeMcps = (role, sec) => {
      const names = (liveProfile.mcpServers || []).map((s) => s.name);
      const mode = sec.mcp || "";
      const allow = sec.mcpServers || [];
      const exc = sec.excludeMcps || [];
      if (allow.length === 0 && (mode === "none" || (role === "worker" && mode === ""))) {
        sec.resolvedMcps = [];
        sec.noMcp = true;
        return;
      }
      const restrictive = allow.length > 0 || exc.length > 0;
      sec.resolvedMcps = names.filter((n) => (allow.length === 0 || allow.includes(n)) && !exc.includes(n));
      sec.noMcp = restrictive && sec.resolvedMcps.length === 0;
    };
    env.configSetResponse = (args) => {
      const key = args[3];
      const [sec, field] = key.split(".");
      liveProfile = JSON.parse(JSON.stringify(liveProfile));
      if (field === "mcp") {
        liveProfile[sec][field] = sec === "workerDefaults" && !args[4] ? "none" : (args[4] || "");
      } else {
        liveProfile[sec][field] = args[4] ? args[4].split(",").filter(Boolean) : [];
      }
      if (sec === "lead") {
        const filtered = liveProfile.lead.skillCategories.length > 0 || liveProfile.lead.skills.length > 0 || liveProfile.lead.excludeSkills.length > 0;
        liveProfile.lead.skillMode = filtered ? "filtered" : "all";
        const exc = new Set(liveProfile.lead.excludeSkills);
        const inc = new Set(liveProfile.lead.skills);
        const cats = new Set(liveProfile.lead.skillCategories);
        liveProfile.lead.resolvedSkills = liveProfile.skills
          .filter((s) => !exc.has(s.name) && (!s.manualOnly || inc.has(s.name)) && (inc.has(s.name) || cats.size === 0 || cats.has(s.category)))
          .map((s) => s.name);
        liveProfile.lead.effectiveExcludeTools = liveProfile.lead.excludeTools.filter((x) => !liveProfile.lead.allowTools.includes(x));
        recomputeMcps("lead", liveProfile.lead);
      } else {
        const effCats = liveProfile.workerDefaults.skillCategories.length ? liveProfile.workerDefaults.skillCategories : liveProfile.defaultWorkerCategories;
        liveProfile.workerDefaults.effectiveSkillCategories = effCats;
        const exc = new Set(liveProfile.workerDefaults.excludeSkills);
        const inc = new Set(liveProfile.workerDefaults.skills);
        liveProfile.workerDefaults.resolvedSkills = liveProfile.skills
          .filter((s) => !exc.has(s.name) && (!s.manualOnly || inc.has(s.name)) && (inc.has(s.name) || effCats.includes(s.category)))
          .map((s) => s.name);
        const base = liveProfile.workerDefaults.excludeTools.length ? liveProfile.workerDefaults.excludeTools : liveProfile.knownToolPatterns;
        liveProfile.workerDefaults.effectiveExcludeTools = base.filter((x) => !liveProfile.workerDefaults.allowTools.includes(x));
        recomputeMcps("worker", liveProfile.workerDefaults);
      }
      return { code: 0, stdout: JSON.stringify({ slug: "ai", key, changed: true, contextProfile: liveProfile, contextBudget: SHOW_FIXTURE.contextBudget }), stderr: "" };
    };

    const ctxPanel = new Project();
    const ccx = makeCx();
    ctxPanel.init({}, ccx);
    ctxPanel.width = 1200;
    ctxPanel.look(ccx);
    await ccx.flush();
    ctxPanel.setTab("context", ccx);

    // Wide mode: 2-column split defaulting to ONBOARDING.md preview on the right + token readouts throughout Context
    let cTree = ctxPanel.render(ccx);
    assert.ok(find(cTree, "t3-ctx-split"), "wide Context tab renders 2-column split");
    assert.ok(find(cTree, "t3-ctx-target-lead") && find(cTree, "t3-ctx-target-worker"), "Lead and Worker defaults targets present");
    assert.ok(find(cTree, "t3-ctx-target-live-t29a"), "live worker pill rendered from Herdr terminals");
    assert.equal(find(cTree, "t3-ctx-preview-pane"), null, "the settings have the room until something is opened");
    assert.ok(strings(find(cTree, "t3-ctx-sec-start-right")).includes("~2.0k / ~4.1k tok"), "Project context header displays estimated tokens");
    assert.match(labelOf(ctxPanel, "t3-ctx-sec-start-right", ccx), /Added on top by nexus · ~2,048 tokens \(8\.0 KB, ~4 B\/tok\)/, "Project context tooltip shows subtitle and exact tokens and KB");
    assert.ok(strings(find(cTree, "t3-ctx-doc-contract")).includes("~1.0k tok"), "startup doc Contract displays tokens");
    assert.ok(strings(find(cTree, "t3-ctx-doc-openWork")).includes("~250 tok"), "startup doc Open work displays tokens");
    assert.ok(strings(find(cTree, "t3-ctx-doc-onboarding")).includes("~500 tok"), "startup doc ONBOARDING.md displays tokens");
    assert.ok(strings(find(cTree, "t3-ctx-doc-memory")).includes("~173 tok"), "startup doc MEMORY.md displays tokens");
    assert.ok(strings(find(cTree, "t3-ctx-doc-artifacts")).includes("0 tok"), "0-byte startup doc displays 0 tok");

    // Section 2: Harness context (Pi) right below Project context — files, skipped pill, role switch, missing fallback
    assert.ok(find(cTree, "t3-ctx-sec-harness"), "Harness context section rendered");
    assert.ok(strings(find(cTree, "t3-ctx-sec-harness")).includes("Loaded by Pi"), "Harness context title includes harness name");
    assert.ok(strings(find(cTree, "t3-ctx-sec-harness-right")).includes("~1.9k tok"), "Lead harness context header displays total tokens");
    assert.match(labelOf(ctxPanel, "t3-ctx-sec-harness-right", ccx), /7\.2 KB/, "Harness context header tooltip includes exact KB");
    assert.ok(strings(find(cTree, "t3-ctx-hf-0")).includes("Global AGENTS.md") && strings(find(cTree, "t3-ctx-hf-0")).includes("global"));
    assert.ok(strings(find(cTree, "t3-ctx-hf-1")).includes("SOUL.md") && strings(find(cTree, "t3-ctx-hf-skip-1")).includes("skipped"));
    assert.ok(strings(find(cTree, "t3-ctx-hf-tok-1")).includes("0 tok"), "skipped harness file shows 0 tok");
    assert.ok(strings(find(cTree, "t3-ctx-hf-2")).includes("agents2/AGENTS.md") && strings(find(cTree, "t3-ctx-hf-2")).includes("folder"));
    assert.equal(find(cTree, "t3-ctx-harness-worker-note"), null, "Lead does not show worker repo note");

    // Clicking a harness file opens read-only preview and survives refreshRoots
    fire(find(cTree, "t3-ctx-hf-0"), "on_click", {}, ccx);
    assert.equal(ctxPanel.browser.state.preview?.id, "harness:file:/h/.pi/agent/AGENTS.md");
    assert.equal(ctxPanel.browser.previewNode()?.editable, false, "harness file opens read-only");
    assert.ok(strings(find(ctxPanel.render(ccx), "t3-ctx-preview-pane")).includes("Global AGENTS.md"), "wide split previews Global AGENTS.md");
    ctxPanel.refreshRoots(ccx);
    assert.equal(ctxPanel.browser.state.preview?.id, "harness:file:/h/.pi/agent/AGENTS.md", "harness file preview survives refreshRoots");

    // nexus also reports extensions and prompt templates; the tab leaves them out.
    assert.ok(!strings(cTree).some((s) => /skill-diet|spawn-lead/.test(s)), "no extensions or prompt templates listed");

    // Switching to Worker defaults swaps to workerDefaults files + shows worker repo note
    fire(find(ctxPanel.render(ccx), "t3-ctx-target-worker"), "on_click", {}, ccx);
    cTree = ctxPanel.render(ccx);
    assert.ok(strings(find(cTree, "t3-ctx-sec-harness-right")).includes("~1.1k tok"), "Worker defaults shows worker harness token total");
    assert.ok(find(cTree, "t3-ctx-hf-0"), "Worker defaults shows Global AGENTS.md");
    assert.equal(find(cTree, "t3-ctx-hf-2"), null, "Worker defaults omits Lead-only folder AGENTS.md");
    assert.ok(strings(find(cTree, "t3-ctx-harness-worker-note")).includes("Plus AGENTS.md from the spawned worker repo/worktree."));

    // Missing harnessContext (older nexus) omits Harness context section cleanly
    const savedHC = ctxPanel.project.contextProfile.harnessContext;
    ctxPanel.project.contextProfile = { ...ctxPanel.project.contextProfile, harnessContext: undefined };
    assert.equal(find(ctxPanel.render(ccx), "t3-ctx-sec-harness"), null, "older nexus without harnessContext renders cleanly without Harness context section");
    ctxPanel.project.contextProfile = { ...ctxPanel.project.contextProfile, harnessContext: savedHC };

    // Return to Lead target & ONBOARDING.md before continuing with existing assertions
    fire(find(ctxPanel.render(ccx), "t3-ctx-target-lead"), "on_click", {}, ccx);
    ctxPanel.openContextFile("core:/h/.projects/ai/ONBOARDING.md", ccx);
    cTree = ctxPanel.render(ccx);
    // The project's page: its documents, folders, links and files.
    fire(find(cTree, "t3-ctx-target-project"), "on_click", {}, ccx);
    cTree = ctxPanel.render(ccx);
    assert.ok(!ctxPanel.browser.isPreviewOpen(), "picking another closes what was open for the last");
    assert.ok(strings(find(cTree, "t3-ctx-core")).includes("ONBOARDING.md") && find(cTree, "t3-ctx-folders"));
    assert.ok(strings(find(cTree, "t3-ctx-link-0")).includes("~225 tok"), "Opened on demand link displays tokens");
    fire(find(cTree, "t3-ctx-target-lead"), "on_click", {}, ccx);

    // Preview prompt button: busy label, error display, then opens read-only compiled Lead prompt surviving refreshRoots
    let releaseCompile;
    env.contextResponse = () => new Promise((resolve) => { releaseCompile = resolve; });
    fire(find(ctxPanel.render(ccx), "t3-ctx-preview-prompt"), "on_click", {}, ccx);
    await new Promise((r) => setImmediate(r));
    const busyCompileBtn = find(ctxPanel.render(ccx), "t3-ctx-preview-prompt");
    assert.ok(strings(busyCompileBtn).includes("Compiling…"), "Preview prompt button shows Compiling… while running");
    assert.equal(busyCompileBtn.handlers?.on_click, undefined, "Preview prompt button disabled while compiling");
    assert.deepEqual(plain(env.execs.at(-1)), ["nexus", ["context", "ai", "--role", "lead", "--write", "--json"]]);

    releaseCompile({ code: 1, stdout: "", stderr: "Error [IO]: disk full" });
    await ccx.flush();
    assert.ok(strings(find(ctxPanel.render(ccx), "t3-ctx-compile-err")).includes("disk full"), "compile CLI error displays cleanly");

    env.contextResponse = null;
    fire(find(ctxPanel.render(ccx), "t3-ctx-preview-prompt"), "on_click", {}, ccx);
    await ccx.flush();
    assert.equal(find(ctxPanel.render(ccx), "t3-ctx-compile-err"), null, "compile error clears on retry success");
    assert.equal(ctxPanel.browser.state.preview?.id, "prompt:lead");
    assert.equal(ctxPanel.browser.previewNode()?.editable, false, "compiled Lead prompt is read-only");
    assert.equal(ctxPanel.browser.previewNode()?.path, "/tmp/nexus-context-ai-lead.md");
    assert.ok(strings(find(ctxPanel.render(ccx), "t3-ctx-preview-pane")).includes("Compiled Lead prompt (~4.1k tok)"), "wide split renders compiled Lead prompt");
    ctxPanel.refreshRoots(ccx);
    assert.equal(ctxPanel.browser.state.preview?.id, "prompt:lead", "compiled prompt preview survives refreshRoots/rebuildRows");

    // Clicking generated rows (Contract / Open work) also compiles & opens the prompt preview for active role
    ctxPanel.openContextFile("core:/h/.projects/ai/ONBOARDING.md", ccx);
    fire(find(ctxPanel.render(ccx), "t3-ctx-doc-contract"), "on_click", {}, ccx);
    await ccx.flush();
    assert.deepEqual(plain(env.execs.at(-1)), ["nexus", ["context", "ai", "--role", "lead", "--write", "--json"]]);
    assert.equal(ctxPanel.browser.state.preview?.id, "prompt:lead", "clicking Contract compiles and previews Lead prompt");

    ctxPanel.openContextFile("core:/h/.projects/ai/ONBOARDING.md", ccx);
    fire(find(ctxPanel.render(ccx), "t3-ctx-doc-openWork"), "on_click", {}, ccx);
    await ccx.flush();
    assert.equal(ctxPanel.browser.state.preview?.id, "prompt:lead", "clicking Open work compiles and previews Lead prompt");

    // Re-open ONBOARDING.md before continuing with skill toggle tests
    ctxPanel.openContextFile("core:/h/.projects/ai/ONBOARDING.md", ccx);
    cTree = ctxPanel.render(ccx);

    // Expand writing-style category and toggle off `writing` skill on Lead -> writes lead.excludeSkills and opens Apply changes + Revert banner!
    fire(find(cTree, "t3-ctx-cat-open-writing-style"), "on_click", {}, ccx);
    cTree = ctxPanel.render(ccx);
    assert.ok(find(cTree, "t3-ctx-skill-toggle-writing"), "expanding category reveals individual skill toggle");
    assert.ok(find(cTree, "t3-ctx-skill-open-writing"), "skill row exposes separate click target to preview SKILL.md");
    const previewBeforeCheckbox = ctxPanel.browser.state.preview?.id;
    fire(find(cTree, "t3-ctx-skill-toggle-writing"), "on_click", {}, ccx);
    await ccx.flush();
    assert.deepEqual(plain(env.execs.at(-1)), ["nexus", ["config", "set", "ai", "lead.excludeSkills", "writing", "--json"]]);
    assert.equal(ctxPanel.browser.state.preview?.id, previewBeforeCheckbox, "clicking skill checkbox toggles without changing preview");
    cTree = ctxPanel.render(ccx);
    assert.ok(find(cTree, "t3-ctx-apply-bar"), "Lead edit surfaces Apply changes banner");
    assert.ok(find(cTree, "t3-ctx-revert"), "Revert button appears beside Apply changes when Lead config differs from baseline");
    assert.ok(strings(find(cTree, "t3-ctx-apply-text")).includes("Lead context changed"));
    assert.ok(find(cTree, "t3-ctx-reset"), "Reset defaults link shown when Lead has custom overrides");

    // Toggling `writing` back ON returns Lead to baseline -> Apply changes banner disappears automatically!
    fire(find(cTree, "t3-ctx-skill-toggle-writing"), "on_click", {}, ccx);
    await ccx.flush();
    assert.deepEqual(plain(env.execs.at(-1)), ["nexus", ["config", "set", "ai", "lead.excludeSkills", "", "--json"]]);
    assert.equal(ctxPanel.leadContextDirty.dirty, false, "toggling skill off and back on clears dirty state");
    assert.equal(find(ctxPanel.render(ccx), "t3-ctx-apply-bar"), null, "Apply changes banner disappears when diff against baseline is empty");

    // Toggle `writing` off again, then click Reset defaults -> returns to baseline -> banner clears automatically!
    fire(find(ctxPanel.render(ccx), "t3-ctx-skill-toggle-writing"), "on_click", {}, ccx);
    await ccx.flush();
    assert.ok(find(ctxPanel.render(ccx), "t3-ctx-apply-bar"), "banner shown after disabling writing");
    fire(find(ctxPanel.render(ccx), "t3-ctx-reset"), "on_click", {}, ccx);
    await ccx.flush();
    assert.equal(ctxPanel.leadContextDirty.dirty, false, "Reset defaults back to baseline clears dirty state");
    assert.equal(find(ctxPanel.render(ccx), "t3-ctx-apply-bar"), null, "Reset defaults back to baseline clears Apply changes banner");

    // Toggle `writing` off again, then click Revert -> writes baseline keys back via nexus config set and clears banner!
    fire(find(ctxPanel.render(ccx), "t3-ctx-skill-toggle-writing"), "on_click", {}, ccx);
    await ccx.flush();
    assert.ok(find(ctxPanel.render(ccx), "t3-ctx-revert"), "Revert button shown for pending Lead skill edit");
    fire(find(ctxPanel.render(ccx), "t3-ctx-revert"), "on_click", {}, ccx);
    await ccx.flush();
    assert.deepEqual(plain(env.execs.at(-1)), ["nexus", ["config", "set", "ai", "lead.excludeSkills", "", "--json"]]);
    assert.equal(ctxPanel.leadContextDirty.dirty, false, "Revert clears dirty state");
    assert.equal(find(ctxPanel.render(ccx), "t3-ctx-apply-bar"), null, "Revert clears Apply changes banner");

    // Clicking skill name opens SKILL.md preview WITHOUT toggling the skill (wide mode + survives setRoots refresh)
    const execCountBeforeSkillOpen = env.execs.length;
    fire(find(ctxPanel.render(ccx), "t3-ctx-skill-open-writing"), "on_click", {}, ccx);
    assert.equal(env.execs.length, execCountBeforeSkillOpen, "clicking skill name does NOT invoke nexus config set");
    assert.equal(ctxPanel.browser.state.preview?.id, "skill:writing");
    assert.equal(ctxPanel.browser.previewNode()?.editable, false, "global generated skill opens read-only");
    assert.ok(strings(find(ctxPanel.render(ccx), "t3-ctx-preview-pane")).includes("writing · SKILL.md"), "wide mode previews skill SKILL.md on the right");
    // Refreshing roots must NOT drop the external SKILL.md preview
    ctxPanel.refreshRoots(ccx);
    assert.equal(ctxPanel.browser.state.preview?.id, "skill:writing", "SKILL.md preview survives refreshRoots/rebuildRows");

    // Project-local skill opens with editable: true
    fire(find(ctxPanel.render(ccx), "t3-ctx-cat-open-development"), "on_click", {}, ccx);
    fire(find(ctxPanel.render(ccx), "t3-ctx-skill-open-local-helper"), "on_click", {}, ccx);
    assert.equal(ctxPanel.browser.previewNode()?.editable, true, "project-local skill opens editable");

    // Toggle `writing` off again to test Apply changes reload flow
    fire(find(ctxPanel.render(ccx), "t3-ctx-skill-toggle-writing"), "on_click", {}, ccx);
    await ccx.flush();
    cTree = ctxPanel.render(ccx);

    // Clicking Apply changes runs nexus lead --reload --focus --json with 45000ms timeout; guard error shows inline, then retry succeeds!
    let releaseApply;
    env.leadResponse = () => new Promise((resolve) => { releaseApply = resolve; });
    fire(find(cTree, "t3-ctx-apply"), "on_click", {}, ccx);
    await new Promise((r) => setImmediate(r));
    assert.ok(strings(find(ctxPanel.render(ccx), "t3-ctx-apply")).includes("Reloading…"), "Apply changes shows Reloading… while busy");
    const applyCall = env.execOpts.findLast(([c, a]) => c === "nexus" && a[0] === "lead");
    assert.deepEqual(plain(applyCall[1]), ["lead", "ai", "--reload", "--focus", "--json"]);
    assert.ok(applyCall[2]?.timeout >= 45000, "Apply changes uses >= 45000ms timeout");

    releaseApply({ code: 1, stdout: "", stderr: "Error [CONFLICT]: Lead is currently working" });
    await ccx.flush();
    assert.ok(strings(find(ctxPanel.render(ccx), "t3-ctx-apply-err")).includes("Lead is currently working"), "reload guard error renders inline");

    env.leadResponse = () => ({ code: 0, stdout: JSON.stringify({ slug: "ai", terminal: "t38a", taskId: "tsk_lead_9", status: "ok" }), stderr: "" });
    fire(find(ctxPanel.render(ccx), "t3-ctx-apply"), "on_click", {}, ccx);
    await ccx.flush();
    assert.equal(ctxPanel.leadContextDirty.dirty, false, "successful Apply changes clears dirty state");
    assert.equal(find(ctxPanel.render(ccx), "t3-ctx-apply-bar"), null, "Apply changes bar disappears after reload");

    // Offline Lead shows "Saved · applies when Lead wakes" + Wake Lead button (and hides Revert when only doc edits are pending)
    const prevTerms2 = env.liveTerminals;
    env.liveTerminals = [prevTerms2[1]];
    ctxPanel.leadContextDirty = { dirty: true, items: ["ONBOARDING.md"], hasConfigChanges: false, hasDocChanges: true, docs: ["ONBOARDING.md"] };
    cTree = ctxPanel.render(ccx);
    assert.ok(strings(find(cTree, "t3-ctx-apply-text")).includes("Saved · applies when Lead wakes"));
    assert.ok(find(cTree, "t3-ctx-wake-lead"), "offline Lead offers Wake Lead button");
    assert.equal(find(cTree, "t3-ctx-revert"), null, "Revert hidden when only doc edits are pending");
    env.liveTerminals = prevTerms2;
    ctxPanel.leadContextDirty = { dirty: false, items: [], hasConfigChanges: false, hasDocChanges: false, docs: [] };

    // Worker defaults: split Tool policy rows (pill toggles WITHOUT changing preview; name opens tool explainer WITHOUT toggling)
    fire(find(ctxPanel.render(ccx), "t3-ctx-target-worker"), "on_click", {}, ccx);

    // Worker defaults: clicking Preview prompt / Contract runs --role worker
    fire(find(ctxPanel.render(ccx), "t3-ctx-doc-contract"), "on_click", {}, ccx);
    await ccx.flush();
    assert.deepEqual(plain(env.execs.at(-1)), ["nexus", ["context", "ai", "--role", "worker", "--write", "--json"]]);
    assert.equal(ctxPanel.browser.state.preview?.id, "prompt:worker", "Worker defaults compiles Worker prompt");
    assert.ok(strings(find(ctxPanel.render(ccx), "t3-ctx-preview-pane")).includes("Compiled Worker prompt (~3.4k tok)"));

    // Clicking the pill toggles mpl_render WITHOUT changing the active preview!
    const previewBeforePill = ctxPanel.browser.state.preview?.id;
    let pillStopped = 0;
    const prevStop = ccx.stop_propagation;
    ccx.stop_propagation = () => { pillStopped++; };
    assert.equal(find(ctxPanel.render(ccx), "t3-ctx-tool-mpl_render").handlers?.on_click, undefined, "outer tool row does not toggle on click");
    fire(find(ctxPanel.render(ccx), "t3-ctx-tool-toggle-mpl_render"), "on_click", {}, ccx);
    ccx.stop_propagation = prevStop;
    await ccx.flush();
    assert.ok(pillStopped >= 1, "tool pill stops click propagation");
    assert.deepEqual(plain(env.execs.at(-1)), ["nexus", ["config", "set", "ai", "workerDefaults.allowTools", "mpl_render", "--json"]]);
    assert.equal(ctxPanel.browser.state.preview?.id, previewBeforePill, "clicking tool pill does NOT open/change preview");
    assert.ok(strings(find(ctxPanel.render(ccx), "t3-ctx-saved")).includes("Saved · applies to next worker spawn"));

    // Clicking the tool name opens the read-only tool explainer preview WITHOUT toggling!
    const execsBeforeToolInspect = env.execs.length;
    fire(find(ctxPanel.render(ccx), "t3-ctx-tool-open-plannotator_"), "on_click", {}, ccx);
    assert.equal(env.execs.length, execsBeforeToolInspect, "clicking tool name does NOT call nexus config set");
    assert.equal(ctxPanel.browser.state.preview?.id, "tool:plannotator*");
    const toolPvTree = find(ctxPanel.render(ccx), "t3-ctx-tool-pv");
    assert.ok(toolPvTree, "tool explainer card renders in preview pane");
    assert.ok(strings(find(toolPvTree, "t3-ctx-tool-pv-pattern")).includes("plannotator*"));
    assert.ok(strings(find(toolPvTree, "t3-ctx-tool-pv-status")).includes("excluded"));
    assert.ok(strings(find(toolPvTree, "t3-ctx-tool-pv-summary")).some((s) => s.includes("Plannotator Inbox")));
    assert.ok(strings(find(toolPvTree, "t3-ctx-tool-pv-reason")).some((s) => s.includes("Lead owns the Inbox")));
    assert.ok(strings(find(toolPvTree, "t3-ctx-tool-pv-env")).includes("PLANNOTATOR_INBOX_TOOL=0"));
    assert.ok(strings(find(toolPvTree, "t3-ctx-tool-pv-env")).includes("PLANNOTATOR_AGENT_TOOL=0"));
    ctxPanel.refreshRoots(ccx);
    assert.equal(ctxPanel.browser.state.preview?.id, "tool:plannotator*", "tool explainer preview survives refreshRoots");

    // Toggling the pill while tool explainer is open updates the preview card live!
    fire(find(ctxPanel.render(ccx), "t3-ctx-tool-toggle-plannotator_"), "on_click", {}, ccx);
    await ccx.flush();
    assert.ok(strings(find(ctxPanel.render(ccx), "t3-ctx-tool-pv-status")).includes("allowed"), "tool explainer status updates live when pill toggled");

    // Custom pattern not in knownTools renders clean deterministic fallback
    ctxPanel.openToolInfo("mcp_custom_*", ccx);
    const customPvTree = find(ctxPanel.render(ccx), "t3-ctx-tool-pv");
    assert.ok(find(customPvTree, "t3-ctx-tool-pv-custom"), "custom pattern badge shown");
    assert.ok(strings(find(customPvTree, "t3-ctx-tool-pv-summary")).some((s) => s.includes("mcp_custom_*")));
    assert.ok(strings(find(customPvTree, "t3-ctx-tool-pv-field")).some((s) => s.includes("workerDefaults.")));

    // Live worker pill: read-only display parsed from argv (no checkboxes, pill not clickable, name still inspects, Preview prompt compiles worker role)
    fire(find(ctxPanel.render(ccx), "t3-ctx-target-live-t29a"), "on_click", {}, ccx);
    cTree = ctxPanel.render(ccx);
    assert.equal(find(cTree, "t3-ctx-cat-toggle-development").handlers?.on_click, undefined, "a live worker's skills are read-only");
    assert.equal(find(cTree, "t3-ctx-tool-toggle-plannotator_").handlers?.on_click, undefined, "live worker tool pill is read-only");
    assert.ok(strings(find(cTree, "t3-ctx-live-diffs")).some((s) => s.includes("model claude-fable-5-2")));
    fire(find(cTree, "t3-ctx-preview-prompt"), "on_click", {}, ccx);
    await ccx.flush();
    assert.deepEqual(plain(env.execs.at(-1)), ["nexus", ["context", "ai", "--role", "worker", "--write", "--json"]]);

    // MCP servers section: right under Tool policy, split hit targets, Lead Apply/Revert, Worker toggles, live worker read-only, empty note, narrow preview
    cTree = ctxPanel.render(ccx);
    assert.ok(strings(find(cTree, "t3-ctx-sec-mcps-right")).includes("2 of 3"), "live worker MCP summary reflects mcp__cloudflare_docs__* exclusion");
    assert.equal(find(cTree, "t3-ctx-mcp-toggle-cloudflare-docs").handlers?.on_click, undefined, "live worker MCP pill is read-only");
    // Clicking live worker MCP server name still opens read-only explainer
    fire(find(cTree, "t3-ctx-mcp-open-cloudflare-docs"), "on_click", {}, ccx);
    assert.ok(strings(find(ctxPanel.render(ccx), "t3-ctx-mcp-pv-status")).includes("disabled"));
    assert.ok(strings(find(ctxPanel.render(ccx), "t3-ctx-mcp-pv-target")).includes("Live worker (t29a)"));

    // Switch to Worker defaults: 0 of 3 · off, pill toggles WITHOUT opening preview, name opens explainer WITHOUT toggling
    fire(find(ctxPanel.render(ccx), "t3-ctx-target-worker"), "on_click", {}, ccx);
    ctxPanel.openContextFile("core:/h/.projects/ai/ONBOARDING.md", ccx);
    cTree = ctxPanel.render(ccx);
    assert.ok(strings(find(cTree, "t3-ctx-sec-mcps-right")).includes("0 of 3 · off"), "Worker defaults MCP header shows 0 of 3 · off");
    assert.equal(find(cTree, "t3-ctx-mcp-cloudflare-docs").handlers?.on_click, undefined, "outer MCP row does not toggle on click");
    const previewBeforeMcpPill = ctxPanel.browser.state.preview?.id;
    let mcpPillStopped = 0;
    const prevStopMcp = ccx.stop_propagation;
    ccx.stop_propagation = () => { mcpPillStopped++; };
    fire(find(cTree, "t3-ctx-mcp-toggle-cloudflare-docs"), "on_click", {}, ccx);
    ccx.stop_propagation = prevStopMcp;
    await ccx.flush();
    assert.ok(mcpPillStopped >= 1, "MCP pill stops click propagation");
    assert.deepEqual(plain(env.execs.at(-1)), ["nexus", ["config", "set", "ai", "workerDefaults.mcpServers", "cloudflare-docs", "--json"]]);
    assert.equal(ctxPanel.browser.state.preview?.id, previewBeforeMcpPill, "clicking MCP pill toggles WITHOUT opening/changing preview");
    assert.ok(strings(find(ctxPanel.render(ccx), "t3-ctx-sec-mcps-right")).includes("1 of 3"), "Worker MCP summary updates to 1 of 3");

    // Clicking server name opens read-only MCP explainer WITHOUT calling nexus config set
    const execsBeforeMcpInspect = env.execs.length;
    fire(find(ctxPanel.render(ccx), "t3-ctx-mcp-open-cloudflare-docs"), "on_click", {}, ccx);
    assert.equal(env.execs.length, execsBeforeMcpInspect, "clicking MCP server name does NOT call nexus config set");
    assert.equal(ctxPanel.browser.state.preview?.id, "mcp:cloudflare-docs");
    const mcpPvTree = find(ctxPanel.render(ccx), "t3-ctx-mcp-pv");
    assert.ok(mcpPvTree, "MCP explainer card renders in preview pane");
    assert.ok(strings(find(mcpPvTree, "t3-ctx-mcp-pv-server")).includes("cloudflare-docs"));
    assert.ok(strings(find(mcpPvTree, "t3-ctx-mcp-pv-status")).includes("enabled"));
    assert.ok(strings(find(mcpPvTree, "t3-ctx-mcp-pv-transport")).includes("http"));
    assert.ok(strings(find(mcpPvTree, "t3-ctx-mcp-pv-endpoint")).includes("https://docs.mcp.cloudflare.com/mcp"));
    assert.ok(strings(find(mcpPvTree, "t3-ctx-mcp-pv-pattern")).includes("mcp__cloudflare_docs__*"));
    assert.ok(strings(find(mcpPvTree, "t3-ctx-mcp-pv-exposure")).includes("codemode"));
    assert.ok(strings(find(mcpPvTree, "t3-ctx-mcp-pv-desc")).some((s) => s.includes("Cloudflare developer documentation")));
    assert.ok(strings(find(mcpPvTree, "t3-ctx-mcp-pv-source")).includes("global"));
    assert.ok(strings(find(mcpPvTree, "t3-ctx-mcp-pv-source-path")).includes("~/.pi/agent/mcp.json"));
    ctxPanel.refreshRoots(ccx);
    assert.equal(ctxPanel.browser.state.preview?.id, "mcp:cloudflare-docs", "MCP explainer preview survives refreshRoots");

    // Toggling pill OFF while explainer is open updates status & --no-mcp note live!
    fire(find(ctxPanel.render(ccx), "t3-ctx-mcp-toggle-cloudflare-docs"), "on_click", {}, ccx);
    await ccx.flush();
    assert.ok(strings(find(ctxPanel.render(ccx), "t3-ctx-mcp-pv-status")).includes("disabled"), "MCP explainer updates live when toggled");
    assert.ok(find(ctxPanel.render(ccx), "t3-ctx-mcp-pv-nomcp"), "MCP explainer shows --no-mcp badge when all off");
    assert.ok(find(ctxPanel.render(ccx), "t3-ctx-mcp-pv-nomcp-note"), "MCP explainer shows --no-mcp note when all off");

    // Project-local stdio MCP shows stdio transport & .pi/mcp.json sourcePath
    fire(find(ctxPanel.render(ccx), "t3-ctx-mcp-open-tldraw"), "on_click", {}, ccx);
    assert.ok(strings(find(ctxPanel.render(ccx), "t3-ctx-mcp-pv-transport")).includes("stdio"));
    assert.ok(strings(find(ctxPanel.render(ccx), "t3-ctx-mcp-pv-source")).includes("project"));
    assert.ok(strings(find(ctxPanel.render(ccx), "t3-ctx-mcp-pv-source-path")).includes(".pi/mcp.json"));

    // Lead MCP toggle triggers Apply changes + Revert banner (mcps), and Revert clears it cleanly
    fire(find(ctxPanel.render(ccx), "t3-ctx-target-lead"), "on_click", {}, ccx);
    assert.ok(strings(find(ctxPanel.render(ccx), "t3-ctx-sec-mcps-right")).includes("3 of 3"));
    fire(find(ctxPanel.render(ccx), "t3-ctx-mcp-toggle-notion"), "on_click", {}, ccx);
    await ccx.flush();
    assert.deepEqual(plain(env.execs.at(-1)), ["nexus", ["config", "set", "ai", "lead.excludeMcps", "notion", "--json"]]);
    assert.ok(strings(find(ctxPanel.render(ccx), "t3-ctx-sec-mcps-right")).includes("2 of 3"));
    assert.ok(find(ctxPanel.render(ccx), "t3-ctx-apply-bar"), "Lead MCP toggle shows Apply changes banner");
    assert.ok(strings(find(ctxPanel.render(ccx), "t3-ctx-apply-detail")).some((s) => s.includes("mcps")));
    assert.ok(find(ctxPanel.render(ccx), "t3-ctx-revert"), "Revert shown for Lead MCP change");
    fire(find(ctxPanel.render(ccx), "t3-ctx-revert"), "on_click", {}, ccx);
    await ccx.flush();
    assert.equal(ctxPanel.leadContextDirty.dirty, false, "Revert clears Lead MCP dirty state");
    assert.equal(find(ctxPanel.render(ccx), "t3-ctx-apply-bar"), null, "Revert clears Apply changes banner");

    // Empty mcpServers renders calm quiet note
    const savedMcps = ctxPanel.project.contextProfile.mcpServers;
    ctxPanel.project.contextProfile = { ...ctxPanel.project.contextProfile, mcpServers: [] };
    assert.ok(strings(find(ctxPanel.render(ccx), "t3-ctx-mcps-empty")).includes("No MCP servers configured in ~/.pi/agent/mcp.json"));
    ctxPanel.project.contextProfile = { ...ctxPanel.project.contextProfile, mcpServers: savedMcps };

    // Project files stand in the page itself: a scroller of their own would trap the wheel.
    fire(find(ctxPanel.render(ccx), "t3-ctx-target-project"), "on_click", {}, ccx);
    cTree = ctxPanel.render(ccx);
    assert.ok(find(cTree, "t3-fb-filter-stub") && find(cTree, "t3-ctx-files-rows") && find(cTree, "t3-fb-row-stub-0"), "Project files embeds filter bar & inline rows");
    assert.equal(find(cTree, "t3-fb-tree-stub"), null, "Project files does not nest renderTree/scrollList inside the rail scrollbar");
    const countScrollbars = (node) => {
      if (!node || typeof node !== "object") return 0;
      const own = node.style && ("overflow_y_scrollbar" in node.style || "overflow_y_scroll" in node.style) ? 1 : 0;
      return own + (node.items ?? []).reduce((n, c) => n + countScrollbars(c), 0);
    };
    assert.deepEqual(["t3-ctx-rail", "t3-ctx-detail"].map((id) => countScrollbars(find(cTree, id))), [1, 1], "the list and the settings each scroll once");

    // Narrow mode (< 620px): single column; clicking a doc OR a skill name opens full-width preview; Back returns to Context rail
    ctxPanel.width = 380;
    ctxPanel.browser.closePreview(ccx);
    cTree = ctxPanel.render(ccx);
    assert.equal(find(cTree, "t3-ctx-split"), null, "narrow Context tab is single column");
    const narrowBody = find(cTree, "t3-project-context-body");
    assert.equal(narrowBody?.style?.min_h, 0, "narrow Context body preserves min_h(0)");
    assert.equal(countScrollbars(narrowBody), 1, "narrow Context body has exactly one scrollbar (no nested scroll)");
    // The picker unfolds the list, and folds once one is picked.
    fire(find(cTree, "t3-ctx-picker-row"), "on_click", {}, ccx);
    fire(find(ctxPanel.render(ccx), "t3-ctx-target-lead"), "on_click", {}, ccx);
    cTree = ctxPanel.render(ccx);
    assert.ok(!find(cTree, "t3-ctx-targets") && strings(find(cTree, "t3-ctx-picker")).includes("Lead"));
    fire(find(cTree, "t3-ctx-doc-onboarding"), "on_click", {}, ccx);
    cTree = ctxPanel.render(ccx);
    assert.ok(find(cTree, "t3-fb-preview-stub"), "clicking doc in narrow Context opens full-width preview");
    ctxPanel.browser.closePreview(ccx);
    assert.equal(ctxPanel.tab, "context", "closing narrow preview returns cleanly to Context rail");
    assert.ok(find(ctxPanel.render(ccx), "t3-ctx-page"), "Context rail visible again after Back");

    // Narrow mode: clicking skill name opens full-pane SKILL.md preview and Back returns to Context rail
    fire(find(ctxPanel.render(ccx), "t3-ctx-skill-open-writing"), "on_click", {}, ccx);
    cTree = ctxPanel.render(ccx);
    assert.ok(strings(find(cTree, "t3-fb-preview-stub")).includes("writing · SKILL.md"), "narrow mode opens full-pane SKILL.md preview");
    ctxPanel.browser.closePreview(ccx);
    assert.equal(ctxPanel.tab, "context", "closing narrow SKILL.md preview returns to Context");
    assert.ok(find(ctxPanel.render(ccx), "t3-ctx-page"), "Context rail visible again after closing SKILL.md preview");

    // Narrow mode: clicking harness file opens full-pane read-only preview and Back returns cleanly to Context
    fire(find(ctxPanel.render(ccx), "t3-ctx-hf-0"), "on_click", {}, ccx);
    assert.ok(strings(find(ctxPanel.render(ccx), "t3-fb-preview-stub")).includes("Global AGENTS.md"), "narrow mode opens full-pane harness file preview");
    ctxPanel.browser.closePreview(ccx);
    assert.equal(ctxPanel.tab, "context");
    assert.ok(find(ctxPanel.render(ccx), "t3-ctx-page"), "Context rail visible again after closing harness file preview");

    // Narrow mode: Preview prompt opens full-pane compiled markdown preview and Back returns cleanly to Context
    fire(find(ctxPanel.render(ccx), "t3-ctx-preview-prompt"), "on_click", {}, ccx);
    await ccx.flush();
    cTree = ctxPanel.render(ccx);
    assert.ok(strings(find(cTree, "t3-fb-preview-stub")).includes("Compiled Lead prompt (~4.1k tok)"), "narrow mode opens full-pane compiled prompt preview");
    ctxPanel.browser.closePreview(ccx);
    assert.equal(ctxPanel.tab, "context");
    assert.ok(find(ctxPanel.render(ccx), "t3-ctx-page"), "Context rail visible again after closing compiled prompt preview");

    // Narrow mode: clicking tool name opens full-pane tool explainer card and its Back button returns cleanly to Context
    fire(find(ctxPanel.render(ccx), "t3-ctx-tool-open-plannotator_"), "on_click", {}, ccx);
    cTree = ctxPanel.render(ccx);
    assert.ok(find(cTree, "t3-ctx-tool-pv"), "narrow mode renders full-pane tool explainer card");
    fire(find(cTree, "t3-ctx-tool-pv-back"), "on_click", {}, ccx);
    assert.equal(ctxPanel.tab, "context");
    assert.ok(find(ctxPanel.render(ccx), "t3-ctx-page"), "Context rail visible again after Back from tool explainer");

    // Narrow mode: clicking MCP server name opens full-pane MCP explainer card and its Back button returns cleanly to Context
    fire(find(ctxPanel.render(ccx), "t3-ctx-mcp-open-cloudflare-docs"), "on_click", {}, ccx);
    cTree = ctxPanel.render(ccx);
    assert.ok(find(cTree, "t3-ctx-mcp-pv"), "narrow mode renders full-pane MCP explainer card");
    fire(find(cTree, "t3-ctx-mcp-pv-back"), "on_click", {}, ccx);
    assert.equal(ctxPanel.tab, "context");
    assert.ok(find(ctxPanel.render(ccx), "t3-ctx-page"), "Context rail visible again after Back from MCP explainer");

    // Saving ONBOARDING.md via saveFileEdit marks Lead context dirty (and keeps Revert hidden since only docs changed); saving an artifact does not
    ctxPanel.leadContextDirty = { dirty: false, items: [], hasConfigChanges: false, hasDocChanges: false, docs: [] };
    ctxPanel.fileEdit = {
      id: "core:/h/.projects/ai/ONBOARDING.md",
      file: { name: "ONBOARDING.md", abs: "/h/.projects/ai/ONBOARDING.md" },
      original: "# Old",
      editor: { value: () => "# Updated", release() {} },
      dirty: true,
      saving: false,
      error: "",
    };
    ctxPanel.saveFileEdit(ccx);
    await ccx.flush();
    assert.equal(ctxPanel.leadContextDirty.dirty, true, "saving ONBOARDING.md marks Lead context dirty");
    assert.equal(ctxPanel.leadContextDirty.hasConfigChanges, false, "doc-only edit has hasConfigChanges: false");
    assert.ok(ctxPanel.leadContextDirty.items.includes("ONBOARDING.md"));
    assert.equal(find(ctxPanel.render(ccx), "t3-ctx-revert"), null, "Revert stays hidden for doc-only edit");

    // Combined doc + skill edit: clicking Revert restores skill config, hides Revert, and keeps Apply changes for ONBOARDING.md!
    fire(find(ctxPanel.render(ccx), "t3-ctx-skill-toggle-writing"), "on_click", {}, ccx);
    await ccx.flush();
    assert.ok(find(ctxPanel.render(ccx), "t3-ctx-revert"), "Revert appears once skill config also diverges");
    fire(find(ctxPanel.render(ccx), "t3-ctx-revert"), "on_click", {}, ccx);
    await ccx.flush();
    assert.equal(ctxPanel.leadContextDirty.dirty, true, "Apply changes stays shown for pending ONBOARDING.md edit after Revert");
    assert.equal(ctxPanel.leadContextDirty.hasConfigChanges, false, "config diff cleared after Revert");
    assert.equal(find(ctxPanel.render(ccx), "t3-ctx-revert"), null, "Revert hides once only doc edit remains");
    assert.ok(find(ctxPanel.render(ccx), "t3-ctx-apply-bar"), "Apply changes banner stays shown for ONBOARDING.md");

    ctxPanel.leadContextDirty = { dirty: false, items: [], hasConfigChanges: false, hasDocChanges: false, docs: [] };
    ctxPanel.fileEdit = {
      id: "art:/h/.projects/ai/artifacts/handoffs/control-room.md",
      file: { name: "control-room.md", abs: "/h/.projects/ai/artifacts/handoffs/control-room.md" },
      original: "# Old",
      editor: { value: () => "# Updated", release() {} },
      dirty: true,
      saving: false,
      error: "",
    };
    ctxPanel.saveFileEdit(ccx);
    await ccx.flush();
    assert.equal(ctxPanel.leadContextDirty.dirty, false, "saving an artifact does not mark Lead context dirty");

    // A crew role's settings: only its own differences, written over what was read, and taken back when nexus won't have them.
    {
      const file = "/h/.projects/ai/crew/janitor/role.json", role = { schemaVersion: 1, id: "janitor", triggers: [{ kind: "schedule", expr: "0 21 * * *" }], writes: "branch", budget: { timeout: "2h" } };
      const text = `${JSON.stringify(role, null, 2)}\n`, disk = { [file]: text, "/h/.projects/ai/crew/janitor/ROLE.md": "Tidy." }, writes = [], crewWas = env.crewResponse;
      env.readFile = async (f) => { if (!(f in disk)) throw new Error("ENOENT"); return disk[f]; };
      env.writeFile = async (f, next, was) => { if (disk[f] !== was) throw new Error("stale"); writes.push(f); disk[f] = next; };
      let refuses = "";
      env.crewResponse = () => (refuses ? { code: 1, stdout: "", stderr: refuses } : { code: 0, stdout: '{"role":{}}', stderr: "" });
      const show = () => { ctxPanel.room = { ...ctxPanel.room, crew: [{ id: "janitor", title: "Janitor", writes: "branch", triggers: ["schedule"], schedule: "0 21 * * *", clockworkState: "enabled", model: "a/b" }, { id: "plain", title: "Plain", writes: "none", triggers: ["lead"] }] }; return ctxPanel.render(ccx); };
      const press = async (id) => { fire(find(show(), id), "on_click", {}, ccx); await ccx.flush(); };
      ctxPanel.width = 1200;
      await press("t3-ctx-target-crew-janitor");
      assert.ok(strings(find(show(), "t3-ctx-crew-files")).includes("ROLE.md"));

      await press("t3-ctx-skill-toggle-coding-standards");
      assert.deepEqual(JSON.parse(disk[file]), { ...role, excludeSkills: ["coding-standards"] });
      assert.ok(find(show(), "t3-ctx-skill-own-coding-standards") && find(show(), "t3-ctx-crew-reset"), "what it changed is marked and can be cleared");
      await press("t3-ctx-undo");
      assert.equal(disk[file], text);

      await press("t3-ctx-writes-none");
      assert.equal(JSON.parse(disk[file]).writes, undefined, "read-only is the default, so it isn't written");
      await press("t3-ctx-undo");

      // The refusal of an older nexus would stop the role's runs: the file goes back.
      refuses = 'Error [USAGE]: invalid role.json: json: unknown field "excludeSkills"';
      await press("t3-ctx-cat-toggle-development");
      assert.equal(disk[file], text);
      assert.ok(strings(find(show(), "t3-ctx-err")).some((x) => x.includes("Update nexus")));
      refuses = "";

      // Changed elsewhere since it was read: neither a switch nor Undo writes over it.
      await press("t3-ctx-skill-toggle-coding-standards");
      const theirs = disk[file] = `${JSON.stringify({ ...role, model: "c/d" }, null, 2)}\n`, before = writes.length;
      await press("t3-ctx-undo");
      assert.deepEqual([disk[file], writes.length], [theirs, before]);
      assert.ok(strings(find(show(), "t3-ctx-err")).some((x) => x.includes("changed on disk")));

      // Its file opens beside its settings, and leaving with unsaved text is refused.
      fire(find(show(), "t3-ctx-crew-doc-ROLE.md-edit"), "on_click", {}, ccx);
      await ccx.flush();
      ctxPanel.fileEdit.dirty = true;
      fire(find(show(), "t3-ctx-target-crew-plain"), "on_click", {}, ccx);
      assert.equal(ctxPanel.ctxTarget, "crew:janitor");
      ctxPanel.fileEdit.dirty = false;
      ctxPanel.cancelFileEdit(ccx);

      // On another machine it is only read.
      ctxPanel.machine = "box";
      assert.equal(find(show(), "t3-ctx-skill-toggle-coding-standards").handlers.on_click, undefined);
      ctxPanel.machine = null;
      env.crewResponse = crewWas; env.readFile = env.writeFile = null;
      env.execs = env.execs.filter(([, a]) => a?.[0] !== "crew");
    }

    env.configSetResponse = null;
    env.leadResponse = null;
  }

  // Reads only while the page is in front, one at a time, and an unchanged answer is neither re-parsed nor redrawn.
  {
    const layoutWith = (hidden, active) => ({ id: "root", children: [{ id: "work" }, { id: "panel", hidden, children: [{ id: "panel-body", active, children: [{ id: "panel-empty" }, { id: "project" }, { id: "review" }] }] }] });
    const svgs = (node, out = []) => { if (node && typeof node === "object") { if (node.kind === "svg") out.push(node.source); (node.items ?? []).forEach((c) => svgs(c, out)); } return out; };
    const nexusReads = () => env.execs.filter(([c, a]) => c === "nexus" && (a[0] === "show" || (a[0] === "room" && !a.includes("--session")))).length;
    const pp = new Project();
    let notifies = 0;
    const pcx = { ...makeCx(), notify: () => { notifies++; } };
    pcx.spawn = (fn) => { Promise.resolve().then(() => fn(pcx)); };
    pp.init({}, pcx);
    env.layout = layoutWith(true, "project");
    pp.look(pcx); await pcx.flush();
    assert.equal(pp.at, null, "hidden: not even the project is worked out");
    const r0 = nexusReads();
    env.layout = layoutWith(false, "review");
    pp.look(pcx); await pcx.flush();
    assert.equal(nexusReads(), r0, "another page in front: no nexus reads");
    env.layout = layoutWith(false, "project");
    pp.look(pcx); await pcx.flush();
    assert.equal(nexusReads(), r0 + 2, "in front: nexus show and nexus room once");
    assert.ok(pp.project, "project loaded");

    // Hidden again for long past the refresh interval: still nothing; the last answer stays.
    env.layout = layoutWith(true, "project");
    pp.shownAt = 0;
    for (let i = 0; i < 5; i++) pp.look(pcx);
    await pcx.flush();
    assert.equal(nexusReads(), r0 + 2, "hidden while overdue: no reads");
    assert.ok(pp.project, "hidden keeps the last answer");
    env.layout = layoutWith(false, "project");
    pp.look(pcx); await pcx.flush();
    assert.equal(nexusReads(), r0 + 4, "shown again while overdue: one refresh at once");

    // Same bytes as on screen: no new project object and no redraw.
    const projectWas = pp.project, roomWas = pp.room, n0 = notifies;
    pp.shownAt = 0; pp.sameStreak = 0;
    pp.look(pcx); await pcx.flush();
    assert.equal(nexusReads(), r0 + 6, "poll ran");
    assert.equal(pp.project, projectWas, "unchanged nexus show keeps the project");
    assert.equal(pp.room, roomWas, "unchanged nexus room keeps the room");
    assert.equal(notifies, n0, "unchanged poll doesn't redraw");

    // Unchanged answers back off: due at 15 s at first, then 30 s.
    pp.shownAt = Date.now() - 20000;
    pp.look(pcx); await pcx.flush();
    assert.equal(nexusReads(), r0 + 6, "after an unchanged answer, 20 s is not yet due");
    pp.shownAt = Date.now() - 31000;
    pp.look(pcx); await pcx.flush();
    assert.equal(nexusReads(), r0 + 8, "31 s is due");

    // Refresh clicked five times while a read is running: one more read after it, not five.
    let open;
    env.gate = new Promise((r) => { open = r; });
    pp.load(pcx, true);
    await pcx.flush();
    assert.equal(nexusReads(), r0 + 10, "first Refresh reads");
    for (let i = 0; i < 4; i++) pp.load(pcx, true);
    await pcx.flush();
    assert.equal(nexusReads(), r0 + 10, "Refresh during a read waits for it");
    assert.ok(svgs(find(pp.render(pcx), "t3-project-refresh")).some((x) => x.endsWith("/loader-circle.svg")), "Refresh shows it's working");
    env.gate = null; open();
    await pcx.flush();
    assert.equal(nexusReads(), r0 + 12, "one queued read runs after");
    assert.ok(svgs(find(pp.render(pcx), "t3-project-refresh")).some((x) => x.endsWith("/refresh-cw.svg")), "spinner ends with the reads");

    // A background poll doesn't spin the Refresh icon.
    env.gate = new Promise((r) => { open = r; });
    pp.shownAt = 0; pp.sameStreak = 0;
    pp.look(pcx); await pcx.flush();
    assert.ok(svgs(find(pp.render(pcx), "t3-project-refresh")).some((x) => x.endsWith("/refresh-cw.svg")), "background poll stays quiet");
    env.gate = null; open(); await pcx.flush();

    // Closed: a late answer and the timer do nothing.
    pp.close();
    pp.shownAt = 0;
    pp.look(pcx); await pcx.flush();
    assert.equal(nexusReads(), r0 + 14, "closed: no reads");
    env.layout = null;
  }

  // ---- nexus crew: Tasks filter and badges, a card's runs, the Crew tab's rail, page, files and actions, and the Changelog ----
  {
    const crewRoom = { ...ROOM_FIXTURE,
      agents: [...ROOM_FIXTURE.agents, { taskId: "tsk_c1", title: "reviewer-pilot-tags", role: "crew", crew: "reviewer", crewTarget: "pilot-tags", crewTrigger: "lead", verdict: "approve", outcome: "findings", status: "done", cardId: "crd_01", startedAt: "2026-12-18T12:00:00Z", finishedAt: "2026-12-18T12:10:00Z" }],
      crew: [
        { id: "reviewer", title: "Reviewer", writes: "none", triggers: ["lead"], schedule: null, clockworkState: "none", memoryBytes: 1434, memoryMaxBytes: 4096, running: 1, lastRun: { target: "pilot-tags", at: "2026-12-18T12:10:00Z", verdict: "approve", outcome: "findings" } },
        { id: "janitor", title: "Janitor", writes: "branch", triggers: ["schedule"], schedule: "every 1d", clockworkState: "disabled", memoryBytes: 0, memoryMaxBytes: 4096, paused: true, running: 0, lastRun: null },
      ],
      contextEvents: [{ id: "ctx_1", ts: "2026-12-18T12:09:00Z", scope: "crew:reviewer", path: "crew/reviewer/MEMORY.md", action: "edit", actor: { role: "crew", crew: "reviewer", target: "pilot-tags" }, summary: "Added the solid bg() rule", linesAdded: 2, linesRemoved: 0 },
        { id: "ctx_0", ts: "2026-12-18T11:00:00Z", scope: "project", path: "MEMORY.md", action: "edit", actor: { role: "lead" }, summary: "Kept the TTL", linesAdded: 1, linesRemoved: 3 }],
    };
    env.roomResponse = () => ({ code: 0, stdout: JSON.stringify(crewRoom), stderr: "" });
    env.currentProps = {};
    const p2 = new Project(), c2 = makeCx();
    p2.init({}, c2);
    p2.look(c2);
    await c2.flush();
    p2.width = 380;

    let tree = p2.render(c2);
    assert.deepEqual(find(tree, "t3-project-toggle").items.map((n) => n.key), ["t3-project-tab-cards", "t3-project-tab-agents", "t3-project-tab-crew", "t3-project-tab-press", "t3-project-tab-context", "t3-project-tab-changelog"], "six tabs, in order");
    // Names alone at any width, with crew running, a session blocked, a task asking and the Lead's context changed.
    {
      const { room, leadContextDirty } = p2;
      p2.room = { ...room, agents: room.agents.map((a, i) => (i ? a : { ...a, status: "blocked", finishedAt: "" })) };
      p2.leadContextDirty = { ...leadContextDirty, dirty: true };
      for (const width of [360, 380, 1100]) {
        p2.width = width;
        const bar = find(p2.render(c2), "t3-project-toggle");
        assert.deepEqual(plain(strings(bar)), ["Cards", "Tasks", "Crew", "Press", "Context", "Changelog"], `${width}: names alone`);
        assert.deepEqual(plain(bar.items.map((n) => n.items.filter(Boolean).length)), [2, 1, 1, 1, 1, 1], `${width}: only the open tab adds its underline`);
      }
      Object.assign(p2, { room, leadContextDirty, width: 380 });
    }
    const onCard = strings(find(tree, "t3-project-card-crd_01-crew"));
    for (const word of ["reviewer-pilot-tags", "↳ lead", "pilot-tags", "approve"]) assert.ok(onCard.includes(word), `the card's crew run says ${word}`);
    assert.equal(find(tree, "t3-project-card-crd_02-crew"), null, "a card with no crew has no crew rows");

    p2.setTab("agents", c2);
    fire(find(p2.render(c2), "t3-ar-crew"), "on_click", {}, c2);
    tree = p2.render(c2);
    assert.ok(find(tree, "t3-agent-tsk_c1") && !find(tree, "t3-agent-tsk_w1"), "the Crew role keeps crew alone");
    assert.ok(strings(find(tree, "t3-agent-filter-btn")).includes("Crew"));
    assert.equal(strings(find(tree, "t3-agent-tsk_c1-crew-result")).join(""), "approve");
    assert.equal(labelOf(p2, "t3-agent-tsk_c1-crew-result", c2), "Verdict: approved (no must-fix findings)");
    assert.equal(labelOf(p2, "t3-agent-tsk_c1-crew-trigger", c2), "Triggered by Lead");

    // The Changelog alone has the log of edits; a row opens its file in Context, whose Back returns here.
    for (const tab of ["context", "crew"]) for (const width of [380, 1100]) {
      p2.width = width;
      p2.setTab(tab, c2);
      const said = strings(find(p2.render(c2), `t3-project-${tab}-body`));
      assert.ok(said.length && !said.some((x) => /context edits/i.test(x) || x === "Added the solid bg() rule"), `${tab} at ${width}: no log of edits`);
      p2.browser.closePreview(c2);
    }
    p2.setTab("changelog", c2);
    p2.width = 380;
    tree = p2.render(c2);
    const edits = () => walk(find(p2.render(c2), "t3-changelog-list")).filter((n) => n.style.role === "button").map((n) => n.key);
    assert.deepEqual(edits(), ["t3-changelog-ctx_1", "t3-changelog-ctx_0"], "newest first");
    const event = strings(find(tree, "t3-changelog-ctx_1"));
    for (const word of ["Added the solid bg() rule", "crew:reviewer", "crew/reviewer/MEMORY.md", "+2/-0"]) assert.ok(event.includes(word), `the edit says ${word}`);
    assert.ok(event.some((x) => x.startsWith("reviewer-pilot-tags · ") && x.endsWith(" ago")), "who and when");
    fire(find(tree, "t3-changelog-scope-project"), "on_click", {}, c2);
    assert.deepEqual(edits(), ["t3-changelog-ctx_0"], "kept to one scope");
    p2.room = { ...p2.room, contextEvents: p2.room.contextEvents.filter((e) => e.scope !== "project") };
    assert.deepEqual(edits(), ["t3-changelog-ctx_1"], "a picked scope that's gone falls back to all");
    fire(find(p2.render(c2), "t3-changelog-ctx_1"), "on_click", {}, c2);
    assert.deepEqual([p2.tab, p2.browser.previewNode()?.path], ["context", "/h/.projects/ai/crew/reviewer/MEMORY.md"]);
    p2.browser.closePreview(c2);
    assert.equal(p2.tab, "changelog");
    const withLog = p2.room;
    p2.room = { ...withLog, contextEvents: [] };
    assert.ok(strings(find(p2.render(c2), "t3-project-changelog-body")).includes("No context edits yet"));
    p2.room = withLog;

    // Crew, wide: the rail by kind and the first one's page.
    const files = { "/h/.projects/ai/crew/reviewer/ROLE.md": "Review **read-only**.", "/h/.projects/ai/crew/reviewer/MEMORY.md": "- Seeded jitter", "/h/.projects/ai/crew/janitor/ROLE.md": "Tidy.", "/h/.projects/ai/crew/reviewer/role.json": '{"id":"reviewer"}', "/h/.projects/ai/crew/janitor/role.json": '{"id":"janitor"}' };
    env.readFile = async (file) => { if (!(file in files)) throw new Error("ENOENT"); return files[file]; };
    const prose = (node) => (node?.kind === "markdown" ? [node.source] : (node?.items ?? []).flatMap(prose));
    p2.width = 1100;
    p2.setTab("crew", c2);
    await c2.flush();
    tree = p2.render(c2);
    assert.ok(find(tree, "t3-crew-split") && find(tree, "t3-crew-group-scheduled") && find(tree, "t3-crew-group-specialist"));
    assert.equal(find(tree, "t3-crew-group-event"), null);
    for (const word of ["Janitor", "Paused", "Every day"]) assert.ok(strings(find(tree, "t3-crew-row-janitor")).includes(word), `the rail says ${word}`);
    for (const word of ["Reviewer", "approve"]) assert.ok(strings(find(tree, "t3-crew-row-reviewer")).includes(word), `the rail says ${word}`);
    const janitor = find(tree, "t3-crew-detail-janitor"), said = strings(janitor);
    for (const word of ["Janitor", "branch", "Paused", "Run now", "Resume", "0.0 / 4.0 KB"]) assert.ok(said.includes(word), `its page says ${word}`);
    const toggleOf = (node) => find(node, "t3-crew-schedule-toggle");
    assert.equal(labelOf(p2, "t3-crew-schedule-toggle", c2), "Turn automatic schedule on");
    assert.ok(said.includes("Off · resume first to run"));
    assert.ok(!find(janitor, "t3-crew-sync") && !find(janitor, "t3-crew-pause"), "its schedule is registered and off: nothing to apply or pause");
    assert.ok(find(janitor, "t3-crew-runs-none") && find(janitor, "t3-crew-memory-md-missing"));
    assert.equal(find(janitor, "t3-crew-actions-MEMORY.md"), null, "no file, no controls");
    assert.equal(labelOf(p2, "t3-crew-row-reviewer-result", c2), "Last run · Verdict: approved (no must-fix findings)");
    const room = p2.room, withState = (clockworkState) => { p2.room = { ...room, crew: room.crew.map((c) => (c.id === "janitor" ? { ...c, clockworkState, paused: false } : c)) }; return find(p2.render(c2), "t3-crew-detail-janitor"); };
    for (const s of ["none", "drift", "disabled"]) assert.ok(toggleOf(withState(s)).handlers.on_click && !find(withState(s), "t3-crew-sync"), `${s}: the switch alone`);
    withState("enabled");
    assert.equal(labelOf(p2, "t3-crew-schedule-toggle", c2), "Turn automatic schedule off");
    assert.equal(toggleOf(withState("unavailable")).handlers.on_click, undefined, "no scheduler, no switch to press");
    assert.ok(!find(withState("enabled"), "t3-crew-sync") && find(withState("enabled"), "t3-crew-pause"));
    assert.ok(!find(withState("disabled"), "t3-crew-pause"));
    p2.room = room;
    assert.deepEqual(prose(janitor), ["Tidy."], "its role, as Markdown");

    fire(find(tree, "t3-crew-row-reviewer"), "on_click", {}, c2);
    await c2.flush();
    tree = p2.render(c2);
    const page = find(tree, "t3-crew-detail-reviewer"), words = strings(page);
    for (const word of ["read-only", "1 running", "Run now", "Pause", "1.4 / 4.0 KB"]) assert.ok(words.includes(word), `its page says ${word}`);
    assert.ok(!find(page, "t3-crew-sync") && !find(page, "t3-crew-schedule-toggle"), "no schedule, nothing about one");
    assert.deepEqual(prose(page), ["- Seeded jitter", "Review **read-only**."]);

    // Folded until asked for, and folds again.
    const fold = (key) => { fire(find(p2.render(c2), `t3-crew-fold-${key}`), "on_click", {}, c2); return find(p2.render(c2), "t3-crew-detail-reviewer"); };
    assert.equal(find(page, "t3-crew-config-json-reviewer-source"), null);
    assert.equal(labelOf(p2, "t3-crew-fold-config", c2), "Show its schedule, model and limits");
    assert.deepEqual(prose(fold("config")).at(-1), '```json\n{"id":"reviewer"}\n```');
    fold("config");

    // Each file has the preview header's controls, each for that file.
    const dir = "/h/.projects/ai/crew/reviewer/", tipOf = (id) => labelOf(p2, id, c2);
    const controls = (node) => walk(node).filter((n) => n.style.role === "button").map((n) => n.key);
    for (const name of ["MEMORY.md", "ROLE.md", "role.json"]) {
      assert.deepEqual(controls(find(page, `t3-crew-actions-${name}`)).map(tipOf), [`Edit crew/reviewer/${name}`, ...(name === "role.json" ? [] : ["View source"]),
        "Annotate in Plannotator", "Open in Neovim", "Open in Default app", "Copy path", "Expand preview"]);
      env.actions = [];
      for (const act of ["annotate", "nvim", "open", "copy"]) fire(find(page, `t3-crew-${act}-${name}`), "on_click", {}, c2);
      assert.deepEqual(env.actions, ["annotate", "nvim", "open", "copy"].map((act) => [act, dir + name]));
    }
    p2.browser.copied = true;
    assert.deepEqual([tipOf("t3-crew-copy-role.json"), tipOf("t3-crew-copy-MEMORY.md")], ["Copied", "Copy path"], "only the one copied says so");
    p2.browser.copied = false;

    // Source is per file, whole even with a fence of its own inside.
    files[`${dir}MEMORY.md`] = "```js\nx\n```";
    p2.readCrewDocs(c2);
    await c2.flush();
    fire(find(p2.render(c2), "t3-crew-source-MEMORY.md"), "on_click", {}, c2);
    assert.deepEqual(prose(find(p2.render(c2), "t3-crew-detail-reviewer")), ["````markdown\n```js\nx\n```\n````", "Review **read-only**."]);
    assert.equal(tipOf("t3-crew-source-MEMORY.md"), "Rendered preview");
    fire(find(p2.render(c2), "t3-crew-source-MEMORY.md"), "on_click", {}, c2);
    files[`${dir}MEMORY.md`] = "- Seeded jitter";
    p2.readCrewDocs(c2);
    await c2.flush();
    assert.equal(prose(find(p2.render(c2), "t3-crew-detail-reviewer"))[0], "- Seeded jitter");

    // Expanded, a file fills the page; closing it comes back to the same crew, keyboard and all.
    fire(find(p2.render(c2), "t3-crew-expand-role.json"), "on_click", {}, c2);
    assert.deepEqual([p2.tab, p2.browser.isExpanded(), p2.browser.previewNode()?.path], ["context", true, `${dir}role.json`]);
    let focused = 0;
    const handle = p2.handle;
    p2.handle = { focus: () => { focused++; } };
    p2.browser.closePreview(c2);
    await c2.flush();
    assert.ok(focused > 0 && find(p2.render(c2), "t3-crew-detail-reviewer"));
    focused = 0;
    p2.browser.closePreview(c2);
    assert.equal(focused, 0, "with nothing open, closing leaves the keyboard alone");
    p2.handle = handle;

    // On another machine only what works from here is left.
    p2.machine = "box";
    const remote = find(p2.render(c2), "t3-crew-actions-MEMORY.md");
    assert.deepEqual(controls(remote), ["edit", "source", "copy", "expand"].map((x) => `t3-crew-${x}-MEMORY.md`));
    assert.equal(find(remote, "t3-crew-edit-MEMORY.md").handlers.on_click, undefined);
    p2.machine = null;

    // A finished run opens the inspector, a live one peeks.
    const opened = env.overlays.length;
    fire(find(page, "t3-crew-run-tsk_c1"), "on_click", {}, c2);
    assert.equal(env.overlays.length, opened + 1);
    assert.equal(env.overlays.at(-1).spec.props.taskId, "tsk_c1");
    p2.room = { ...p2.room, agents: p2.room.agents.map((a) => (a.taskId === "tsk_c1" ? { ...a, terminal: "t44", finishedAt: "", status: "running" } : a)) };
    env.liveTerminals.push({ address: "t44", state: "live", labels: { project: "ai" } });
    fire(find(p2.render(c2), "t3-crew-run-tsk_c1"), "on_click", {}, c2);
    assert.deepEqual(plain(env.runs.at(-1)), ["terminal.peek", { terminal: "t44" }]);

    // Editing stands in the page; unsaved text can't be lost to another edit or a closing preview; saving shows the new text.
    const wrote = [];
    env.writeFile = async (file, text, expected) => { wrote.push([file, text, expected]); files[file] = text; };
    fire(find(p2.render(c2), "t3-crew-edit-MEMORY.md"), "on_click", {}, c2);
    await c2.flush();
    assert.ok(find(p2.render(c2), "t3-project-sheet-editor") && !p2.browser.isPreviewOpen(), "in place, not in Context's preview");
    p2.fileEdit.editor.set_value("- Seeded jitter\n- New");
    p2.fileEdit.editor.emit("change", c2);
    p2.editCrewDoc("reviewer", "ROLE.md", c2);
    p2.browser.closePreview(c2);
    assert.equal(p2.fileEdit?.id, "ctxfile:crew/reviewer/MEMORY.md", "the unsaved one stays open");
    p2.saveFileEdit(c2);
    await c2.flush();
    assert.deepEqual(wrote, [["/h/.projects/ai/crew/reviewer/MEMORY.md", "- Seeded jitter\n- New", "- Seeded jitter"]]);
    assert.equal(prose(find(p2.render(c2), "t3-crew-detail-reviewer"))[0], "- Seeded jitter\n- New");
    fire(find(p2.render(c2), "t3-crew-edit-ROLE.md"), "on_click", {}, c2);
    await c2.flush();
    p2.cancelFileEdit(c2);
    assert.ok(find(p2.render(c2), "t3-crew-detail-reviewer"), "Cancel goes back to the page");

    // Narrow: the rail, then a page with a way back.
    p2.width = 380;
    p2.pickCrew("", c2);
    tree = p2.render(c2);
    assert.ok(find(tree, "t3-crew-rail") && !find(tree, "t3-crew-split") && !find(tree, "t3-crew-detail-janitor"));
    fire(find(tree, "t3-crew-row-janitor"), "on_click", {}, c2);
    tree = p2.render(c2);
    assert.ok(find(tree, "t3-crew-detail-janitor") && !find(tree, "t3-crew-rail"));
    fire(find(tree, "t3-crew-back"), "on_click", {}, c2);
    assert.ok(find(p2.render(c2), "t3-crew-rail"));

    // Each action runs its one command.
    env.crewResponse = () => ({ code: 0, stdout: "", stderr: "" });
    const crewCalls = () => plain(env.execs.filter(([cmd, a]) => cmd === "nexus" && a[0] === "crew").map(([, a]) => a));
    for (const [who, act] of [["reviewer", "run"], ["reviewer", "pause"], ["janitor", "resume"]]) {
      p2.pickCrew(who, c2);
      fire(find(p2.render(c2), `t3-crew-${act}`), "on_click", {}, c2);
      await c2.flush();
    }
    assert.deepEqual(crewCalls(), [["crew", "run", "ai", "reviewer", "--trigger", "manual"], ["crew", "pause", "ai", "reviewer"], ["crew", "resume", "ai", "janitor"]]);
    // Saving a scheduled role's role.json applies it; any other save doesn't. One saved while that runs is applied after it.
    const save = async (who, name, text) => {
      p2.editCrewDoc(who, name, c2);
      await c2.flush();
      p2.fileEdit.editor.set_value(text);
      p2.saveFileEdit(c2);
      await c2.flush();
    };
    const syncs = () => crewCalls().filter((a) => a[1] === "sync").length;
    await save("reviewer", "role.json", '{"id":"reviewer","model":"x"}');
    await save("janitor", "ROLE.md", "Tidy up.");
    assert.equal(syncs(), 0);
    await save("janitor", "role.json", '{"id":"janitor","model":"x"}');
    assert.deepEqual(crewCalls().at(-1), ["crew", "sync", "ai", "--apply", "--json"]);
    let synced;
    env.crewResponse = () => new Promise((done) => { synced = () => done({ code: 0, stdout: "", stderr: "" }); });
    p2.crewAction("sync", "janitor", c2);
    await c2.flush();
    p2.crewAction("sync", "janitor", c2);
    assert.equal(syncs(), 2);
    env.crewResponse = () => ({ code: 0, stdout: "", stderr: "" });
    synced();
    await c2.flush();
    assert.equal(syncs(), 3);

    // The Automatic runs switch: one click either way, syncing first what nexus wouldn't enable.
    const ENABLE = ["crew", "enable", "ai", "janitor", "--yes", "--json"], DISABLE = ["crew", "disable", "ai", "janitor", "--json"], SYNC = ["crew", "sync", "ai", "--apply", "--json"];
    const flip = async (state, answer = () => ({ code: 0, stdout: "{}", stderr: "" })) => {
      crewRoom.crew[1].clockworkState = state;
      p2.load(c2, true);
      await c2.flush();
      env.crewResponse = answer;
      const n = crewCalls().length;
      fire(toggleOf(p2.render(c2)), "on_click", {}, c2);
      const during = toggleOf(p2.render(c2));
      assert.deepEqual([during.style.accessibility_label, during.handlers.on_click], ["Updating schedule…: Janitor", undefined], "locked while it runs");
      p2.toggleCrewSchedule(p2.room.crew.find((c) => c.id === "janitor"), c2);
      await c2.flush();
      assert.ok(toggleOf(p2.render(c2)).handlers.on_click, "free again");
      return crewCalls().slice(n);
    };
    const refuse = (stderr) => ({ code: 2, stdout: "", stderr });
    assert.deepEqual(await flip("disabled"), [ENABLE]);
    for (const s of ["none", "drift"]) assert.deepEqual(await flip(s), [SYNC, ENABLE], `${s}: synced, then on`);
    for (const s of ["scheduled", "running", "enabled"]) assert.deepEqual(await flip(s), [DISABLE], `${s}: off`);
    assert.deepEqual(await flip("none", () => refuse("Error [RUNTIME]: clockwork is down")), [SYNC], "a failed sync enables nothing");
    assert.match(strings(find(p2.render(c2), "t3-crew-err")).join(""), /clockwork is down/);
    let refused = false;
    assert.deepEqual(await flip("disabled", (a) => {
      if (a[1] !== "enable" || refused) return { code: 0, stdout: "{}", stderr: "" };
      refused = true;
      return refuse("Error [USAGE]: job schedule differs from role.json\nhint: nexus crew sync ai --apply");
    }), [ENABLE, SYNC, ENABLE], "off and out of date, which only nexus's refusal says");
    assert.equal(find(p2.render(c2), "t3-crew-err"), null);
    assert.deepEqual(await flip("disabled", () => refuse("Error [RUNTIME]: no")), [ENABLE], "any other refusal just shows");
    env.crewResponse = () => ({ code: 0, stdout: "", stderr: "" });
    p2.pickCrew("reviewer", c2);

    // A second press while one runs does nothing; a refusal shows under its row and leaves it free.
    let release;
    env.gate = new Promise((done) => { release = done; });
    const before = crewCalls().length;
    p2.crewAction("run", "reviewer", c2);
    p2.crewAction("run", "reviewer", c2);
    await c2.flush();
    assert.equal(crewCalls().length, before + 1, "one at a time");
    assert.ok(strings(find(p2.render(c2), "t3-crew-run")).includes("Working…"));
    env.crewResponse = () => ({ code: 1, stdout: "", stderr: "Error [LOCKED]: reviewer is already running" });
    release();
    env.gate = null;
    await c2.flush();
    tree = p2.render(c2);
    assert.match(strings(find(tree, "t3-crew-err")).join(""), /already running/);
    assert.ok(strings(find(tree, "t3-crew-run")).includes("Run now"));

    // Predefined roles: on the rail below the crew, only those the project lacks.
    const why = "Someone who knows this codebase well looked at it and said there is a 10x+ performance win hiding in the runtime. Find it.";
    const hunt = { id: "hunt", title: "Hunt", summary: why, writes: "branch", triggers: ["schedule", "lead"], schedule: "0 10 * * 0", model: "m", installed: false };
    const scribe = { id: "scribe", title: "Scribe", summary: "Write the notes.", writes: "none", triggers: ["lead"], schedule: null, model: "m", installed: false };
    const serve = async (room) => { env.roomResponse = () => ({ code: 0, stdout: JSON.stringify(room), stderr: "" }); p2.load(c2, true); await c2.flush(); };
    const ok = () => ({ code: 0, stdout: "{}", stderr: "" });
    const addButton = (id) => find(p2.render(c2), `t3-crew-tpl-add-${id}`);
    // nexus's own answer after an add: the role in the crew, its template installed.
    const added = (room, tpl) => ({ ...room, crew: [...room.crew, { ...tpl, clockworkState: tpl.schedule ? "disabled" : "none" }], crewTemplates: room.crewTemplates.map((x) => (x.id === tpl.id ? { ...x, installed: true } : x)) });
    const stocked = { ...crewRoom, crewTemplates: [hunt, { ...scribe, id: "reviewer", title: "Reviewer", installed: true }, scribe] };
    await serve(stocked);
    for (const width of [380, 1100]) {
      p2.width = width;
      p2.pickCrew("", c2);
      tree = p2.render(c2);
      assert.ok(find(tree, "t3-crew-tpl-hunt") && find(tree, "t3-crew-tpl-scribe") && !find(tree, "t3-crew-tpl-reviewer"), `${width}: not one already in the crew`);
    }
    assert.ok(strings(find(tree, "t3-crew-tpl-hunt")).includes("Sundays at 10:00 · branch") && strings(find(tree, "t3-crew-tpl-scribe")).includes("on demand · read-only"));
    const about = labelCard(p2, "t3-crew-tpl-hunt-about", c2);
    assert.deepEqual([strings(about), about.style.max_w], [[why], 320], "its summary, whole, in a card with a width to wrap at");
    assert.ok(!walk(about).some((n) => "whitespace_nowrap" in n.style || "truncate" in n.style));

    // Adding holds its own button alone; a refusal shows under its row and leaves it free.
    env.gate = new Promise((done) => { release = done; });
    env.crewResponse = () => ({ code: 1, stdout: "", stderr: "Error [USAGE]: hunt is already there" });
    let from = crewCalls().length;
    fire(addButton("hunt"), "on_click", {}, c2);
    assert.ok(strings(addButton("hunt")).includes("Adding…") && !addButton("hunt").handlers.on_click && addButton("scribe").handlers.on_click);
    p2.addCrewTemplate(p2.room.crewTemplates[0], c2);
    release();
    env.gate = null;
    await c2.flush();
    const ADD = ["crew", "add", "ai", "hunt", "--from", "hunt", "--json"];
    assert.deepEqual(crewCalls().slice(from), [ADD], "one add, and no sync after a refusal");
    assert.match(strings(find(p2.render(c2), "t3-crew-tpl-err-hunt")).join(""), /already there/);
    assert.ok(addButton("hunt").handlers.on_click && p2.selectedCrewId === "");

    // An answer that comes back to another project changes nothing there.
    let answer;
    env.crewResponse = () => new Promise((done) => { answer = () => done(ok()); });
    from = crewCalls().length;
    fire(addButton("hunt"), "on_click", {}, c2);
    await c2.flush();
    p2.projectSeq++;
    p2.busy.clear();
    answer();
    await c2.flush();
    assert.deepEqual([crewCalls().slice(from), p2.selectedCrewId, p2.room.crew.length], [[ADD], "", 2]);

    // No crew: the picker stands in for the page. A scheduled role is synced, never enabled; a failed sync keeps the role and says so.
    const bare = { ...ROOM_FIXTURE, crewTemplates: [hunt, scribe] };
    await serve(bare);
    tree = p2.render(c2);
    const starter = strings(find(tree, "t3-crew-empty-templates"));
    for (const word of ["Hunt", why, "Sundays at 10:00", "branch", "Scribe", "on demand", "read-only"]) assert.ok(starter.includes(word), `the picker says ${word}`);
    env.crewResponse = (a) => {
      if (a[1] === "sync") return { code: 1, stdout: "", stderr: "Error [RUNTIME]: clockwork is down" };
      env.roomResponse = () => ({ code: 0, stdout: JSON.stringify(added(bare, hunt)), stderr: "" });
      return ok();
    };
    from = crewCalls().length;
    fire(addButton("hunt"), "on_click", {}, c2);
    await c2.flush();
    assert.deepEqual(crewCalls().slice(from), [ADD, SYNC]);
    tree = p2.render(c2);
    assert.ok(p2.selectedCrewId === "hunt" && find(tree, "t3-crew-detail-hunt") && !find(tree, "t3-crew-tpl-hunt"), "its page opens");
    assert.match(strings(find(tree, "t3-crew-err")).join(""), /clockwork is down/);

    env.crewResponse = () => { env.roomResponse = () => ({ code: 0, stdout: JSON.stringify(added(bare, scribe)), stderr: "" }); return ok(); };
    await serve(bare);
    from = crewCalls().length;
    fire(addButton("scribe"), "on_click", {}, c2);
    await c2.flush();
    assert.deepEqual(crewCalls().slice(from), [["crew", "add", "ai", "scribe", "--from", "scribe", "--json"]], "no schedule, no sync");
    assert.ok(find(p2.render(c2), "t3-crew-detail-scribe"));

    // An older nexus: empty sections that say so, and the rest as ever.
    env.roomResponse = () => ({ code: 0, stdout: JSON.stringify(ROOM_FIXTURE), stderr: "" });
    p2.load(c2, true);
    await c2.flush();
    tree = p2.render(c2);
    assert.ok(strings(find(tree, "t3-project-crew-body")).includes("No crew yet"));
    assert.deepEqual(plain(strings(find(tree, "t3-project-tab-crew"))), ["Crew"], "none running, no badge");
    p2.setTab("changelog", c2);
    assert.ok(strings(find(p2.render(c2), "t3-project-changelog-body")).includes("No context edits yet"));
  }

  // ---- Annotate between machines: the space's and the focused terminal's are separate, and either can change ----
  {
    const base = env.herdr, live = env.liveTerminals;
    let machine = null, focus = "t29a", during = null;
    env.liveTerminals = [...live, { address: "box/t1", id: "far-1", labels: { project: "ai" }, argv: ["pi"] }];
    env.herdr = {
      ...base,
      appHome: () => "/h/app",
      spaces: () => [{ id: "sp1", name: "Agent Infra", active: true, machine, tabs: [{ id: "tab1" }] }],
      focused: () => ({ terminal: focus, pane: "p1", cwd: "/h/.projects/ai" }),
      exec: async (cmd, args, opts) => { if (args[1] !== "start") { during?.(); return base.exec(cmd, args, opts); } env.execs.push([cmd, args]); return { code: 0, stdout: '{"ok":true,"url":"http://127.0.0.1:1/"}', stderr: "" }; },
    };
    const p = new (loadMod(env))(), c = makeCx();
    p.init({}, c);
    const look = async (m, f) => { machine = m; focus = f; p.look(c); await c.flush(); };
    const { runDefaultAction } = loadMod(env, "./fb/fb-actions.js");
    const file = { id: "f", name: "MEMORY.md", kind: "file", path: "/h/.projects/ai/MEMORY.md", exists: true };
    const annotate = async () => {
      if (!p.browser.canAct("annotate", file)) return "blocked";
      const n = env.execs.length;
      await runDefaultAction("annotate", file, { mod: "mods/t3-project", cx: c, adapter: p.browser.adapter });
      const args = env.execs.slice(n).find(([, a]) => a[1] === "start")[1];
      return [args[args.indexOf("--terminal") + 1], args.find((a) => a.startsWith("--feedback-label")) ?? null, args.includes("--cwd")];
    };
    const cases = [
      ["local space, local terminal", null, "t29a", ["t29a", null, true]],
      ["local space, remote terminal", null, "box/t1", ["box/t1", "--feedback-label=MEMORY.md", false]],
      ["local space, remote terminal focused by id", null, "far-1", ["box/t1", "--feedback-label=MEMORY.md", false]],
      ["local space, unlisted terminal", null, "t999", ["t999", "--feedback-label=MEMORY.md", false]],
      ["back to the local terminal", null, "t29a", ["t29a", null, true]],
      ["remote space, local terminal", "box", "t29a", "blocked"],
      ["remote space, remote terminal", "box", "box/t1", "blocked"],
      ["remote space, unlisted terminal", "box", "t999", "blocked"],
    ];
    for (const [why, m, f, want] of cases) { await look(m, f); assert.deepEqual(plain(await annotate()), want, why); }

    await look(null, "box/t1");
    during = () => { focus = "t29a"; p.look(c); };
    assert.deepEqual(plain(await annotate()), ["box/t1", "--feedback-label=MEMORY.md", false], "focus moved while it started");
    during = null;

    await look(null, "t29a");
    assert.ok(p.project && p.browser.roots.length, "this computer's files are listed");
    machine = "box"; p.look(c);
    assert.deepEqual([p.project, p.browser.roots.length], [null, 0], "the same slug on another machine drops them at once");
    await c.flush();
    env.herdr = base; env.liveTerminals = live;
  }

  // ---- Reminders: a section in Tasks, a mark on their terminal's row and a count in the header; never in Crew ----
  {
    const cx = makeCx(), at = (m) => new Date(Date.now() + m * 60000 - 1000).toISOString();
    const reminders = [
      { id: "rem--ai--a", project: "ai", kind: "oneshot", status: "active", nextRunAt: at(14), expiresAt: at(360), terminal: "t29a", terminalAlive: true, message: "Check CI" },
      { id: "rem--ai--b", project: "ai", kind: "after", status: "waiting", watchTerminal: "t28c", terminal: "t9zz", terminalAlive: false, message: "Then merge" },
      { id: "rem--ai--c", project: "ai", kind: "routine", status: "paused", terminal: "t29a", terminalAlive: true, message: "Sweep" },
    ];
    const strays = [{ ...reminders[0], id: "rem--web--a", project: "web", message: "Not ours" }, { ...reminders[0], id: "rem--b", project: null, message: "Nobody's" }];
    const realExec = env.herdr.exec, sent = [];
    let showing = reminders, remindCode = 0;
    env.herdr.exec = async (cmd, args, opts) => {
      if (args[0] === "show") return { code: 0, stdout: JSON.stringify({ ...SHOW_FIXTURE, ...(showing ? { reminders: [...strays, ...showing] } : {}) }), stderr: "" };
      if (args[0] === "remind") { sent.push(args); return { code: remindCode, stdout: "", stderr: remindCode ? "Error: no such reminder" : "" }; }
      return realExec(cmd, args, opts);
    };
    // The page keeps the functions it loaded with, so what changes under it goes through these.
    const realSpaces = env.herdr.spaces, realFocused = env.herdr.focused, realTerms = env.liveTerminals, here = env.herdr.exec;
    let machine = null, asked = here;
    env.herdr.exec = (...a) => asked(...a);
    env.herdr.spaces = () => [{ ...realSpaces()[0], machine }];
    env.herdr.focused = () => ({ ...realFocused(), terminal: machine ? `${machine}/t29a` : "t29a" });
    const Page = loadMod(env), p = new Page();
    p.init({}, cx); p.look(cx); await cx.flush();
    let tree = p.render(cx);
    assert.ok(strings(find(tree, "t3-project-reminders-pill")).includes("2"), "the header counts those not paused");
    p.open.delete("reminders");
    fire(find(tree, "t3-project-reminders-pill"), "on_click", {}, cx);
    tree = p.render(cx);
    assert.equal(p.tab, "agents", "the count opens Tasks");
    const section = () => find(p.render(cx), "t3-project-reminders");
    assert.deepEqual(plain(strings(section()).filter((x) => reminders.some((y) => y.message === x))), ["Check CI", "Then merge", "Sweep"], "unfolded, in order");
    assert.ok(strings(section()).includes("in 14m") && strings(section()).includes("waiting on t28c") && strings(section()).includes("expires in 6h"));
    const row = walk(tree).find((n) => /^t3-agent-.*-reminders$/.test(n.key ?? ""));
    assert.ok(row && strings(row).includes("in 14m"), "its terminal's row says when the next is due");
    env.runs.length = 0;
    fire(find(section(), "t3-reminder-rem--ai--a-terminal"), "on_click", { }, cx);
    assert.deepEqual(plain(env.runs), [["agent.focus", { terminal: "t29a" }]]);
    fire(find(section(), "t3-reminder-rem--ai--b-terminal"), "on_click", {}, cx);
    assert.equal(env.runs.length, 1, "a closed terminal isn't focused");
    const press = async (id, act) => { fire(find(section(), `t3-reminder-${id}`), "on_hover", true, cx); fire(find(section(), `t3-reminder-${id}-${act}`), "on_click", {}, cx); await cx.flush(); };
    await press("rem--ai--a", "snooze"); await press("rem--ai--a", "pause"); await press("rem--ai--c", "resume");
    await press("rem--ai--a", "cancel");
    assert.equal(sent.length, 3, "Cancel waits for a second press");
    await press("rem--ai--a", "cancel");
    assert.deepEqual(plain(sent), [["remind", "snooze", "rem--ai--a", "+15m"], ["remind", "pause", "rem--ai--a"], ["remind", "resume", "rem--ai--c"], ["remind", "cancel", "rem--ai--a"]]);
    remindCode = 1;
    await press("rem--ai--a", "pause");
    assert.ok(find(section(), "t3-reminder-rem--ai--a-error"), "a refused action says so on its row");
    fire(find(section(), "t3-project-reminders-head"), "on_click", {}, cx);
    assert.equal(find(section(), "t3-reminder-rem--ai--a"), null, "its head folds it");
    p.setTab("crew", cx);
    assert.ok(!strings(find(p.render(cx), "t3-project-crew-body")).some((x) => reminders.some((y) => y.message === x)), "never in Crew");
    assert.ok(!strings(p.render(cx)).some((x) => /Not ours|Nobody/.test(x)));

    // The same project on another machine is another one: its own reminders, actions and terminals, whatever answers late.
    const on = [];
    let release;
    const held = new Promise((r) => { release = r; });
    p.setTab("agents", cx); p.open.add("reminders"); remindCode = 0;
    asked = async (cmd, args, opts) => {
      on.push([args.slice(0, 2), opts?.on ?? null]);
      if (args[0] === "show" && !opts?.on) { await held; return here(cmd, args, opts); }
      if (args[0] === "show") return { code: 0, stdout: JSON.stringify({ ...SHOW_FIXTURE, reminders: [{ ...reminders[0], message: "On the box" }] }), stderr: "" };
      return here(cmd, args, opts);
    };
    p.load(cx, true);
    p.reminderArmed = "rem--ai--a";
    env.liveTerminals = [...realTerms, { address: "box/t29a", id: "t29a", state: "live", labels: { project: "ai" } }];
    machine = "box";
    p.look(cx);
    assert.equal(p.project, null, "nothing of the other machine's stays up");
    assert.equal(p.reminderArmed, "", "nor a Cancel half pressed");
    release(); await cx.flush();
    assert.deepEqual(plain(p.project.reminders.map((x) => x.message)), ["On the box"], "the late answer is dropped");
    assert.ok(strings(find(p.render(cx), "t3-project-reminders-pill")).includes("1"));
    env.runs.length = 0; on.length = 0;
    fire(find(section(), "t3-reminder-rem--ai--a-terminal"), "on_click", {}, cx);
    assert.deepEqual(plain(env.runs), [["agent.focus", { terminal: "box/t29a" }]], "not this computer's terminal of the same id");
    await press("rem--ai--a", "pause");
    assert.deepEqual(plain(on.find(([a]) => a[0] === "remind")), [["remind", "pause"], "box"]);
    machine = null; env.liveTerminals = realTerms; asked = here;
    p.look(cx); await cx.flush();
    assert.equal(p.project.reminders.length, 3, "and back");
    showing = null;
    p.setTab("agents", cx); p.load(cx, true); await cx.flush();
    tree = p.render(cx);
    assert.ok(!find(tree, "t3-project-reminders") && !find(tree, "t3-project-reminders-pill") && !p.problem, "a nexus without reminders shows nothing of them");
    env.herdr.exec = realExec; env.herdr.spaces = realSpaces; env.herdr.focused = realFocused;
  }

  // ---- nexus's Chief: its own read-only view, though its space and folder are a project's ----
  {
    const cx = makeCx(), real = { ...env.herdr }, realTerms = env.liveTerminals, calls = [], writes = [];
    let terminal = "t29a", machine = null, hold = null;
    const chief = { address: "t204", id: "t204", state: "live", status: "idle", title: "Chief", labels: { "project.role": "chief", "project.title": "Shepherd" } };
    env.liveTerminals = [{ address: "box/t204", id: "t204", state: "live", labels: { project: "ai" } }, ...realTerms, chief, { address: "sh1", id: "sh1", state: "live", labels: {} },
      { address: "pc", id: "pc", state: "live", labels: { "project.role": "chief", project: "ai" } }];
    env.herdr.exec = async (cmd, args, opts) => {
      calls.push(args);
      if (args[0] === "show" && hold) await hold;
      if (args[0] === "show") return { code: 0, stdout: JSON.stringify({ ...SHOW_FIXTURE, reminders: [{ id: "rem--ai--a", project: "ai", status: "active", terminal: "t204", message: "Check CI" }] }), stderr: "" };
      return real.exec(cmd, args, opts);
    };
    env.herdr.writeTextFile = async (...a) => { writes.push(a); };
    env.herdr.spaces = () => [{ ...real.spaces()[0], machine }];
    env.herdr.panes = () => [{ id: "p1", tab: "tab1", cwd: "/h/.projects/ai", terminal: terminal || "t204" }];
    env.herdr.focused = () => (terminal ? { terminal, pane: "p1", cwd: "/h/.projects/ai" } : null);
    const Page = loadMod(env), p = new Page();
    p.init({}, cx);
    // Not the tree itself: a fake element answers to `then`, so awaiting one never ends.
    const to = async (next) => { terminal = next; p.look(cx); await cx.flush(); return { tree: p.render(cx) }; };
    const keys = (tree) => walk(tree).map((n) => n.key).filter(Boolean);
    let { tree } = await to("t29a");
    assert.ok(p.project?.reminders.length === 1 && find(tree, "t3-project-config-gear"), "a worker's project, as ever");

    // Half way through a read, with an action armed and an edit open.
    let release;
    hold = new Promise((r) => { release = r; });
    p.load(cx, true); await cx.flush();
    assert.ok(p.inflight, "still reading");
    p.reminderArmed = "rem--ai--a"; p.busy.add("x"); p.selectedCrewId = "reviewer"; p.setTab("agents", cx);
    terminal = "t204"; calls.length = 0;
    p.look(cx);
    assert.deepEqual([p.at, p.project, p.room.agents.length, p.reminderArmed, p.busy.size, p.selectedCrewId, p.fileEdit], [null, null, 0, "", 0, "", null], "nothing of the project is left");
    release(); hold = null; await cx.flush();
    tree = p.render(cx);
    assert.equal(p.project, null, "its late answer doesn't bring it back");
    const view = find(tree, "t3-project-chief");
    assert.ok(view && ["Shepherd", "t204", "Idle", "~/.projects/ai"].every((x) => strings(view).includes(x)), "who it is and where");
    assert.deepEqual(keys(tree), ["t3-project", "t3-project-chief"], "no tabs, config, refresh or reminders");
    assert.ok(!walk(view).some((n) => Object.keys(n.handlers).length), "nothing to press");
    p.listAt = 0;
    assert.deepEqual(plain(p.uiRead()), { info: "the Chief, which has no project", elements: [] }, "herdr-ctl is told so at once, never to wait for a project");
    for (const tab of ["cards", "agents", "crew", "context", "changelog", "config"]) { p.setTab(tab, cx); assert.deepEqual(keys(p.render(cx)), ["t3-project", "t3-project-chief"], tab); }
    p.handlePanelLink({ action: "refresh" }, cx); p.remindAction("cancel", "rem--ai--a", cx); p.reloadLeadContext(cx); p.crewAction("run", "reviewer", cx);
    p.listAt = 0; p.shownAt = 0; p.look(cx); await cx.flush();
    assert.deepEqual([calls, writes], [[], []], "nexus isn't run and nothing is written, whatever asks");
    chief.status = "working"; p.look(cx);
    assert.ok(strings(p.render(cx)).includes("Working"), "its status follows");
    chief.status = "idle";
    assert.ok(find((await to(null)).tree, "t3-project-chief"), "nor by its folder when no terminal is focused");

    // Every other way to a project still works, straight from the Chief.
    for (const [address, how] of [["t28c", "the Lead's label"], ["sh1", "a shell in the project's folder"], ["pc", "a chief role inside a project"]]) {
      ({ tree } = await to(address));
      assert.ok(p.project?.slug === "ai" && !p.chief && !find(tree, "t3-project-chief") && find(tree, "t3-project-toggle"), how);
      assert.ok(find((await to("t204")).tree, "t3-project-chief"), "and back to the Chief");
    }
    machine = "box";
    assert.ok(!find((await to("box/t204")).tree, "t3-project-chief") && p.project?.slug === "ai", "another machine's terminal of the same id isn't the Chief");
    Object.assign(env.herdr, real); env.liveTerminals = realTerms;
  }

  finished = true;
  console.log("ok: t3-project Control Room UI, floating Agent Inspector, Context tab, session states, follow-up/resume actions, legacy fallback and cross-project isolation verified");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
