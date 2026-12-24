// What a terminal is on, one rule for Inbox cards, the agents list, tabs and pane headers:
// its Pi session while Pi runs; explicit pane name; for a lone top-level agent, a named tab before a telling title;
// when top-level agents share a tab, each telling/session title before the named tab, with colliding peers disambiguated;
// else the program. Sub-agents never inherit a tab's name.
import { terminals, spaces, shared, agents } from "herdr";

const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}]+/u, "").trim();
// Agents' own title marks, by program (the key their status report names): Pi's "π - <session> - <folder>",
// OpenCode's "OC | <session>". A mark from another program is treated as left behind in the terminal.
const MARK = { pi: /^π - /u, opencode: /^OC \| / };
const OWN = {
  pi: (s, folder) => { s = s.replace(MARK.pi, ""); return folder && s.endsWith(` - ${folder}`) ? s.slice(0, -folder.length - 3) : s; },
  opencode: (s) => s.replace(MARK.opencode, ""),
};

const KNOWN_COMMANDS = new Set([
  "agy", "antigravity", "claude", "codex", "pi", "opencode", "gemini", "cursor", "cursor-agent",
  "aider", "goose", "amp", "droid", "node", "bun", "deno", "python", "python3", "ruby",
  "zsh", "bash", "sh", "fish", "dash", "ksh", "nu", "pwsh", "env", "npx", "bunx",
]);
const SHELLS = new Set(["zsh", "bash", "sh", "fish", "dash", "ksh", "nu", "pwsh"]);
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const OPAQUE_ID_RE = /^(?:[0-9a-f]{8,}|[a-z]{1,6}_[0-9A-Za-z_-]{12,}|[0-9a-f_-]{16,})$/i;
const CLI_INVOCATION_RE = /^(?:\S*\/)?[a-z][a-z0-9._-]*\s+(?:--[a-z0-9][a-z0-9_-]*(?:=|\s|$)|-[a-zA-Z](?:\s|$))/;
const ENV_CMD_RE = /^[A-Z_][A-Z0-9_]*=\S+\s+/;
const PROMPT_FLAGS = new Set(["-i", "-p", "--prompt", "--initial-prompt", "--message"]);
const MODEL_FLAGS = new Set(["--model", "-m"]);
const VALUE_FLAGS = new Set(["--model", "-m", "--conversation", "--resume", "--session", "--cwd", "--dir", "-C", "--provider", "--thinking", "--sandbox", "--approval-mode", "--profile", "-c"]);

const baseName = (p) => String(p ?? "").replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "";

// Unwraps `zsh -lic '"$@"; exec "$0" -li' /bin/zsh <cmd> ...` and `env K=V <cmd> ...` into the inner command argv.
function unwrapArgv(argv) {
  if (!Array.isArray(argv) || !argv.length) return [];
  let list = argv.filter((s) => typeof s === "string" && s.length > 0);
  if (!list.length) return [];
  const first = baseName(list[0]).toLowerCase();
  if (SHELLS.has(first)) {
    const cAt = list.findIndex((s, i) => i > 0 && /^-[a-z]*c[a-z]*$/.test(s));
    if (cAt > 0 && cAt + 3 < list.length && SHELLS.has(baseName(list[cAt + 2]).toLowerCase())) {
      list = list.slice(cAt + 3);
    } else if (cAt > 0 && cAt + 1 < list.length) {
      return [];
    } else {
      return [];
    }
  }
  while (list.length && baseName(list[0]).toLowerCase() === "env") {
    list = list.slice(1);
    while (list.length && (list[0].startsWith("-") || /^[A-Za-z_][A-Za-z0-9_]*=/.test(list[0]))) list = list.slice(1);
  }
  return list;
}

function matchesArgv(live, argv) {
  const list = unwrapArgv(argv);
  if (!list.length) return false;
  // Cap joined argv head so huge handoff prompts never allocate/scan tens of KB per card render.
  let cmd = "";
  const cap = Math.max(live.length + 64, 512);
  for (let i = 0; i < list.length && cmd.length < cap; i++) {
    cmd += (i ? " " : "") + (list[i].length > cap ? list[i].slice(0, cap) : list[i]);
  }
  cmd = cmd.trim();
  const bin = baseName(list[0]).toLowerCase();
  const lower = live.toLowerCase();
  if (!cmd) return false;
  if (lower === bin) return true;
  if (live === cmd || (live.length >= 3 && cmd.startsWith(live)) || (cmd.length >= 8 && live.startsWith(cmd.slice(0, 40)))) return true;
  if (bin && lower.startsWith(`${bin} `) && /\s--?[a-zA-Z0-9]/.test(live)) return true;
  return false;
}

