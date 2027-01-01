#!/bin/sh
# Isolated native Herdr preview for the Project Control Room (`t3-project`) using the local checkout,
# a disposable app profile + core session under $DEMO, and a 100% synthetic project fixture ("beacon-app").
# Zero network clones, zero live Herdr/config/keys mutations, zero private data, and no focus stealing.
#
#   control-room.sh up              create disposable profile, synthetic project, core & Herdr window
#                                   (PLUGINS="<mod folder> …" also adds those as panel pages, e.g. mentions and chats)
#   control-room.sh app             reopen the window over the same profile & core
#   control-room.sh sync            rsync local mods/t3-project and mods/t3-routes into the running disposable preview
#   control-room.sh do <cmd...>     run herdr-app / hc / nexus inside the disposable environment
#   control-room.sh width <px>      resize the right-hand panel (`panel`) to <px> (e.g. 360, 420, 540)
#   control-room.sh full            give the panel the whole work area, or its width back
#   control-room.sh window <w> <h> <zoom>   reopen the window at that size and zoom (e.g. 1511 942 1.2)
#   control-room.sh mode <m>        switch synthetic nexus mode: full | legacy | offline; for the Chief also degraded | empty | advice | long
#   control-room.sh ports <m>       switch the synthetic gateway behind Ports: full | empty | offline | slow | stuck
#   control-room.sh focus <who>     focus the synthetic chief | lead, whose page the panel then shows
#   control-room.sh shot <png>      capture the disposable Herdr window frame
#   control-room.sh down            stop disposable Herdr + core and delete $DEMO
set -eu

src=$(cd "$(dirname "$0")/../.." && pwd)
case $(uname -s) in Darwin) temporary=/private/tmp ;; *) temporary=/tmp ;; esac
D=${DEMO:-$temporary/herdr-control-room-qa}
H=$D/home
A=$D/app
case $D in
  *..*) echo "DEMO can't climb out with .." >&2; exit 1 ;;
  "$temporary"/?*) ;;
  *) echo "DEMO must be under $temporary" >&2; exit 1 ;;
esac
mark=$D/.herdr-control-room-qa
# Cut short: the core's socket path, which has it, may be 103 bytes at most.
session=$(basename "$D" | tr -cd 'A-Za-z0-9_-' | cut -c1-16)
[ -n "$session" ] || session=herdr-control-room-qa

HERDR_BIN=$(realpath "$(command -v herdr-app 2>/dev/null || echo /Users/iurysouza/Applications/Herdr.app/Contents/MacOS/Herdr)")
if [ -x "$HOME/.local/share/herdr-core/current/Contents/MacOS/herdr-core" ]; then
  HC_BIN=$(realpath "$HOME/.local/share/herdr-core/current/Contents/MacOS/herdr-core")
elif command -v herdr-core >/dev/null 2>&1; then
  HC_BIN=$(realpath "$(command -v herdr-core)")
else
  HC_BIN=$(realpath "$(command -v hc)")
fi
# A mise shim resolves to the mise binary itself, so ask node where it really lives.
NODE_BIN=$(node -e 'process.stdout.write(process.execPath)')
[ -x "$HERDR_BIN" ] || { echo "Herdr binary not found: $HERDR_BIN" >&2; exit 1; }
[ -x "$HC_BIN" ] || { echo "hc binary not found: $HC_BIN" >&2; exit 1; }

demo() {
  env -i HOME="$H" USER=demo LOGNAME=demo SHELL=/bin/zsh TERM=xterm-256color LANG=en_US.UTF-8 \
    PATH="$H/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin" \
    HC_SESSION="$session" \
    XDG_CONFIG_HOME="$D/xdg/config" XDG_STATE_HOME="$D/xdg/state" XDG_DATA_HOME="$D/xdg/data" \
    XDG_RUNTIME_DIR="$D/xdg/run" XDG_CACHE_HOME="$D/xdg/cache" \
    HERDR_APP_HOME="$A" HERDR_APP_NO_UPDATE=1 HERDR_APP_NO_SOUND=1 \
    HERDR_TELEMETRY=0 DO_NOT_TRACK=1 PI_SKIP_VERSION_CHECK=1 \
    CONTROL_ROOM_STATE="$D/nexus-state.json" CONTROL_ROOM_MODE="$D/nexus-mode" \
    "$@"
}

mine() {
  demo_id=$(demo hc server status --json 2>/dev/null | jq -r '.core.id // empty')
  live_id=$(hc server status --json 2>/dev/null | jq -r '.core.id // empty')
  [ -n "$demo_id" ] && [ "$demo_id" != "$live_id" ]
}

ours() {
  [ -f "$D/app.pid" ] && ps eww -o command= -p "$(cat "$D/app.pid")" 2>/dev/null | grep -qF "HERDR_APP_HOME=$A "
}

frontmost_app() {
  swift -e 'import AppKit; let a = NSWorkspace.shared.frontmostApplication; print("\(a?.localizedName ?? "?")|\(a?.processIdentifier ?? 0)")' 2>/dev/null || echo "unknown|0"
}

