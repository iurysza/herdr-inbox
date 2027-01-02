// Pure unit checks for `context-model.js`: contextProfile normalization, all Lead & Worker
// skill/category/tool toggle transitions verified against `nexus` SelectSkills/ResolveWorkerExcludeTools
// semantics, live worker argv parsing, startup docs, and Lead dirty tracking.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const modelSrc = fs.readFileSync(path.join(__dirname, "model.js"), "utf8").replace(/^export /gm, "");
const modelCtx = vm.createContext({ Number, String, Array, Object, Math, JSON, RegExp, Boolean, Set, Map, encodeURIComponent });
vm.runInContext(modelSrc + "\nglobalThis.__tok = { estTokens, formatTokens, formatTokensShort, formatTokensDetail };", modelCtx);

const src = fs.readFileSync(path.join(__dirname, "context-model.js"), "utf8")
  .replace(/^import\s+\{[^}]+\}\s+from\s+["']\.\/model\.js["'];?\s*$/gm, "")
  .replace(/^export\s+\{[^}]+\};?\s*$/gm, "")
  .replace(/^export /gm, "");
const context = vm.createContext({ Number, String, Array, Object, Math, JSON, RegExp, Boolean, Set, Map, ...modelCtx.__tok });
vm.runInContext(
  src +
    "\nglobalThis.cm = { toggleChiefCategory, splitModel, DEFAULT_WORKER_CATEGORIES, DEFAULT_TOOL_PATTERNS, CONTEXT_MCP_MODE_KEYS, CONTEXT_CONFIG_KEYS, UNCATEGORIZED, estTokens, formatTokens, formatTokensShort, formatTokensDetail, catKey, matchToolPattern, resolveExcludeTools, mcpNamespace, mcpToolPattern, resolveMcpSelection, selectSkills, normalizeContextProfile, withContextProfile, contextConfigArgs, toggleSkill, toggleCategory, toggleToolPattern, toggleMcpServer, hasCustomOverrides, resetTargetUpdates, allToolPatterns, liveWorkerTargets, parseWorkerArgv, isLeadContextDoc, addDirtyItem, captureLeadBaseline, computeLeadPending, revertLeadUpdates, skillFileNode, harnessDisplayName, activeHarnessContext, projectFileNode, harnessFileNode, startupDocRows, leadWakeArgs, contextCompileArgs, normalizeCompiledPrompt, compiledPromptNode, resolveToolInfo, toolInfoNode, resolveMcpInfo, mcpInfoNode, crewSettings, crewTemplateDir, toggleCrewSkills, resetCrewSkills, withRoleFields };",
  context,
);
const cm = context.cm;
const plain = (x) => JSON.parse(JSON.stringify(x));
const eq = (a, b, msg) => assert.deepEqual(plain(a), plain(b), msg);

// Seed a realistic inventory matching nexus's context_profile_test.go + manual-only category.
const RAW_PROFILE = {
  skills: [
    { name: "activity-recap", dirName: "activity-recap", category: "research", manualOnly: true, projectLocal: false, path: "/h/.pi/agent/skills/activity-recap/SKILL.md" },
    { name: "coding-standards", dirName: "coding-standards", category: "development", manualOnly: false, projectLocal: false, path: "/h/.pi/agent/skills/coding-standards/SKILL.md" },
    { name: "deno", dirName: "deno", category: "development", manualOnly: false, projectLocal: false, path: "/h/.pi/agent/skills/deno/SKILL.md" },
    { name: "frontend-design", dirName: "frontend-design", category: "visual-media", manualOnly: false, projectLocal: false, path: "/h/.pi/agent/skills/frontend-design/SKILL.md" },
    { name: "git-worktrees", dirName: "git-worktrees", category: "development-workflow", manualOnly: false, projectLocal: false, path: "/h/.pi/agent/skills/git-worktrees/SKILL.md" },
    { name: "hidden-dev", dirName: "hidden-dev", category: "development", manualOnly: true, projectLocal: false, path: "/h/.pi/agent/skills/hidden-dev/SKILL.md" },
    { name: "local-helper", dirName: "local-helper", category: "uncategorized", manualOnly: false, projectLocal: true, path: "/h/.projects/ai/skills/local-helper/SKILL.md" },
    { name: "writing", dirName: "writing", category: "writing-style", manualOnly: false, projectLocal: false, path: "/h/.pi/agent/skills/writing/SKILL.md" },
  ],
  categories: ["development", "development-workflow", "research", "uncategorized", "visual-media", "writing-style"],
  defaultWorkerCategories: ["development", "development-workflow"],
  knownToolPatterns: ["plannotator*", "ask_user", "talkto_*", "mpl_render"],
  knownTools: [
    {
      pattern: "plannotator*",
      summary: "Plannotator Inbox questions, Board cards and agent review tools.",
      workerDefaultReason: "The Lead owns the Inbox and Board; workers report via nexus report instead.",
      envFlags: ["PLANNOTATOR_INBOX_TOOL=0", "PLANNOTATOR_AGENT_TOOL=0"],
    },
    {
      pattern: "ask_user",
      summary: "Blocking question prompt shown to Iury in the agent pane.",
      workerDefaultReason: "Workers run unattended; questions go to the Lead, which routes them to the Inbox.",
    },
    {
      pattern: "talkto_*",
      summary: "TalkTo channels and direct messages shared with other agents and people.",
      workerDefaultReason: "External messaging stays with the Lead or Chief (single deliverer).",
    },
    {
      pattern: "mpl_render",
      summary: "Render matplotlib charts to images.",
      workerDefaultReason: "Rarely needed for code work; trimmed to keep the worker prompt small.",
    },
  ],
  mcpServers: [
    {
      name: "cloudflare-docs",
      namespace: "mcp__cloudflare_docs",
      toolPattern: "mcp__cloudflare_docs__*",
      transport: "http",
      target: "https://docs.mcp.cloudflare.com/mcp",
      description: "Cloudflare developer documentation",
      exposure: "codemode",
      source: "global",
      sourcePath: "/h/.pi/agent/mcp.json",
    },
    {
      name: "notion",
      namespace: "mcp__notion",
      toolPattern: "mcp__notion__*",
      transport: "http",
      target: "https://mcp.notion.com/mcp",
      exposure: "codemode",
      source: "global",
      sourcePath: "/h/.pi/agent/mcp.json",
    },
    {
      name: "tldraw",
      namespace: "mcp__tldraw",
      toolPattern: "mcp__tldraw__*",
      transport: "stdio",
      target: "npx -y @tldraw/mcp",
      exposure: "direct",
      source: "project",
      sourcePath: "/h/.projects/ai/.pi/mcp.json",
    },
  ],
  lead: {
    harness: "pi",
    model: "agy/gemini-4-neon:high",
    skillMode: "all",
    skillCategories: [],
    skills: [],
    excludeSkills: [],
    resolvedSkills: ["coding-standards", "deno", "frontend-design", "git-worktrees", "local-helper", "writing"],
    excludeTools: [],
    allowTools: [],
    effectiveExcludeTools: [],
    mcp: "",
    mcpServers: [],
    excludeMcps: [],
    resolvedMcps: ["cloudflare-docs", "notion", "tldraw"],
    noMcp: false,
  },
  workerDefaults: {
    harness: "pi",
    model: "claude-code/claude-opus-5-5:high",
    skillMode: "filtered",
    skillCategories: [],
    effectiveSkillCategories: ["development", "development-workflow"],
    skills: [],
    excludeSkills: [],
    resolvedSkills: ["coding-standards", "deno", "git-worktrees", "local-helper"],
    excludeTools: [],
    allowTools: [],
    effectiveExcludeTools: ["plannotator*", "ask_user", "talkto_*", "mpl_render"],
    mcp: "none",
    mcpServers: [],
    excludeMcps: [],
    resolvedMcps: [],
    noMcp: true,
  },
};