// Whether a cleaned title actually names work, rather than a command line, path, URL, UUID or host/folder echo.
export function isTellingTitle(raw, { term, x, folder, spaceName, address } = /** @type {{ term?: any, x?: any, folder?: string, spaceName?: string, address?: string }} */ ({})) {
  const live = typeof raw === "string" ? raw.trim() : "";
  if (!live) return false;
  const lower = live.toLowerCase();
  if (x?.program?.name && lower === String(x.program.name).toLowerCase()) return false;
  if (x?.program?.key && lower === String(x.program.key).toLowerCase()) return false;
  if (x?.app && lower === String(x.app).toLowerCase()) return false;
  if (address && live === address) return false;
  if (folder && live === folder) return false;
  if (spaceName && live === spaceName) return false;
  if (KNOWN_COMMANDS.has(lower)) return false;
  if (/^(?:~\/|\/|\.\.?\/|[A-Za-z]:\\|file:\/\/|https?:\/\/)/i.test(live)) return false;
  if (live.includes("@")) return false;
  if (!/\s/.test(live) && /[\\/]/.test(live)) return false;
  if (UUID_RE.test(live) || OPAQUE_ID_RE.test(live)) return false;
  if (CLI_INVOCATION_RE.test(live) || ENV_CMD_RE.test(live)) return false;
  const firstWord = baseName(lower.split(/\s+/)[0]);
  if (KNOWN_COMMANDS.has(firstWord) && /\s--?[a-z0-9]/i.test(live)) return false;
  const fg = term?.foreground;
  if (fg?.name && lower === String(fg.name).toLowerCase()) return false;
  if (fg?.argv && matchesArgv(live, fg.argv)) return false;
  if (term?.argv && matchesArgv(live, term.argv)) return false;
  return true;
}

// Turns a raw user prompt or slash command into a short readable card title (or null if nothing meaningful remains).
// Handoff prompts can be 90 KB of argv; the mod sandbox interrupts a render that runs regexes over all of it
// for every card. Only the head matters, so cap the input and memoize per (raw, maxLen).
const PROMPT_HEAD = 4000;
const promptTitles = new Map();
export function cleanPromptTitle(raw, maxLen = 44) {
  if (typeof raw !== "string") return null;
  const key = raw.length > PROMPT_HEAD ? `${maxLen}:${raw.length}:${raw.slice(0, PROMPT_HEAD)}` : `${maxLen}:${raw}`;
  if (promptTitles.has(key)) return promptTitles.get(key);
  const title = cleanPromptTitleUncached(raw.length > PROMPT_HEAD ? raw.slice(0, PROMPT_HEAD) : raw, maxLen);
  if (promptTitles.size >= 256) promptTitles.delete(promptTitles.keys().next().value);
  promptTitles.set(key, title);
  return title;
}

