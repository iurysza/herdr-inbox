#!/usr/bin/env node
// Deterministic synthetic `nexus` CLI fixture for isolated native Herdr Control Room visual QA.
// Serves 100% synthetic data for project "beacon-app" (Beacon Mobile); zero live projects or network calls.
const fs = require("node:fs");
const path = require("node:path");

const statePath = process.env.CONTROL_ROOM_STATE;
const modePath = process.env.CONTROL_ROOM_MODE;
const homeDir = process.env.HOME || "/tmp";

if (!statePath) {
  console.error("Error [CONFIG]: CONTROL_ROOM_STATE is not set");
  process.exit(1);
}

function readMode() {
  try {
    return fs.readFileSync(modePath || "", "utf8").trim() || "full";
  } catch {
    return "full";
  }
}

// The whole state, and the part this call is about: the Chief's project stands inside the other's file.
let whole;
function readState() {
  whole = JSON.parse(fs.readFileSync(statePath, "utf8"));
  const slug = ["config", "crew", "room"].includes(process.argv[2]) ? process.argv[4] : process.argv[3];
  return slug === "chief" && process.argv[2] !== "chief" && whole.chief ? whole.chief : whole;
}

function writeState() {
  fs.writeFileSync(statePath, JSON.stringify(whole, null, 2));
}

function flagValue(args, name) {
  const idx = args.indexOf(name);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : "";
}

// nexus's contextProfile, worked out from the config as it stands (nexus: internal/app/context_profile.go).
const SKILLS = {
  "agent-workspace": ["herdr", "projects", "remind"],
  development: ["android-cli", "coding-standards", "create-cli", "implicit-state-machines"],
  "development-workflow": ["git-worktrees", "pr-description", "tool-install"],
  research: ["activity-recap", "web-research"],
  "review-verification": ["code-review", "security-audit"],
  "visual-media": ["article-explainer", "frontend-design"],
  "writing-style": ["declutter", "technical-writing", "writing"],
};
const TOOLS = [["plannotator*", "Plannotator Inbox questions, Board cards and agent review tools."], ["ask_user", "Blocking question prompt shown in the agent pane."], ["talkto_*", "Channels and direct messages shared with other agents and people."],
  ["create_visual_artifact", "Generate polished HTML reports, explainers and dashboards."], ["Agent", "Spawn a nested subagent from inside the session."]];