// Helper: apply config updates to a profile and re-resolve exactly as `nexus` `buildContextProfile` does!
function applyUpdates(profile, updates) {
  const next = plain(profile);
  for (const { key, value } of updates) {
    const [section, field] = key.split(".");
    if (field === "mcp") {
      next[section][field] = section === "workerDefaults" && !String(value || "").trim() ? "none" : String(value || "").trim();
    } else {
      next[section][field] = [...value];
    }
  }
  const mcpNames = (next.mcpServers || []).map((s) => s.name);
  const l = next.lead;
  const leadFiltered = l.skillCategories.length > 0 || l.skills.length > 0 || l.excludeSkills.length > 0;
  l.skillMode = leadFiltered ? "filtered" : "all";
  l.resolvedSkills = cm
    .selectSkills(next.skills, {
      categories: l.skillCategories,
      explicitSkills: l.skills,
      excludeSkills: l.excludeSkills,
      allCategories: l.skillCategories.length === 0,
    })
    .map((s) => s.name);
  l.effectiveExcludeTools = l.excludeTools.length ? cm.resolveExcludeTools(l.excludeTools, l.allowTools, []) : [];
  const leadMcpSel = cm.resolveMcpSelection("lead", l.mcp, l.mcpServers, l.excludeMcps, mcpNames);
  l.resolvedMcps = leadMcpSel.enabled;
  l.noMcp = leadMcpSel.noMcp;

  const w = next.workerDefaults;
  w.effectiveSkillCategories = w.skillCategories.length ? [...w.skillCategories] : [...next.defaultWorkerCategories];
  w.resolvedSkills = cm
    .selectSkills(next.skills, {
      categories: w.effectiveSkillCategories,
      explicitSkills: w.skills,
      excludeSkills: w.excludeSkills,
      defaultCategories: next.defaultWorkerCategories,
    })
    .map((s) => s.name);
  w.effectiveExcludeTools = cm.resolveExcludeTools(w.excludeTools, w.allowTools, next.knownToolPatterns);
  const wMcpSel = cm.resolveMcpSelection("worker", w.mcp, w.mcpServers, w.excludeMcps, mcpNames);
  w.resolvedMcps = wMcpSel.enabled;
  w.noMcp = wMcpSel.noMcp;
  return cm.normalizeContextProfile(next);
}

// ---- 1. normalizeContextProfile & contextConfigArgs ----
{
  assert.equal(cm.normalizeContextProfile(null), null);
  assert.equal(cm.normalizeContextProfile("bad"), null);
  const p = cm.normalizeContextProfile(RAW_PROFILE);
  assert.equal(p.skills.length, 8);
  assert.equal(p.lead.skillMode, "all");
  eq(p.workerDefaults.effectiveSkillCategories, ["development", "development-workflow"]);
  assert.equal(cm.hasCustomOverrides(p, "lead"), false);
  assert.equal(cm.hasCustomOverrides(p, "worker"), false);
  assert.equal(cm.normalizeContextProfile(RAW_PROFILE), p, "the same answer is normalized once");
  const edited = cm.normalizeContextProfile({ ...RAW_PROFILE, skills: RAW_PROFILE.skills.slice(1) });
  assert.equal(edited.skills.length, 7, "a new answer is normalized again");
  assert.notEqual(cm.normalizeContextProfile(RAW_PROFILE), edited, "switching back recomputes");

  // Older/partial payload without resolvedSkills computes them accurately
  const partial = cm.normalizeContextProfile({
    skills: RAW_PROFILE.skills,
    lead: { excludeSkills: ["writing"] },
    workerDefaults: { allowTools: ["mpl_render"] },
  });
  assert.equal(partial.lead.skillMode, "filtered");
  assert.ok(!partial.lead.resolvedSkills.includes("writing"));
  assert.ok(!partial.workerDefaults.effectiveExcludeTools.includes("mpl_render"));

  // contextConfigArgs validation for all 16 keys (10 skill/tool + 6 MCP)
  assert.equal(cm.CONTEXT_CONFIG_KEYS.length, 16);
  for (const key of cm.CONTEXT_CONFIG_KEYS) {
    if (cm.CONTEXT_MCP_MODE_KEYS.includes(key)) {
      for (const mode of ["", "none", "assistant", "project"]) {
        eq(cm.contextConfigArgs("ai", key, mode).argv, ["config", "set", "ai", key, mode, "--json"]);
      }
      assert.ok(cm.contextConfigArgs("ai", key, "all").error, `${key} rejects invalid mode`);
    } else {
      const r = cm.contextConfigArgs("ai", key, [" alpha ", "beta", "Alpha"]);
      eq(r.argv, ["config", "set", "ai", key, "alpha,beta", "--json"]);
    }
  }
  eq(cm.contextConfigArgs("ai", "lead.excludeSkills", []).argv, ["config", "set", "ai", "lead.excludeSkills", "", "--json"]);
  assert.ok(cm.contextConfigArgs("-bad", "lead.skills", ["a"]).error);
  assert.ok(cm.contextConfigArgs("ai", "bootstrap", ["a"]).error);
  assert.ok(cm.contextConfigArgs("ai", "lead.skills", ["../evil"]).error);
  assert.ok(cm.contextConfigArgs("ai", "lead.skills", ["a/b"]).error);
  assert.ok(cm.contextConfigArgs("ai", "lead.skills", ["bad\nchar"]).error);
}

