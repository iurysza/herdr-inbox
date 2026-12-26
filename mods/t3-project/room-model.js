// Control Room seam v1 with `nexus` (agents, memory, consolidator, session inspect, resume, follow-up).
// Pure with zero imports so check-room.cjs loads it standalone via vm.runInContext.

export const ROOM_VERSION = 1;
export const MAX_ROOM_LIMIT = 200;
export const AGENT_STATUSES = ["running", "done", "blocked", "failed", "unknown"];
export const LEARNING_KINDS = ["learned", "failed", "decision", "conflict", "risk", "followup"];
export const CONSOLIDATION_STATES = ["pending", "processed", "none"];
export const MEMORY_CATEGORIES = ["implementation", "project", "product", "decision"];
export const MEMORY_STATES = ["proposed", "current", "superseded", "conflict", "rejected"];
export const CREW_VERDICTS = ["approve", "changes", "reject"];
export const CREW_OUTCOMES = ["noop", "changes", "findings", "violated"];
export const CREW_TRIGGERS = ["lead", "schedule", "flow", "manual", "event"];
export const CLOCKWORK_STATES = ["enabled", "disabled", "drift", "none", "unavailable"];
// nexus passes on Clockwork's own word for a job that's on.
const CLOCKWORK_ON = ["scheduled", "running"];
export const MAX_CONTEXT_EVENTS = 50;
export const CONSOLIDATOR_STATUSES = ["idle", "processing", "failed", "unavailable"];

const str = (v) => (typeof v === "string" ? v : "");
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const arr = (v) => (Array.isArray(v) ? v : []);
const oneOf = (list, v) => (list.includes(str(v).trim()) ? str(v).trim() : "");
const count = (v) => Math.max(0, Math.floor(num(v)));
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

