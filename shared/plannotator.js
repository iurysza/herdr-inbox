// Plannotator Inbox thread links per agent session (local and remote machines, memory only).
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Popover } from "gpui-base";
import { checking, exec, hc, machines, notify, settings, window } from "herdr";
import { button, radiusOf } from "./button.js";
import { stop, within } from "./focus.js";
import { menuJump, openLit } from "./list.js";
import { menuRow, menuHint, menuRule } from "./menu-row.js";
import { MOTION } from "./motion.js";
import { glow, tip } from "./tip.js";

const PLANNOTATOR_FRESH = 30_000, PLANNOTATOR_TIMEOUT = 6_000, PLANNOTATOR_PID_RETRY = 60_000;
const PLANNOTATOR_MENU_W = 240, PLANNOTATOR_MENU_MARGIN = 5;
const PLANNOTATOR_ATTENTION = new Set(["stopped", "holding", "waiting"]);
const PLANNOTATOR_SESSION_LABELS = ["agy.session", "antigravity.session", "plannotator.session", "claude.session", "codex.session", "pi.session"];

// Runs on local or remote machine through sh; never prints the inbox Bearer token.
const PLANNOTATOR_PROBE = `
const fs = require("node:fs"), path = require("node:path"), os = require("node:os"), cp = require("node:child_process");
const dataDir = process.env.PLANNOTATOR_DATA_DIR || path.join(os.homedir(), ".plannotator");
const inboxFile = path.join(dataDir, "inbox", "inbox.json");
let cfg = null;
try { cfg = JSON.parse(fs.readFileSync(inboxFile, "utf8")); } catch {}
const base = cfg && typeof cfg.url === "string" ? cfg.url.replace(/\\/+$/, "") : "";
if (!base) { console.log(JSON.stringify({ ok: false })); process.exit(0); }
const headers = cfg.token ? { Authorization: "Bearer " + cfg.token } : {};
const slim = (t) => ({
  thread_id: t.thread_id,
  project_id: t.project_id || (t.project && t.project.id) || null,
  thread_name: t.thread_name,
  subject: t.subject,
  section: t.section,
  questions: t.questions ? { open: Number(t.questions.open) || 0 } : null,
  unread: Boolean(t.unread),
  session_ended: Boolean(t.session_ended),
  last_at: t.last_at || null,
  created_at: t.created_at || null,
  author: t.author && t.author.session ? { session: t.author.session } : null,
  addressee: t.addressee && t.addressee.session ? { session: t.addressee.session } : null,
  participants: Array.isArray(t.participants) ? t.participants.filter((p) => p && p.session).map((p) => ({ session: p.session })) : [],
});
const slimAgent = (a) => ({
  session: typeof a.session === "string" ? a.session.trim() : null,
  live: Boolean(a.live),
  state: typeof a.state === "string" ? a.state : null,
  continues: Array.isArray(a.continues) ? a.continues.filter((s) => typeof s === "string" && s.trim()).map((s) => s.trim()) : [],
  launch_thread: a.launch && typeof a.launch.thread_id === "string" && a.launch.thread_id.trim() ? a.launch.thread_id.trim() : null,
});
const getJson = async (url) => {
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(3500) });
    return res.ok ? await res.json() : null;
  } catch { return null; }
};
(async () => {
  const [act, arc, crd, prj] = await Promise.all([
    getJson(base + "/api/inbox/threads"),
    getJson(base + "/api/inbox/threads/archived?limit=100"),
    getJson(base + "/api/inbox/cards"),
    getJson(base + "/api/inbox/projects"),
  ]);
  if (!act && !arc) { console.log(JSON.stringify({ ok: false })); return; }
  const agents = act && Array.isArray(act.agents)
    ? act.agents.flatMap((g) => (Array.isArray(g && g.agents) ? g.agents : (g && typeof g.session === "string" ? [g] : [])))
        .filter((a) => a && typeof a.session === "string" && a.session.trim())
        .map(slimAgent)
    : null;
  const active = act && Array.isArray(act.sections)
    ? { sections: act.sections.map((s) => ({ id: s.id, threads: Array.isArray(s.threads) ? s.threads.map(slim) : [] })), ...(agents ? { agents } : {}) }
    : (act && Array.isArray(act.threads) ? { threads: act.threads.map(slim), ...(agents ? { agents } : {}) } : null);
  const archived = arc && Array.isArray(arc.threads) ? { threads: arc.threads.map(slim) } : null;
  const cardProjects = {}, cardInfo = {};
  for (const c of crd && Array.isArray(crd.cards) ? crd.cards : []) {
    if (c && typeof c.id === "string" && typeof c.project_id === "string" && c.project_id) cardProjects[c.id] = c.project_id;
    if (c && typeof c.id === "string") cardInfo[c.id] = { title: typeof c.title === "string" ? c.title : "", column: typeof c.column === "string" ? c.column : "", you: typeof c.you === "string" ? c.you : "" };
  }
  const slimProject = (p) => ({ id: p.id, name: typeof p.name === "string" ? p.name : "", root: typeof p.root === "string" ? p.root : "" });
  const projects = (prj && Array.isArray(prj.projects) ? prj.projects : [])
    .filter((p) => p && typeof p.id === "string" && p.id)
    .map((p) => ({ ...slimProject(p), combined: Array.isArray(p.combined) ? p.combined.filter((c) => c && typeof c.id === "string" && c.id).map(slimProject) : [] }));
  const presenceDir = path.join(process.env.GEMINI_HOME || path.join(os.homedir(), ".gemini"), "antigravity-cli", "presence");
  let lsof = "";
  let hasLocks = false;
  if (fs.existsSync(presenceDir)) {
    try { hasLocks = fs.readdirSync(presenceDir).some((n) => n.endsWith(".lock")); } catch {}
    if (hasLocks) {
      const r = cp.spawnSync("lsof", ["-Fpn", "+d", presenceDir], { encoding: "utf8", timeout: 1500 });
      if (r.stdout) lsof = r.stdout;
    }
  }
  const piDir = path.join(dataDir, "inbox", "pi-sessions");
  let piNames = [];
  if (fs.existsSync(piDir)) {
    try { piNames = fs.readdirSync(piDir); } catch {}
  }
  const claudeDir = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "sessions");
  let claudeNames = [];
  if (fs.existsSync(claudeDir)) {
    try { claudeNames = fs.readdirSync(claudeDir); } catch {}
  }
  let ps = "";
  const piPids = {};
  const claudePids = {};
  if (lsof || piNames.length || claudeNames.length) {
    const psRes = cp.spawnSync("ps", ["-eo", "pid=,ppid="], { encoding: "utf8", timeout: 1500 });
    ps = psRes.status === 0 ? (psRes.stdout || "") : "";
    if ((piNames.length || claudeNames.length) && ps) {
      const live = new Set();
      for (const line of ps.split(/\\r?\\n/)) {
        const m = /^\\s*(\\d+)\\s+\\d+\\s*$/.exec(line);
        if (m) live.add(Number(m[1]));
      }
      for (const name of piNames) {
        const m = /^([0-9a-f-]{16,})\\.(\\d+)\\.json$/i.exec(name);
        if (m && live.has(Number(m[2]))) piPids[m[2]] = m[1];
      }
      for (const name of claudeNames) {
        const m = /^(\\d+)\\.json$/.exec(name);
        if (!m || !live.has(Number(m[1]))) continue;
        try {
          const data = JSON.parse(fs.readFileSync(path.join(claudeDir, name), "utf8"));
          const sid = data && typeof data.sessionId === "string" ? data.sessionId.trim() : "";
          if (sid) claudePids[m[1]] = sid;
        } catch {}
      }
    }
  }
  console.log(JSON.stringify({
    ok: true,
    localUrl: cfg.url || null,
    tailnetUrl: cfg.tailscale && cfg.tailscale.url ? cfg.tailscale.url : null,
    active,
    archived,
    cardProjects,
    cardInfo,
    projects,
    lsof,
    ps,
    piPids,
    claudePids,
  }));
})();
`;