// ---- 2. Lead skill & category toggle transitions ----
{
  let p = cm.normalizeContextProfile(RAW_PROFILE);

  // 2a. Lead "all" mode toggling 1 non-manual skill OFF -> minimal write to lead.excludeSkills
  let r = cm.toggleSkill(p, "lead", "writing");
  assert.equal(r.enabled, false);
  eq(r.updates, [{ key: "lead.excludeSkills", value: ["writing"] }]);
  p = applyUpdates(p, r.updates);
  assert.equal(p.lead.skillMode, "filtered");
  assert.ok(!p.lead.resolvedSkills.includes("writing"));
  assert.equal(cm.hasCustomOverrides(p, "lead"), true);

  // Toggle writing back ON -> clears lead.excludeSkills -> back to "all" mode!
  r = cm.toggleSkill(p, "lead", "writing");
  assert.equal(r.enabled, true);
  eq(r.updates, [{ key: "lead.excludeSkills", value: [] }]);
  p = applyUpdates(p, r.updates);
  assert.equal(p.lead.skillMode, "all");
  assert.ok(p.lead.resolvedSkills.includes("writing"));

  // 2b. Toggle a manualOnly skill ON -> adds to lead.skills; toggle OFF -> clears lead.skills
  r = cm.toggleSkill(p, "lead", "hidden-dev");
  assert.equal(r.enabled, true);
  eq(r.updates, [{ key: "lead.skills", value: ["hidden-dev"] }]);
  p = applyUpdates(p, r.updates);
  assert.ok(p.lead.resolvedSkills.includes("hidden-dev"));

  r = cm.toggleSkill(p, "lead", "hidden-dev");
  assert.equal(r.enabled, false);
  eq(r.updates, [{ key: "lead.skills", value: [] }]);
  p = applyUpdates(p, r.updates);
  assert.ok(!p.lead.resolvedSkills.includes("hidden-dev"));
  assert.equal(p.lead.skillMode, "all");

  // 2c. Lead "all" mode toggling 1 category OFF -> writes lead.skillCategories with all other categories
  r = cm.toggleCategory(p, "lead", "development");
  assert.equal(r.enabled, false);
  eq(r.updates, [{ key: "lead.skillCategories", value: ["development-workflow", "research", "uncategorized", "visual-media", "writing-style"] }]);
  p = applyUpdates(p, r.updates);
  assert.ok(!p.lead.resolvedSkills.includes("coding-standards"));
  assert.ok(!p.lead.resolvedSkills.includes("deno"));
  assert.ok(p.lead.resolvedSkills.includes("writing"));

  // Turning development back ON -> normalizes lead.skillCategories back to [] ("all" mode!)
  r = cm.toggleCategory(p, "lead", "development");
  assert.equal(r.enabled, true);
  eq(r.updates, [{ key: "lead.skillCategories", value: [] }]);
  p = applyUpdates(p, r.updates);
  assert.equal(p.lead.skillMode, "all");
  assert.ok(p.lead.resolvedSkills.includes("coding-standards"));

  // 2d. Toggling category with projectLocal skill OFF excludes local-helper so SelectSkills truly disables it
  r = cm.toggleCategory(p, "lead", "uncategorized");
  p = applyUpdates(p, r.updates);
  assert.ok(!p.lead.resolvedSkills.includes("local-helper"), "projectLocal skill excluded when its category is toggled off");
  r = cm.toggleCategory(p, "lead", "uncategorized");
  p = applyUpdates(p, r.updates);
  assert.ok(p.lead.resolvedSkills.includes("local-helper"), "toggling category back on clears excludeSkills");
  assert.equal(p.lead.skillMode, "all");

  // 2e. Toggling a manual-only category (research -> activity-recap) ON and OFF
  r = cm.toggleCategory(p, "lead", "research");
  assert.equal(r.enabled, true);
  p = applyUpdates(p, r.updates);
  assert.ok(p.lead.resolvedSkills.includes("activity-recap"));
  r = cm.toggleCategory(p, "lead", "research");
  assert.equal(r.enabled, false);
  p = applyUpdates(p, r.updates);
  assert.ok(!p.lead.resolvedSkills.includes("activity-recap"));

  // 2f. Toggling ALL categories OFF on Lead -> 0 resolved skills (never silently reverts to AllCategories)
  for (const cat of ["development", "development-workflow", "uncategorized", "visual-media", "writing-style"]) {
    const step = cm.toggleCategory(p, "lead", cat);
    p = applyUpdates(p, step.updates);
  }
  eq(p.lead.resolvedSkills, [], "Lead reaches 0 resolved skills without reverting to all");

  // Now toggle ONE category (visual-media) ON -> prunes dead placeholder and resolves ONLY visual-media!
  r = cm.toggleCategory(p, "lead", "visual-media");
  p = applyUpdates(p, r.updates);
  eq(p.lead.resolvedSkills, ["frontend-design"]);
}

// ---- 3. Worker defaults skill & category toggle transitions ----
{
  let p = cm.normalizeContextProfile(RAW_PROFILE);

  // 3a. Empty skillCategories means defaultWorkerCategories; turning off "development" writes remaining category!
  let r = cm.toggleCategory(p, "worker", "development");
  assert.equal(r.enabled, false);
  eq(r.updates, [{ key: "workerDefaults.skillCategories", value: ["development-workflow"] }]);
  p = applyUpdates(p, r.updates);
  eq(p.workerDefaults.resolvedSkills, ["git-worktrees", "local-helper"]);

  // 3b. Turning off the last active category ("development-workflow") keeps non-empty skillCategories + excludes its skills!
  r = cm.toggleCategory(p, "worker", "development-workflow");
  assert.equal(r.enabled, false);
  p = applyUpdates(p, r.updates);
  assert.ok(p.workerDefaults.skillCategories.length > 0, "never writes empty skillCategories when 0 categories remain");
  assert.ok(!p.workerDefaults.resolvedSkills.includes("git-worktrees"), "does not silently fall back to defaultWorkerCategories");
  assert.ok(!p.workerDefaults.resolvedSkills.includes("coding-standards"), "development stays off");

  // Also turn off uncategorized (projectLocal) -> 0 skills resolved!
  r = cm.toggleCategory(p, "worker", "uncategorized");
  p = applyUpdates(p, r.updates);
  eq(p.workerDefaults.resolvedSkills, [], "worker reaches 0 skills cleanly");

  // 3c. Now turn ON visual-media -> prunes dead placeholder category, resolves ONLY frontend-design!
  r = cm.toggleCategory(p, "worker", "visual-media");
  assert.equal(r.enabled, true);
  p = applyUpdates(p, r.updates);
  eq(p.workerDefaults.skillCategories, ["visual-media"]);
  eq(p.workerDefaults.resolvedSkills, ["frontend-design"]);

  // 3d. Reset defaults restores clean workerDefaults
  const reset = cm.resetTargetUpdates(p, "worker");
  assert.ok(reset.length >= 1);
  p = applyUpdates(p, reset);
  assert.equal(cm.hasCustomOverrides(p, "worker"), false);
  eq(p.workerDefaults.resolvedSkills, ["coding-standards", "deno", "git-worktrees", "local-helper"]);

  // 3e. Toggling a single default skill OFF writes workerDefaults.excludeSkills; toggling category ON clears excludeSkills!
  r = cm.toggleSkill(p, "worker", "git-worktrees");
  eq(r.updates, [{ key: "workerDefaults.excludeSkills", value: ["git-worktrees"] }]);
  p = applyUpdates(p, r.updates);
  assert.ok(!p.workerDefaults.resolvedSkills.includes("git-worktrees"));
  r = cm.toggleCategory(p, "worker", "development-workflow");
  eq(r.updates, [{ key: "workerDefaults.excludeSkills", value: [] }]);
  p = applyUpdates(p, r.updates);
  assert.ok(p.workerDefaults.resolvedSkills.includes("git-worktrees"));

  // 3f. Toggling a single non-default skill ON writes workerDefaults.skills
  r = cm.toggleSkill(p, "worker", "writing");
  eq(r.updates, [{ key: "workerDefaults.skills", value: ["writing"] }]);
  p = applyUpdates(p, r.updates);
  assert.ok(p.workerDefaults.resolvedSkills.includes("writing"));
  r = cm.toggleSkill(p, "worker", "writing");
  eq(r.updates, [{ key: "workerDefaults.skills", value: [] }]);
  p = applyUpdates(p, r.updates);
  assert.ok(!p.workerDefaults.resolvedSkills.includes("writing"));
}

// ---- 4. Tool policy toggles (Lead & Worker defaults) ----
{
  let p = cm.normalizeContextProfile(RAW_PROFILE);

  // Lead: toggling a pattern excludes it; toggling again allows it
  let r = cm.toggleToolPattern(p, "lead", "talkto_*");
  assert.equal(r.excluded, true);
  eq(r.updates, [{ key: "lead.excludeTools", value: ["talkto_*"] }]);
  p = applyUpdates(p, r.updates);
  eq(p.lead.effectiveExcludeTools, ["talkto_*"]);

  r = cm.toggleToolPattern(p, "lead", "talkto_*");
  assert.equal(r.excluded, false);
  eq(r.updates, [{ key: "lead.excludeTools", value: [] }]);
  p = applyUpdates(p, r.updates);
  eq(p.lead.effectiveExcludeTools, []);

  // nexus keeps edit and write from every Lead, whatever excludeTools says: what was let back in stays in.
  p = applyUpdates(p, [{ key: "lead.excludeTools", value: ["talkto_*"] }, { key: "lead.allowTools", value: ["edit"] }]);
  eq(cm.toggleToolPattern(p, "lead", "talkto_*").updates, [{ key: "lead.excludeTools", value: [] }]);

  // Worker defaults (empty excludeTools): allowing a default adds it to workerDefaults.allowTools!
  r = cm.toggleToolPattern(p, "worker", "mpl_render");
  assert.equal(r.excluded, false);
  eq(r.updates, [{ key: "workerDefaults.allowTools", value: ["mpl_render"] }]);
  p = applyUpdates(p, r.updates);
  assert.ok(!p.workerDefaults.effectiveExcludeTools.includes("mpl_render"));
  assert.ok(p.workerDefaults.effectiveExcludeTools.includes("ask_user"));

  // Re-excluding mpl_render removes it from workerDefaults.allowTools!
  r = cm.toggleToolPattern(p, "worker", "mpl_render");
  assert.equal(r.excluded, true);
  eq(r.updates, [{ key: "workerDefaults.allowTools", value: [] }]);
  p = applyUpdates(p, r.updates);
  assert.ok(p.workerDefaults.effectiveExcludeTools.includes("mpl_render"));

  // Worker custom 1-item excludeTools: allowing last item uses allowTools so nexus does NOT revert to all 12 defaults!
  p = applyUpdates(p, [{ key: "workerDefaults.excludeTools", value: ["ask_user"] }]);
  r = cm.toggleToolPattern(p, "worker", "ask_user");
  assert.equal(r.excluded, false);
  p = applyUpdates(p, r.updates);
  eq(p.workerDefaults.effectiveExcludeTools, [], "allowing last custom worker excludeTool stays at 0 excluded");
}