seed_fixture() {
  repo="$H/code/beacon-app"
  pdir="$H/.projects/beacon-app"
  mkdir -p "$repo/src" "$pdir/artifacts/handoffs" "$pdir/artifacts/reports" "$pdir/artifacts/scratch" "$pdir/links"
  printf '[user]\n\tname = Avery Chen\n\temail = avery@example.com\n[init]\n\tdefaultBranch = main\n' > "$H/.gitconfig"

  (
    cd "$repo"
    git init -q
    printf '# Beacon Mobile\n\nSynthetic preview repository for Control Room UI QA.\n' > README.md
    printf 'export const CACHE_TTL_MS = 30000;\n' > src/cache.js
    demo git add README.md src/cache.js
    demo git commit -q -m "chore: seed synthetic beacon-app workspace"
  )

  cat > "$pdir/ONBOARDING.md" <<'EOF'
# Beacon Mobile (`beacon-app`)

Synthetic offline fixture project for native Herdr Control Room visual QA.
- Primary repo: `~/code/beacon-app`
- Zero live data, zero external credentials.
EOF

  cat > "$pdir/STATE.md" <<'EOF'
# Current State

- Offline sync queue refactor in progress (`crd_sync`).
- Token refresh TTL conflict awaiting human decision (`crd_auth`).
- Release readiness checklist drafted under `artifacts/handoffs/release-readiness.md`.
EOF

  cat > "$pdir/MEMORY.md" <<'EOF'
# Project Memory

- Keep cache TTL explicit per store; avoid implicit 5-minute defaults.
- Narrow sidebar panels must remain legible down to 360px width.
EOF

  cat > "$pdir/artifacts/handoffs/release-readiness.md" <<'EOF'
# Release Readiness Handoff

## Summary
- Offline queue replay verified on synthetic fixture tests.
- Remaining blocker: confirm auth token cache TTL policy before tagging v2.4.
EOF

  cat > "$pdir/artifacts/reports/perf-audit.md" <<'EOF'
# Performance Audit (Synthetic)

- Cold start p95 reduced from 420ms to 290ms after lazy route hydration.
- Memory footprint stable at 68 MB during 10-minute synthetic replay.
EOF

  cat > "$pdir/artifacts/reports/narrow-layout-notes.md" <<'EOF'
# Narrow Layout QA Notes

- Target panel widths: 360px (min), 420px (compact), 540px (default).
EOF

  cat > "$pdir/artifacts/scratch/draft-metrics.md" <<'EOF'
# Scratch Metrics

Raw timing samples from synthetic benchmark run.
EOF

  cat > "$pdir/links/architecture-guide.md" <<'EOF'
# Architecture Guide

Synthetic linked reference document.
EOF

  mkdir -p "$pdir/crew/reviewer" "$pdir/crew/project-janitor" "$pdir/crew/memory-consolidator"
  cat > "$pdir/crew/reviewer/ROLE.md" <<'EOF'
Review one change at a time, **read-only**, and end with a verdict.

## What to look for

1. State that can disagree with itself, and races around it.
2. Public API that grew without a caller.
3. Tests that pass with the fix taken out.

## How to report

- One finding per line: file, what breaks, how to see it.
- `approve`, `changes` or `reject`, never "looks good".
EOF
  cat > "$pdir/crew/reviewer/MEMORY.md" <<'EOF'
- Replay tests seed their jitter PRNG: `RetrySchedule(seed = 42)`.
- Cache TTLs are explicit per store. Flag any default over **30s**.
- The auth middleware has no refresh deduplication yet (`crd_auth`).
EOF
  printf 'Keep the docs true and the tests worth running.\n\n- Fix what drifted, on a branch.\n- Never touch release files.\n' > "$pdir/crew/project-janitor/ROLE.md"
  printf -- '- `README.md` install steps were checked against v2.4.\n' > "$pdir/crew/project-janitor/MEMORY.md"
  printf 'Fold what finished work taught into the project memory.\n' > "$pdir/crew/memory-consolidator/ROLE.md"

  printf '{\n  "schemaVersion": 1,\n  "id": "reviewer",\n  "title": "Reviewer",\n  "writes": "none",\n  "triggers": [{ "kind": "lead" }],\n  "model": "claude-code/claude-opus-5-6:high"\n}\n' > "$pdir/crew/reviewer/role.json"
  printf '{\n  "schemaVersion": 1,\n  "id": "project-janitor",\n  "title": "Project janitor",\n  "writes": "branch",\n  "triggers": [{ "kind": "schedule", "expr": "0 22 * * *" }],\n  "model": "claude-code/claude-opus-5-6:high"\n}\n' > "$pdir/crew/project-janitor/role.json"

  front="$H/.projects/_journal/front-page"
  mkdir -p "$front"
  for day in 2026-12-27 2026-12-28; do
    printf -- '---\ndate: %s\n---\n\n# Front Page\n\n**Offline sync replays without losing an event**\n\nThe retry queue now backs off and replays in order.\n' "$day" > "$front/$day.md"
    printf '<!doctype html><title>Front Page %s</title><style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui;max-width:40em;margin:3em auto;padding:0 1em}</style><h1>Front Page</h1><h2>Offline sync replays without losing an event</h2><p>The retry queue now backs off and replays in order.</p>\n' "$day" > "$front/$day.html"
  done

  mkdir -p "$H/.projects/chief"
  cp "$pdir/MEMORY.md" "$pdir/STATE.md" "$pdir/ONBOARDING.md" "$H/.projects/chief/"
  cp -R "$pdir/artifacts" "$H/.projects/chief/"
  printf '# Chief\n\nRoute each request to the Lead of its project.\n' > "$H/.projects/chief/AGENTS.md"

  echo "full" > "$D/nexus-mode"
}

