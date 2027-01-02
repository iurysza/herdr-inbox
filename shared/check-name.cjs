// What a terminal is on (name.js) in a fake herdr: the one rule for Inbox cards, the agents list, tabs and pane headers.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { strip } = require("./check-kit.js");

const program = { name: "Pi", key: "pi", agent: true };
const pane = { pane: "p2", terminal: "t2", tab: "b", title: "pi", cwd: "/home/me/project", program, status: "working" };
const shell = { pane: "p3", terminal: "t3", tab: "b", title: "me@mac: ~/project", cwd: "/home/me/project", program: { name: "zsh", key: "shell", shell: true }, status: null };
const review = { pane: "p4", terminal: null, mod: "review-pane", tab: "b", title: "review-pane", cwd: null };
const tab = { id: "b", name: "Release", named: true };
let tabList = [tab];
let terms = [{ address: "t2", state: "live", status: "working", program, labels: {} }, { address: "t3", state: "live", status: null, program: shell.program, labels: {} }], agentList = [];
const sharedValues = {}, reads = { terminals: 0, spaces: 0, agents: 0 };
const lists = {
  terminals: () => { reads.terminals++; return [...terms]; },
  spaces: () => { reads.spaces++; return [{ id: "s1", name: "project", tabs: tabList }]; },
  agents: () => { reads.agents++; return agentList; },
};
const context = vm.createContext({ ...lists, shared: (k) => sharedValues[k] ?? null });
vm.runInContext(strip(fs.readFileSync(path.join(__dirname, "name.js"), "utf8")) + "\nglobalThis.name = { namer, programOf, modStatus, isTellingTitle, cleanPromptTitle, extractPromptFromArgv, extractModelFromArgv, needsSessionTitle, subAgentName };", context);
const { namer, programOf, modStatus, isTellingTitle, cleanPromptTitle, extractPromptFromArgv, extractModelFromArgv, needsSessionTitle, subAgentName } = context.name;
const named = (x = pane) => namer()(x);

// A caller that has read the lists for its own draw hands them in: each read copies every terminal, space or agent, and a
// pane header, a tab bar and both sidebars each name what they draw.
{
  const held = { terminals: lists.terminals(), spaces: lists.spaces(), agents: lists.agents() };
  reads.terminals = reads.spaces = reads.agents = 0;
  assert.equal(namer(held)(pane), "Release");
  assert.deepEqual(reads, { terminals: 0, spaces: 0, agents: 0 }, "handed the draw's lists, it reads none again");
  assert.equal(namer({ terminals: held.terminals })(pane), "Release");
  assert.deepEqual(reads, { terminals: 0, spaces: 1, agents: 1 }, "it reads only what it wasn't handed");
  reads.terminals = reads.spaces = reads.agents = 0;
  assert.equal(namer()(pane), "Release");
  assert.deepEqual(reads, { terminals: 1, spaces: 1, agents: 1 }, "handed nothing, it reads each once");
}

// Pi's session, else (agents only) a named tab, else a telling title, else the program.
// When alone in a named tab, the tab's name beats a telling title.
pane.title = "✳ Review PR";
agentList = [{ address: "t2", tab: "b" }];
assert.equal(named(), "Release", "lone top-level agent in a named tab keeps the tab name over a telling title");
terms[0].labels["pi.session"] = "Fix login";
assert.equal(named(), "Fix login");
delete terms[0].labels["pi.session"];

