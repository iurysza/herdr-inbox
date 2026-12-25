// The Project page's one seam with `proj` (docs/internals/specs/project.md): every command it runs and every field it reads.
// Pure, so a renamed field is a one-line change here and in check-project.cjs. No imports: the check loads it alone.

export const LIMIT = 16 * 1024;
// proj's own caps (internal/domain/context.go), for the fallback when `proj show` has no contextBudget.
const INLINE_MAX = 8 * 1024, CONTRACT_GUESS = 5 * 1024;

// proj's contract order (internal/domain/context.go): what an agent reads first comes first.
export const SECTIONS = [
  ["contract", "Contract"], ["openWork", "Open work"], ["onboarding", "Onboarding"], ["state", "State"], ["memory", "Memory"],
  ["inlineLinks", "Inline links"], ["artifacts", "Artifacts"],
];
const SECTION_LABEL = Object.fromEntries(SECTIONS);

/** The keys `proj config set` takes from this page; `bootstrap` never (trust is `proj trust`, in a terminal). */
export const CONFIG_KEYS = [
  { key: "lead.model", label: "Lead model", kind: "text" },
  { key: "workerDefaults.model", label: "Worker model", kind: "text" },
  { key: "herdr.workerMode", label: "Worker mode", kind: "choice", choices: ["subagent", "tab", "space"] },
  { key: "herdr.defaultWorktree", label: "Default worktree", kind: "bool" },
  { key: "herdr.spaceName", label: "Space name", kind: "text" },
  { key: "policy.blockedModels", label: "Blocked models", kind: "list" },
];
export const editableKey = (key) => CONFIG_KEYS.some((k) => k.key === key);

const str = (v) => typeof v === "string" ? v : "";
const num = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
const arr = (v) => Array.isArray(v) ? v : [];

/** UTF-8 length of `s`, as proj counts bytes. */
export function utf8Bytes(s) {
  let n = 0;
  for (const ch of String(s ?? "")) { const c = ch.codePointAt(0); n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; }
  return n;
}

/** "12.2" for 12494 bytes: one decimal of a KB. */
export const kb = (bytes) => (Math.round(num(bytes) / 102.4) / 10).toFixed(1);

const commas = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** Estimated tokens at ~4 B/tok, matching Go `(bytes+3)/4`. */
export const estTokens = (bytes) => Math.ceil(Math.max(0, num(bytes)) / 4);

/** Compact token estimate without unit: "0", "~895", "~3.8k". */
export function formatTokensShort(bytes) {
  const tok = estTokens(bytes);
  if (tok === 0) return "0";
  return tok < 1000 ? `~${tok}` : `~${(tok / 1000).toFixed(1)}k`;
}

/** Human-readable token estimate: "0 tok", "~895 tok", "~3.8k tok". */
export function formatTokens(bytes) {
  const tok = estTokens(bytes);
  if (tok === 0) return "0 tok";
  return tok < 1000 ? `~${tok} tok` : `~${(tok / 1000).toFixed(1)}k tok`;
}

/** Detailed tooltip text with exact token count and KB: "~3,846 tokens (15.0 KB, ~4 B/tok)". */
export function formatTokensDetail(bytes) {
  const b = Math.max(0, num(bytes));
  const tok = estTokens(b);
  return tok === 0
    ? `0 tokens (${kb(b)} KB, ~4 B/tok)`
    : `~${commas(tok)} tokens (${kb(b)} KB, ~4 B/tok)`;
}

/** `proj list --json` as [{ slug, name, folders, spaces, leadStatus, workers }]. */
export function normalizeList(raw) {
  return arr(raw).filter((p) => str(p?.slug)).map((p) => ({
    slug: p.slug, name: str(p.name) || p.slug, folders: arr(p.folders).map((f) => typeof f === "string" ? f : str(f?.path)).filter(Boolean),
    spaces: arr(p.spaces).filter((s) => typeof s === "string"), leadStatus: str(p.leadStatus), workers: num(p.workerCount),
  }));
}

