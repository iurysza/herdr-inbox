// The Project page's seam with proj (model.js): what it reads from `proj show/list`, the budget it works out without one, the
// commands it runs, and which project a focus belongs to.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = fs.readFileSync(path.join(__dirname, "model.js"), "utf8").replace(/^export /gm, "");
const fbSrc = fs.readFileSync(path.join(__dirname, "fb/fb-model.js"), "utf8").replace(/^export /gm, "");
const context = vm.createContext({ Number, String, Array, Object, Math, JSON, RegExp, Boolean, Set, Map, encodeURIComponent });
vm.runInContext(fbSrc + "\nglobalThis.buildTreeFromPaths = buildTreeFromPaths;", context);
vm.runInContext(src + "\nglobalThis.m = { LIMIT, normalizeList, normalizeShow, commitRepoCandidates, normalizeBudget, fallbackBudget, segments, budgetLevel, configText, configArgs, linkArgs, cliError, parseJson, withBudget, detectProject, plannotatorProjectId, inboxUrl, boardUrl, urlOpeners, utf8Bytes, kb, estTokens, formatTokens, formatTokensShort, formatTokensDetail, editableKey, projectFileRoots, pickerChoices, pickChoice, CONFIG_KEYS, SECTIONS, topSectionOf, overBudgetText, previewModeOf, normalizeBoard, groupCards, openCardCount, cardsNeedAttention, relAge, columnLabel, cardBoardUrl, threadUrl, visibleArtifacts, fileBadges, fileMeta };", context);
const m = context.m;
const buildTreeFromPaths = context.buildTreeFromPaths;
const plain = (x) => JSON.parse(JSON.stringify(x));
const eq = (a, b, msg) => assert.deepEqual(plain(a), plain(b), msg);

// `proj show --json` as proj 41ddced prints it (trimmed).
const show = {
  dir: "/h/.projects/ai", plannotatorProjectPath: "/h/.projects/ai",
  manifest: { slug: "ai", name: "Agent Infra", onboarding: "ONBOARDING.md", knowledge: [{ label: "tools.md", path: "/h/.agents/guides/tools.md", load: "reference" }] },
  config: { "lead.model": "agy/neon", "workerDefaults.model": "cc/opus", "herdr.workerMode": "subagent", "herdr.defaultWorktree": false, "herdr.spaceName": "Agent Infra", "policy.blockedModels": [], "policy.allowedModels": [] },
  contextBudget: { limitBytes: 16384, totalBytes: 12494, truncated: false, warnings: [], sections: { contract: 5059, inlineLinks: 0, onboarding: 6434, state: 0, memory: 1001 },
    links: [{ label: "tools.md", path: "/h/.agents/guides/tools.md", load: "reference", bytes: 900, exists: true, inlined: false }, { label: "gh", url: "https://github.com/x", load: "reference", bytes: 0, exists: true, inlined: false }] },
  bootstrapTrust: { configured: true, path: "/h/.projects/ai/bootstrap", exists: true, sha256: "abc123", trusted: false, mismatch: true, state: "mismatch", reason: "hash changed" },
  files: {
    core: [{ name: "project.json", relPath: "project.json", absPath: "/h/.projects/ai/project.json", bytes: 3185, exists: true, editable: true, group: "core" },
      { name: "ONBOARDING.md", relPath: "ONBOARDING.md", absPath: "/h/.projects/ai/ONBOARDING.md", bytes: 6400, exists: true, editable: true, group: "core" },
      { name: "STATE.md", relPath: "STATE.md", absPath: "/h/.projects/ai/STATE.md", bytes: 0, exists: false, editable: true, group: "core" }],
    links: [{ name: "tools.md", relPath: "/h/.agents/guides/tools.md", absPath: "/h/.agents/guides/tools.md", bytes: 900, exists: true, editable: true, group: "links", label: "tools.md", load: "reference" },
      { name: "gh", url: "https://github.com/x", bytes: 0, exists: true, editable: false, group: "links", label: "gh" }],
    artifacts: [{ name: "a.md", relPath: "artifacts/a.md", absPath: "/h/.projects/ai/artifacts/a.md", bytes: 10, exists: true, editable: true, group: "artifacts" }],
  },
  lead: { terminal: "t28c", status: "done" }, workers: [{}, {}],
};

