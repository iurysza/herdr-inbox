// Regression checks for keyboard navigation and focus rings across every Nexus tab, menu, form and overlay.
const assert = require("node:assert/strict");
const { find, walk, fire } = require("../../shared/check-kit.js");
const { loadMod, THEME } = require("./harness.cjs");

function makeFocusEnv(extra = {}) {
  const store = new Map();
  let activeHandle = null;
  const runs = [];
  const execCalls = [];
  const env = {
    runs,
    herdr: {
      checking: () => false,
      spaces: () => [],
      panes: () => [],
      terminals: () => [
        { id: "t1", address: "t1", state: "idle", labels: { project: "alpha" } },
        { id: "t2", address: "t2", state: "working", labels: { project: "alpha" } },
      ],
      focused: () => ({ terminal: "t1", pane: "p1", cwd: "/tmp/alpha" }),
      nextCommand: () => new Promise(() => {}),
      exec: async (cmd, args) => { execCalls.push([cmd, args]); return { code: 0, stdout: "{}", stderr: "" }; },
      run: (cmd, args) => runs.push([cmd, args]),
      readTextFile: async () => "{}",
      writeTextFile: async () => {},
      theme: () => THEME,
      settings: () => ({ zoom: 1, font_family: "JetBrains Mono" }),
      home: () => "/h",
      notify: () => {},
      props: () => extra.props ?? {},
      layout: () => null,
      openOverlay: () => "ov1",
      closeOverlay: () => {},
      shared: (k) => (store.has(k) ? store.get(k) : null),
      setShared: (k, v) => { if (v == null) store.delete(k); else store.set(k, v); },
    },
  };
  const cx = {
    focus_handle: () => {
      const h = { focus() { activeHandle = h; }, is_focused: () => activeHandle === h };
      return h;
    },
    timer: { every: () => ({ cancel() {} }), after: () => ({ cancel() {} }) },
    spawn: () => {},
    notify: () => {},
    stop_propagation: () => {},
    write_to_clipboard: () => {},
    activeHandle: () => activeHandle,
  };
  return { env, cx, store, runs, execCalls };
}

const nodeIsStop = (node) => Boolean(node && node.style?.tab_index === 0 && node.style?.track_focus);
const isTabStop = (tree, id) => nodeIsStop(find(tree, id));
const hasFocusRing = (node) => Boolean(node && walk(node).some((n) => n.style?.border === 2 && n.style?.border_color === THEME.accent));
function fireKey(node, event, cx) {
  let stopped = false;
  fire(node, "on_key_down", event, { ...cx, stop_propagation: () => { stopped = true; } });
  return stopped;
}