function contextProfile(config, own = "") {
  const skillDir = path.join(homeDir, ".pi/agent/skills"), defaults = ["development", "development-workflow", "writing-style"];
  const skills = Object.entries(SKILLS).flatMap(([category, names]) => names.map((name) => ({ name, dirName: name, category, manualOnly: name === "activity-recap", projectLocal: false, path: path.join(skillDir, name, "SKILL.md") })));
  const mcpServers = [["cloudflare-docs", "Cloudflare developer documentation"], ["notion", "Pages and databases"]].map(([name, description]) => ({ name, description, transport: "http", target: `https://mcp.example.com/${name}`, source: "global", sourcePath: path.join(homeDir, ".pi/agent/mcp.json") }));
  const role = (sec) => {
    const list = (k) => String(config[`${sec}.${k}`] ?? "").split(",").filter(Boolean), lead = sec === "lead", cats = list("skillCategories"), named = list("skills"), without = list("excludeSkills"), active = cats.length ? cats : lead ? Object.keys(SKILLS) : defaults;
    const ex = list("excludeTools"), allow = list("allowTools"), on = list("mcpServers"), off = list("excludeMcps"), none = !on.length && (config[`${sec}.mcp`] === "none" || !lead);
    const resolvedMcps = none ? [] : mcpServers.map((x) => x.name).filter((x) => (!on.length || on.includes(x)) && !off.includes(x));
    return { harness: "pi", model: config[`${sec}.model`], skillCategories: cats, effectiveSkillCategories: active, skills: named, excludeSkills: without,
      resolvedSkills: skills.filter((x) => !without.includes(x.name) && (named.includes(x.name) || (!x.manualOnly && active.includes(x.category)))).map((x) => x.name),
      excludeTools: ex, allowTools: allow, effectiveExcludeTools: (ex.length || lead ? ex : TOOLS.map(([k]) => k)).filter((x) => !allow.includes(x)),
      mcp: config[`${sec}.mcp`] ?? (lead ? "" : "none"), mcpServers: on, excludeMcps: off, resolvedMcps, noMcp: !resolvedMcps.length };
  };
  const files = [{ label: "Global AGENTS.md", kind: "global-instructions", scope: "global", path: path.join(homeDir, ".pi/agent/AGENTS.md"), bytes: 4200 }, ...(own ? [{ label: "chief/AGENTS.md", kind: "repo-instructions", scope: "project", path: own, bytes: 1900 }] : [])], harness = { harness: "pi", files };
  return { skills, categories: Object.keys(SKILLS), defaultWorkerCategories: defaults, knownToolPatterns: TOOLS.map(([k]) => k), knownTools: TOOLS.map(([pattern, summary]) => ({ pattern, summary })),
    mcpServers, lead: role("lead"), workerDefaults: role("workerDefaults"), harnessContext: { lead: harness, workerDefaults: harness } };
}
/** A crew entry with what its role.json says now. */
function crewNow(slug, c) {
  try {
    const role = JSON.parse(fs.readFileSync(path.join(homeDir, ".projects", slug, "crew", c.id, "role.json"), "utf8"));
    return { ...c, model: role.model ?? c.model, writes: role.writes ?? c.writes };
  } catch { return c; }
}

const args = process.argv.slice(2);
const cmd = args[0] || "";
const mode = readMode();

if (cmd === "list") {
  const s = readState();
  console.log(JSON.stringify({ herdrAvailable: true, projects: [{
    slug: s.slug,
    name: s.name,
    dir: path.join(homeDir, ".projects", s.slug),
    folders: [{ path: path.join(homeDir, "code", s.slug), role: "primary" }],
    spaces: [s.spaceName, s.name, s.slug],
  }, ...s.otherProjects.map(({ slug, name }) => ({ slug, name, folders: [], spaces: [] }))] }));
  process.exit(0);
}

