// Compact peer-chat counter for t3-inbox rows, reading ~/.local/state/herdr-chats/index.json.
// Pre-indexed by terminal address (O(1) lookup) with instance-scoped matching so exited shells
// or freshly launched agents in the same tab never inherit stale chat counts.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { checking, hc, home, readTextFile, run, setShared, settings, shared, watchFolder, window } from "herdr";
import { alpha } from "./color.js";
import { stop, within } from "./focus.js";
import { glow, tip } from "./tip.js";

const STORE_REL = ".local/state/herdr-chats";
const JUMP_KEY = "chats.jump";
const SEEN_KEY = "chats.seen";
const SHELL_NAMES = new Set(["zsh", "bash", "sh", "fish", "nu", "pwsh", "dash", "ksh", "shell"]);
const SESSION_LABELS = ["pi.session.file", "pi.session", "agy.session", "antigravity.session", "claude.session", "codex.session"];
const PID_TTL_MS = 60_000;

export function addressOfParticipant(id) {
  const s = String(id || "");
  const at = s.indexOf("@");
  return at >= 0 ? s.slice(0, at) : s;
}

export function pidOfParticipant(id) {
  const s = String(id || "");
  const at = s.indexOf("@");
  if (at < 0) return null;
  const n = Number(s.slice(at + 1));
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function normalizeProgram(raw) {
  if (!raw || typeof raw !== "string") return null;
  const lower = raw.trim().toLowerCase();
  if (!lower) return null;
  if (lower.includes("claude")) return "claude";
  if (lower.includes("codex")) return "codex";
  if (lower.includes("antigravity") || lower === "agy") return "agy";
  if (lower.includes("cursor")) return "cursor";
  if (lower.includes("opencode")) return "opencode";
  if (lower === "pi") return "pi";
  if (lower === "human") return "human";
  if (SHELL_NAMES.has(lower)) return "shell";
  return lower;
}

function extractSessionLabel(labels) {
  if (!labels || typeof labels !== "object") return null;
  for (const k of SESSION_LABELS) {
    if (typeof labels[k] === "string" && labels[k].trim()) return labels[k].trim();
  }
  return null;
}

export function participantMatchesLive(participantId, storedAgent, live) {
  if (!live || live.isShell || !live.isAgent) return false;
  const storedPid = Number(storedAgent?.fgPid) || pidOfParticipant(participantId);
  const livePid = Number(live.fgPid) || null;
  if (storedPid && livePid && storedPid !== livePid) return false;

  const storedProg = normalizeProgram(storedAgent?.program);
  const liveProg = normalizeProgram(live.programKey);
  if (storedProg && liveProg && storedProg !== liveProg) return false;

  if (storedAgent?.sessionId && live.sessionId && storedAgent.sessionId !== live.sessionId) return false;

  const storedTurn = Number(storedAgent?.turn);
  const liveTurn = Number(live.turn);
  if (Number.isFinite(storedTurn) && storedTurn > 0 && Number.isFinite(liveTurn) && liveTurn < storedTurn) {
    return false;
  }
  return true;
}

export function parseChatsIndex(raw) {
  const byAddress = new Map();
  if (!raw || typeof raw !== "string") return { agents: {}, threads: {}, byAddress };
  try {
    const parsed = JSON.parse(raw);
    const agents = parsed?.agents && typeof parsed.agents === "object" ? parsed.agents : {};
    const threads = parsed?.threads && typeof parsed.threads === "object" ? parsed.threads : {};
    const addAddr = (addr, thread) => {
      if (!addr) return;
      let list = byAddress.get(addr);
      if (!list) { list = []; byAddress.set(addr, list); }
      list.push(thread);
    };
    for (const thread of Object.values(threads)) {
      if (!thread || !thread.a || !thread.b) continue;
      const aAddr = thread.aAddress || addressOfParticipant(thread.a);
      const bAddr = thread.bAddress || addressOfParticipant(thread.b);
      addAddr(aAddr, thread);
      if (bAddr !== aAddr) addAddr(bAddr, thread);
    }
    return { agents, threads, byAddress };
  } catch {
    return { agents: {}, threads: {}, byAddress };
  }
}

export function chatsSummaryFor(index, address, seenMap = {}, live = null) {
  if (!index || !address) return null;
  if (live && (live.isShell || !live.isAgent)) return null;
  const list = index.byAddress instanceof Map
    ? index.byAddress.get(address)
    : Object.values(index.threads || {}).filter((t) => {
        if (!t) return false;
        const aAddr = t.aAddress || addressOfParticipant(t.a);
        const bAddr = t.bAddress || addressOfParticipant(t.b);
        return aAddr === address || bAddr === address;
      });
  if (!list || list.length === 0) return null;

  let peers = 0;
  let unread = 0;
  let latestThreadId = null;
  let latestAt = -1;
  for (const thread of list) {
    const aAddr = thread.aAddress || addressOfParticipant(thread.a);
    const bAddr = thread.bAddress || addressOfParticipant(thread.b);
    if (!aAddr || !bAddr || aAddr.toLowerCase() === "human" || bAddr.toLowerCase() === "human") continue;
    const isA = aAddr === address;
    const myId = isA ? thread.a : thread.b;
    const peerId = isA ? thread.b : thread.a;
    const peerAddr = isA ? bAddr : aAddr;

    if (live && !participantMatchesLive(myId, index.agents?.[myId], live)) continue;

    peers++;
    const seenAt = Number(seenMap?.[thread.id]) || 0;
    if (thread.lastAt && (thread.lastFrom === peerId || addressOfParticipant(thread.lastFrom) === peerAddr) && thread.lastAt > seenAt) unread++;
    if ((thread.lastAt || 0) > latestAt) {
      latestAt = thread.lastAt || 0;
      latestThreadId = thread.id;
    }
  }
  if (peers === 0) return null;
  return { peers, unread, latestThreadId };
}

export function chatsTracker() {
  let closed = false;
  let started = false;
  let loading = false;
  let lastRaw = undefined;
  let index = { agents: {}, threads: {}, byAddress: new Map() };
  const fgPids = new Map();
  const fgPidCheckedAt = new Map();
  const probingPids = new Set();
  let wantedPids = new Set();
  let pidTimer = null;
  let watch = null;
  let poll = null;
  const dir = `${home()}/${STORE_REL}`;

  const duePid = (address) => {
    if (!address || closed || checking() || typeof hc !== "function" || window?.()?.visible === false) return false;
    if (probingPids.has(address)) return false;
    const lastAt = fgPidCheckedAt.get(address) || 0;
    return Date.now() - lastAt >= PID_TTL_MS;
  };

  const drainPids = (cx) => {
    pidTimer = null;
    if (closed || checking() || typeof hc !== "function" || window?.()?.visible === false) return;
    for (const address of [...wantedPids]) {
      if (!duePid(address)) continue;
      probingPids.add(address);
      cx.spawn(async (cx) => {
        try {
          const res = await hc(["get", "--json", address]).catch(() => null);
          if (closed) return;
          fgPidCheckedAt.set(address, Date.now());
          let nextPid = null;
          if (res?.code === 0 && res.stdout) {
            try {
              const info = JSON.parse(res.stdout);
              const fg = Number(info?.foreground?.pid);
              const shellPid = Number(info?.pid);
              if (Number.isInteger(fg) && fg > 0) {
                nextPid = fg !== shellPid ? fg : 0;
              }
            } catch { /* ignore */ }
          }
          const prev = fgPids.has(address) ? fgPids.get(address) : undefined;
          fgPids.set(address, nextPid);
          if (prev !== nextPid) cx.notify();
        } finally {
          probingPids.delete(address);
        }
      });
    }
  };

  const reload = async (cx) => {
    if (loading || closed || typeof readTextFile !== "function") return;
    loading = true;
    try {
      const raw = await readTextFile(`${dir}/index.json`);
      if (closed) return;
      if (raw === lastRaw) return;
      lastRaw = raw;
      index = parseChatsIndex(raw);
      cx.notify();
    } catch {
      /* ignore transient read errors */
    } finally {
      loading = false;
    }
  };

  const start = (cx) => {
    if (started || closed || checking() || typeof readTextFile !== "function") return;
    started = true;
    cx.spawn(async (cx) => {
      await reload(cx);
      if (typeof watchFolder !== "function") return;
      let hadError = false;
      while (!closed) {
        try {
          const handle = watchFolder(dir);
          watch = handle;
          if (hadError) { hadError = false; await reload(cx); }
          const changed = await handle;
          if (watch === handle) watch = null;
          if (closed) return;
          if (Array.isArray(changed) && changed.some((p) => p === dir || p.endsWith("/index.json"))) {
            await reload(cx);
          }
        } catch {
          watch = null;
          hadError = true;
          if (closed) return;
          await cx.sleep?.(4000);
        }
      }
    });
    // Visibility-gated slow safety fallback; skips notify completely when raw index is unchanged.
    poll = cx.timer?.every?.(30_000, (cx) => {
      if (window?.()?.visible === false) return;
      cx.spawn((cx) => reload(cx));
    }) ?? null;
  };

  const buildLive = (agentOrAddr, termByAddr, pidRequests) => {
    const isObj = agentOrAddr && typeof agentOrAddr === "object";
    const addr = isObj ? agentOrAddr.address : agentOrAddr;
    if (!addr || (isObj && agentOrAddr.mod)) return { addr: null, live: null };
    const term = termByAddr?.get(addr) || null;
    if (!isObj && !term) return { addr, live: null };

    const probedPid = fgPids.has(addr) ? fgPids.get(addr) : undefined;
    const isShell = Boolean(term?.program?.shell || (isObj && agentOrAddr.program?.shell)) || probedPid === 0;
    const isAgent = !isShell && Boolean(isObj || term?.status || term?.program?.agent);
    const programKey = (isObj && (agentOrAddr.app || agentOrAddr.program?.key || agentOrAddr.program?.name))
      || term?.report?.app
      || term?.program?.key
      || term?.program?.name
      || null;
    const sessionId = extractSessionLabel(term?.labels);
    const turn = Number.isFinite(Number(term?.turn)) ? Number(term.turn) : null;
    const fgPid = probedPid && probedPid > 0 ? probedPid : null;

    // Queue fgPid probe for addresses that have @pid-scoped threads; executed after render via flush(cx).
    const candidates = index.byAddress.get(addr);
    if (isAgent && pidRequests && candidates && candidates.length > 0) {
      const needsPid = candidates.some((t) => {
        const aAddr = t.aAddress || addressOfParticipant(t.a);
        const myId = aAddr === addr ? t.a : t.b;
        return Boolean(pidOfParticipant(myId) || index.agents?.[myId]?.fgPid);
      });
      if (needsPid) pidRequests.add(addr);
    }

    return {
      addr,
      live: { isShell, isAgent, programKey, sessionId, turn, fgPid },
    };
  };

  return {
    start,
    /** Snapshot `seen`, monospace font, and live terminal map once per Inbox render. */
    frame(terms = []) {
      const seen = shared(SEEN_KEY) ?? {};
      const font = settings()?.font_family ?? "JetBrains Mono";
      const pidRequests = new Set();
      const termByAddr = new Map();
      if (Array.isArray(terms)) {
        for (const term of terms) {
          if (term?.address) termByAddr.set(term.address, term);
        }
      }
      return {
        font,
        forAddress: (agentOrAddr) => {
          const { addr, live } = buildLive(agentOrAddr, termByAddr, pidRequests);
          if (!addr) return null;
          return chatsSummaryFor(index, addr, seen, live);
        },
        flush(cx) {
          if (closed || checking() || typeof hc !== "function") return;
          wantedPids = pidRequests;
          if (!pidTimer && [...wantedPids].some(duePid)) pidTimer = cx.timer.after(0, drainPids);
        },
      };
    },
    forAddress(agentOrAddr) {
      const { addr, live } = buildLive(agentOrAddr, null, null);
      if (!addr) return null;
      return chatsSummaryFor(index, addr, shared(SEEN_KEY) ?? {}, live);
    },
    close() {
      closed = true;
      try { watch?.cancel(); } catch { /* ignore */ }
      try { poll?.cancel(); } catch { /* ignore */ }
      try { pidTimer?.cancel(); } catch { /* ignore */ }
      watch = null;
      poll = null;
      pidTimer = null;
      wantedPids.clear();
    },
  };
}

/** Compact inline mark showing how many other agents this agent is talking to. */
export function chatsButton(view, t, { mod, address, info, font, delay, ghost, justDropped }) {
  if (!info || info.peers <= 0) return null;
  const id = `chats-${address}`;
  const hot = !ghost && (view.hot === id || within(view, [id]));
  const unread = info.unread > 0;
  const fg = hot ? t.foreground : unread ? t.accent : t.muted;
  const bg = unread ? alpha(t.accent, "22") : alpha(t.foreground, hot ? "18" : "0d");
  const label = `Talking with ${info.peers} ${info.peers === 1 ? "agent" : "agents"}${unread ? ` (${info.unread} unread)` : ""}`;

  const mark = h_flex()
    .id(ghost ? `ghost-${id}` : id)
    .h(18)
    .px(5)
    .gap(3)
    .flex_none()
    .items_center()
    .rounded(4)
    .bg(bg)
    .child(svg(`${mod}/icons/message-square.svg`).size(11).flex_none().text_color(fg))
    .child(
      div()
        .font_family(font || "JetBrains Mono")
        .text_size(11)
        .font_medium()
        .text_color(fg)
        .child(String(info.peers)),
    );

  if (ghost) return mark;

  const btn = mark
    .cursor_pointer()
    .role("button")
    .accessibility_label(label)
    .on_hover(glow(view, id))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => {
      cx.stop_propagation();
      if (justDropped?.()) return;
      const now = Date.now();
      const prev = shared(JUMP_KEY);
      setShared(JUMP_KEY, {
        agent: address,
        threadId: info.latestThreadId,
        n: Math.max(now, Number(prev?.n ?? 0) + 1),
        at: now,
      });
      run("agent.focus", { terminal: address });
      run("t3-tabs.chats-open", {});
      cx.notify();
    });

  return tip(view, t, id, label, stop(view, t, id, btn, 4), { delay });
}