/** The largest section's key: proj's `topSection` when it names one, else worked out here. */
export function topSectionOf(sections, named = "") {
  if (named && SECTION_LABEL[named]) return named;
  let top = "", most = 0;
  for (const [k] of SECTIONS) if (num(sections?.[k]) > most) { top = k; most = num(sections[k]); }
  return top;
}

/** A budget as the page draws it, from proj's `contextBudget`; null when it has none. An older proj's 5 sections read as 7, the new ones 0. */
export function normalizeBudget(raw) {
  if (!raw || typeof raw !== "object" || !raw.sections) return null;
  const sections = Object.fromEntries(SECTIONS.map(([k]) => [k, num(raw.sections[k])]));
  const sum = Object.values(sections).reduce((a, b) => a + b, 0);
  const total = raw.totalBytes != null ? num(raw.totalBytes) : sum, limit = num(raw.limitBytes) || LIMIT;
  const ai = raw.artifactsIndex;
  return { limit, total, sections, truncated: Boolean(raw.truncated) || total > limit, warnings: arr(raw.warnings).map(String), estimated: false,
    topSection: topSectionOf(sections, str(raw.topSection)),
    artifactsIndex: ai && typeof ai === "object" ? { shown: num(ai.shown), totalDeliverables: num(ai.totalDeliverables), collapsedMediaDirs: arr(ai.collapsedMediaDirs).map(String) } : null,
    links: arr(raw.links).map((l) => ({ label: str(l?.label), target: str(l?.path) || str(l?.url), url: Boolean(l?.url), load: l?.load === "inline" ? "inline" : "reference",
      bytes: num(l?.bytes), exists: l?.exists !== false, inlined: Boolean(l?.inlined) })) };
}

/**
 * The budget proj would render, for a proj without `contextBudget`: its render rules (renderBody's heading, links inlined in
 * order while each and all fit 8 KB) over the bodies read here. The contract part is a guess, so it says `estimated`.
 * @param {{ onboarding?: string, state?: string, memory?: string, onboardingFile?: string, stateFile?: string, memoryFile?: string,
 *   links?: { label: string, target?: string, url?: boolean, load?: string, body?: string | null }[], contract?: number }} input
 */
export function fallbackBudget(input) {
  const body = (title, file, text) => str(text).trim() ? utf8Bytes(`## ${title} (\`${file}\`)\n\n${str(text).replace(/\n+$/, "")}\n\n`) : 0;
  let used = 0;
  const links = arr(input.links).map((l) => {
    const bytes = l.body == null ? 0 : utf8Bytes(l.body);
    const inlined = l.load === "inline" && !l.url && l.body != null && bytes <= INLINE_MAX && used + bytes <= INLINE_MAX;
    if (inlined) used += bytes;
    return { label: str(l.label), target: str(l.target), url: Boolean(l.url), load: l.load === "inline" ? "inline" : "reference", bytes, exists: l.url || l.body != null, inlined,
      rendered: inlined ? utf8Bytes(`## Link: ${l.label}\n\n${str(l.body).replace(/\n+$/, "")}\n\n`) : 0 };
  });
  const sections = {
    contract: input.contract ?? CONTRACT_GUESS,
    openWork: 0,
    onboarding: body("Onboarding", input.onboardingFile ?? "ONBOARDING.md", input.onboarding),
    state: body("State", input.stateFile ?? "STATE.md", input.state),
    memory: body("Memory", input.memoryFile ?? "MEMORY.md", input.memory),
    inlineLinks: links.reduce((n, l) => n + l.rendered, 0),
    artifacts: 0,
  };
  const total = Object.values(sections).reduce((a, b) => a + b, 0);
  return { limit: LIMIT, total, sections, truncated: total > LIMIT, warnings: [], estimated: true, topSection: topSectionOf(sections), artifactsIndex: null,
    links: links.map(({ rendered, ...l }) => l) };
}