if (cmd === "show") {
  const slug = args[1];
  const s = readState();
  if (slug !== s.slug) {
    console.error(`Error [NOT_FOUND]: project "${slug}" not found`);
    process.exit(1);
  }
  const projDir = path.join(homeDir, ".projects", s.slug);
  const show = {
    dir: projDir,
    plannotatorProjectPath: projDir,
    manifest: {
      ...(s.kind ? { kind: s.kind } : {}),
      slug: s.slug,
      name: s.name,
      onboarding: "ONBOARDING.md",
      knowledge: s.links,
      folders: [{ path: path.join(homeDir, "code", s.slug), role: "primary" }],
    },
    lead: s.leadTerminal ? { terminal: s.leadTerminal, status: "working" } : null,
    workers: s.liveWorkers,
    config: s.config,
    contextBudget: s.contextBudget,
    contextProfile: contextProfile(s.config, s.kind === "chief" ? path.join(projDir, "AGENTS.md") : ""),
    files: {
      core: [
        { name: "ONBOARDING.md", relPath: "ONBOARDING.md", absPath: path.join(projDir, "ONBOARDING.md"), bytes: 2480, exists: true, editable: true, previewMode: "markdown" },
        { name: "STATE.md", relPath: "STATE.md", absPath: path.join(projDir, "STATE.md"), bytes: 1120, exists: true, editable: true, previewMode: "markdown" },
        { name: "MEMORY.md", relPath: "MEMORY.md", absPath: path.join(projDir, "MEMORY.md"), bytes: 1840, exists: true, editable: true, previewMode: "markdown" },
      ],
      links: s.links.map((l) => ({
        label: l.label,
        target: l.target,
        load: l.load,
        bytes: l.bytes ?? 420,
        exists: true,
        editable: false,
      })),
      artifacts: [
        { name: "release-readiness.md", relPath: "artifacts/handoffs/release-readiness.md", absPath: path.join(projDir, "artifacts/handoffs/release-readiness.md"), bytes: 1640, exists: true, editable: true, category: "deliverable", previewMode: "markdown", mtimeMs: Date.now() - 12 * 60000 },
        { name: "perf-audit.md", relPath: "artifacts/reports/perf-audit.md", absPath: path.join(projDir, "artifacts/reports/perf-audit.md"), bytes: 2310, exists: true, editable: true, category: "deliverable", previewMode: "markdown", mtimeMs: Date.now() - 48 * 60000 },
        { name: "narrow-layout-notes.md", relPath: "artifacts/reports/narrow-layout-notes.md", absPath: path.join(projDir, "artifacts/reports/narrow-layout-notes.md"), bytes: 980, exists: true, editable: true, category: "deliverable", previewMode: "markdown", mtimeMs: Date.now() - 95 * 60000 },
        { name: "draft-metrics.md", relPath: "artifacts/scratch/draft-metrics.md", absPath: path.join(projDir, "artifacts/scratch/draft-metrics.md"), bytes: 420, exists: true, editable: true, category: "scratch", previewMode: "markdown", mtimeMs: Date.now() - 150 * 60000 },
      ],
    },
    board: s.board,
    reminders: s.reminders,
  };
  console.log(JSON.stringify(show));
  process.exit(0);
}

// The Chief's brief: nexus's own test fixtures, their clock moved to now, plus a run under way. `legacy` is a nexus from before the overview.
if (cmd === "chief" && args[1] === "brief") {
  if (mode === "offline") {
    console.error("Error [OFFLINE]: nexus store unavailable (simulated offline)");
    process.exit(1);
  }
  const brief = require("./chief-brief-v1.json"), o = brief.overview, shift = Date.now() - Date.parse("2026-12-13T19:00:00Z");
  o.upcoming.push({ id: "job::demo-sync", project: "", title: "demo-sync", kind: "job", status: "running", at: "2026-12-13T18:48:00Z", source: "Clockwork" });
  for (const x of [...o.commitments, ...o.upcoming]) if (x.at) x.at = new Date(Date.parse(x.at) + shift).toISOString();
  if (mode === "empty") Object.assign(o, { commitments: [], upcoming: [] });
  if (mode === "degraded") Object.assign(o, { commitments: o.commitments.filter((x) => x.status === "open"), upcoming: [], warnings: ["Clockwork is unavailable: run times are unknown and standalone jobs are missing", "requests of beta are unreadable: some may be missing"] });
  if (mode === "advice") {
    const made = require("./chief-advice-v1.json"), moved = (at) => new Date(Date.parse(at) + Date.now() - Date.parse(made.now)).toISOString();
    for (const x of made.overview.commitments) x.at = moved(x.at);
    for (const { basis } of made.advice.ranked) if (basis?.dueAt) basis.dueAt = moved(basis.dueAt);
    o.commitments = made.overview.commitments; brief.advice = made.advice;
    brief.projects.push({ slug: "atlas", name: "Atlas" }, { slug: "boreal", name: "Boreal" });
  }
  // Rows wider than any page, some with nowhere to wrap, and enough of them to scroll.
  if (mode === "long") {
    const url = `https://demo.example.com/${"a-very-long-path-segment/".repeat(8)}index.html`, file = `/Users/demo/code/beacon-app/${"deeply/nested/".repeat(12)}handoff.md`;
    const titles = [`Amend 'Notes on the demo', published at ${url} (review first)`, `The handoff brief is ready at ${file}`, "Design a homepage for the demo as a static page, with its pictures, its changelog and a way to ask for an early copy of it", url];
    for (const [i, x] of [...o.commitments, ...o.upcoming].entries()) x.title = titles[i % titles.length];
  }
  // Real terminals of the demo behind two of its projects, and what was closed or woken since.
  const s = readState(), beta = brief.projects.find((p) => p.slug === "beta"), alpha = brief.projects.find((p) => p.slug === "alpha");
  Object.assign(beta, { lead: s.leadTerminal, state: "needs-iury", waitingQuestion: "Which colour goes on the demo page?", inboxThreadUrl: "http://127.0.0.1:61726/#project=prj_beta&thread=thr_colour" });
  Object.assign(alpha, { summary: "Notes and build of the demo", ...(s.woken?.alpha ? { lead: s.woken.alpha, state: "idle" } : {}) });
  o.commitments = o.commitments.filter((x) => !(s.closedRequests ?? []).includes(x.id));
  if (mode === "legacy") delete brief.overview;
  console.log(JSON.stringify(brief));
  process.exit(0);
}