// Split tab with two top-level agents: the oldest keeps the tab's name (the agent the tab was named for), later ones
// show their own telling titles, and colliding untitled agents are disambiguated so two cards never read identically.
{
  const claude = { name: "Claude Code", key: "claude", agent: true };
  const opencode = { name: "OpenCode", key: "opencode", agent: true };
  const piA = { pane: "p2", terminal: "t2", tab: "b", title: "π - project", cwd: "/home/me/project", program, status: "working" };
  const piB = { pane: "p5", terminal: "t5", tab: "b", title: "pi", cwd: "/home/me/project", program, status: "idle" };
  terms.push({ address: "t5", state: "live", status: "idle", program, labels: {} });
  agentList = [{ address: "t2", tab: "b" }, { address: "t5", tab: "b" }];
  assert.equal(named(piA), "Release", "the tab's first agent keeps the bare tab name");
  assert.equal(named(piB), "Release #2", "second colliding unnamed Pi in a split named tab gets ordinal #2");
  assert.deepEqual({ ...namer().parts(piB) }, { title: "Release", tag: "#2", full: "Release #2" });

  // The first agent keeps the tab name over its telling title; the one split in later keeps its own title.
  const tellingA = { ...piA, program: claude, title: "✳ Fix auth" };
  const tellingB = { ...piB, program: opencode, title: "OC | Review PR" };
  agentList = [
    { address: "t2", tab: "b", program: claude, title: "✳ Fix auth", status: "working" },
    { address: "t5", tab: "b", program: opencode, title: "OC | Review PR", status: "idle" },
  ];
  assert.equal(named(tellingA), "Release", "the tab's first agent keeps the tab name over its telling title");
  assert.equal(named(tellingB), "Review PR", "a later agent in the tab keeps its own telling title");

  // A later untitled agent falls back to the tab name too, so the two are told apart.
  agentList = [
    { address: "t2", tab: "b", program: claude, title: "✳ Fix auth", status: "working" },
    { address: "t5", tab: "b", program, title: "pi", status: "idle" },
  ];
  assert.equal(named(tellingA), "Release", "the tab's first agent keeps the bare tab name");
  assert.equal(named(piB), "Release · Pi", "an untitled later agent falls back to the tab name and carries the tag");

  // A Pi with pi.session in a split tab still prioritizes its session name.
  terms[0].labels["pi.session"] = "Fix login";
  agentList = [{ address: "t2", tab: "b", program, title: "pi", status: "working" }, { address: "t5", tab: "b", program, title: "pi", status: "idle" }];
  assert.equal(named(piA), "Fix login", "pi.session still wins in a split tab");
  assert.equal(named(piB), "Release", "peer without session keeps plain tab name when pi.session avoids collision");
  delete terms[0].labels["pi.session"];

  // A sub-agent beside its parent leaves the tab name to the parent and never inherits it.
  terms.at(-1).parent = "t2";
  assert.equal(named(tellingA), "Release", "parent stays lone top-level agent so tab name beats its telling title");
  assert.equal(named(piB), "Pi", "same-tab sub-agent never inherits its tab's name");

  // A sub-agent in its own separate named tab still never inherits the tab name.
  const kidTab = { id: "b2", name: "Worker tab", named: true };
  tabList = [tab, kidTab];
  agentList = [{ address: "t2", tab: "b" }, { address: "t5", tab: "b2" }];
  assert.equal(named({ ...piB, tab: "b2" }), "Pi", "separate-tab sub-agent never inherits its tab's name");
  assert.equal(named({ ...tellingB, tab: "b2" }), "Review PR", "separate-tab sub-agent uses its telling title");
  tabList = [tab];

  // An agent spawned from a live non-agent shell counts as a top-level agent.
  terms[0].parent = "t3";
  terms.pop();
  agentList = [{ address: "t2", tab: "b" }];
  assert.equal(named(tellingA), "Release", "shell-spawned agent alone in a named tab is top-level");
  delete terms[0].parent;

  // Grandchild agent whose root exited but whose middle pane-less parent is a live sub-agent stays a sub-agent.
  terms.push(
    { address: "t0", state: "exited", status: "idle", program, labels: {} },
    { address: "t1", parent: "t0", state: "live", status: "working", program, labels: {} },
    { address: "t6", parent: "t1", state: "live", status: "idle", program, labels: {} },
  );
  const grand = { pane: "p6", terminal: "t6", tab: "b2", title: "pi", cwd: "/home/me/project", program, status: "idle" };
  tabList = [tab, kidTab];
  agentList = [{ address: "t6", tab: "b2" }];
  assert.equal(named(grand), "Pi", "grandchild under a live pane-less sub-agent never inherits tab name");
  terms.splice(terms.length - 3, 3);
  tabList = [tab];

  // Parent cycle between non-agent shells terminates cleanly and treats the agent as top-level.
  terms.push({ address: "s-loop", parent: "t3", state: "live", status: null, program: shell.program, labels: {} });
  terms[1].parent = "s-loop";
  terms[0].parent = "s-loop";
  agentList = [{ address: "t2", tab: "b" }];
  assert.equal(named(tellingA), "Release", "cycle in non-agent parents does not loop or mark agent as sub-agent");
  delete terms[0].parent; delete terms[1].parent; terms.pop();
  agentList = [];
}
pane.title = "pi";

