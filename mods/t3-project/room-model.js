// Control Room seam v1 with `proj` (agents, memory, consolidator, session inspect, resume, follow-up).
// Pure with zero imports so check-room.cjs loads it standalone via vm.runInContext.

export const ROOM_VERSION = 1;
export const AGENT_STATUSES = ["running", "done", "blocked", "failed", "unknown"];
export const LEARNING_KINDS = ["learned", "failed", "decision", "conflict", "risk", "followup"];
export const CONSOLIDATION_STATES = ["pending", "processed", "none"];
export const MEMORY_CATEGORIES = ["implementation", "project", "product", "decision"];
export const MEMORY_STATES = ["proposed", "current", "superseded", "conflict", "rejected"];
export const CONSOLIDATOR_STATUSES = ["idle", "processing", "failed", "unavailable"];

const str = (v) => (typeof v === "string" ? v : "");
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const arr = (v) => (Array.isArray(v) ? v : []);
const ts = (iso) => {
  const n = Date.parse(str(iso));
  return Number.isFinite(n) ? n : 0;
};

/** Safe identifier for CLI args: non-empty, no control chars, never starts with '-' (prevents flag injection). */
export function safeId(v) {
  const s = str(v).trim();
  if (!s || s.startsWith("-") || /[\r\n\0]/.test(s)) return "";
  return s;
}

/** Validated http(s) URL only; rejects javascript:, file:, shell strings, whitespace or control chars. */
export function safeHttpUrl(v) {
  const s = str(v).trim();
  if (!s || /[\s\r\n\0]/.test(s)) return "";
  return /^https?:\/\/[^\s]+$/i.test(s) ? s : "";
}

/** Basename of an artifact path for compact chip labels. */
export function artifactDisplayName(p) {
  const s = str(p).trim();
  return s ? (s.split("/").filter(Boolean).at(-1) ?? s) : "";
}

/** True when an agent entry represents a project Lead. */
export const isLeadAgent = (agent) => str(agent?.role).trim().toLowerCase() === "lead";

/** True when a terminal address currently exists in Herdr's live terminals list. */
export function isTerminalLive(terminalAddr, liveTerms = []) {
  const addr = str(terminalAddr).trim();
  if (!addr) return false;
  return arr(liveTerms).some((t) => t && (str(t.address) === addr || str(t.id) === addr));
}

/** Empty/unavailable Control Room state; arrays always present, never fake data. */
export function emptyRoom({ available = false, legacy = false, error = "" } = {}) {
  return {
    available,
    legacy,
    error,
    version: ROOM_VERSION,
    agents: [],
    memory: [],
    consolidator: {
      status: "unavailable",
      model: "",
      pending: 0,
      lastRunAt: "",
      terminal: "",
      summary: "",
      costUsd: null,
    },
  };
}

/** Classify a non-zero `proj room` exit into legacy (subcommand absent), offline, or general error. */
export function classifyRoomError(res) {
  const text = `${str(res?.stderr)}\n${str(res?.stdout)}`.trim();
  const first = text.split("\n").find((l) => /^Error\b/.test(l)) ?? text.split("\n")[0] ?? "";
  const clean = first.replace(/^Error \[[A-Z_]+\]:\s*/, "").replace(/\s*Next:.*$/, "").trim();
  if (/unknown (command|subcommand)|unrecognized subcommand|no such command|unknown flag/i.test(text)) {
    return { kind: "legacy", message: clean || "This proj version does not support proj room yet." };
  }
  if (/timed? ?out|enoent|not found|connection refused|offline|unavailable/i.test(text) || res?.code === -1) {
    return { kind: "offline", message: clean || "proj room did not respond." };
  }
  return { kind: "error", message: clean || `proj room exited with code ${res?.code ?? "?"}` };
}

/** Classify a failed `proj room --session` read into an honest user-facing reason. */
export function classifySessionError(res, agent) {
  const text = `${str(res?.stderr)}\n${str(res?.stdout)}`.trim();
  const first = text.split("\n").find((l) => /^Error\b/.test(l)) ?? text.split("\n")[0] ?? "";
  const clean = first.replace(/^Error \[[A-Z_]+\]:\s*/, "").replace(/\s*Next:.*$/, "").trim();
  if (/expired|purged|deleted|gone|not found|no such session/i.test(text)) {
    return { kind: "expired", message: clean || "This session has expired or is no longer available." };
  }
  if (/cross[- ]?project|wrong project|project mismatch|unverified|ambiguous/i.test(text)) {
    return { kind: "isolated", message: clean || "Session could not be verified for this project." };
  }
  if (/no session|missing session|without session/i.test(text) || (!str(agent?.sessionId) && !clean)) {
    return { kind: "none", message: clean || "No session was recorded for this task." };
  }
  if (/timed? ?out|offline|unavailable/i.test(text) || res?.code === -1) {
    return { kind: "offline", message: clean || "Session history is temporarily unavailable." };
  }
  return { kind: "error", message: clean || `Couldn't read session (exit ${res?.code ?? "?"}).` };
}