if (cmd === "requests") {
  const s = readState();
  if (args.includes("--all")) {
    console.log(JSON.stringify({ all: true, open: 2, requests: [
      { project: "beta", taskId: "tsk_pick", status: "open", replyStatus: "needs-iury", replySummary: "Teal and amber both pass contrast. Teal matches the logo, amber stands out more. I need your pick before I publish." },
      { project: "beta", taskId: "tsk_wait", status: "open", replyStatus: "blocked", replySummary: "Waiting on the colour." }] }));
    process.exit(0);
  }
  const task = flagValue(args, "--close");
  if (!task || !flagValue(args, "--reason")) { console.error("Error [USAGE]: --close needs --reason <text>"); process.exit(2); }
  whole.closedRequests = [...(whole.closedRequests ?? []), `request:${args[1]}:${task}`];
  writeState(s);
  console.log(JSON.stringify({ slug: args[1], requests: [], open: 0, closed: { taskId: task, status: "closed" } }));
  process.exit(0);
}

if (cmd === "lead") {
  const s = readState();
  whole.woken = { ...whole.woken, [args[1]]: s.liveWorkers[0]?.terminal };
  writeState(s);
  console.log(JSON.stringify({ slug: args[1], terminal: whole.woken[args[1]], status: "ok", woken: true }));
  process.exit(0);
}

if (cmd === "room") {
  const action = args[1], slug = args[2];
  const s = readState();
  if (mode === "legacy") {
    console.error("Error [UNKNOWN_COMMAND]: unknown command \"room\"");
    process.exit(2);
  }
  if (mode === "offline") {
    console.error("Error [OFFLINE]: control room store unavailable (simulated offline)");
    process.exit(1);
  }
  if (slug !== s.slug) {
    console.error(`Error [NOT_FOUND]: project "${slug}" not found`);
    process.exit(1);
  }

  const sessionTaskId = action === "session" ? args[3] : "";
  if (sessionTaskId) {
    const sess = s.sessions[sessionTaskId];
    if (!sess) {
      console.error(`Error [NO_SESSION]: task ${sessionTaskId} has no recorded harness session`);
      process.exit(1);
    }
    if (sess.error) {
      console.error(sess.error);
      process.exit(1);
    }
    console.log(JSON.stringify({ messages: sess.messages, truncated: Boolean(sess.truncated) }));
    process.exit(0);
  }

  const resumeTaskId = action === "resume" ? args[3] : "";
  if (resumeTaskId) {
    const agent = s.agents.find((a) => a.taskId === resumeTaskId);
    if (!agent || !agent.canResume) {
      console.error(`Error [UNRESUMABLE]: task ${resumeTaskId} cannot be resumed`);
      process.exit(1);
    }
    const term = `t${s.nextTerm++}`;
    agent.terminal = term;
    agent.status = "running";
    writeState(s);
    console.log(JSON.stringify({ ok: true, project: s.slug, taskId: resumeTaskId, terminal: term, resumed: true }));
    process.exit(0);
  }

  if (action !== "show") {
    console.error(`Error [USAGE]: unknown room action "${action}"`);
    process.exit(2);
  }
  const taskFilter = flagValue(args, "--task");
  const limit = Number(flagValue(args, "--limit") || 40);
  const offset = Number(flagValue(args, "--offset") || 0);
  const agents = taskFilter
    ? s.agents.filter((a) => a.taskId === taskFilter)
    : s.agents.slice(offset, offset + limit);

  console.log(JSON.stringify({
    version: 1,
    project: s.slug,
    agents,
    memory: s.memory,
    crew: s.crew.map((c) => crewNow(s.slug, c)),
    crewTemplates: s.crewTemplates.map((x) => ({ ...x, installed: s.crew.some((c) => c.id === x.id) })),
    contextEvents: s.contextEvents,
    consolidator: s.consolidator,
  }));
  process.exit(0);
}