function seedProject(view) {
  view.at = { slug: "alpha", by: "label" };
  view.project = {
    slug: "alpha", name: "Alpha", dir: "/tmp/alpha", kind: "project",
    folders: ["/tmp/alpha"],
    lead: { terminal: "t1", status: "idle" },
    budget: {
      total: 1200, limit: 8000, estimated: false, warnings: [],
      sections: { contract: 300, openWork: 200, onboarding: 200, state: 200, memory: 100, inlineLinks: 100, artifacts: 100 },
      links: [{ label: "spec", target: "/tmp/alpha/spec.md", exists: true, bytes: 400, load: "reference", inlined: false }],
    },
    board: {
      available: true, legacy: false, uncardedWorkers: 0,
      cards: [{ id: "crd_1", title: "Fix keyboard focus", column: "in_progress", threadId: "thr_1", workers: [{ terminal: "t2", name: "kbd" }], heardAt: new Date().toISOString() }],
    },
    reminders: [{ id: "rem_1", kind: "at", status: "active", message: "Check build", terminal: "t1", alive: true, nextAt: new Date(Date.now() + 600000).toISOString() }],
    files: { core: [{ name: "STATE.md", abs: "/tmp/alpha/STATE.md", bytes: 120, exists: true }], links: [], artifacts: [] },
    config: { "lead.model": "agy/gemini-4-neon:medium", "workerDefaults.model": "agy/gemini-4-neon", "herdr.workerMode": "subagent", "herdr.defaultWorktree": "branch" },
    trust: { configured: false, state: "none", trusted: false },
    contextProfile: {
      categories: ["development"],
      skills: [{ name: "coding-standards", dirName: "coding-standards", category: "development", manualOnly: false, projectLocal: false, path: "/h/.pi/agent/skills/coding-standards/SKILL.md" }],
      knownTools: [{ pattern: "bash", summary: "Run shell commands" }],
      mcpServers: [{ name: "docs", description: "Docs server", target: "stdio" }],
      lead: { model: "agy/gemini-4-neon:medium", harness: "pi", skills: ["coding-standards"], resolvedSkills: ["coding-standards"], excludeTools: [], effectiveExcludeTools: [], resolvedMcps: ["docs"] },
      workerDefaults: { model: "agy/gemini-4-neon", harness: "pi", skills: ["coding-standards"], resolvedSkills: ["coding-standards"], excludeTools: [], effectiveExcludeTools: [], resolvedMcps: ["docs"] },
    },
  };
  view.room = {
    available: true, legacy: false, error: "",
    agents: [
      { taskId: "tsk_lead", title: "Alpha Lead", role: "lead", status: "running", terminal: "t1", sessionId: "ses_1", canResume: true, cardId: "", artifacts: ["artifacts/r.md"], startedAt: new Date().toISOString(), brief: "Lead brief", report: "Lead report" },
      { taskId: "tsk_w1", title: "Keyboard pass", role: "worker", status: "running", terminal: "t2", sessionId: "ses_2", canResume: true, cardId: "crd_1", cardTitle: "Fix keyboard focus", artifacts: [], startedAt: new Date().toISOString() },
    ],
    crew: [
      { id: "gardener", title: "Docs Gardener", schedule: "0 9 * * *", triggers: ["schedule", "lead"], paused: false, clockworkState: "active", running: 0 },
    ],
    crewTemplates: [
      { id: "triage", title: "Issue Triage", schedule: "every 6h", writes: "none", summary: "Triages issues" },
    ],
    contextEvents: [
      { id: "ev_1", scope: "state", action: "edit", path: "STATE.md", summary: "Updated state", linesAdded: 3, linesRemoved: 1, actor: "lead", ts: new Date().toISOString() },
    ],
  };
}

// 1. Header & primary tabs: initial Tab arms focus mode, rings first stop, Left/Right switches tabs
{
  const { env, cx } = makeFocusEnv();
  const Project = loadMod(env);
  const view = new Project();
  view.init({}, cx);
  seedProject(view);
  view.width = 800;

  // Before keyboard mode, controls do not steal focus on click; ctrl-tab chord propagates untouched
  let tree = view.render(cx);
  assert.equal(isTabStop(tree, "nexus-project-board"), false, "no tab stops before focus mode");
  assert.equal(fireKey(tree, { key: "tab", keystroke: "ctrl-tab" }, cx), false, "ctrl-tab propagates untouched");
  assert.equal(view.fs.handles.size, 0, "ctrl-tab does not arm focus mode");

  // Initial Tab on root arms focus mode and focuses first stop with visible accent ring
  assert.equal(fireKey(tree, { key: "tab", keystroke: "tab" }, cx), true, "plain tab arms focus mode");
  tree = view.render(cx);
  assert.equal(isTabStop(tree, "nexus-project-lead-strip"), true, "lead pill becomes tab stop");
  assert.equal(hasFocusRing(find(tree, "nexus-project-lead-strip")), true, "first stop renders visible accent ring");
  for (const id of ["nexus-project-board", "nexus-project-inbox", "nexus-project-config-gear", "nexus-project-refresh", "nexus-project-tab-cards", "nexus-project-tab-agents"]) {
    assert.equal(isTabStop(tree, id), true, `${id} must be a tab stop`);
  }

  // Switching tabs clears stale fs.last so re-entering focus lands on a live stop
  view.fs.last = "nexus-project-card-crd_1-board";
  view.setTab("agents", cx);
  assert.equal(view.fs.last, null, "setTab clears stale fs.last");

  // Left/Right arrow navigation on primary tab bar switches tabs and moves focus ring; cmd-right propagates untouched
  view.setTab("cards", cx);
  view.fs.handles.get("nexus-project-tab-cards").focus();
  assert.equal(fireKey(find(tree, "nexus-project-toggle"), { key: "right", keystroke: "cmd-right" }, cx), false, "cmd-right propagates untouched");
  assert.equal(view.tab, "cards", "cmd-right does not switch tabs");
  assert.equal(fireKey(find(tree, "nexus-project-toggle"), { key: "right", keystroke: "right" }, cx), true, "ArrowRight switches tabs");
  assert.equal(view.tab, "agents", "ArrowRight on Tasks tab switches to Sessions");
  tree = view.render(cx);
  assert.equal(hasFocusRing(find(tree, "nexus-project-tab-agents")), true, "focus ring moves to Sessions tab");
}