function projectMismatch(obj, expectedSlug) {
  if (!expectedSlug || !obj || typeof obj !== "object") return false;
  const named = str(obj.project) || str(obj.projectSlug) || str(obj.slug);
  return Boolean(named) && named !== expectedSlug;
}

function normalizeArtifactPath(a) {
  if (typeof a === "string") return a.trim();
  if (a && typeof a === "object") return (str(a.relPath) || str(a.path) || str(a.absPath)).trim();
  return "";
}

function normalizeLearning(l) {
  if (!l || typeof l !== "object") return null;
  const text = str(l.text).trim();
  if (!text) return null;
  const kind = LEARNING_KINDS.includes(str(l.kind)) ? str(l.kind) : "learned";
  return { kind, text };
}

function normalizeAgent(a, expectedSlug) {
  if (!a || typeof a !== "object") return null;
  if (projectMismatch(a, expectedSlug)) return null;
  const taskId = safeId(a.taskId);
  if (!taskId) return null;
  const status = AGENT_STATUSES.includes(str(a.status)) ? str(a.status) : "unknown";
  const consolidation = CONSOLIDATION_STATES.includes(str(a.consolidation)) ? str(a.consolidation) : "none";
  const artifacts = [...new Set(arr(a.artifacts).map(normalizeArtifactPath).filter(Boolean))];
  const learnings = arr(a.learnings).map(normalizeLearning).filter(Boolean);
  return {
    taskId,
    title: str(a.title).trim() || taskId,
    role: str(a.role).trim() || "worker",
    status,
    cardId: str(a.cardId).trim(),
    cardTitle: str(a.cardTitle).trim(),
    sessionId: str(a.sessionId).trim(),
    harness: str(a.harness).trim(),
    model: str(a.model).trim(),
    terminal: str(a.terminal).trim(),
    parentTaskId: str(a.parentTaskId).trim(),
    delegatedBy: str(a.delegatedBy).trim(),
    startedAt: str(a.startedAt).trim(),
    finishedAt: str(a.finishedAt).trim(),
    brief: str(a.brief),
    report: str(a.report),
    artifacts,
    learnings,
    consolidation,
    canResume: Boolean(a.canResume),
  };
}

function normalizeMemoryEntry(e, expectedSlug) {
  if (!e || typeof e !== "object") return null;
  if (projectMismatch(e, expectedSlug)) return null;
  const id = safeId(e.id);
  const text = str(e.text).trim();
  if (!id || !text) return null;
  const category = MEMORY_CATEGORIES.includes(str(e.category)) ? str(e.category) : "project";
  const state = MEMORY_STATES.includes(str(e.state)) ? str(e.state) : "proposed";
  const sourceIds = [...new Set(arr(e.sourceIds).map((x) => str(x).trim()).filter(Boolean))];
  return {
    id,
    category,
    text,
    state,
    reason: str(e.reason).trim(),
    taskId: str(e.taskId).trim(),
    cardId: str(e.cardId).trim(),
    threadUrl: safeHttpUrl(e.threadUrl),
    sourceUrl: safeHttpUrl(e.sourceUrl),
    createdAt: str(e.createdAt).trim(),
    sourceIds,
  };
}

function normalizeConsolidator(c) {
  if (!c || typeof c !== "object") {
    return { status: "unavailable", model: "", pending: 0, lastRunAt: "", terminal: "", summary: "", costUsd: null };
  }
  const status = CONSOLIDATOR_STATUSES.includes(str(c.status)) ? str(c.status) : "unavailable";
  const costUsd = c.costUsd != null && c.costUsd !== "" && Number.isFinite(Number(c.costUsd)) ? Number(c.costUsd) : null;
  return {
    status,
    model: str(c.model).trim(),
    pending: Math.max(0, Math.floor(num(c.pending))),
    lastRunAt: str(c.lastRunAt).trim(),
    terminal: str(c.terminal).trim(),
    summary: str(c.summary).trim(),
    costUsd,
  };
}