/** A crew id: one folder name under `crew/`, since it goes into file paths as well as argv. */
export function crewId(v) {
  const s = safeId(v);
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(s) ? s : "";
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
/** True when an agent entry is a run of one of the project's crew. */
export const isCrewAgent = (agent) => str(agent?.role).trim().toLowerCase() === "crew" || Boolean(str(agent?.crew));
/** What an agent is called in a row. */
export const roleLabel = (agent) => (isLeadAgent(agent) ? "Lead" : isCrewAgent(agent) ? "Crew" : str(agent?.role));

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
    crew: [],
    crewTemplates: [],
    contextEvents: [],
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

/** Classify a non-zero `nexus room` exit into legacy (subcommand absent), offline, or general error. */
export function classifyRoomError(res) {
  const text = `${str(res?.stderr)}\n${str(res?.stdout)}`.trim();
  const first = text.split("\n").find((l) => /^Error\b/.test(l)) ?? text.split("\n")[0] ?? "";
  const clean = first.replace(/^Error \[[A-Z_]+\]:\s*/, "").replace(/\s*Next:.*$/, "").trim();
  if (/unknown (command|subcommand)|unrecognized subcommand|no such command|unknown flag/i.test(text)) {
    return { kind: "legacy", message: clean || "This nexus version does not support nexus room yet." };
  }
  if (/timed? ?out|enoent|command not found|no such file|connection refused|offline|unavailable/i.test(text) || res?.code === -1) {
    return { kind: "offline", message: clean || "nexus room did not respond." };
  }
  return { kind: "error", message: clean || `nexus room exited with code ${res?.code ?? "?"}` };
}

/** Classify a failed `nexus room --session` read into an honest user-facing reason. */
export function classifySessionError(res, agent) {
  const text = `${str(res?.stderr)}\n${str(res?.stdout)}`.trim();
  const first = text.split("\n").find((l) => /^Error\b/.test(l)) ?? text.split("\n")[0] ?? "";
  const clean = first.replace(/^Error \[[A-Z_]+\]:\s*/, "").replace(/\s*Next:.*$/, "").trim();
  if (/no recorded session|sessionless|no session|missing session|without session/i.test(text) || (!str(agent?.sessionId) && !clean)) {
    return { kind: "none", message: clean || "No session was recorded for this task." };
  }
  if (/cross[- ]?project|wrong project|project mismatch|rejected for project|belongs to project|does not belong to project|policy_violation|unverified|ambiguous/i.test(text)) {
    return { kind: "isolated", message: clean || "Session could not be verified for this project." };
  }
  if (/expired|purged|deleted|gone|not found|no such session/i.test(text)) {
    return { kind: "expired", message: clean || "This session has expired or is no longer available." };
  }
  if (/timed? ?out|offline|unavailable|enoent|command not found/i.test(text) || res?.code === -1) {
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
    resolutionNote: str(a.resolutionNote).trim(),
    artifacts,
    learnings,
    consolidation,
    canResume: Boolean(a.canResume),
    crew: safeId(a.crew),
    crewTarget: str(a.crewTarget).trim(),
    crewTrigger: oneOf(CREW_TRIGGERS, a.crewTrigger),
    crewRun: str(a.crewRun).trim(),
    verdict: oneOf(CREW_VERDICTS, a.verdict),
    outcome: oneOf(CREW_OUTCOMES, a.outcome),
  };
}

function normalizeCrew(c, expectedSlug) {
  if (!c || typeof c !== "object" || projectMismatch(c, expectedSlug)) return null;
  const id = crewId(c.id);
  if (!id) return null;
  const last = c.lastRun && typeof c.lastRun === "object" ? c.lastRun : null;
  return {
    id,
    title: str(c.title).trim() || id,
    writes: str(c.writes).trim() || "none",
    triggers: arr(c.triggers).map((t) => oneOf(CREW_TRIGGERS, typeof t === "string" ? t : t?.kind)).filter(Boolean),
    schedule: str(c.schedule).trim(),
    clockworkState: oneOf(CLOCKWORK_ON, c.clockworkState) ? "enabled" : oneOf(CLOCKWORK_STATES, c.clockworkState) || "none",
    nextRunAt: str(c.nextRunAt).trim(),
    model: str(c.model).trim(),
    memoryBytes: count(c.memoryBytes),
    memoryMaxBytes: count(c.memoryMaxBytes),
    paused: Boolean(c.paused),
    pausedUntil: str(c.pausedUntil).trim(),
    noopStreak: count(c.noopStreak),
    failStreak: count(c.failStreak),
    running: count(c.running),
    lastRun: last ? {
      runId: str(last.runId).trim(),
      target: str(last.target).trim(),
      at: str(last.at).trim(),
      outcome: oneOf(CREW_OUTCOMES, last.outcome),
      verdict: oneOf(CREW_VERDICTS, last.verdict),
    } : null,
  };
}

function normalizeCrewTemplate(tpl) {
  const id = crewId(tpl?.id);
  if (!id) return null;
  return {
    id,
    title: str(tpl.title).trim() || id,
    summary: str(tpl.summary).trim(),
    writes: str(tpl.writes).trim() || "none",
    triggers: arr(tpl.triggers).map((t) => oneOf(CREW_TRIGGERS, typeof t === "string" ? t : t?.kind)).filter(Boolean),
    schedule: str(tpl.schedule).trim(),
    model: str(tpl.model).trim(),
    installed: Boolean(tpl.installed),
  };
}

function normalizeContextEvent(e, expectedSlug) {
  if (!e || typeof e !== "object" || projectMismatch(e, expectedSlug)) return null;
  const id = safeId(e.id), path = str(e.path).trim();
  if (!id || !path) return null;
  const by = e.actor && typeof e.actor === "object" ? e.actor : {}, crew = str(by.crew).trim(), target = str(by.target).trim();
  return {
    id,
    ts: str(e.ts).trim(),
    scope: str(e.scope).trim() || "project",
    path,
    action: str(e.action).trim() || "edit",
    actor: (crew ? [crew, target].filter(Boolean).join("-") : str(by.role).trim()) || (typeof e.actor === "string" ? e.actor.trim() : "") || str(by.terminal).trim() || "unknown",
    summary: str(e.summary).trim(),
    linesAdded: count(e.linesAdded),
    linesRemoved: count(e.linesRemoved),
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
    title: str(e.title).trim(),
    topic: str(e.topic).trim(),
    authority: str(e.authority).trim(),
    supersedesId: str(e.supersedesId).trim(),
    category,
    text,
    state,
    reason: str(e.reason).trim(),
    existingSummary: str(e.existingSummary).trim(),
    incomingSummary: str(e.incomingSummary).trim(),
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
 * Normalize `nexus room <slug> --json` (shared seam v1).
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
  const crew = arr(raw.crew).map((c) => normalizeCrew(c, expectedSlug)).filter(Boolean);
  const crewTemplates = arr(raw.crewTemplates).map(normalizeCrewTemplate).filter(Boolean);
  const contextEvents = arr(raw.contextEvents).map((e) => normalizeContextEvent(e, expectedSlug)).filter(Boolean)
    .sort((a, b) => ts(b.ts) - ts(a.ts)).slice(0, MAX_CONTEXT_EVENTS);
  return { available: true, legacy: false, error: "", version: ROOM_VERSION, agents, memory, crew, crewTemplates, contextEvents, consolidator };
}

/** Normalize `nexus room <slug> --session <taskId> --json` -> { messages, truncated }. */
export function normalizeSession(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const messages = arr(raw.messages)
    .filter((m) => m && typeof m === "object" && typeof m.text === "string" && m.text.length > 0)
    .map((m) => ({ role: str(m.role).trim() || "unknown", text: m.text }));
  return { messages, truncated: Boolean(raw.truncated) };
}

/**
 * Normalize `nexus follow-up <slug> --from <taskId> ... --json`.
 * Real nexus nests spawn details under `raw.spawn` (`{ project, parentTaskId, cardId, spawn: { terminal, taskId, card, status, dryRun } }`);
 * also accepts flat fields as fallback. Fails closed on cross-project or parentTaskId mismatch.
 */
export function normalizeFollowUpResult(raw, expectedSlug = "", expectedParentId = "") {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Invalid follow-up response." };
  }
  const spawn = raw.spawn && typeof raw.spawn === "object" && !Array.isArray(raw.spawn) ? raw.spawn : null;
  if (projectMismatch(raw, expectedSlug) || projectMismatch(spawn, expectedSlug)) {
    return { ok: false, error: `Cross-project follow-up response: expected ${expectedSlug}.` };
  }
  const parentTaskId = str(raw.parentTaskId).trim() || str(spawn?.parentTaskId).trim();
  if (expectedParentId && parentTaskId && parentTaskId !== expectedParentId) {
    return { ok: false, error: `Follow-up parent mismatch (${parentTaskId}).` };
  }
  const terminal = str(spawn?.terminal).trim() || str(raw.terminal).trim();
  const taskId = safeId(spawn?.taskId) || safeId(raw.taskId);
  const cardId = str(raw.cardId).trim() || str(spawn?.card).trim();
  const status = str(spawn?.status).trim() || str(raw.status).trim();
  const dryRun = Boolean(spawn?.dryRun || raw.dryRun);
  return { ok: true, terminal, taskId, cardId, parentTaskId, status, dryRun };
}

/**
 * Normalize `nexus room <slug> --resume <taskId> --json`.
 * Fails closed on cross-project or taskId mismatch.
 */
export function normalizeResumeResult(raw, expectedSlug = "", expectedTaskId = "") {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Invalid resume response." };
  }
  if (projectMismatch(raw, expectedSlug)) {
    return { ok: false, error: `Cross-project resume response: expected ${expectedSlug}.` };
  }
  const taskId = safeId(raw.taskId);
  if (expectedTaskId && taskId && taskId !== expectedTaskId) {
    return { ok: false, error: `Resumed task mismatch (${taskId}).` };
  }
  const terminal = str(raw.terminal).trim();
  const title = str(raw.title).trim();
  const mode = str(raw.mode).trim();
  const harness = str(raw.harness).trim();
  const status = str(raw.status).trim();
  if (status === "error") {
    return { ok: false, error: str(raw.error).trim() || "Resume failed." };
  }
  return { ok: true, terminal, taskId: taskId || safeId(expectedTaskId), title, mode, harness, status };
}

