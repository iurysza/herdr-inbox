// Control Room seam v1 checks (room-model.js): synthetic fixtures for full room, legacy proj,
// no-session, expired session, offline/error, cross-project isolation, safe argv builders and bidirectional links.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = fs.readFileSync(path.join(__dirname, "room-model.js"), "utf8").replace(/^export /gm, "");
const context = vm.createContext({ Number, String, Array, Object, Math, JSON, RegExp, Boolean, Set, Map, Date });
vm.runInContext(
  src +
    "\nglobalThis.r = { ROOM_VERSION, MAX_ROOM_LIMIT, AGENT_STATUSES, LEARNING_KINDS, CONSOLIDATION_STATES, MEMORY_CATEGORIES, MEMORY_STATES, CONSOLIDATOR_STATUSES, safeId, safeHttpUrl, artifactDisplayName, isLeadAgent, isTerminalLive, emptyRoom, classifyRoomError, classifySessionError, normalizeRoom, normalizeSession, normalizeFollowUpResult, normalizeResumeResult, normalizeConsolidateResult, pageQueryLimit, applyFirstPage, mergeNextPage, agentRowMeta, roomArgs, roomSessionArgs, roomResumeArgs, followUpArgs, consolidateArgs, memoryApproveArgs, memoryRejectArgs, askLeadArgs, resolveLead, isActiveAgent, filterAgents, groupAgents, agentCounts, splitMemory, memoryAttention, agentsForCard, memoryForCard, memoryForTask, childAgents, consolidatorPendingAgents, formatDuration, formatCost, defaultFollowUpCard, encodePanelLink, parsePanelLink, resolveDelegator, matchCardWorkerAgent, findProjectFile, memoryHeadline, memoryPreview, memorySubtype, findConflictingEntry, defaultLeadPrompt, parseMemorySources, memoryProvenance };",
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
      learnings: [{ kind: "decision", text: "Shared seam v1 uses proj room --json." }],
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
  assert.equal(r.formatCost(room.consolidator.costUsd), "$0.014");
  assert.equal(r.formatCost(0.0025), "$0.0025");
  assert.equal(r.formatCost(null), "");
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

// 3. Legacy proj, offline/error, unsupported version, and session error states (no session, expired, isolated, offline)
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
  assert.equal(r.classifySessionError({ code: 2, stderr: 'Error [POLICY_VIOLATION]: session "s2" rejected for project "alpha": belongs to project "beta"' }, { sessionId: "s2" }).kind, "isolated", "real proj/pilot cross-project rejection classified as isolated");
  assert.equal(r.classifySessionError({ code: 1, stderr: 'Error [NOT_FOUND]: task "tsk_1" has no recorded session (legacy or sessionless task)' }, { sessionId: "" }).kind, "none", "real proj sessionless error classified as none");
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

// 4. Safe CLI argv builders (room, session, resume, follow-up, consolidate) and fail-closed validation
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

  eq(r.consolidateArgs("agent-infra", "idle").argv, ["memory", "agent-infra", "--consolidate", "--json"]);
  eq(r.consolidateArgs("agent-infra", "failed").argv, ["memory", "agent-infra", "--consolidate", "--json"], "retry allowed after failure");
  assert.ok(r.consolidateArgs("agent-infra", "processing").error, "no recursion while processing");
  assert.ok(r.consolidateArgs("agent-infra", "unavailable").error, "refuses when unavailable");
}

// 5. Persistent Lead resolution, live terminals, filtering, grouping & bidirectional navigation
{
  const room = r.normalizeRoom(fullRoomRaw, "agent-infra");
  const liveTerms = [{ address: "t28c" }, { address: "t29a" }];
  const lead = r.resolveLead({ lead: { terminal: "t28c", status: "running" } }, room, liveTerms);
  assert.equal(lead.agent.taskId, "tsk_lead_1");
  assert.equal(lead.live, true);

  // Legacy proj fallback: no room agents, still resolves persistent Lead from proj show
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
  eq(r.consolidatorPendingAgents(room.agents).map((a) => a.taskId), ["tsk_lead_1", "tsk_w3"]);
  eq(r.defaultFollowUpCard(room.agents[1]), { mode: "same", cardId: "crd_01", cardTitle: "Control Room UI" });
  eq(r.defaultFollowUpCard({ taskId: "x", cardId: "" }), { mode: "none", cardId: "", cardTitle: "" });
}