tab.named = false; pane.title = "π - Review PR - project";
assert.equal(named(), "Review PR");
pane.title = "π - project";
assert.equal(named(), "Pi", "Pi's unnamed title is only its folder, which the space already says");
pane.title = "⠋ project";
assert.equal(named(), "Pi", "nor Codex's: its spinner and project");
pane.title = "OC | Review PR";
assert.equal(named(), "Pi", "another agent's mark left behind in the same terminal is ignored");
pane.program = { name: "OpenCode", key: "opencode", agent: true };
assert.equal(named(), "Review PR");
pane.program = program;
pane.title = "✳ Review PR";
assert.equal(named(), "Review PR");
pane.title = "pi";
assert.equal(named(), "Pi");
terms[0].labels["pi.session"] = "Fix login"; pane.title = "π - Fix login - project";
pane.program = { name: "Git Changes", key: "lazygit", agent: false };
assert.equal(named(), "Git Changes", "lazygit after Pi in the same shell: Pi's session and title are left behind");
pane.title = "OC | old";
assert.equal(named(), "Git Changes", "lazygit after OpenCode in the same shell: OpenCode's title is left behind");
pane.program = null;
assert.equal(named(), "t2", "null program after OpenCode ignores leftover mark");
pane.title = "π - jinjiebewater";
assert.equal(named(), "t2", "null program after Pi ignores leftover mark");
for (const other of [
  { name: "Antigravity", key: "antigravity", agent: true },
  { name: "Claude Code", key: "claude", agent: true },
]) {
  pane.program = other;
  pane.title = "π - jinjiebewater";
  assert.equal(named(), other.name, `${other.name} after Pi in the same terminal ignores leftover Pi mark`);
  pane.title = "OC | old";
  assert.equal(named(), other.name, `${other.name} after OpenCode in the same terminal ignores leftover OpenCode mark`);
}
pane.program = program; delete terms[0].labels["pi.session"];

// A shell: its prompt's title and its own address tell nothing.
tab.named = true;
assert.equal(named(shell), "zsh");
shell.title = "t3";
assert.equal(named(shell), "zsh");

// A mod pane: the title, icon and status its mod gives for its tab; another tab's isn't its own.
assert.equal(named(review), "review-pane");
sharedValues["review-pane.titles"] = { a: "review · other", b: "review · fix" };
assert.equal(named(review), "review · fix");
assert.equal(programOf(review), null);
sharedValues["review-pane.program"] = { icon: "mods/review-pane/logo.svg", tint: false };
assert.equal(programOf(review).icon, "mods/review-pane/logo.svg");
assert.equal(programOf(pane), program);
sharedValues["review-pane.status"] = { a: "working" };
assert.equal(modStatus(review), null);
sharedValues["review-pane.status"] = { b: "blocked" };
assert.equal(modStatus(review), "blocked");