/** Normalize `nexus room resolve` JSON response. Fails closed on wrong project or mismatched taskId. */
export function normalizeResolveResult(raw, expectedSlug = "", expectedTaskId = "") {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Invalid resolve response." };
  if (projectMismatch(raw, expectedSlug)) return { ok: false, error: "Resolve response belonged to a different project." };
  const taskId = safeId(raw.taskId);
  if (expectedTaskId && taskId && taskId !== expectedTaskId) {
    return { ok: false, error: "Resolve response task ID did not match." };
  }
  const status = AGENT_STATUSES.includes(str(raw.status)) ? str(raw.status) : "";
  if (!status) return { ok: false, error: str(raw.error).trim() || "Resolve did not return a valid status." };
  return {
    ok: true,
    taskId: taskId || safeId(expectedTaskId),
    previousStatus: str(raw.previousStatus).trim(),
    status,
    note: str(raw.note).trim(),
    resolvedAt: str(raw.resolvedAt).trim(),
  };
}

/** Normalize `nexus lead <slug> --reload --focus --json` response. Fails closed on wrong project or error status. */
export function normalizeReloadLeadResult(raw, expectedSlug = "") {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Invalid reload response." };
  }
  if (projectMismatch(raw, expectedSlug)) {
    return { ok: false, error: `Cross-project reload response: expected ${expectedSlug}.` };
  }
  const status = str(raw.status).trim();
  if (status === "error") {
    return { ok: false, error: str(raw.error).trim() || "Reload failed." };
  }
  return {
    ok: true,
    terminal: str(raw.terminal).trim(),
    taskId: safeId(raw.taskId),
    status,
  };
}

// ---- Pagination helpers (N+1 probe capped at nexus's MaxRoomLimit = 200) ----

/** Limit to send to `nexus room --limit` so N+1 detects whether another page exists without phantom Load More. */
/** A Sessions list row's second line: role, terminal only when the title doesn't already name it, short model; never the raw harness. */
export function agentRowMeta(a, lead, live) {
  const title = String(a?.title ?? "");
  const term = String(a?.terminal ?? "");
  const where = !term ? "" : title.includes(term) ? (live ? "live" : "") : `${term}${live ? " live" : ""}`;
  const model = String(a?.model ?? "").split("/").at(-1);
  return [lead ? "Lead" : "", where, model].filter(Boolean).join(" · ");
}

export function pageQueryLimit(desired) {
  const n = Math.max(1, Math.floor(num(desired)));
  return n < MAX_ROOM_LIMIT ? n + 1 : MAX_ROOM_LIMIT;
}

/**
 * Apply a refreshed page-0 agent list against `desiredLimit`.
 * Uses N+1 probe when `desiredLimit < MAX_ROOM_LIMIT`; preserves already-loaded tail items past `MAX_ROOM_LIMIT`.
 */
export function applyFirstPage(existingAgents, incomingAgents, desiredLimit) {
  const desired = Math.max(1, Math.floor(num(desiredLimit)));
  const incoming = arr(incomingAgents);
  let page, hasMore;
  if (desired < MAX_ROOM_LIMIT) {
    hasMore = incoming.length > desired;
    page = hasMore ? incoming.slice(0, desired) : incoming;
  } else {
    hasMore = incoming.length >= MAX_ROOM_LIMIT;
    page = incoming;
    // Preserve older already-paged agents beyond nexus's single-request cap.
    const existing = arr(existingAgents);
    if (existing.length > MAX_ROOM_LIMIT) {
      const seen = new Set(page.map((a) => a.taskId));
      const tail = existing.filter((a) => !seen.has(a.taskId));
      if (tail.length > 0) page = [...page, ...tail];
    }
  }
  return { agents: page, hasMore };
}

/**
 * Merge an offset page (requested with `limit = pageQueryLimit(pageSize)`) onto existing agents.
 * Deduplicates by taskId so concurrent insertions don't produce duplicate rows.
 */