// ---- 5. Live worker discovery & argv parsing ----
{
  const p = cm.normalizeContextProfile(RAW_PROFILE);
  const terms = [
    { address: "t28c", name: "Lead", state: "live", labels: { project: "ai", "project.role": "lead" }, argv: ["pi"] },
    {
      address: "t2y9", name: "studio", state: "live",
      labels: { project: "ai", "project.role": "worker", "project.title": "Context UI Studio" },
      argv: [
        "/bin/zsh", "-lic", '"$@"; exec "$0" -li', "/bin/zsh",
        "env", "PLANNOTATOR_INBOX_TOOL=0", "pi", "--approve",
        "--model", "claude-code/claude-fable-5-2:high",
        "--exclude-tools", "plannotator*,ask_user",
        "--no-skills",
        "--skill", "/h/.pi/agent/skills/coding-standards",
        "--skill", "/h/.agents/skills/frontend-design",
        "--no-mcp",
      ],
    },
    { address: "t2y8", name: "all-skills-worker", state: "live", labels: { project: "ai" }, argv: ["pi", "--model", "agy/gemini-4-neon:high"] },
    { address: "t99x", name: "other-project", state: "live", labels: { project: "other" }, argv: ["pi"] },
    { address: "t99d", name: "dead-worker", state: "dead", labels: { project: "ai" }, argv: ["pi"] },
  ];

  const workers = cm.liveWorkerTargets(terms, "ai", "t28c", []);
  eq(workers.map((w) => [w.address, w.label]), [["t2y9", "Context UI Studio"], ["t2y8", "all-skills-worker"]]);

  const parsed = cm.parseWorkerArgv(workers[0].term, p);
  assert.equal(parsed.harness, "pi");
  assert.equal(parsed.model, "claude-code/claude-fable-5-2:high");
  assert.equal(parsed.noSkills, true);
  assert.equal(parsed.noMcp, true);
  eq(parsed.resolvedSkills, ["coding-standards", "frontend-design"]);
  eq(parsed.explicitSkills, ["frontend-design"]);
  eq(parsed.effectiveExcludeTools, ["plannotator*", "ask_user"]);
  assert.ok(parsed.diffChips.includes("model claude-fable-5-2"));
  assert.ok(parsed.diffChips.includes("+1 skill by name"));

  const allSkills = cm.parseWorkerArgv(workers[1].term, p);
  assert.equal(allSkills.skillMode, "all");
  assert.ok(allSkills.diffChips.includes("--all-skills"));
  assert.equal(allSkills.resolvedSkills.length, 6, "all non-manual skills resolved");

  // Missing argv falls back cleanly to workerDefaults
  const noArgv = cm.parseWorkerArgv({ address: "t1", labels: { project: "ai" } }, p);
  assert.equal(noArgv.inferred, true);
  eq(noArgv.resolvedSkills, p.workerDefaults.resolvedSkills);
}

// ---- 6. Startup docs & Lead dirty tracking ----
{
  const proj = {
    onboardingFile: "ONBOARDING.md",
    stateFile: "STATE.md",
    memoryFile: "MEMORY.md",
    budget: {
      sections: { contract: 3500, openWork: 0, onboarding: 6898, state: 0, memory: 2907, inlineLinks: 600, artifacts: 1300 },
      warnings: ["ONBOARDING.md renders 6898 bytes against its 5120 byte tier cap; trim it"],
      links: [{ label: "a", inlined: false }, { label: "b", inlined: true }],
      artifactsIndex: { shown: 10, totalDeliverables: 42 },
    },
    files: {
      core: [{ name: "ONBOARDING.md", abs: "/p/ONBOARDING.md" }, { name: "MEMORY.md", abs: "/p/MEMORY.md" }],
      artifacts: [],
    },
  };
  const leadRows = cm.startupDocRows(proj, true);
  assert.ok(leadRows.some((r) => r.key === "openWork"), "Lead includes Open work row");
  assert.equal(leadRows.find((r) => r.key === "onboarding").warn, true, "ONBOARDING.md warning flagged");
  assert.equal(leadRows.find((r) => r.key === "memory").warn, false);
  const workerRows = cm.startupDocRows(proj, false);
  assert.ok(!workerRows.some((r) => r.key === "openWork"), "worker omits empty Open work row");

  assert.equal(cm.isLeadContextDoc({ name: "ONBOARDING.md" }, proj), true);
  assert.equal(cm.isLeadContextDoc({ name: "MEMORY.md" }, proj), true);
  assert.equal(cm.isLeadContextDoc({ name: "STATE.md" }, proj), true);
  assert.equal(cm.isLeadContextDoc({ name: "nexus.json" }, proj), false);
  assert.equal(cm.isLeadContextDoc({ name: "report.md" }, proj), false);

  let dirty = { dirty: false, items: [] };
  dirty = cm.addDirtyItem(dirty, "skills");
  dirty = cm.addDirtyItem(dirty, "skills");
  dirty = cm.addDirtyItem(dirty, "ONBOARDING.md");
  eq(dirty, { dirty: true, items: ["skills", "ONBOARDING.md"] });

  eq(cm.leadWakeArgs("ai").argv, ["lead", "ai", "--focus", "--json"]);
  assert.ok(cm.leadWakeArgs("-bad").error);
}