// Title hygiene: reject command lines, paths, URLs, UUIDs and opaque IDs across all harnesses.
{
  const agy = { name: "Antigravity", key: "antigravity", agent: true };
  const codex = { name: "Codex", key: "codex", agent: true };
  for (const bad of [
    "agy",
    "agy --conversation=cc8c662c-e5f5-4ed6-a568-8229189a1a0a",
    "claude --resume 106be91e-e965-4700-8ee2-4490d04838e0",
    "codex --model o3",
    "pi -c",
    "FOO=1 node index.js",
    "./scripts/sync.sh",
    "../herdr/inbox",
    "mods/nexus-agents/name.js",
    "https://example.com/thread/123",
    "cc8c662c-e5f5-4ed6-a568-8229189a1a0a",
    "01a21d39dde0707f",
    "msg_01M8PKKD46FHQB6ZA9MYEGCT1S",
  ]) {
    assert.equal(isTellingTitle(bad, { x: { program: agy }, folder: "new", spaceName: "new", address: "t1jd" }), false, `rejects untelling title: ${bad}`);
  }
  assert.equal(isTellingTitle("mytool --flag", { term: { foreground: { name: "mytool", argv: ["mytool", "--flag"] } }, x: { program: codex } }), false, "rejects foreground command match");
  assert.equal(isTellingTitle("Fix auth", { x: { program: agy }, folder: "new", spaceName: "new", address: "t1jd" }), true, "keeps real titles");
  assert.equal(isTellingTitle("Update --strict flag", { x: { program: agy } }), true, "keeps English titles mentioning a flag");
}

// Prompt and model extraction helpers.
{
  assert.equal(cleanPromptTitle("<USER_REQUEST>\n/implicit-state-machines\n</USER_REQUEST>"), "Implicit state machines");
  assert.equal(cleanPromptTitle("/plan Fix sidebar card titles"), "Fix sidebar card titles");
  assert.equal(cleanPromptTitle("read this inbox and its artifacts: https://host.ts.net:57348/#thread=msg_123"), "Read this inbox and its artifacts");
  assert.equal(extractPromptFromArgv(["/bin/zsh", "-lic", '"$@"; exec "$0" -li', "/bin/zsh", "agy", "--model", "gemini-4-neon-high", "-i", "Audit memory leaks"]), "Audit memory leaks");
  assert.equal(extractPromptFromArgv(["/bin/zsh", "-l"]), null);
  assert.equal(extractModelFromArgv(["/bin/zsh", "-lic", '"$@"; exec "$0" -li', "/bin/zsh", "pi", "--model", "claude-code/claude-opus-5-5:medium", "Fix tests"]), "claude-opus-5-5:medium");
}