export function mergeNextPage(existingAgents, incomingAgents, pageSize) {
  const size = Math.max(1, Math.floor(num(pageSize)));
  const existing = arr(existingAgents);
  const incoming = arr(incomingAgents);
  const probeHit = size < MAX_ROOM_LIMIT ? incoming.length > size : incoming.length >= MAX_ROOM_LIMIT;
  const slice = probeHit && size < MAX_ROOM_LIMIT ? incoming.slice(0, size) : incoming;
  const seen = new Set(existing.map((a) => a.taskId));
  const added = slice.filter((a) => !seen.has(a.taskId));
  const agents = [...existing, ...added];
  return {
    agents,
    addedCount: added.length,
    hasMore: probeHit && added.length > 0,
    roomLimit: Math.min(MAX_ROOM_LIMIT, Math.max(size, agents.length)),
  };
}

// ---- Safe CLI argv builders (fail closed) ----

/** `nexus room <slug> --json [--task <id>] [--limit <n>] [--offset <n>]`. */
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

/** `nexus room <slug> --session <taskId> --json`. Bounded read-only history. */
export function roomSessionArgs(slug, taskId) {
  const s = safeId(slug), t = safeId(taskId);
  if (!s || !t) return { error: "Missing project slug or task ID." };
  return { argv: ["room", s, "--session", t, "--json"] };
}

/** `nexus room <slug> --resume <taskId> --json`. Explicit action only; fails closed if !canResume. */
export function roomResumeArgs(slug, taskId, canResume) {
  if (!canResume) return { error: "This task cannot be resumed." };
  const s = safeId(slug), t = safeId(taskId);
  if (!s || !t) return { error: "Missing project slug or task ID." };
  return { argv: ["room", s, "--resume", t, "--json"] };
}

/** `nexus room resolve <slug> <taskId> --status <done|failed> [--note <text>] --json`. */
export function roomResolveArgs(slug, taskId, status = "done", note = "") {
  const s = safeId(slug), t = safeId(taskId);
  if (!s || !t) return { error: "Missing project slug or task ID." };
  const st = str(status).trim().toLowerCase() || "done";
  if (st !== "done" && st !== "failed") return { error: `Invalid resolve status "${st}".` };
  const argv = ["room", "resolve", s, t, "--status", st];
  const n = str(note).trim();
  if (n) argv.push("--note", n);
  argv.push("--json");
  return { argv };
}

function crewArgs(verb, slug, id, extra = []) {
  const s = safeId(slug), c = crewId(id);
  if (!s || !c) return { error: "Missing project slug or crew ID." };
  return { argv: ["crew", verb, s, c, ...extra] };
}
/** `nexus crew run <slug> <id> --trigger manual`. */
export const crewRunArgs = (slug, id) => crewArgs("run", slug, id, ["--trigger", "manual"]);
/** `nexus crew add <slug> <id> --from <id> --json`: a role from the predefined one of the same id. */
export const crewAddArgs = (slug, id) => crewArgs("add", slug, id, ["--from", crewId(id), "--json"]);
/** `nexus crew pause|resume <slug> <id>`. */
export const crewPauseArgs = (slug, id) => crewArgs("pause", slug, id);
export const crewResumeArgs = (slug, id) => crewArgs("resume", slug, id);
/** `nexus crew enable <slug> <id> --yes --json`: starts unattended runs, so only a person's click may run it. */
export const crewEnableArgs = (slug, id) => crewArgs("enable", slug, id, ["--yes", "--json"]);
export const crewDisableArgs = (slug, id) => crewArgs("disable", slug, id, ["--json"]);
/** `nexus crew sync <slug> --apply --json`: writes the project's Clockwork jobs; a new one starts disabled. */
export function crewSyncArgs(slug) {
  const s = safeId(slug);
  return s ? { argv: ["crew", "sync", s, "--apply", "--json"] } : { error: "Missing or invalid project slug." };
}