export function sessionFromTerm(term) {
  const labels = term?.labels;
  if (!labels || typeof labels !== "object") return null;
  for (const key of PLANNOTATOR_SESSION_LABELS) {
    const value = labels[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  const file = labels["pi.session.file"];
  if (typeof file === "string" && file.trim()) {
    const base = file.trim().replace(/\\/g, "/").split("/").pop() ?? "";
    const uuid = /(?:_|^)([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/i.exec(base)
      ?? /(?:_|^)([0-9a-f-]{16,})\.jsonl$/i.exec(base);
    if (uuid) return uuid[1];
  }
  return null;
}

export function parsePresenceLsof(stdout) {
  const out = new Map();
  if (typeof stdout !== "string" || !stdout) return out;
  let pid = 0;
  for (const line of stdout.split(/\r?\n/)) {
    if (line.startsWith("p")) {
      const n = Number(line.slice(1));
      pid = Number.isFinite(n) && n > 0 ? n : 0;
    } else if (pid > 0 && line.startsWith("n")) {
      const m = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.lock$/i.exec(line.slice(1).trim());
      if (m) out.set(pid, m[1]);
    }
  }
  return out;
}

// Propagates each agent PID's session up to its enclosing shell PID; ambiguous shared ancestors (e.g. herdr-core) are dropped.
export function propagatePidParents(pidMap, psStdout, maxDepth = 3) {
  const parentOf = new Map();
  if (typeof psStdout === "string") {
    for (const line of psStdout.split(/\r?\n/)) {
      const m = /^\s*(\d+)\s+(\d+)\s*$/.exec(line);
      if (m) parentOf.set(Number(m[1]), Number(m[2]));
    }
  }
  const direct = new Map();
  const candidates = new Map();
  const add = (pid, session) => {
    let set = candidates.get(pid);
    if (!set) { set = new Set(); candidates.set(pid, set); }
    set.add(session);
  };
  const entries = pidMap instanceof Map ? [...pidMap.entries()] : Object.entries(pidMap ?? {}).map(([k, v]) => [Number(k), v]);
  for (const [rawPid, session] of entries) {
    const pid = Number(rawPid);
    if (!(pid > 0) || typeof session !== "string" || !session) continue;
    direct.set(pid, session);
    add(pid, session);
    let cur = parentOf.get(pid);
    for (let depth = 0; depth < maxDepth && cur && cur > 1; depth++) {
      add(cur, session);
      cur = parentOf.get(cur);
    }
  }
  /** @type {Record<string, string>} */
  const out = {};
  for (const [pid, set] of candidates) if (set.size === 1) out[String(pid)] = [...set][0];
  for (const [pid, session] of direct) out[String(pid)] = session;
  return out;
}

export function plannotatorBaseUrl(info, on = null) {
  const clean = (u) => (typeof u === "string" ? u.trim().replace(/\/+$/, "") : "") || null;
  const local = clean(info?.localUrl), tailnet = clean(info?.tailnetUrl);
  return on ? (tailnet ?? local) : (local ?? tailnet);
}

function liveAgentsIndex(rawAgents) {
  if (!Array.isArray(rawAgents)) return null;
  const flat = rawAgents.flatMap((g) => (Array.isArray(g?.agents) ? g.agents : (g && typeof g.session === "string" ? [g] : [])));
  const live = [];
  const liveSessions = new Set();
  for (const a of flat) {
    const session = typeof a?.session === "string" ? a.session.trim() : "";
    if (!session || !a.live || a.state === "ended") continue;
    liveSessions.add(session);
    live.push({
      session,
      continues: Array.isArray(a.continues) ? a.continues.filter((s) => typeof s === "string" && s.trim()).map((s) => s.trim()) : [],
      launchThread: typeof a.launch_thread === "string" && a.launch_thread.trim()
        ? a.launch_thread.trim()
        : (typeof a.launch?.thread_id === "string" && a.launch.thread_id.trim() ? a.launch.thread_id.trim() : null),
    });
  }
  const aliasToLive = new Map();
  const launchByThread = new Map();
  for (const a of live) {
    for (const prev of a.continues) {
      if (liveSessions.has(prev)) continue;
      let set = aliasToLive.get(prev);
      if (!set) { set = new Set(); aliasToLive.set(prev, set); }
      set.add(a.session);
    }
    if (a.launchThread) {
      let set = launchByThread.get(a.launchThread);
      if (!set) { set = new Set(); launchByThread.set(a.launchThread, set); }
      set.add(a.session);
    }
  }
  return { liveSessions, aliasToLive, launchByThread };
}

// A Board card a `proj spawn --card` terminal works on: its `card=<crd_id>` label, else null.
const CARD_ID = /^crd_[0-9A-Za-z]+$/;
export function cardFromTerm(term) {
  const v = term?.labels?.card;
  const id = typeof v === "string" ? v.trim() : "";
  return CARD_ID.test(id) ? id : null;
}

// Plannotator's router opens the Board on `#board` and the card on `&card=`; `&project=` lets a browser keep one tab per project.
const PROJECT_ID = /^prj_[0-9A-Za-z]+$/;
export function cardUrl(base, id, project = null) {
  const b = typeof base === "string" ? base.trim().replace(/\/+$/, "") : "";
  if (!b || !id) return null;
  const p = typeof project === "string" && PROJECT_ID.test(project.trim()) ? `&project=${encodeURIComponent(project.trim())}` : "";
  return `${b}/#board${p}&card=${encodeURIComponent(id)}`;
}

export function threadUrl(base, id, raw) {
  const project = String(raw?.project_id || raw?.project?.id || "").trim();
  const thread = `thread=${encodeURIComponent(id)}`;
  return project ? `${base}/#project=${encodeURIComponent(project)}&${thread}` : `${base}/#${thread}`;
}

// Actionable: an open question, a section that holds up work, or unread; a Done (archived) thread never is.
const isActionable = (x) => !x.archived && (x.needsAttention || x.unread);

function commonProject(threads) {
  const n = new Map();
  for (const x of threads) if (x.projectId) n.set(x.projectId, (n.get(x.projectId) ?? 0) + 1);
  let best = null;
  for (const [id, c] of n) if (!best || c > best[1]) best = [id, c];
  return best?.[0] ?? null;
}

// The Plannotator project (or combined one) by id, else the `project=<slug>` label's ~/.projects/<slug> root, else the
// deepest root holding `cwd`.
export function resolvePlannotatorProject(projects, { id = null, slug = null, cwd = null } = {}) {
  const flat = [];
  for (const p of Array.isArray(projects) ? projects : []) {
    if (!p || typeof p.id !== "string" || !p.id) continue;
    flat.push(p);
    for (const c of Array.isArray(p.combined) ? p.combined : []) if (c && typeof c.id === "string" && c.id) flat.push({ ...c, parent: p });
  }
  const pick = (p) => p ? { id: p.id, name: String(p.name || p.parent?.name || "").trim() || null } : null;
  if (id) return pick(flat.find((p) => p.id === id)) ?? { id, name: null };
  const root = (p) => typeof p.root === "string" ? p.root.replace(/\/+$/, "") : "";
  const s = typeof slug === "string" ? slug.trim() : "";
  if (s) {
    const hit = flat.find((p) => root(p).endsWith(`/.projects/${s}`));
    if (hit) return pick(hit);
  }
  const dir = typeof cwd === "string" ? cwd.replace(/\/+$/, "") : "";
  if (!dir) return null;
  let best = null;
  for (const p of flat) {
    const r = root(p);
    if (r && (dir === r || dir.startsWith(r + "/")) && (!best || r.length > root(best).length)) best = p;
  }
  return pick(best);
}

export function projectInboxUrl(base, id) {
  const b = typeof base === "string" ? base.trim().replace(/\/+$/, "") : "";
  if (!b) return null;
  return id ? `${b}/#project=${encodeURIComponent(id)}` : `${b}/`;
}

// What a row's mail mark shows: its session's actionable threads, the rest counted as done, and its project's Inbox. A
// `portal` terminal (a `proj` Lead or Chief) with no threads still gets it when Plannotator knows its project; else null.
export function inboxInfoFor({ base, sessionInfo = null, projects = [], term = null, portal = false }) {
  const b = typeof base === "string" ? base.trim().replace(/\/+$/, "") : "";
  if (!b) return null;
  const labels = term?.labels && typeof term.labels === "object" ? term.labels : {};
  const slug = typeof labels.project === "string" ? labels.project : null;
  const threads = sessionInfo?.threads ?? [];
  // Waiting threads name the project; else the terminal's own project, so a Chief whose Done threads were filed elsewhere
  // still opens its own Inbox.
  const byId = (id) => id ? resolvePlannotatorProject(projects, { id }) : null;
  const project = byId(sessionInfo?.projectId) ?? resolvePlannotatorProject(projects, { slug, cwd: term?.cwd ?? null }) ?? byId(sessionInfo?.anyProjectId);
  if (!threads.length && (!portal || !project)) return null;
  const actionable = sessionInfo?.actionable ?? threads.filter(isActionable);
  return {
    threads,
    actionable,
    doneCount: sessionInfo?.doneCount ?? threads.length - actionable.length,
    hasOpen: Boolean(sessionInfo?.hasOpen),
    openCount: sessionInfo?.openCount ?? 0,
    projectId: project?.id ?? null,
    projectName: project?.name ?? null,
    projectInboxUrl: projectInboxUrl(b, project?.id ?? null),
  };
}

export function normalizePlannotatorThreads(activePayload, archivedPayload, baseUrl) {
  const base = typeof baseUrl === "string" ? baseUrl.trim().replace(/\/+$/, "") : "";
  /** @type {Record<string, { threads: any[], actionable: any[], doneCount: number, hasOpen: boolean, openCount: number, projectId: string | null, anyProjectId: string | null }>} */
  const bySession = {};
  if (!base) return { bySession };

  const liveInfo = liveAgentsIndex(activePayload?.agents);
  const perSession = new Map();
  const ingest = (raw, sectionFallback, archived) => {
    const id = typeof raw?.thread_id === "string" ? raw.thread_id.trim() : "";
    if (!id || raw.session_ended === true) return;
    const rawSessions = new Set();
    if (typeof raw.author?.session === "string" && raw.author.session.trim()) rawSessions.add(raw.author.session.trim());
    if (typeof raw.addressee?.session === "string" && raw.addressee.session.trim()) rawSessions.add(raw.addressee.session.trim());
    if (Array.isArray(raw.participants)) {
      for (const p of raw.participants) if (typeof p?.session === "string" && p.session.trim()) rawSessions.add(p.session.trim());
    }
    const sessions = new Set();
    if (liveInfo) {
      for (const s of rawSessions) {
        if (liveInfo.liveSessions.has(s)) sessions.add(s);
        else if (liveInfo.aliasToLive.has(s)) for (const owner of liveInfo.aliasToLive.get(s)) sessions.add(owner);
      }
      if (liveInfo.launchByThread.has(id)) {
        for (const owner of liveInfo.launchByThread.get(id)) sessions.add(owner);
      }
    } else {
      for (const s of rawSessions) sessions.add(s);
    }
    if (!sessions.size) return;
    const section = String(raw.section || sectionFallback || (archived ? "archived" : ""));
    const openCount = Number(raw.questions?.open) || 0;
    const projectId = String(raw.project_id || raw.project?.id || "").trim() || null;
    const needsAttention = !archived && (openCount > 0 || PLANNOTATOR_ATTENTION.has(section));
    const item = {
      id,
      subject: String(raw.subject || raw.thread_name || "Untitled thread").trim() || "Untitled thread",
      section,
      openCount,
      needsAttention,
      unread: !archived && Boolean(raw.unread),
      archived,
      projectId,
      lastAt: Date.parse(raw.last_at || raw.created_at || "") || 0,
      url: threadUrl(base, id, raw),
    };
    for (const session of sessions) {
      let map = perSession.get(session);
      if (!map) { map = new Map(); perSession.set(session, map); }
      // Active threads take precedence over archived copies with the same id.
      if (!map.has(id) || (map.get(id).archived && !archived)) map.set(id, item);
    }
  };

  if (Array.isArray(activePayload?.sections)) {
    for (const sec of activePayload.sections) {
      for (const raw of sec?.threads ?? []) ingest(raw, sec?.id ?? "", false);
    }
  } else if (Array.isArray(activePayload?.threads)) {
    for (const raw of activePayload.threads) ingest(raw, "", false);
  }
  if (Array.isArray(archivedPayload?.threads)) {
    for (const raw of archivedPayload.threads) ingest(raw, "archived", true);
  }

  for (const [session, map] of perSession) {
    const threads = [...map.values()].sort((a, b) =>
      (Number(b.needsAttention) - Number(a.needsAttention))
      || (b.openCount - a.openCount)
      || (Number(!b.archived) - Number(!a.archived))
      || (Number(b.unread) - Number(a.unread))
      || (b.lastAt - a.lastAt)
      || a.id.localeCompare(b.id));
    const actionable = threads.filter(isActionable);
    const hasOpen = threads.some((x) => x.needsAttention);
    const openCount = threads.reduce((n, x) => n + (x.needsAttention ? Math.max(1, x.openCount) : 0), 0);
    bySession[session] = { threads, actionable, doneCount: threads.length - actionable.length, hasOpen, openCount, projectId: commonProject(actionable), anyProjectId: commonProject(threads) };
  }
  return { bySession };
}

// On macOS a Plannotator link opens in Zen Browser, else in the default browser when Zen isn't there.
export const ZEN_BUNDLE = "app.zen-browser.zen";
export async function openPlannotatorUrl(url) {
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) return false;
  if (typeof exec !== "function") return false;
  const plat = window?.()?.platform ?? "macos";
  /** @type {[string, string[]][]} */
  const tries = plat === "windows"
    ? [["cmd", ["/c", "start", "", url]]]
    : plat === "linux"
      ? [["xdg-open", [url]]]
      : [["open", ["-b", ZEN_BUNDLE, url]], ["open", [url]]];
  for (const [cmd, args] of tries) {
    const res = await exec(cmd, args).catch(() => null);
    if (res?.code === 0) return true;
  }
  if (typeof notify === "function") notify({ title: "Couldn't open Plannotator Inbox", body: url, level: "warning" });
  return false;
}

function plannotatorAge(ms, now) {
  if (!ms) return "";
  const m = Math.max(0, Math.floor((now - ms) / 60_000));
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

function plannotatorNeedsPid(term) {
  if (!term || term.state !== "live" || term.pid != null) return false;
  const key = String(term.program?.key ?? "").toLowerCase();
  const app = String(term.report?.app ?? "").toLowerCase();
  const name = String(term.program?.name ?? "").toLowerCase();
  return key === "antigravity" || app === "antigravity" || name.includes("antigravity") || /\bagy\b/.test(name)
    || key === "pi" || app === "pi"
    || key === "claude" || app === "claude" || name.includes("claude");
}

function plannotatorStore() {
  if (globalThis.t3Plannotator?.version === 3) return globalThis.t3Plannotator;
  const store = { version: 3, machines: new Map(), pids: new Map(), lanes: new Set(), pidLanes: new Set() };
  globalThis.t3Plannotator = store;
  return store;
}

// Memory-only per-machine Plannotator cache shared within this mod runtime.
export function plannotatorTracker() {
  const store = plannotatorStore();
  let wanted = new Set(), wantedPids = new Set(), timer = null, closed = false;

  const machineKey = (on) => on ?? "";
  const dueMachine = (on) => {
    const key = machineKey(on);
    if (!wanted.has(key) || store.lanes.has(key)) return false;
    const entry = store.machines.get(key);
    return !entry || entry.until <= Date.now();
  };
  const duePid = (address) => {
    if (!wantedPids.has(address) || store.pidLanes.has(address)) return false;
    const entry = store.pids.get(address);
    return !entry || (entry.retryAt != null && entry.retryAt <= Date.now());
  };

  async function probeMachine(on) {
    const res = await exec("sh", [
      "-c",
      'PATH="$HOME/.volta/bin:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"; exec node -e "$1"',
      "sh",
      PLANNOTATOR_PROBE,
    ], { on: on || null, timeout: PLANNOTATOR_TIMEOUT }).catch(() => null);
    if (!res || res.code !== 0 || !res.stdout) return null;
    let payload;
    try { payload = JSON.parse(res.stdout); } catch { return null; }
    if (!payload?.ok) return null;
    const baseUrl = plannotatorBaseUrl(payload, on || null);
    const { bySession } = normalizePlannotatorThreads(payload.active, payload.archived, baseUrl);
    const directPids = parsePresenceLsof(payload.lsof);
    for (const pidMap of [payload.piPids, payload.claudePids]) {
      if (pidMap && typeof pidMap === "object") {
        for (const [pid, session] of Object.entries(pidMap)) {
          const n = Number(pid);
          if (n > 0 && typeof session === "string" && session && !directPids.has(n)) directPids.set(n, session);
        }
      }
    }
    const pidSessions = propagatePidParents(directPids, payload.ps);
    const cardProjects = payload.cardProjects && typeof payload.cardProjects === "object" ? payload.cardProjects : {};
    const cardInfo = payload.cardInfo && typeof payload.cardInfo === "object" ? payload.cardInfo : {};
    const projects = Array.isArray(payload.projects) ? payload.projects : [];
    const sig = JSON.stringify({ baseUrl, bySession, pidSessions, cardProjects, cardInfo, projects });
    return { baseUrl, bySession, pidSessions, cardProjects, cardInfo, projects, sig };
  }

  async function probePid(address) {
    if (typeof hc !== "function") return null;
    const res = await hc(["get", address, "--json"]).catch(() => null);
    if (!res || res.code !== 0 || !res.stdout) return null;
    let data;
    try { data = JSON.parse(res.stdout); } catch { return null; }
    const pid = Number(data?.pid) || null;
    const fgPid = Number(data?.foreground?.pid) || null;
    return pid || fgPid ? { pid, fgPid } : null;
  }

  function drain(cx) {
    timer = null;
    if (closed || checking() || typeof exec !== "function") return;
    for (const key of [...wanted]) {
      if (!dueMachine(key)) continue;
      store.lanes.add(key);
      cx.spawn(async (cx) => {
        try {
          const prev = store.machines.get(key);
          const data = await probeMachine(key || null);
          if (closed) return;
          const next = {
            until: Date.now() + PLANNOTATOR_FRESH,
            baseUrl: data?.baseUrl ?? prev?.baseUrl ?? null,
            bySession: data?.bySession ?? {},
            pidSessions: data?.pidSessions ?? {},
            cardProjects: data?.cardProjects ?? prev?.cardProjects ?? {},
            cardInfo: data?.cardInfo ?? prev?.cardInfo ?? {},
            projects: data?.projects ?? prev?.projects ?? [],
            sig: data?.sig ?? "",
          };
          store.machines.set(key, next);
          if ((prev?.sig ?? "") !== next.sig) cx.notify();
        } finally {
          store.lanes.delete(key);
        }
      });
    }
    for (const address of [...wantedPids]) {
      if (!duePid(address)) continue;
      store.pidLanes.add(address);
      cx.spawn(async (cx) => {
        try {
          const found = await probePid(address);
          if (closed) return;
          if (found) {
            const prev = store.pids.get(address);
            store.pids.set(address, { ...found, retryAt: null });
            if (prev?.pid !== found.pid || prev?.fgPid !== found.fgPid) cx.notify();
          } else {
            store.pids.set(address, { pid: null, fgPid: null, retryAt: Date.now() + PLANNOTATOR_PID_RETRY });
          }
        } finally {
          store.pidLanes.delete(address);
        }
      });
    }
  }

  return {
    frame(terms = []) {
      const requests = new Set(), pidRequests = new Set();
      const termByAddress = new Map();
      const liveAddresses = new Set();
      for (const k of terms) {
        termByAddress.set(k.address, k);
        if (k.state === "live") liveAddresses.add(k.address);
      }
      let online;
      const ready = (on) => !on || (online ??= new Set(machines().filter((m) => m.layout === "ready").map((m) => m.name))).has(on);

      return {
        forAddress(address, need = true) {
          if (closed || checking() || !address || address.startsWith("pane:")) return null;
          const on = address.includes("/") ? address.slice(0, address.indexOf("/")) : null;
          if (!ready(on)) return null;
          const key = machineKey(on);
          if (need) requests.add(key);
          const k = termByAddress.get(address);
          let session = sessionFromTerm(k);
          const m = store.machines.get(key);
          if (!session) {
            const cached = store.pids.get(address);
            const pids = [k?.foreground?.pid, k?.pid, cached?.fgPid, cached?.pid].filter((n) => Number(n) > 0);
            if (!pids.length && need && plannotatorNeedsPid(k)) pidRequests.add(address);
            if (m?.pidSessions) {
              for (const pid of pids) {
                if (m.pidSessions[String(pid)]) { session = m.pidSessions[String(pid)]; break; }
              }
            }
          }
          if (!m) return null;
          const role = k?.labels?.["project.role"];
          const info = inboxInfoFor({ base: m.baseUrl, sessionInfo: session ? m.bySession?.[session] : null, projects: m.projects, term: k, portal: role === "lead" || role === "chief" });
          return info ? { session, ...info } : null;
        },
        // The Board card a terminal's `card=` label names, with its link on that machine's Plannotator; null until it's known.
        cardFor(address, need = true) {
          if (closed || checking() || !address || address.startsWith("pane:")) return null;
          const id = cardFromTerm(termByAddress.get(address));
          if (!id) return null;
          const on = address.includes("/") ? address.slice(0, address.indexOf("/")) : null;
          if (!ready(on)) return null;
          const key = machineKey(on);
          if (need) requests.add(key);
          const m = store.machines.get(key);
          const url = cardUrl(m?.baseUrl, id, m?.cardProjects?.[id]);
          const info = m?.cardInfo?.[id];
          return url ? { id, url, ...(info ? { title: info.title || "", column: info.column || "", you: info.you || "" } : {}) } : null;
        },
        flush(cx) {
          if (closed || checking() || typeof exec !== "function") return;
          wanted = requests;
          wantedPids = pidRequests;
          for (const key of [...store.machines.keys()]) if (key && !ready(key)) store.machines.delete(key);
          for (const address of [...store.pids.keys()]) if (!liveAddresses.has(address)) store.pids.delete(address);
          const needRun = [...wanted].some(dueMachine) || [...wantedPids].some(duePid);
          if (!timer && needRun) timer = cx.timer.after(0, drain);
        },
      };
    },
    tick(cx) {
      if (closed || checking() || typeof exec !== "function" || window?.()?.visible === false) return;
      if ([...wanted].some(dueMachine) || [...wantedPids].some(duePid)) drain(cx);
    },
    close() {
      closed = true;
      timer?.cancel();
      timer = null;
      wanted.clear();
      wantedPids.clear();
    },
  };
}

export function plannotatorInboxLabel(info) {
  const name = typeof info?.projectName === "string" && info.projectName.trim() ? info.projectName.trim() : "Plannotator";
  return `Open ${name} Inbox`;
}

function plannotatorTooltip(info) {
  const { actionable, doneCount } = info;
  const done = doneCount > 0 ? ` (${doneCount} done)` : "";
  if (!actionable.length) return `${plannotatorInboxLabel(info)}${done}`;
  if (actionable.length === 1) {
    const first = actionable[0];
    if (first.openCount > 0) return `Plannotator: ${first.subject} (${first.openCount} open)`;
    if (first.needsAttention) return `Plannotator: ${first.subject} (needs attention)`;
    return `Plannotator: ${first.subject} (unread)`;
  }
  const open = actionable.reduce((n, x) => n + (x.needsAttention ? Math.max(1, x.openCount) : 0), 0);
  return open ? `Plannotator: ${actionable.length} threads (${open} open)` : `Plannotator: ${actionable.length} threads`;
}

const COLUMN_LABELS = { backlog: "Backlog", todo: "To do", in_progress: "In progress", in_review: "In review", done: "Done", dropped: "Dropped" };
/** A Board column as a person says it; one we don't know yet, its id in words. */
export function boardColumnLabel(column) {
  const words = String(column ?? "").replace(/[_-]+/g, " ").trim().toLowerCase();
  return COLUMN_LABELS[words.replace(/ /g, "_")] ?? (words && words[0].toUpperCase() + words.slice(1));
}

// The Board card mark's tooltip: the card's title once Plannotator named it, under it its column and its `you` ask; else what a click does.
export function boardCardLabel(card) {
  const title = typeof card?.title === "string" ? card.title.trim() : "", column = boardColumnLabel(typeof card?.column === "string" ? card.column : "");
  const you = typeof card?.you === "string" ? card.you.trim() : "";
  return { label: title || "Open card on the board", hint: [column, you && `You: ${you}`].filter(Boolean).join(" · ") || undefined };
}

// A Board card mark: dim at rest as the mail mark, lit on hover; a click opens the card. 16 square, so rows never reflow.
export function boardCardButton(view, t, { mod, address, card, delay = 150, ghost = false, justDropped = null }) {
  if (!card?.url) return null;
  const icon = `${mod}/icons/columns-3.svg`;
  if (ghost) return h_flex().size(16).flex_none().items_center().justify_center().child(svg(icon).size(12).flex_none().text_color(t.dim));
  const id = `board-card-${address}`, { label, hint } = boardCardLabel(card);
  const el = button(t, id, { size: "tiny", surface: "row", label: "Open card on the board", icon, hot: view.hot === id || within(view, [id]) })
    .on_hover(glow(view, id))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => {
      cx.stop_propagation();
      if (justDropped?.()) return;
      view.hot = null;
      openPlannotatorUrl(card.url);
      cx.notify();
    });
  return tip(view, t, id, label, stop(view, t, id, el, radiusOf("tiny")), { delay, hint });
}

// Clean Triage: nothing actionable, the dim mail opens the project's Inbox in one click; else a popover lists only the
// actionable threads, then a hairline and the Inbox as its last row.
export function plannotatorButton(view, t, { mod, address, info, now, delay = 150, iconSize = 14, ghost = false, justDropped = null, keyContext = "PlannotatorMenu", actionName = "t3_plannotator_pick" }) {
  if (!info?.projectInboxUrl) return null;
  const lit = (info.actionable ?? []).length > 0;
  const id = `plannotator-${address}`;
  const dot = () => div().when(!ghost, (d) => d.id(`${id}-dot`)).absolute().top(0).right(0).size(5).flex_none().rounded_full().bg(t.muted);
  if (ghost) {
    return h_flex().relative().size(16).flex_none().items_center().justify_center()
      .child(svg(`${mod}/icons/mail.svg`).size(iconSize).flex_none().text_color(t.dim))
      .when(lit, (el) => el.child(dot()));
  }
  return plannotatorControl(view, t, { mod, address, info, now, delay, justDropped, keyContext, actionName, radius: radiusOf("tiny") },
    ({ label, hot, on }) => button(t, id, { size: "tiny", surface: "row", label, icon: `${mod}/icons/mail.svg`, iconSize, hot, on })
      .when(lit, (el) => el.relative().child(dot())));
}

/** `fg` (`#rrggbbaa`) laid over opaque `bg` (`#rrggbb`) as one opaque `#rrggbb`; anything else comes back as `fg`. */
export function opaqueOver(fg, bg) {
  const f = /^#([0-9a-f]{6})([0-9a-f]{2})$/i.exec(fg ?? ""), b = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(bg ?? "");
  if (!f || !b) return fg;
  const a = parseInt(f[2], 16) / 255;
  const ch = (hex, i) => parseInt(hex.slice(i, i + 2), 16);
  return "#" + [0, 2, 4].map((i) => Math.round(ch(f[1], i) * a + ch(b[1], i) * (1 - a)).toString(16).padStart(2, "0")).join("");
}

/** The Corner Stamp's colors: quiet, a ground-filled envelope in `muted`; waiting, filled `accent`; hot, `foreground`. */
// `hover` and `selected` are translucent washes over `chrome`: the ring and fill take them composited, or the Project mark
// shows through, and the waiting flap is cut in `chrome` so it keeps its contrast on every row state.
export function cornerStampColors(t, { lit, hot, ground }) {
  const base = t.chrome ?? t.background, solid = opaqueOver(ground, base), cut = base ?? solid;
  if (lit) return hot ? { fill: t.foreground, rule: t.foreground, glyph: cut } : { fill: t.accent, rule: t.accent, glyph: cut };
  return { fill: solid, rule: hot ? t.foreground : t.muted, glyph: hot ? t.foreground : t.muted };
}

// The Corner Stamp: the Inbox mark as an 11x9 envelope on a Project mark's bottom right, cut out of it by a 1.5 ring in
// `ground`, the row's own fill (rest, hover or selected): a ring can't be transparent, so the caller says which it is.
// The caller puts it in a relative 16 square; it ends 5.5 past it, so the title stands 8 off.
export function plannotatorCornerStamp(view, t, { mod, address, info, now, ground, delay = 150, ghost = false, justDropped = null, keyContext = "PlannotatorMenu", actionName = "t3_plannotator_pick" }) {
  if (!info?.projectInboxUrl) return null;
  const lit = (info.actionable ?? []).length > 0;
  const id = `plannotator-${address}`;
  const stamp = (hot) => {
    const c = cornerStampColors(t, { lit, hot, ground });
    return div().w(11).h(9).flex_none().relative().rounded(2).border_1().border_color(c.rule).bg(c.fill)
      .child(svg(`${mod}/icons/mail-flap.svg`).absolute().left(1).top(1.25).w(7).h(4).text_color(c.glyph));
  };
  const ring = () => h_flex().p(1.5).flex_none().rounded(3.5).bg(opaqueOver(ground, t.chrome ?? t.background));
  const at = (el) => div().absolute().right(-5.5).bottom(-5.5).child(el);
  if (ghost) return at(ring().child(stamp(false)));
  return at(plannotatorControl(view, t, { mod, address, info, now, delay, justDropped, keyContext, actionName, radius: 3.5 },
    ({ label, hot }) => ring().id(id).role("button").accessibility_label(label).child(stamp(hot))));
}

// What the mail mark and the Corner Stamp share: the label, one click to the Inbox when quiet, else the actionable
// popover with its keys. `face` draws the trigger, id included, for `{ label, hot, on }`.
function plannotatorControl(view, t, { mod, address, info, now, delay, justDropped, keyContext, actionName, radius }, face) {
  const actionable = info.actionable ?? [];
  const id = `plannotator-${address}`;
  const label = plannotatorTooltip(info);
  const openUrl = (url, cx) => {
    if (justDropped?.()) return;
    view.hot = null;
    view.plannotatorMenu = null;
    openPlannotatorUrl(url);
    cx.notify();
  };

  if (!actionable.length) {
    const hot = view.hot === id || within(view, [id]);
    const el = face({ label, hot, on: false })
      .on_hover(glow(view, id))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        cx.stop_propagation();
        openUrl(info.projectInboxUrl, cx);
      });
    return tip(view, t, id, label, stop(view, t, id, el, radius), { delay });
  }

  const inboxLabel = plannotatorInboxLabel(info);
  const urls = [...actionable.map((x) => x.url), info.projectInboxUrl];
  const menu = view.plannotatorMenu === address;
  const zoom = Number(settings()?.zoom) || 1;
  const hot = menu || view.hot === id || within(view, [id]);
  const trigger = face({ label, hot, on: menu })
    .on_hover(glow(view, id))
    .on_mouse_down("left", (e) => {
      view.plannotatorPress = address;
      view.plannotatorRight = e.bounds ? (e.bounds.x + e.bounds.width) / zoom : null;
    });

  const footer = menuRow(view, t, `plannotator-inbox-${address}`, {
    at: [view, "plannotatorAt", actionable.length],
    label: h_flex().min_w(0).gap(4).child(div().truncate().child(inboxLabel))
      .when(info.doneCount > 0, (el) => el.child(div().flex_none().text_color(t.dim).child(`(${info.doneCount} done)`))),
    color: t.muted,
    icon: `${mod}/icons/mail.svg`,
    trail: svg(`${mod}/icons/arrow-up-right.svg`).size(14).flex_none().text_color(t.dim),
    pick: (cx) => openUrl(info.projectInboxUrl, cx),
    also: (row) => row.accessibility_label(info.doneCount > 0 ? `${inboxLabel} (${info.doneCount} done)` : inboxLabel),
  });

  return tip(view, t, id, label, Popover.new(`plannotator-menu-${address}`)
    .anchor(view.plannotatorRight != null && view.plannotatorRight - PLANNOTATOR_MENU_W >= PLANNOTATOR_MENU_MARGIN ? "top_right" : "top_left")
    .open(menu)
    .track_focus(view.plannotatorKeys)
    .on_open_change((open, cx) => {
      if (!open && view.plannotatorMenu !== address) {
        if (view.plannotatorPress === address) { view.plannotatorPress = null; view.plannotatorRight = null; cx.notify(); }
        return;
      }
      view.plannotatorMenu = open ? address : null;
      if (!open) view.plannotatorRight = null;
      view.plannotatorAt = openLit(open && view.plannotatorPress !== address);
      view.plannotatorPress = null;
      if (open) {
        view.plannotatorShown = false;
        cx.timer.after(16, (cx) => { view.plannotatorShown = true; cx.notify(); });
        cx.bind_keys(["enter", "space"].map((keystroke) => ({ keystroke, action: actionName, context: keyContext })));
      }
      cx.notify();
    })
    .trigger(stop(view, t, id, trigger, radius))
    .when(menu, (el) => el.content(
      v_flex().id(`plannotator-panel-${address}`).min_w(220).max_w(280).mt(4).p(4).rounded(8).bg(t.popover).border_1().border_color(t.border).shadow_lg().text_size(14)
        .opacity(view.plannotatorShown === false ? 0 : 1).transition("opacity", MOTION)
        .track_focus(view.plannotatorKeys).key_context(keyContext)
        .on_action(actionName, (_e, cx) => {
          const picked = urls[view.plannotatorAt];
          if (picked) openUrl(picked, cx);
        })
        .on_key_down((e, cx) => {
          const to = menuJump(view, e, [...actionable.map((x) => x.subject), inboxLabel], view.plannotatorAt);
          if (to < 0) return;
          view.plannotatorAt = to;
          cx.stop_propagation();
          cx.notify();
        })
        .children(actionable.map((thread, i) => {
          const lead = div().size(6).flex_none().rounded_full().bg(thread.needsAttention ? t.accent : t.muted);
          const trail = thread.openCount > 0
            ? div().flex_none().text_size(12).font_medium().text_color(t.accent).child(`${thread.openCount} open`)
            : thread.needsAttention
              ? div().flex_none().text_size(12).font_medium().text_color(t.accent).child("open")
              : menuHint(t, thread.lastAt ? plannotatorAge(thread.lastAt, now) : "unread");
          return menuRow(view, t, `plannotator-pick-${i}-${address}`, {
            at: [view, "plannotatorAt", i],
            label: thread.subject,
            lead,
            trail,
            pick: (cx) => openUrl(thread.url, cx),
          });
        }))
        .child(menuRule(t))
        .child(footer),
    )), { delay, off: menu });
}