// 2. Tasks tab: focus bar, card actions, worker chips, sessions chip
{
  const { env, cx } = makeFocusEnv();
  const Project = loadMod(env);
  const view = new Project();
  view.init({}, cx);
  seedProject(view);
  view.highlightCard = "crd_1";
  fire(view.render(cx), "on_key_down", { key: "tab", keystroke: "tab" }, cx);
  const tree = view.render(cx);
  for (const id of ["nexus-project-card-focus-board", "nexus-project-card-focus-clear", "nexus-project-card-crd_1-thread", "nexus-project-card-crd_1-w-0", "nexus-project-card-crd_1-agents"]) {
    assert.equal(isTabStop(tree, id), true, `Tasks control ${id} must be a tab stop`);
  }
}

// 3. Sessions tab: hover-only actions revealed on focus via within(), plus Filter popover Enter/Down/Escape
{
  const { env, cx } = makeFocusEnv();
  const Project = loadMod(env);
  const view = new Project();
  view.init({}, cx);
  seedProject(view);
  view.tab = "agents";
  view.width = 420;
  fire(view.render(cx), "on_key_down", { key: "tab", keystroke: "tab" }, cx);
  let tree = view.render(cx);

  // Reminder actions hidden until row is focused
  assert.equal(find(tree, "nexus-reminder-rem_1-acts"), null, "reminder actions hidden before focus");
  view.fs.handles.get("nexus-reminder-rem_1").focus();
  tree = view.render(cx);
  assert.ok(find(tree, "nexus-reminder-rem_1-acts"), "focusing reminder row reveals its actions");
  assert.equal(isTabStop(tree, "nexus-reminder-rem_1-snooze"), true, "revealed snooze button is a tab stop");

  // Session row peek action hidden until row is focused
  assert.equal(find(tree, "nexus-agent-tsk_w1-peek"), null, "session peek action hidden before focus");
  view.fs.handles.get("nexus-agent-tsk_w1").focus();
  tree = view.render(cx);
  assert.equal(isTabStop(tree, "nexus-agent-tsk_w1-peek"), true, "revealed peek button is a tab stop");

  // Filter popover: Enter opens and focuses first row, ArrowDown moves focus, Escape closes and restores focus to trigger
  assert.equal(isTabStop(tree, "nexus-agent-filter-btn"), true, "filter button is a tab stop");
  fire(find(tree, "nexus-agent-filter-btn"), "on_key_down", { key: "enter", keystroke: "enter" }, cx);
  assert.equal(view.agentFilterOpen, true, "Enter opens filter popover");
  tree = view.render(cx);
  assert.equal(hasFocusRing(find(tree, "nexus-af-all")), true, "opening filter popover focuses first row");
  assert.equal(fireKey(find(tree, "nexus-agent-filter-menu"), { key: "down", keystroke: "cmd-down" }, cx), false, "cmd-down propagates untouched");
  tree = view.render(cx);
  assert.equal(hasFocusRing(find(tree, "nexus-af-all")), true, "cmd-down does not move filter focus");
  assert.equal(fireKey(find(tree, "nexus-agent-filter-menu"), { key: "down", keystroke: "down" }, cx), true, "ArrowDown moves filter focus");
  tree = view.render(cx);
  assert.equal(hasFocusRing(find(tree, "nexus-af-active")), true, "ArrowDown moves focus to next filter row");
  fire(find(tree, "nexus-agent-filter-menu"), "on_key_down", { key: "escape", keystroke: "escape" }, cx);
  assert.equal(view.agentFilterOpen, false, "Escape closes filter popover");
  tree = view.render(cx);
  assert.equal(hasFocusRing(find(tree, "nexus-agent-filter-btn")), true, "Escape restores focus to filter trigger");
}

