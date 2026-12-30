// Control Room seam v1 checks (room-model.js): synthetic fixtures for full room, legacy nexus,
// no-session, expired session, offline/error, cross-project isolation, safe argv builders and bidirectional links.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = ["schedule.js", "room-model.js"].map((f) => fs.readFileSync(path.join(__dirname, f), "utf8").replace(/^import .*\n/gm, "").replace(/^export /gm, "")).join("\n");
const context = vm.createContext({ Number, String, Array, Object, Math, JSON, RegExp, Boolean, Set, Map, Date });
vm.runInContext(
  src +
    "\nglobalThis.r = { ROOM_VERSION, MAX_ROOM_LIMIT, AGENT_STATUSES, LEARNING_KINDS, CONSOLIDATION_STATES, MEMORY_CATEGORIES, MEMORY_STATES, CONSOLIDATOR_STATUSES, safeId, safeHttpUrl, artifactDisplayName, isLeadAgent, isTerminalLive, isAgentLive, emptyRoom, classifyRoomError, classifySessionError, normalizeRoom, normalizeSession, normalizeFollowUpResult, normalizeResumeResult, normalizeResolveResult, normalizeReloadLeadResult, pageQueryLimit, applyFirstPage, mergeNextPage, agentRowMeta, roomArgs, roomSessionArgs, roomResumeArgs, roomResolveArgs, leadReloadArgs, followUpArgs, resolveLead, leadOnTerminal, isActiveAgent, filterAgents, groupAgents, agentCounts, agentsForCard, childAgents, formatDuration, defaultFollowUpCard, encodePanelLink, parsePanelLink, resolveDelegator, matchCardWorkerAgent, findProjectFile, isCrewAgent, roleLabel, crewRunArgs, crewPauseArgs, crewResumeArgs, crewSyncArgs, crewResult, crewResultTone, crewMemoryText, crewIsScheduled, MAX_CONTEXT_EVENTS, crewGroups, crewPicked, crewRunsOf, eventScopes, crewClock, untilText, crewResultTip, crewScheduleOn, crewScheduleText, formatSchedule, scheduleTip, crewCanSync, crewEnableArgs, crewDisableArgs, roleJsonSchedules, crewAvailableTemplates, crewAddArgs, normalizeReminders, remindersByTerminal, reminderWhen, reminderExpiry, remindersClock, remindSnoozeArgs, remindPauseArgs, remindResumeArgs, remindCancelArgs };",
  context,
);
const r = context.r;
const plain = (x) => JSON.parse(JSON.stringify(x));
const eq = (a, b, msg) => (msg ? assert.deepEqual(plain(a), plain(b), msg) : assert.deepEqual(plain(a), plain(b)));

// ---- Synthetic fixture: full Control Room (active Lead, active + former workers, lineage, memory, consolidator) ----
const fullRoomRaw = {
  version: 1,
  agents: [
    {
      taskId: "tsk_lead_1",
      title: "Agent Infra Lead shift #4",
      role: "lead",
      status: "running",
      cardId: "crd_01",
      cardTitle: "Control Room UI",
      sessionId: "ses_lead_01",
      harness: "pi",
      model: "agy/gemini-4-neon",
      terminal: "t28c",
      startedAt: "2026-12-18T10:00:00Z",
      brief: "Coordinate Control Room backend, Pilot and Herdr UI workers.",
      report: "",
      artifacts: ["artifacts/handoffs/control-room.md"],
      learnings: [{ kind: "decision", text: "Shared seam v1 uses nexus room --json." }],
      consolidation: "pending",
      canResume: true,
    },
    {
      taskId: "tsk_w1",
      title: "Build t3-project Control Room UI",
      role: "worker",
      status: "running",
      cardId: "crd_01",
      cardTitle: "Control Room UI",
      sessionId: "ses_w1",
      harness: "pi",
      model: "agy/gemini-4-neon",
      terminal: "t29a",
      parentTaskId: "tsk_lead_1",
      delegatedBy: "tsk_lead_1",
      startedAt: "2026-12-18T11:00:00Z",
      brief: "Implement Agents, Memory, Floating Inspector and follow-up actions.",
      report: "",
      artifacts: [{ relPath: "artifacts/reports/ui-plan.md" }],
      learnings: [],
      consolidation: "none",
      canResume: false,
    },
    {
      taskId: "tsk_w2",
      title: "Verify Pilot session adapter",
      role: "worker",
      status: "done",
      cardId: "crd_02",
      cardTitle: "Pilot inspect-session",
      sessionId: "ses_w2",
      harness: "pi",
      model: "agy/gemini-4-neon",
      terminal: "t27z",
      parentTaskId: "tsk_lead_1",
      delegatedBy: "tsk_lead_1",
      startedAt: "2026-12-17T14:00:00Z",
      finishedAt: "2026-12-17T14:42:00Z",
      brief: "Add inspect-session bounded dialogue output.",
      report: "Implemented inspect-session with tag verification and byte bounds.",
      artifacts: ["artifacts/reports/pilot-check.md", "artifacts/reports/pilot-check.md"],
      learnings: [
        { kind: "learned", text: "Tag verification rejects cwd-only matches." },
        { kind: "risk", text: "Sessions older than 30d may be purged." },
        { kind: "unknown_kind", text: "Falls back to learned." },
        { kind: "failed", text: "   " },
      ],
      consolidation: "processed",
      canResume: true,
    },
    {
      taskId: "tsk_w3",
      title: "Legacy shell worker without session",
      role: "worker",
      status: "failed",
      cardId: "crd_02",
      cardTitle: "Pilot inspect-session",
      sessionId: "",
      harness: "shell",
      model: "",
      terminal: "",
      parentTaskId: "tsk_lead_1",
      startedAt: "2026-12-16T09:00:00Z",
      finishedAt: "2026-12-16T09:05:00Z",
      report: "Exited 1: missing sqlite fixture.",
      artifacts: [],
      learnings: [{ kind: "failed", text: "Fixture DB must be seeded before CLI test." }],
      consolidation: "pending",
      canResume: false,
    },
    { title: "missing taskId is dropped", role: "worker", status: "done" },
    { taskId: "-bad-flag-id", title: "flag injection dropped", role: "worker", status: "done" },
  ],
  memory: [
    {
      id: "mem_1",
      category: "decision",
      text: "Never run inbox/scripts/sync.sh against live Herdr.",
      state: "current",
      taskId: "tsk_lead_1",
      cardId: "crd_01",
      threadUrl: "http://127.0.0.1:61726/#project=prj_ai&thread=msg_1",
      sourceUrl: "https://github.com/iurysza/herdr-inbox",
      createdAt: "2026-12-17T12:00:00Z",
      sourceIds: ["tsk_lead_1", "crd_01"],
    },
    {
      id: "mem_2",
      category: "implementation",
      text: "Floating inspector uses kind:window so it stays open beside terminals.",
      state: "proposed",
      reason: "Shadow batch candidate from worker learnings.",
      taskId: "tsk_w1",
      cardId: "crd_01",
      createdAt: "2026-12-18T11:30:00Z",
      sourceIds: ["tsk_w1"],
    },
    {
      id: "mem_3",
      category: "decision",
      text: "Stale decision: session history reads JSONL directly from ~/.pi.",
      state: "conflict",
      reason: "Conflicts with approved Pilot adapter rule: never read raw session files.",
      taskId: "tsk_w2",
      cardId: "crd_02",
      threadUrl: "http://127.0.0.1:61726/#project=prj_ai&thread=msg_2",
      sourceUrl: "javascript:alert(1)",
      createdAt: "2026-12-18T11:45:00Z",
      sourceIds: ["tsk_w2", "mem_1"],
    },
    {
      id: "mem_4",
      category: "project",
      text: "Old 5-part context budget cap.",
      state: "superseded",
      reason: "Replaced by 7-part Wave 2 budget.",
      createdAt: "2026-12-15T10:00:00Z",
      sourceIds: [],
    },
    {
      id: "mem_5",
      category: "product",
      text: "Auto-resume failed workers on click.",
      state: "rejected",
      reason: "Human decision: explicit resume only.",
      createdAt: "2026-12-14T10:00:00Z",
      sourceIds: [],
    },
    { id: "mem_bad", text: "   ", category: "project", state: "current" },
  ],
  consolidator: {
    status: "idle",
    model: "agy/gemini-4-neon",
    pending: 2,
    lastRunAt: "2026-12-18T11:46:00Z",
    terminal: "",
    summary: "Proposed 1 implementation note, flagged 1 stale decision conflict.",
    costUsd: 0.014,
  },
};