{
  const p = m.normalizeShow(show, "/h");
  assert.equal(p.slug, "ai"); assert.equal(p.dir, "/h/.projects/ai"); assert.equal(p.workers, 2);
  eq(Object.keys(p.config), ["lead.model", "workerDefaults.model", "herdr.workerMode", "herdr.defaultWorktree", "herdr.spaceName", "policy.blockedModels"], "only the six keys this page sets");
  assert.equal(p.budget.total, 12494); assert.equal(p.budget.estimated, false); assert.equal(p.budget.links[1].url, true);
  const [pj, onb, state] = p.files.core;
  assert.equal(pj.editable, false, "project.json is proj's, whatever the entry says");
  assert.equal(onb.editable, true);
  assert.equal(state.editable, false, "a file that isn't there yet isn't edited from here");
  assert.equal(p.files.links[0].editable, false, "a generated guide (~/.agents) is never written from here");
  assert.equal(p.files.links[1].editable, false, "a URL link opens, never edits");
  assert.equal(p.files.artifacts[0].editable, true);
  eq(p.trust, { state: "mismatch", configured: true, trusted: false, mismatch: true, sha: "abc123", path: "/h/.projects/ai/bootstrap", reason: "hash changed", approvedAt: "" });
}

// A commit's repo is found among the project's folders: a commit check runs in a git repo, never the project folder.
{
  const p = m.normalizeShow({ dir: "/h/.projects/ai", manifest: { slug: "ai", folders: ["/t/agents2", { path: "/t/herdr" }, { label: "x" }, ""] } });
  eq(p.folders, ["/t/agents2", "/t/herdr"], "folders kept, string or { path }");
  eq(m.normalizeShow({ manifest: { slug: "x" } }).folders, [], "no folders: none");
  const F = ["/t/agents2", "/t/herdr", "/t/agent-skills/"];
  eq(m.commitRepoCandidates("Agents2", F, "/p")[0], "/t/agents2", "exact name, any case, first");
  eq(m.commitRepoCandidates("agent-skills", F, "/p")[0], "/t/agent-skills", "a trailing slash doesn't hide a match");
  eq(m.commitRepoCandidates("herdr-inbox", F, "/p").slice(0, 2), ["/t/herdr/inbox", "/t/herdr-inbox"], "<folder>-<rest> is <folder>/<rest>, then a sibling");
  eq(m.commitRepoCandidates("skills", F, "/p")[0], "/t/agent-skills", "a hyphen suffix matches before a sibling");
  eq(m.commitRepoCandidates("herdr-../x", F, "/p").filter((d) => d.includes("..")), [], "an unsafe rest or sibling is never a path");
  eq(m.commitRepoCandidates("proj", F, "/p"), ["/t/proj", "/t/agents2", "/t/herdr", "/t/agent-skills", "/p"], "a sibling of a folder, then the rest, the project last");
  eq(m.commitRepoCandidates("", ["/t/a", "/t/a"], "/t/a"), ["/t/a"], "no repo: every folder once, deduplicated");
  eq(m.commitRepoCandidates("agents2", [], "/p"), ["/p"], "no folders: the project folder");
  eq(m.commitRepoCandidates("agents2", [], ""), [], "nothing to probe");
}

// An older proj (manifest, projectDir, links; no budget, files or config): still a project, its rows from the manifest.
{
  const p = m.normalizeShow({ projectDir: "/h/.projects/old", manifest: { slug: "old", name: "Old", lead: { model: "x" }, herdr: { workerMode: "tab", defaultWorktree: true }, bootstrap: "bootstrap",
    knowledge: [{ label: "k", path: "/k.md", load: "inline" }] }, bootstrap: { state: "trusted", path: "/h/.projects/old/bootstrap" } }, "/h");
  assert.equal(p.budget, null, "no budget: the page works one out");
  assert.equal(p.config["lead.model"], "x"); assert.equal(p.config["herdr.defaultWorktree"], true);
  eq(p.files.core.map((f) => f.name), ["project.json", "ONBOARDING.md", "STATE.md", "MEMORY.md", "hard-rules.md"]);
  assert.equal(p.files.core[0].editable, false);
  assert.equal(p.trust.trusted, true); assert.equal(p.trust.configured, true);
  assert.equal(p.knowledge[0].load, "inline");
}