// ---- 7. Baseline snapshot, diffing, revert updates, and skillFileNode ----
{
  let p = cm.normalizeContextProfile(RAW_PROFILE);
  assert.equal(p.skills.find((s) => s.name === "writing").path, "/h/.pi/agent/skills/writing/SKILL.md", "normalizeContextProfile preserves skill.path");

  const base = cm.captureLeadBaseline(p);
  eq(base, { model: p.lead.model, skillCategories: [], skills: [], excludeSkills: [], excludeTools: [], allowTools: [], mcp: "", mcpServers: [], excludeMcps: [] });
  eq(cm.computeLeadPending(base, p, []), { dirty: false, items: [], hasConfigChanges: false, hasDocChanges: false, docs: [] });

  // Toggle skill off -> pending skills + hasConfigChanges; toggle back on -> clean again!
  let r = cm.toggleSkill(p, "lead", "writing");
  p = applyUpdates(p, r.updates);
  let pending = cm.computeLeadPending(base, p, []);
  eq(pending, { dirty: true, items: ["skills"], hasConfigChanges: true, hasDocChanges: false, docs: [] });
  eq(cm.revertLeadUpdates(base, p), [{ key: "lead.excludeSkills", value: [] }]);

  r = cm.toggleSkill(p, "lead", "writing");
  p = applyUpdates(p, r.updates);
  eq(cm.computeLeadPending(base, p, []), { dirty: false, items: [], hasConfigChanges: false, hasDocChanges: false, docs: [] });

  // Toggle tool + skill, then reset defaults when baseline was defaults -> clean!
  p = applyUpdates(p, cm.toggleSkill(p, "lead", "writing").updates);
  p = applyUpdates(p, cm.toggleToolPattern(p, "lead", "talkto_*").updates);
  pending = cm.computeLeadPending(base, p, ["ONBOARDING.md"]);
  eq(pending, { dirty: true, items: ["skills", "tools", "ONBOARDING.md"], hasConfigChanges: true, hasDocChanges: true, docs: ["ONBOARDING.md"] });
  eq(cm.revertLeadUpdates(base, p), [
    { key: "lead.excludeSkills", value: [] },
    { key: "lead.excludeTools", value: [] },
  ]);

  // Resetting defaults brings config back to baseline, leaving only doc edit pending (hasConfigChanges: false)
  p = applyUpdates(p, cm.resetTargetUpdates(p, "lead"));
  eq(cm.computeLeadPending(base, p, ["ONBOARDING.md"]), {
    dirty: true,
    items: ["ONBOARDING.md"],
    hasConfigChanges: false,
    hasDocChanges: true,
    docs: ["ONBOARDING.md"],
  });
  eq(cm.computeLeadPending(base, p, []), { dirty: false, items: [], hasConfigChanges: false, hasDocChanges: false, docs: [] });

  // Non-default baseline: resetting defaults creates a diff back to baseline, and revert restores custom keys
  const customProfile = applyUpdates(p, [{ key: "lead.excludeSkills", value: ["writing"] }]);
  const customBase = cm.captureLeadBaseline(customProfile);
  const afterReset = applyUpdates(customProfile, cm.resetTargetUpdates(customProfile, "lead"));
  eq(cm.computeLeadPending(customBase, afterReset, []), { dirty: true, items: ["skills"], hasConfigChanges: true, hasDocChanges: false, docs: [] });
  eq(cm.revertLeadUpdates(customBase, afterReset), [{ key: "lead.excludeSkills", value: ["writing"] }]);

  // skillFileNode: global generated skill is read-only; projectLocal skill outside generated dirs is editable; missing path -> null
  const globalNode = cm.skillFileNode(p.skills.find((s) => s.name === "writing"), "/h");
  assert.equal(globalNode.id, "skill:writing");
  assert.equal(globalNode.name, "writing · SKILL.md");
  assert.equal(globalNode.path, "/h/.pi/agent/skills/writing/SKILL.md");
  assert.equal(globalNode.editable, false, "global generated skill stays read-only");

  const localNode = cm.skillFileNode(p.skills.find((s) => s.name === "local-helper"), "/h");
  assert.equal(localNode.id, "skill:local-helper");
  assert.equal(localNode.editable, true, "project-local skill is editable");

  assert.equal(cm.skillFileNode({ name: "no-path", dirName: "no-path", path: "" }, "/h"), null, "missing path returns null");
}

// ---- 8. Compiled prompt preview nodes, and knownTools / custom tool explainer ----
{
  // contextCompileArgs
  eq(cm.contextCompileArgs("ai", "lead").argv, ["context", "ai", "--role", "lead", "--write", "--json"]);
  eq(cm.contextCompileArgs("ai", "worker").argv, ["context", "ai", "--role", "worker", "--write", "--json"]);
  eq(cm.contextCompileArgs("ai", "live:t29a").argv, ["context", "ai", "--role", "worker", "--write", "--json"]);
  assert.ok(cm.contextCompileArgs("-bad", "lead").error);

  // normalizeCompiledPrompt & compiledPromptNode
  assert.equal(cm.normalizeCompiledPrompt(null), null);
  assert.equal(cm.normalizeCompiledPrompt({ role: "lead", path: "" }), null);
  const compiled = cm.normalizeCompiledPrompt({
    slug: "ai",
    role: "lead",
    path: "/tmp/nexus-context-ai-lead.md",
    bytes: 16363,
    estimatedTokens: 4091,
    limitBytes: 16384,
    limitTokens: 4096,
    truncated: false,
    warnings: [],
  });
  assert.equal(compiled.path, "/tmp/nexus-context-ai-lead.md");
  assert.equal(compiled.estimatedTokens, 4091);
  const pNode = cm.compiledPromptNode(compiled);
  assert.equal(pNode.id, "prompt:lead");
  assert.equal(pNode.kind, "file");
  assert.equal(pNode.editable, false, "compiled prompt opens read-only");
  assert.equal(pNode.previewMode, "markdown");
  assert.equal(pNode.name, "Compiled Lead prompt (~4.1k tok)");
  assert.equal(pNode.path, "/tmp/nexus-context-ai-lead.md");

  const wNode = cm.compiledPromptNode({ role: "worker", path: "/tmp/w.md", bytes: 13664, estimatedTokens: 3416 });
  assert.equal(wNode.id, "prompt:worker");
  assert.equal(wNode.name, "Compiled Worker prompt (~3.4k tok)");

  // normalizeContextProfile normalizes knownTools and derives knownToolPatterns when omitted
  const p = cm.normalizeContextProfile(RAW_PROFILE);
  assert.equal(p.knownTools.length, 4);
  eq(p.knownTools[0].envFlags, ["PLANNOTATOR_INBOX_TOOL=0", "PLANNOTATOR_AGENT_TOOL=0"]);
  const derived = cm.normalizeContextProfile({
    knownTools: [
      { pattern: "plannotator*", summary: "Plannotator tools", envFlags: ["A=1", "a=1", "B=2"] },
      { pattern: "PLANNOTATOR*", summary: "duplicate ignored" },
    ],
  });
  assert.equal(derived.knownTools.length, 1);
  eq(derived.knownTools[0].envFlags, ["A=1", "B=2"]);
  eq(derived.knownToolPatterns, ["plannotator*"]);

  // resolveToolInfo & toolInfoNode for known tool (worker default excluded vs allowed vs Lead vs live)
  const wEx = cm.resolveToolInfo("plannotator*", p, { target: "worker", excluded: true });
  assert.equal(wEx.known, true);
  assert.equal(wEx.status, "excluded");
  assert.match(wEx.summary, /Plannotator Inbox/);
  assert.match(wEx.workerDefaultReason, /Lead owns the Inbox/);
  eq(wEx.envFlags, ["PLANNOTATOR_INBOX_TOOL=0", "PLANNOTATOR_AGENT_TOOL=0"]);
  assert.match(wEx.controllingField, /workerDefaults\.allowTools/);

  const wAl = cm.resolveToolInfo("mpl_render", p, { target: "worker", excluded: false });
  assert.equal(wAl.status, "allowed");
  assert.equal(wAl.controllingField, "workerDefaults.allowTools");

  const lAl = cm.resolveToolInfo("plannotator*", p, { target: "lead", excluded: false });
  assert.equal(lAl.status, "allowed");
  assert.equal(lAl.targetLabel, "Lead");
  assert.match(lAl.controllingField, /lead\.excludeTools/);

  const live = cm.resolveToolInfo("ask_user", p, { target: "worker", excluded: true, liveInfo: { address: "t29a" } });
  assert.equal(live.targetLabel, "Live worker (t29a)");
  assert.equal(live.controllingField, "spawn argv (--exclude-tools)");

  // Custom pattern fallback when not in knownTools
  const custom = cm.resolveToolInfo("mcp_secret_*", p, { target: "lead", excluded: true });
  assert.equal(custom.known, false);
  assert.equal(custom.summary, "");
  assert.match(custom.fallbackSummary, /mcp_secret_\*/);
  assert.equal(custom.status, "excluded");
  assert.equal(custom.controllingField, "lead.excludeTools");

  const tNode = cm.toolInfoNode("plannotator*", p, { target: "worker", excluded: true });
  assert.equal(tNode.id, "tool:plannotator*");
  assert.equal(tNode.kind, "url", "tool info preview node avoids disk readTextFile");
  assert.equal(tNode.editable, false);
  assert.equal(tNode.data.toolInfo.pattern, "plannotator*");
}