// 1. Full room normalization, URL sanitization, deduplication, and counts
{
  const room = r.normalizeRoom(fullRoomRaw, "agent-infra");
  assert.equal(room.available, true);
  assert.equal(room.legacy, false);
  assert.equal(room.agents.length, 4, "entries without valid safe taskId are dropped");
  assert.equal(room.memory.length, 5, "blank memory text is dropped");
  assert.equal(room.agents[2].artifacts.length, 1, "duplicate artifacts deduped");
  eq(
    room.agents[2].learnings.map((l) => l.kind),
    ["learned", "risk", "learned"],
    "blank learning dropped, unknown kind falls back to learned",
  );
  const conflict = room.memory.find((m) => m.id === "mem_3");
  assert.equal(conflict.threadUrl, "http://127.0.0.1:61726/#project=prj_ai&thread=msg_2");
  assert.equal(conflict.sourceUrl, "", "javascript: URL rejected fail-closed");
  assert.equal(conflict.existingSummary, "", "an entry without curated summaries normalizes them to empty");
  const curated = r.normalizeRoom({ version: 1, agents: [], memory: [
    { id: "mem_c", category: "decision", state: "conflict", text: "Body.", existingSummary: "  Keep 30s strict. ", incomingSummary: "Use 300s sliding." },
  ] }, "agent-infra").memory[0];
  assert.equal(curated.existingSummary, "Keep 30s strict.", "curated existingSummary is read and trimmed");
  assert.equal(curated.incomingSummary, "Use 300s sliding.", "curated incomingSummary is read");
  assert.equal(room.consolidator.status, "idle");
  assert.equal(room.consolidator.pending, 2);
}

// 2. Cross-project isolation: envelope mismatch AND per-record project mismatch fail closed
{
  const wrongEnvelope = r.normalizeRoom({ ...fullRoomRaw, slug: "other-project" }, "agent-infra");
  assert.equal(wrongEnvelope.available, false);
  assert.equal(wrongEnvelope.agents.length, 0);
  assert.match(wrongEnvelope.error, /Cross-project mismatch/);

  const leakedRecords = r.normalizeRoom(
    {
      version: 1,
      agents: [
        { taskId: "tsk_ok", title: "Mine", role: "worker", status: "done", project: "agent-infra" },
        { taskId: "tsk_leak", title: "Other", role: "worker", status: "done", project: "feed-pt" },
      ],
      memory: [
        { id: "m_ok", category: "project", text: "Mine", state: "current", project: "agent-infra" },
        { id: "m_leak", category: "project", text: "Leak", state: "current", slug: "feed-pt" },
      ],
      consolidator: { status: "idle", model: "agy/gemini-4-neon", pending: 0 },
    },
    "agent-infra",
  );
  eq(leakedRecords.agents.map((a) => a.taskId), ["tsk_ok"], "foreign-project agent dropped");
  eq(leakedRecords.memory.map((m) => m.id), ["m_ok"], "foreign-project memory dropped");
}

// 3. Legacy nexus, offline/error, unsupported version, and session error states (no session, expired, isolated, offline)
{
  assert.equal(r.classifyRoomError({ code: 2, stderr: 'Error [USAGE]: unknown command "room"' }).kind, "legacy");
  assert.equal(r.classifyRoomError({ code: -1, stderr: "Error: timed out" }).kind, "offline");
  assert.equal(r.classifyRoomError({ code: 1, stderr: 'Error [NOT_FOUND]: project "missing" not found' }).kind, "error", "missing project is error, not offline");
  assert.equal(r.classifyRoomError({ code: 1, stderr: "Error [IO]: sqlite busy" }).kind, "error");

  const badVer = r.normalizeRoom({ version: 99, agents: [], memory: [] }, "agent-infra");
  assert.equal(badVer.available, false);
  assert.match(badVer.error, /Unsupported room schema version/);

  assert.equal(r.classifySessionError({ code: 1, stderr: "Error: session expired or purged" }, { sessionId: "s1" }).kind, "expired");
  assert.equal(r.classifySessionError({ code: 1, stderr: 'Error [NOT_FOUND]: session "s1" not found for project "alpha"' }, { sessionId: "s1" }).kind, "expired");
  assert.equal(r.classifySessionError({ code: 1, stderr: "Error: project mismatch for session" }, { sessionId: "s1" }).kind, "isolated");
  assert.equal(r.classifySessionError({ code: 2, stderr: 'Error [POLICY_VIOLATION]: session "s2" rejected for project "alpha": belongs to project "beta"' }, { sessionId: "s2" }).kind, "isolated", "real nexus/pilot cross-project rejection classified as isolated");
  assert.equal(r.classifySessionError({ code: 1, stderr: 'Error [NOT_FOUND]: task "tsk_1" has no recorded session (legacy or sessionless task)' }, { sessionId: "" }).kind, "none", "real nexus sessionless error classified as none");
  assert.equal(r.classifySessionError({ code: 1, stderr: "" }, { sessionId: "" }).kind, "none");
  assert.equal(r.classifySessionError({ code: -1, stderr: "timed out" }, { sessionId: "s1" }).kind, "offline");

  const ses = r.normalizeSession({
    messages: [
      { role: "user", text: "Build control room" },
      { role: "assistant", text: "Done." },
      { role: "tool", text: "" },
    ],
    truncated: true,
  });
  assert.equal(ses.messages.length, 2, "empty message dropped");
  assert.equal(ses.truncated, true);
  assert.equal(r.normalizeSession(null), null);
}