// The fallback follows proj's render: a section is its heading plus its body; links inline in order while all fit 8 KB.
{
  const b = m.fallbackBudget({ onboarding: "hi\n", state: "", memory: "é", contract: 100,
    links: [{ label: "a", load: "inline", body: "x".repeat(5000) }, { label: "b", load: "inline", body: "y".repeat(4000) }, { label: "c", load: "reference", body: null }, { label: "u", url: true, load: "inline" }] });
  assert.equal(b.sections.onboarding, m.utf8Bytes("## Onboarding (`ONBOARDING.md`)\n\nhi\n\n"));
  assert.equal(b.sections.state, 0, "an empty State adds nothing");
  assert.equal(b.sections.memory, m.utf8Bytes("## Memory (`MEMORY.md`)\n\né\n\n"));
  eq(b.links.map((l) => l.inlined), [true, false, false, false], "b would pass 8 KB together with a; a URL never inlines");
  assert.equal(b.sections.inlineLinks, m.utf8Bytes(`## Link: a\n\n${"x".repeat(5000)}\n\n`));
  assert.equal(b.estimated, true); assert.equal(b.truncated, false);
  assert.equal(m.fallbackBudget({ onboarding: "z".repeat(20000) }).truncated, true, "past 16 KB proj truncates");
  assert.equal(m.utf8Bytes("é€😀"), 2 + 3 + 4);
}

// The bar: shares of the limit, or of the total once it's over, empty parts left out; level past 90% and past the limit.
{
  const b = m.normalizeBudget(show.contextBudget);
  eq(m.segments(b).map((s) => s.key), ["contract", "onboarding", "memory"]);
  assert.ok(Math.abs(m.segments(b)[0].share - 5059 / 16384) < 1e-9);
  const over = m.normalizeBudget({ limitBytes: 100, sections: { contract: 150, onboarding: 50 } });
  assert.equal(over.total, 200, "no totalBytes: the parts' sum");
  assert.equal(over.truncated, true);
  assert.ok(Math.abs(m.segments(over).reduce((a, s) => a + s.share, 0) - 1) < 1e-9, "over: the parts fill the bar, never past it");
  assert.equal(m.budgetLevel({ limit: 100, total: 91 }), "warn"); assert.equal(m.budgetLevel({ limit: 100, total: 90 }), "ok"); assert.equal(m.budgetLevel({ limit: 100, total: 101 }), "over");
  assert.equal(m.normalizeBudget({ limitBytes: 1 }), null, "no sections: not a budget");
  assert.equal(m.kb(12494), "12.2"); assert.equal(m.kb(16384), "16.0");

  // Token estimates (~4 B/tok, exact match to Go `(bytes+3)/4`)
  assert.equal(m.estTokens(0), 0);
  assert.equal(m.estTokens(-10), 0);
  assert.equal(m.estTokens(null), 0);
  assert.equal(m.estTokens(1), 1);
  assert.equal(m.estTokens(4), 1);
  assert.equal(m.estTokens(5), 2);
  assert.equal(m.estTokens(16363), 4091);
  assert.equal(m.estTokens(16384), 4096);
  assert.equal(m.formatTokens(0), "0 tok");
  assert.equal(m.formatTokens(3580), "~895 tok");
  assert.equal(m.formatTokens(3996), "~999 tok");
  assert.equal(m.formatTokens(3999), "~1.0k tok");
  assert.equal(m.formatTokens(15384), "~3.8k tok");
  assert.equal(m.formatTokens(16384), "~4.1k tok");
  assert.equal(m.formatTokensShort(0), "0");
  assert.equal(m.formatTokensShort(3580), "~895");
  assert.equal(m.formatTokensShort(15384), "~3.8k");
  assert.equal(m.formatTokensShort(16384), "~4.1k");
  assert.equal(m.formatTokensDetail(0), "0 tokens (0.0 KB, ~4 B/tok)");
  assert.equal(m.formatTokensDetail(15384), "~3,846 tokens (15.0 KB, ~4 B/tok)");
}

// Commands: config set only for the six keys, values checked here first; bootstrap points to proj trust; links flip load.
{
  eq(m.configArgs("ai", "herdr.workerMode", "tab").argv, ["config", "set", "ai", "herdr.workerMode", "tab", "--json"]);
  assert.match(m.configArgs("ai", "herdr.workerMode", "bogus").error, /subagent, tab, space/);
  eq(m.configArgs("ai", "policy.blockedModels", " a , ,b ").argv, ["config", "set", "ai", "policy.blockedModels", "a,b", "--json"]);
  assert.equal(m.configArgs("ai", "policy.blockedModels", "").argv[4], "", "an empty list clears");
  assert.equal(m.configArgs("ai", "herdr.defaultWorktree", "true").argv[4], "true");
  assert.ok(m.configArgs("ai", "herdr.defaultWorktree", "yes").error);
  assert.ok(m.configArgs("ai", "lead.model", "  ").error, "a model can't be empty");
  assert.match(m.configArgs("ai", "bootstrap", "x").error, /proj trust ai/);
  assert.ok(m.configArgs("ai", "policy.allowedModels", "x").error, "allowedModels isn't one of the six");
  assert.equal(m.editableKey("bootstrap"), false);
  eq(m.linkArgs("ai", "tools.md", "reference"), ["link", "ai", "tools.md", "--load", "inline", "--json"]);
  eq(m.linkArgs("ai", "tools.md", "inline"), ["link", "ai", "tools.md", "--load", "reference", "--json"]);
  assert.equal(m.configText(["a", "b"]), "a, b"); assert.equal(m.configText(false), "false"); assert.equal(m.configText(undefined), "");
}