// 6. Memory views (Knowledge current vs proposed, Activity newest first, Needs you conflicts first) & bidirectional links
{
  const room = r.normalizeRoom(fullRoomRaw, "agent-infra");
  const split = r.splitMemory(room.memory);
  eq(split.knowledge.map((e) => [e.id, e.state]), [["mem_1", "current"], ["mem_2", "proposed"]]);
  eq(r.splitMemory(room.memory, { knowledgeState: "current" }).knowledge.map((e) => e.id), ["mem_1"]);
  eq(r.splitMemory(room.memory, { knowledgeState: "proposed" }).knowledge.map((e) => e.id), ["mem_2"]);
  eq(split.needsYou.map((e) => [e.id, e.state]), [["mem_3", "conflict"], ["mem_2", "proposed"]], "conflicts come before proposed in Needs you");
  eq(split.activity.map((e) => e.id), ["mem_3", "mem_2", "mem_1", "mem_4", "mem_5"], "activity sorted newest first");
  eq(r.memoryAttention(room.memory), { conflicts: 1, proposed: 1, total: 2 });
  eq(r.memoryForCard(room.memory, "crd_01").map((e) => e.id), ["mem_1", "mem_2"]);
  eq(r.memoryForTask(room.memory, "tsk_w2").map((e) => e.id), ["mem_3"]);
  assert.equal(r.formatDuration("2026-12-17T14:00:00Z", "2026-12-17T14:42:00Z"), "42m 0s");
  assert.equal(r.artifactDisplayName("artifacts/reports/pilot-check.md"), "pilot-check.md");
  assert.equal(r.safeHttpUrl("https://example.com/a?b=1"), "https://example.com/a?b=1");
  assert.equal(r.safeHttpUrl("file:///etc/passwd"), "");
}

// 7. Real proj response normalizers (follow-up nested spawn, resume, consolidate) & cross-project rejection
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

  const con = r.normalizeConsolidateResult({ slug: "alpha", alreadyProcessing: true, status: { status: "processing", terminal: "t32c", pending: 3 } }, "alpha");
  eq(con, { ok: true, terminal: "t32c", alreadyProcessing: true, dryRun: false, runId: "", pendingCount: 3 });
  assert.equal(r.normalizeConsolidateResult({ slug: "beta", terminal: "t32c" }, "alpha").ok, false, "rejects cross-project consolidator");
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

  // Agents row subtitle: no repeated terminal, no raw harness, short model.
  assert.equal(r.agentRowMeta({ title: "t28c", terminal: "t28c", harness: "pi" }, true, true), "Lead · live");
  assert.equal(r.agentRowMeta({ title: "Build UI", terminal: "t29a", harness: "pi", model: "agy/gemini-4-neon" }, false, false), "t29a · gemini-4-neon");
  assert.equal(r.agentRowMeta({ title: "Build UI", terminal: "", harness: "pi" }, false, false), "");
}