// 4. Safe CLI argv builders (room, session, resume, follow-up) and fail-closed validation
{
  eq(r.roomArgs("agent-infra").argv, ["room", "agent-infra", "--json"]);
  eq(r.roomArgs("agent-infra", { task: "tsk_1", limit: 25, offset: 50 }).argv, [
    "room", "agent-infra", "--json", "--task", "tsk_1", "--limit", "25", "--offset", "50",
  ]);
  assert.ok(r.roomArgs("--evil").error, "rejects flag-like slug");
  assert.ok(r.roomArgs("agent-infra", { task: "-x" }).error, "rejects flag-like taskId");
  assert.ok(r.roomArgs("agent-infra", { limit: 0 }).error, "rejects non-positive limit");

  eq(r.roomSessionArgs("agent-infra", "tsk_w2").argv, ["room", "agent-infra", "--session", "tsk_w2", "--json"]);
  assert.ok(r.roomSessionArgs("agent-infra", "").error);

  eq(r.roomResumeArgs("agent-infra", "tsk_lead_1", true).argv, ["room", "agent-infra", "--resume", "tsk_lead_1", "--json"], "Lead CLI uses same resume seam");
  assert.ok(r.roomResumeArgs("agent-infra", "tsk_w3", false).error, "refuses resume when canResume is false");

  eq(
    r.followUpArgs("agent-infra", { fromTaskId: "tsk_w2", task: "Add pagination test", cardId: "crd_02", model: "agy/gemini-4-neon" }).argv,
    ["follow-up", "agent-infra", "--from", "tsk_w2", "--task", "Add pagination test", "--card", "crd_02", "--model", "agy/gemini-4-neon", "--json"],
  );
  eq(
    r.followUpArgs("agent-infra", { fromTaskId: "tsk_lead_1", task: "Continue shift", cardTitle: "Shift #5" }).argv,
    ["follow-up", "agent-infra", "--from", "tsk_lead_1", "--task", "Continue shift", "--card-title", "Shift #5", "--json"],
    "Lead CLI follow-up uses same seam",
  );
  assert.ok(r.followUpArgs("agent-infra", { fromTaskId: "tsk_w2", task: "   " }).error, "empty task rejected");
  assert.ok(r.followUpArgs("agent-infra", { fromTaskId: "tsk_w2", task: "x", cardId: "c1", cardTitle: "t1" }).error, "cardId and cardTitle mutually exclusive");
  assert.ok(r.followUpArgs("agent-infra", { fromTaskId: "tsk_w2", task: "x", model: "--bad" }).error, "flag-like model rejected");
}

// 5. Persistent Lead resolution, live terminals, filtering, grouping & bidirectional navigation
{
  const room = r.normalizeRoom(fullRoomRaw, "agent-infra");
  const liveTerms = [{ address: "t28c" }, { address: "t29a" }];
  const lead = r.resolveLead({ lead: { terminal: "t28c", status: "running" } }, room, liveTerms);
  assert.equal(lead.agent.taskId, "tsk_lead_1");
  assert.equal(lead.live, true);

  // Legacy nexus fallback: no room agents, still resolves persistent Lead from nexus show
  const legacyLead = r.resolveLead({ lead: { terminal: "t28c", status: "done" } }, r.emptyRoom({ legacy: true }), liveTerms);
  assert.equal(legacyLead.agent, null);
  assert.equal(legacyLead.terminal, "t28c");
  assert.equal(legacyLead.live, true);

  const grouped = r.groupAgents(room.agents, liveTerms);
  eq(grouped[0].agents.map((a) => a.taskId), ["tsk_lead_1", "tsk_w1"], "Active group puts Lead first, then active workers");
  eq(grouped[1].agents.map((a) => a.taskId), ["tsk_w2", "tsk_w3"], "History group sorts newest finished first");

  eq(r.filterAgents(room.agents, { query: "pilot" }, liveTerms).map((a) => a.taskId), ["tsk_lead_1", "tsk_w2", "tsk_w3"]);
  eq(r.filterAgents(room.agents, { query: "inspect-session" }, liveTerms).map((a) => a.taskId), ["tsk_w2", "tsk_w3"]);
  eq(r.filterAgents(room.agents, { role: "lead" }, liveTerms).map((a) => a.taskId), ["tsk_lead_1"]);
  eq(r.filterAgents(room.agents, { status: "failed" }, liveTerms).map((a) => a.taskId), ["tsk_w3"]);
  eq(r.filterAgents(room.agents, { cardId: "crd_01" }, liveTerms).map((a) => a.taskId), ["tsk_lead_1", "tsk_w1"]);

  eq(r.agentCounts(room.agents, liveTerms), { total: 4, active: 2, running: 2, blocked: 0, failed: 1, done: 1, leads: 1 });
  eq(r.agentsForCard(room.agents, "crd_02").map((a) => a.taskId), ["tsk_w2", "tsk_w3"]);
  eq(r.childAgents(room.agents, "tsk_lead_1").map((a) => a.taskId), ["tsk_w1", "tsk_w2", "tsk_w3"]);
  eq(r.defaultFollowUpCard(room.agents[1]), { mode: "same", cardId: "crd_01", cardTitle: "Control Room UI" });
  eq(r.defaultFollowUpCard({ taskId: "x", cardId: "" }), { mode: "none", cardId: "", cardTitle: "" });
}

// 6. Durations, artifact names and safe URLs
{
  const room = r.normalizeRoom(fullRoomRaw, "agent-infra");
  assert.equal(r.formatDuration("2026-12-17T14:00:00Z", "2026-12-17T14:42:00Z"), "42m 0s");
  assert.equal(r.artifactDisplayName("artifacts/reports/pilot-check.md"), "pilot-check.md");
  assert.equal(r.safeHttpUrl("https://example.com/a?b=1"), "https://example.com/a?b=1");
  assert.equal(r.safeHttpUrl("file:///etc/passwd"), "");
}