write_nexus_state() {
  lead_t=$1
  worker_t=$2
  blocked_t=$3
  crew_t=$4
  "$NODE_BIN" - "$D/nexus-state.json" "$H" "$lead_t" "$worker_t" "$blocked_t" "$crew_t" "$5" <<'NODE'
const fs = require("node:fs");
const path = require("node:path");
const [outPath, homeDir, leadT, workerT, blockedT, crewT, chiefT] = process.argv.slice(2);
const now = Date.now();
const minsAgo = (m) => new Date(now - m * 60000).toISOString();
const pdir = path.join(homeDir, ".projects", "beacon-app");

const state = {
  slug: "beacon-app",
  name: "Beacon Mobile",
  spaceName: "Beacon Mobile",
  leadTerminal: leadT,
  liveWorkers: [
    { terminal: workerT, name: "sync-queue", status: "working", card: "crd_sync" },
    { terminal: blockedT, name: "auth-ttl-check", status: "blocked", card: "crd_auth" },
  ],
  nextTerm: 80,
  nextTask: 10,
  config: {
    "lead.model": "agy/gemini-4-neon",
    "workerDefaults.model": "agy/gemini-4-neon",
    "herdr.workerMode": "tab",
    "herdr.defaultWorktree": true,
    "herdr.spaceName": "Beacon Mobile",
    "policy.blockedModels": [],
  },
  links: [
    { label: "architecture-guide", target: path.join(pdir, "links/architecture-guide.md"), load: "inline", bytes: 420 },
  ],
  contextBudget: {
    limitBytes: 16384,
    totalBytes: 12080,
    truncated: false,
    topSection: "contract",
    warnings: [],
    sections: {
      contract: 4200,
      openWork: 1680,
      onboarding: 2480,
      state: 1120,
      memory: 1840,
      inlineLinks: 420,
      artifacts: 340,
    },
    links: [
      { label: "architecture-guide", target: path.join(pdir, "links/architecture-guide.md"), load: "inline", inlined: true, bytes: 420 },
    ],
  },
  board: {
    available: true,
    boardUrl: "http://127.0.0.1:61726/#board&project=prj_beacon",
    counts: { in_review: 1, in_progress: 1, todo: 1 },
    staleCount: 1,
    uncardedWorkers: 0,
    cards: [
      {
        id: "crd_auth",
        title: "Resolve auth token refresh TTL policy conflict",
        column: "in_review",
        stale: true,
        you: "Choose 30s strict refresh vs 5m sliding cache TTL",
        say: "Worker flagged conflicting guidance between MEMORY.md and auth middleware",
        heardAt: minsAgo(95),
        threadId: "thr_auth_ttl",
        workers: [{ terminal: blockedT, name: "auth-ttl-check", status: "blocked" }],
        artifacts: ["artifacts/reports/perf-audit.md"],
      },
      {
        id: "crd_sync",
        title: "Offline sync queue retry backoff & telemetry",
        column: "in_progress",
        say: "Implementing jittered exponential backoff and replay assertions",
        heardAt: minsAgo(6),
        workers: [{ terminal: workerT, name: "sync-queue", status: "working" }],
        artifacts: ["artifacts/handoffs/release-readiness.md", "artifacts/reports/narrow-layout-notes.md"],
      },
      {
        id: "crd_metrics",
        title: "Export cold-start histogram to local telemetry CSV",
        column: "todo",
        say: "Queued after offline sync replay lands",
        heardAt: minsAgo(180),
        workers: [],
        artifacts: [],
      },
    ],
  },
  agents: [
    {
      taskId: "tsk_lead_01",
      title: "Beacon Mobile Lead — Release v2.4 coordination",
      role: "lead",
      status: "running",
      cardId: "crd_sync",
      cardTitle: "Offline sync queue retry backoff & telemetry",
      sessionId: "ses_lead_01",
      harness: "pi",
      model: "agy/gemini-4-neon",
      terminal: leadT,
      startedAt: minsAgo(140),
      brief: "Coordinate **v2.4** offline sync replay, auth TTL decision, and release readiness handoff.\n\n## Streams\n1. Sync queue: bounded backoff in `SyncQueue.kt`.\n   - **Blocker:** replay must stay idempotent by event UUID.\n2. Auth TTL audit, see [the handoff](artifacts/handoffs/release-readiness.md).\n\n> Ask before changing the TTL default.\n\n```kotlin\nval delay = min(base * 2.0.pow(n), cap)\n```",
      report: "Coordinated 3 worker streams across sync queue, auth TTL audit, and cold-start perf profiling.\n\nCurrent focus: awaiting human sign-off on auth token TTL conflict (crd_auth) while sync-queue finishes replay tests.",
      artifacts: ["artifacts/handoffs/release-readiness.md"],
      learnings: [
        { kind: "decision", text: "Keep offline queue replay strictly idempotent by client event UUID." },
        { kind: "risk", text: "Auth cache TTL mismatch could cause premature logout on flaky mobile links." },
      ],
      consolidation: "pending",
      canResume: true,
    },
    {
      taskId: "tsk_w_02",
      title: "Implement jittered retry backoff in offline sync queue",
      role: "worker",
      status: "running",
      cardId: "crd_sync",
      cardTitle: "Offline sync queue retry backoff & telemetry",
      sessionId: "ses_w_02",
      harness: "pi",
      model: "agy/gemini-4-neon",
      terminal: workerT,
      parentTaskId: "tsk_lead_01",
      delegatedBy: "tsk_lead_01",
      startedAt: minsAgo(24),
      brief: "Add bounded exponential backoff with deterministic jitter seed for offline queue replay tests.",
      report: "Added retry scheduler with 250ms base, 8s cap, and deterministic PRNG seed in test mode.\n\nAll 18 synthetic queue replay tests pass locally.",
      artifacts: ["artifacts/handoffs/release-readiness.md", "artifacts/reports/narrow-layout-notes.md"],
      learnings: [
        { kind: "learned", text: "Deterministic jitter seed cuts replay test flakiness from 12% to 0%." },
        { kind: "followup", text: "Add metrics hook for dropped dead-letter batches after 5 retries." },
      ],
      consolidation: "pending",
      canResume: true,
    },
    {
      taskId: "tsk_w_03",
      title: "Audit auth token refresh TTL conflict across stores",
      role: "worker",
      status: "blocked",
      cardId: "crd_auth",
      cardTitle: "Resolve auth token refresh TTL policy conflict",
      sessionId: "ses_w_03",
      harness: "pi",
      model: "agy/gemini-4-neon",
      terminal: blockedT,
      parentTaskId: "tsk_lead_01",
      delegatedBy: "tsk_lead_01",
      startedAt: minsAgo(62),
      brief: "Verify whether token refresh cache should stay at 30s strict or adopt 5m sliding TTL.",
      report: "Found contradictory rules: MEMORY.md mandates explicit 30s TTL, while auth middleware still sets a 300s sliding window.\n\nBlocked pending human product decision in Plannotator thread thr_auth_ttl.",
      artifacts: ["artifacts/reports/perf-audit.md"],
      learnings: [
        { kind: "conflict", text: "Auth middleware uses 300s sliding TTL, contradicting MEMORY.md 30s strict rule." },
        { kind: "risk", text: "Switching to 30s without refresh deduplication doubles auth requests on resume." },
      ],
      consolidation: "pending",
      canResume: true,
    },
    {
      taskId: "tsk_c_01", title: "reviewer-sync-queue", role: "crew", crew: "reviewer", crewTarget: "sync-queue", crewTrigger: "lead", crewRun: "crun_01",
      status: "running", cardId: "crd_sync", cardTitle: "Offline sync queue retry backoff & telemetry", harness: "pi", model: "claude-code/claude-opus-5-6",
      terminal: crewT, parentTaskId: "tsk_w_02", startedAt: minsAgo(5), brief: "Review the retry scheduler before it merges.", report: "", artifacts: [], learnings: [],
    },
    {
      taskId: "tsk_c_02", title: "reviewer-auth-ttl", role: "crew", crew: "reviewer", crewTarget: "auth-ttl", crewTrigger: "lead", crewRun: "crun_02", verdict: "changes", outcome: "findings",
      status: "done", cardId: "crd_auth", cardTitle: "Resolve auth token refresh TTL policy conflict", harness: "pi", model: "claude-code/claude-opus-5-6",
      terminal: "t44", parentTaskId: "tsk_w_03", startedAt: minsAgo(58), finishedAt: minsAgo(50), brief: "Review the TTL audit.", report: "Two findings on refresh deduplication.", artifacts: [], learnings: [],
    },
    {
      taskId: "tsk_c_03", title: "Project janitor", role: "crew", crew: "project-janitor", crewTrigger: "schedule", crewRun: "crun_03", outcome: "violated",
      status: "failed", harness: "pi", model: "claude-code/claude-opus-5-6", terminal: "t45", startedAt: minsAgo(1500), finishedAt: minsAgo(1490), brief: "Daily housekeeping.", report: "Edited a file outside its paths.", artifacts: [], learnings: [],
    },
    {
      taskId: "tsk_w_04",
      title: "Profile cold-start SQLite pragma tuning on low-end device",
      role: "worker",
      status: "failed",
      cardId: "crd_sync",
      cardTitle: "Offline sync queue retry backoff & telemetry",
      sessionId: "ses_expired_04",
      harness: "claude",
      model: "claude-sonnet-5-5",
      terminal: "t41",
      parentTaskId: "tsk_lead_01",
      delegatedBy: "tsk_lead_01",
      startedAt: minsAgo(210),
      finishedAt: minsAgo(175),
      brief: "Benchmark WAL checkpoint interval during cold start.",
      report: "Benchmark harness exited non-zero on synthetic WAL lock contention test.\n\nPreserved trace notes in artifacts/reports/perf-audit.md.",
      artifacts: ["artifacts/reports/perf-audit.md"],
      learnings: [
        { kind: "failed", text: "Aggressive WAL autocheckpoint=100 caused write stalls during burst sync." },
      ],
      consolidation: "processed",
      canResume: false,
    },
    {
      taskId: "tsk_w_05",
      title: "Draft v2.4 release readiness checklist",
      role: "worker",
      status: "done",
      cardId: "crd_sync",
      cardTitle: "Offline sync queue retry backoff & telemetry",
      sessionId: "",
      harness: "pi",
      model: "agy/gemini-4-neon",
      terminal: "t38",
      parentTaskId: "tsk_lead_01",
      delegatedBy: "tsk_lead_01",
      startedAt: minsAgo(310),
      finishedAt: minsAgo(280),
      brief: "Compile synthetic checklist covering offline replay, migration safety, and rollback steps.",
      report: "Wrote concise release readiness checklist to artifacts/handoffs/release-readiness.md.",
      artifacts: ["artifacts/handoffs/release-readiness.md"],
      learnings: [
        { kind: "learned", text: "Separating migration dry-run from rollout gate keeps release checks under 90s." },
      ],
      consolidation: "processed",
      canResume: false,
    },
    {
      taskId: "tsk_w_06",
      title: "Measure lazy route hydration memory delta",
      role: "worker",
      status: "done",
      cardId: "crd_metrics",
      cardTitle: "Export cold-start histogram to local telemetry CSV",
      sessionId: "ses_w_06",
      harness: "pi",
      model: "agy/gemini-4-neon",
      terminal: "t32",
      parentTaskId: "tsk_lead_01",
      delegatedBy: "tsk_lead_01",
      startedAt: minsAgo(420),
      finishedAt: minsAgo(390),
      brief: "Capture p95 startup and heap snapshot before/after lazy hydration.",
      report: "Confirmed 130ms p95 cold-start win and flat 68 MB heap across synthetic replay.",
      artifacts: ["artifacts/reports/perf-audit.md"],
      learnings: [
        { kind: "learned", text: "Lazy route hydration saves 130ms at p95 with zero steady-state memory regression." },
      ],
      consolidation: "processed",
      canResume: true,
    },
  ],
  crew: [
    { id: "reviewer", title: "Reviewer", writes: "none", triggers: ["lead"], schedule: null, clockworkState: "none", nextRunAt: null, model: "claude-code/claude-opus-5-6:high", memoryBytes: 1434, memoryMaxBytes: 4096,
      paused: false, pausedUntil: null, noopStreak: 0, failStreak: 0, running: 1, lastRun: { runId: "crun_02", target: "auth-ttl", at: minsAgo(50), outcome: "findings", verdict: "changes" } },
    { id: "project-janitor", title: "Project janitor", writes: "branch", triggers: ["schedule"], schedule: "0 22 * * *", clockworkState: "disabled", nextRunAt: null, model: "claude-code/claude-opus-5-6:high", memoryBytes: 3900, memoryMaxBytes: 4096,
      paused: false, pausedUntil: null, noopStreak: 0, failStreak: 1, running: 0, lastRun: { runId: "crun_03", target: "", at: minsAgo(1490), outcome: "violated", verdict: null } },
    { id: "docs-gardener", title: "Docs gardener", writes: "branch", triggers: ["schedule", "lead"], schedule: "every 6h", clockworkState: "enabled", nextRunAt: minsAgo(-130), model: "agy/gemini-4-neon:high", memoryBytes: 620, memoryMaxBytes: 4096,
      paused: false, pausedUntil: null, noopStreak: 2, failStreak: 0, running: 0, lastRun: { runId: "crun_04", target: "", at: minsAgo(230), outcome: "noop", verdict: null } },
    { id: "memory-consolidator", title: "Memory consolidator", writes: "none", triggers: ["event"], schedule: null, clockworkState: "none", nextRunAt: null, model: "agy/gemini-4-neon", memoryBytes: 0, memoryMaxBytes: 4096,
      paused: false, pausedUntil: null, noopStreak: 0, failStreak: 0, running: 0, lastRun: { runId: "crun_05", target: "", at: minsAgo(14), outcome: "changes", verdict: null } },
  ],
  reminders: [
    { id: "rem--beacon-app--7c01de", kind: "oneshot", status: "active", schedule: "", nextRunAt: minsAgo(-25), expiresAt: null, terminal: workerT, terminalAlive: true, project: "beacon-app", onDead: "cancel", watchTerminal: null, message: "Check that the retry tests stay green on main" },
    { id: "rem--harbor-web--e2b940", kind: "routine", status: "active", schedule: "every 1h", nextRunAt: minsAgo(-40), expiresAt: minsAgo(-300), terminal: leadT, terminalAlive: true, project: "harbor-web", onDead: "cancel", watchTerminal: null, message: "Poll the staging deploy; cancel this once it is healthy" },
  ],
  // The other projects, for All projects: only their crew is ever asked for.
  otherProjects: [
    { slug: "chief-bridge", name: "Shepherd", crew: [
      { id: "composite-press", title: "Composite Press", writes: "none", triggers: ["schedule", "lead"], schedule: "45 6 * * *", clockworkState: "scheduled", nextRunAt: minsAgo(-700), model: "claude-code/claude-opus-5-6:medium", memoryBytes: 25, memoryMaxBytes: 4096,
        paused: false, pausedUntil: null, noopStreak: 0, failStreak: 0, running: 0, lastRun: { runId: "crun_21", target: "", at: minsAgo(320), outcome: "findings", verdict: "" } }] },
    { slug: "harbor-web", name: "Harbor Web", crew: [
      { id: "daily-press", title: "Daily Press", writes: "none", triggers: ["schedule", "lead"], schedule: "15 6 * * *", clockworkState: "disabled", nextRunAt: null, model: "claude-code/claude-opus-5-6:medium", memoryBytes: 25, memoryMaxBytes: 4096,
        paused: false, pausedUntil: null, noopStreak: 0, failStreak: 0, running: 0, lastRun: null }] },
  ],
  log: [
    [5, "crew", "beacon-app", "reviewer", "running", "", 0, "", "crun_01"],
    [50, "crew", "beacon-app", "reviewer", "ok", "The auth cache still has a 300s sliding TTL. Two findings, one must-fix.", 412000, `${homeDir}/.projects/beacon-app/artifacts/reports/perf-audit.md`, "crun_02"],
    [95, "reminder", "beacon-app", "rem--beacon-app--4f21ac", "fired", "Check that the release build is green", 0, "", ""],
    [180, "task", "", "nightly-backup", "ok", "", 38000, "", "r_31"],
    [230, "crew", "beacon-app", "docs-gardener", "skipped", "unchanged_head: all 1 tracked repo HEADs unchanged since last run", 0, "", "r_32"],
    [320, "crew", "chief-bridge", "composite-press", "ok", "Read two project reports and wrote the Front Page.", 301000, `${homeDir}/.projects/_journal/front-page/2026-12-28.html`, "crun_21"],
    [322, "press", "", "front-page", "ok", "2026-12-28: Offline sync replays without losing an event", 0, `${homeDir}/.projects/_journal/front-page/2026-12-28.html`, ""],
    [410, "reminder", "beacon-app", "rem--beacon-app--91be07", "cancelled", "Ask for the device logs again", 0, "", ""],
    [1490, "crew", "beacon-app", "project-janitor", "failed", "broke its write policy: edited CHANGELOG.md", 184000, "", "crun_03"],
    [1610, "task", "", "sync-calendar", "failed", "exit code 1", 3800, "", "r_33"],
    [1850, "crew", "beacon-app", "docs-gardener", "skipped", "max_concurrent_recurring: 2/2 recurring crew runs active", 0, "", "r_34"],
  ].map(([mins, kind, project, name, status, summary, durationMs, artifact, runId]) => ({ ts: minsAgo(mins), kind, project, name, status, summary, durationMs, artifact, runId, source: kind === "task" ? "clockwork" : "nexus" })),
  crewTemplates: [
    { id: "composite-press", title: "Composite Press", summary: "You write the Front Page: one page on yesterday across every project.", writes: "none", triggers: ["schedule", "lead"], schedule: "45 6 * * *", model: "claude-code/claude-opus-5-6:medium" },
    { id: "performance-hunt", title: "Performance hunt", summary: "Someone who knows this codebase well says there is a 10x performance win hiding in the runtime. Find it.", writes: "branch", triggers: ["schedule", "lead"], schedule: "0 10 * * 0", model: "claude-code/claude-opus-5-6:medium" },
    { id: "release-scribe", title: "Release scribe", summary: "You turn what merged since the last tag into release notes a user can follow.", writes: "none", triggers: ["lead"], schedule: null, model: "claude-code/claude-opus-5-6:medium" },
    { id: "reviewer", title: "Reviewer", summary: "You review one change and give the Lead a verdict they can act on.", writes: "none", triggers: ["lead"], schedule: null, model: "claude-code/claude-opus-5-6:medium" },
  ],
  contextEvents: [
    { id: "ctx_03", ts: minsAgo(4), scope: "crew:reviewer", path: "crew/reviewer/MEMORY.md", action: "edit", actor: { role: "crew", crew: "reviewer", target: "sync-queue" }, summary: "Noted that replay tests seed their jitter PRNG", linesAdded: 2, linesRemoved: 0 },
    { id: "ctx_02", ts: minsAgo(130), scope: "project", path: "MEMORY.md", action: "edit", actor: { role: "lead" }, summary: "Kept the 30s strict cache TTL and dropped the 5-minute default it replaced", linesAdded: 1, linesRemoved: 3 },
    { id: "ctx_01", ts: minsAgo(3000), scope: "crew:project-janitor", path: "crew/project-janitor/ROLE.md", action: "create", actor: { role: "human" }, summary: "Added the project janitor", linesAdded: 24, linesRemoved: 0 },
  ],
  memory: [
    {
      id: "mem_conflict_01",
      title: "Auth token cache TTL policy conflict",
      category: "decision",
      topic: "auth-token-ttl",
      authority: "agent",
      supersedesId: "mem_current_02",
      text: "Worker auth-ttl-check observed that the mobile auth middleware still uses a 300s sliding window TTL, contradicting the accepted 30s strict cache rule in MEMORY.md. Switching to 30s without refresh deduplication doubles auth requests on resume.",
      state: "conflict",
      reason: "Agent evidence cannot supersede human decision in MEMORY.md (mem_current_02); choose whether to keep 300s sliding or enforce 30s strict.",
      existingSummary: "MEMORY.md keeps every store's cache TTL explicit at 30s strict, a human decision.",
      incomingSummary: "Auth middleware runs a 300s sliding TTL; 30s strict without refresh deduplication doubles auth requests on resume.",
      taskId: "tsk_w_03",
      cardId: "crd_auth",
      threadUrl: "http://127.0.0.1:61726/#project=prj_beacon&thread=thr_auth_ttl",
      createdAt: minsAgo(42),
      sourceIds: ["tsk_w_03", "mem_current_02", "artifact:artifacts/reports/perf-audit.md", "session:ses_w_03#1-4"],
    },
    {
      id: "mem_conflict_02",
      title: "Offline sync queue replay keybindings drift",
      category: "project",
      topic: "sync-keybindings",
      authority: "agent",
      text: "Overlay-first close shortcuts added to repo config in commit a1b2c3d do not propagate automatically to the local runtime config because manual merge is required to preserve user overrides.",
      state: "conflict",
      reason: "flagged as conflict by backfill disposition",
      existingSummary: "Local runtime config keeps the person's own close shortcuts and has no overlay-first bindings.",
      incomingSummary: "Repo config at a1b2c3d adds overlay-first close shortcuts that need a manual merge into the runtime config.",
      taskId: "tsk_w_02",
      cardId: "crd_sync",
      createdAt: minsAgo(18),
      sourceIds: ["commit:beacon-app@HEAD", "artifact:artifacts/handoffs/release-readiness.md", "task:tsk_w_02"],
    },
    {
      id: "mem_proposed_01",
      title: "Seed retry jitter PRNG deterministically in replay tests",
      category: "implementation",
      topic: "offline-sync-tests",
      authority: "agent",
      text: "Adding a deterministic PRNG seed to RetrySchedule(baseMs=250, capMs=8000, seed=42) cut offline queue replay flakiness from 12% to 0% across all 18 synthetic replay test cases.",
      state: "proposed",
      reason: "Shadow proposal from sync-queue awaiting review before promotion to current knowledge.",
      taskId: "tsk_w_02",
      cardId: "crd_sync",
      createdAt: minsAgo(16),
      sourceIds: ["tsk_w_02", "artifact:artifacts/handoffs/release-readiness.md"],
    },
    {
      id: "mem_current_01",
      title: "Lazy route hydration saves 130ms at p95 cold start",
      category: "implementation",
      topic: "cold-start-perf",
      authority: "human",
      text: "Lazy route hydration reduces cold-start p95 from 420ms to 290ms without increasing steady-state heap (flat at 68 MB across 10-minute replay).",
      state: "current",
      taskId: "tsk_w_06",
      cardId: "crd_metrics",
      createdAt: minsAgo(360),
      sourceIds: ["tsk_w_06", "artifact:artifacts/reports/perf-audit.md"],
    },
    {
      id: "mem_current_02",
      title: "Keep cache TTL explicit per store (30s strict)",
      category: "project",
      topic: "auth-token-ttl",
      authority: "human",
      text: "Keep cache TTL explicit per store at 30s strict; avoid implicit 5-minute sliding defaults unless refresh deduplication is enabled.",
      state: "current",
      taskId: "tsk_lead_01",
      cardId: "crd_auth",
      createdAt: minsAgo(720),
      sourceIds: ["file:MEMORY.md"],
    },
    {
      id: "mem_superseded_01",
      title: "Set SQLite WAL autocheckpoint=100 on mobile startup",
      category: "implementation",
      topic: "sqlite-wal",
      authority: "agent",
      text: "Set SQLite WAL autocheckpoint=100 on mobile startup to keep WAL file sizes small.",
      state: "superseded",
      reason: "Superseded after tsk_w_04 observed write stalls during burst sync.",
      taskId: "tsk_w_04",
      cardId: "crd_sync",
      createdAt: minsAgo(170),
      sourceIds: ["tsk_w_04"],
    },
  ],
  consolidator: {
    status: "idle",
    model: "agy/gemini-4-neon",
    pending: 3,
    lastRunAt: minsAgo(14),
    summary: "Promoted lazy hydration finding; proposed deterministic jitter seed; flagged auth TTL policy conflict.",
    costUsd: 0.042,
  },
  sessions: {
    tsk_lead_01: {
      truncated: true,
      messages: [
        { role: "user", text: "Coordinate v2.4 offline sync queue, auth TTL audit, and release readiness." },
        { role: "assistant", text: "Spawned sync-queue (tsk_w_02) and auth-ttl-check (tsk_w_03). Flagged auth TTL conflict on crd_auth for human sign-off." },
      ],
    },
    tsk_w_02: {
      truncated: true,
      messages: [
        { role: "user", text: "Implement bounded exponential backoff with deterministic jitter for offline queue replay." },
        { role: "assistant", text: "Added RetrySchedule(baseMs=250, capMs=8000, seed=42) and verified 18 synthetic replay cases with zero flakes." },
        { role: "user", text: "Also document any follow-up gaps in your report." },
        { role: "assistant", text: "Recorded dead-letter metrics hook as a structured follow-up learning and updated release-readiness.md." },
      ],
    },
    tsk_w_03: {
      truncated: false,
      messages: [
        { role: "user", text: "Audit auth token refresh TTL against MEMORY.md policy." },
        { role: "assistant", text: "Auth middleware sets 300s sliding TTL while MEMORY.md mandates 30s strict. Paused for human decision on thread thr_auth_ttl." },
      ],
    },
    tsk_w_04: {
      error: "Error [SESSION_EXPIRED]: session ses_expired_04 has expired and cannot be inspected",
    },
    tsk_w_06: {
      truncated: false,
      messages: [
        { role: "user", text: "Benchmark lazy route hydration cold-start delta." },
        { role: "assistant", text: "Measured p95 drop from 420ms to 290ms across 30 cold starts; heap steady at 68 MB." },
      ],
    },
  },
};

// The Chief's own project: no tasks, no workers.
state.chief = {
  kind: "chief", slug: "chief", name: "Shepherd", leadTerminal: chiefT, liveWorkers: [], links: [], board: { available: true, counts: {}, cards: [] }, reminders: [],
  config: { "lead.model": "claude-code/claude-opus-5-6:medium", "policy.blockedModels": [] },
  contextBudget: { limitBytes: 16384, totalBytes: 6100, truncated: false, warnings: [], sections: { contract: 2100, openWork: 0, onboarding: 2480, state: 620, memory: 900, inlineLinks: 0, artifacts: 0 }, links: [] },
  agents: [], memory: [], crew: [state.otherProjects[0].crew[0]], crewTemplates: state.crewTemplates, consolidator: state.consolidator, otherProjects: [],
  contextEvents: [{ ...state.contextEvents[1], id: "ctx_c1", summary: "Kept the rule that Leads own their own Boards" }],
};
fs.writeFileSync(outPath, JSON.stringify(state, null, 2));
NODE
}

