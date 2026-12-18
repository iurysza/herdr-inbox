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
    "\nglobalThis.r = { ROOM_VERSION, AGENT_STATUSES, LEARNING_KINDS, CONSOLIDATION_STATES, MEMORY_CATEGORIES, MEMORY_STATES, CONSOLIDATOR_STATUSES, safeId, safeHttpUrl, artifactDisplayName, isLeadAgent, isTerminalLive, emptyRoom, classifyRoomError, classifySessionError, normalizeRoom, normalizeSession, roomArgs, roomSessionArgs, roomResumeArgs, followUpArgs, consolidateArgs, resolveLead, isActiveAgent, filterAgents, groupAgents, agentCounts, splitMemory, memoryAttention, agentsForCard, memoryForCard, memoryForTask, childAgents, consolidatorPendingAgents, formatDuration, formatCost, defaultFollowUpCard };",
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
  assert.equal(r.classifyRoomError({ code: 1, stderr: "Error [IO]: sqlite busy" }).kind, "error");

  const badVer = r.normalizeRoom({ version: 99, agents: [], memory: [] }, "agent-infra");
  assert.equal(badVer.available, false);
  assert.match(badVer.error, /Unsupported room schema version/);

  assert.equal(r.classifySessionError({ code: 1, stderr: "Error: session expired or purged" }, { sessionId: "s1" }).kind, "expired");
  assert.equal(r.classifySessionError({ code: 1, stderr: "Error: project mismatch for session" }, { sessionId: "s1" }).kind, "isolated");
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

console.log("ok: Control Room seam v1 normalizes fixtures, isolates cross-project data, guards CLI argv, handles legacy/offline/expired/no-session, and drives Agents/Memory/Consolidator views");