// 7. Real nexus response normalizers (follow-up nested spawn, resume) & cross-project rejection
{
  const fu = r.normalizeFollowUpResult({
    project: "alpha",
    parentTaskId: "tsk_w2",
    cardId: "crd_02",
    brief: "Context...",
    spawn: { project: "alpha", terminal: "t31f", taskId: "tsk_fu_1", card: "crd_02", status: "ok" },
  }, "alpha", "tsk_w2");
  eq(fu, { ok: true, terminal: "t31f", taskId: "tsk_fu_1", cardId: "crd_02", parentTaskId: "tsk_w2", status: "ok", dryRun: false });
  assert.equal(r.normalizeFollowUpResult({ project: "beta", spawn: { terminal: "t1" } }, "alpha", "tsk_w2").ok, false, "rejects cross-project follow-up");
  assert.equal(r.normalizeFollowUpResult({ project: "alpha", parentTaskId: "tsk_other", spawn: { terminal: "t1" } }, "alpha", "tsk_w2").ok, false, "rejects wrong parentTaskId");

  const res = r.normalizeResumeResult({ project: "alpha", taskId: "tsk_w2", terminal: "t30r", title: "Resume W2", mode: "tab", harness: "pi", status: "ok" }, "alpha", "tsk_w2");
  eq(res, { ok: true, terminal: "t30r", taskId: "tsk_w2", title: "Resume W2", mode: "tab", harness: "pi", status: "ok" });
  assert.equal(r.normalizeResumeResult({ project: "beta", taskId: "tsk_w2", terminal: "t30r" }, "alpha", "tsk_w2").ok, false, "rejects cross-project resume");
  assert.equal(r.normalizeResumeResult({ project: "alpha", taskId: "tsk_other", terminal: "t30r" }, "alpha", "tsk_w2").ok, false, "rejects mismatched taskId");
}

// 8. Pagination (N+1 probe eliminates phantom Load More at exact page boundary, merges pages with dedup, respects MaxRoomLimit)
{
  assert.equal(r.pageQueryLimit(40), 41);
  assert.equal(r.pageQueryLimit(200), 200);
  const mk = (n) => Array.from({ length: n }, (_, i) => ({ taskId: `tsk_${i + 1}` }));

  // Exact 40 items -> query limit 41 returns 40 -> hasMore is FALSE (no phantom Load more!)
  const exact40 = r.applyFirstPage([], mk(40), 40);
  assert.equal(exact40.agents.length, 40);
  assert.equal(exact40.hasMore, false);

  // 41+ items -> query limit 41 returns 41 -> slice to 40, hasMore is TRUE
  const page1 = r.applyFirstPage([], mk(41), 40);
  assert.equal(page1.agents.length, 40);
  assert.equal(page1.hasMore, true);

  // Page 2 with overlapping boundary item (concurrent spawn shifted offset by 1) + 5 new items
  const incoming2 = [{ taskId: "tsk_40" }, { taskId: "tsk_41" }, { taskId: "tsk_42" }, { taskId: "tsk_43" }, { taskId: "tsk_44" }, { taskId: "tsk_45" }];
  const page2 = r.mergeNextPage(page1.agents, incoming2, 40);
  assert.equal(page2.agents.length, 45);
  assert.equal(page2.addedCount, 5);
  assert.equal(page2.hasMore, false);
  assert.equal(page2.roomLimit, 45);

  // Refresh when user had paged past MAX_ROOM_LIMIT (205 items) preserves tail beyond 200
  const paged205 = mk(205);
  const refreshed = r.applyFirstPage(paged205, mk(200), 200);
  assert.equal(refreshed.agents.length, 205);
  assert.equal(refreshed.hasMore, true);

  // Sessions row subtitle: no repeated terminal, no raw harness, short model.
  assert.equal(r.agentRowMeta({ title: "t28c", terminal: "t28c", harness: "pi" }, true, true), "Lead · live");
  assert.equal(r.agentRowMeta({ title: "Build UI", terminal: "t29a", harness: "pi", model: "agy/gemini-4-neon" }, false, false), "t29a · gemini-4-neon");
  assert.equal(r.agentRowMeta({ title: "Build UI", terminal: "", harness: "pi" }, false, false), "");
}

// 9. Scoped panel links, delegator resolution, card worker matching, and project file lookup
{
  assert.equal(r.encodePanelLink("focus-card", "alpha", "crd_01"), "t3-project.focus-card@alpha:crd_01");
  eq(r.parsePanelLink("focus-card@alpha:crd_01"), { action: "focus-card", slug: "alpha", target: "crd_01" });
  assert.equal(r.encodePanelLink("open-card", "alpha", "crd_01"), "t3-project.open-card@alpha:crd_01");
  eq(r.parsePanelLink("refresh@alpha"), { action: "refresh", slug: "alpha", target: "" });
  eq(r.parsePanelLink("open:artifacts/reports/a.md"), { action: "open", slug: "", target: "artifacts/reports/a.md" }, "legacy unscoped command still works");

  const room = r.normalizeRoom(fullRoomRaw, "agent-infra");
  eq(r.resolveDelegator({ delegatedBy: "macbook/t28c", parentTaskId: "" }, room.agents, [{ address: "t28c" }]),
    { kind: "task", taskId: "tsk_lead_1", label: "Agent Infra Lead shift #4" }, "resolves qualified terminal delegator to Lead task");
  eq(r.resolveDelegator({ delegatedBy: "t99x", parentTaskId: "" }, room.agents, [{ address: "t99x" }]),
    { kind: "terminal", terminal: "t99x", label: "t99x" }, "resolves unrecorded live terminal to terminal focus");
  eq(r.resolveDelegator({ delegatedBy: "chief", parentTaskId: "" }, room.agents, []),
    { kind: "text", label: "chief" }, "non-task plain delegator stays non-clickable text");

  const reusedTermAgents = [
    { taskId: "tsk_new", terminal: "t29a", status: "running", cardId: "crd_01", startedAt: "2026-12-18T12:00:00Z" },
    { taskId: "tsk_old", terminal: "t29a", status: "done", cardId: "crd_01", startedAt: "2026-12-17T12:00:00Z" },
  ];
  assert.equal(r.matchCardWorkerAgent(reusedTermAgents, reusedTermAgents, "t29a", [{ address: "t29a" }]).taskId, "tsk_new", "prefers live/newest agent on reused terminal");

  const projFiles = {
    files: {
      core: [{ name: "STATE.md", rel: "STATE.md", abs: "/p/STATE.md" }],
      links: [],
      artifacts: [
        { name: "audit.md", rel: "artifacts/reports/audit.md", abs: "/p/artifacts/reports/audit.md" },
        { name: "demo", rel: "artifacts/studios/demo", abs: "/p/artifacts/studios/demo", bundle: true },
      ],
    },
  };
  assert.equal(r.findProjectFile(projFiles, "./artifacts/reports/audit.md").rel, "artifacts/reports/audit.md");
  assert.equal(r.findProjectFile(projFiles, "reports/audit.md").rel, "artifacts/reports/audit.md", "matches relative path without artifacts/ prefix");
  assert.equal(r.findProjectFile(projFiles, "artifacts/studios/demo/index.html").rel, "artifacts/studios/demo", "matches inner file to studio bundle");
}

