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
vm.runInContext(src + "\nglobalThis.m = { LIMIT, normalizeList, normalizeShow, normalizeBudget, fallbackBudget, segments, budgetLevel, configText, configArgs, linkArgs, cliError, parseJson, withBudget, detectProject, plannotatorProjectId, inboxUrl, boardUrl, urlOpeners, utf8Bytes, kb, editableKey, projectFileRoots, pickerChoices, pickChoice, CONFIG_KEYS };", context);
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

console.log("ok: Project reads proj show/list, works out a budget without one, sets only the six keys, flips links, builds file-browser trees and finds the focused project");