// ---- 9. MCP servers: toggle math, Lead baseline/revert/reset, live worker argv parsing, explainer nodes ----
{
  let p = cm.normalizeContextProfile(RAW_PROFILE);
  assert.equal(p.mcpServers.length, 3);
  eq(p.lead.resolvedMcps, ["cloudflare-docs", "notion", "tldraw"]);
  assert.equal(p.lead.noMcp, false);
  eq(p.workerDefaults.resolvedMcps, []);
  assert.equal(p.workerDefaults.noMcp, true);
  assert.equal(cm.mcpNamespace("cloudflare-docs"), "mcp__cloudflare_docs");
  assert.equal(cm.mcpToolPattern("cloudflare-docs"), "mcp__cloudflare_docs__*");

  // 9a. Lead: default all-on -> exclude one -> re-enable -> all-off -> back on
  let r = cm.toggleMcpServer(p, "lead", "cloudflare-docs");
  assert.equal(r.enabled, false);
  assert.equal(r.dirtyKind, "mcps");
  eq(r.updates, [{ key: "lead.excludeMcps", value: ["cloudflare-docs"] }]);
  p = applyUpdates(p, r.updates);
  eq(p.lead.resolvedMcps, ["notion", "tldraw"]);
  assert.equal(p.lead.noMcp, false);
  assert.equal(cm.hasCustomOverrides(p, "lead"), true);

  r = cm.toggleMcpServer(p, "lead", "cloudflare-docs");
  assert.equal(r.enabled, true);
  assert.equal(r.dirtyKind, "mcps");
  eq(r.updates, [{ key: "lead.excludeMcps", value: [] }]);
  p = applyUpdates(p, r.updates);
  eq(p.lead.resolvedMcps, ["cloudflare-docs", "notion", "tldraw"]);
  assert.equal(cm.hasCustomOverrides(p, "lead"), false);

  // Exclude all 3 one by one -> noMcp becomes true; re-enable one -> noMcp becomes false
  for (const name of ["cloudflare-docs", "notion", "tldraw"]) {
    p = applyUpdates(p, cm.toggleMcpServer(p, "lead", name).updates);
  }
  eq(p.lead.resolvedMcps, []);
  assert.equal(p.lead.noMcp, true, "all Lead MCPs excluded sets noMcp=true");

  r = cm.toggleMcpServer(p, "lead", "notion");
  assert.equal(r.enabled, true);
  eq(r.updates, [{ key: "lead.excludeMcps", value: ["cloudflare-docs", "tldraw"] }]);
  p = applyUpdates(p, r.updates);
  eq(p.lead.resolvedMcps, ["notion"]);
  assert.equal(p.lead.noMcp, false);

  // Lead mcp="none" -> toggle one ON clears lead.mcp and sets lead.mcpServers=[name]
  p = applyUpdates(cm.normalizeContextProfile(RAW_PROFILE), [{ key: "lead.mcp", value: "none" }]);
  assert.equal(p.lead.noMcp, true);
  r = cm.toggleMcpServer(p, "lead", "notion");
  assert.equal(r.enabled, true);
  eq(r.updates, [{ key: "lead.mcp", value: "" }, { key: "lead.mcpServers", value: ["notion"] }]);
  p = applyUpdates(p, r.updates);
  eq(p.lead.resolvedMcps, ["notion"]);
  assert.equal(p.lead.noMcp, false);

  // Lead allowlist mode: toggling the last allowed server OFF sets lead.mcp="none" and clears mcpServers (never reverts to all-on!)
  r = cm.toggleMcpServer(p, "lead", "notion");
  assert.equal(r.enabled, false);
  eq(r.updates, [{ key: "lead.mcp", value: "none" }, { key: "lead.mcpServers", value: [] }]);
  p = applyUpdates(p, r.updates);
  eq(p.lead.resolvedMcps, []);
  assert.equal(p.lead.noMcp, true);

  // Lead allowlist mode: enabling every server normalizes mcpServers back to [] (clean default)
  p = applyUpdates(cm.normalizeContextProfile(RAW_PROFILE), [{ key: "lead.mcpServers", value: ["cloudflare-docs", "notion"] }]);
  r = cm.toggleMcpServer(p, "lead", "tldraw");
  eq(r.updates, [{ key: "lead.mcpServers", value: [] }]);
  p = applyUpdates(p, r.updates);
  eq(p.lead.resolvedMcps, ["cloudflare-docs", "notion", "tldraw"]);
  assert.equal(cm.hasCustomOverrides(p, "lead"), false);

  // 9b. Worker defaults: default all-off -> enable one -> disable -> assistant mode -> reset
  p = cm.normalizeContextProfile(RAW_PROFILE);
  r = cm.toggleMcpServer(p, "worker", "cloudflare-docs");
  assert.equal(r.enabled, true);
  assert.equal(r.dirtyKind, "mcps");
  eq(r.updates, [{ key: "workerDefaults.mcpServers", value: ["cloudflare-docs"] }]);
  p = applyUpdates(p, r.updates);
  eq(p.workerDefaults.resolvedMcps, ["cloudflare-docs"]);
  assert.equal(p.workerDefaults.noMcp, false);
  assert.equal(cm.hasCustomOverrides(p, "worker"), true);

  r = cm.toggleMcpServer(p, "worker", "cloudflare-docs");
  assert.equal(r.enabled, false);
  eq(r.updates, [{ key: "workerDefaults.mcpServers", value: [] }]);
  p = applyUpdates(p, r.updates);
  eq(p.workerDefaults.resolvedMcps, []);
  assert.equal(p.workerDefaults.noMcp, true);
  assert.equal(cm.hasCustomOverrides(p, "worker"), false);

  // Worker with mcp="assistant" and empty mcpServers: toggling OFF adds to excludeMcps; reset restores mcp="none"
  p = applyUpdates(p, [{ key: "workerDefaults.mcp", value: "assistant" }]);
  eq(p.workerDefaults.resolvedMcps, ["cloudflare-docs", "notion", "tldraw"]);
  r = cm.toggleMcpServer(p, "worker", "tldraw");
  eq(r.updates, [{ key: "workerDefaults.excludeMcps", value: ["tldraw"] }]);
  p = applyUpdates(p, r.updates);
  eq(p.workerDefaults.resolvedMcps, ["cloudflare-docs", "notion"]);
  const wReset = cm.resetTargetUpdates(p, "worker");
  eq(wReset, [{ key: "workerDefaults.mcp", value: "none" }, { key: "workerDefaults.excludeMcps", value: [] }]);
  p = applyUpdates(p, wReset);
  eq(p.workerDefaults.resolvedMcps, []);
  assert.equal(p.workerDefaults.noMcp, true);
  assert.equal(cm.hasCustomOverrides(p, "worker"), false);

  // 9c. Lead baseline diff + Revert + Reset defaults with MCP changes
  p = cm.normalizeContextProfile(RAW_PROFILE);
  const base = cm.captureLeadBaseline(p);
  p = applyUpdates(p, cm.toggleMcpServer(p, "lead", "notion").updates);
  eq(cm.computeLeadPending(base, p, []), { dirty: true, items: ["mcps"], hasConfigChanges: true, hasDocChanges: false, docs: [] });
  eq(cm.revertLeadUpdates(base, p), [{ key: "lead.excludeMcps", value: [] }]);

  // Toggling back clears dirty automatically
  p = applyUpdates(p, cm.toggleMcpServer(p, "lead", "notion").updates);
  eq(cm.computeLeadPending(base, p, []), { dirty: false, items: [], hasConfigChanges: false, hasDocChanges: false, docs: [] });

  // Reset defaults clears lead.mcp="none" and returns to baseline
  p = applyUpdates(p, [{ key: "lead.mcp", value: "none" }]);
  eq(cm.computeLeadPending(base, p, []), { dirty: true, items: ["mcps"], hasConfigChanges: true, hasDocChanges: false, docs: [] });
  eq(cm.revertLeadUpdates(base, p), [{ key: "lead.mcp", value: "" }]);
  p = applyUpdates(p, cm.resetTargetUpdates(p, "lead"));
  eq(cm.computeLeadPending(base, p, []), { dirty: false, items: [], hasConfigChanges: false, hasDocChanges: false, docs: [] });

  // 9d. Live worker argv parsing with --no-mcp and mcp__<sanitized>__* exclusions
  const wNoMcp = cm.parseWorkerArgv({
    address: "t_nm",
    argv: ["pi", "--no-mcp", "--exclude-tools", "plannotator*,ask_user"],
  }, p);
  assert.equal(wNoMcp.noMcp, true);
  eq(wNoMcp.resolvedMcps, []);
  eq(wNoMcp.effectiveExcludeTools, ["plannotator*", "ask_user"]);

  const wPartialMcp = cm.parseWorkerArgv({
    address: "t_pm",
    argv: ["pi", "--exclude-tools", "plannotator*,mcp__cloudflare_docs__*,mcp__tldraw__*"],
  }, p);
  assert.equal(wPartialMcp.noMcp, false);
  eq(wPartialMcp.resolvedMcps, ["notion"]);
  eq(wPartialMcp.effectiveExcludeTools, ["plannotator*"], "per-server mcp__* patterns are kept out of Tool policy list");
  assert.ok(wPartialMcp.diffChips.includes("1 MCP"));

  const wInferred = cm.parseWorkerArgv({ address: "t_inf" }, p);
  assert.equal(wInferred.inferred, true);
  assert.equal(wInferred.noMcp, true);
  eq(wInferred.resolvedMcps, []);

  // 9e. resolveMcpInfo & mcpInfoNode
  const gInfo = cm.resolveMcpInfo("cloudflare-docs", p, { target: "lead", enabled: true, noMcp: false, homeDir: "/h", projectDir: "/h/.projects/ai" });
  assert.equal(gInfo.status, "enabled");
  assert.equal(gInfo.transport, "http");
  assert.equal(gInfo.target, "https://docs.mcp.cloudflare.com/mcp");
  assert.equal(gInfo.toolPattern, "mcp__cloudflare_docs__*");
  assert.equal(gInfo.exposure, "codemode");
  assert.equal(gInfo.source, "global");
  assert.equal(gInfo.displaySourcePath, "~/.pi/agent/mcp.json");

  const pNode = cm.mcpInfoNode("tldraw", p, { target: "worker", enabled: false, noMcp: true, homeDir: "/h", projectDir: "/h/.projects/ai" });
  assert.equal(pNode.id, "mcp:tldraw");
  assert.equal(pNode.kind, "url");
  assert.equal(pNode.editable, false);
  assert.equal(pNode.data.mcpInfo.status, "disabled");
  assert.equal(pNode.data.mcpInfo.noMcp, true);
  assert.equal(pNode.data.mcpInfo.source, "project");
  assert.equal(pNode.data.mcpInfo.displaySourcePath, ".pi/mcp.json");
}