/** The bar's parts: each section's share of max(limit, total), in order, empty ones left out. */
export function segments(budget) {
  const whole = Math.max(budget.limit, budget.total) || 1;
  return SECTIONS.filter(([k]) => budget.sections[k] > 0).map(([k, label]) => ({ key: k, label, bytes: budget.sections[k], share: budget.sections[k] / whole }));
}

/** "ok", "warn" (past 90%) or "over" the limit. */
export const budgetLevel = (b) => b.total > b.limit ? "over" : b.total > b.limit * 0.9 ? "warn" : "ok";

/** The over-budget line: what proj does, and the section to trim first. "" while it fits. */
export function overBudgetText(b) {
  if (!b || (budgetLevel(b) !== "over" && !b.truncated)) return "";
  const top = b.topSection && SECTION_LABEL[b.topSection]
    ? ` Largest: ${SECTION_LABEL[b.topSection]} (${formatTokens(b.sections[b.topSection])}).`
    : "";
  return `Over ${formatTokens(b.limit)} (${kb(b.limit)} KB): proj truncates the agent's context.${top}`;
}

// What agents2 or another tool generates: shown, never written from here (the person's global rule).
const GENERATED = [".agents/", ".pi/agent/", ".codex/", ".claude/", ".config/opencode/", ".gemini/config/"];
const generated = (path, home) => Boolean(home) && GENERATED.some((g) => path.startsWith(`${home.replace(/\/+$/, "")}/${g}`));

const PREVIEW_MODES = ["markdown", "json", "image", "browser", "text", "binary"];
const CATEGORIES = ["deliverable", "media", "scratch"];
/** @type {[RegExp, string][]} */
const EXT_MODE = [
  [/\.(md|markdown|mdx)$/i, "markdown"], [/\.(json|jsonc|jsonl)$/i, "json"], [/\.html?$/i, "browser"],
  [/\.(png|jpe?g|gif|webp|bmp|ico|svg|avif|heic|tiff)$/i, "image"],
  [/\.(mp4|mov|webm|mkv|avi|m4v|mp3|wav|m4a|ogg|flac|aac|opus|pdf|zip|tar|gz|tgz|bz2|xz|7z|dmg|pkg|exe|bin|wasm|dylib|so|jar|sqlite|db|woff2?|ttf|otf|eot|psd|key|pages|numbers|docx?|xlsx?|pptx?)$/i, "binary"],
];

/** How a file previews: proj's `previewMode`, else from its extension (an older proj). A studio bundle opens in a browser. */
export function previewModeOf(f) {
  const named = str(f?.previewMode);
  if (PREVIEW_MODES.includes(named)) return named;
  if (f?.bundle) return "browser";
  const name = str(f?.name) || str(f?.relPath) || str(f?.absPath);
  return EXT_MODE.find(([re]) => re.test(name))?.[1] ?? "text";
}

/** A preview mode the page can read and write as text. */
export const isTextMode = (mode) => mode === "markdown" || mode === "json" || mode === "text" || mode === "browser";

/** proj's `files` entry as a row. Editable only where proj says so, it exists, it isn't a URL, nothing generates it, and it's text. */
function fileRow(f, group, home) {
  const abs = str(f?.absPath), url = str(f?.url), previewMode = url ? "browser" : previewModeOf(f);
  const broken = Boolean(f?.broken), bundle = Boolean(f?.bundle), exists = f?.exists !== false && !broken;
  return { name: str(f?.name) || str(f?.label) || abs.split("/").at(-1) || url, rel: str(f?.relPath), abs, url, bytes: num(f?.bytes), exists,
    editable: Boolean(f?.editable) && exists && !url && Boolean(abs) && !generated(abs, home) && !bundle && isTextMode(previewMode),
    group, label: str(f?.label), load: str(f?.load),
    mtimeMs: num(f?.mtimeMs), category: CATEGORIES.includes(str(f?.category)) ? str(f.category) : "deliverable", previewMode,
    isSymlink: Boolean(f?.isSymlink), linkTarget: str(f?.linkTarget), broken, bundle, childCount: num(f?.childCount),
    // An older proj says nothing: a file it listed with 0 bytes is empty.
    empty: f?.empty != null ? Boolean(f.empty) : exists && !url && !bundle && f?.bytes != null && num(f.bytes) === 0 };
}