/**
 * Normalize `proj room <slug> --json` (shared seam v1).
 * Fails closed on invalid envelopes or cross-project responses; drops records without stable IDs.
 */
export function normalizeRoom(raw, expectedSlug = "") {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return emptyRoom({ available: false, error: "Invalid control room payload." });
  }
  if (raw.version != null && num(raw.version) !== ROOM_VERSION) {
    return emptyRoom({ available: false, error: `Unsupported room schema version (${raw.version}).` });
  }
  if (projectMismatch(raw, expectedSlug)) {
    return emptyRoom({ available: false, error: `Cross-project mismatch: expected ${expectedSlug}.` });
  }
  const agents = arr(raw.agents).map((a) => normalizeAgent(a, expectedSlug)).filter(Boolean);
  const memory = arr(raw.memory).map((e) => normalizeMemoryEntry(e, expectedSlug)).filter(Boolean);
  const consolidator = normalizeConsolidator(raw.consolidator);
  return { available: true, legacy: false, error: "", version: ROOM_VERSION, agents, memory, consolidator };
}

/** Normalize `proj room <slug> --session <taskId> --json` -> { messages, truncated }. */
export function normalizeSession(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const messages = arr(raw.messages)
    .filter((m) => m && typeof m === "object" && typeof m.text === "string" && m.text.length > 0)
    .map((m) => ({ role: str(m.role).trim() || "unknown", text: m.text }));
  return { messages, truncated: Boolean(raw.truncated) };
}

// ---- Safe CLI argv builders (fail closed) ----

/** `proj room <slug> --json [--task <id>] [--limit <n>] [--offset <n>]`. */
export function roomArgs(slug, opts = {}) {
  const s = safeId(slug);
  if (!s) return { error: "Missing or invalid project slug." };
  const argv = ["room", s, "--json"];
  if (opts.task != null && opts.task !== "") {
    const t = safeId(opts.task);
    if (!t) return { error: "Invalid task ID." };
    argv.push("--task", t);
  }
  if (opts.limit != null) {
    const n = Math.floor(Number(opts.limit));
    if (!Number.isFinite(n) || n <= 0) return { error: "Limit must be a positive number." };
    argv.push("--limit", String(n));
  }
  if (opts.offset != null) {
    const n = Math.floor(Number(opts.offset));
    if (!Number.isFinite(n) || n < 0) return { error: "Offset must be zero or positive." };
    argv.push("--offset", String(n));
  }
  return { argv };
}

/** `proj room <slug> --session <taskId> --json`. Bounded read-only history. */
export function roomSessionArgs(slug, taskId) {
  const s = safeId(slug), t = safeId(taskId);
  if (!s || !t) return { error: "Missing project slug or task ID." };
  return { argv: ["room", s, "--session", t, "--json"] };
}

/** `proj room <slug> --resume <taskId> --json`. Explicit action only; fails closed if !canResume. */
export function roomResumeArgs(slug, taskId, canResume) {
  if (!canResume) return { error: "This task cannot be resumed." };
  const s = safeId(slug), t = safeId(taskId);
  if (!s || !t) return { error: "Missing project slug or task ID." };
  return { argv: ["room", s, "--resume", t, "--json"] };
}

/**
 * `proj follow-up <slug> --from <taskId> --task <text> [--card <id>|--card-title <title>] [--model <spec>] --json`.
 * Mutually exclusive cardId vs cardTitle; rejects empty task or unsafe IDs.
 * @param {string} slug
 * @param {{ fromTaskId?: string, task?: string, cardId?: string, cardTitle?: string, model?: string }} [opts]
 */
export function followUpArgs(slug, opts = {}) {
  const { fromTaskId = "", task = "", cardId = "", cardTitle = "", model = "" } = opts;
  const s = safeId(slug), from = safeId(fromTaskId);
  if (!s) return { error: "Missing or invalid project slug." };
  if (!from) return { error: "Missing source task ID." };
  const text = str(task).trim();
  if (!text) return { error: "Enter a task description for the follow-up." };
  const argv = ["follow-up", s, "--from", from, "--task", text];
  const cid = str(cardId).trim(), ctitle = str(cardTitle).trim();
  if (cid && ctitle) return { error: "Choose either an existing card or a new card title, not both." };
  if (cid) {
    const safeCard = safeId(cid);
    if (!safeCard) return { error: "Invalid card ID." };
    argv.push("--card", safeCard);
  } else if (ctitle) {
    argv.push("--card-title", ctitle);
  }
  const m = str(model).trim();
  if (m) {
    if (m.startsWith("-") || /[\r\n\0]/.test(m)) return { error: "Invalid model specifier." };
    argv.push("--model", m);
  }
  argv.push("--json");
  return { argv };
}