// 10. Closed blocked workers move to History (not Active) and do not trigger live blocked alert; resolve CLI helpers
{
  const agents = [
    { taskId: "tsk_closed_blk", title: "Closed Blocked", role: "worker", status: "blocked", terminal: "t2wm", startedAt: "2026-12-19T09:02:26Z", finishedAt: "2026-12-19T09:04:24Z" },
    { taskId: "tsk_open_blk", title: "Open Blocked", role: "worker", status: "blocked", terminal: "t2xx", startedAt: "2026-12-19T10:00:00Z", finishedAt: "" },
    { taskId: "tsk_live_blk", title: "Live Blocked", role: "worker", status: "blocked", terminal: "t2lv", startedAt: "2026-12-19T10:05:00Z", finishedAt: "2026-12-19T10:06:00Z" },
  ];
  const liveTerms = [{ address: "t2lv" }];
  assert.equal(r.isActiveAgent(agents[0], liveTerms), false, "closed blocked worker with dead terminal is NOT active");
  assert.equal(r.isActiveAgent(agents[1], liveTerms), true, "unclosed blocked worker IS active");
  assert.equal(r.isActiveAgent(agents[2], liveTerms), true, "blocked worker with live terminal IS active");

  const groupsOnlyClosed = r.groupAgents([agents[0]], []);
  eq(groupsOnlyClosed[0].agents, [], "closed blocked worker does not appear in Active");
  eq(groupsOnlyClosed[1].agents.map((a) => a.taskId), ["tsk_closed_blk"], "closed blocked worker appears in Recent & former");

  eq(r.roomResolveArgs("agent-infra", "tsk_closed_blk", "done", "Fixed").argv,
    ["room", "resolve", "agent-infra", "tsk_closed_blk", "--status", "done", "--note", "Fixed", "--json"]);
  assert.ok(r.roomResolveArgs("agent-infra", "tsk_closed_blk", "bogus").error, "rejects invalid resolve status");
  eq(r.normalizeResolveResult({ project: "agent-infra", taskId: "tsk_closed_blk", previousStatus: "blocked", status: "done", note: "Fixed", resolvedAt: "2026-12-19T12:00:00Z" }, "agent-infra", "tsk_closed_blk"),
    { ok: true, taskId: "tsk_closed_blk", previousStatus: "blocked", status: "done", note: "Fixed", resolvedAt: "2026-12-19T12:00:00Z" });
  assert.equal(r.normalizeResolveResult({ project: "other", taskId: "tsk_closed_blk", status: "done" }, "agent-infra", "tsk_closed_blk").ok, false, "rejects cross-project resolve");

  // Reload Lead CLI argv and response normalization.
  eq(r.leadReloadArgs("agent-infra").argv, ["lead", "agent-infra", "--reload", "--focus", "--json"]);
  assert.ok(r.leadReloadArgs("--bad").error, "rejects flag-like slug for lead reload");
  eq(r.normalizeReloadLeadResult({ slug: "agent-infra", terminal: "t35a", taskId: "tsk_lead_2", status: "ok" }, "agent-infra"),
    { ok: true, terminal: "t35a", taskId: "tsk_lead_2", status: "ok" });
  assert.equal(r.normalizeReloadLeadResult({ slug: "other", terminal: "t35a", status: "ok" }, "agent-infra").ok, false, "rejects cross-project reload response");
  eq(r.normalizeReloadLeadResult({ slug: "agent-infra", status: "error", error: "Lead is working" }, "agent-infra"),
    { ok: false, error: "Lead is working" });

  // Finished Lead replies sharing the live Lead terminal must NOT appear in Active or show as live.
  const leadWithReplies = [
    { taskId: "term:t28c", title: "👑 Agent Infra Lead", role: "lead", status: "running", terminal: "t28c", startedAt: "", finishedAt: "" },
    { taskId: "talkto-3way-auto-reply", title: "talkto-3way-auto-reply", role: "lead", status: "done", terminal: "t28c", startedAt: "2026-12-19T10:35:29Z", finishedAt: "2026-12-19T10:35:29Z" },
    { taskId: "talkto-grokbot-fix", title: "talkto-grokbot-fix", role: "lead", status: "done", terminal: "t28c", startedAt: "2026-12-19T09:06:13Z", finishedAt: "2026-12-19T09:13:52Z" },
  ];
  const leadLive = [{ address: "t28c" }];
  assert.equal(r.isAgentLive(leadWithReplies[0], leadLive), true, "running Lead shift IS live");
  assert.equal(r.isAgentLive(leadWithReplies[1], leadLive), false, "finished Lead reply on same terminal is NOT live");
  const leadGroups = r.groupAgents(leadWithReplies, leadLive);
  eq(leadGroups[0].agents.map((a) => a.taskId), ["term:t28c"], "Active contains only the single live Lead shift");
  eq(leadGroups[1].agents.map((a) => a.taskId), ["talkto-3way-auto-reply", "talkto-grokbot-fix"], "finished Lead replies go to Recent & former");
}