/** How a run came to be, for its badge. */
export const crewTriggerBadge = (trigger) => ({ lead: "↳ lead", schedule: "⟳ sched", flow: "◇ flow", manual: "manual", event: "event" })[trigger] ?? "";
/** The one word a run ended on: a broken rule over its verdict, else its outcome. */
export const crewResult = (run) => (run?.outcome === "violated" ? "violated" : run?.verdict || run?.outcome || "");
export const crewResultTone = (word) => ({ approve: "good", changes: "warn", findings: "warn", reject: "bad", violated: "bad" })[word] ?? "dim";
const VERDICT_TIPS = {
  approve: "Verdict: approved (no must-fix findings)", changes: "Verdict: changes requested (has must-fix findings)", reject: "Verdict: rejected (approach needs rework)",
};
const OUTCOME_TIPS = {
  changes: "Outcome: made changes", findings: "Outcome: findings reported, no files changed", noop: "Outcome: nothing to fix (no changes needed)",
  violated: "Violation: broke its write rules, which pauses the role", failed: "Run failed", error: "Run failed",
};
/** What crewResult's word means; "changes" is a reviewer's verdict or a run's own outcome. */
export function crewResultTip(run) {
  const word = crewResult(run);
  return !word ? "" : (word === run.verdict ? VERDICT_TIPS : OUTCOME_TIPS)[word] ?? `Result: ${word}`;
}
export const crewTriggerTip = (trigger) => ({ lead: "Triggered by Lead", schedule: "Triggered on schedule", flow: "Triggered by a flow", manual: "Triggered manually", event: "Triggered by an event" })[trigger] ?? "";
const UNITS = { m: "minute", h: "hour", d: "day", w: "week" };
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const everyText = (n, unit) => (n === 1 ? `Every ${unit}` : `Every ${n} ${unit}s`);
const ordinal = (n) => `${n}${(n % 100 > 10 && n % 100 < 14 ? "" : ["", "st", "nd", "rd"][n % 10]) || "th"}`;
const within = (s, max) => (/^\d{1,2}$/.test(s) && Number(s) <= max ? Number(s) : null);
/** A cron weekday field as days 0-6, Sunday 0; null for one it can't read. */
function weekdays(field) {
  const day = (s) => within(s, 7) ?? [DAYS.findIndex((d) => d.slice(0, 3).toUpperCase() === s.toUpperCase())].find((i) => i >= 0) ?? null;
  const days = new Set();
  for (const part of field.split(",")) {
    const ends = part.split("-").map(day), from = ends[0], to = ends.at(-1);
    if (ends.length > 2 || from == null || to == null || from > to) return null;
    for (let d = from; d <= to; d++) days.add(d % 7);
  }
  return [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
}
/** A schedule in plain words: `every 6h` or a common 5-field cron. One it can't say exactly comes back as written. */
export function formatSchedule(expr) {
  const raw = str(expr).trim(), every = /^every\s+(\d+)\s*([mhdw])$/i.exec(raw);
  if (every) return Number(every[1]) ? everyText(Number(every[1]), UNITS[every[2].toLowerCase()]) : raw;
  const fields = raw.split(/\s+/);
  if (fields.length !== 5 || fields[3] !== "*") return raw;
  const [min, hour, dom, , dow] = fields, daily = dom === "*" && dow === "*";
  // A step that doesn't divide its hour or day starts over, so it isn't "every N".
  const step = (s, of) => { const n = s === "*" ? 1 : Number(/^\*\/(\d+)$/.exec(s)?.[1]); return n && of % n === 0 && n < of ? n : null; };
  const m = within(min, 59), h = within(hour, 23);
  if (daily && hour === "*" && step(min, 60)) return everyText(step(min, 60), "minute");
  if (daily && m === 0 && step(hour, 24)) return everyText(step(hour, 24), "hour");
  if (m == null) return raw;
  if (daily && hour === "*") return `Hourly at :${String(m).padStart(2, "0")}`;
  if (h == null) return raw;
  const at = `at ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  if (daily) return `Daily ${at}`;
  if (dow === "*") return within(dom, 31) ? `Monthly on the ${ordinal(Number(dom))} ${at}` : raw;
  const days = dom === "*" && weekdays(dow);
  if (!days) return raw;
  if (days.length === 7) return `Daily ${at}`;
  if (days.join() === "1,2,3,4,5") return `Weekdays ${at}`;
  if (days.join() === "6,0") return `Weekends ${at}`;
  return `${days.length === 1 ? `${DAYS[days[0]]}s` : days.map((d) => DAYS[d].slice(0, 3)).join(", ")} ${at}`;
}
/** The cron behind the words, for a hover; "" when the words say it all. */
export const scheduleTip = (expr) => (/^every\s/i.test(str(expr)) || formatSchedule(expr) === str(expr).trim() ? "" : `Cron: ${str(expr).trim()}`);
export const crewIsScheduled = (c) => Boolean(c?.schedule) || arr(c?.triggers).includes("schedule");
/** The rail's groups, none empty: on a schedule, called in, or started by an event alone. */
export function crewGroups(crew) {
  const kind = (c) => (crewIsScheduled(c) ? "scheduled" : arr(c.triggers).includes("event") && !arr(c.triggers).includes("lead") ? "event" : "specialist");
  return [["scheduled", "Scheduled"], ["specialist", "Specialists"], ["event", "Event-driven"]]
    .map(([key, title]) => ({ key, title, crew: arr(crew).filter((c) => kind(c) === key) })).filter((g) => g.crew.length > 0);
}
/** The predefined roles this project doesn't have yet. */
export const crewAvailableTemplates = (room) => arr(room?.crewTemplates).filter((tpl) => !tpl.installed);
/** The room once a template is added, until nexus's own answer: its role in the crew, with no job registered yet. */
export function crewWithAdded(room, tpl) {
  const has = room.crew.some((c) => c.id === tpl.id);
  return { ...room, crew: has ? room.crew : [...room.crew, normalizeCrew(tpl, "")],
    crewTemplates: room.crewTemplates.map((x) => (x.id === tpl.id ? { ...x, installed: true } : x)) };
}
/** Whose page is open: the picked one while it's there; wide, else the rail's first. */
export const crewPicked = (crew, id, wide) => arr(crew).find((c) => c.id === id) ?? (wide ? crewGroups(crew)[0]?.crew[0] ?? null : null);
export const crewRunsOf = (agents, id) => arr(agents).filter((a) => id && a.crew === id)
  .sort((a, b) => Number(!b.finishedAt) - Number(!a.finishedAt) || (ts(b.finishedAt) || ts(b.startedAt)) - (ts(a.finishedAt) || ts(a.startedAt)));
/** The scopes the context edits touched, each with its count: the project's own first, then as they come. */
export function eventScopes(events) {
  const counts = new Map();
  for (const { scope } of arr(events)) counts.set(scope, (counts.get(scope) ?? 0) + 1);
  return [...counts].map(([scope, n]) => ({ scope, count: n })).sort((a, b) => Number(b.scope === "project") - Number(a.scope === "project"));
}
/** Whether it runs by itself. "drift" doesn't say, but only a job that's on has a next run. */
export const crewScheduleOn = (c) => crewIsScheduled(c) && (c.clockworkState === "enabled" || (c.clockworkState === "drift" && Boolean(c.nextRunAt)));
/** The line under Automatic runs. */
export function crewScheduleText(c, now = Date.now()) {
  const on = crewScheduleOn(c), next = untilText(c.nextRunAt, now), said = formatSchedule(c.schedule), expr = said ? ` (${said})` : "";
  if (c.clockworkState === "unavailable") return "Scheduler unavailable";
  if (c.clockworkState === "drift") return on ? "Schedule in role.json changed · Update schedule applies it" : "Schedule in role.json changed · toggle on to update and enable";
  if (!on) return c.paused ? "Off · resume first to run" : "Off · you can still click Run now anytime";
  if (c.paused) return `Paused${ts(c.pausedUntil) ? ` until ${localTime(c.pausedUntil)}` : ""}${expr}`;
  const when = [said, next && `next ${next}`].filter(Boolean).join(" · ");
  return `Runs on schedule${when ? ` (${when})` : ""}`;
}
/** "2026-12-24 21:00", on this machine's clock. */
function localTime(iso) {
  const d = new Date(ts(iso)), two = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}
/** What its schedule is doing; null for one with neither a schedule nor a pause. */
export function crewClock(c) {
  if (c?.paused) return { text: "Paused", tone: "warn", tip: c.pausedUntil ? `Paused until ${c.pausedUntil}` : "Paused until resumed" };
  if (!crewIsScheduled(c)) return null;
  return {
    enabled: { text: "Scheduled", tone: "good", tip: "Runs automatically on schedule" },
    disabled: { text: "Schedule off", tone: "dim", tip: "Automatic runs are off. Click Run now anytime, or turn on Automatic runs." },
    drift: { text: "Schedule outdated", tone: "warn", tip: `role.json changed. ${crewScheduleOn(c) ? "Click Update schedule" : "Turn on Automatic runs"} to apply it.` },
    unavailable: { text: "Schedule unknown", tone: "dim", tip: "Couldn't read the background scheduler" },
  }[c.clockworkState] ?? { text: "Not scheduled", tone: "dim", tip: "Schedule is not registered yet. Turn on Automatic runs to register and start it." };
}
/** On, but on an older schedule than role.json's; one that's off is updated as it's turned on. */
export const crewCanSync = (c) => crewScheduleOn(c) && c.clockworkState === "drift";
/** Whether a role.json's text asks for a schedule itself; one it inherits shows only in nexus's answer. */
export function roleJsonSchedules(text) {
  try { return arr(JSON.parse(text)?.triggers).some((x) => (x?.kind ?? x) === "schedule"); } catch { return false; }
}
/** "in 5m", "in 3h", "in 2d"; "now" once due; "" without a time. */
export function untilText(iso, now = Date.now()) {
  const at = ts(iso), m = Math.round((at - now) / 60000);
  return !at ? "" : m < 1 ? "now" : m < 60 ? `in ${m}m` : m < 1440 ? `in ${Math.round(m / 60)}h` : `in ${Math.round(m / 1440)}d`;
}
export const crewMemoryText = (c) => `${(count(c?.memoryBytes) / 1024).toFixed(1)}${c?.memoryMaxBytes ? ` / ${(c.memoryMaxBytes / 1024).toFixed(1)}` : ""} KB`;

/** `nexus lead <slug> --reload --focus --json`. */
export function leadReloadArgs(slug) {
  const s = safeId(slug);
  if (!s) return { error: "Missing or invalid project slug." };
  return { argv: ["lead", s, "--reload", "--focus", "--json"] };
}

/**
 * `nexus follow-up <slug> --from <taskId> --task <text> [--card <id>|--card-title <title>] [--model <spec>] --json`.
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

// ---- Lead resolution, filtering, grouping & cross-linking ----

/**
 * Resolve the persistent Lead shown in the Control Room header.
 * Prefers a live/running Lead in room.agents, then the Lead matching nexus show's terminal, then latest Lead in history,
 * finally a view-only fallback from nexus show's `lead` when room has no Lead task yet.
 */
export function resolveLead(showProject, room, liveTerms = []) {
  const leads = arr(room?.agents).filter(isLeadAgent);
  const byTime = (a, b) => (ts(b.startedAt) || ts(b.finishedAt)) - (ts(a.startedAt) || ts(a.finishedAt));
  const sorted = leads.slice().sort(byTime);
  const active = sorted.find((a) => isActiveAgent(a, liveTerms));
  if (active) return { agent: active, live: isAgentLive(active, liveTerms), terminal: active.terminal, status: active.status };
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

/** True when an agent's terminal is live AND this record represents the active run
 * (not an older finished Lead reply sharing the same persistent Lead terminal). */
export function isAgentLive(agent, liveTerms = []) {
  if (!agent || !isTerminalLive(agent.terminal, liveTerms)) return false;
  if (isLeadAgent(agent) && agent.finishedAt && (agent.status === "done" || agent.status === "failed")) return false;
  return true;
}

/** True when an agent should appear in the Active section.
 * A closed agent (finishedAt set and terminal no longer live) or a finished Lead reply belongs in history. */
export function isActiveAgent(agent, liveTerms = []) {
  if (!agent) return false;
  if (isAgentLive(agent, liveTerms)) return true;
  return (agent.status === "running" || agent.status === "blocked") && !agent.finishedAt;
}

/** Filter agents by free-text query, status, role, and optional cardId. */
export function filterAgents(agents, { query = "", status = "all", role = "all", cardId = "" } = {}, liveTerms = []) {
  const q = str(query).trim().toLowerCase();
  return arr(agents).filter((a) => {
    if (cardId && a.cardId !== cardId) return false;
    if (role === "lead" && !isLeadAgent(a)) return false;
    if (role === "worker" && (isLeadAgent(a) || isCrewAgent(a))) return false;
    if (role === "crew" && !isCrewAgent(a)) return false;
    if (status === "active" && !isActiveAgent(a, liveTerms)) return false;
    else if (status !== "all" && status !== "active" && a.status !== status) return false;
    if (!q) return true;
    const hay = [a.title, a.taskId, a.cardTitle, a.cardId, a.role, a.model, a.harness, a.terminal, a.crew, a.crewTarget, a.verdict, a.outcome, a.brief, a.report]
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

/** Aggregate counts for Sessions tab header and filter pills. */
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

/** Bidirectional lookup helpers: never infer by cwd; strictly match explicit stable IDs. */
export const agentsForCard = (agents, cardId) => cardId ? arr(agents).filter((a) => a.cardId === cardId) : [];
export const childAgents = (agents, taskId) => taskId ? arr(agents).filter((a) => a.parentTaskId === taskId) : [];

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

/** Default follow-up card mode for an agent: same card when the agent belongs to one, else none. */
export function defaultFollowUpCard(agent) {
  if (agent?.cardId) return { mode: "same", cardId: agent.cardId, cardTitle: agent.cardTitle || agent.cardId };
  return { mode: "none", cardId: "", cardTitle: "" };
}

// ---- Scoped overlay <-> panel link commands & resolution helpers ----

const PANEL_LINK_ACTIONS = new Set(["open", "open-card", "focus-card", "focus-agents-card", "inspect", "refresh"]);

/** Encode an overlay -> panel link command scoped to `slug` so switching projects never mutates the wrong project. */
export function encodePanelLink(action, slug, target = "") {
  const act = str(action).trim();
  const s = safeId(slug);
  if (!PANEL_LINK_ACTIONS.has(act)) return "";
  if (act === "refresh") return s ? `t3-project.refresh@${s}` : "t3-project.refresh";
  const t = str(target);
  if (!t) return "";
  return s ? `t3-project.${act}@${s}:${t}` : `t3-project.${act}:${t}`;
}

/**
 * Parse a `t3-project` command received by `nextCommand()`.
 * Accepts both scoped `<action>@<slug>:<target>` (or `refresh@<slug>`) and legacy `<action>:<target>`.
 */
export function parsePanelLink(cmd) {
  const raw = str(cmd);
  if (!raw) return null;
  if (raw === "refresh") return { action: "refresh", slug: "", target: "" };
  if (raw.startsWith("refresh@")) return { action: "refresh", slug: raw.slice("refresh@".length), target: "" };
  const colon = raw.indexOf(":");
  if (colon <= 0) return null;
  const head = raw.slice(0, colon);
  const target = raw.slice(colon + 1);
  const at = head.indexOf("@");
  const action = at > 0 ? head.slice(0, at) : head;
  const slug = at > 0 ? head.slice(at + 1) : "";
  if (!PANEL_LINK_ACTIONS.has(action) || !target) return null;
  return { action, slug, target };
}

/**
 * Resolve `agent.delegatedBy` cleanly whether `nexus` stored a `taskId`, a `<machine>/<terminal>` / `<terminal>` address,
 * or a plain label, avoiding broken `--task <terminal>` inspector jumps.
 */
export function resolveDelegator(agent, agents = [], liveTerms = []) {
  const raw = str(agent?.delegatedBy).trim();
  if (!raw || raw === str(agent?.parentTaskId).trim()) return null;
  const list = arr(agents);
  const byTask = list.find((a) => a.taskId === raw);
  if (byTask) return { kind: "task", taskId: byTask.taskId, label: byTask.title || byTask.taskId };
  const bare = raw.includes("/") ? raw.split("/").filter(Boolean).at(-1) ?? raw : raw;
  const byTerm = list
    .filter((a) => a.terminal && (a.terminal === raw || a.terminal === bare))
    .sort((a, b) => Number(isLeadAgent(b)) - Number(isLeadAgent(a)) || Number(isActiveAgent(b, liveTerms)) - Number(isActiveAgent(a, liveTerms)) || (ts(b.startedAt) - ts(a.startedAt)))[0];
  if (byTerm) return { kind: "task", taskId: byTerm.taskId, label: byTerm.title || byTerm.taskId };
  if (isTerminalLive(bare, liveTerms)) return { kind: "terminal", terminal: bare, label: raw };
  if (/^(tsk_|task_|lead_|term:|session:)/.test(raw)) return { kind: "task", taskId: raw, label: raw };
  return { kind: "text", label: raw };
}

/**
 * Match a Board card's worker terminal to the best room agent without letting an older closed task overwrite a newer live one.
 */
export function matchCardWorkerAgent(cardAgents, allAgents, terminal, liveTerms = []) {
  const term = str(terminal).trim();
  if (!term) return null;
  const rank = (list) => list
    .filter((a) => a.terminal === term)
    .sort((a, b) => Number(isActiveAgent(b, liveTerms)) - Number(isActiveAgent(a, liveTerms)) || (ts(b.startedAt) || ts(b.finishedAt)) - (ts(a.startedAt) || ts(a.finishedAt)))[0] ?? null;
  const onCard = rank(arr(cardAgents));
  if (onCard) return onCard;
  return rank(arr(allAgents).filter((a) => !a.cardId));
}

/**
 * Find a project file for `openFile(want)`: matches exact rel/abs/name, leading `./`, artifact paths with or without
 * the `artifacts/` prefix, inner files of a studio bundle, and unambiguous artifact basenames.
 */
export function findProjectFile(project, want) {
  if (!project?.files) return null;
  const clean = str(want).trim().replace(/^\.\//, "");
  if (!clean) return null;
  const core = arr(project.files.core);
  const links = arr(project.files.links);
  const artifacts = arr(project.files.artifacts);
  const all = [...core, ...links, ...artifacts];
  const exact = all.find((x) => x.rel === clean || x.abs === clean || x.name === clean);
  if (exact) return exact;
  const noArtPrefix = clean.replace(/^artifacts\//, "");
  const artRel = artifacts.find((x) => {
    const r = str(x.rel).replace(/^\.\//, "");
    if (!r) return false;
    const stripped = r.replace(/^artifacts\//, "");
    return r === `artifacts/${noArtPrefix}` || stripped === noArtPrefix || clean.endsWith("/" + stripped);
  });
  if (artRel) return artRel;
  const bundleHit = artifacts.find((x) => x.bundle && x.rel && (clean.startsWith(x.rel.replace(/\/+$/, "") + "/") || `artifacts/${noArtPrefix}`.startsWith(x.rel.replace(/\/+$/, "") + "/")));
  if (bundleHit) return bundleHit;
  const base = artifactDisplayName(clean);
  if (base) {
    const byBase = artifacts.filter((x) => x.name === base || artifactDisplayName(x.rel) === base);
    if (byBase.length === 1) return byBase[0];
  }
  return null;
}

// ---- Reminders (`nexus show`'s `reminders`: Clockwork jobs that nudge a terminal). Never crew, whose jobs are `proj--*`. ----

export const REMINDER_KINDS = ["oneshot", "routine", "after"];
export const REMINDER_STATUSES = ["active", "paused", "waiting"];
const REMINDER_MINUTE = 60000;

/** One reminder, or null for what isn't one: a crew's job, an ended or malformed entry. */
export function normalizeReminder(raw) {
  const id = safeId(raw?.id), status = str(raw?.status).trim() || "active";
  if (!id || id.startsWith("proj--") || !REMINDER_STATUSES.includes(status)) return null;
  const terminal = str(raw.terminal).trim();
  return {
    id, status, kind: oneOf(REMINDER_KINDS, raw.kind) || "oneshot", schedule: str(raw.schedule).trim(),
    next: ts(raw.nextRunAt), expires: ts(raw.expiresAt), terminal, watch: str(raw.watchTerminal).trim(),
    alive: Boolean(terminal) && raw.terminalAlive !== false && raw.terminalState !== "dead",
    message: str(raw.message).trim().replace(/\s+/g, " ") || id,
  };
}

/** The next due first, then those waiting on a terminal, then the paused; [] from a nexus without reminders. Only what project `slug` set. */
export function normalizeReminders(list, slug) {
  const rank = (r) => r.status === "paused" ? 2 : r.next && r.status === "active" ? 0 : 1;
  return arr(list).filter((r) => Boolean(slug) && str(r?.project).trim() === slug).map(normalizeReminder).filter(Boolean).sort((a, b) => rank(a) - rank(b) || a.next - b.next || (a.id < b.id ? -1 : 1));
}

/** Those still to come, by terminal, in the list's order. */
export function remindersByTerminal(list) {
  const by = new Map();
  for (const r of arr(list)) if (r.terminal && r.status !== "paused") by.set(r.terminal, [...(by.get(r.terminal) ?? []), r]);
  return by;
}

function reminderUntil(at, now) {
  const m = Math.ceil((at - now) / REMINDER_MINUTE);
  return m < 60 ? `in ${m}m` : m < 1440 ? `in ${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `in ${Math.ceil(m / 1440)}d`;
}

/** `in 14m`, `due`, `paused` or `waiting on t3xx`. */
export function reminderWhen(r, now) {
  if (r.status === "paused") return "paused";
  if (r.status === "waiting" || (r.kind === "after" && !r.next)) return r.watch ? `waiting on ${r.watch}` : "waiting";
  if (!r.next) return r.schedule || "scheduled";
  return r.next <= now ? "due" : reminderUntil(r.next, now);
}

/** `expires in 6h`, `expired`, or "" without an end. */
export const reminderExpiry = (r, now) => !r.expires ? "" : r.expires <= now ? "expired" : `expires ${reminderUntil(r.expires, now)}`;

/** When a drawn countdown or expiry next reads differently (ms); Infinity if none will. */
export const remindersClock = (list, now) => Math.min(Infinity, ...arr(list).flatMap((r) => [r.status === "active" ? r.next : 0, r.expires])
  .filter((at) => at > now).map((at) => at - (Math.ceil((at - now) / REMINDER_MINUTE) - 1) * REMINDER_MINUTE));

function remindArgs(verb, id, extra = []) {
  const r = safeId(id);
  return r && !r.startsWith("proj--") ? { argv: ["remind", verb, r, ...extra] } : { error: "Missing or invalid reminder ID." };
}
/** `nexus remind snooze <id> +15m`. */
export const remindSnoozeArgs = (id) => remindArgs("snooze", id, ["+15m"]);
export const remindPauseArgs = (id) => remindArgs("pause", id);
export const remindResumeArgs = (id) => remindArgs("resume", id);
export const remindCancelArgs = (id) => remindArgs("cancel", id);