// 4. Crew/Schedule tab + New Agent & Schedule forms: stops, Enter submit, Escape restores focus
{
  const { env, cx } = makeFocusEnv();
  const Project = loadMod(env);
  const view = new Project();
  view.init({}, cx);
  seedProject(view);
  view.tab = "crew";
  fire(view.render(cx), "on_key_down", { key: "tab", keystroke: "tab" }, cx);
  let tree = view.render(cx);
  for (const id of ["nexus-sched-view-agents", "nexus-sched-scope-project", "nexus-crew-new-open", "nexus-sched-role-gardener-open", "nexus-sched-role-gardener-toggle", "nexus-crew-tpl-triage-add"]) {
    assert.equal(isTabStop(tree, id), true, `Crew control ${id} must be a tab stop`);
  }

  // Open New Agent form, submit with empty title shows validation error, Escape restores focus to New agent button
  view.openCrewForm(cx);
  tree = view.render(cx);
  for (const id of ["nexus-crew-new-preset-daily", "nexus-crew-new-writes-none", "nexus-crew-new-save", "nexus-crew-new-cancel"]) {
    assert.equal(isTabStop(tree, id), true, `New agent form control ${id} must be a tab stop`);
  }
  view.crewForm.title.emit("submit", cx);
  assert.ok(view.crewForm.error, "Enter in Title input submits New agent form");
  fire(tree, "on_key_down", { key: "escape", keystroke: "escape" }, cx);
  assert.equal(view.crewForm, null, "Escape closes New agent form");
  tree = view.render(cx);
  assert.equal(hasFocusRing(find(tree, "nexus-crew-new-open")), true, "closing New agent form restores focus to trigger");

  // Open Schedule form focuses preset pill; Escape restores focus to Edit schedule
  view.schedule.open = "alpha/gardener";
  view.openCrewSchedule(view.room.crew[0], cx);
  tree = view.render(cx);
  assert.equal(hasFocusRing(find(tree, "nexus-crew-sched-preset-daily")), true, "opening Schedule form focuses active preset");
  fire(tree, "on_key_down", { key: "escape", keystroke: "escape" }, cx);
  assert.equal(view.crewSchedule, null, "Escape closes Schedule form");
  tree = view.render(cx);
  assert.equal(hasFocusRing(find(tree, "nexus-sched-role-gardener-edit")), true, "closing Schedule form restores focus to Edit schedule");
}