export const CORE = ["project.json", "ONBOARDING.md", "STATE.md", "MEMORY.md", "hard-rules.md"];

/** `proj show --json` as the page's project. An older proj's show (manifest, projectDir, links) is read too, without a budget. */
export function normalizeShow(raw, home = "") {
  const m = raw?.manifest ?? {}, dir = str(raw?.dir) || str(raw?.projectDir);
  const cfg = raw?.config ?? {
    "lead.model": m.lead?.model, "workerDefaults.model": m.workerDefaults?.model, "herdr.workerMode": m.herdr?.workerMode,
    "herdr.defaultWorktree": m.herdr?.defaultWorktree, "herdr.spaceName": m.herdr?.spaceName, "policy.blockedModels": m.policy?.blockedModels ?? [],
  };
  const t = raw?.bootstrapTrust ?? null, b = raw?.bootstrap ?? null;
  const trust = t ? { state: str(t.state) || "none", configured: Boolean(t.configured), trusted: Boolean(t.trusted), mismatch: Boolean(t.mismatch), sha: str(t.sha256), path: str(t.path), reason: str(t.reason), approvedAt: str(t.approvedAt) }
    : { state: str(b?.state) || "none", configured: Boolean(m.bootstrap), trusted: b?.state === "trusted", mismatch: b?.state === "mismatch", sha: "", path: str(b?.path), reason: "", approvedAt: "" };
  const f = raw?.files;
  const files = f ? {
    core: arr(f.core).map((x) => fileRow(x, "core", home)),
    links: arr(f.links).map((x) => fileRow(x, "links", home)),
    artifacts: arr(f.artifacts).map((x) => fileRow(x, "artifacts", home)),
  } : {
    core: CORE.map((name) => fileRow({ name, relPath: name, absPath: dir ? `${dir}/${name}` : "", editable: name !== "project.json", exists: true }, "core", home)),
    links: arr(m.knowledge).map((k) => fileRow({ name: k.label, label: k.label, absPath: k.path, url: k.url, editable: true, load: k.load }, "links", home)),
    artifacts: [],
  };
  // project.json is proj's to write (proj config set): read-only here whatever an entry says.
  files.core = files.core.map((x) => x.name === "project.json" ? { ...x, editable: false } : x);
  return { slug: str(m.slug) || str(raw?.slug), name: str(m.name) || str(m.slug), summary: str(m.summary), dir, board: normalizeBoard(raw),
    folders: arr(m.folders).map((f) => typeof f === "string" ? f : str(f?.path)).filter(Boolean),
    plannotatorPath: str(raw?.plannotatorProjectPath) || str(m.plannotator?.projectPath) || dir,
    files: { core: files.core, links: files.links, artifacts: files.artifacts },
    onboardingFile: str(m.onboarding) || "ONBOARDING.md", stateFile: str(m.state) || "STATE.md", memoryFile: str(m.memory) || "MEMORY.md",
    knowledge: arr(m.knowledge).map((k) => ({ label: str(k.label), target: str(k.path) || str(k.url), url: Boolean(k.url), load: k.load === "inline" ? "inline" : "reference" })),
    config: Object.fromEntries(CONFIG_KEYS.map(({ key }) => [key, cfg[key]])), trust, budget: normalizeBudget(raw?.contextBudget),
    contextProfile: raw?.contextProfile ?? null,
    lead: raw?.lead ? { terminal: str(raw.lead.terminal), status: str(raw.lead.status) } : null, workers: arr(raw?.workers).length };
}

const SEGMENT = /^[a-z0-9._-]+$/i;