// Real Heavy Runners Research scenario: two agy agents in one named tab, plus lone agy control tab.
{
  const agy = { name: "Antigravity", key: "antigravity", agent: true };
  const claude = { name: "Claude Code", key: "claude", agent: true };
  const sp = [
    { id: "sp-new", name: "new", tabs: [{ id: "tb-heavy", name: "Heavy Runners Research", named: true }] },
    { id: "sp-sync", name: "agents2", tabs: [{ id: "tb-sync", name: "Sync Agents2 Macs", named: true }] },
  ];
  const t1jd = { address: "t1jd", state: "live", status: "done", created_ms: 1000, cwd: "/Users/me/new", program: agy, title: "agy", argv: ["/bin/zsh", "-l"], foreground: { name: "agy", argv: ["agy"] }, labels: {} };
  const t1jk = { address: "t1jk", state: "live", status: "idle", created_ms: 2000, cwd: "/Users/me/new", program: agy, title: "agy --conversation=cc8c662c-e5f5-4ed6-a568-8229189a1a0a", argv: ["/bin/zsh", "-l"], foreground: { name: "agy", argv: ["agy", "--conversation=cc8c662c-e5f5-4ed6-a568-8229189a1a0a"] }, labels: {} };
  const t1j7 = { address: "t1j7", state: "live", status: "idle", created_ms: 3000, cwd: "/Users/me/agents2", program: agy, title: "agy", argv: ["/bin/zsh", "-l"], labels: {} };
  const ags = [
    { address: "t1jd", tab: "tb-heavy", space_name: "new", status: "done", program: agy, title: t1jd.title },
    { address: "t1jk", tab: "tb-heavy", space_name: "new", status: "idle", program: agy, title: t1jk.title },
    { address: "t1j7", tab: "tb-sync", space_name: "agents2", status: "idle", program: agy, title: t1j7.title },
  ];

  // Control: lone agy agent keeps tab name and needs no session probe.
  const withoutSessions = namer({ terminals: [t1jd, t1jk, t1j7], spaces: sp, agents: ags });
  assert.equal(withoutSessions(ags[2]), "Sync Agents2 Macs", "control single-agent agy tab keeps its tab name");
  assert.equal(needsSessionTitle(ags[2], { term: t1j7, tab: sp[1].tabs[0], leads: 1 }), false, "lone named tab needs no session probe");
  assert.equal(needsSessionTitle(ags[0], { term: t1jd, tab: sp[0].tabs[0], leads: 2 }), true, "shared untitled agy agent requests session title");

  // Fallback before session titles resolve: never shows "agy" or UUIDs, and always distinguishes cards stably.
  assert.equal(withoutSessions(ags[0]), "Heavy Runners Research");
  assert.equal(withoutSessions(ags[1]), "Heavy Runners Research #2", "the later agent falling back to the tab name carries the tag");
  assert.deepEqual({ ...withoutSessions.parts(ags[0]) }, { title: "Heavy Runners Research", tag: null, full: "Heavy Runners Research" });

  // With resolved session titles: the first keeps the tab name, the later one gets its real task title.
  const withSessions = namer({
    terminals: [t1jd, t1jk, t1j7], spaces: sp, agents: ags,
    sessionTitles: { t1jd: "Inbox And Artifacts Analysis", t1jk: "Implicit state machines" },
  });
  assert.equal(withSessions(ags[0]), "Heavy Runners Research", "the tab's first agent keeps its name");
  assert.equal(withSessions(ags[1]), "Implicit state machines");
  assert.equal(withSessions.parts(ags[0]).tag, null);
  assert.equal(withSessions(ags[2]), "Sync Agents2 Macs", "lone control agent still keeps its named tab");

  // Identical session titles (e.g. unrenamed fork): the first keeps the tab name, so the two no longer collide.
  const sameSessions = namer({
    terminals: [t1jd, t1jk], spaces: sp, agents: ags.slice(0, 2),
    sessionTitles: { t1jd: "Inbox And Artifacts Analysis", t1jk: "Inbox And Artifacts Analysis" },
  });
  assert.equal(sameSessions(ags[0]), "Heavy Runners Research");
  assert.equal(sameSessions(ags[1]), "Inbox And Artifacts Analysis");

  // Disambiguation ladder: branch > folder > harness > model > ordinal.
  const byBranch = namer({
    terminals: [t1jd, t1jk], spaces: sp, agents: ags.slice(0, 2),
    panes: [{ pane: "p1", terminal: "t1jd", tab: "tb-heavy", branch: "fix/auth" }, { pane: "p2", terminal: "t1jk", tab: "tb-heavy", branch: "main" }],
  });
  assert.equal(byBranch(ags[0]), "Heavy Runners Research");
  assert.equal(byBranch(ags[1]), "Heavy Runners Research · main");

  const byFolder = namer({
    terminals: [{ ...t1jd, cwd: "/repo/web" }, { ...t1jk, cwd: "/repo/api" }], spaces: sp, agents: ags.slice(0, 2),
  });
  assert.equal(byFolder(ags[0]), "Heavy Runners Research");
  assert.equal(byFolder(ags[1]), "Heavy Runners Research · api");

  const mixedHarness = namer({
    terminals: [t1jd, { ...t1jk, program: claude }], spaces: sp,
    agents: [ags[0], { ...ags[1], program: claude, title: "claude" }],
  });
  assert.equal(mixedHarness(ags[0]), "Heavy Runners Research");
  assert.equal(mixedHarness({ ...ags[1], program: claude, title: "claude" }), "Heavy Runners Research · Claude Code");

  const byModel = namer({
    terminals: [
      { ...t1jd, argv: ["/bin/zsh", "-lic", '"$@"; exec "$0" -li', "/bin/zsh", "agy", "--model", "gemini-4-neon-high"] },
      { ...t1jk, argv: ["/bin/zsh", "-lic", '"$@"; exec "$0" -li', "/bin/zsh", "agy", "--model", "gemini-4-neon-low"] },
    ],
    spaces: sp, agents: ags.slice(0, 2),
  });
  assert.equal(byModel(ags[0]), "Heavy Runners Research");
  assert.equal(byModel(ags[1]), "Heavy Runners Research · gemini-4-neon-low");

  // Explicit pane_name and initial argv prompt beat fallback too.
  const withPaneName = namer({
    terminals: [t1jd, t1jk], spaces: sp,
    agents: [{ ...ags[0], pane_name: "Scale sets" }, ags[1]],
  });
  assert.equal(withPaneName({ ...ags[0], pane_name: "Scale sets" }), "Scale sets");
  assert.equal(withPaneName(ags[1]), "Heavy Runners Research");
}