if (cmd === "spawn") {
  const slug = args[1];
  const s = readState();
  if (slug !== s.slug) {
    console.error(`Error [NOT_FOUND]: project "${slug}" not found`);
    process.exit(1);
  }
  const fromTaskId = flagValue(args, "--from-task");
  const task = flagValue(args, "--task");
  const cardId = flagValue(args, "--card");
  const cardTitle = flagValue(args, "--card-title");
  const model = flagValue(args, "--model") || "agy/gemini-4-neon";
  if (!fromTaskId || !task) {
    console.error("Error [INVALID_ARGS]: --from-task and --task are required");
    process.exit(1);
  }
  const parent = s.agents.find((a) => a.taskId === fromTaskId);
  const nextId = `tsk_fu_${String(s.nextTask++).padStart(2, "0")}`;
  const term = `t${s.nextTerm++}`;
  const resolvedCardId = cardId || (cardTitle ? `crd_new_${s.nextTask}` : (parent?.cardId || ""));
  const resolvedCardTitle = cardTitle || (resolvedCardId ? (parent?.cardTitle || resolvedCardId) : "");
  s.agents.unshift({
    taskId: nextId,
    title: task,
    role: "worker",
    status: "running",
    cardId: resolvedCardId || undefined,
    cardTitle: resolvedCardTitle || undefined,
    sessionId: `ses_${nextId}`,
    harness: "pi",
    model,
    terminal: term,
    parentTaskId: fromTaskId,
    delegatedBy: fromTaskId,
    startedAt: new Date().toISOString(),
    brief: `Follow-up spawned from ${fromTaskId}: ${task}`,
    report: "",
    artifacts: [],
    learnings: [],
    consolidation: "pending",
    canResume: true,
  });
  writeState(s);
  console.log(JSON.stringify({
    slug: s.slug,
    terminal: term,
    mode: "subagent",
    title: task,
    model,
    taskId: nextId,
    dryRun: false,
  }));
  process.exit(0);
}