// ---- 10. Harness context normalization, active role selection & read-only file nodes ----
{
  // Missing harnessContext (older nexus) stays null cleanly
  const older = cm.normalizeContextProfile(RAW_PROFILE);
  assert.equal(older.harnessContext, null);
  assert.equal(cm.activeHarnessContext(older, "lead"), null);
  assert.equal(cm.activeHarnessContext(older, "worker"), null);

  // Full harnessContext payload with skippedReason, extensions & prompts
  const withHarness = cm.normalizeContextProfile({
    ...RAW_PROFILE,
    harnessContext: {
      lead: {
        harness: "pi",
        totalBytes: 7400,
        estimatedTokens: 1850,
        files: [
          { label: "Global AGENTS.md", kind: "global-instructions", scope: "global", path: "/h/.pi/agent/AGENTS.md", bytes: 4200, estimatedTokens: 1050, skippedReason: "" },
          { label: "SOUL.md", kind: "persona", scope: "global", path: "/h/.agents/SOUL.md", bytes: 1800, estimatedTokens: 450, skippedReason: "budget model" },
          { label: "agents2/AGENTS.md", kind: "repo-instructions", scope: "folder", path: "/h/dev/agents2/AGENTS.md", bytes: 3200, estimatedTokens: 800 },
        ],
      },
      workerDefaults: {
        harness: "pi",
        files: [
          { label: "Global AGENTS.md", kind: "global-instructions", scope: "global", path: "/h/.pi/agent/AGENTS.md", bytes: 4200 },
          { label: "SOUL.md", kind: "persona", scope: "global", path: "/h/.agents/SOUL.md", bytes: 1800, skippedReason: "budget model" },
        ],
      },
      extensions: {
        globalSettingsPath: "/h/.pi/agent/settings.json",
        projectSettingsPath: "/h/.projects/ai/.pi/settings.json",
        local: [{ name: "soul", path: "/h/.pi/agent/extensions/soul.ts" }],
        packages: [
          { name: "pi-extensions", source: "/h/dev/pi-extensions", extensionCount: 29, enabled: true },
          { name: "skill-diet", source: "/h/.local/share/skill-diet", extensionCount: 0, enabled: false },
        ],
      },
      prompts: [
        { name: "spawn-lead", scope: "global", path: "/h/.pi/agent/prompts/spawn-lead.md", bytes: 900, estimatedTokens: 225 },
      ],
    },
  });

  assert.ok(withHarness.harnessContext, "harnessContext normalized");
  assert.equal(withHarness.harnessContext.lead.files.length, 3);
  assert.equal(withHarness.harnessContext.lead.files[1].skippedReason, "budget model");
  assert.equal(withHarness.harnessContext.workerDefaults.totalBytes, 4200, "derived totalBytes excludes skipped files");
  assert.equal(withHarness.harnessContext.workerDefaults.estimatedTokens, 1050, "derived estimatedTokens excludes skipped files");
  assert.equal(withHarness.harnessContext.extensions.globalSettingsPath, "/h/.pi/agent/settings.json");
  assert.equal(withHarness.harnessContext.extensions.projectSettingsPath, "/h/.projects/ai/.pi/settings.json");
  assert.equal(withHarness.harnessContext.extensions.local.length, 1);
  assert.equal(withHarness.harnessContext.extensions.packages[0].enabled, true);
  assert.equal(withHarness.harnessContext.extensions.packages[1].enabled, false);
  assert.equal(withHarness.harnessContext.prompts[0].name, "spawn-lead");
  assert.equal(withHarness.harnessContext.prompts[0].estimatedTokens, 225);

  // Active role selector: lead -> lead, worker / live -> workerDefaults
  assert.equal(cm.activeHarnessContext(withHarness, "lead").files.length, 3);
  assert.equal(cm.activeHarnessContext(withHarness, "worker").files.length, 2);
  assert.equal(cm.activeHarnessContext(withHarness, "live:t29a").files.length, 2);

  // harnessDisplayName
  assert.equal(cm.harnessDisplayName("pi"), "Pi");
  assert.equal(cm.harnessDisplayName("claude"), "Claude");
  assert.equal(cm.harnessDisplayName("opencode"), "OpenCode");
  assert.equal(cm.harnessDisplayName("custom"), "Custom");
  assert.equal(cm.harnessDisplayName(""), "");

  // harnessFileNode builds read-only nodes for files, settings, extensions & prompts
  const fNode = cm.harnessFileNode(withHarness.harnessContext.lead.files[0], "file");
  assert.equal(fNode.id, "harness:file:/h/.pi/agent/AGENTS.md");
  assert.equal(fNode.kind, "file");
  assert.equal(fNode.editable, false);
  assert.equal(fNode.name, "Global AGENTS.md");

  const prNode = cm.harnessFileNode(withHarness.harnessContext.prompts[0], "prompt");
  assert.equal(prNode.id, "harness:prompt:/h/.pi/agent/prompts/spawn-lead.md");
  assert.equal(prNode.name, "/spawn-lead");
  assert.equal(prNode.editable, false);

  assert.equal(cm.harnessFileNode({ label: "No path", path: "" }, "file"), null);
}