function cleanPromptTitleUncached(raw, maxLen) {
  let s = raw.replace(/<system-reminder>[\s\S]*?(?:<\/system-reminder>|$)/gi, " ");
  const req = /<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i.exec(s);
  if (req) s = req[1];
  s = s.replace(/<\/?[A-Z_]+>/g, " ").replace(/\r?\n+/g, " ").trim();
  if (!s || CLI_INVOCATION_RE.test(s) || ENV_CMD_RE.test(s)) return null;
  // Slash command: `/implicit-state-machines` -> `Implicit state machines`, `/plan Fix auth` -> `Fix auth`.
  const slash = /^\/([a-z0-9][a-z0-9:_-]*)(?:\s+(.*))?$/i.exec(s);
  if (slash) {
    const rest = (slash[2] ?? "").trim();
    s = rest || slash[1].replace(/[:_-]+/g, " ");
  }
  // Keep only the first meaningful line/sentence before long context.
  s = s.replace(/^[\s#>*`"'─━—–-]+/, "").trim();
  // Strip URLs and UUIDs; shorten long filesystem paths to their leaf or parent/leaf.
  s = s.replace(/https?:\/\/\S+/gi, " ").replace(UUID_RE, " ");
  s = s.replace(/(?:~\/|\/(?:Users|home|private|tmp|var|opt|etc)\/)\S+/g, (m) => {
    const parts = m.replace(/[.,:;!?)]+$/, "").split("/").filter(Boolean);
    const leaf = parts.slice(-2).join("/");
    return /^(?:BRIEF|LEAD|README|SKILL)\.md$/i.test(parts.at(-1) ?? "") && parts.length >= 2 ? parts.at(-2) : leaf;
  });
  s = s.replace(/\s+/g, " ").replace(/^[:;,.–—\-\s]+|[:;,.–—\-\s]+$/g, "").trim();
  if (!s) return null;
  // Trim at sentence boundary when the first clause already says enough.
  const clause = /^(.{12,}?)[.!?](?:\s|$)/.exec(s);
  if (clause && clause[1].length <= maxLen + 8) s = clause[1].trim();
  if (s.length > maxLen) {
    const cut = s.slice(0, maxLen + 1);
    const space = cut.lastIndexOf(" ");
    s = (space >= 16 ? cut.slice(0, space) : cut.slice(0, maxLen)).replace(/[:;,.–—\-\s]+$/, "").trim();
  }
  if (!s || !/[\p{L}\p{N}]/u.test(s)) return null;
  return s[0] === s[0].toLowerCase() && /[a-z]/.test(s[0]) ? s[0].toUpperCase() + s.slice(1) : s;
}

export function extractPromptFromArgv(argv) {
  const list = unwrapArgv(argv);
  if (list.length < 2) return null;
  for (let i = 1; i < list.length; i++) {
    const a = list[i];
    if (PROMPT_FLAGS.has(a) && list[i + 1]) return cleanPromptTitle(list[i + 1]);
    for (const f of PROMPT_FLAGS) {
      if (f.startsWith("--") && a.startsWith(`${f}=`)) return cleanPromptTitle(a.slice(f.length + 1));
    }
  }
  let skip = false;
  for (let i = 1; i < list.length; i++) {
    const a = list[i];
    if (skip) { skip = false; continue; }
    if (a === "--") {
      const rest = list.slice(i + 1).join(" ").trim();
      return rest.includes(" ") ? cleanPromptTitle(rest) : null;
    }
    if (VALUE_FLAGS.has(a)) { skip = true; continue; }
    if (a.startsWith("-")) continue;
    if (a.includes(" ")) return cleanPromptTitle(a);
  }
  return null;
}

export function extractModelFromArgv(argv) {
  const list = unwrapArgv(argv);
  for (let i = 1; i < list.length; i++) {
    const a = list[i];
    let val = null;
    if (MODEL_FLAGS.has(a) && list[i + 1]) val = list[i + 1];
    else if (a.startsWith("--model=")) val = a.slice("--model=".length);
    else if (a.startsWith("-m=")) val = a.slice("-m=".length);
    if (val) {
      const slash = val.lastIndexOf("/");
      return (slash >= 0 ? val.slice(slash + 1) : val).trim() || null;
    }
  }
  return null;
}

// `proj`'s readable name for what it started (`project.title`): terminal names are slugs (`fix-login-bug`).
const projectTitle = (k) => clean(typeof k?.labels?.["project.title"] === "string" ? k.labels["project.title"] : "");

// A sub-agent's row, which has no pane or tab to name it: proj's title, else its own name.
export const subAgentName = (k) => projectTitle(k) || k?.name || k?.template || k?.program?.name || k?.address || "";

// What a pane runs, for its icon: its program, or for a mod pane what its mod gives in shared("<mod>.program") ({ icon, tint }).
export const programOf = (x) => x.mod ? shared(`${x.mod}.program`) ?? null : x.program;

// What a mod pane reports of its tab in shared("<mod>.status"), as the word an agent would.
export const modStatus = (x) => shared(`${x.mod}.status`)?.[x.tab] ?? null;

// Whether `address` has a live agent ancestor (through any live intermediate shells), using a `Map<address, terminal>`.
export function isSubAgent(address, byAddress) {
  const visited = new Set([address]);
  let parent = byAddress.get(address)?.parent;
  while (parent && !visited.has(parent)) {
    const k = byAddress.get(parent);
    if (k?.state !== "live") return false;
    if (k.status != null || Boolean(k.program?.agent)) return true;
    visited.add(parent);
    parent = k.parent;
  }
  return false;
}

// Whether a top-level agent currently lacks its own telling title (used by session-titles.js to decide who to probe).
export function needsSessionTitle(x, { term, tab, leads = 1 } = /** @type {{ term?: any, tab?: any, leads?: number }} */ ({})) {
  if (!x || x.mod) return false;
  const address = x.address ?? x.terminal;
  if (!address) return false;
  if (leads < 2 && tab?.named) return false;
  if (x.program?.key === "pi" && term?.labels?.["pi.session"]) return false;
  const folder = baseName(term?.cwd ?? x.cwd ?? "");
  const spaceName = x.space_name ?? tab?.space;
  const ctx = { term, x, folder, spaceName, address };
  const paneName = clean(x.pane_name ?? (x.terminal ? x.name : null));
  if (paneName && isTellingTitle(paneName, ctx)) return false;
  const own = OWN[x.program?.key];
  const left = Object.entries(MARK).some(([k, m]) => k !== x.program?.key && m.test(clean(x.title)));
  const live = left ? "" : own ? own(clean(x.title), folder) : clean(x.title);
  if (isTellingTitle(live, ctx)) return false;
  const termName = clean(term?.name);
  if (termName && termName !== tab?.name && isTellingTitle(termName, ctx)) return false;
  const argvPrompt = extractPromptFromArgv(term?.foreground?.argv) || extractPromptFromArgv(term?.argv);
  if (argvPrompt && isTellingTitle(argvPrompt, ctx)) return false;
  return true;
}

function formatWithTag(title, tag) {
  if (!tag) return title;
  return tag.startsWith("#") ? `${title} ${tag}` : `${title} · ${tag}`;
}

function disambiguatorFor(peers, address, term, paneByTerm) {
  const ordered = [...peers].sort((a, b) =>
    ((term.get(a.address)?.created_ms ?? Infinity) - (term.get(b.address)?.created_ms ?? Infinity))
    || String(a.address).localeCompare(String(b.address)));
  const extractors = [
    (p) => paneByTerm.get(p.address)?.branch || p.branch || null,
    (p) => baseName(term.get(p.address)?.cwd ?? p.cwd ?? "") || null,
    (p) => p.program?.name || term.get(p.address)?.program?.name || null,
    (p) => extractModelFromArgv(term.get(p.address)?.foreground?.argv) || extractModelFromArgv(term.get(p.address)?.argv) || null,
  ];
  for (const get of extractors) {
    const vals = ordered.map((p) => get(p));
    const nonEmpty = vals.filter(Boolean);
    const unique = new Set(nonEmpty.map((v) => String(v).toLowerCase()));
    if (unique.size > 1 && nonEmpty.length === ordered.length) {
      const idx = ordered.findIndex((p) => p.address === address);
      const mine = vals[idx];
      if (!mine) continue;
      // If two peers share this attribute while a third differs, still break the tie stably.
      const same = ordered.filter((_, j) => String(vals[j]).toLowerCase() === String(mine).toLowerCase());
      if (same.length === 1) return mine;
      const tie = same.findIndex((p) => p.address === address) + 1;
      return `${mine} #${tie}`;
    }
  }
  const idx = ordered.findIndex((p) => p.address === address);
  return idx >= 0 ? `#${idx + 1}` : null;
}

// Snapshot once per render; the returned function takes an agent or a pane (status set = an agent). `held`: the lists the
// caller's draw has read, as each read copies the whole list; one it leaves out is read here.
/** @param {{ terminals?: any[], spaces?: any[], agents?: any[], panes?: any[], sessionTitles?: Record<string, string> }} [held] */
export function namer({ terminals: all = terminals(), spaces: sp = spaces(), agents: every = agents(), panes: ps = null, sessionTitles } = {}) {
  const term = new Map(all.map((k) => [k.address, k]));
  const tabs = new Map(sp.flatMap((s) => s.tabs.map((c) => [c.id, { ...c, space: s.name }])));
  const paneByTerm = new Map((ps ?? []).filter((p) => p.terminal).map((p) => [p.terminal, p]));
  const sessions = sessionTitles ?? globalThis.t3SessionTitles?.byAddress ?? null;
  const sub = (address) => isSubAgent(address, term);
  const leadsByTab = new Map();
  for (const a of every) {
    if (sub(a.address)) continue;
    let group = leadsByTab.get(a.tab);
    if (!group) { group = []; leadsByTab.set(a.tab, group); }
    group.push(a);
  }
  // Oldest first: the agent a tab was named for keeps that name when a split adds another (see baseOf).
  for (const group of leadsByTab.values()) {
    const order = new Map(group.map((a, i) => [a.address, i]));
    group.sort((a, b) => ((term.get(a.address)?.created_ms ?? Infinity) - (term.get(b.address)?.created_ms ?? Infinity))
      || (order.get(a.address) - order.get(b.address)));
  }

  // A named tab keeps naming the agent it was named for, its oldest top-level agent, after a split adds others;
  // those later ones show their own titles so the cards still read apart.
  const ownsTabName = (tabId, address) => {
    const leads = leadsByTab.get(tabId);
    return !leads || leads.length < 2 || leads[0].address === address;
  };

  // Per snapshot: a card's title is asked for by compute, its card and each tab peer's collision check.
  const bases = new WeakMap(), partsMemo = new WeakMap();
  const baseOf = (x) => {
    let b = bases.get(x);
    if (b === undefined) { b = baseOfUncached(x); bases.set(x, b); }
    return b;
  };
  const baseOfUncached = (x) => {
    if (x.mod) return shared(`${x.mod}.titles`)?.[x.tab] || x.title;
    const address = x.address ?? x.terminal;
    const k = term.get(address);
    const tab = tabs.get(x.tab);
    const prog = "program" in x ? x.program : k?.program;
    const status = "status" in x ? x.status : k?.status;
    const isAgent = status != null || Boolean(prog?.agent);
    const folder = baseName(k?.cwd ?? x.cwd ?? "");
    const spaceName = x.space_name ?? tab?.space;
    const ctx = { term: k, x: { ...x, program: prog }, folder, spaceName, address };
    const own = OWN[prog?.key];
    // An agent's session and title outlive it: another program started in the same terminal without setting a title
    // would otherwise read as the previous agent's session.
    const rawTitle = "title" in x ? x.title : k?.title ?? "";
    const left = Object.entries(MARK).some(([key, m]) => key !== prog?.key && m.test(clean(rawTitle)));
    const live = left ? "" : own ? own(clean(rawTitle), folder) : clean(rawTitle);
    const title = isTellingTitle(live, ctx) ? live : "";
    const paneNameRaw = clean(x.pane_name ?? (x.terminal ? x.name : paneByTerm.get(address)?.name));
    const paneName = isTellingTitle(paneNameRaw, ctx) ? paneNameRaw : "";
    const termNameRaw = clean(k?.name);
    const termName = isAgent && termNameRaw && termNameRaw !== tab?.name && isTellingTitle(termNameRaw, ctx) ? termNameRaw : "";
    const resolvedRaw = isAgent && typeof sessions?.[address] === "string" ? clean(sessions[address]) : "";
    const resolved = resolvedRaw && isTellingTitle(resolvedRaw, ctx) ? resolvedRaw : "";
    const argvPromptRaw = isAgent ? (extractPromptFromArgv(k?.foreground?.argv) || extractPromptFromArgv(k?.argv) || "") : "";
    const argvPrompt = argvPromptRaw && isTellingTitle(argvPromptRaw, ctx) ? argvPromptRaw : "";
    const projTitle = isAgent ? projectTitle(k) : "";
    const ownTitle = projTitle || title || termName || resolved || argvPrompt;
    const tabName = status != null && tab?.named && !sub(address) && tab.name;
    const ownsTab = ownsTabName(x.tab, address);
    // Smart Rename marks the pane name it wrote (smart-rename.pane = that name); only that one beats Pi's session.
    // A name typed later no longer matches the mark and ranks as an ordinary pane name again.
    const smartName = paneName && clean(k?.labels?.["smart-rename.pane"]) === paneNameRaw ? paneName : "";
    return smartName
      || (projTitle && (sub(address) || k?.labels?.["project.role"] === "crew") ? projTitle : "")
      || (prog?.key === "pi" && k?.labels?.["pi.session"])
      || paneName
      || (tabName && ownsTab ? tabName : (ownTitle || tabName))
      || prog?.name || address || "shell";
  };

  const parts = (x) => {
    let r = partsMemo.get(x);
    if (!r) { r = partsUncached(x); partsMemo.set(x, r); }
    return r;
  };
  const partsUncached = (x) => {
    const title = baseOf(x);
    if (x.mod) return { title, tag: null, full: title };
    const address = x.address ?? x.terminal;
    const peers = leadsByTab.get(x.tab);
    if (!address || !peers || peers.length < 2 || sub(address) || (x.status ?? term.get(address)?.status) == null) {
      return { title, tag: null, full: title };
    }
    const key = title.toLowerCase();
    const colliding = [];
    let sawSelf = false;
    for (const p of peers) {
      const candidate = p.address === address ? (p === x ? p : { ...p, ...x, address }) : p;
      if (p.address === address) sawSelf = true;
      if (baseOf(candidate).toLowerCase() === key) colliding.push(candidate);
    }
    if (!sawSelf) colliding.push({ ...x, address });
    // The tab's own agent keeps its name bare; a later one that fell back to it carries the tag.
    const tab = tabs.get(x.tab);
    const ownsName = tab?.named && title === tab.name && ownsTabName(x.tab, address);
    if (colliding.length < 2 || ownsName) return { title, tag: null, full: title };
    const tag = disambiguatorFor(colliding, address, term, paneByTerm);
    return { title, tag, full: formatWithTag(title, tag) };
  };

  const label = (x) => parts(x).full;
  label.parts = parts;
  return label;
}