// 9. Scoped panel links, delegator resolution, card worker matching, and project file lookup
{
  assert.equal(r.encodePanelLink("focus-card", "alpha", "crd_01"), "t3-project.focus-card@alpha:crd_01");
  eq(r.parsePanelLink("focus-card@alpha:crd_01"), { action: "focus-card", slug: "alpha", target: "crd_01" });
  assert.equal(r.encodePanelLink("open-card", "alpha", "crd_01"), "t3-project.open-card@alpha:crd_01");
  eq(r.parsePanelLink("focus-memory-task@alpha:term:t28c"), { action: "focus-memory-task", slug: "alpha", target: "term:t28c" }, "preserves colons in taskId");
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

// 10. Editorial Memory Dossier helpers & fail-closed memory approve/reject/ask-lead CLI builders
{
  eq(r.memoryApproveArgs("ai", "mem_1"), { argv: ["memory", "ai", "--approve", "mem_1", "--json"] });
  eq(r.memoryApproveArgs("ai", "mem_1", "Confirmed"), { argv: ["memory", "ai", "--approve", "mem_1", "--reason", "Confirmed", "--json"] });
  assert.ok(r.memoryApproveArgs("ai", "--bad").error, "rejects flag-like memory ID");
  eq(r.memoryRejectArgs("ai", "mem_3", "Stale rule"), { argv: ["memory", "ai", "--reject", "mem_3", "--reason", "Stale rule", "--json"] });
  assert.ok(r.memoryRejectArgs("ai", "mem_3", "   ").error, "requires non-empty reject reason");
  eq(r.askLeadArgs("t28c", "Resolve conflict mem_3"), { argv: ["send", "t28c", "Resolve conflict mem_3"] });
  assert.ok(r.askLeadArgs("", "hello").error, "requires live lead terminal");
  assert.ok(r.askLeadArgs("--bad", "hello").error, "rejects unsafe terminal flag");

  const entryWithTitle = {
    id: "mem_t", title: "Keep Consolidator on Neon", category: "decision", state: "conflict",
    text: "Explicit reversal in pn-340bb0.",
    reason: "agent evidence cannot supersede human decision (mem_old)",
    sourceIds: ["commit:herdr-inbox@200457a", "artifact:artifacts/reports/audit.md", "session:01a28932-8b42#1-4", "mem_old"],
  };
  assert.equal(r.memoryHeadline(entryWithTitle), "Keep Consolidator on Neon");
  assert.equal(r.memorySubtype(entryWithTitle), "Authority reversal");
  const legacyEntry = {
    id: "mem_l", category: "implementation", state: "conflict",
    text: "Worker t2q9 fixed pilot-sessions --help side-effect bug (commit 51b6b29, unpushed). Verified DB stays untouched.",
    reason: "flagged as conflict by backfill disposition",
    topic: "herdr-pilot-help-bug",
    sourceIds: ["commit:herdr-pilot@51b6b29"],
  };
  assert.ok(!r.memoryHeadline(legacyEntry).includes("51b6b29"), "strips raw SHA parentheticals from fallback headline");
  assert.ok(r.memoryPreview(legacyEntry).includes("Verified DB stays untouched"), "preview avoids repeating generic backfill disposition");

  const existing = { id: "mem_old", title: "Use Sonnet for consolidator", state: "current", category: "decision", text: "Old Sonnet rule." };
  assert.equal(r.findConflictingEntry(entryWithTitle, [existing, entryWithTitle])?.id, "mem_old");
  const sources = r.parseMemorySources(entryWithTitle, { agents: [], memory: [existing, entryWithTitle] }, { board: { cards: [] } });
  eq(sources.map((s) => s.kind), ["commit", "file", "session", "memory"]);
  assert.equal(sources[0].label, "herdr-inbox@200457a");
  assert.equal(sources[1].actionKind, "file");
  assert.equal(sources[3].actionKind, "memory");
  assert.equal(sources[0].title, "Commit 200457a");
  assert.equal(sources[0].hint, "herdr-inbox");
  assert.equal(sources[1].title, "audit.md");
  assert.equal(sources[1].hint, "reports/");

  // The thread, task and card an entry already names never show twice when sourceIds repeat them.
  const dupEntry = {
    id: "mem_d", category: "decision", state: "current", text: "x",
    threadUrl: "http://localhost:19432/inbox#thread=msg_01MA4EXFB2MVC7MF8KERNN93EA",
    taskId: "tsk_d1", cardId: "crd_d1",
    sourceIds: ["thread:msg_01MA4EXFB2MVC7MF8KERNN93EA", "msg_01MA4EXFB2MVC7MF8KERNN93EA", "task:tsk_d1", "card:crd_d1", "crd_d1", "thread:msg_OTHER"],
  };
  const dup = r.parseMemorySources(dupEntry, { agents: [], memory: [] }, { board: { cards: [] } });
  eq(dup.map((s) => s.kind), ["thread", "task", "card", "thread"]);
  assert.equal(dup[0].title, "Plannotator thread");
  assert.equal(dup[0].hint, "…ERNN93EA");
  assert.equal(dup[3].actionKind, "inline", "a thread with no known URL only expands");
}

console.log("ok: Control Room seam v1 normalizes fixtures, isolates cross-project data, guards CLI argv, handles legacy/offline/expired/no-session, and drives Agents/Memory/Consolidator views");