// Two Pi workers in one named tab started from the same prompt. An ordinary pane name still yields to Pi's session; the
// name Smart Rename wrote and marked (smart-rename.pane) names worker A on its card (AgentInfo pane_name) and its header
// (PaneInfo name), above Pi's session. B and the tab keep theirs.
{
  const sp = [{ id: "s9", name: "Heavy Runners Stage2", tabs: [{ id: "tw", name: "Prepare Fleet PRs", named: true }] }];
  const argv = ["pi", "--model", "m", "Prepare the fleet PRs for the scale set rollout"];
  const wA = { address: "t9a", state: "live", status: "working", program, labels: {}, argv, created_ms: 1, cwd: "/w" };
  const wB = { address: "t9b", state: "live", status: "working", program, labels: {}, argv, created_ms: 2, cwd: "/w" };
  const agA = { address: "t9a", pane: "p9a", tab: "tw", status: "working", program, title: "pi", pane_name: null };
  const agB = { address: "t9b", pane: "p9b", tab: "tw", status: "working", program, title: "pi", pane_name: null };
  const paneA = { pane: "p9a", terminal: "t9a", tab: "tw", title: "pi", name: null, cwd: "/w", program, status: "working" };
  const paneB = { pane: "p9b", terminal: "t9b", tab: "tw", title: "pi", name: null, cwd: "/w", program, status: "working" };
  const view = () => namer({ terminals: [wA, wB], spaces: sp, agents: [agA, agB], panes: [paneA, paneB] });
  assert.equal(view()(agA), "Prepare Fleet PRs", "the tab's first worker keeps the tab name");
  assert.equal(view()(agB), "Prepare the fleet PRs for the scale set", "the later worker shows its prompt, so the two read apart");

  wA.labels["pi.session"] = wB.labels["pi.session"] = "prepare-fleet-prs";
  agA.pane_name = paneA.name = "Fleet Rollout";
  assert.equal(view()(agA), "prepare-fleet-prs #1", "an ordinary pane name yields to Pi's session; #1/#2 tell them apart");
  assert.equal(view()(agB), "prepare-fleet-prs #2");

  wA.labels["smart-rename.pane"] = "Fleet Rollout";
  assert.equal(view()(agA), "Fleet Rollout", "A's card shows the name Smart Rename wrote, over Pi's session");
  assert.equal(view()(paneA), "Fleet Rollout", "A's pane header shows it too");
  assert.equal(view()(agB), "prepare-fleet-prs", "B keeps Pi's session, with no tag once A no longer collides");
  assert.equal(view()(paneB), "prepare-fleet-prs");
  assert.equal(sp[0].tabs[0].name, "Prepare Fleet PRs");

  agA.pane_name = paneA.name = "Typed By Hand";
  assert.equal(view()(agA), "prepare-fleet-prs #1", "a name typed over Smart Rename's no longer carries its mark");
  delete wA.labels["pi.session"];
  assert.equal(view()(agA), "Typed By Hand", "without Pi's session an ordinary pane name still names the agent");
}