/**
 * Where a `commit:<repo>@<sha>` may live, most likely first: a folder named <repo>; <folder>/<rest> for
 * `<folderBase>-<rest>` (herdr-inbox -> herdr/inbox); a folder whose name shares a hyphen suffix; a sibling
 * <parent>/<repo> of any folder; then every other folder, and fallbackDir last.
 */
export function commitRepoCandidates(repo, folders = [], fallbackDir = "") {
  const dirs = arr(folders).map((f) => typeof f === "string" ? f : str(f?.path)).filter(Boolean).map((f) => f.replace(/\/+$/, "") || "/");
  const base = (f) => (f.split("/").filter(Boolean).at(-1) ?? "").toLowerCase();
  const repoLow = str(repo).toLowerCase(), safe = SEGMENT.test(repoLow) && repoLow !== "." && repoLow !== "..";
  const out = [];
  const add = (d) => { if (d && !out.includes(d)) out.push(d); };
  if (repoLow) {
    for (const f of dirs) if (base(f) === repoLow) add(f);
    for (const f of dirs) {
      const b = base(f), rest = repoLow.startsWith(`${b}-`) ? str(repo).slice(b.length + 1) : "";
      if (b && rest && SEGMENT.test(rest) && rest !== "." && rest !== "..") add(`${f}/${rest}`);
    }
    for (const f of dirs) { const b = base(f); if (b && (repoLow.endsWith(`-${b}`) || b.endsWith(`-${repoLow}`))) add(f); }
    if (safe) for (const parent of new Set(dirs.map((f) => f.slice(0, f.lastIndexOf("/"))).filter(Boolean))) add(`${parent}/${str(repo)}`);
  }
  for (const f of dirs) add(f);
  add(str(fallbackDir));
  return out;
}

/** A config value as its row shows it and as `proj config set` takes it back ("a, b" lists, "true"/"false"). */
export function configText(value) {
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "boolean") return value ? "true" : "false";
  return value == null ? "" : String(value);
}

/** `proj config set` argv for one key, or an error for one this page doesn't set. Lists go comma-joined, "" clears. */
export function configArgs(slug, key, value) {
  if (!editableKey(key)) return { error: key === "bootstrap" ? "Bootstrap is approved in a terminal: proj trust " + slug : `${key} isn't settable here.` };
  const spec = CONFIG_KEYS.find((k) => k.key === key), text = String(value ?? "").trim();
  if (spec.kind === "list") return { argv: ["config", "set", slug, key, text.split(",").map((s) => s.trim()).filter(Boolean).join(","), "--json"] };
  if (spec.kind === "bool" && text !== "true" && text !== "false") return { error: "Use true or false." };
  if (spec.kind === "choice" && !spec.choices.includes(text)) return { error: `Use ${spec.choices.join(", ")}.` };
  if (spec.kind === "text" && !text && key !== "herdr.spaceName") return { error: "It can't be empty." };
  return { argv: ["config", "set", slug, key, text, "--json"] };
}

/** The values a choice or switch row's picker offers; null for a row that opens an input. */
export function pickerChoices(spec) {
  if (spec?.kind === "bool") return ["true", "false"];
  if (spec?.kind === "choice") return [...spec.choices];
  return null;
}

/** A picker choice: the current value closes with no write; any other is the `proj config set` argv plus its status line. */
export function pickChoice(slug, key, current, chosen) {
  if (configText(current) === chosen) return { write: false };
  const { argv, error } = configArgs(slug, key, chosen);
  if (error) return { write: false, error };
  const label = CONFIG_KEYS.find((k) => k.key === key)?.label ?? key;
  return { write: true, argv, note: `Updated ${label} → ${chosen}` };
}

/** `proj link` argv flipping a link's load: inline <-> reference. */
export const linkArgs = (slug, label, load) => ["link", slug, label, "--load", load === "inline" ? "reference" : "inline", "--json"];
export const showArgs = (slug) => ["show", slug, "--json"];
export const LIST_ARGS = ["list", "--json"];