// Choice and switch rows write only from their picker: opening one writes nothing, the current value is a no-op close.
{
  const spec = (key) => m.CONFIG_KEYS.find((k) => k.key === key);
  eq(m.pickerChoices(spec("herdr.workerMode")), ["subagent", "tab", "space"]);
  eq(m.pickerChoices(spec("herdr.defaultWorktree")), ["true", "false"]);
  assert.equal(m.pickerChoices(spec("lead.model")), null, "text rows open an input, not a picker");
  assert.equal(m.pickChoice("ai", "herdr.workerMode", "subagent", "subagent").write, false, "the current choice writes nothing");
  assert.equal(m.pickChoice("ai", "herdr.defaultWorktree", false, "false").write, false, "a bool's current value writes nothing");
  const tab = m.pickChoice("ai", "herdr.workerMode", "subagent", "tab");
  eq(tab.argv, ["config", "set", "ai", "herdr.workerMode", "tab", "--json"]);
  assert.equal(tab.note, "Updated Worker mode \u2192 tab");
  eq(m.pickChoice("ai", "herdr.defaultWorktree", false, "true").argv, ["config", "set", "ai", "herdr.defaultWorktree", "true", "--json"]);
  const bad = m.pickChoice("ai", "herdr.workerMode", "subagent", "bogus");
  assert.equal(bad.write, false); assert.match(bad.error, /subagent, tab, space/);
}

// proj's answers: JSON on success, its error line without the code and the Next hint on failure.
{
  assert.equal(m.cliError({ code: 2, stderr: 'Error [USAGE]: unknown worker mode "bogus". Next: use subagent, tab or space\n' }), 'unknown worker mode "bogus".');
  assert.equal(m.cliError({ code: 7, stderr: "" }), "proj exited with code 7");
  assert.equal(m.parseJson({ code: 2, stdout: "{}" }), null);
  assert.equal(m.parseJson({ code: 0, stdout: "nope" }), null);
  eq(m.parseJson({ code: 0, stdout: '{"a":1}' }), { a: 1 });
  const p = { slug: "ai", budget: { total: 1 } };
  assert.equal(m.withBudget(p, { changed: true }), p, "an answer without a budget keeps the one shown");
  assert.equal(m.withBudget(p, { contextBudget: show.contextBudget }).budget.total, 12494);
}

// Which project: the terminal's label, then its space, then the deepest folder holding its cwd, then ~/.projects/<slug>.
{
  const projects = m.normalizeList([
    { slug: "ai", name: "Agent Infra", folders: ["/d/tools", "/d/tools/herdr"], spaces: ["Agent Infra"], workerCount: 2 },
    { slug: "inbox", name: "Inbox", folders: ["/d/tools/herdr/inbox"], spaces: [] },
    { name: "no slug" },
  ]);
  assert.equal(projects.length, 2);
  const at = (o) => plain(m.detectProject({ projects, root: "/h/.projects", ...o }));
  eq(at({ label: "inbox", spaceName: "Agent Infra" }), { slug: "inbox", by: "label" });
  eq(at({ label: "gone", spaceName: "Agent Infra" }), { slug: "ai", by: "space" }, "a label for no listed project falls through");
  eq(at({ cwd: "/d/tools/herdr/inbox/mods" }), { slug: "inbox", by: "folder" }, "the deepest folder wins");
  eq(at({ cwd: "/d/tools/herdr/pilot" }), { slug: "ai", by: "folder" });
  assert.equal(at({ cwd: "/d/toolsmith" }), null, "a sibling with the same prefix isn't inside");
  eq(at({ cwd: "/h/.projects/inbox/artifacts" }), { slug: "inbox", by: "folder" });
  assert.equal(at({}), null);
}