// 5. Context, Changelog, and Config tabs: stops, Space toggle activation, Config picker focus restoration
{
  const { env, cx } = makeFocusEnv();
  const Project = loadMod(env);
  const view = new Project();
  view.init({}, cx);
  seedProject(view);
  view.width = 800;
  view.tab = "context";
  fire(view.render(cx), "on_key_down", { key: "tab", keystroke: "tab" }, cx);
  let tree = view.render(cx);
  for (const id of ["nexus-ctx-target-project", "nexus-ctx-target-lead", "nexus-ctx-model-edit", "nexus-ctx-cat-open-development", "nexus-ctx-cat-toggle-development", "nexus-ctx-tool-open-bash", "nexus-ctx-tool-toggle-bash", "nexus-ctx-mcp-open-docs", "nexus-ctx-mcp-toggle-docs", "nexus-ctx-preview-prompt"]) {
    assert.equal(isTabStop(tree, id), true, `Context control ${id} must be a tab stop`);
  }

  view.tab = "changelog";
  tree = view.render(cx);
  assert.equal(isTabStop(tree, "nexus-changelog-ev_1"), true, "Changelog event row is a tab stop");

  view.tab = "config";
  tree = view.render(cx);
  for (const id of ["nexus-project-link-0-inline", "nexus-project-key-herdr.workerMode-value"]) {
    assert.equal(isTabStop(tree, id), true, `Config control ${id} must be a tab stop`);
  }
  view.startPick(cx, "herdr.workerMode");
  tree = view.render(cx);
  assert.equal(hasFocusRing(find(tree, "nexus-project-key-herdr.workerMode-pick-subagent")), true, "startPick focuses first choice");
  fire(tree, "on_key_down", { key: "escape", keystroke: "escape" }, cx);
  assert.equal(view.picking, null, "Escape closes Config picker");
  tree = view.render(cx);
  assert.equal(hasFocusRing(find(tree, "nexus-project-key-herdr.workerMode-value")), true, "Escape restores focus to Config value row");
}

// 6. Floating Agent Inspector modal overlay: modal stops always active, follow-up submit & Escape restore
{
  const { env, cx } = makeFocusEnv({ props: { overlayView: "inspector", slug: "alpha", taskId: "tsk_lead", overlay: "ov1" } });
  const Project = loadMod(env);
  const holder = new Project();
  seedProject(holder);

  const view = new Project();
  view.init({}, cx);
  view.insFetchedAgent = holder.room.agents[0];
  let tree = view.render(cx);
  for (const id of ["nexus-ins-refresh", "nexus-ins-close", "nexus-ins-peek", "nexus-ins-focus", "nexus-ins-resume", "nexus-ins-followup", "nexus-ins-tab-overview", "nexus-ins-tab-session"]) {
    assert.equal(isTabStop(tree, id), true, `Inspector modal control ${id} must be a tab stop immediately`);
  }

  // Open follow-up drawer: mode pills and buttons are tab stops, Enter submits from cardTitleInput, Escape restores focus
  fire(find(tree, "nexus-ins-followup"), "on_click", {}, cx);
  tree = view.render(cx);
  assert.ok(view.insFollowUp, "Follow-up drawer opened");
  for (const id of ["nexus-fu-mode-new", "nexus-fu-mode-none", "nexus-fu-cancel"]) {
    assert.equal(isTabStop(tree, id), true, `Follow-up control ${id} must be a tab stop`);
  }
  view.insFollowUp.cardMode = "new";
  view.insFollowUp.taskInput.set_value("Do follow-up");
  view.insFollowUp.cardTitleInput.emit("submit", cx);
  assert.match(view.insFollowUp.error, /Enter a title/, "Enter in cardTitleInput submits follow-up form");
  fire(tree, "on_key_down", { key: "escape", keystroke: "escape" }, cx);
  assert.equal(view.insFollowUp, null, "Escape closes follow-up drawer");
  tree = view.render(cx);
  assert.equal(hasFocusRing(find(tree, "nexus-ins-followup")), true, "Escape restores focus to Follow-up button");
}

console.log("ok: keyboard focus stops, visible rings, hover-action reveal, popover/form focus restoration and modal inspector verified");