// 11. The live Lead wins over a dead one's open request, and over older requests on its own terminal
{
  const dead = { taskId: "shepherd-align", title: "Shepherd alignment", role: "lead", status: "blocked", terminal: "t2zw", startedAt: "2026-12-26T20:20:25Z", finishedAt: "" };
  const request = { taskId: "chief-recap", title: "Agent Infra", role: "lead", status: "blocked", terminal: "t3h0", startedAt: "2026-12-26T20:05:46Z", finishedAt: "" };
  const reply = { taskId: "press-ui", title: "press-ui", role: "lead", status: "done", terminal: "t3h0", startedAt: "2026-12-30T14:42:15Z", finishedAt: "2026-12-30T14:42:15Z" };
  const session = { taskId: "tsk_lead", title: "👑 Agent Infra Lead", role: "lead", status: "running", terminal: "t3h0", startedAt: "2026-12-26T13:46:23Z", finishedAt: "" };
  const show = { lead: { terminal: "t3h0", status: "working" } }, live = [{ address: "t3h0" }];
  const pick = (project, agents, terms = live) => { const l = r.resolveLead(project, { agents }, terms); return l && [l.agent?.taskId ?? null, l.terminal, l.live]; };

  eq(pick(show, [dead, request, reply, session]), ["tsk_lead", "t3h0", true], "duplicate rows: the running Lead session");
  eq(pick(null, [dead, request, reply, session]), ["tsk_lead", "t3h0", true], "the same before nexus show names a Lead");
  eq(pick(show, [dead]), [null, "t3h0", true], "a live Lead without a row isn't replaced by a dead one");
  eq(pick(show, [dead], []), [null, "t3h0", false], "nor is the Lead nexus names, once nothing is live");
  eq(pick({ lead: { terminal: "t2zw" } }, [dead, session]), ["tsk_lead", "t3h0", true], "nexus show still naming the closed terminal");
  assert.equal(r.leadOnTerminal([request, session], "t3h0", live).taskId, "tsk_lead");

  const groups = r.groupAgents([dead, session], live);
  eq(groups.map((g) => g.agents.map((a) => a.taskId)), [["tsk_lead"], ["shepherd-align"]], "a dead Lead's blocked request is former");
  assert.equal(r.isActiveAgent({ ...dead, status: "running" }, live), false, "so is one it left running");
  assert.equal(r.agentCounts([dead, session], live).active, 1);
}