if (cmd === "memory") {
  const slug = args[1];
  const s = readState();
  if (slug !== s.slug) {
    console.error(`Error [NOT_FOUND]: project "${slug}" not found`);
    process.exit(1);
  }
  if (args.includes("--consolidate")) {
    const already = s.consolidator.status === "processing";
    if (!already) {
      s.consolidator.status = "processing";
      s.consolidator.summary = "Running Neon shadow consolidation batch over pending tasks…";
      writeState(s);
    }
    console.log(JSON.stringify({
      ok: true,
      project: s.slug,
      alreadyProcessing: already,
      consolidator: s.consolidator,
    }));
    process.exit(0);
  }
  const approveId = flagValue(args, "--approve");
  if (approveId) {
    const entry = s.memory.find((m) => m.id === approveId);
    if (!entry) {
      console.error(`Error [NOT_FOUND]: memory entry "${approveId}" not found`);
      process.exit(1);
    }
    entry.state = "current";
    entry.reason = flagValue(args, "--reason") || "Approved by human in Control Room";
    writeState(s);
    console.log(JSON.stringify({ ok: true, project: s.slug, id: entry.id, state: entry.state }));
    process.exit(0);
  }
  const rejectId = flagValue(args, "--reject");
  if (rejectId) {
    const reason = flagValue(args, "--reason");
    if (!reason) {
      console.error("Error [INVALID_ARGS]: --reason is required with --reject");
      process.exit(1);
    }
    const entry = s.memory.find((m) => m.id === rejectId);
    if (!entry) {
      console.error(`Error [NOT_FOUND]: memory entry "${rejectId}" not found`);
      process.exit(1);
    }
    entry.state = "rejected";
    entry.reason = reason;
    writeState(s);
    console.log(JSON.stringify({ ok: true, project: s.slug, id: entry.id, state: entry.state, reason }));
    process.exit(0);
  }
}

if (cmd === "crew" && args[1] === "list") {
  const s = readState(), other = s.otherProjects.find((p) => p.slug === args[2]);
  if (args[2] !== s.slug && !other) {
    console.error(`Error [NOT_FOUND]: project "${args[2]}" not found`);
    process.exit(1);
  }
  console.log(JSON.stringify({ project: args[2], crew: other ? other.crew : s.crew }));
  process.exit(0);
}

if (cmd === "log") {
  const project = flagValue(args, "--project"), kind = flagValue(args, "--kind") || "all", limit = Number(flagValue(args, "--limit") || 100);
  const entries = readState().log.filter((e) => (!project || e.project === project) && (kind === "all" || e.kind === kind)).slice(0, limit);
  console.log(JSON.stringify({ entries, warnings: [] }));
  process.exit(0);
}

if (cmd === "remind") {
  const s = readState(), list = s.reminders ?? [], r = list.find((x) => x.id === args[2]);
  if (args[1] === "list") console.log(JSON.stringify({ reminders: list }));
  else if (!r) {
    console.error(`Error [NOT_FOUND]: no reminder "${args[2]}"`);
    process.exit(1);
  }
  if (args[1] === "snooze") r.nextRunAt = new Date(Date.parse(r.nextRunAt) + 15 * 60000).toISOString();
  if (args[1] === "pause" || args[1] === "resume") Object.assign(r, args[1] === "pause" ? { status: "paused", nextRunAt: null } : { status: "active", nextRunAt: new Date(Date.now() + 5 * 60000).toISOString() });
  if (args[1] === "cancel") s.reminders = list.filter((x) => x !== r);
  if (args[1] !== "list") writeState(s);
  process.exit(0);
}

const triggersOf = (c) => c.triggers.map((kind) => (kind === "schedule" ? { kind, expr: c.schedule } : { kind }));

if (cmd === "crew" && args[1] === "show") {
  const c = readState().crew.find((x) => x.id === args[3]);
  if (!c) { console.error(`Error [NOT_FOUND]: no crew "${args[3]}"`); process.exit(1); }
  console.log(JSON.stringify({ role: { id: c.id, title: c.title, writes: c.writes, triggers: triggersOf(c) } }));
  process.exit(0);
}