// Real Thoughtbox RS scenario: a tab renamed "👑 Thoughtbox RS Lead" holds the lead Pi (its terminal title set by
// pi-tmux-kebab-title) and a Pi resumed later in a split. The lead keeps the tab's name; the resumed one shows its own.
// In an unnamed tab the lead still falls back to its own title.
{
  const lead = { address: "t21m", state: "live", status: "idle", created_ms: 100, program, cwd: "/w/thoughtbox-rs", title: "pi | you-are-the-project-lead", labels: {}, argv: ["pi", "--model", "m", "You are the project lead for Thoughtbox RS. Load the skill."] };
  const resumed = { address: "t22q", state: "live", status: "idle", created_ms: 200, program, cwd: "/w/thoughtbox-rs", title: "π - thoughtbox-rs", labels: {}, argv: ["pi", "--session", "/x.jsonl"] };
  const kid = { address: "t224", parent: "t21m", state: "live", status: "done", created_ms: 150, program, cwd: "/w/s4", title: "pi | you-are-an-independent-r", labels: {} };
  const agLead = { address: "t21m", tab: "tl", status: "idle", program, title: lead.title };
  const agResumed = { address: "t22q", tab: "tl", status: "idle", program, title: resumed.title };
  const agKid = { address: "t224", tab: "tl", status: "done", program, title: kid.title };
  const view = (tabEntry, sessionTitles = {}) => namer({
    terminals: [lead, resumed, kid], spaces: [{ id: "s", name: "Thoughtbox RS", tabs: [tabEntry] }],
    agents: [agResumed, agKid, agLead], sessionTitles,
  });
  const renamed = { id: "tl", name: "👑 Thoughtbox RS Lead", named: true };
  assert.equal(view(renamed)(agLead), "👑 Thoughtbox RS Lead", "a renamed tab names its lead even after a split");
  assert.equal(view(renamed, { t22q: "You are the project lead for Thoughtbox RS" })(agResumed), "You are the project lead for Thoughtbox RS");
  assert.equal(view(renamed)(agKid), "pi | you-are-an-independent-r", "a sub-agent never inherits the tab name");
  assert.equal(view({ id: "tl", name: "1", named: false })(agLead), "pi | you-are-the-project-lead", "an unnamed tab falls back to the agent's own title");
}

// proj's `project.title`: a worker's slug name (hc run --name) reads as its title; a Lead in a named tab keeps the tab.
{
  const lead = { address: "L", state: "live", status: "idle", program, cwd: "/w", title: "pi", labels: { "project.title": "Thoughtbox Lead" } };
  const worker = { address: "W", parent: "L", state: "live", status: "working", program, cwd: "/w", title: "π - fix - w", name: "fix-nsspellchecker-rootcause",
    labels: { "project.title": "Fix NSSpellChecker Root Cause", "pi.session": "fix" } };
  const bare = { address: "B", parent: "L", state: "live", status: "idle", program, name: "heap-leak-sweep", labels: { "project.title": "  " } };
  const view = (tab) => namer({ terminals: [lead, worker, bare], spaces: [{ id: "s", name: "S", tabs: [tab] }],
    agents: [{ address: "L", tab: "tl", status: "idle", program, title: "pi" }, { address: "W", tab: "tl", status: "working", program, title: worker.title }] });
  assert.equal(view({ id: "tl", name: "1", named: false })({ address: "W", tab: "tl", status: "working", program, title: worker.title }), "Fix NSSpellChecker Root Cause", "a sub-agent's project.title beats its Pi session and slug");
  assert.equal(view({ id: "tl", name: "1", named: false })({ address: "L", tab: "tl", status: "idle", program, title: "pi" }), "Thoughtbox Lead", "a top-level agent's project.title beats a weak title");
  assert.equal(view({ id: "tl", name: "👑 Lead", named: true })({ address: "L", tab: "tl", status: "idle", program, title: "pi" }), "👑 Lead", "a named tab still names its lone Lead");
  assert.equal(subAgentName(worker), "Fix NSSpellChecker Root Cause");
  assert.equal(subAgentName(bare), "heap-leak-sweep", "a blank title falls back to the name");
  assert.equal(subAgentName({ address: "X", program: { name: "Pi" }, labels: {} }), "Pi");
}

console.log("ok: one name for a terminal everywhere, from the lists its caller already read.");
