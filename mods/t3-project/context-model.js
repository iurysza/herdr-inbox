// Pure logic for the Project Context tab (`t3-project`): contextProfile normalization,
// Lead & Worker skill/category/tool/MCP toggle math mirroring `nexus` (`internal/domain/{skills,mcp}.go`),
// live worker argv parsing, startup doc rows, compiled prompt & tool/MCP explainer nodes, and Lead dirty-state tracking.
import { estTokens, formatTokens, formatTokensShort, formatTokensDetail } from "./model.js";
export { estTokens, formatTokens, formatTokensShort, formatTokensDetail };

export const DEFAULT_WORKER_CATEGORIES = ["development", "development-workflow"];

export const DEFAULT_TOOL_PATTERNS = [
  "plannotator*",
  "ask_user",
  "talkto_*",
  "cursor_cloud_*",
  "mpl_render",
  "create_visual_artifact",
  "choose_visual_artifact_direction",
  "Agent",
  "SubagentWorkflow",
  "get_subagent_result",
  "steer_subagent",
  "answer_subagent",
];

export const CONTEXT_MCP_MODE_KEYS = ["lead.mcp", "workerDefaults.mcp"];

export const CONTEXT_CONFIG_KEYS = [
  "lead.skillCategories",
  "lead.skills",
  "lead.excludeSkills",
  "lead.excludeTools",
  "lead.allowTools",
  "lead.mcp",
  "lead.mcpServers",
  "lead.excludeMcps",
  "workerDefaults.skillCategories",
  "workerDefaults.skills",
  "workerDefaults.excludeSkills",
  "workerDefaults.excludeTools",
  "workerDefaults.allowTools",
  "workerDefaults.mcp",
  "workerDefaults.mcpServers",
  "workerDefaults.excludeMcps",
];

const VALID_MCP_MODES = ["", "none", "assistant", "project"];

export const UNCATEGORIZED = "uncategorized";

const str = (v) => (typeof v === "string" ? v : "");
const arr = (v) => (Array.isArray(v) ? v : []);
const low = (v) => str(v).trim().toLowerCase();
const nonNegNum = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0);

const HARNESS_DISPLAY = {
  pi: "Pi",
  claude: "Claude",
  codex: "Codex",
  opencode: "OpenCode",
  gemini: "Gemini",
};

/** Display label for a harness id ("pi" -> "Pi", "claude" -> "Claude"). */
export function harnessDisplayName(harness) {
  const k = low(harness);
  if (!k) return "";
  return HARNESS_DISPLAY[k] ?? (k[0].toUpperCase() + k.slice(1));
}

function normalizeHarnessRole(rawRole, fallbackHarness = "") {
  const r = rawRole && typeof rawRole === "object" && !Array.isArray(rawRole) ? rawRole : {};
  const files = arr(r.files)
    .filter((f) => f && typeof f === "object" && (str(f.label).trim() || str(f.path).trim()))
    .map((f) => {
      const path = str(f.path).trim();
      const bytes = nonNegNum(f.bytes);
      const skippedReason = str(f.skippedReason).trim();
      const estimatedTokens = f.estimatedTokens != null && Number.isFinite(Number(f.estimatedTokens))
        ? Math.max(0, Math.round(Number(f.estimatedTokens)))
        : estTokens(bytes);
      return {
        label: str(f.label).trim() || basename(path),
        kind: str(f.kind).trim(),
        scope: str(f.scope).trim(),
        path,
        bytes,
        estimatedTokens,
        skippedReason,
      };
    });
  const totalBytes = r.totalBytes != null && Number.isFinite(Number(r.totalBytes))
    ? Math.max(0, Number(r.totalBytes))
    : files.reduce((n, f) => n + (f.skippedReason ? 0 : f.bytes), 0);
  const estimatedTokens = r.estimatedTokens != null && Number.isFinite(Number(r.estimatedTokens))
    ? Math.max(0, Math.round(Number(r.estimatedTokens)))
    : estTokens(totalBytes);
  return {
    harness: str(r.harness).trim() || fallbackHarness,
    totalBytes,
    estimatedTokens,
    files,
  };
}

function normalizeHarnessContext(raw, leadHarness = "", workerHarness = "") {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const re = raw.extensions && typeof raw.extensions === "object" && !Array.isArray(raw.extensions) ? raw.extensions : {};
  const local = arr(re.local)
    .filter((x) => x && typeof x === "object" && (str(x.name).trim() || str(x.path).trim()))
    .map((x) => {
      const path = str(x.path).trim();
      return { name: str(x.name).trim() || basename(path), path };
    });
  const packages = arr(re.packages)
    .filter((x) => x && typeof x === "object" && (str(x.name).trim() || str(x.source).trim()))
    .map((x) => {
      const source = str(x.source).trim();
      return {
        name: str(x.name).trim() || basename(source),
        source,
        extensionCount: nonNegNum(x.extensionCount),
        enabled: x.enabled !== false,
      };
    });
  const prompts = arr(raw.prompts)
    .filter((x) => x && typeof x === "object" && (str(x.name).trim() || str(x.path).trim()))
    .map((x) => {
      const path = str(x.path).trim();
      const bytes = nonNegNum(x.bytes);
      const estimatedTokens = x.estimatedTokens != null && Number.isFinite(Number(x.estimatedTokens))
        ? Math.max(0, Math.round(Number(x.estimatedTokens)))
        : estTokens(bytes);
      return {
        name: str(x.name).trim() || basename(path).replace(/\.md$/i, ""),
        scope: str(x.scope).trim(),
        path,
        bytes,
        estimatedTokens,
      };
    });
  return {
    lead: normalizeHarnessRole(raw.lead, leadHarness),
    workerDefaults: normalizeHarnessRole(raw.workerDefaults, workerHarness),
    extensions: {
      globalSettingsPath: str(re.globalSettingsPath).trim(),
      projectSettingsPath: str(re.projectSettingsPath).trim(),
      local,
      packages,
    },
    prompts,
  };
}

/** Pick the active role's harness context (`lead` for Lead target, `workerDefaults` for Worker defaults or live workers). */
export function activeHarnessContext(profile, target = "lead") {
  const hc = profile?.harnessContext;
  if (!hc) return null;
  return target === "lead" ? hc.lead : hc.workerDefaults;
}

/** Build a read-only FileBrowser file node for a harness instruction, settings, extension or prompt file. */
export function harnessFileNode(item, kind = "file") {
  const abs = str(item?.path).trim();
  if (!abs) return null;
  const rawName = str(item?.label || item?.name).trim() || basename(abs);
  const name = kind === "prompt" && !rawName.startsWith("/") ? `/${rawName}` : rawName;
  return {
    id: `harness:${kind}:${abs}`,
    kind: "file",
    name,
    path: abs,
    rel: abs,
    exists: true,
    editable: false,
    icon: "lock",
    data: { name, abs, harnessFile: true, harnessKind: kind },
  };
}

/**
 * FileBrowser file node for a crew's ROLE.md or MEMORY.md, or whatever file a context event names, given relative to the
 * project's folder. Null for a path that isn't under it.
 */
