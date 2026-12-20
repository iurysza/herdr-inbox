// Pure unit checks for `context-model.js`: contextProfile normalization, all Lead & Worker
// skill/category/tool toggle transitions verified against `proj` SelectSkills/ResolveWorkerExcludeTools
// semantics, live worker argv parsing, startup docs, and Lead dirty tracking.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = fs.readFileSync(path.join(__dirname, "context-model.js"), "utf8").replace(/^export /gm, "");
const context = vm.createContext({ Number, String, Array, Object, Math, JSON, RegExp, Boolean, Set, Map });
vm.runInContext(
  src +
    "\nglobalThis.cm = { DEFAULT_WORKER_CATEGORIES, DEFAULT_TOOL_PATTERNS, CONTEXT_CONFIG_KEYS, UNCATEGORIZED, catKey, matchToolPattern, resolveExcludeTools, selectSkills, normalizeContextProfile, withContextProfile, contextConfigArgs, toggleSkill, toggleCategory, toggleToolPattern, hasCustomOverrides, resetTargetUpdates, allToolPatterns, liveWorkerTargets, parseWorkerArgv, isLeadContextDoc, addDirtyItem, captureLeadBaseline, computeLeadPending, revertLeadUpdates, skillFileNode, startupDocRows, leadWakeArgs };",
  context,
);
const cm = context.cm;
const plain = (x) => JSON.parse(JSON.stringify(x));
const eq = (a, b, msg) => assert.deepEqual(plain(a), plain(b), msg);

// Seed a realistic inventory matching proj's context_profile_test.go + manual-only category.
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
  },
};

// Helper: apply config updates to a profile and re-resolve exactly as `proj` `buildContextProfile` does!
function applyUpdates(profile, updates) {
  const next = plain(profile);
  for (const { key, value } of updates) {
    const [section, field] = key.split(".");
    next[section][field] = [...value];
  }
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

  // Older/partial payload without resolvedSkills computes them accurately
  const partial = cm.normalizeContextProfile({
    skills: RAW_PROFILE.skills,
    lead: { excludeSkills: ["writing"] },
    workerDefaults: { allowTools: ["mpl_render"] },
  });
  assert.equal(partial.lead.skillMode, "filtered");
  assert.ok(!partial.lead.resolvedSkills.includes("writing"));
  assert.ok(!partial.workerDefaults.effectiveExcludeTools.includes("mpl_render"));

  // contextConfigArgs validation for all 10 keys
  assert.equal(cm.CONTEXT_CONFIG_KEYS.length, 10);
  for (const key of cm.CONTEXT_CONFIG_KEYS) {
    const r = cm.contextConfigArgs("ai", key, [" alpha ", "beta", "Alpha"]);
    eq(r.argv, ["config", "set", "ai", key, "alpha,beta", "--json"]);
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

  // Worker custom 1-item excludeTools: allowing last item uses allowTools so proj does NOT revert to all 12 defaults!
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
  assert.equal(cm.isLeadContextDoc({ name: "project.json" }, proj), false);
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
  eq(base, { skillCategories: [], skills: [], excludeSkills: [], excludeTools: [], allowTools: [] });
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

console.log("ok: context-model.js verified (profile normalization, Lead/Worker skill & tool toggles, live argv parsing, startup docs, Lead baseline/revert & skillFileNode)");