/** `proj memory <slug> --consolidate --json`. Explicit Neon shadow batch trigger; no recursion while processing. */
export function consolidateArgs(slug, status) {
  const s = safeId(slug);
  if (!s) return { error: "Missing or invalid project slug." };
  if (status === "processing") return { error: "Consolidation is already running." };
  if (status === "unavailable") return { error: "Consolidator is unavailable for this project." };
  return { argv: ["memory", s, "--consolidate", "--json"] };
}

// ---- Lead resolution, filtering, grouping & cross-linking ----

/**
 * Resolve the persistent Lead shown in the Control Room header.
 * Prefers a live/running Lead in room.agents, then the Lead matching proj show's terminal, then latest Lead in history,
 * finally a view-only fallback from proj show's `lead` when room has no Lead task yet.
 */
export function resolveLead(showProject, room, liveTerms = []) {
  const leads = arr(room?.agents).filter(isLeadAgent);
  const byTime = (a, b) => (ts(b.startedAt) || ts(b.finishedAt)) - (ts(a.startedAt) || ts(a.finishedAt));
  const sorted = leads.slice().sort(byTime);
  const active = sorted.find((a) => a.status === "running" || a.status === "blocked" || isTerminalLive(a.terminal, liveTerms));
  if (active) return { agent: active, live: isTerminalLive(active.terminal, liveTerms), terminal: active.terminal, status: active.status };
  const showTerm = str(showProject?.lead?.terminal).trim();
  if (showTerm) {
    const matched = sorted.find((a) => a.terminal === showTerm);
    if (matched) return { agent: matched, live: isTerminalLive(showTerm, liveTerms), terminal: showTerm, status: str(showProject.lead.status) || matched.status };
  }
  if (sorted.length > 0) {
    const latest = sorted[0];
    return { agent: latest, live: isTerminalLive(latest.terminal, liveTerms), terminal: latest.terminal, status: latest.status };
  }
  if (showTerm) {
    return { agent: null, live: isTerminalLive(showTerm, liveTerms), terminal: showTerm, status: str(showProject?.lead?.status) || "unknown" };
  }
  return null;
}

/** True when an agent should appear in the Active section. */
export function isActiveAgent(agent, liveTerms = []) {
  return agent.status === "running" || agent.status === "blocked" || isTerminalLive(agent.terminal, liveTerms);
}

/** Filter agents by free-text query, status, role, and optional cardId. */
export function filterAgents(agents, { query = "", status = "all", role = "all", cardId = "" } = {}, liveTerms = []) {
  const q = str(query).trim().toLowerCase();
  return arr(agents).filter((a) => {
    if (cardId && a.cardId !== cardId) return false;
    if (role === "lead" && !isLeadAgent(a)) return false;
    if (role === "worker" && isLeadAgent(a)) return false;
    if (status === "active" && !isActiveAgent(a, liveTerms)) return false;
    else if (status !== "all" && status !== "active" && a.status !== status) return false;
    if (!q) return true;
    const hay = [a.title, a.taskId, a.cardTitle, a.cardId, a.role, a.model, a.harness, a.terminal, a.brief, a.report]
      .filter(Boolean).join(" ").toLowerCase();
    return hay.includes(q);
  });
}

/** Group agents into Active (Lead first, then newest started) and Recent & former (newest finished/started first). */
export function groupAgents(agents, liveTerms = []) {
  const active = [], history = [];
  for (const a of arr(agents)) {
    if (isActiveAgent(a, liveTerms)) active.push(a);
    else history.push(a);
  }
  active.sort((a, b) => Number(isLeadAgent(b)) - Number(isLeadAgent(a)) || (ts(b.startedAt) - ts(a.startedAt)));
  history.sort((a, b) => (ts(b.finishedAt) || ts(b.startedAt)) - (ts(a.finishedAt) || ts(a.startedAt)));
  return [
    { key: "active", title: "Active", agents: active },
    { key: "history", title: "Recent & former", agents: history },
  ];
}

