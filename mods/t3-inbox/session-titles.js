// On-demand, memory-only session title lookup for untitled/colliding top-level agents across harnesses
// (Antigravity, Pi, Claude Code, Codex), local and remote machines. Populates globalThis.t3SessionTitles
// so every mod using shared/name.js shows the same resolved title with zero idle subprocesses.
import { checking, exec, hc, machines, window } from "herdr";
import { cleanPromptTitle, isSubAgent, isTellingTitle, needsSessionTitle } from "./name.js";

const FRESH_RESOLVED = 300_000, FRESH_MISSING = 30_000, PROBE_TIMEOUT = 6_000, PID_RETRY = 60_000;
const UUID_FLAG_RE = /(?:--conversation|--resume|--session)[=\s]+([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;
const SESSION_LABELS = ["agy.session", "antigravity.session", "claude.session", "codex.session", "plannotator.session"];

// Runs on local or remote machine through sh; read-only inspection of harness session metadata.
export const SESSION_TITLE_PROBE = `
const fs = require("node:fs"), path = require("node:path"), os = require("node:os"), cp = require("node:child_process");
let targets = [];
try { targets = JSON.parse(process.argv[1] || "[]"); } catch {}
if (!Array.isArray(targets) || !targets.length) { console.log("{}"); process.exit(0); }

const home = os.homedir();
const UUID = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

function readHead(file, maxBytes = 65536) {
  try {
    const fd = fs.openSync(file, "r");
    try {
      const buf = Buffer.allocUnsafe(maxBytes);
      const n = fs.readSync(fd, buf, 0, maxBytes, 0);
      return buf.subarray(0, n).toString("utf8");
    } finally { fs.closeSync(fd); }
  } catch { return ""; }
}

function readTail(file, maxBytes = 65536) {
  try {
    const stat = fs.statSync(file);
    const start = Math.max(0, stat.size - maxBytes);
    const fd = fs.openSync(file, "r");
    try {
      const buf = Buffer.allocUnsafe(stat.size - start);
      const n = fs.readSync(fd, buf, 0, buf.length, start);
      return buf.subarray(0, n).toString("utf8");
    } finally { fs.closeSync(fd); }
  } catch { return ""; }
}

function buildPidParents() {
  const parentOf = new Map();
  const res = cp.spawnSync("ps", ["-eo", "pid=,ppid="], { encoding: "utf8", timeout: 1500 });
  if (res.status !== 0 || !res.stdout) return parentOf;
  for (const line of res.stdout.split(/\\r?\\n/)) {
    const m = /^\\s*(\\d+)\\s+(\\d+)\\s*$/.exec(line);
    if (m) parentOf.set(Number(m[1]), Number(m[2]));
  }
  return parentOf;
}

function propagate(directMap, parentOf, maxDepth = 3) {
  const candidates = new Map();
  const add = (pid, val) => {
    let set = candidates.get(pid);
    if (!set) { set = new Set(); candidates.set(pid, set); }
    set.add(val);
  };
  for (const [pid, val] of directMap) {
    add(pid, val);
    let cur = parentOf.get(pid);
    for (let d = 0; d < maxDepth && cur && cur > 1; d++) {
      add(cur, val);
      cur = parentOf.get(cur);
    }
  }
  const out = new Map();
  for (const [pid, set] of candidates) if (set.size === 1) out.set(pid, [...set][0]);
  for (const [pid, val] of directMap) out.set(pid, val);
  return out;
}

function parseLsofMatches(stdout, re) {
  const out = new Map();
  if (!stdout) return out;
  let pid = 0;
  for (const line of stdout.split(/\\r?\\n/)) {
    if (line.startsWith("p")) {
      const n = Number(line.slice(1));
      pid = Number.isFinite(n) && n > 0 ? n : 0;
    } else if (pid > 0 && line.startsWith("n")) {
      const m = re.exec(line.slice(1).trim());
      if (m) out.set(pid, m[1]);
    }
  }
  return out;
}

let parentOf = null;
const getParents = () => (parentOf ??= buildPidParents());

function matchPid(map, t) {
  for (const raw of [t.fgPid, t.pid]) {
    const n = Number(raw);
    if (n > 0 && map.has(n)) return map.get(n);
  }
  return null;
}

function firstText(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    for (const part of content) {
      const txt = typeof part === "string" ? part : part && typeof part.text === "string" ? part.text : "";
      if (txt && !/^\\s*<system-reminder>/i.test(txt)) return txt;
    }
  }
  return "";
}

function piTitle(file) {
  if (!file || !fs.existsSync(file)) return null;
  let named = null, prompt = null;
  for (const line of readTail(file, 65536).split(/\\r?\\n/)) {
    if (!line.includes("session_info")) continue;
    try {
      const d = JSON.parse(line);
      if (d && d.type === "session_info" && typeof d.name === "string" && d.name.trim()) named = d.name.trim();
    } catch {}
  }
  if (named) return named;
  for (const line of readHead(file, 524288).split(/\\r?\\n/)) {
    if (!line) continue;
    try {
      const d = JSON.parse(line);
      if (!d) continue;
      if (d.type === "session_info" && typeof d.name === "string" && d.name.trim()) return d.name.trim();
      if (!prompt && d.type === "message" && d.message && d.message.role === "user") {
        const txt = firstText(d.message.content);
        if (txt && txt.trim()) prompt = txt.trim().slice(0, 400);
      }
    } catch {}
  }
  return prompt;
}

function claudeTitle(file) {
  if (!file || !fs.existsSync(file)) return null;
  let custom = null, prompt = null;
  for (const line of readTail(file, 65536).split(/\\r?\\n/)) {
    if (!line.includes("customTitle") && !line.includes('"summary"')) continue;
    try {
      const d = JSON.parse(line);
      if (typeof d.customTitle === "string" && d.customTitle.trim()) custom = d.customTitle.trim();
      else if (d.type === "summary" && typeof d.summary === "string" && d.summary.trim()) custom = d.summary.trim();
    } catch {}
  }
  if (custom) return custom;
  for (const line of readHead(file, 524288).split(/\\r?\\n/)) {
    if (!line) continue;
    try {
      const d = JSON.parse(line);
      if (!d) continue;
      if (typeof d.customTitle === "string" && d.customTitle.trim()) return d.customTitle.trim();
      if (d.type === "summary" && typeof d.summary === "string" && d.summary.trim()) return d.summary.trim();
      if (!prompt && d.type === "user" && !d.isSidechain && d.message) {
        const txt = firstText(d.message.content);
        if (txt && txt.trim()) prompt = txt.trim().slice(0, 400);
      }
    } catch {}
  }
  return prompt;
}

function agyForkPrompt(geminiHome, cid) {
  const file = path.join(geminiHome, "antigravity-cli", "brain", cid, ".system_generated", "logs", "transcript.jsonl");
  if (!fs.existsSync(file)) return null;
  for (const line of readHead(file, 131072).split(/\\r?\\n/)) {
    if (!line || !line.includes("USER_INPUT")) continue;
    try {
      const d = JSON.parse(line);
      if (d && d.type === "USER_INPUT" && typeof d.content === "string" && d.content.trim()) {
        // step_index > 0 means a forked conversation whose summary preview was inherited from its parent.
        if (Number(d.step_index) > 0) {
          const m = /<USER_REQUEST>([\\s\\S]*?)<\\/USER_REQUEST>/i.exec(d.content);
          return (m ? m[1] : d.content).trim().slice(0, 400);
        }
        return null;
      }
    } catch {}
  }
  return null;
}

function queryAgyDb(dbPath, ids) {
  const rows = new Map();
  if (!ids.length || !fs.existsSync(dbPath)) return rows;
  try {
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      const ph = ids.map(() => "?").join(",");
      const stmt = db.prepare("SELECT conversation_id, title, substr(preview, 1, 240) AS preview FROM conversation_summaries WHERE conversation_id IN (" + ph + ")");
      for (const r of stmt.all(...ids)) rows.set(r.conversation_id, { title: r.title || "", preview: r.preview || "" });
    } finally { db.close(); }
    return rows;
  } catch {}
  const safeIds = ids.filter((id) => UUID.test(id));
  if (!safeIds.length) return rows;
  const sql = "SELECT conversation_id, title, substr(preview, 1, 240) AS preview FROM conversation_summaries WHERE conversation_id IN (" + safeIds.map((id) => "'" + id + "'").join(",") + ");";
  const res = cp.spawnSync("sqlite3", ["-json", "file:" + dbPath + "?mode=ro", sql], { encoding: "utf8", timeout: 2000 });
  if (res.status === 0 && res.stdout) {
    try {
      for (const r of JSON.parse(res.stdout)) rows.set(r.conversation_id, { title: r.title || "", preview: r.preview || "" });
    } catch {}
  }
  return rows;
}

const out = {};
const geminiHome = process.env.GEMINI_HOME || path.join(home, ".gemini");
const agyTargets = targets.filter((t) => t.program === "antigravity" || t.program === "agy");
if (agyTargets.length) {
  let pidToCid = new Map();
  if (agyTargets.some((t) => !t.session)) {
    const presDir = path.join(geminiHome, "antigravity-cli", "presence");
    if (fs.existsSync(presDir)) {
      const r = cp.spawnSync("lsof", ["-Fpn", "+d", presDir], { encoding: "utf8", timeout: 1500 });
      if (r.stdout) pidToCid = propagate(parseLsofMatches(r.stdout, /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\\.lock$/i), getParents());
    }
  }
  const cids = new Map();
  for (const t of agyTargets) {
    const cid = t.session || matchPid(pidToCid, t);
    if (cid) cids.set(t.address, cid);
  }
  const dbRows = queryAgyDb(path.join(geminiHome, "antigravity-cli", "conversation_summaries.db"), [...new Set(cids.values())]);
  for (const [addr, cid] of cids) {
    const row = dbRows.get(cid);
    const title = row && row.title && row.title.trim();
    const picked = title || agyForkPrompt(geminiHome, cid) || (row && row.preview && row.preview.trim()) || null;
    if (picked) out[addr] = picked;
  }
}

for (const t of targets.filter((x) => x.program === "pi")) {
  const hit = piTitle(t.piFile);
  if (hit) out[t.address] = hit;
}

const codexTargets = targets.filter((t) => t.program === "codex");
if (codexTargets.length) {
  const indexFile = path.join(process.env.CODEX_HOME || path.join(home, ".codex"), "session_index.jsonl");
  const names = new Map();
  if (fs.existsSync(indexFile)) {
    for (const line of readTail(indexFile, 262144).split(/\\r?\\n/)) {
      if (!line) continue;
      try {
        const d = JSON.parse(line);
        if (d && d.id && typeof d.thread_name === "string" && d.thread_name.trim()) names.set(d.id, d.thread_name.trim());
      } catch {}
    }
  }
  let pidToCid = new Map();
  if (codexTargets.some((t) => !t.session) && names.size) {
    const sessDir = path.join(process.env.CODEX_HOME || path.join(home, ".codex"), "sessions");
    if (fs.existsSync(sessDir)) {
      const r = cp.spawnSync("lsof", ["-Fpn", "+D", sessDir], { encoding: "utf8", timeout: 1500 });
      if (r.stdout) pidToCid = propagate(parseLsofMatches(r.stdout, /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\\.jsonl$/i), getParents());
    }
  }
  for (const t of codexTargets) {
    const cid = t.session || matchPid(pidToCid, t);
    if (cid && names.has(cid)) out[t.address] = names.get(cid);
  }
}

const claudeTargets = targets.filter((t) => t.program === "claude");
if (claudeTargets.length) {
  const claudeProjects = path.join(home, ".claude", "projects");
  for (const t of claudeTargets) {
    if (!t.cwd) continue;
    const encoded = t.cwd.replace(/[^A-Za-z0-9]/g, "-");
    const dir = path.join(claudeProjects, encoded);
    if (!fs.existsSync(dir)) continue;
    let file = t.session ? path.join(dir, t.session + ".jsonl") : null;
    if ((!file || !fs.existsSync(file)) && (t.fgPid || t.pid)) {
      const r = cp.spawnSync("lsof", ["-Fpn", "+d", dir], { encoding: "utf8", timeout: 1500 });
      if (r.stdout) {
        const map = propagate(parseLsofMatches(r.stdout, /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\\.jsonl$/i), getParents());
        const cid = matchPid(map, t);
        if (cid) file = path.join(dir, cid + ".jsonl");
      }
    }
    const hit = file && claudeTitle(file);
    if (hit) out[t.address] = hit;
  }
}

console.log(JSON.stringify(out));
`;

export function sessionIdHint(agent, term) {
  const labels = term?.labels;
  if (labels && typeof labels === "object") {
    for (const key of SESSION_LABELS) {
      const v = labels[key];
      if (typeof v === "string" && v.trim()) return v.trim();
    }
  }
  for (const source of [agent?.title, term?.title, ...(term?.foreground?.argv ?? []), ...(term?.argv ?? [])]) {
    if (typeof source !== "string") continue;
    const head = source.length > 4000 ? source.slice(0, 4000) : source;
    const m = UUID_FLAG_RE.exec(head);
    if (m) return m[1];
  }
  return null;
}

export function normalizeHarness(agent, term) {
  const raw = String(agent?.program?.key || term?.program?.key || agent?.app || term?.report?.app || "").toLowerCase();
  if (raw === "antigravity" || raw === "agy") return "antigravity";
  if (raw.includes("claude")) return "claude";
  if (raw.includes("codex")) return "codex";
  if (raw === "pi") return "pi";
  return raw || null;
}

export function normalizeResolvedTitle(raw, ctx) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Already a concise title (e.g. agy's generated summary or Codex thread_name): keep verbatim when short and clean.
  if (trimmed.length <= 48 && !trimmed.includes("\n") && !/^[/<]/.test(trimmed) && !/https?:\/\//i.test(trimmed) && isTellingTitle(trimmed, ctx)) {
    return trimmed;
  }
  const cleaned = cleanPromptTitle(trimmed);
  return cleaned && isTellingTitle(cleaned, ctx) ? cleaned : null;
}

function plannotatorSubjectFor(machineKey, target) {
  const store = globalThis.t3Plannotator;
  const m = store?.machines?.get?.(machineKey);
  if (!m?.bySession) return null;
  let session = target.session;
  if (!session && m.pidSessions) {
    for (const pid of [target.fgPid, target.pid]) {
      if (Number(pid) > 0 && m.pidSessions[String(pid)]) { session = m.pidSessions[String(pid)]; break; }
    }
  }
  const first = session && m.bySession[session]?.threads?.[0];
  return first?.subject && first.subject !== "Untitled thread" ? first.subject : null;
}

function titleStore() {
  if (globalThis.t3SessionTitles?.version === 1) return globalThis.t3SessionTitles;
  const store = {
    version: 1,
    /** @type {Record<string, string>} */
    byAddress: {},
    /** @type {Map<string, { sig: string, until: number }>} */
    machines: new Map(),
    /** @type {Map<string, { pid: number | null, fgPid: number | null, retryAt: number | null }>} */
    pids: new Map(),
    lanes: new Set(),
    pidLanes: new Set(),
  };
  globalThis.t3SessionTitles = store;
  return store;
}

// Memory-only per-machine session title tracker shared across mod runtimes via globalThis.t3SessionTitles.
export function sessionTitlesTracker() {
  const store = titleStore();
  /** @type {Map<string, { sig: string, targets: any[], ctxByAddress: Map<string, any> }>} */
  let wanted = new Map();
  let wantedPids = new Set();
  let timer = null, closed = false;

  const machineKey = (on) => on ?? "";
  const dueMachine = (key) => {
    const req = wanted.get(key);
    if (!req || !req.targets.length || store.lanes.has(key)) return false;
    const entry = store.machines.get(key);
    return !entry || entry.sig !== req.sig || entry.until <= Date.now();
  };
  const duePid = (address) => {
    if (!wantedPids.has(address) || store.pidLanes.has(address)) return false;
    const entry = store.pids.get(address);
    return !entry || (entry.retryAt != null && entry.retryAt <= Date.now());
  };

  async function probePid(address) {
    if (typeof hc !== "function") return null;
    const res = await hc(["get", address, "--json"]).catch(() => null);
    if (!res || res.code !== 0 || !res.stdout) return null;
    try {
      const data = JSON.parse(res.stdout);
      const pid = Number(data?.pid) || null;
      const fgPid = Number(data?.foreground?.pid) || null;
      return pid || fgPid ? { pid, fgPid } : null;
    } catch { return null; }
  }

  async function probeMachine(on, targets) {
    const res = await exec("sh", [
      "-c",
      'PATH="$HOME/.volta/bin:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"; exec node -e "$1" -- "$2"',
      "sh",
      SESSION_TITLE_PROBE,
      JSON.stringify(targets),
    ], { on: on || null, timeout: PROBE_TIMEOUT }).catch(() => null);
    if (!res || res.code !== 0 || !res.stdout) return null;
    try {
      const parsed = JSON.parse(res.stdout);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch { return null; }
  }

  function drain(cx) {
    timer = null;
    if (closed || checking() || typeof exec !== "function") return;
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
            store.pids.set(address, { pid: null, fgPid: null, retryAt: Date.now() + PID_RETRY });
          }
        } finally {
          store.pidLanes.delete(address);
        }
      });
    }
    for (const [key, req] of [...wanted]) {
      if (!dueMachine(key)) continue;
      store.lanes.add(key);
      cx.spawn(async (cx) => {
        try {
          const raw = await probeMachine(key || null, req.targets);
          if (closed) return;
          let changed = false, allResolved = true;
          for (const t of req.targets) {
            const ctx = req.ctxByAddress.get(t.address);
            const fallback = plannotatorSubjectFor(key, t);
            const title = normalizeResolvedTitle(raw?.[t.address] ?? fallback, ctx);
            if (title) {
              if (store.byAddress[t.address] !== title) { store.byAddress[t.address] = title; changed = true; }
            } else {
              allResolved = false;
            }
          }
          store.machines.set(key, { sig: req.sig, until: Date.now() + (allResolved ? FRESH_RESOLVED : FRESH_MISSING) });
          if (changed) cx.notify();
        } finally {
          store.lanes.delete(key);
        }
      });
    }
  }

  return {
    frame(terms = [], sp = [], every = []) {
      const requests = new Map();
      const pidRequests = new Set();
      const termByAddress = new Map();
      const liveAddresses = new Set();
      for (const k of terms) {
        termByAddress.set(k.address, k);
        if (k.state === "live") liveAddresses.add(k.address);
      }
      const tabs = new Map(sp.flatMap((s) => (s.tabs ?? []).map((c) => [c.id, { ...c, space: s.name }])));
      const leads = new Map();
      for (const a of every) if (!isSubAgent(a.address, termByAddress)) leads.set(a.tab, (leads.get(a.tab) ?? 0) + 1);
      let online;
      const ready = (on) => !on || (online ??= new Set(machines().filter((m) => m.layout === "ready").map((m) => m.name))).has(on);

      if (!closed && !checking()) {
        for (const a of every) {
          if (!a?.address || a.mod || isSubAgent(a.address, termByAddress)) continue;
          const k = termByAddress.get(a.address);
          if (!k || k.state !== "live") continue;
          const tab = tabs.get(a.tab);
          if (!needsSessionTitle(a, { term: k, tab, leads: leads.get(a.tab) ?? 1 })) continue;
          const program = normalizeHarness(a, k);
          if (!program || !["antigravity", "pi", "claude", "codex"].includes(program)) continue;
          const on = a.address.includes("/") ? a.address.slice(0, a.address.indexOf("/")) : null;
          if (!ready(on)) continue;
          const session = sessionIdHint(a, k);
          const cachedPid = store.pids.get(a.address);
          const pid = Number(k.pid) || cachedPid?.pid || null;
          const fgPid = Number(k.foreground?.pid) || cachedPid?.fgPid || null;
          if (!session && program !== "pi" && !pid && !fgPid) pidRequests.add(a.address);
          const piFile = typeof k.labels?.["pi.session.file"] === "string" ? k.labels["pi.session.file"].trim() : null;
          if (program === "pi" && !piFile) continue;
          const key = machineKey(on);
          let req = requests.get(key);
          if (!req) { req = { targets: [], ctxByAddress: new Map(), sigParts: [] }; requests.set(key, req); }
          req.targets.push({ address: a.address, program, session, pid, fgPid, cwd: k.cwd ?? a.cwd ?? null, piFile });
          req.ctxByAddress.set(a.address, {
            term: k, x: a, address: a.address,
            folder: String(k.cwd ?? a.cwd ?? "").split(/[\\/]/).pop() ?? "",
            spaceName: a.space_name ?? tab?.space,
          });
          req.sigParts.push(`${a.address}|${program}|${k.turn ?? 0}|${session ?? ""}|${fgPid ?? pid ?? ""}|${piFile ?? ""}`);
        }
      }

      return {
        flush(cx) {
          if (closed || checking() || typeof exec !== "function") return;
          const nextWanted = new Map();
          for (const [key, req] of requests) {
            nextWanted.set(key, { sig: req.sigParts.sort().join(";"), targets: req.targets, ctxByAddress: req.ctxByAddress });
          }
          wanted = nextWanted;
          wantedPids = pidRequests;
          for (const address of Object.keys(store.byAddress)) if (!liveAddresses.has(address)) delete store.byAddress[address];
          for (const address of [...store.pids.keys()]) if (!liveAddresses.has(address)) store.pids.delete(address);
          for (const key of [...store.machines.keys()]) if (key && !ready(key)) store.machines.delete(key);
          const needRun = [...wantedPids].some(duePid) || [...wanted.keys()].some(dueMachine);
          if (!timer && needRun) timer = cx.timer.after(0, drain);
        },
      };
    },
    tick(cx) {
      if (closed || checking() || typeof exec !== "function" || window?.()?.visible === false) return;
      if ([...wantedPids].some(duePid) || [...wanted.keys()].some(dueMachine)) drain(cx);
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