// projectFileNode: a path inside the project, read-only; nothing that climbs out of it.
{
  const node = cm.projectFileNode("/h/.projects/ai/", "crew/reviewer/MEMORY.md");
  assert.deepEqual([node.id, node.path, node.editable], ["ctxfile:crew/reviewer/MEMORY.md", "/h/.projects/ai/crew/reviewer/MEMORY.md", false]);
  for (const bad of ["/etc/passwd", "../x.md", "crew/../../x", ""]) assert.equal(cm.projectFileNode("/h/.projects/ai", bad), null, `refuses ${bad}`);
  assert.equal(cm.projectFileNode("", "MEMORY.md"), null);
}

// A crew role's skills: role.json over its template over the Workers, only what differs kept, everything else untouched.
{
  const p = cm.normalizeContextProfile(RAW_PROFILE), on = (text, tpl) => plain(cm.crewSettings(p, text, tpl).profile.workerDefaults.resolvedSkills).sort();
  const role = { schemaVersion: 1, id: "janitor", extends: "janitor", triggers: [{ kind: "schedule", expr: "0 21 * * *", quiet: "06:00-18:00" }], writes: "branch", model: "a/b:high", quiet: true, budget: { timeout: "2h" } };
  const text = `${JSON.stringify(role, null, 2)}\n`, bare = '{"id":"janitor"}', workers = plain(p.workerDefaults.resolvedSkills).sort();
  eq(on(bare), workers, "a role with nothing of its own has the Workers' skills");
  eq(on(text, bare), workers);

  // Off and on again leaves the file as it was, byte for byte in meaning; the rest is never touched.
  const off = cm.toggleCrewSkills(text, p, bare, "skill", "deno").text;
  eq(JSON.parse(off), { ...role, excludeSkills: ["deno"] });
  assert.ok(!on(off, bare).includes("deno"));
  assert.equal(cm.toggleCrewSkills(off, p, bare, "skill", "deno").text, text);
  const more = cm.toggleCrewSkills(text, p, bare, "category", "writing-style").text;
  eq(JSON.parse(more), { ...role, skillCategories: ["development", "development-workflow", "writing-style"] });
  assert.ok(on(more, bare).includes("writing"));
  assert.equal(cm.toggleCrewSkills(more, p, bare, "category", "writing-style").text, text, "back to the Workers' categories is no change");
  assert.equal(cm.resetCrewSkills(cm.toggleCrewSkills(more, p, bare, "skill", "deno").text).text, text);

  // A list of its own replaces the inherited one, so clearing what a template sets has to be written as an empty list.
  const template = '{"id":"janitor","excludeSkills":["deno"]}';
  assert.ok(!on(text, template).includes("deno"));
  eq(JSON.parse(cm.toggleCrewSkills(text, p, template, "skill", "deno").text).excludeSkills, []);
  assert.ok(on('{"id":"janitor","extends":"janitor","excludeSkills":[]}', template).includes("deno"));
  assert.ok(!on('{"id":"x","skillCategories":[]}').includes("deno"), "no categories is none, not the defaults");
  // The Workers' own exclusions are kept when a role adds one.
  const strict = cm.normalizeContextProfile({ ...RAW_PROFILE, workerDefaults: { ...RAW_PROFILE.workerDefaults, excludeSkills: ["deno"], resolvedSkills: undefined } });
  eq(JSON.parse(cm.toggleCrewSkills(bare, strict, "", "skill", "coding-standards").text).excludeSkills, ["deno", "coding-standards"]);

  // The model and file changes: what the template already says is left out.
  const base = cm.crewSettings(null, text, '{"id":"janitor","writes":"branch","model":"a/b"}').base;
  assert.ok(!("writes" in JSON.parse(cm.withRoleFields(text, { writes: "branch" }, base).text)));
  assert.equal(JSON.parse(cm.withRoleFields(text, { writes: "none" }, base).text).writes, "none");
  assert.ok(!("model" in JSON.parse(cm.withRoleFields(text, { model: "" }, base).text)));

  // Never a guess: bad JSON or an unreadable template changes nothing.
  for (const bad of ["{", "[]", "null"]) assert.ok(cm.toggleCrewSkills(bad, p, "", "skill", "deno").error && cm.withRoleFields(bad, { writes: "none" }).error);
  assert.match(cm.toggleCrewSkills(text, p, null, "skill", "deno").error, /template, janitor/);
  assert.equal(cm.crewTemplateDir("/h/.projects/ai", text), "/h/.agents/crew/janitor");
  for (const [dir, r] of [["/h/.projects/ai", '{"extends":"../x"}'], ["/h/.projects/ai", bare], ["/elsewhere/ai", text]]) assert.equal(cm.crewTemplateDir(dir, r), "");

  // A new Lead model waits for a reload like the rest, but isn't Revert's to undo.
  const lead = cm.captureLeadBaseline(p), moved = cm.normalizeContextProfile({ ...RAW_PROFILE, lead: { ...RAW_PROFILE.lead, model: "x/y" } }), pending = cm.computeLeadPending(lead, moved, []);
  eq([pending.items, pending.hasConfigChanges, cm.revertLeadUpdates(lead, moved)], [["model"], false, []]);
}

// ---- The Chief keeps the skill it works nexus with ----
{
  const withProjects = (lead = {}) => cm.normalizeContextProfile({ ...RAW_PROFILE, skills: [...RAW_PROFILE.skills, ...["herdr", "nexus", "remind"].map((name) => ({ name, dirName: name, category: "agent-workspace" }))],
    categories: [...RAW_PROFILE.categories, "agent-workspace"], lead: { ...RAW_PROFILE.lead, ...lead } });
  eq(cm.toggleChiefCategory(withProjects({ resolvedSkills: ["herdr", "nexus", "remind"] }), "agent-workspace").updates, [{ key: "lead.excludeSkills", value: ["herdr", "remind"] }], "its category turns off around it");
  eq(cm.toggleChiefCategory(withProjects({ resolvedSkills: ["nexus"], excludeSkills: ["herdr", "remind"] }), "agent-workspace").updates, [{ key: "lead.excludeSkills", value: [] }], "and on again");
  eq([cm.splitModel("claude-code/opus:high"), cm.splitModel("ollama/qwen:7b")], [{ base: "claude-code/opus", level: "high" }, { base: "ollama/qwen:7b", level: "" }], "only a thinking level is split off a model");
}

console.log("ok: context-model.js verified (profile normalization, Lead/Worker skill, tool & MCP toggles, live argv parsing, startup docs, Lead baseline/revert, skillFileNode, compiled prompt preview, tool/MCP explainers & harnessContext)");