/** proj's error line ("Error [USAGE]: … Next: …") as one short sentence. */
export function cliError(res) {
  const text = `${str(res?.stderr)}\n${str(res?.stdout)}`.trim();
  const line = text.split("\n").find((l) => /^Error\b/.test(l)) ?? text.split("\n")[0] ?? "";
  return line.replace(/^Error \[[A-Z_]+\]:\s*/, "").replace(/\s*Next:.*$/, "").trim() || `proj exited with code ${res?.code ?? "?"}`;
}

/** Parsed JSON of a successful run, else null. */
export function parseJson(res) {
  if (!res || res.code !== 0) return null;
  try { return JSON.parse(res.stdout); } catch { return null; }
}

/** The project a mutation answered with, its budget folded into the one shown. */
export const withBudget = (project, raw) => {
  const budget = normalizeBudget(raw?.contextBudget);
  return budget ? { ...project, budget } : project;
};

/**
 * The project to show: the focused terminal's `project` label, else the space named as one of a project's spaces, else the
 * project whose folder (or ~/.projects/<slug>) holds `cwd`, the deepest first. Null: the page offers the list.
 * @param {{ label?: string, spaceName?: string, cwd?: string, projects: any[], root?: string }} at
 */
export function detectProject({ label = "", spaceName = "", cwd = "", projects, root = "" }) {
  const slugs = new Set(projects.map((p) => p.slug));
  if (label && slugs.has(label)) return { slug: label, by: "label" };
  const named = projects.find((p) => spaceName && (p.spaces.includes(spaceName) || p.name === spaceName));
  if (named) return { slug: named.slug, by: "space" };
  if (!cwd) return null;
  const under = (dir) => Boolean(dir) && (cwd === dir || cwd.startsWith(dir.replace(/\/+$/, "") + "/"));
  let best = null;
  for (const p of projects) {
    for (const dir of [...p.folders, root ? `${root}/${p.slug}` : ""]) {
      if (under(dir) && (!best || dir.length > best.len)) best = { slug: p.slug, by: "folder", len: dir.length };
    }
  }
  return best ? { slug: best.slug, by: best.by } : null;
}

/** The Plannotator project id whose root is `path` (also a combined one's), from `plannotator inbox projects --json`. */
export function plannotatorProjectId(raw, path) {
  for (const p of arr(raw?.projects)) {
    if (str(p.root) === path) return str(p.id);
    const c = arr(p.combined).find((x) => str(x.root) === path);
    if (c) return str(c.id);
  }
  return "";
}

/** The Inbox and the Board filtered to the project when Plannotator knows it, else across projects. */
export const inboxUrl = (base, id) => base ? (id ? `${base}/#project=${encodeURIComponent(id)}` : `${base}/`) : null;
export const boardUrl = (base, id) => base ? (id ? `${base}/#board&project=${encodeURIComponent(id)}` : `${base}/#board`) : null;

/** The commands that open a Plannotator link, tried in turn: Zen Browser first, then the default browser. */
/** @returns {[string, string[]][]} */
export const urlOpeners = (url) => [["open", ["-b", "app.zen-browser.zen", url]], ["open", [url]]];

// ---- Board (Cards tab) ----

const COLUMNS = ["backlog", "todo", "in_progress", "in_review", "done", "dropped"];
const OPEN_COLUMNS = new Set(["backlog", "todo", "in_progress", "in_review"]);

/** A card's worker chip: a terminal address with its name and status, from a string or proj's worker entry. */
function cardWorker(w) {
  if (typeof w === "string") return w ? { terminal: w, name: "", status: "" } : null;
  const terminal = str(w?.terminal) || str(w?.address);
  return terminal ? { terminal, name: str(w?.name) || str(w?.title), status: str(w?.status) } : null;
}

/** A card's artifact chip: its path as `open:<relPath>` takes it, from a string or an entry. */
function cardArtifact(a) {
  const rel = typeof a === "string" ? a : str(a?.relPath) || str(a?.path) || str(a?.absPath);
  return rel ? { rel, name: rel.split("/").filter(Boolean).at(-1) ?? rel } : null;
}