if (cmd === "crew" && args[1] === "add") {
  const s = readState(), id = args[3], schedule = flagValue(args, "--schedule") || null, title = args.find((x) => x.startsWith("--title="))?.slice(8);
  const from = title ? { id: "", title, summary: `# ${title}`, writes: flagValue(args, "--writes") || "none", triggers: schedule ? ["schedule", "lead"] : ["lead"], schedule, model: "claude-code/claude-opus-5-6:medium" }
    : s.crewTemplates.find((x) => x.id === flagValue(args, "--from"));
  if (args[2] !== s.slug || !from || s.crew.some((c) => c.id === id)) {
    console.error(`Error [USAGE]: can't add "${id}" to "${args[2]}"`);
    process.exit(1);
  }
  const { summary, ...role } = from, dir = path.join(homeDir, ".projects", s.slug, "crew", id);
  s.crew.push({ ...role, id, clockworkState: "none", nextRunAt: null, memoryBytes: 0, memoryMaxBytes: 4096, paused: false, pausedUntil: null, noopStreak: 0, failStreak: 0, running: 0, lastRun: null });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "ROLE.md"), `${summary}\n`);
  fs.writeFileSync(path.join(dir, "MEMORY.md"), "");
  fs.writeFileSync(path.join(dir, "role.json"), `${JSON.stringify(from.id ? { schemaVersion: 1, id, extends: from.id } : { schemaVersion: 1, id, title, writes: from.writes, triggers: triggersOf(from) }, null, 2)}\n`);
  writeState(s);
  console.log(JSON.stringify({ project: s.slug, id }));
  process.exit(0);
}

if (cmd === "crew" && ["run", "pause", "resume", "sync", "enable", "disable"].includes(args[1])) {
  const s = readState(), other = s.otherProjects.find((p) => p.slug === args[2]), c = (other ?? s).crew.find((x) => x.id === args[3]);
  if ((args[2] !== s.slug && !other) || (args[1] !== "sync" && !c)) {
    console.error(`Error [NOT_FOUND]: no crew "${args[3]}" in "${args[2]}"`);
    process.exit(1);
  }
  if (args[1] === "run") c.running += 1;
  if (args[1] === "pause" || args[1] === "resume") c.paused = args[1] === "pause";
  if (args[1] === "sync") for (const x of s.crew) {
    let own = [];
    try { own = JSON.parse(fs.readFileSync(path.join(homeDir, ".projects", s.slug, "crew", x.id, "role.json"), "utf8")).triggers ?? []; } catch { /* nexus's own crew has none */ }
    if (own.length) Object.assign(x, { triggers: own.map((o) => o.kind), schedule: own.find((o) => o.kind === "schedule")?.expr ?? null });
  }
  if (args[1] === "sync") for (const x of s.crew) if (x.schedule && ["none", "drift"].includes(x.clockworkState)) x.clockworkState = x.nextRunAt ? "scheduled" : "disabled";
  if (args[1] === "enable" && ["none", "drift"].includes(c.clockworkState)) {
    console.error(`Error [USAGE]: the job must be synced first\nhint: nexus crew sync ${s.slug} --yes`);
    process.exit(1);
  }
  if (args[1] === "enable" || args[1] === "disable") {
    c.clockworkState = args[1] === "enable" ? "scheduled" : "disabled";
    c.nextRunAt = args[1] === "enable" ? new Date(Date.now() + 6 * 3600000).toISOString() : null;
    console.log(JSON.stringify({ project: args[2], id: c.id, clockworkState: c.clockworkState, nextRunAt: c.nextRunAt, changed: true }));
  }
  writeState(s);
  process.exit(0);
}

if (cmd === "config" && args[1] === "set") {
  const slug = args[2], key = args[3], val = args[4];
  const s = readState();
  if (slug !== s.slug) {
    console.error(`Error [NOT_FOUND]: project "${slug}" not found`);
    process.exit(1);
  }
  s.config[key] = val === "true" ? true : val === "false" ? false : val;
  writeState(s);
  console.log(JSON.stringify({ ok: true, config: s.config, contextBudget: s.contextBudget, contextProfile: contextProfile(s.config, s.kind === "chief" ? path.join(homeDir, ".projects/chief/AGENTS.md") : "") }));
  process.exit(0);
}

console.error(`Error [UNSUPPORTED]: unsupported synthetic nexus command: ${args.join(" ")}`);
process.exit(1);