// Plannotator: the project's id by root (a combined one's too), the Inbox and Board filtered to it, both across projects without it.
{
  const raw = { projects: [{ id: "prj_A", root: "/a", combined: [{ id: "prj_B", root: "/b" }] }] };
  assert.equal(m.plannotatorProjectId(raw, "/a"), "prj_A"); assert.equal(m.plannotatorProjectId(raw, "/b"), "prj_B"); assert.equal(m.plannotatorProjectId(raw, "/c"), "");
  assert.equal(m.inboxUrl("http://x:1", "prj_A"), "http://x:1/#project=prj_A");
  assert.equal(m.inboxUrl("http://x:1", ""), "http://x:1/");
  assert.equal(m.inboxUrl(null, "prj_A"), null);
  assert.equal(m.boardUrl("http://x:1", "prj_A"), "http://x:1/#board&project=prj_A");
  assert.equal(m.boardUrl("http://x:1", ""), "http://x:1/#board");
  assert.equal(m.boardUrl("http://x:1"), "http://x:1/#board");
  assert.equal(m.boardUrl(null, "prj_A"), null);
  eq(m.urlOpeners("http://x:1/#board"), [["open", ["-b", "app.zen-browser.zen", "http://x:1/#board"]], ["open", ["http://x:1/#board"]]]);
}

// Shared FileBrowser adapter: Core (flat), links/ (flat with inline badge & URL support), artifacts/ (nested tree from relPath).
{
  const nestedShow = {
    ...show,
    files: {
      ...show.files,
      links: [
        { name: "hard-rules.md", relPath: "/h/hard-rules.md", absPath: "/h/hard-rules.md", bytes: 1126, exists: true, editable: true, group: "links", label: "hard-rules.md", load: "inline" },
        ...show.files.links,
      ],
      artifacts: [
        { name: "b.md", relPath: "artifacts/reports/sub/b.md", absPath: "/h/.projects/ai/artifacts/reports/sub/b.md", bytes: 512, exists: true, editable: true, group: "artifacts" },
        { name: "a.md", relPath: "artifacts/handoffs/a.md", absPath: "/h/.projects/ai/artifacts/handoffs/a.md", bytes: 2048, exists: true, editable: true, group: "artifacts" },
      ],
    },
  };
  const p = m.normalizeShow(nestedShow, "/h");
  const roots = m.projectFileRoots(p, buildTreeFromPaths);
  eq(roots.map((r) => [r.id, r.name, r.flat]), [
    ["grp:core", "Core", false],
    ["grp:links", "links/", false],
    ["grp:artifacts", "artifacts/", false],
  ]);
  assert.equal(roots[0].children[0].icon, "lock", "read-only project.json shows lock icon");
  assert.equal(roots[0].children[2].meta, "missing", "missing STATE.md shows missing");
  eq(roots[1].children[0].badges, [{ text: "inline", tone: "inline" }], "inline link gets inline badge");
  assert.equal(roots[1].children[2].kind, "url", "URL link maps to kind url");
  eq(roots[2].children.map((n) => [n.kind, n.name]), [["folder", "handoffs"], ["folder", "reports"]], "artifacts/ builds nested folders");
  eq(roots[2].children[1].children[0].name, "sub");
  eq(roots[2].children[1].children[0].children[0].name, "b.md");
}