/**
 * `proj show`'s `board` as the Cards tab reads it. An older proj only has `boardAvailable` and `boardCounts`: no cards, and
 * `legacy` so the tab says to update proj rather than "nothing open". Workers with no `card` count as uncarded there.
 */
export function normalizeBoard(raw) {
  const b = raw?.board;
  if (b && typeof b === "object") {
    const cards = arr(b.cards).filter((c) => str(c?.id)).map((c) => ({
      id: str(c.id), title: str(c.title) || str(c.id), column: COLUMNS.includes(str(c.column)) ? str(c.column) : "todo", initiative: str(c.initiative),
      say: str(c.say), you: str(c.you).trim(), threadId: str(c.threadId) || str(c.thread_id), heardAt: str(c.heardAt), stale: Boolean(c.stale),
      workers: arr(c.workers).map(cardWorker).filter(Boolean), artifacts: arr(c.artifacts).map(cardArtifact).filter(Boolean),
    }));
    return { available: b.available !== false, legacy: false, boardUrl: str(b.boardUrl), counts: b.counts && typeof b.counts === "object" ? b.counts : {},
      staleCount: b.staleCount != null ? num(b.staleCount) : cards.filter((c) => c.stale).length, uncardedWorkers: num(b.uncardedWorkers), cards };
  }
  const workers = arr(raw?.workers);
  return { available: raw?.boardAvailable !== false && raw?.boardAvailable != null, legacy: true, boardUrl: "", counts: raw?.boardCounts && typeof raw.boardCounts === "object" ? raw.boardCounts : {},
    staleCount: 0, uncardedWorkers: workers.filter((w) => w && typeof w === "object" && !str(w.card)).length, cards: [] };
}

/** Open cards in three groups, each oldest-heard first: Needs you (in review, a `you` ask, or stale), In progress, Up next (todo, backlog). */
export function groupCards(board) {
  const open = arr(board?.cards).filter((c) => OPEN_COLUMNS.has(c.column));
  const at = (c) => Date.parse(c.heardAt) || 0;
  const sort = (xs) => xs.slice().sort((a, b) => at(a) - at(b));
  const needs = (c) => c.column === "in_review" || Boolean(c.you) || c.stale;
  return [
    { key: "needs", title: "Needs you", cards: sort(open.filter(needs)) },
    { key: "progress", title: "In progress", cards: sort(open.filter((c) => !needs(c) && c.column === "in_progress")) },
    { key: "next", title: "Up next", cards: sort(open.filter((c) => !needs(c) && (c.column === "todo" || c.column === "backlog"))) },
  ];
}

/** How many open cards the tab's label counts. */
export const openCardCount = (board) => arr(board?.cards).filter((c) => OPEN_COLUMNS.has(c.column)).length;

/** The amber dot on Cards: a stale card or one asking for the person. */
export const cardsNeedAttention = (board) => num(board?.staleCount) > 0 || arr(board?.cards).some((c) => OPEN_COLUMNS.has(c.column) && (c.stale || Boolean(c.you)));

/** "5m", "3h", "2d" since an ISO time; "" without one. */
export function relAge(iso, now = Date.now()) {
  const t = Date.parse(str(iso));
  if (!t) return "";
  const s = Math.max(0, Math.round((now - t) / 1000));
  return s < 60 ? "now" : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
}

/** A card's pill text, as the Board names its columns. */
export const columnLabel = (col) => ({ backlog: "Backlog", todo: "To do", in_progress: "In progress", in_review: "In review", done: "Done", dropped: "Dropped" })[col] ?? str(col).replace(/[_-]+/g, " ").trim().replace(/^./, (c) => c.toUpperCase());