export function projectFileNode(projectDir, relPath) {
  const dir = str(projectDir).replace(/\/+$/, ""), rel = str(relPath).trim().replace(/^\.\//, "");
  if (!dir || !rel || rel.startsWith("/") || rel.split("/").includes("..")) return null;
  return {
    id: `ctxfile:${rel}`, kind: "file", name: rel, path: `${dir}/${rel}`, rel, exists: true, editable: false, icon: "file-text",
    data: { name: rel, abs: `${dir}/${rel}` },
  };
}

export function catKey(category) {
  const c = low(category);
  return c || UNCATEGORIZED;
}

function dedupeStrings(items) {
  const out = [];
  const seen = new Set();
  for (const raw of arr(items)) {
    const s = str(raw).trim();
    if (!s) continue;
    const k = s.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}

function sameList(a, b) {
  const aa = dedupeStrings(a);
  const bb = dedupeStrings(b);
  if (aa.length !== bb.length) return false;
  return aa.every((x, i) => x.toLowerCase() === bb[i].toLowerCase());
}

function sameSet(a, b) {
  const sa = new Set(dedupeStrings(a).map((x) => x.toLowerCase()));
  const sb = new Set(dedupeStrings(b).map((x) => x.toLowerCase()));
  if (sa.size !== sb.size) return false;
  for (const x of sa) if (!sb.has(x)) return false;
  return true;
}

/** Glob match supporting `*`, mirroring `nexus` `domain.matchToolPattern`. */
export function matchToolPattern(pattern, target) {
  const p = low(pattern);
  const t = low(target);
  let pi = 0, ti = 0, starIdx = -1, matchIdx = 0;
  while (ti < t.length) {
    if (pi < p.length && p[pi] === t[ti]) {
      pi++;
      ti++;
    } else if (pi < p.length && p[pi] === "*") {
      starIdx = pi;
      matchIdx = ti;
      pi++;
    } else if (starIdx !== -1) {
      pi = starIdx + 1;
      matchIdx++;
      ti = matchIdx;
    } else {
      return false;
    }
  }
  while (pi < p.length && p[pi] === "*") pi++;
  return pi === p.length;
}

function isExcludedEntryAllowed(entry, allowed) {
  const le = low(entry);
  for (const a of allowed) {
    const la = low(a);
    if (le === la || matchToolPattern(le, la) || matchToolPattern(la, le)) return true;
  }
  return false;
}

/** Mirror of `nexus` `domain.MCPNamespace`: `mcp__${sanitized}`. */
export function mcpNamespace(serverName) {
  return "mcp__" + str(serverName).replace(/[^A-Za-z0-9_]/g, "_");
}

/** Mirror of `nexus` `domain.MCPToolPattern`: `mcp__${sanitized}__*`. */
export function mcpToolPattern(serverName) {
  return `${mcpNamespace(serverName)}__*`;
}

/**
 * Pure mirror of `nexus` `domain.ResolveMCPSelection`.
 * @param {"lead"|"worker"} role
 * @param {string} mode
 * @param {string[]} servers
 * @param {string[]} exclude
 * @param {string[]} discovered
 */
export function resolveMcpSelection(role, mode, servers, exclude, discovered) {
  const normMode = str(mode).trim();
  const srvList = dedupeStrings(servers);
  const excList = dedupeStrings(exclude);
  const disc = dedupeStrings(discovered);
  if (srvList.length === 0 && (normMode === "none" || (role === "worker" && normMode === ""))) {
    return { enabled: [], disabled: [...disc], noMcp: true, excludeToolPatterns: [] };
  }
  const restrictive = srvList.length > 0 || excList.length > 0;
  const enabled = [];
  const disabled = [];
  for (const name of disc) {
    let on = true;
    if (srvList.length > 0) on = srvList.some((x) => low(x) === low(name));
    if (on && excList.some((x) => low(x) === low(name))) on = false;
    if (on) enabled.push(name);
    else disabled.push(name);
  }
  let noMcp = false;
  const excludeToolPatterns = [];
  if (restrictive && enabled.length === 0) {
    noMcp = true;
  } else if (disabled.length > 0) {
    for (const name of disabled) excludeToolPatterns.push(mcpToolPattern(name));
  }
  return { enabled, disabled, noMcp, excludeToolPatterns };
}

/** Mirror of `nexus` `domain.ResolveWorkerExcludeTools`. */
export function resolveExcludeTools(overrideExclude, allowTools, fallback = DEFAULT_TOOL_PATTERNS) {
  const base = dedupeStrings(overrideExclude);
  const src = base.length > 0 ? base : dedupeStrings(fallback);
  const allowed = dedupeStrings(allowTools);
  const out = [];
  const seen = new Set();
  for (const entry of src) {
    if (isExcludedEntryAllowed(entry, allowed)) continue;
    const k = entry.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(entry);
  }
  return out;
}

function skillMatchesSet(set, skill) {
  return set.has(low(skill.name)) || (Boolean(skill.dirName) && set.has(low(skill.dirName)));
}

function skillMatchesItem(item, skill) {
  const k = low(item);
  return k === low(skill.name) || (Boolean(skill.dirName) && k === low(skill.dirName));
}

/**
 * Pure mirror of `nexus` `domain.SelectSkills`.
 * @param {any[]} skills
 * @param {{ categories?: string[], explicitSkills?: string[], excludeSkills?: string[], allCategories?: boolean, noCategories?: boolean, defaultCategories?: string[] }} opts
 */
export function selectSkills(skills, opts = {}) {
  const defaults = dedupeStrings(opts.defaultCategories?.length ? opts.defaultCategories : DEFAULT_WORKER_CATEGORIES);
  const rawCats = dedupeStrings(opts.categories);
  const activeCats = new Set((rawCats.length > 0 || opts.noCategories ? rawCats : defaults).map(catKey));
  const explicit = new Set(dedupeStrings(opts.explicitSkills).map((s) => s.toLowerCase()));
  const excluded = new Set(dedupeStrings(opts.excludeSkills).map((s) => s.toLowerCase()));

  const out = [];
  for (const s of arr(skills)) {
    if (skillMatchesSet(excluded, s)) continue;
    const isExplicit = skillMatchesSet(explicit, s);
    if (s.manualOnly && !isExplicit) continue;
    if (s.projectLocal || isExplicit || opts.allCategories || activeCats.has(catKey(s.category))) {
      out.push(s);
    }
  }
  return out;
}

// Render asks for the same profile several times a frame; an answer from nexus is a new object, so its identity is the key.
let lastProfileRaw = null, lastProfile = null;

/** Normalize `nexus show --json`'s `contextProfile`; null when absent (older `nexus`). The result is shared: don't mutate it. */
export function normalizeContextProfile(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (raw === lastProfileRaw) return lastProfile;
  lastProfile = normalizeProfile(raw);
  lastProfileRaw = raw;
  return lastProfile;
}

function normalizeProfile(raw) {
  const skills = arr(raw.skills)
    .filter((s) => s && typeof s === "object" && (str(s.name).trim() || str(s.dirName).trim()))
    .map((s) => {
      const name = str(s.name).trim() || str(s.dirName).trim();
      return {
        name,
        dirName: str(s.dirName).trim() || name,
        category: catKey(s.category),
        manualOnly: Boolean(s.manualOnly),
        projectLocal: Boolean(s.projectLocal),
        path: str(s.path).trim(),
      };
    });
  const catSet = new Set(arr(raw.categories).map(catKey));
  for (const s of skills) catSet.add(s.category);
  const categories = [...catSet].sort();
  const defaultWorkerCategories = dedupeStrings(raw.defaultWorkerCategories).length
    ? dedupeStrings(raw.defaultWorkerCategories).map(catKey)
    : [...DEFAULT_WORKER_CATEGORIES];
  const knownTools = [];
  const seenKnownTools = new Set();
  for (const item of arr(raw.knownTools)) {
    if (!item || typeof item !== "object") continue;
    const pattern = str(item.pattern).trim();
    if (!pattern) continue;
    const k = pattern.toLowerCase();
    if (seenKnownTools.has(k)) continue;
    seenKnownTools.add(k);
    knownTools.push({
      pattern,
      summary: str(item.summary).trim(),
      workerDefaultReason: str(item.workerDefaultReason).trim(),
      envFlags: dedupeStrings(item.envFlags),
    });
  }
  const knownToolPatterns = dedupeStrings(raw.knownToolPatterns).length
    ? dedupeStrings(raw.knownToolPatterns)
    : (knownTools.length ? knownTools.map((t) => t.pattern) : [...DEFAULT_TOOL_PATTERNS]);

  const mcpServers = [];
  const seenMcps = new Set();
  for (const item of arr(raw.mcpServers)) {
    if (!item || typeof item !== "object") continue;
    const name = str(item.name).trim();
    if (!name) continue;
    const k = name.toLowerCase();
    if (seenMcps.has(k)) continue;
    seenMcps.add(k);
    mcpServers.push({
      name,
      namespace: str(item.namespace).trim() || mcpNamespace(name),
      toolPattern: str(item.toolPattern).trim() || mcpToolPattern(name),
      transport: str(item.transport).trim(),
      target: str(item.target).trim(),
      description: str(item.description).trim(),
      exposure: str(item.exposure).trim(),
      source: str(item.source).trim(),
      sourcePath: str(item.sourcePath).trim(),
    });
  }
  const mcpNames = mcpServers.map((s) => s.name);

  const rl = raw.lead && typeof raw.lead === "object" ? raw.lead : {};
  const leadCats = dedupeStrings(rl.skillCategories).map(catKey);
  const leadSkills = dedupeStrings(rl.skills);
  const leadExclude = dedupeStrings(rl.excludeSkills);
  const leadExTools = dedupeStrings(rl.excludeTools);
  const leadAllowTools = dedupeStrings(rl.allowTools);
  const leadMcp = str(rl.mcp).trim();
  const leadMcpServers = dedupeStrings(rl.mcpServers);
  const leadExcludeMcps = dedupeStrings(rl.excludeMcps);
  const leadFiltered = leadCats.length > 0 || leadSkills.length > 0 || leadExclude.length > 0;
  const leadResolved = Array.isArray(rl.resolvedSkills)
    ? dedupeStrings(rl.resolvedSkills)
    : selectSkills(skills, {
        categories: leadCats,
        explicitSkills: leadSkills,
        excludeSkills: leadExclude,
        allCategories: leadCats.length === 0,
      }).map((s) => s.name);
  const leadEffTools = Array.isArray(rl.effectiveExcludeTools)
    ? dedupeStrings(rl.effectiveExcludeTools)
    : (leadExTools.length ? resolveExcludeTools(leadExTools, leadAllowTools, []) : []);
  const leadMcpSel = resolveMcpSelection("lead", leadMcp, leadMcpServers, leadExcludeMcps, mcpNames);
  const leadResolvedMcps = Array.isArray(rl.resolvedMcps) ? dedupeStrings(rl.resolvedMcps) : leadMcpSel.enabled;
  const leadNoMcp = typeof rl.noMcp === "boolean" ? rl.noMcp : leadMcpSel.noMcp;

  const rw = raw.workerDefaults && typeof raw.workerDefaults === "object" ? raw.workerDefaults : {};
  const wCats = dedupeStrings(rw.skillCategories).map(catKey);
  const wEffCats = dedupeStrings(rw.effectiveSkillCategories).length
    ? dedupeStrings(rw.effectiveSkillCategories).map(catKey)
    : (wCats.length ? wCats : defaultWorkerCategories);
  const wSkills = dedupeStrings(rw.skills);
  const wExclude = dedupeStrings(rw.excludeSkills);
  const wExTools = dedupeStrings(rw.excludeTools);
  const wAllowTools = dedupeStrings(rw.allowTools);
  const wMcp = str(rw.mcp).trim() || "none";
  const wMcpServers = dedupeStrings(rw.mcpServers);
  const wExcludeMcps = dedupeStrings(rw.excludeMcps);
  const wResolved = Array.isArray(rw.resolvedSkills)
    ? dedupeStrings(rw.resolvedSkills)
    : selectSkills(skills, {
        categories: wEffCats,
        explicitSkills: wSkills,
        excludeSkills: wExclude,
        defaultCategories: defaultWorkerCategories,
      }).map((s) => s.name);
  const wEffTools = Array.isArray(rw.effectiveExcludeTools)
    ? dedupeStrings(rw.effectiveExcludeTools)
    : resolveExcludeTools(wExTools, wAllowTools, knownToolPatterns);
  const wMcpSel = resolveMcpSelection("worker", wMcp, wMcpServers, wExcludeMcps, mcpNames);
  const wResolvedMcps = Array.isArray(rw.resolvedMcps) ? dedupeStrings(rw.resolvedMcps) : wMcpSel.enabled;
  const wNoMcp = typeof rw.noMcp === "boolean" ? rw.noMcp : wMcpSel.noMcp;

  const harnessContext = normalizeHarnessContext(raw.harnessContext, str(rl.harness).trim(), str(rw.harness).trim());

  return {
    skills,
    categories,
    defaultWorkerCategories,
    knownToolPatterns,
    knownTools,
    mcpServers,
    harnessContext,
    lead: {
      harness: str(rl.harness).trim(),
      model: str(rl.model).trim(),
      skillMode: rl.skillMode === "filtered" || leadFiltered ? "filtered" : "all",
      skillCategories: leadCats,
      skills: leadSkills,
      excludeSkills: leadExclude,
      resolvedSkills: leadResolved,
      excludeTools: leadExTools,
      allowTools: leadAllowTools,
      effectiveExcludeTools: leadEffTools,
      mcp: leadMcp,
      mcpServers: leadMcpServers,
      excludeMcps: leadExcludeMcps,
      resolvedMcps: leadResolvedMcps,
      noMcp: leadNoMcp,
    },
    workerDefaults: {
      harness: str(rw.harness).trim(),
      model: str(rw.model).trim(),
      skillMode: "filtered",
      skillCategories: wCats,
      effectiveSkillCategories: wEffCats,
      skills: wSkills,
      excludeSkills: wExclude,
      resolvedSkills: wResolved,
      excludeTools: wExTools,
      allowTools: wAllowTools,
      effectiveExcludeTools: wEffTools,
      mcp: wMcp,
      mcpServers: wMcpServers,
      excludeMcps: wExcludeMcps,
      resolvedMcps: wResolvedMcps,
      noMcp: wNoMcp,
    },
  };
}

/** Fold `raw.contextProfile` from a `nexus config set --json` response onto `project`. */
export function withContextProfile(project, raw) {
  if (!project || !raw?.contextProfile) return project;
  return { ...project, contextProfile: raw.contextProfile };
}

/** Build validated `nexus config set <slug> <key> <value> --json` argv for any skill, tool or MCP config key. */
export function contextConfigArgs(slug, key, value) {
  const s = str(slug).trim();
  if (!s || s.startsWith("-") || /[\r\n\0]/.test(s)) return { error: "Invalid project slug." };
  if (!CONTEXT_CONFIG_KEYS.includes(key)) return { error: `${key} is not a skill, tool or MCP config key.` };
  if (CONTEXT_MCP_MODE_KEYS.includes(key)) {
    const mode = Array.isArray(value) ? str(value[0]).trim() : str(value).trim();
    if (!VALID_MCP_MODES.includes(mode)) {
      return { error: `${key} must be none, assistant, project or empty.` };
    }
    return { argv: ["config", "set", s, key, mode, "--json"] };
  }
  const rawItems = Array.isArray(value) ? value : str(value).split(",");
  const clean = [];
  const seen = new Set();
  for (const item of rawItems) {
    const p = str(item).trim();
    if (!p) continue;
    if (/[\x00-\x1f\x7f]/.test(p)) return { error: `${key} entry "${p}" contains a control character.` };
    if (p.includes("/") || p.includes("\\") || p.includes("..")) return { error: `${key} entry "${p}" must be a name or pattern, not a path.` };
    const k = p.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    clean.push(p);
  }
  return { argv: ["config", "set", s, key, clean.join(","), "--json"] };
}

// ---- Skill & category toggle transitions (exact match with nexus's SelectSkills) ----

function prefixOf(target) {
  return target === "lead" ? "lead" : "workerDefaults";
}

function targetProfileOf(profile, target) {
  return target === "lead" ? profile.lead : profile.workerDefaults;
}

function diffUpdates(prefix, before, after) {
  const updates = [];
  if ("mcp" in after) {
    const prev = str(before.mcp).trim();
    const next = str(after.mcp).trim();
    if (prev !== next) {
      updates.push({ key: `${prefix}.mcp`, value: next });
    }
  }
  for (const field of ["skillCategories", "skills", "excludeSkills", "excludeTools", "allowTools", "mcpServers", "excludeMcps"]) {
    if (!(field in after)) continue;
    const prev = before[field] ?? [];
    const next = after[field] ?? [];
    if (!sameList(prev, next)) {
      updates.push({ key: `${prefix}.${field}`, value: dedupeStrings(next) });
    }
  }
  return updates;
}

function sortInOrder(items, order) {
  const rank = new Map(order.map((c, i) => [catKey(c), i]));
  return dedupeStrings(items).sort((a, b) => {
    const ra = rank.has(catKey(a)) ? rank.get(catKey(a)) : 1e9;
    const rb = rank.has(catKey(b)) ? rank.get(catKey(b)) : 1e9;
    return ra - rb || a.localeCompare(b);
  });
}

/**
 * Compute minimal `nexus config set` updates to toggle one skill ON or OFF for `"lead"` or `"worker"`.
 * @returns {{ updates: { key: string, value: string[] }[], enabled: boolean }}
 */
export function toggleSkill(profile, target, skillName) {
  if (!profile || (target !== "lead" && target !== "worker")) return { updates: [], enabled: false };
  const skill = profile.skills.find((s) => skillMatchesItem(skillName, s));
  if (!skill) return { updates: [], enabled: false };
  const tp = targetProfileOf(profile, target);
  const resolved = new Set(tp.resolvedSkills.map(low));
  const wasOn = resolved.has(low(skill.name));
  const wantOn = !wasOn;
  const prefix = prefixOf(target);

  let cats = [...tp.skillCategories];
  let inc = [...tp.skills];
  let exc = [...tp.excludeSkills];
  const isLead = target === "lead";
  const effCats = isLead ? cats : tp.effectiveSkillCategories;
  const catIncluded = isLead
    ? (cats.length === 0 || cats.some((c) => catKey(c) === skill.category))
    : effCats.some((c) => catKey(c) === skill.category);

  if (wantOn) {
    exc = exc.filter((x) => !skillMatchesItem(x, skill));
    if (skill.manualOnly) {
      if (!inc.some((x) => skillMatchesItem(x, skill))) inc.push(skill.name);
    } else if (!catIncluded && !skill.projectLocal) {
      if (!inc.some((x) => skillMatchesItem(x, skill))) inc.push(skill.name);
    }
  } else {
    inc = inc.filter((x) => !skillMatchesItem(x, skill));
    if (!skill.manualOnly && (catIncluded || skill.projectLocal)) {
      if (!exc.some((x) => skillMatchesItem(x, skill))) exc.push(skill.name);
    }
  }

  return {
    updates: diffUpdates(prefix, tp, { skillCategories: cats, skills: inc, excludeSkills: exc }),
    enabled: wantOn,
  };
}

/**
 * Compute minimal `nexus config set` updates to toggle an entire category ON or OFF for `"lead"` or `"worker"`.
 * Mirrors `nexus` rules:
 * - Lead `"all"` mode toggling 1 category OFF writes `lead.skillCategories` with all other categories.
 * - Toggling a category ON clears its skills from `excludeSkills`.
 * - Worker defaults: empty `skillCategories` means `defaultWorkerCategories`; turning off the last active
 *   category keeps a non-empty `skillCategories` and excludes its skills so `nexus` never silently falls back.
 * @returns {{ updates: { key: string, value: string[] }[], enabled: boolean }}
 */
export function toggleCategory(profile, target, category) {
  if (!profile || (target !== "lead" && target !== "worker")) return { updates: [], enabled: false };
  const ck = catKey(category);
  const catSkills = profile.skills.filter((s) => s.category === ck);
  if (!catSkills.length) return { updates: [], enabled: false };
  const nonManual = catSkills.filter((s) => !s.manualOnly);
  const tp = targetProfileOf(profile, target);
  const resolved = new Set(tp.resolvedSkills.map(low));
  const enabledCount = catSkills.filter((s) => resolved.has(low(s.name))).length;
  const wantOn = enabledCount === 0;
  const prefix = prefixOf(target);
  const inCat = (item) => catSkills.some((s) => skillMatchesItem(item, s));

  let cats = [...tp.skillCategories];
  let inc = [...tp.skills];
  let exc = [...tp.excludeSkills];

  if (target === "lead") {
    if (wantOn) {
      exc = exc.filter((x) => !inCat(x));
      if (nonManual.length === 0) {
        for (const s of catSkills) {
          if (!inc.some((x) => skillMatchesItem(x, s))) inc.push(s.name);
        }
      } else if (cats.length > 0) {
        const liveCats = cats.filter((c) => {
          if (c === ck) return true;
          const cSkills = profile.skills.filter((s) => s.category === c && !s.manualOnly);
          if (!cSkills.length) return true;
          return cSkills.some((s) => !exc.some((x) => skillMatchesItem(x, s)));
        });
        const droppedSet = new Set(cats.filter((c) => !liveCats.includes(c)));
        if (droppedSet.size) {
          exc = exc.filter((x) => {
            const sk = profile.skills.find((s) => skillMatchesItem(x, s));
            return !sk || !droppedSet.has(sk.category) || sk.projectLocal;
          });
        }
        cats = sortInOrder([...liveCats, ck], profile.categories);
        inc = inc.filter((x) => !nonManual.some((s) => skillMatchesItem(x, s)));
        if (sameSet(cats, profile.categories)) cats = [];
      }
    } else {
      inc = inc.filter((x) => !inCat(x));
      if (cats.length === 0) {
        const others = profile.categories.filter((c) => c !== ck);
        if (others.length > 0) {
          cats = others;
          exc = exc.filter((x) => {
            const sk = profile.skills.find((s) => skillMatchesItem(x, s));
            return !sk || sk.category !== ck || sk.projectLocal;
          });
          for (const s of catSkills.filter((x) => x.projectLocal)) {
            if (!exc.some((x) => skillMatchesItem(x, s))) exc.push(s.name);
          }
        } else {
          for (const s of catSkills.filter((x) => !x.manualOnly || x.projectLocal)) {
            if (!exc.some((x) => skillMatchesItem(x, s))) exc.push(s.name);
          }
        }
      } else {
        const remaining = cats.filter((c) => c !== ck);
        if (remaining.length > 0) {
          cats = remaining;
          exc = exc.filter((x) => {
            const sk = profile.skills.find((s) => skillMatchesItem(x, s));
            return !sk || sk.category !== ck || sk.projectLocal;
          });
          for (const s of catSkills.filter((x) => x.projectLocal)) {
            if (!exc.some((x) => skillMatchesItem(x, s))) exc.push(s.name);
          }
        } else {
          // Keep `cats` non-empty with this category and exclude its skills so Lead does not revert to AllCategories.
          cats = [ck];
          for (const s of catSkills.filter((x) => !x.manualOnly || x.projectLocal)) {
            if (!exc.some((x) => skillMatchesItem(x, s))) exc.push(s.name);
          }
        }
      }
    }
    return {
      updates: diffUpdates(prefix, tp, { skillCategories: cats, skills: inc, excludeSkills: exc }),
      enabled: wantOn,
    };
  }

  // Worker defaults
  const effCats = [...tp.effectiveSkillCategories];
  if (wantOn) {
    exc = exc.filter((x) => !inCat(x));
    if (nonManual.length === 0) {
      for (const s of catSkills) {
        if (!inc.some((x) => skillMatchesItem(x, s))) inc.push(s.name);
      }
    } else {
      // Drop any placeholder category whose non-manual skills were all excluded (from turning off the last category).
      const liveCats = effCats.filter((c) => {
        if (c === ck) return true;
        const cSkills = profile.skills.filter((s) => s.category === c && !s.manualOnly);
        if (!cSkills.length) return true;
        return cSkills.some((s) => !exc.some((x) => skillMatchesItem(x, s)));
      });
      const droppedCats = effCats.filter((c) => !liveCats.includes(c));
      if (droppedCats.length) {
        const droppedSet = new Set(droppedCats);
        exc = exc.filter((x) => {
          const sk = profile.skills.find((s) => skillMatchesItem(x, s));
          return !sk || !droppedSet.has(sk.category) || sk.projectLocal;
        });
      }
      cats = sortInOrder([...liveCats, ck], profile.categories);
      inc = inc.filter((x) => !nonManual.some((s) => skillMatchesItem(x, s)));
      if (sameSet(cats, profile.defaultWorkerCategories)) cats = [];
    }
  } else {
    inc = inc.filter((x) => !inCat(x));
    const remaining = effCats.filter((c) => c !== ck);
    if (remaining.length > 0) {
      cats = sameSet(remaining, profile.defaultWorkerCategories) ? [] : sortInOrder(remaining, profile.categories);
      for (const s of catSkills.filter((x) => x.projectLocal)) {
        if (!exc.some((x) => skillMatchesItem(x, s))) exc.push(s.name);
      }
    } else {
      // Never write empty skillCategories when 0 categories remain, or nexus falls back to defaultWorkerCategories.
      cats = [ck];
      for (const s of catSkills.filter((x) => !x.manualOnly || x.projectLocal)) {
        if (!exc.some((x) => skillMatchesItem(x, s))) exc.push(s.name);
      }
    }
  }

  return {
    updates: diffUpdates(prefix, tp, { skillCategories: cats, skills: inc, excludeSkills: exc }),
    enabled: wantOn,
  };
}

/**
 * Compute minimal `nexus config set` updates to toggle a tool pattern excluded <-> allowed.
 * @returns {{ updates: { key: string, value: string[] }[], excluded: boolean }}
 */
export function toggleToolPattern(profile, target, pattern) {
  const pat = str(pattern).trim();
  if (!profile || !pat || (target !== "lead" && target !== "worker")) return { updates: [], excluded: false };
  const tp = targetProfileOf(profile, target);
  const prefix = prefixOf(target);
  const eff = tp.effectiveExcludeTools;
  const wasExcluded = eff.some((x) => low(x) === low(pat));
  const wantExcluded = !wasExcluded;

  let ex = [...tp.excludeTools];
  let al = [...tp.allowTools];

  if (target === "lead") {
    if (wantExcluded) {
      al = al.filter((a) => !isExcludedEntryAllowed(pat, [a]));
      if (!ex.some((x) => low(x) === low(pat))) ex.push(pat);
    } else {
      ex = ex.filter((x) => low(x) !== low(pat));
      const stillBlocked = resolveExcludeTools(ex, al, []).some((x) => isExcludedEntryAllowed(x, [pat]));
      if (stillBlocked && !al.some((a) => low(a) === low(pat))) al.push(pat);
      if (ex.length === 0) al = [];
    }
    return { updates: diffUpdates(prefix, tp, { excludeTools: ex, allowTools: al }), excluded: wantExcluded };
  }

  // Worker defaults
  const known = profile.knownToolPatterns;
  if (ex.length === 0) {
    const inKnown = known.some((x) => low(x) === low(pat));
    if (wantExcluded) {
      if (inKnown) {
        al = al.filter((a) => !isExcludedEntryAllowed(pat, [a]));
      } else {
        ex = dedupeStrings([...eff, pat]);
        al = [];
      }
    } else {
      if (!al.some((a) => low(a) === low(pat))) al.push(pat);
    }
  } else {
    if (wantExcluded) {
      al = al.filter((a) => !isExcludedEntryAllowed(pat, [a]));
      if (!ex.some((x) => low(x) === low(pat))) ex.push(pat);
      if (al.length === 0 && sameSet(ex, known)) ex = [];
    } else {
      const remaining = ex.filter((x) => low(x) !== low(pat));
      if (remaining.length > 0) {
        ex = remaining;
        const stillBlocked = resolveExcludeTools(ex, al, known).some((x) => isExcludedEntryAllowed(x, [pat]));
        if (stillBlocked && !al.some((a) => low(a) === low(pat))) al.push(pat);
      } else {
        // Keep excludeTools non-empty and allow this pattern so nexus doesn't fall back to all 12 built-in defaults.
        if (!al.some((a) => low(a) === low(pat))) al.push(pat);
      }
    }
  }

  return { updates: diffUpdates(prefix, tp, { excludeTools: ex, allowTools: al }), excluded: wantExcluded };
}

/**
 * Compute minimal `nexus config set` updates to toggle one MCP server ON or OFF for `"lead"` or `"worker"`,
 * mirroring `nexus` `domain.ResolveMCPSelection`.
 * @returns {{ updates: { key: string, value: string | string[] }[], enabled: boolean, dirtyKind: "mcps" }}
 */
export function toggleMcpServer(profile, target, serverName) {
  if (!profile || (target !== "lead" && target !== "worker")) {
    return { updates: [], enabled: false, dirtyKind: "mcps" };
  }
  const serversList = arr(profile.mcpServers);
  const srv = serversList.find((s) => low(s.name) === low(serverName));
  if (!srv) return { updates: [], enabled: false, dirtyKind: "mcps" };
  const name = srv.name;
  const discovered = serversList.map((s) => s.name);
  const tp = targetProfileOf(profile, target);
  const prefix = prefixOf(target);
  const resolved = new Set(arr(tp.resolvedMcps).map(low));
  const wasOn = resolved.has(low(name));
  const wantOn = !wasOn;

  let mcp = str(tp.mcp).trim();
  let allow = [...arr(tp.mcpServers)];
  let exclude = [...arr(tp.excludeMcps)];

  if (target === "lead") {
    if (wantOn) {
      if (allow.length === 0 && mcp === "none") {
        mcp = "";
        exclude = [];
        allow = [name];
      } else if (allow.length > 0) {
        exclude = exclude.filter((x) => low(x) !== low(name));
        if (!allow.some((x) => low(x) === low(name))) allow.push(name);
        if (mcp === "none") mcp = "";
        if (exclude.length === 0 && sameSet(allow, discovered)) allow = [];
      } else {
        exclude = exclude.filter((x) => low(x) !== low(name));
      }
    } else {
      if (allow.length > 0) {
        allow = allow.filter((x) => low(x) !== low(name));
        exclude = exclude.filter((x) => low(x) !== low(name));
        if (allow.length === 0) {
          mcp = "none";
          exclude = [];
        }
      } else {
        if (!exclude.some((x) => low(x) === low(name))) exclude.push(name);
      }
    }
    return {
      updates: diffUpdates(prefix, tp, { mcp, mcpServers: allow, excludeMcps: exclude }),
      enabled: wantOn,
      dirtyKind: "mcps",
    };
  }

  // Worker defaults
  if (wantOn) {
    if (allow.length === 0 && (mcp === "assistant" || mcp === "project")) {
      exclude = exclude.filter((x) => low(x) !== low(name));
    } else {
      exclude = exclude.filter((x) => low(x) !== low(name));
      if (!allow.some((x) => low(x) === low(name))) allow.push(name);
    }
  } else {
    if (allow.length > 0) {
      allow = allow.filter((x) => low(x) !== low(name));
      exclude = exclude.filter((x) => low(x) !== low(name));
      if (allow.length === 0 && (mcp === "assistant" || mcp === "project")) {
        mcp = "none";
        exclude = [];
      }
    } else if (mcp === "assistant" || mcp === "project") {
      if (!exclude.some((x) => low(x) === low(name))) exclude.push(name);
    }
  }

  return {
    updates: diffUpdates(prefix, tp, { mcp, mcpServers: allow, excludeMcps: exclude }),
    enabled: wantOn,
    dirtyKind: "mcps",
  };
}

// ---- A crew role's own settings (`crew/<id>/role.json`) ----

const CREW_SKILL_FIELDS = ["skillCategories", "skills", "excludeSkills"];
const BAD_ROLE = "role.json isn't valid JSON. Open it and fix it first.";

function parseRole(text) {
  try {
    const role = JSON.parse(text);
    return role && typeof role === "object" && !Array.isArray(role) ? role : null;
  } catch { return null; }
}

/** The folder of the template a role extends, on the machine its project is on; "" for none. */
export function crewTemplateDir(projectDir, roleText) {
  const base = /^(.+)\/\.projects\/[^/]+\/*$/.exec(str(projectDir))?.[1], id = str(parseRole(roleText)?.extends);
  return base && /^[a-z0-9][a-z0-9-]*$/.test(id) ? `${base}/.agents/crew/${id}` : "";
}

function profileWithSkills(profile, lists) {
  const effectiveSkillCategories = lists.skillCategories.map(catKey);
  const resolvedSkills = selectSkills(profile.skills, { categories: effectiveSkillCategories, explicitSkills: lists.skills, excludeSkills: lists.excludeSkills, noCategories: !effectiveSkillCategories.length }).map((s) => s.name);
  return { ...profile, workerDefaults: { ...profile.workerDefaults, ...lists, effectiveSkillCategories, resolvedSkills } };
}

/**
 * What a crew role runs with. As nexus merges it, a list in role.json replaces its template's, which replaces the Workers';
 * one left out is inherited, an empty one clears. `profile` stands in for the project's, its `workerDefaults` being this role's skills.
 * @param {any} profile @param {string} roleText @param {string | null} [templateText]
 */
export function crewSettings(profile, roleText, templateText = "") {
  const own = parseRole(roleText), template = parseRole(templateText) ?? {};
  if (!own) return { error: BAD_ROLE };
  const extend = str(own.extends).trim();
  // Guessing what it inherits could leave out the very value that was picked.
  if (extend && !parseRole(templateText)) return { error: `Couldn't read its template, ${extend}, so its settings can't be changed here.` };
  const harness = str(own.harness).trim() || str(template.harness).trim() || "pi";
  const base = { model: str(template.model).trim(), writes: str(template.writes).trim() || "none" };
  if (!profile) return { own, extends: extend, harness, base, profile: null, inherited: [], changed: false };
  const workers = profile.workerDefaults;
  const layer = (role, under) => Object.fromEntries(CREW_SKILL_FIELDS.map((f) => [f, Array.isArray(role[f]) ? dedupeStrings(role[f]) : under[f]]));
  const under = layer(template, { ...workers, skillCategories: workers.effectiveSkillCategories });
  return {
    own, extends: extend, harness, base: { ...base, ...under },
    profile: profileWithSkills(profile, layer(own, under)),
    inherited: profileWithSkills(profile, under).workerDefaults.resolvedSkills,
    changed: CREW_SKILL_FIELDS.some((f) => f in own),
  };
}

/** role.json with `changes` made and the rest as it was; a value that is what the role would inherit anyway (`base`) is left out. */
export function withRoleFields(text, changes, base = {}) {
  const role = parseRole(text);
  if (!role) return { error: BAD_ROLE };
  const next = { ...role };
  for (const [key, value] of Object.entries(changes)) {
    const inherits = value == null || value === "" || (Array.isArray(value) ? sameSet(value, base[key]) : value === base[key]);
    if (inherits) delete next[key];
    else next[key] = value;
  }
  return JSON.stringify(next) === JSON.stringify(role) ? { text } : { text: `${JSON.stringify(next, null, 2)}\n` };
}

/** role.json with one skill, or a whole category, turned on or off for this role alone. @param {"skill" | "category"} what */
export function toggleCrewSkills(text, profile, templateText, what, name) {
  const s = crewSettings(profile, text, templateText);
  if (s.error) return { error: s.error };
  if (!s.profile) return { error: "This nexus doesn't list skills. Update it and try again." };
  const { updates } = (what === "category" ? toggleCategory : toggleSkill)(s.profile, "worker", name);
  const changes = Object.fromEntries(updates.map((u) => [u.key.split(".")[1], u.value]));
  // The toggles write the Workers' defaults as an empty list, which in a role means no categories.
  if (changes.skillCategories && !changes.skillCategories.length) changes.skillCategories = profile.defaultWorkerCategories;
  return withRoleFields(text, changes, s.base);
}

/** role.json with the role's own skills gone: it follows its template and the Workers again. */
export const resetCrewSkills = (text) => withRoleFields(text, Object.fromEntries(CREW_SKILL_FIELDS.map((f) => [f, null])));

/** The skill the Chief works nexus with: it can't be turned off, by itself or with its category. */
export const CHIEF_SKILL = "projects";

/** toggleCategory for the Chief: CHIEF_SKILL's category turns off around it. */
export function toggleChiefCategory(profile, category) {
  const ck = catKey(category), all = profile?.skills.filter((s) => s.category === ck) ?? [], others = all.filter((s) => low(s.name) !== CHIEF_SKILL);
  if (others.length === all.length) return toggleCategory(profile, "lead", category);
  const isOn = (p, s) => p.lead.resolvedSkills.some((x) => low(x) === low(s.name)), enabled = !others.some((s) => isOn(profile, s));
  let next = profile;
  for (const s of others) {
    if (isOn(profile, s) === enabled || (enabled && s.manualOnly)) continue;
    const { updates } = toggleSkill(next, "lead", s.name);
    next = { ...next, lead: { ...next.lead, ...Object.fromEntries(updates.map((u) => [u.key.slice(5), u.value])) } };
  }
  const { skillCategories, skills, excludeSkills } = next.lead;
  return { updates: diffUpdates("lead", profile.lead, { skillCategories, skills, excludeSkills }), enabled };
}

export const THINKING = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
/** A model and the thinking level its `:level` ending sets, "" without one. */
export function splitModel(model) {
  const text = str(model).trim(), at = text.lastIndexOf(":"), level = text.slice(at + 1);
  return at > 0 && THINKING.includes(level) ? { base: text.slice(0, at), level } : { base: text, level: "" };
}

/** True when Lead or Worker defaults has any custom skill, tool or MCP override in project.json. */
export function hasCustomOverrides(profile, target) {
  if (!profile || (target !== "lead" && target !== "worker")) return false;
  const tp = targetProfileOf(profile, target);
  const mcpCustom = target === "lead"
    ? str(tp.mcp).trim() !== ""
    : (str(tp.mcp).trim() !== "" && str(tp.mcp).trim() !== "none");
  return tp.skillCategories.length > 0
    || tp.skills.length > 0
    || tp.excludeSkills.length > 0
    || tp.excludeTools.length > 0
    || tp.allowTools.length > 0
    || mcpCustom
    || arr(tp.mcpServers).length > 0
    || arr(tp.excludeMcps).length > 0;
}

/** Build the `nexus config set` clear list for Reset defaults on `"lead"` or `"worker"`. */
export function resetTargetUpdates(profile, target) {
  if (!profile || (target !== "lead" && target !== "worker")) return [];
  const tp = targetProfileOf(profile, target);
  const prefix = prefixOf(target);
  return diffUpdates(prefix, tp, {
    skillCategories: [],
    skills: [],
    excludeSkills: [],
    excludeTools: [],
    allowTools: [],
    mcp: target === "lead" ? "" : "none",
    mcpServers: [],
    excludeMcps: [],
  });
}

/** Ordered list of all tool patterns shown in Tool policy (known defaults + any custom configured entries). */
export function allToolPatterns(profile, extra = []) {
  return dedupeStrings([
    ...(profile?.knownToolPatterns ?? DEFAULT_TOOL_PATTERNS),
    ...(profile?.lead?.excludeTools ?? []),
    ...(profile?.lead?.allowTools ?? []),
    ...(profile?.workerDefaults?.excludeTools ?? []),
    ...(profile?.workerDefaults?.allowTools ?? []),
    ...extra,
  ]);
}

// ---- Live workers & argv parsing ----

function unwrapArgv(argv) {
  if (!Array.isArray(argv) || !argv.length) return [];
  let list = argv.filter((s) => typeof s === "string" && s.length > 0);
  if (list.length >= 4 && /(^|\/)(zsh|bash|sh)$/.test(list[0]) && /^-[a-z]*c$/.test(list[1])) {
    list = list.slice(4);
  }
  while (list.length > 1 && /(^|\/)env$/.test(list[0])) {
    list = list.slice(1);
    while (list.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(list[0])) list = list.slice(1);
  }
  return list;
}

function basename(p) {
  const s = str(p).replace(/\/+$/, "");
  const i = s.lastIndexOf("/");
  return i >= 0 ? s.slice(i + 1) : s;
}

/**
 * Live worker terminals for `project.slug`, excluding the Lead terminal.
 * @param {any[]} liveTerms
 * @param {string} slug
 * @param {string} [leadTerminal]
 * @param {any[]} [roomAgents]
 */
export function liveWorkerTargets(liveTerms, slug, leadTerminal = "", roomAgents = []) {
  const s = str(slug).trim();
  if (!s) return [];
  const leadAddr = str(leadTerminal).trim();
  const byAddr = new Map(arr(roomAgents).filter((a) => a?.terminal).map((a) => [a.terminal, a]));
  const out = [];
  for (const term of arr(liveTerms)) {
    if (!term || typeof term !== "object") continue;
    if (term.state && term.state !== "live") continue;
    if (str(term.labels?.project).trim() !== s) continue;
    const role = low(term.labels?.["project.role"]);
    const addr = str(term.address || term.id).trim();
    if (!addr || role === "lead" || (leadAddr && addr === leadAddr)) continue;
    const agent = byAddr.get(addr) ?? null;
    const label = str(term.labels?.["project.title"]).trim()
      || str(agent?.title).trim()
      || str(term.title).trim()
      || str(term.name).trim()
      || addr;
    out.push({ address: addr, label, term, agent });
  }
  return out;
}

/**
 * Parse a live worker terminal's `argv` (`--no-skills`, `--skill`, `--exclude-tools`, `--model`)
 * against `profile.skills` for read-only display.
 */
export function parseWorkerArgv(term, profile, roomAgent = null) {
  const rawArgv = Array.isArray(term?.argv) && term.argv.length
    ? term.argv
    : Array.isArray(term?.foreground?.argv) && term.foreground.argv.length
      ? term.foreground.argv
      : [];
  const argv = unwrapArgv(rawArgv);
  const hasArgv = argv.length > 0;
  const exe = hasArgv ? basename(argv[0]) : "";
  const harness = exe || str(term?.app || term?.agent || roomAgent?.harness || profile?.workerDefaults?.harness).trim();

  let model = "";
  let noSkills = false;
  let noMcp = false;
  const skillFlags = [];
  const excludeTools = [];

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--no-skills") {
      noSkills = true;
    } else if (a === "--no-mcp") {
      noMcp = true;
    } else if (a === "--skill" && i + 1 < argv.length) {
      skillFlags.push(argv[++i]);
    } else if (a.startsWith("--skill=")) {
      skillFlags.push(a.slice("--skill=".length));
    } else if (a === "--exclude-tools" && i + 1 < argv.length) {
      for (const p of argv[++i].split(",")) if (p.trim()) excludeTools.push(p.trim());
    } else if (a.startsWith("--exclude-tools=")) {
      for (const p of a.slice("--exclude-tools=".length).split(",")) if (p.trim()) excludeTools.push(p.trim());
    } else if (a === "--model" && i + 1 < argv.length) {
      model = argv[++i];
    } else if (a.startsWith("--model=")) {
      model = a.slice("--model=".length);
    }
  }

  model = model || str(roomAgent?.model || profile?.workerDefaults?.model).trim();
  const skills = profile?.skills ?? [];
  const defaultResolved = new Set((profile?.workerDefaults?.resolvedSkills ?? []).map(low));

  /** @type {string[]} */
  let resolvedSkills = [];
  /** @type {string[]} */
  let explicitSkills = [];
  let skillMode = "filtered";
  let inferred = false;

  if (!hasArgv) {
    inferred = true;
    resolvedSkills = [...(profile?.workerDefaults?.resolvedSkills ?? [])];
  } else if (!noSkills && skillFlags.length === 0) {
    skillMode = "all";
    resolvedSkills = skills.filter((s) => !s.manualOnly).map((s) => s.name);
  } else {
    const picked = new Set();
    const matchedNames = [];
    for (const flag of skillFlags) {
      const base = basename(flag);
      const hit = skills.find((s) => low(s.name) === low(flag) || low(s.dirName) === low(flag)
        || (base && (low(s.dirName) === low(base) || low(s.name) === low(base))));
      if (hit) {
        if (!picked.has(low(hit.name))) {
          picked.add(low(hit.name));
          matchedNames.push(hit.name);
          if (!defaultResolved.has(low(hit.name))) explicitSkills.push(hit.name);
        }
      } else if (base && base !== "skills" && !picked.has(low(base))) {
        picked.add(low(base));
        matchedNames.push(base);
        explicitSkills.push(base);
      }
    }
    if (!noSkills) {
      for (const s of skills) {
        if (!s.manualOnly && !picked.has(low(s.name))) {
          picked.add(low(s.name));
          matchedNames.push(s.name);
        }
      }
      skillMode = "all";
    }
    resolvedSkills = matchedNames;
  }

  const mcpServers = arr(profile?.mcpServers);
  const isMcpServerPattern = (pat) => /^mcp__[A-Za-z0-9_]+__\*$/i.test(pat)
    || mcpServers.some((s) => low(s.toolPattern) === low(pat));
  const nonMcpExcludeTools = excludeTools.filter((pat) => !isMcpServerPattern(pat));

  const effectiveExcludeTools = hasArgv
    ? dedupeStrings(nonMcpExcludeTools)
    : [...(profile?.workerDefaults?.effectiveExcludeTools ?? [])];

  if (!hasArgv) {
    noMcp = Boolean(profile?.workerDefaults?.noMcp);
  }
  /** @type {string[]} */
  const resolvedMcps = !hasArgv
    ? [...(profile?.workerDefaults?.resolvedMcps ?? [])]
    : noMcp
      ? []
      : mcpServers
          .filter((s) => !excludeTools.some((pat) => matchToolPattern(pat, s.toolPattern)))
          .map((s) => s.name);

  const diffChips = [];
  const defaultModel = str(profile?.workerDefaults?.model).trim();
  if (model && defaultModel && model !== defaultModel) {
    const shortM = model.split("/").at(-1)?.replace(/:(low|medium|high|xhigh)$/i, "") || model;
    diffChips.push(`model ${shortM}`);
  }
  if (hasArgv && skillMode === "all") {
    diffChips.push("--all-skills");
  } else if (explicitSkills.length > 0) {
    diffChips.push(`+${explicitSkills.length} skill${explicitSkills.length === 1 ? "" : "s"} by name`);
  }
  if (hasArgv && !sameSet(effectiveExcludeTools, profile?.workerDefaults?.effectiveExcludeTools ?? [])) {
    diffChips.push(effectiveExcludeTools.length === 0 ? "all tools allowed" : `${effectiveExcludeTools.length} tools excluded`);
  }
  if (hasArgv && mcpServers.length > 0 && !sameSet(resolvedMcps, profile?.workerDefaults?.resolvedMcps ?? [])) {
    diffChips.push(noMcp || resolvedMcps.length === 0 ? "--no-mcp" : `${resolvedMcps.length} MCP${resolvedMcps.length === 1 ? "" : "s"}`);
  }

  return {
    address: str(term?.address || term?.id).trim(),
    harness,
    model,
    noSkills,
    noMcp,
    skillMode,
    resolvedSkills,
    explicitSkills,
    effectiveExcludeTools,
    resolvedMcps,
    diffChips,
    inferred,
  };
}

// ---- Startup docs & Lead dirty tracking ----

/** True when a saved file is one of the startup docs that requires Reload Lead to take effect. */
export function isLeadContextDoc(file, project) {
  const name = str(file?.name || basename(file?.abs || file?.rel || "")).trim();
  if (!name) return false;
  const targets = new Set([
    "onboarding.md",
    "memory.md",
    "state.md",
    low(project?.onboardingFile),
    low(project?.memoryFile),
    low(project?.stateFile),
  ]);
  return targets.has(low(name));
}

/** Add a dirty item label without duplicates. */
export function addDirtyItem(state, label) {
  const item = str(label).trim();
  const prev = arr(state?.items);
  const items = item && !prev.includes(item) ? [...prev, item] : prev;
  return { dirty: true, items };
}

const LEAD_BASELINE_FIELDS = ["skillCategories", "skills", "excludeSkills", "excludeTools", "allowTools", "mcpServers", "excludeMcps"];
const GENERATED_SKILL_DIRS = [".agents/", ".pi/agent/", ".codex/", ".claude/", ".config/opencode/", ".gemini/config/"];

export function isGeneratedPath(absPath, homeDir) {
  const p = str(absPath).trim();
  const h = str(homeDir).trim().replace(/\/+$/, "");
  if (!p || !h) return false;
  return GENERATED_SKILL_DIRS.some((g) => p.startsWith(`${h}/${g}`));
}

function asProfile(profileOrRaw) {
  if (!profileOrRaw || typeof profileOrRaw !== "object") return null;
  if (profileOrRaw.lead && Array.isArray(profileOrRaw.skills) && Array.isArray(profileOrRaw.categories) && Array.isArray(profileOrRaw.mcpServers)) {
    return profileOrRaw;
  }
  return normalizeContextProfile(profileOrRaw);
}

/** Snapshot the Lead's skill/tool/MCP config fields (normalized & sorted) for baseline diffing. */
export function captureLeadBaseline(profileOrRaw) {
  const p = asProfile(profileOrRaw);
  if (!p?.lead) return null;
  const sortCI = (xs) => dedupeStrings(xs).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  return {
    model: str(p.lead.model),
    skillCategories: dedupeStrings(p.lead.skillCategories).map(catKey).sort(),
    skills: sortCI(p.lead.skills),
    excludeSkills: sortCI(p.lead.excludeSkills),
    excludeTools: sortCI(p.lead.excludeTools),
    allowTools: sortCI(p.lead.allowTools),
    mcp: str(p.lead.mcp).trim(),
    mcpServers: sortCI(p.lead.mcpServers),
    excludeMcps: sortCI(p.lead.excludeMcps),
  };
}

/**
 * Compute pending Lead context changes against `baseline` plus any saved startup doc edits.
 * @returns {{ dirty: boolean, items: string[], hasConfigChanges: boolean, hasDocChanges: boolean, docs: string[] }}
 */
export function computeLeadPending(baseline, profileOrRaw, dirtyDocs = []) {
  const docs = dedupeStrings(dirtyDocs);
  const p = asProfile(profileOrRaw);
  // A model is undone by setting it again: Revert covers the switches.
  const modelChanged = Boolean(baseline && p?.lead) && str(baseline.model) !== str(p.lead.model);
  let skillsChanged = false;
  let toolsChanged = false;
  let mcpsChanged = false;
  if (baseline && p?.lead) {
    skillsChanged = !sameSet(baseline.skillCategories, p.lead.skillCategories)
      || !sameSet(baseline.skills, p.lead.skills)
      || !sameSet(baseline.excludeSkills, p.lead.excludeSkills);
    toolsChanged = !sameSet(baseline.excludeTools, p.lead.excludeTools)
      || !sameSet(baseline.allowTools, p.lead.allowTools);
    mcpsChanged = str(baseline.mcp).trim() !== str(p.lead.mcp).trim()
      || !sameSet(baseline.mcpServers, p.lead.mcpServers)
      || !sameSet(baseline.excludeMcps, p.lead.excludeMcps);
  }
  const hasConfigChanges = skillsChanged || toolsChanged || mcpsChanged;
  const hasDocChanges = docs.length > 0;
  const items = [
    ...(modelChanged ? ["model"] : []),
    ...(skillsChanged ? ["skills"] : []),
    ...(toolsChanged ? ["tools"] : []),
    ...(mcpsChanged ? ["mcps"] : []),
    ...docs,
  ];
  return { dirty: items.length > 0, items, hasConfigChanges, hasDocChanges, docs };
}

/** Build minimal `nexus config set` updates to revert Lead skill/tool/MCP keys back to `baseline`. */
export function revertLeadUpdates(baseline, profileOrRaw) {
  const p = asProfile(profileOrRaw);
  if (!baseline || !p?.lead) return [];
  const updates = [];
  if (str(p.lead.mcp).trim() !== str(baseline.mcp).trim()) {
    updates.push({ key: "lead.mcp", value: str(baseline.mcp).trim() });
  }
  for (const field of LEAD_BASELINE_FIELDS) {
    const cur = p.lead[field] ?? [];
    const base = baseline[field] ?? [];
    if (!sameSet(cur, base)) {
      updates.push({ key: `lead.${field}`, value: dedupeStrings(base) });
    }
  }
  return updates;
}

/** Build a FileBrowser file node for a skill's `SKILL.md`; null when `skill.path` is absent. */
export function skillFileNode(skill, homeDir = "") {
  const abs = str(skill?.path).trim();
  if (!abs) return null;
  const name = str(skill?.name).trim() || str(skill?.dirName).trim() || "SKILL.md";
  const dirName = str(skill?.dirName).trim() || name;
  const editable = Boolean(skill?.projectLocal) && !isGeneratedPath(abs, homeDir);
  const label = `${name} · SKILL.md`;
  return {
    id: `skill:${dirName}`,
    kind: "file",
    name: label,
    path: abs,
    rel: abs,
    exists: true,
    editable,
    previewMode: "markdown",
    icon: editable ? "file-text" : "lock",
    data: { name: label, abs, previewMode: "markdown" },
  };
}

/** Build the startup doc rows for the "Loaded at startup" section. */
export function startupDocRows(project, isLead = true) {
  const b = project?.budget;
  if (!b) return [];
  const warnings = arr(b.warnings);
  const hasWarn = (fileName) => warnings.some((w) => w.toLowerCase().includes(low(fileName)));
  const findCore = (fileName) => arr(project?.files?.core).find((f) => low(f.name) === low(fileName)) ?? null;
  const links = arr(b.links);
  const inlinedCount = links.filter((l) => l.inlined).length;
  const ai = b.artifactsIndex;
  const artSrc = ai
    ? `${ai.shown} of ${ai.totalDeliverables} listed`
    : `${arr(project?.files?.artifacts).length} listed`;

  const onbName = project.onboardingFile || "ONBOARDING.md";
  const stateName = project.stateFile || "STATE.md";
  const memName = project.memoryFile || "MEMORY.md";

  const rows = [
    { key: "contract", label: "Contract", src: "generated by nexus", bytes: b.sections.contract ?? 0, generated: true, file: null, warn: false },
  ];
  if (isLead || (b.sections.openWork ?? 0) > 0) {
    rows.push({
      key: "openWork",
      label: "Open work",
      src: isLead ? "Inbox and Board" : "Lead only",
      bytes: b.sections.openWork ?? 0,
      generated: true,
      file: null,
      warn: false,
    });
  }
  rows.push(
    { key: "onboarding", label: onbName, src: "", bytes: b.sections.onboarding ?? 0, generated: false, file: findCore(onbName), fileName: onbName, warn: hasWarn(onbName) },
    { key: "state", label: stateName, src: "", bytes: b.sections.state ?? 0, generated: false, file: findCore(stateName), fileName: stateName, warn: hasWarn(stateName) },
    { key: "memory", label: memName, src: "", bytes: b.sections.memory ?? 0, generated: false, file: findCore(memName), fileName: memName, warn: hasWarn(memName) },
    { key: "inlineLinks", label: "Inline links", src: `${links.length} link${links.length === 1 ? "" : "s"}, ${inlinedCount} inlined`, bytes: b.sections.inlineLinks ?? 0, generated: true, file: null, warn: false },
    { key: "artifacts", label: "Artifacts", src: artSrc, bytes: b.sections.artifacts ?? 0, generated: true, file: null, warn: false },
  );
  return rows;
}

/** Build `nexus lead <slug> --focus --json` argv for waking an offline Lead. */
export function leadWakeArgs(slug) {
  const s = str(slug).trim();
  if (!s || s.startsWith("-") || /[\r\n\0]/.test(s)) return { error: "Missing or invalid project slug." };
  return { argv: ["lead", s, "--focus", "--json"] };
}

/** Build `nexus context <slug> --role <lead|worker> --write --json` argv for compiling a startup prompt preview. */
export function contextCompileArgs(slug, role = "worker") {
  const s = str(slug).trim();
  if (!s || s.startsWith("-") || /[\r\n\0]/.test(s)) return { error: "Missing or invalid project slug." };
  const r = role === "lead" ? "lead" : "worker";
  return { argv: ["context", s, "--role", r, "--write", "--json"] };
}

/** Normalize `nexus context --write --json` output; null when absent or missing `path`. */
export function normalizeCompiledPrompt(raw, fallbackRole = "worker") {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const abs = str(raw.path).trim();
  if (!abs) return null;
  const role = raw.role === "lead" ? "lead" : raw.role === "worker" ? "worker" : (fallbackRole === "lead" ? "lead" : "worker");
  const bytes = Number.isFinite(Number(raw.bytes)) ? Math.max(0, Number(raw.bytes)) : 0;
  const estimatedTokens = Number.isFinite(Number(raw.estimatedTokens)) ? Math.max(0, Number(raw.estimatedTokens)) : estTokens(bytes);
  const limitBytes = Number.isFinite(Number(raw.limitBytes)) ? Math.max(0, Number(raw.limitBytes)) : 0;
  const limitTokens = Number.isFinite(Number(raw.limitTokens)) ? Math.max(0, Number(raw.limitTokens)) : estTokens(limitBytes);
  return {
    slug: str(raw.slug).trim(),
    role,
    path: abs,
    bytes,
    estimatedTokens,
    limitBytes,
    limitTokens,
    truncated: Boolean(raw.truncated),
    warnings: arr(raw.warnings).map(String),
  };
}

/** Build a read-only FileBrowser markdown node for a compiled Lead or Worker startup prompt. */
export function compiledPromptNode(res) {
  const abs = str(res?.path).trim();
  if (!abs) return null;
  const role = res?.role === "lead" ? "lead" : "worker";
  const roleLabel = role === "lead" ? "Lead" : "Worker";
  const tokBytes = Number(res?.bytes) > 0 ? Number(res.bytes) : (Number(res?.estimatedTokens) > 0 ? Number(res.estimatedTokens) * 4 : 0);
  const tokSuffix = tokBytes > 0 ? ` (${formatTokens(tokBytes)})` : "";
  const name = `Compiled ${roleLabel} prompt${tokSuffix}`;
  return {
    id: `prompt:${role}`,
    kind: "file",
    name,
    path: abs,
    rel: abs,
    exists: true,
    editable: false,
    previewMode: "markdown",
    icon: "file-text",
    data: {
      name,
      abs,
      previewMode: "markdown",
      compiledPrompt: true,
      role,
      bytes: Number(res?.bytes) || 0,
      estimatedTokens: Number(res?.estimatedTokens) || estTokens(res?.bytes),
      limitBytes: Number(res?.limitBytes) || 0,
      limitTokens: Number(res?.limitTokens) || 0,
      truncated: Boolean(res?.truncated),
      warnings: arr(res?.warnings).map(String),
    },
  };
}

/**
 * Resolve deterministic tool policy metadata for `pattern` on the active target,
 * combining `contextProfile.knownTools` with a clean fallback for custom patterns.
 * @param {string} pattern
 * @param {any} profile
 * @param {{ target?: string, excluded?: boolean, liveInfo?: any }} [opts]
 */
export function resolveToolInfo(pattern, profile, opts = {}) {
  const pat = str(pattern).trim();
  const key = low(pat);
  const knownList = arr(profile?.knownTools);
  const meta = knownList.find((t) => low(t?.pattern) === key) ?? null;
  const isLive = Boolean(opts.liveInfo);
  const isLead = !isLive && opts.target === "lead";
  const excluded = Boolean(opts.excluded);

  let controllingField = "";
  if (isLive) {
    controllingField = "spawn argv (--exclude-tools)";
  } else if (isLead) {
    const lp = profile?.lead;
    if (excluded) controllingField = "lead.excludeTools";
    else if (arr(lp?.allowTools).some((a) => low(a) === key)) controllingField = "lead.allowTools";
    else controllingField = "lead.excludeTools (default: all allowed)";
  } else {
    const wp = profile?.workerDefaults;
    const customEx = arr(wp?.excludeTools);
    const customAl = arr(wp?.allowTools);
    const inKnown = Boolean(meta) || arr(profile?.knownToolPatterns).some((p) => low(p) === key);
    if (customEx.length > 0) {
      if (excluded) controllingField = "workerDefaults.excludeTools";
      else if (customAl.some((a) => low(a) === key)) controllingField = "workerDefaults.allowTools";
      else controllingField = "workerDefaults.excludeTools";
    } else if (inKnown) {
      controllingField = excluded
        ? "built-in worker default (override via workerDefaults.allowTools)"
        : "workerDefaults.allowTools";
    } else {
      controllingField = excluded ? "workerDefaults.excludeTools" : "workerDefaults.allowTools";
    }
  }

  return {
    pattern: pat,
    known: Boolean(meta),
    summary: str(meta?.summary).trim(),
    workerDefaultReason: str(meta?.workerDefaultReason).trim(),
    envFlags: dedupeStrings(meta?.envFlags),
    excluded,
    status: excluded ? "excluded" : "allowed",
    target: isLive ? "live" : (isLead ? "lead" : "worker"),
    targetLabel: isLive
      ? `Live worker${opts.liveInfo?.address ? ` (${opts.liveInfo.address})` : ""}`
      : (isLead ? "Lead" : "Workers"),
    controllingField,
    fallbackSummary: meta?.summary
      ? ""
      : `Custom tool pattern "${pat}" matched as a glob (* wildcard) against agent tool names.`,
  };
}

/** Build a read-only FileBrowser preview node for a tool policy explainer card (no disk I/O). */
export function toolInfoNode(pattern, profile, opts = {}) {
  const pat = str(pattern).trim();
  if (!pat) return null;
  const info = resolveToolInfo(pat, profile, opts);
  return {
    id: `tool:${low(pat)}`,
    kind: "url",
    name: pat,
    exists: true,
    editable: false,
    icon: "lock",
    data: { toolInfo: info },
  };
}

function formatSourcePath(sourcePath, homeDir = "", projectDir = "") {
  const p = str(sourcePath).trim();
  if (!p) return "";
  const pd = str(projectDir).trim().replace(/\/+$/, "");
  if (pd && p.startsWith(`${pd}/`)) return p.slice(pd.length + 1);
  const hd = str(homeDir).trim().replace(/\/+$/, "");
  if (hd && p.startsWith(`${hd}/`)) return `~/${p.slice(hd.length + 1)}`;
  return p;
}

/**
 * Resolve read-only MCP server metadata and active target status for the preview explainer card.
 * @param {string} serverName
 * @param {any} profile
 * @param {{ target?: string, enabled?: boolean, noMcp?: boolean, liveInfo?: any, homeDir?: string, projectDir?: string }} [opts]
 */
export function resolveMcpInfo(serverName, profile, opts = {}) {
  const rawName = str(serverName).trim();
  const key = low(rawName);
  const srv = arr(profile?.mcpServers).find((s) => low(s?.name) === key) ?? null;
  const name = srv?.name || rawName;
  const namespace = srv?.namespace || mcpNamespace(name);
  const toolPattern = srv?.toolPattern || mcpToolPattern(name);
  const isLive = Boolean(opts.liveInfo);
  const isLead = !isLive && opts.target === "lead";
  const enabled = Boolean(opts.enabled);
  const noMcp = Boolean(opts.noMcp);

  let controllingField = "";
  if (isLive) {
    controllingField = noMcp
      ? "spawn argv (--no-mcp)"
      : enabled
        ? "spawn argv (MCP enabled)"
        : `spawn argv (--exclude-tools ${toolPattern})`;
  } else if (isLead) {
    const lp = profile?.lead;
    const allow = arr(lp?.mcpServers);
    const exclude = arr(lp?.excludeMcps);
    const mode = str(lp?.mcp).trim();
    if (allow.length === 0 && mode === "none") {
      controllingField = "lead.mcp (none)";
    } else if (allow.length > 0) {
      controllingField = !enabled && exclude.some((x) => low(x) === key) ? "lead.excludeMcps" : "lead.mcpServers";
    } else if (!enabled) {
      controllingField = "lead.excludeMcps";
    } else {
      controllingField = "lead.excludeMcps (default: all enabled)";
    }
  } else {
    const wp = profile?.workerDefaults;
    const allow = arr(wp?.mcpServers);
    const exclude = arr(wp?.excludeMcps);
    const mode = str(wp?.mcp).trim() || "none";
    if (allow.length > 0) {
      controllingField = !enabled && exclude.some((x) => low(x) === key) ? "workerDefaults.excludeMcps" : "workerDefaults.mcpServers";
    } else if (mode === "assistant" || mode === "project") {
      controllingField = !enabled ? "workerDefaults.excludeMcps" : `workerDefaults.mcp (${mode})`;
    } else {
      controllingField = "workerDefaults.mcp (default: none · override via workerDefaults.mcpServers)";
    }
  }

  const sourcePath = str(srv?.sourcePath).trim();
  return {
    name,
    namespace,
    toolPattern,
    transport: str(srv?.transport).trim(),
    target: str(srv?.target).trim(),
    description: str(srv?.description).trim(),
    exposure: str(srv?.exposure).trim(),
    source: str(srv?.source).trim(),
    sourcePath,
    displaySourcePath: formatSourcePath(sourcePath, opts.homeDir, opts.projectDir),
    enabled,
    noMcp,
    status: enabled ? "enabled" : "disabled",
    targetKind: isLive ? "live" : (isLead ? "lead" : "worker"),
    targetLabel: isLive
      ? `Live worker${opts.liveInfo?.address ? ` (${opts.liveInfo.address})` : ""}`
      : (isLead ? "Lead" : "Workers"),
    controllingField,
  };
}

/** Build a read-only FileBrowser preview node for an MCP server explainer card (no disk I/O). */
export function mcpInfoNode(serverName, profile, opts = {}) {
  const rawName = str(serverName).trim();
  if (!rawName) return null;
  const info = resolveMcpInfo(rawName, profile, opts);
  return {
    id: `mcp:${low(info.name)}`,
    kind: "url",
    name: info.name,
    exists: true,
    editable: false,
    icon: "lock",
    data: { mcpInfo: info },
  };
}