// Wave 2 budget: 7 parts in proj's contract order; topSection named by proj or worked out; the over line names it.
{
  eq(m.SECTIONS.map(([k]) => k), ["contract", "openWork", "onboarding", "state", "memory", "inlineLinks", "artifacts"]);
  const b = m.normalizeBudget({ limitBytes: 16384, totalBytes: 18000, truncated: true, topSection: "artifacts", warnings: ["artifacts index trimmed"],
    sections: { contract: 5000, openWork: 1200, onboarding: 4000, state: 300, memory: 900, inlineLinks: 1600, artifacts: 5000 },
    artifactsIndex: { shown: 20, totalDeliverables: 34, collapsedMediaDirs: ["assets/chief-icons"] } });
  eq(m.segments(b).map((s) => s.key), ["contract", "openWork", "onboarding", "state", "memory", "inlineLinks", "artifacts"]);
  assert.equal(b.topSection, "artifacts", "proj's topSection wins a tie");
  eq(b.artifactsIndex, { shown: 20, totalDeliverables: 34, collapsedMediaDirs: ["assets/chief-icons"] });
  eq(b.warnings, ["artifacts index trimmed"]);
  assert.match(m.overBudgetText(b), /^Over ~4\.1k tok \(16\.0 KB\): proj truncates the agent's context\. Largest: Artifacts \(~1\.3k tok\)\.$/);
  assert.equal(m.overBudgetText(m.normalizeBudget(show.contextBudget)), "", "fits: no over line");
  // An older proj: 5 sections, no topSection or artifactsIndex. The two new parts read 0 and the top is worked out.
  const legacy = m.normalizeBudget(show.contextBudget);
  assert.equal(legacy.sections.openWork, 0); assert.equal(legacy.sections.artifacts, 0);
  assert.equal(legacy.topSection, "onboarding"); assert.equal(legacy.artifactsIndex, null);
  assert.equal(m.normalizeBudget({ sections: { contract: 1 }, topSection: "bogus" }).topSection, "contract", "an unknown topSection is ignored");
  const fb = m.fallbackBudget({ onboarding: "z".repeat(20000) });
  eq(Object.keys(fb.sections), m.SECTIONS.map(([k]) => k), "the estimate has all 7 parts");
  assert.equal(fb.topSection, "onboarding");
  assert.match(m.overBudgetText(fb), /Largest: Onboarding/);
}

// Preview mode: proj's previewMode, else the extension (older proj); a bundle opens in a browser.
{
  assert.equal(m.previewModeOf({ name: "a.bin", previewMode: "markdown" }), "markdown", "proj's mode wins");
  assert.equal(m.previewModeOf({ name: "a.md", previewMode: "bogus" }), "markdown", "an unknown mode falls back to the extension");
  eq(["a.md", "b.json", "c.html", "d.png", "e.mp4", "f.pdf", "g.txt", "h"].map((name) => m.previewModeOf({ name })),
    ["markdown", "json", "browser", "image", "binary", "binary", "text", "text"]);
  assert.equal(m.previewModeOf({ name: "studio", bundle: true }), "browser");
}

// Wave 2 files: categories, mtime, symlink/broken/empty/bundle flags; Edit only for existing text; badges and meta.
const wave2 = {
  ...show,
  contextBudget: { ...show.contextBudget, topSection: "onboarding" },
  files: {
    core: [{ name: "STATE.md", relPath: "STATE.md", absPath: "/h/.projects/ai/STATE.md", bytes: 0, exists: true, editable: true, empty: true }],
    links: [{ name: "gone.md", label: "gone.md", absPath: "/h/x/gone.md", exists: false, editable: true, broken: true, load: "inline" }],
    artifacts: [
      { name: "old.md", relPath: "artifacts/reports/old.md", absPath: "/p/artifacts/reports/old.md", bytes: 900, editable: true, mtimeMs: 1000, category: "deliverable", previewMode: "markdown" },
      { name: "new.md", relPath: "artifacts/reports/new.md", absPath: "/p/artifacts/reports/new.md", bytes: 1200, editable: true, mtimeMs: 3000, category: "deliverable", previewMode: "markdown" },
      { name: "v1", relPath: "artifacts/studios/v1", absPath: "/p/artifacts/studios/v1", bytes: 0, editable: false, mtimeMs: 2000, category: "deliverable", previewMode: "browser", bundle: true, childCount: 7 },
      { name: "index.html", relPath: "artifacts/studios/v1/index.html", absPath: "/p/artifacts/studios/v1/index.html", bytes: 4000, editable: true, mtimeMs: 2000, category: "deliverable", previewMode: "browser" },
      { name: "shot.png", relPath: "artifacts/assets/shot.png", absPath: "/p/artifacts/assets/shot.png", bytes: 50000, editable: true, mtimeMs: 4000, category: "media", previewMode: "image" },
      { name: "demo.mp4", relPath: "artifacts/assets/demo.mp4", absPath: "/p/artifacts/assets/demo.mp4", bytes: 9e6, editable: true, mtimeMs: 5000, category: "media", previewMode: "binary" },
      { name: "notes.txt", relPath: "artifacts/scratch/notes.txt", absPath: "/p/artifacts/scratch/notes.txt", bytes: 0, editable: true, mtimeMs: 6000, category: "scratch", previewMode: "text", empty: true },
      { name: "plan.md", relPath: "artifacts/plan.md", absPath: "/p/artifacts/plan.md", bytes: 10, editable: true, mtimeMs: 2500, category: "deliverable", previewMode: "markdown", isSymlink: true, linkTarget: "/elsewhere/plan.md" },
      { name: "dead.md", relPath: "artifacts/dead.md", absPath: "/p/artifacts/dead.md", bytes: 0, editable: true, category: "deliverable", isSymlink: true, linkTarget: "/nope", broken: true },
    ],
  },
  board: {
    available: true, boardUrl: "http://localhost:61726/#board&project=prj_A", counts: { todo: 1, in_progress: 1, in_review: 1 }, staleCount: 1, uncardedWorkers: 2,
    cards: [
      { id: "crd_1", title: "Review push", column: "in_review", say: "Ready", heardAt: "2026-12-17T10:00:00Z", workers: [{ terminal: "t2qd", name: "wave2", status: "done" }], artifacts: ["artifacts/reports/new.md"] },
      { id: "crd_2", title: "Build", column: "in_progress", say: "Coding", heardAt: "2026-12-17T09:00:00Z", workers: ["t2q8"], artifacts: [] },
      { id: "crd_3", title: "Stale one", column: "in_progress", heardAt: "2026-12-15T09:00:00Z", stale: true, workers: [], artifacts: [] },
      { id: "crd_4", title: "Ask", column: "todo", you: "Pick a name", thread_id: "msg_9", heardAt: "2026-12-16T09:00:00Z" },
      { id: "crd_5", title: "Later", column: "backlog", heardAt: "2026-12-16T08:00:00Z" },
      { id: "crd_6", title: "Next", column: "todo", heardAt: "2026-12-16T07:00:00Z" },
      { id: "crd_7", title: "Shipped", column: "done" },
      { id: "crd_8", title: "Cut", column: "dropped", you: "ignored, closed" },
      { title: "no id" },
    ],
  },
};
{
  const p = m.normalizeShow(wave2, "/h");
  const by = Object.fromEntries(p.files.artifacts.map((f) => [f.name, f]));
  assert.equal(by["old.md"].editable, true, "an existing text deliverable edits");
  assert.equal(by["demo.mp4"].editable, false, "a video never edits, whatever proj says");
  assert.equal(by["shot.png"].editable, false, "an image never edits");
  assert.equal(by["v1"].editable, false, "a studio bundle never edits");
  assert.equal(by["dead.md"].exists, false, "a broken symlink isn't there");
  assert.equal(by["dead.md"].editable, false);
  eq(m.fileBadges(by["dead.md"]), [{ text: "broken", tone: "warn" }, { text: "→", tone: "dim" }]);
  eq(m.fileBadges(by["plan.md"]), [{ text: "→", tone: "dim" }]);
  eq(m.fileBadges(by["notes.txt"]), [{ text: "empty", tone: "dim" }]);
  eq(m.fileBadges(p.files.core[0]), [{ text: "empty", tone: "dim" }], "core gains empty");
  eq(m.fileBadges(p.files.links[0]), [{ text: "inline", tone: "inline" }, { text: "broken", tone: "warn" }], "links gain broken");
  assert.equal(m.fileMeta(by["v1"]), "7 files"); assert.equal(m.fileMeta(by["dead.md"]), "broken"); assert.equal(m.fileMeta(by["new.md"]), "1.2K");
  // Every artifact, newest first, the bundle's own files folded into its one row; no mtime sorts last.
  eq(m.visibleArtifacts(p.files.artifacts).map((f) => f.name), ["notes.txt", "demo.mp4", "shot.png", "new.md", "plan.md", "v1", "old.md", "dead.md"]);

  const roots = m.projectFileRoots(p, buildTreeFromPaths);
  const arts = roots[2].children;
  eq(arts.map((n) => [n.kind, n.name]), [["folder", "assets"], ["folder", "reports"], ["folder", "scratch"], ["folder", "studios"], ["file", "plan.md"], ["file", "dead.md"]], "folders, then files newest first; media and scratch folders listed too");
  eq(arts[1].children.map((n) => n.name), ["new.md", "old.md"], "newest first inside a folder too");
  const bundle = arts[3].children[0];
  assert.equal(bundle.name, "v1"); assert.equal(bundle.path, "/p/artifacts/studios/v1/index.html", "a bundle opens as its index.html");
  assert.equal(bundle.previewMode, "browser"); assert.equal(bundle.icon, "app-window"); assert.equal(bundle.meta, "7 files");
  assert.equal(arts[4].subtitle, "→ /elsewhere/plan.md", "a symlink names its target");
}

// Board: open cards grouped Needs you / In progress / Up next, oldest-heard first; dot when stale or a you ask; done/dropped left out.
{
  const p = m.normalizeShow(wave2, "/h"), b = p.board;
  assert.equal(b.available, true); assert.equal(b.legacy, false); assert.equal(b.uncardedWorkers, 2); assert.equal(b.cards.length, 8, "a card with no id is dropped");
  const c4 = b.cards.find((c) => c.id === "crd_4");
  assert.equal(c4.threadId, "msg_9", "thread_id reads as threadId");
  eq(b.cards[0].workers, [{ terminal: "t2qd", name: "wave2", status: "done" }]);
  eq(b.cards[1].workers, [{ terminal: "t2q8", name: "", status: "" }], "a bare terminal string is a worker");
  eq(b.cards[0].artifacts, [{ rel: "artifacts/reports/new.md", name: "new.md" }]);
  eq(m.groupCards(b).map((g) => [g.title, g.cards.map((c) => c.id)]), [
    ["Needs you", ["crd_3", "crd_4", "crd_1"]],
    ["In progress", ["crd_2"]],
    ["Up next", ["crd_6", "crd_5"]],
  ]);
  assert.equal(m.openCardCount(b), 6);
  assert.equal(m.cardsNeedAttention(b), true);
  assert.equal(m.cardsNeedAttention({ staleCount: 0, cards: [{ column: "in_progress" }] }), false);
  assert.equal(m.cardsNeedAttention({ staleCount: 0, cards: [{ column: "todo", you: "x" }] }), true, "a you ask lights the dot");
  assert.equal(m.cardsNeedAttention({ staleCount: 0, cards: [{ column: "done", you: "x" }] }), false, "a closed card never does");
  assert.equal(m.normalizeShow({ ...wave2, board: { available: false, cards: [] } }).board.available, false, "Board offline");
  assert.equal(m.normalizeShow({ ...wave2, board: { cards: [{ id: "a", column: "in_progress", stale: true }] } }).board.staleCount, 1, "no staleCount: counted here");
  const now = Date.parse("2026-12-17T12:00:00Z");
  eq(["2026-12-17T11:59:40Z", "2026-12-17T11:55:00Z", "2026-12-17T09:00:00Z", "2026-12-15T12:00:00Z", "", "nope"].map((x) => m.relAge(x, now)), ["now", "5m", "3h", "2d", "", ""]);
  eq([m.columnLabel("in_review"), m.columnLabel("on_hold")], ["In review", "On hold"], "never a raw column id");
  assert.equal(m.cardBoardUrl("http://x:1", "prj_A", "crd_1"), "http://x:1/#board&project=prj_A&card=crd_1");
  assert.equal(m.cardBoardUrl("http://x:1", "", "crd_1"), "http://x:1/#board&card=crd_1");
  assert.equal(m.threadUrl("http://x:1", "prj_A", "msg_9"), "http://x:1/#project=prj_A&thread=msg_9");
  assert.equal(m.threadUrl("http://x:1", "", "msg_9"), "http://x:1/#thread=msg_9");
  assert.equal(m.threadUrl(null, "", "msg_9"), null);
}

// Graceful fallback: today's proj (boardAvailable, boardCounts, workers with card labels; plain artifacts) reads with no errors.
{
  const live = { ...show, boardAvailable: true, boardCounts: { todo: 0, in_progress: 0, in_review: 0 },
    workers: [{ terminal: "t1", card: "crd_X" }, { terminal: "t2", card: "" }, { terminal: "t3" }] };
  const p = m.normalizeShow(live, "/h");
  eq({ available: p.board.available, legacy: p.board.legacy, cards: p.board.cards.length, uncarded: p.board.uncardedWorkers, stale: p.board.staleCount },
    { available: true, legacy: true, cards: 0, uncarded: 2, stale: 0 });
  assert.equal(m.cardsNeedAttention(p.board), false); assert.equal(m.openCardCount(p.board), 0);
  assert.equal(m.normalizeShow({ ...live, boardAvailable: false }).board.available, false);
  assert.equal(m.normalizeShow({ manifest: { slug: "old" } }).board.available, false, "no board fields at all: offline, not an error");
  const a = p.files.artifacts[0];
  eq({ category: a.category, previewMode: a.previewMode, mtimeMs: a.mtimeMs, isSymlink: a.isSymlink, broken: a.broken, bundle: a.bundle, empty: a.empty },
    { category: "deliverable", previewMode: "markdown", mtimeMs: 0, isSymlink: false, broken: false, bundle: false, empty: false });
  assert.equal(m.normalizeShow({ ...live, files: { ...live.files, artifacts: [{ name: "z.txt", relPath: "artifacts/z.txt", absPath: "/z", bytes: 0, editable: true }] } }).files.artifacts[0].empty, true,
    "an older proj's 0-byte file reads as empty");
  assert.equal(m.normalizeShow({ ...live, files: { ...live.files, artifacts: [{ name: "v.mp4", relPath: "artifacts/v.mp4", absPath: "/v.mp4", bytes: 5, editable: true }] } }).files.artifacts[0].editable, false,
    "an older proj's video isn't editable by its extension");
}

console.log("ok: Project reads proj show/list (Wave 2 board, artifacts and 7-part budget, or an older proj's), works out a budget without one, sets only the six keys, flips links, builds file-browser trees and finds the focused project");