install_app() {
  gen="--exclude gpui-kit.d.ts --exclude jsconfig.json"
  for d in "$src"/mods/t3-*/ "$src"/extras/mods/*/ "$src"/scripts/demo/mods/*/; do
    rsync -a $gen "$d" "$A/mods/$(basename "$d")/"
  done
  cp "$src/shared/store.js" "$A/mods/demo-stage/"
  jq '(.. | objects | select(.id? == "work") | .children) += [{ "id": "stage", "type": "block", "size": { "px": 0 }, "content": { "mod": "demo-stage" } }]' \
    "$src/layouts/herdr-inbox.json" > "$A/layouts/herdr-inbox.json"
  for d in ${PLUGINS-}; do
    name=$(basename "$d")
    rsync -a $gen "$d/" "$A/mods/$name/"
    jq --arg m "$name" '(.. | objects | select(.id? == "panel-body") | .children) += [{ id: $m, type: "block", content: { mod: $m } }]' \
      "$A/layouts/herdr-inbox.json" > "$A/layout.next" && mv "$A/layout.next" "$A/layouts/herdr-inbox.json"
  done
  cp "$src/layouts/herdr-inbox.svg" "$A/layouts/"
  cp "$src"/extras/themes/*.json "$A/themes/"
  cp "$src/keys.json" "$A/"

  cat > "$A/settings.json" <<'EOF'
{ "appearance": "dark", "theme": { "light": "catppuccin-latte", "dark": "catppuccin-mocha" }, "font": "Geist Mono", "font_size": 12, "ui_font": "Geist", "zoom": 1.0,
  "minimum_contrast": 3, "sounds": { "enabled": false }, "updates": "off" }
EOF
  cat > "$A/shared.json" <<'EOF'
{ "frame.welcomed": "finished", "layout": "herdr-inbox" }
EOF
}

launch_app() {
  ours && { echo "disposable Herdr window is already open" >&2; return; }
  app_bundle=$(cd "$(dirname "$HERDR_BIN")/../.." && pwd)
  v=$(defaults read "$app_bundle/Contents/Info" CFBundleShortVersionString 2>/dev/null || echo "0.1.21")
  jq -n --arg v "$v" '{last_run: $v, presented: [$v]}' > "$A/update-notes.json"

  display_uuid=$(swift - <<'SWIFT'
import AppKit
var chosen = NSScreen.screens.first
for s in NSScreen.screens {
  let id = s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as! CGDirectDisplayID
  if CGDisplayIsBuiltin(id) != 0 { chosen = s; break }
}
if let s = chosen {
  let id = s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as! CGDirectDisplayID
  print(CFUUIDCreateString(nil, CGDisplayCreateUUIDFromDisplayID(id).takeRetainedValue())!)
}
SWIFT
  )
  [ -n "$display_uuid" ] || { echo "no display found" >&2; exit 1; }
  jq -n --arg d "$display_uuid" --argjson w "${1:-1440}" --argjson h "${2:-960}" '{state: "windowed", display: ($d | ascii_downcase), bounds: [0, 33, $w, $h]}' > "$A/window.json"

  before_front=$(frontmost_app)
  # Opened behind and hidden, so it takes no focus. `open` hands on the environment `demo` gives it.
  demo /usr/bin/open -n -g -j --stdout "$D/app.log" --stderr "$D/app.log" "$app_bundle"

  for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do
    demo herdr-app status >/dev/null 2>&1 && break
    sleep 0.5
  done
  demo herdr-app status >/dev/null 2>&1 || { echo "disposable Herdr failed to start; see $D/app.log" >&2; exit 1; }

  for p in $(pgrep -f 'MacOS/Herdr$'); do
    ps eww -o command= -p "$p" 2>/dev/null | grep -qF "HERDR_APP_HOME=$A " && echo "$p" > "$D/app.pid"
  done

  # Immediately hide the disposable window so it does not hold focus or cover the user's desktop;
  # `herdr-app shot` and background UIAX actions still work while hidden.
  demo herdr-app do app.hide '{}' >/dev/null 2>&1 || true

  after_front=$(frontmost_app)
  if [ "$before_front" != "$after_front" ]; then
    echo "NOTE: frontmost changed during launch ($before_front -> $after_front)" >&2
  fi
}

up() {
  [ -e "$D" ] && { echo "$D exists: run '$0 down' first" >&2; exit 1; }
  mkdir -p "$H/.local/bin" "$A/mods" "$A/layouts" "$A/themes" "$D/bin" \
    "$D/xdg/config" "$D/xdg/state" "$D/xdg/data" "$D/xdg/run" "$D/xdg/cache"
  touch "$mark"

  ln -s "$HERDR_BIN" "$H/.local/bin/herdr-app"
  ln -s "$HC_BIN" "$H/.local/bin/hc"
  ln -s "$HC_BIN" "$H/.local/bin/herdr-core"
  ln -s "$NODE_BIN" "$H/.local/bin/node"
  cat > "$H/.local/bin/nexus" <<EOF
#!/bin/sh
export CONTROL_ROOM_STATE="$D/nexus-state.json"
export CONTROL_ROOM_MODE="$D/nexus-mode"
exec "$NODE_BIN" "$src/scripts/demo/fake-nexus.cjs" "\$@"
EOF
  chmod +x "$H/.local/bin/nexus" "$src/scripts/demo/fake-nexus.cjs"
  # Ports' made-up servers: fake-gateway.cjs, whose modes `ports` switches.
  printf '#!/bin/sh\nexport GATEWAY_STATE="%s" GATEWAY_MODE="%s"\nexec "%s" "%s" "$@"\n' "$D/gateway-state.json" "$D/gateway-mode" "$NODE_BIN" "$src/scripts/demo/fake-gateway.cjs" > "$H/.local/bin/local-web-gateway"
  chmod +x "$H/.local/bin/local-web-gateway"
  for a in claude codex pi; do ln -s "$src/scripts/demo/fake-agent" "$D/bin/$a"; done
  # The real Clockwork on its own folders and with no scheduler behind it, so no job made here ever runs by itself.
  if clockwork=$(command -v clockwork); then
    printf '#!/bin/sh\nexport CLOCKWORK_HOME="%s" CLOCKWORK_JOBS_ROOT="%s" CLOCKWORK_BACKEND=none\nexec "%s" "$@"\n' "$D/clockwork" "$D/clockwork-jobs" "$(realpath "$clockwork")" > "$H/.local/bin/clockwork"
    chmod +x "$H/.local/bin/clockwork"
  fi

  seed_fixture
  # Two tasks that are no crew's. With no scheduler behind them they never run.
  if command -v clockwork >/dev/null; then
    for j in "nightly-backup|0 2 * * *|--enable" "sync-calendar|0 8 * * MON-FRI|"; do
      rest=${j#*|}
      set -- job create "${j%%|*}" --schedule "${rest%%|*}" --command true ${rest#*|}
      rev=$(demo clockwork "$@" --dry-run --json 2>/dev/null | jq -r '.revision // empty')
      [ -n "$rev" ] && demo clockwork "$@" --yes --if-revision "$rev" --json >/dev/null 2>&1 || echo "NOTE: no demo task ${j%%|*}" >&2
    done
  fi
  install_app

  demo hc server status --json >/dev/null
  mine || { echo "ERROR: isolated hc core matched live core; aborting" >&2; exit 1; }

  launch_app
  demo herdr-app do layout.switch '{"name":"herdr-inbox"}' >/dev/null

  # Create synthetic Beacon Mobile space + live Lead, running worker, and blocked worker tabs.
  repo="$H/code/beacon-app"
  r1=$(demo herdr-app do space.new "$(jq -nc --arg n "Beacon Mobile" --arg f "$repo" --arg t "Lead — v2.4" --argjson a "$(jq -nc --arg b "$D/bin/pi" '[$b, "working", "Beacon Lead"]')" '{name:$n, folder:$f, tab:$t, argv:$a}')")
  sp=$(echo "$r1" | jq -r '.space')
  lead_t=$(echo "$r1" | jq -r '.terminal')
  demo hc label "$lead_t" "project=beacon-app" "project.role=lead" "role=lead" >/dev/null

  r2=$(demo herdr-app do tab.new "$(jq -nc --arg s "$sp" --arg f "$repo" --arg t "sync-queue" --argjson a "$(jq -nc --arg b "$D/bin/pi" '[$b, "working", "Offline sync queue"]')" '{space:$s, folder:$f, name:$t, argv:$a, focus:false}')")
  worker_t=$(echo "$r2" | jq -r '.terminal')
  demo hc label "$worker_t" "project=beacon-app" "project.role=worker" "task.id=tsk_w_02" "role=worker" >/dev/null

  r3=$(demo herdr-app do tab.new "$(jq -nc --arg s "$sp" --arg f "$repo" --arg t "auth-ttl-check" --argjson a "$(jq -nc --arg b "$D/bin/pi" '[$b, "blocked", "Auth TTL conflict"]')" '{space:$s, folder:$f, name:$t, argv:$a, focus:false}')")
  blocked_t=$(echo "$r3" | jq -r '.terminal')
  demo hc label "$blocked_t" "project=beacon-app" "project.role=worker" "task.id=tsk_w_03" "role=worker" >/dev/null

  # Crew: a specialist following the sync-queue worker, and background crew at work and at rest.
  crew_tab() {
    demo herdr-app do tab.new "$(jq -nc --arg s "$sp" --arg f "$repo" --arg t "$1" --argjson a "$(jq -nc --arg b "$D/bin/pi" --arg st "$2" --arg n "$1" '[$b, $st, $n]')" '{space:$s, folder:$f, name:$t, argv:$a, focus:false}')" | jq -r '.terminal'
  }
  crew_t=$(crew_tab reviewer-sync-queue working)
  demo hc label "$crew_t" project=beacon-app project.role=crew project.crew=reviewer project.crew.target=sync-queue project.crew.trigger=lead project.crew.quiet=false project.title=reviewer-sync-queue parent.task=tsk_w_02 >/dev/null
  for c in "project-janitor working Project janitor" "docs-gardener idle Docs gardener"; do
    id=${c%% *}; rest=${c#* }; st=${rest%% *}; title=${rest#* }
    bg_t=$(crew_tab "$title" "$st")
    demo hc label "$bg_t" project=beacon-app project.role=crew "project.crew=$id" project.crew.trigger=schedule project.crew.quiet=true "project.title=$title" >/dev/null
  done

  # nexus's Chief, in a space of its own.
  mkdir -p "$H/chief"
  chief_t=$(demo herdr-app do space.new "$(jq -nc --arg f "$H/chief" --argjson a "$(jq -nc --arg b "$D/bin/pi" '[$b, "idle", "Shepherd"]')" '{name:"Shepherd", folder:$f, tab:"Shepherd", argv:$a}')" | jq -r '.terminal')
  demo hc label "$chief_t" project=chief project.role=chief project.title=Shepherd >/dev/null
  echo "$chief_t" > "$D/chief-terminal"; echo "$lead_t" > "$D/lead-terminal"

  write_nexus_state "$lead_t" "$worker_t" "$blocked_t" "$crew_t" "$chief_t"

  # Open the right-hand space panel directly on the Project Control Room surface.
  demo herdr-app do pane.focus "$(jq -nc --arg t "$lead_t" '{terminal:$t}')" >/dev/null
  demo herdr-app do t3-tabs.project '{}' >/dev/null || {
    demo herdr-app do layout.select '{"stack":"panel-body","child":"project"}' >/dev/null
    demo herdr-app do layout.show '{"id":"panel"}' >/dev/null
  }

  echo "up: $D (session=$session, space=$sp, lead=$lead_t, worker=$worker_t, blocked=$blocked_t)"
}

window() {
  [ $# = 3 ] || { echo "window <w> <h> <zoom>" >&2; exit 1; }
  ! ours || kill "$(cat "$D/app.pid")"
  for _ in 1 2 3 4 5 6 7 8 9 10; do ours || break; sleep 0.5; done
  jq --argjson z "$3" '.zoom = $z' "$A/settings.json" > "$A/settings.next" && mv "$A/settings.next" "$A/settings.json"
  launch_app "$1" "$2"
}

sync_mod() {
  [ -f "$mark" ] || { echo "$D wasn't made by $0 up" >&2; exit 1; }
  for m in t3-project t3-routes; do
    rsync -a --exclude gpui-kit.d.ts --exclude jsconfig.json "$src/mods/$m/" "$A/mods/$m/"
    echo "synced mods/$m -> $A/mods/$m"
  done
}

down() {
  [ -d "$D" ] || { echo "nothing at $D"; return; }
  [ -f "$mark" ] || { echo "$D wasn't made by $0 up: refusing to delete" >&2; exit 1; }
  ! ours || kill "$(cat "$D/app.pid")" 2>/dev/null || true
  if mine; then
    for t in $(demo hc ls --all --json 2>/dev/null | jq -r '.terminals[]?.address'); do
      demo hc kill "$t" >/dev/null 2>&1 || true
      demo hc rm "$t" >/dev/null 2>&1 || true
    done
    demo hc server stop >/dev/null 2>&1 || true
  fi
  sleep 1
  rm -rf "$D"
  echo "down: $D removed"
}

case ${1-} in
  up) up ;;
  app) launch_app ;;
  sync) sync_mod ;;
  down) down ;;
  width)
    shift
    demo herdr-app do layout.resize "$(jq -nc --argjson px "$1" '{id:"panel", px:$px}')" >/dev/null
    ;;
  full) demo herdr-app do t3-tabs.panel-wide '{}' >/dev/null ;;
  window) shift; window "$@" ;;
  mode)
    shift
    echo "$1" > "$D/nexus-mode"
    ;;
  ports) echo "${2:?full, empty, offline, slow or stuck}" > "$D/gateway-mode" ;;
  focus)
    demo herdr-app do pane.focus "$(jq -nc --arg t "$(cat "$D/${2:?chief or lead}-terminal")" '{terminal:$t}')" >/dev/null
    ;;
  shot)
    shift
    demo herdr-app shot "$1"
    ;;
  do)
    shift
    demo "$@"
    ;;
  *)
    sed -n '2,18p' "$0" >&2
    exit 1
    ;;
esac