/** A card or its thread on the Board, filtered to the project when known. */
export const cardBoardUrl = (base, projectId, cardId) => base ? `${base}/#board${projectId ? `&project=${encodeURIComponent(projectId)}` : ""}&card=${encodeURIComponent(cardId)}` : null;
export const threadUrl = (base, projectId, threadId) => base && threadId ? `${base}/#${projectId ? `project=${encodeURIComponent(projectId)}&` : ""}thread=${encodeURIComponent(threadId)}` : null;

// ---- Artifacts (Files tab) ----

/**
 * The artifacts the Files tab lists: all of them, newest first (no mtime last, then by path); a studio bundle's own files
 * hidden under its one row.
 * @param {any[]} artifacts
 */
export function visibleArtifacts(artifacts) {
  const list = arr(artifacts);
  const bundles = list.filter((a) => a.bundle && a.rel).map((a) => a.rel.replace(/\/+$/, "") + "/");
  const inBundle = (a) => !a.bundle && bundles.some((b) => a.rel.startsWith(b));
  return list.filter((a) => !inBundle(a))
    .slice().sort((a, b) => (b.mtimeMs || 0) - (a.mtimeMs || 0) || (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
}

/** A file row's badges: `empty`, `broken`, `→` for a symlink, `inline` for an inline link. */
export function fileBadges(f) {
  const b = [];
  if (f.load === "inline") b.push({ text: "inline", tone: "inline" });
  if (f.broken) b.push({ text: "broken", tone: "warn" });
  else if (f.empty) b.push({ text: "empty", tone: "dim" });
  if (f.isSymlink) b.push({ text: "→", tone: "dim" });
  return b;
}

/** A row's right-hand meta: a bundle's file count, a URL, missing, or its size. */
export function fileMeta(f) {
  if (f.url) return "url";
  if (f.bundle) return `${f.childCount} file${f.childCount === 1 ? "" : "s"}`;
  if (f.broken) return "broken";
  return f.exists !== false ? `${kb(f.bytes)}K` : "missing";
}

/**
 * Map a normalised `proj` project to the three root folders of the shared FileBrowser:
 * Core (flat), links/ (flat, using label and inline badge), and artifacts/ (nested folder tree via `buildTree`).
 * @param {any} project
 * @param {(entries: any[], opts: any) => any[]} buildTree
 */
export function projectFileRoots(project, buildTree) {
  if (!project?.files) return [];
  const fileNode = (id, name, f) => ({
    id,
    name,
    // A bundle opens as its index.html, so the browser card shows and "Open in browser" loads the studio.
    path: f.url ? undefined : f.bundle ? `${f.abs.replace(/\/+$/, "")}/index.html` : f.abs,
    url: f.url || undefined,
    kind: f.url ? "url" : "file",
    editable: Boolean(f.editable),
    exists: f.exists !== false,
    previewMode: f.previewMode,
    badges: fileBadges(f),
    meta: fileMeta(f),
    subtitle: f.isSymlink && f.linkTarget ? `→ ${f.linkTarget}` : undefined,
    icon: f.url ? "link" : f.bundle ? "app-window" : (f.editable ? "file-text" : "lock"),
    data: f,
  });

  const core = (project.files.core ?? []).map((f) => fileNode(`core:${f.abs || f.name}`, f.name, f));
  const links = (project.files.links ?? []).map((f) => fileNode(`link:${f.label || f.abs || f.url || f.name}`, f.label || f.name, f));
  const artifacts = buildTree(visibleArtifacts(project.files.artifacts ?? []), {
    stripPrefix: "artifacts/",
    idPrefix: "artdir:",
    relOf: (f) => f.rel || f.name,
    // Newest first inside each folder, as the list is.
    toNode: (f, name) => ({ ...fileNode(`art:${f.abs || f.rel || name}`, name, f), sort: -(f.mtimeMs || 0) }),
  });

  return [
    { id: "grp:core", name: "Core", kind: "folder", flat: false, children: core },
    { id: "grp:links", name: "links/", kind: "folder", flat: false, children: links },
    { id: "grp:artifacts", name: "artifacts/", kind: "folder", flat: false, children: artifacts },
  ];
}