/** Aggregate counts for Agents tab header and filter pills. */
export function agentCounts(agents, liveTerms = []) {
  const c = { total: 0, active: 0, running: 0, blocked: 0, failed: 0, done: 0, leads: 0 };
  for (const a of arr(agents)) {
    c.total++;
    if (isActiveAgent(a, liveTerms)) c.active++;
    if (a.status in c) c[a.status]++;
    if (isLeadAgent(a)) c.leads++;
  }
  return c;
}

/**
 * Partition memory entries into Knowledge (current + proposed), Activity (all, newest first), and Needs you (conflicts first, then proposed).
 */
export function splitMemory(entries, { query = "", category = "all", knowledgeState = "all", cardId = "", taskId = "" } = {}) {
  const q = str(query).trim().toLowerCase();
  const filtered = arr(entries).filter((e) => {
    if (cardId && e.cardId !== cardId) return false;
    if (taskId && e.taskId !== taskId && !e.sourceIds.includes(taskId)) return false;
    if (category !== "all" && e.category !== category) return false;
    if (!q) return true;
    const hay = [e.text, e.reason, e.category, e.state, e.id, e.taskId, e.cardId, ...e.sourceIds]
      .filter(Boolean).join(" ").toLowerCase();
    return hay.includes(q);
  });
  const byNewest = (a, b) => ts(b.createdAt) - ts(a.createdAt);
  const current = filtered.filter((e) => e.state === "current").sort(byNewest);
  const proposed = filtered.filter((e) => e.state === "proposed").sort(byNewest);
  const conflicts = filtered.filter((e) => e.state === "conflict").sort(byNewest);
  const knowledge = knowledgeState === "current" ? current
    : knowledgeState === "proposed" ? proposed
    : [...current, ...proposed];
  const activity = filtered.slice().sort(byNewest);
  const needsYou = [...conflicts, ...proposed];
  return {
    knowledge,
    current,
    proposed,
    conflicts,
    activity,
    needsYou,
    counts: {
      total: filtered.length,
      knowledge: current.length + proposed.length,
      current: current.length,
      proposed: proposed.length,
      activity: activity.length,
      needsYou: needsYou.length,
      conflicts: conflicts.length,
    },
  };
}

/** Attention badge counts for the Memory tab. */
export function memoryAttention(entries) {
  let conflicts = 0, proposed = 0;
  for (const e of arr(entries)) {
    if (e.state === "conflict") conflicts++;
    else if (e.state === "proposed") proposed++;
  }
  return { conflicts, proposed, total: conflicts + proposed };
}

/** Bidirectional lookup helpers: never infer by cwd; strictly match explicit stable IDs. */
export const agentsForCard = (agents, cardId) => cardId ? arr(agents).filter((a) => a.cardId === cardId) : [];
export const memoryForCard = (entries, cardId) => cardId ? arr(entries).filter((e) => e.cardId === cardId) : [];
export const memoryForTask = (entries, taskId) => taskId ? arr(entries).filter((e) => e.taskId === taskId || e.sourceIds.includes(taskId)) : [];
export const childAgents = (agents, taskId) => taskId ? arr(agents).filter((a) => a.parentTaskId === taskId) : [];
export const consolidatorPendingAgents = (agents) => arr(agents).filter((a) => a.consolidation === "pending");

/** Human duration between ISO timestamps (or since startedAt while running). */
export function formatDuration(startedAt, finishedAt, now = Date.now()) {
  const s = ts(startedAt);
  if (!s) return "";
  const end = finishedAt ? ts(finishedAt) : now;
  if (!end || end < s) return "";
  const sec = Math.floor((end - s) / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ${sec % 60}s`;
  const hr = Math.floor(min / 60);
  return `${hr}h ${min % 60}m`;
}

/** Format consolidator cost when present; empty string when absent. */
export function formatCost(costUsd) {
  if (costUsd == null || !Number.isFinite(Number(costUsd))) return "";
  const n = Number(costUsd);
  return n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(3)}`;
}

/** Default follow-up card mode for an agent: same card when the agent belongs to one, else none. */
export function defaultFollowUpCard(agent) {
  if (agent?.cardId) return { mode: "same", cardId: agent.cardId, cardTitle: agent.cardTitle || agent.cardId };
  return { mode: "none", cardId: "", cardTitle: "" };
}