// ---- nexus crew: the roster, a run's fields, the context edits, and what an older nexus leaves out ----
{
  const old = r.normalizeRoom({ version: 1, agents: [{ taskId: "tsk_1", role: "worker" }] }, "ai");
  eq([old.available, old.crew, old.contextEvents], [true, [], []], "an older nexus: no crew, no events, still a room");
  eq([old.agents[0].crew, old.agents[0].verdict, old.agents[0].outcome], ["", "", ""]);
  eq([r.emptyRoom().crew, r.emptyRoom().contextEvents], [[], []]);
  eq([r.normalizeRoom({ version: 1, crew: null, contextEvents: {} }, "ai").crew.length, r.normalizeRoom({ version: 1, contextEvents: {} }, "ai").contextEvents.length], [0, 0]);

  const room = r.normalizeRoom({
    version: 1,
    agents: [
      { taskId: "tsk_l", role: "lead", title: "Lead" }, { taskId: "tsk_w", role: "worker", title: "W" },
      { taskId: "tsk_c", role: "crew", title: "reviewer-tags", crew: "reviewer", crewTarget: "tags", crewTrigger: "lead", crewRun: "crun_1", verdict: "approve", outcome: "findings" },
      { taskId: "tsk_x", role: "crew", crew: "reviewer", crewTrigger: "moon", verdict: "maybe", outcome: "?" },
    ],
    crew: [
      { id: "janitor", title: "Janitor", writes: "branch", triggers: ["schedule", { kind: "lead" }, "moon"], schedule: "every 1d", clockworkState: "disabled", memoryBytes: 1434, memoryMaxBytes: 4096, paused: true, running: 1, lastRun: { runId: "crun_2", outcome: "noop", at: "2026-12-24T10:00:00Z" } },
      { id: "reviewer", triggers: ["lead"], schedule: null, clockworkState: "weird", lastRun: null },
      { id: "../../etc" }, { id: "--yes" }, { title: "no id" }, { id: "theirs", project: "other" },
    ],
    contextEvents: [
      { id: "ctx_1", ts: "2026-12-24T10:00:00Z", scope: "project", path: "MEMORY.md", action: "edit", actor: { role: "lead" }, summary: "Older" },
      { id: "ctx_2", ts: "2026-12-24T12:00:00Z", scope: "crew:reviewer", path: "crew/reviewer/MEMORY.md", actor: { role: "crew", crew: "reviewer", target: "tags" }, summary: "Newer", linesAdded: 2, linesRemoved: 0 },
      { ts: "2026-12-24T13:00:00Z", path: "no-id.md" },
    ],
  }, "ai");
  eq(room.agents.slice(2).map((a) => [a.crew, a.crewTarget, a.crewTrigger, a.crewRun, a.verdict, a.outcome]), [["reviewer", "tags", "lead", "crun_1", "approve", "findings"], ["reviewer", "", "", "", "", ""]], "unknown words are dropped");
  eq(room.crew.map((c) => c.id), ["janitor", "reviewer"], "an id that isn't a folder name, a flag or another project's goes");
  eq([room.crew[0].triggers, room.crew[0].clockworkState, room.crew[1].clockworkState, room.crew[1].title, room.crew[1].lastRun], [["schedule", "lead"], "disabled", "none", "reviewer", null]);
  eq([r.crewMemoryText(room.crew[0]), r.crewIsScheduled(room.crew[0]), r.crewIsScheduled(room.crew[1])], ["1.4 / 4.0 KB", true, false]);
  eq(room.contextEvents.map((e) => [e.id, e.actor, e.linesAdded, e.linesRemoved]), [["ctx_2", "reviewer-tags", 2, 0], ["ctx_1", "lead", 0, 0]], "newest first");
  const many = Array.from({ length: 60 }, (_, i) => ({ id: `ctx_${i}`, path: "a.md", ts: new Date(1e12 + i).toISOString() }));
  eq(r.normalizeRoom({ version: 1, contextEvents: many }, "ai").contextEvents.length, r.MAX_CONTEXT_EVENTS);

  const ids = (role) => r.filterAgents(room.agents, { role }).map((a) => a.taskId);
  eq([ids("crew"), ids("worker"), ids("lead"), ids("all").length], [["tsk_c", "tsk_x"], ["tsk_w"], ["tsk_l"], 4], "crew is neither Lead nor worker");
  eq(room.agents.slice(0, 3).map(r.roleLabel), ["Lead", "worker", "Crew"]);
  eq([r.crewResult({ outcome: "violated", verdict: "approve" }), r.crewResult({ outcome: "findings", verdict: "approve" }), r.crewResult({ outcome: "noop" }), r.crewResult({})], ["violated", "approve", "noop", ""], "a broken rule outranks its verdict");
  eq([r.crewResultTip({ verdict: "changes", outcome: "findings" }), r.crewResultTip({ outcome: "changes" }), r.crewResultTip({})], ["Verdict: changes requested (has must-fix findings)", "Outcome: made changes", ""], "a reviewer's changes aren't a run's own");
  eq(["approve", "changes", "reject", "violated", "noop"].map(r.crewResultTone), ["good", "warn", "bad", "bad", "dim"]);

  const evented = { id: "mind", triggers: ["event"] }, both = { id: "both", triggers: ["event", "lead"] }, roster = [evented, ...room.crew.slice().reverse(), both];
  eq(r.crewGroups(roster).map((g) => [g.key, g.crew.map((c) => c.id)]), [["scheduled", ["janitor"]], ["specialist", ["reviewer", "both"]], ["event", ["mind"]]]);
  eq(r.crewGroups([evented]).map((g) => g.title), ["Event-driven"], "an empty group isn't drawn");
  eq([r.crewPicked(roster, "mind", false)?.id, r.crewPicked(roster, "gone", true)?.id, r.crewPicked(roster, "gone", false), r.crewPicked([], "", true)], ["mind", "janitor", null, null], "wide falls to the rail's first, narrow to the rail");
  const runs = [{ taskId: "old", crew: "x", finishedAt: "2026-12-24T09:00:00Z" }, { taskId: "new", crew: "x", finishedAt: "2026-12-24T11:00:00Z" }, { taskId: "on", crew: "x", startedAt: "2026-12-24T08:00:00Z" }, { taskId: "y", crew: "y" }, { taskId: "w", crew: "" }];
  eq([r.crewRunsOf(runs, "x").map((a) => a.taskId), r.crewRunsOf(runs, "").length], [["on", "new", "old"], 0], "running first, then newest");
  eq(r.eventScopes(["crew:b", "project", "crew:b", "crew:a"].map((scope) => ({ scope }))), [{ scope: "project", count: 1 }, { scope: "crew:b", count: 2 }, { scope: "crew:a", count: 1 }], "the project's own first");
  const clock = (o) => r.crewClock({ triggers: ["schedule"], ...o })?.text ?? null;
  eq([clock({ clockworkState: "enabled" }), clock({ clockworkState: "disabled" }), clock({ clockworkState: "drift" }), clock({ clockworkState: "none" }), clock({ clockworkState: "enabled", paused: true }), clock({ triggers: ["lead"], clockworkState: "none" })],
    ["Scheduled", "Schedule off", "Schedule outdated", "Not scheduled", "Paused", null]);
  const state = (clockworkState) => r.normalizeRoom({ version: 1, crew: [{ id: "j", triggers: ["schedule"], clockworkState }] }, "ai").crew[0];
  eq(["scheduled", "running", "disabled", "drift", "none", "unavailable"].map((s) => [r.crewClock(state(s)).text, r.crewScheduleOn(state(s))]),
    [["Scheduled", true], ["Scheduled", true], ["Schedule off", false], ["Schedule outdated", false], ["Not scheduled", false], ["Schedule unknown", false]], "nexus's own words, and whether it runs by itself");
  const now = Date.parse("2026-12-24T12:00:00Z"), job = (o) => ({ triggers: ["schedule"], schedule: "0 21 * * *", nextRunAt: "", ...o }), next = "2026-12-24T18:00:00Z";
  const drifted = job({ clockworkState: "drift", nextRunAt: next });
  eq([drifted, job({ clockworkState: "drift" }), job({ clockworkState: "none" }), job({ clockworkState: "enabled" })].map((c) => [r.crewScheduleOn(c), r.crewCanSync(c)]),
    [[true, true], [false, false], [false, false], [true, false]], "out of date: on only with a next run, and only then a button to update it");
  const says = (o) => r.crewScheduleText(job(o), now);
  eq([says({ clockworkState: "enabled", nextRunAt: next }), says({ clockworkState: "enabled" }), says({ clockworkState: "disabled" }), says({ clockworkState: "none", paused: true }), says({ clockworkState: "drift" }), says({ clockworkState: "unavailable" }), says({ clockworkState: "enabled", paused: true })],
    ["Runs on schedule (Daily at 21:00 · next in 6h)", "Runs on schedule (Daily at 21:00)", "Off · you can still click Run now anytime", "Off · resume first to run", "Schedule in role.json changed · toggle on to update and enable", "Scheduler unavailable", "Paused (Daily at 21:00)"]);
  assert.match(says({ clockworkState: "enabled", paused: true, pausedUntil: next }), /^Paused until 2026-12-2\d \d\d:\d\d \(Daily at 21:00\)/);
  const schedules = {
    "every 1d": "Every day", "every 2d": "Every 2 days", "every 1h": "Every hour", "every 6h": "Every 6 hours", "every 15m": "Every 15 minutes", "every 1w": "Every week",
    "0 22 * * *": "Daily at 22:00", "30 22 * * *": "Daily at 22:30", "0 10 * * SUN": "Sundays at 10:00", "0 10 * * 0": "Sundays at 10:00", "0 10 * * 7": "Sundays at 10:00", "0 9 * * mon": "Mondays at 09:00",
    "0 9 * * 1-5": "Weekdays at 09:00", "0 9 * * MON-FRI": "Weekdays at 09:00", "0 10 * * 6,0": "Weekends at 10:00", "0 10 * * SAT,SUN": "Weekends at 10:00", "0 9 * * MON,WED,FRI": "Mon, Wed, Fri at 09:00", "0 9 * * 0-6": "Daily at 09:00",
    "0 */6 * * *": "Every 6 hours", "*/15 * * * *": "Every 15 minutes", "* * * * *": "Every minute", "0 * * * *": "Every hour", "30 * * * *": "Hourly at :30", "5 * * * *": "Hourly at :05",
    "0 9 1 * *": "Monthly on the 1st at 09:00", "0 9 2 * *": "Monthly on the 2nd at 09:00", "0 9 11 * *": "Monthly on the 11th at 09:00", "0 9 23 * *": "Monthly on the 23rd at 09:00",
  };
  eq(Object.keys(schedules).map(r.formatSchedule), Object.values(schedules));
  const asWritten = ["0 9 1 1 *", "0 9 1 * MON", "0 9,17 * * *", "*/7 * * * *", "0 */5 * * *", "0 25 * * *", "0 9 32 * *", "0 9 * * FRI-MON", "0 9 * * FOO", "0 9 * * 1#2", "@daily", "every 0d", "soon", ""];
  eq(asWritten.map(r.formatSchedule), asWritten, "what the words can't say exactly stays as written");
  eq(["0 22 * * *", "every 1d", "@daily", ""].map(r.scheduleTip), ["Cron: 0 22 * * *", "", "", ""], "the cron on hover, only where the words replaced it");
  eq(['{"triggers":[{"kind":"schedule"}]}', '{"triggers":[{"kind":"lead"}]}', "{"].map(r.roleJsonSchedules), [true, false, false]);
  const noon = Date.parse("2026-12-24T12:00:00Z"), until = (iso) => r.untilText(iso, noon);
  eq([until("2026-12-24T12:05:00Z"), until("2026-12-24T15:00:00Z"), until("2026-12-27T12:00:00Z"), until("2026-12-24T11:00:00Z"), until("")], ["in 5m", "in 3h", "in 3d", "now", ""]);

  // Predefined roles: `[]` from an older nexus; an unusable id goes, and one already in the project isn't offered.
  eq([old.crewTemplates, r.emptyRoom().crewTemplates, r.normalizeRoom({ version: 1, crewTemplates: {} }, "ai").crewTemplates], [[], [], []]);
  const offered = r.normalizeRoom({ version: 1, crewTemplates: [
    { id: "hunt", title: " Hunt ", summary: "Find it.", writes: "branch", triggers: ["schedule", { kind: "lead" }, "moon"], schedule: "0 10 * * 0", model: "m", installed: false },
    { id: "reviewer", schedule: null, installed: true }, { id: "bare", schedule: null }, { id: "../x" }, { id: "--yes" }, null,
  ] }, "ai");
  eq(offered.crewTemplates.map((x) => x.id), ["hunt", "reviewer", "bare"]);
  eq(r.crewAvailableTemplates(offered), [
    { id: "hunt", title: "Hunt", summary: "Find it.", writes: "branch", triggers: ["schedule", "lead"], schedule: "0 10 * * 0", model: "m", installed: false },
    { id: "bare", title: "bare", summary: "", writes: "none", triggers: [], schedule: "", model: "", installed: false },
  ]);
  eq(r.crewAddArgs("ai", "hunt").argv, ["crew", "add", "ai", "hunt", "--from", "hunt", "--json"]);

  eq(r.crewRunArgs("ai", "reviewer").argv, ["crew", "run", "ai", "reviewer", "--trigger", "manual"]);
  eq(r.crewPauseArgs("ai", "reviewer").argv, ["crew", "pause", "ai", "reviewer"]);
  eq(r.crewResumeArgs("ai", "reviewer").argv, ["crew", "resume", "ai", "reviewer"]);
  eq(r.crewSyncArgs("ai").argv, ["crew", "sync", "ai", "--apply", "--json"]);
  eq(r.crewEnableArgs("ai", "janitor").argv, ["crew", "enable", "ai", "janitor", "--yes", "--json"]);
  eq(r.crewDisableArgs("ai", "janitor").argv, ["crew", "disable", "ai", "janitor", "--json"]);
  for (const bad of [r.crewRunArgs("ai", "--yes"), r.crewPauseArgs("", "reviewer"), r.crewResumeArgs("ai", "a/b"), r.crewSyncArgs("-x"), r.crewEnableArgs("ai", "--all"), r.crewEnableArgs("", "janitor"), r.crewDisableArgs("ai", "a/b"), r.crewAddArgs("", "hunt"), r.crewAddArgs("-x", "hunt"), r.crewAddArgs("ai", "--force"), r.crewAddArgs("ai", "a/b")]) assert.ok(bad.error && !bad.argv, "unsafe argv is refused");
}

// ---- Reminders ----
{
  const now = Date.parse("2026-12-26T15:42:00Z"), at = (m) => new Date(now + m * 60000).toISOString();
  const raw = [
    { id: "rem--ai--p", project: "ai", kind: "routine", status: "paused", nextRunAt: at(1), terminal: "t1", message: "paused" },
    { id: "rem--ai--w", project: "ai", kind: "after", status: "waiting", watchTerminal: "t3xx", terminal: "t1", message: "wait" },
    { id: "rem--ai--b", project: "ai", kind: "oneshot", status: "active", nextRunAt: at(90), expiresAt: at(360), terminal: "t2", terminalAlive: false, message: "later" },
    { id: "rem--ai--a", project: "ai", kind: "oneshot", status: "active", nextRunAt: at(14), terminal: "t1", terminalAlive: true, message: "two\n lines" },
    { id: "proj--ai--janitor", status: "active", terminal: "t1" }, { id: "--all" }, { id: "rem--x", project: "ai", status: "ended" }, null, "junk",
    { id: "rem--web--a", project: "web", status: "active", terminal: "t1" }, { id: "rem--b", project: null, status: "active", terminal: "t1" }, { id: "rem--c", status: "active", terminal: "t1" },
  ];
  const list = r.normalizeReminders(raw, "ai");
  eq(list.map((x) => x.id), ["rem--ai--a", "rem--ai--b", "rem--ai--w", "rem--ai--p"], "next due, waiting, paused; crew's jobs, junk, another project's and those of none are left out, whatever their terminal");
  eq(list.map((x) => r.reminderWhen(x, now)), ["in 14m", "in 1h 30m", "waiting on t3xx", "paused"]);
  eq(list.map((x) => x.alive), [true, false, true, true]);
  assert.equal(list[0].message, "two lines");
  assert.equal(r.reminderWhen(list[0], now + 14 * 60000), "due");
  eq([r.reminderExpiry(list[0], now), r.reminderExpiry(list[1], now), r.reminderExpiry(list[1], now + 360 * 60000)], ["", "expires in 6h", "expired"]);
  assert.equal(r.remindersClock([list[0]], now), now + 60000, "a countdown is drawn again when its minute changes");
  assert.equal(r.remindersClock([list[3]], now), Infinity, "a paused one never is");
  eq(r.remindersByTerminal(list).get("t1").map((x) => x.id), ["rem--ai--a", "rem--ai--w"], "a terminal's mark leaves out the paused");
  for (const none of [undefined, null, {}, "x"]) eq(r.normalizeReminders(none, "ai"), [], "a nexus without reminders has none");
  eq([r.remindSnoozeArgs, r.remindPauseArgs, r.remindResumeArgs, r.remindCancelArgs].map((f) => f("rem--ai--a").argv),
    [["remind", "snooze", "rem--ai--a", "+15m"], ["remind", "pause", "rem--ai--a"], ["remind", "resume", "rem--ai--a"], ["remind", "cancel", "rem--ai--a"]]);
  for (const bad of ["", "--all", "proj--ai--janitor", null]) assert.ok(r.remindCancelArgs(bad).error && !r.remindCancelArgs(bad).argv, "an unsafe or crew id is refused");
}

console.log("ok: Control Room seam v1 normalizes fixtures, isolates cross-project data, guards CLI argv, handles legacy/offline/expired/no-session, and drives the Sessions views");
