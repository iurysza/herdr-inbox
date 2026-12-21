// Plannotator Inbox session matching, URL routing (local vs Tailnet), tracker, button/picker and Board card mark behavior.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const kit = require("./check-kit.js");

const element = kit.elements({ args: "auto", adds: ["child", "content", "trigger"] });
const { find, walk, strings, fire, plain } = kit;

function load() {
  const execCalls = [], hcCalls = [], notices = [], boundKeys = [], jobs = [], timers = [];
  let online = [{ name: null, layout: "ready" }, { name: "jetson-nano", layout: "ready" }];
  let platform = "macos";
  let execAnswer = async () => ({ code: 1, stdout: "" });
  let hcAnswer = async () => ({ code: 1, stdout: "" });
  const theme = {
    foreground: "#f4f4f6", muted: "#a9a9b4", dim: "#77777f", accent: "#6b93ff",
    popover: "#1c1c1f", border: "#2c2c2f", selected: "#2c2c2f", hover: "#202024",
    input: "#26262a", solid: "#ffffff", solid_foreground: "#000000", raised: "#252529",
  };
  const files = ["store.js", "color.js", "motion.js", "tip.js", "focus.js", "button.js", "list.js", "menu-row.js", "plannotator.js"];
  const code = files.map((f) => kit.strip(fs.readFileSync(path.join(__dirname, f), "utf8"))).join("\n")
    + "\nglobalThis.api = { sessionFromTerm, parsePresenceLsof, propagatePidParents, plannotatorBaseUrl, normalizePlannotatorThreads, resolvePlannotatorProject, projectInboxUrl, inboxInfoFor, openPlannotatorUrl, plannotatorTracker, plannotatorButton, plannotatorCornerStamp, cornerStampColors, opaqueOver, cardFromTerm, cardUrl, boardCardButton, boardCardLabel, stopsInit };";
  const env = {
    checking: () => false,
    exec: async (cmd, args, opts) => { execCalls.push([cmd, args, opts]); return execAnswer(cmd, args, opts); },
    hc: async (args) => { hcCalls.push(args); return hcAnswer(args); },
    machines: () => online,
    notify: (n) => notices.push(n),
    settings: () => ({ zoom: 1 }),
    window: Object.assign(() => ({ platform, visible: true, active: true }), { mouse_position: () => ({ x: 0, y: 0 }), viewport_size: () => ({ width: 1200, height: 800 }) }),
    props: () => ({}),
    shared: () => null,
    setShared() {},
    keys: () => [],
    closeOverlay() {},
    div: () => element("div"),
    svg: (src) => element("svg", src),
    h_flex: () => element("h"),
    v_flex: () => element("v"),
    Popover: { new: (id) => element("popover").id(id) },
    Popup: { new: (id, trigger) => element("popup").id(id).child(trigger) },
  };
  const context = vm.createContext(env);
  vm.runInContext(code, context, { filename: "shared/plannotator.js" });
  const cx = {
    notified: 0,
    stopped: 0,
    notify() { this.notified++; },
    stop_propagation() { this.stopped++; },
    bind_keys(b) { boundKeys.push(b); },
    focus_handle: () => ({ focus() {}, is_focused: () => false }),
    spawn: (fn) => { const p = fn(cx); jobs.push(p); return p; },
    timer: {
      every(_ms, fn) { return { fn, cancel() {} }; },
      after(ms, fn) { const t = { ms, fn, cancelled: false, cancel() { this.cancelled = true; } }; timers.push(t); return t; },
    },
  };
  return {
    api: context.api,
    context,
    cx,
    theme,
    execCalls,
    hcCalls,
    notices,
    boundKeys,
    jobs,
    timers,
    setOnline(next) { online = next; },
    setPlatform(next) { platform = next; },
    setExec(fn) { execAnswer = fn; },
    setHc(fn) { hcAnswer = fn; },
    async drain() {
      while (timers.some((t) => !t.cancelled)) {
        const due = timers.filter((t) => !t.cancelled);
        timers.length = 0;
        for (const t of due) { t.cancelled = true; t.fn(cx); }
      }
      await Promise.all(jobs.splice(0));
    },
  };
}

(async () => {
  // 1. sessionFromTerm: Pi session file + explicit labels
  {
    const { api } = load();
    assert.equal(api.sessionFromTerm({
      labels: { "pi.session.file": "/Users/me/.pi/agent/sessions/--proj--/2026-11-25T17-47-12-406Z_01a213d1-9696-7099-aaf9-a9be869b2de4.jsonl" },
    }), "01a213d1-9696-7099-aaf9-a9be869b2de4");
    assert.equal(api.sessionFromTerm({
      labels: { "agy.session": "bb8d0a52-840d-4b57-9233-3b6a46b126f1", "pi.session.file": "/tmp/other_01a213d1-9696-7099-aaf9-a9be869b2de4.jsonl" },
    }), "bb8d0a52-840d-4b57-9233-3b6a46b126f1", "explicit session label wins");
    assert.equal(api.sessionFromTerm({ labels: { "pi.session.file": "/tmp/not-a-uuid.txt" } }), null);
    assert.equal(api.sessionFromTerm(null), null);
  }

  // 2. parsePresenceLsof + propagatePidParents: maps shell PID, drops shared ancestor
  {
    const { api } = load();
    const lsof = [
      "p15986",
      "f43",
      "n/Users/me/.gemini/antigravity-cli/presence",
      "f158",
      "n/Users/me/.gemini/antigravity-cli/presence/af13130a-83c2-484c-bc47-9d5db9e98ee0.lock",
      "p95324",
      "f42",
      "n/Users/me/.gemini/antigravity-cli/presence",
      "f158",
      "n/Users/me/.gemini/antigravity-cli/presence/bb8d0a52-840d-4b57-9233-3b6a46b126f1.lock",
    ].join("\n");
    const parsed = api.parsePresenceLsof(lsof);
    assert.equal(parsed.get(15986), "af13130a-83c2-484c-bc47-9d5db9e98ee0");
    assert.equal(parsed.get(95324), "bb8d0a52-840d-4b57-9233-3b6a46b126f1");

    const ps = "15986 15855\n15855 500\n95324 95214\n95214 500\n500 1\n";
    const map = plain(api.propagatePidParents(parsed, ps));
    assert.equal(map["15986"], "af13130a-83c2-484c-bc47-9d5db9e98ee0");
    assert.equal(map["15855"], "af13130a-83c2-484c-bc47-9d5db9e98ee0", "shell parent inherits unique agy session");
    assert.equal(map["95214"], "bb8d0a52-840d-4b57-9233-3b6a46b126f1");
    assert.equal(map["500"], undefined, "shared herdr-core ancestor with multiple sessions is dropped");
  }

  // 3. plannotatorBaseUrl: local vs remote (Tailnet)
  {
    const { api } = load();
    const urls = { localUrl: "http://localhost:61726/", tailnetUrl: "https://home-mac.example.ts.net:61726/" };
    assert.equal(api.plannotatorBaseUrl(urls, null), "http://localhost:61726");
    assert.equal(api.plannotatorBaseUrl(urls, "jetson-nano"), "https://home-mac.example.ts.net:61726");
    assert.equal(api.plannotatorBaseUrl({ localUrl: "http://localhost:57348/" }, "jetson-nano"), "http://localhost:57348");
  }

  // 4. normalizePlannotatorThreads: open questions, dedupe active vs archived, participants, sort order
  {
    const { api } = load();
    const active = {
      sections: [
        {
          id: "quiet",
          threads: [{
            thread_id: "msg_quiet",
            subject: "Quiet note",
            section: "quiet",
            questions: { open: 0 },
            unread: false,
            last_at: "2026-11-29T12:00:00Z",
            author: { session: "sess-1" },
          }],
        },
        {
          id: "waiting",
          threads: [{
            thread_id: "msg_open",
            subject: "Needs decision",
            section: "waiting",
            questions: { open: 2 },
            unread: false,
            last_at: "2026-11-29T10:00:00Z",
            author: { session: "other" },
            participants: [{ session: "sess-1" }],
          }],
        },
      ],
    };
    const archived = {
      threads: [
        {
          thread_id: "msg_open",
          subject: "Stale archived duplicate",
          section: "archived",
          questions: { open: 0 },
          last_at: "2026-11-29T09:00:00Z",
          author: { session: "sess-1" },
        },
        {
          thread_id: "msg_old",
          subject: "Archived thread",
          section: "archived",
          questions: { open: 0 },
          last_at: "2026-11-28T09:00:00Z",
          author: { session: "sess-2" },
        },
      ],
    };
    const { bySession } = plain(api.normalizePlannotatorThreads(active, archived, "https://work.ts.net:57348/"));
    assert.equal(bySession["sess-1"].hasOpen, true);
    assert.equal(bySession["sess-1"].openCount, 2);
    assert.deepEqual(bySession["sess-1"].threads.map((t) => t.id), ["msg_open", "msg_quiet"], "open question thread sorts first and active beats archived duplicate");
    assert.equal(bySession["sess-1"].threads[0].url, "https://work.ts.net:57348/#thread=msg_open");
    assert.equal(bySession["sess-2"].hasOpen, false);
    assert.equal(bySession["sess-2"].threads[0].archived, true);
    const proj = (raw) => plain(api.normalizePlannotatorThreads({ threads: [{ thread_id: "msg_p", author: { session: "s" }, ...raw }] }, null, "http://localhost:1")).bySession.s.threads[0].url;
    assert.equal(proj({ project_id: "prj_A B" }), "http://localhost:1/#project=prj_A%20B&thread=msg_p", "project_id scopes the thread link");
    assert.equal(proj({ project: { id: "prj_2" } }), "http://localhost:1/#project=prj_2&thread=msg_p", "project.id is the fallback");
    assert.equal(proj({ project_id: "  " }), "http://localhost:1/#thread=msg_p", "no project keeps the plain thread link");
  }

  // 4b. normalizePlannotatorThreads: mirrors Plannotator attached-agent state (live agents, session_ended, continues, launch)
  {
    const { api } = load();
    const active = {
      agents: [
        {
          agents: [
            { session: "live-attached", live: true, state: "waiting" },
            { session: "stale-not-live", live: false, state: "waiting" },
            { session: "ended-agent", live: true, state: "ended" },
            { session: "live-continuing", live: true, state: "idle", continues: ["ended-prev", "live-attached"] },
            { session: "live-launched", live: true, state: "idle", launch_thread: "msg_launched" },
          ],
        },
      ],
      sections: [
        {
          id: "waiting",
          threads: [
            {
              thread_id: "msg_live",
              subject: "Attached chat",
              section: "waiting",
              questions: { open: 1 },
              author: { session: "live-attached" },
            },
            {
              thread_id: "msg_unattached",
              subject: "No agent attached",
              section: "waiting",
              questions: { open: 2 },
              author: { session: "absent-session" },
              participants: [{ session: "stale-not-live" }, { session: "ended-agent" }],
            },
            {
              thread_id: "msg_ended",
              subject: "Session ended thread",
              section: "waiting",
              questions: { open: 1 },
              session_ended: true,
              author: { session: "live-attached" },
            },
            {
              thread_id: "msg_continued",
              subject: "Continued thread",
              section: "holding",
              questions: { open: 1 },
              author: { session: "ended-prev" },
            },
            {
              thread_id: "msg_launched",
              subject: "Launched thread",
              section: "quiet",
              questions: { open: 0 },
              author: { session: null },
            },
          ],
        },
      ],
    };
    const archived = {
      threads: [
        {
          thread_id: "msg_unattached_arch",
          subject: "Old unattached",
          section: "archived",
          author: { session: "absent-session" },
        },
      ],
    };
    const { bySession } = plain(api.normalizePlannotatorThreads(active, archived, "http://localhost:61726"));
    assert.deepEqual(bySession["live-attached"].threads.map((t) => t.id), ["msg_live"], "live attached agent keeps active thread and drops session_ended thread");
    assert.equal(bySession["absent-session"], undefined, "session with no attached agent on Plannotator gets no icon");
    assert.equal(bySession["stale-not-live"], undefined, "agent with live=false gets no icon even when state=waiting");
    assert.equal(bySession["ended-agent"], undefined, "agent with state=ended gets no icon");
    assert.deepEqual(bySession["live-continuing"].threads.map((t) => t.id), ["msg_continued"], "continuing live agent inherits ended predecessor thread without stealing another live agent's thread");
    assert.deepEqual(bySession["live-launched"].threads.map((t) => t.id), ["msg_launched"], "launched live agent links to its launch thread");

    // Empty agents list means no live agents are attached anywhere on Plannotator.
    const none = plain(api.normalizePlannotatorThreads({ agents: [], sections: active.sections }, archived, "http://localhost:61726"));
    assert.deepEqual(none.bySession, {}, "empty Plannotator agents list hides all icons");
  }

  // 5. plannotatorTracker: probes local Pi + local Agy (via hc get + lsof) + remote jetson-nano Tailnet URL
  {
    const env = load();
    env.setExec(async (_cmd, _args, opts) => {
      if (opts?.on === "jetson-nano") {
        return {
          code: 0,
          stdout: JSON.stringify({
            ok: true,
            localUrl: "http://localhost:57348/",
            tailnetUrl: "https://jetson-nano.example.ts.net:57348/",
            active: {
              sections: [{
                id: "waiting",
                threads: [{
                  thread_id: "msg_remote",
                  subject: "Remote PR review",
                  section: "waiting",
                  questions: { open: 1 },
                  author: { session: "11111111-1111-1111-1111-111111111111" },
                }],
              }],
            },
            archived: { threads: [] },
            cardProjects: { crd_REMOTE1: "prj_REMOTE" },
            cardInfo: { crd_REMOTE1: { title: "Remote card", column: "in_review", you: "Approve it" } },
            lsof: "",
            ps: "",
            piPids: {},
          }),
        };
      }
      return {
        code: 0,
        stdout: JSON.stringify({
          ok: true,
          localUrl: "http://localhost:61726/",
          tailnetUrl: "https://home-mac.example.ts.net:61726/",
          active: {
            sections: [{
              id: "new",
              threads: [
                {
                  thread_id: "msg_agy",
                  subject: "Agy check",
                  section: "new",
                  questions: { open: 0 },
                  unread: true,
                  author: { session: "af13130a-83c2-484c-bc47-9d5db9e98ee0" },
                },
                {
                  thread_id: "msg_claude",
                  subject: "Claude lead check",
                  section: "waiting",
                  questions: { open: 2 },
                  unread: false,
                  author: { session: "38165310-cc09-4b50-8659-410d4d4adcd0" },
                },
              ],
            }],
          },
          archived: { threads: [] },
          lsof: "p15986\nn/Users/me/.gemini/antigravity-cli/presence/af13130a-83c2-484c-bc47-9d5db9e98ee0.lock\n",
          ps: "15986 15855\n15855 1\n16324 16205\n16205 1\n",
          piPids: {},
          claudePids: { "16324": "38165310-cc09-4b50-8659-410d4d4adcd0" },
        }),
      };
    });
    env.setHc(async (args) => {
      if (args[0] === "get" && args[1] === "t1fm") {
        return { code: 0, stdout: JSON.stringify({ pid: 15855, foreground: { pid: 15986, name: "agy" } }) };
      }
      if (args[0] === "get" && args[1] === "t1t5") {
        return { code: 0, stdout: JSON.stringify({ pid: 16205, foreground: { pid: 16324, name: "2.1.337" } }) };
      }
      return { code: 1, stdout: "" };
    });

    const terms = [
      { address: "t1fm", state: "live", program: { key: "antigravity", name: "Antigravity" }, labels: {} },
      { address: "t1t5", state: "live", program: { key: "claude", name: "Claude Code" }, labels: { card: "crd_01M9T75WCNCSE4JFHKEG4ZC89T" } },
      { address: "jetson-nano/t101", state: "live", program: { key: "pi", name: "Pi" }, labels: { "pi.session.file": "/home/w/2026-11-29_11111111-1111-1111-1111-111111111111.jsonl", card: "crd_REMOTE1" } },
      { address: "t1zz", state: "live", program: { key: "pi", name: "Pi" }, labels: { card: "  " } },
    ];
    const tracker = env.api.plannotatorTracker();
    const f1 = tracker.frame(terms);
    assert.equal(f1.forAddress("t1fm"), null);
    assert.equal(f1.forAddress("t1t5"), null);
    assert.equal(f1.forAddress("jetson-nano/t101"), null);
    assert.equal(f1.cardFor("t1t5"), null, "no card link before the machine's Plannotator URL is known");
    f1.flush(env.cx);
    await env.drain();

    const f2 = tracker.frame(terms);
    const agyInfo = plain(f2.forAddress("t1fm"));
    const claudeInfo = plain(f2.forAddress("t1t5"));
    const remoteInfo = plain(f2.forAddress("jetson-nano/t101"));
    assert.equal(agyInfo.hasOpen, false);
    assert.equal(agyInfo.threads[0].url, "http://localhost:61726/#thread=msg_agy", "local agy resolves via lsof+ps+hc get to localhost URL");
    assert.equal(claudeInfo.hasOpen, true);
    assert.equal(claudeInfo.openCount, 2);
    assert.equal(claudeInfo.threads[0].url, "http://localhost:61726/#thread=msg_claude", "local Claude Code resolves via claudePids+ps+hc get without claude.session label");
    assert.equal(remoteInfo.hasOpen, true);
    assert.equal(remoteInfo.threads[0].url, "https://jetson-nano.example.ts.net:57348/#thread=msg_remote", "remote Pi resolves to Tailnet URL");
    assert.deepEqual(plain(f2.cardFor("t1t5")), { id: "crd_01M9T75WCNCSE4JFHKEG4ZC89T", url: "http://localhost:61726/#board&card=crd_01M9T75WCNCSE4JFHKEG4ZC89T" }, "card label opens the card on the local Board");
    assert.deepEqual(plain(f2.cardFor("jetson-nano/t101")), { id: "crd_REMOTE1", url: "https://jetson-nano.example.ts.net:57348/#board&project=prj_REMOTE&card=crd_REMOTE1", title: "Remote card", column: "in_review", you: "Approve it" }, "remote card opens on its Tailnet Board, in its project");
    assert.equal(f2.cardFor("t1fm"), null, "no card label, no card mark");
    assert.equal(f2.cardFor("t1zz"), null, "a blank card label is no card");
    assert.equal(f2.cardFor("pane:p1"), null);

    // Disconnected remote machine clears its cached state.
    env.setOnline([{ name: null, layout: "ready" }]);
    const f3 = tracker.frame(terms);
    assert.equal(f3.forAddress("jetson-nano/t101"), null);
    f3.flush(env.cx);
    tracker.close();
  }

  // 6. Clean Triage data: actionable vs Done, doneCount, project resolution and the project Inbox portal
  {
    const { api } = load();
    const base = "http://localhost:61726/";
    const projects = [
      { id: "prj_INFRA", name: "agent-infra", root: "/Users/me/.projects/agent-infra", combined: [] },
      { id: "prj_TB", name: "thoughtbox", root: "/Users/me/.projects/thoughtbox", combined: [{ id: "prj_TBRS", name: "thoughtbox-rs", root: "/Users/me/dev/thoughtbox-rs" }] },
      { id: "prj_CHIEF", name: "chief", root: "/Users/me/.moshi/chief", combined: [] },
      { id: "prj_TOOLS", name: "tools", root: "/Users/me/dev/tools", combined: [] },
    ];
    const active = {
      sections: [
        { id: "waiting", threads: [{ thread_id: "msg_q", project_id: "prj_INFRA", subject: "Icon direction", questions: { open: 3 }, author: { session: "lead" } }] },
        { id: "new", threads: [{ thread_id: "msg_u", project_id: "prj_INFRA", subject: "Fresh report", questions: { open: 0 }, unread: true, last_at: "2026-12-15T10:00:00Z", author: { session: "lead" } }] },
        { id: "quiet", threads: [{ thread_id: "msg_read", project_id: "prj_INFRA", subject: "Read update", questions: { open: 0 }, unread: false, author: { session: "lead" } }] },
      ],
    };
    const archived = { threads: [
      { thread_id: "msg_d1", project_id: "prj_INFRA", subject: "Done one", unread: true, questions: { open: 2 }, author: { session: "lead" } },
      { thread_id: "msg_d2", project_id: "prj_PIW", subject: "Pi Wrapped", author: { session: "chief" } },
      { thread_id: "msg_d3", project_id: "prj_PIW", subject: "Pi Wrapped 2", author: { session: "chief" } },
    ] };
    const { bySession } = plain(api.normalizePlannotatorThreads(active, archived, base));
    const lead = bySession.lead;
    assert.deepEqual(lead.actionable.map((x) => x.id), ["msg_q", "msg_u"], "open question and unread are actionable; read and Done threads aren't");
    assert.equal(lead.doneCount, 2, "a read active thread and an archived one count as done");
    assert.ok(!lead.actionable.some((x) => x.archived), "an archived thread is never actionable, even unread with open questions");
    assert.equal(lead.projectId, "prj_INFRA");
    assert.deepEqual(bySession.chief.actionable, [], "Done only: nothing actionable");
    assert.equal(bySession.chief.doneCount, 2);

    // Resolution: id (also a combined one's), then ~/.projects/<slug>, then the deepest root holding cwd.
    assert.deepEqual(plain(api.resolvePlannotatorProject(projects, { id: "prj_TBRS" })), { id: "prj_TBRS", name: "thoughtbox-rs" });
    assert.deepEqual(plain(api.resolvePlannotatorProject(projects, { id: "prj_GONE" })), { id: "prj_GONE", name: null }, "an unknown id still scopes the link");
    assert.equal(api.resolvePlannotatorProject(projects, { slug: "thoughtbox", cwd: "/Users/me/dev/tools/x" }).id, "prj_TB", "project label beats cwd");
    assert.equal(api.resolvePlannotatorProject(projects, { cwd: "/Users/me/dev/thoughtbox-rs/src" }).id, "prj_TBRS", "cwd under a combined root");
    assert.equal(api.resolvePlannotatorProject(projects, { cwd: "/Users/me/dev/toolsmith" }), null, "a sibling folder with a shared prefix doesn't match");
    assert.equal(api.resolvePlannotatorProject(projects, {}), null);
    assert.equal(api.projectInboxUrl(base, "prj_INFRA"), "http://localhost:61726/#project=prj_INFRA");
    assert.equal(api.projectInboxUrl(base, null), "http://localhost:61726/", "no project: the whole Inbox");
    assert.equal(api.projectInboxUrl("", "prj_INFRA"), null);

    // Lead with threads: its project from the threads, the portal URL scoped to it.
    const leadTerm = { labels: { project: "agent-infra", "project.role": "lead" }, cwd: "/Users/me/.projects/agent-infra" };
    const li = plain(api.inboxInfoFor({ base, sessionInfo: lead, projects, term: leadTerm, portal: true }));
    assert.equal(li.projectInboxUrl, "http://localhost:61726/#project=prj_INFRA");
    assert.equal(li.projectName, "agent-infra");
    assert.equal(li.actionable.length, 2);

    // Chief (Shepherd): Done threads filed elsewhere; its own cwd names its Inbox.
    const chiefTerm = { labels: { "project.role": "chief", "project.title": "Shepherd" }, cwd: "/Users/me/.moshi/chief" };
    const ci = plain(api.inboxInfoFor({ base, sessionInfo: bySession.chief, projects, term: chiefTerm, portal: true }));
    assert.equal(ci.projectInboxUrl, "http://localhost:61726/#project=prj_CHIEF", "the terminal's own project beats a Done thread's");
    assert.deepEqual(ci.actionable, []);
    assert.equal(ci.doneCount, 2);

    // A Lead with no threads at all, but its project exists in Plannotator: the quiet portal still shows.
    const pl = plain(api.inboxInfoFor({ base, sessionInfo: null, projects, term: { labels: { project: "thoughtbox", "project.role": "lead" }, cwd: "/elsewhere" }, portal: true }));
    assert.deepEqual({ url: pl.projectInboxUrl, name: pl.projectName, n: pl.actionable.length, done: pl.doneCount }, { url: "http://localhost:61726/#project=prj_TB", name: "thoughtbox", n: 0, done: 0 });
    assert.equal(api.inboxInfoFor({ base, sessionInfo: null, projects, term: { labels: {}, cwd: "/nowhere" }, portal: true }), null, "no threads and no project: no mark");
    assert.equal(api.inboxInfoFor({ base, sessionInfo: null, projects, term: { labels: {}, cwd: "/Users/me/dev/tools" }, portal: false }), null, "a plain terminal with no threads gets no mark");
    assert.equal(api.inboxInfoFor({ base: "", sessionInfo: lead, projects, term: leadTerm, portal: true }), null, "no base URL, no mark");

    // Threads with no project and no project match: the unscoped Inbox.
    const loose = plain(api.normalizePlannotatorThreads({ threads: [{ thread_id: "msg_l", unread: true, author: { session: "w" } }] }, null, base)).bySession.w;
    const wi = plain(api.inboxInfoFor({ base, sessionInfo: loose, projects, term: { labels: {}, cwd: "/tmp" } }));
    assert.equal(wi.projectId, null);
    assert.equal(wi.projectInboxUrl, "http://localhost:61726/", "fallback is the whole Inbox");
  }

  // 6b. plannotatorButton: hidden when none; 0 actionable opens the project Inbox in one click; else actionable rows + Inbox footer
  {
    const env = load();
    env.setExec(async () => ({ code: 0, stdout: "" }));
    const view = { hot: null, plannotatorMenu: null, plannotatorAt: -1, plannotatorKeys: env.cx.focus_handle() };
    env.api.stopsInit(view, env.cx);
    const draw = (address, info, mod = "mods/t3-inbox") => env.api.plannotatorButton(view, env.theme, { mod, address, info, now: 10_000 });

    assert.equal(draw("t0", null), null);

    const done = { id: "msg_d", subject: "Pi Wrapped", openCount: 0, needsAttention: false, unread: false, archived: true, lastAt: 1000, url: "http://localhost:61726/#project=prj_PIW&thread=msg_d" };
    const shepherd = { threads: [done, { ...done, id: "msg_d2" }], actionable: [], doneCount: 2, hasOpen: false, openCount: 0, projectId: "prj_CHIEF", projectName: "chief", projectInboxUrl: "http://localhost:61726/#project=prj_CHIEF" };
    const quietEl = draw("t1", shepherd);
    const quietBtn = find(quietEl, "plannotator-t1");
    assert.ok(quietBtn, "quiet mail mark drawn");
    assert.equal(find(quietEl, "plannotator-t1-dot"), null, "no dot with nothing actionable");
    assert.equal(find(quietEl, "plannotator-menu-t1"), null, "no popover with nothing actionable");
    assert.equal(quietBtn.style.accessibility_label, "Open chief Inbox (2 done)");
    fire(quietBtn, "on_click", {}, env.cx);
    assert.deepEqual(plain(env.execCalls.pop().slice(0, 2)), ["open", ["-b", "app.zen-browser.zen", "http://localhost:61726/#project=prj_CHIEF"]], "one click opens the project Inbox, not a Done thread");

    const empty = { threads: [], actionable: [], doneCount: 0, hasOpen: false, openCount: 0, projectId: "prj_TB", projectName: "thoughtbox", projectInboxUrl: "http://localhost:61726/#project=prj_TB" };
    assert.equal(find(draw("t2", empty), "plannotator-t2").style.accessibility_label, "Open thoughtbox Inbox", "a Lead with no threads still gets the portal");
    const nameless = { ...empty, projectId: null, projectName: null, projectInboxUrl: "http://localhost:61726/" };
    assert.equal(find(draw("t3", nameless), "plannotator-t3").style.accessibility_label, "Open Plannotator Inbox", "no project: generic label");

    const q = { id: "msg_a", subject: "Icon direction v3", openCount: 1, needsAttention: true, unread: false, archived: false, lastAt: 9000, url: "https://work.ts.net:57348/#project=prj_TB&thread=msg_a" };
    const u = { id: "msg_b", subject: "Audio feedback", openCount: 0, needsAttention: false, unread: true, archived: false, lastAt: 0, url: "https://work.ts.net:57348/#project=prj_TB&thread=msg_b" };
    const busy = { threads: [q, u, done], actionable: [q, u], doneCount: 8, hasOpen: true, openCount: 1, projectId: "prj_TB", projectName: "Thoughtbox", projectInboxUrl: "https://work.ts.net:57348/#project=prj_TB" };
    const closedEl = draw("work/t2", busy, "mods/t3-agents");
    assert.ok(find(closedEl, "plannotator-work/t2-dot"), "attention dot with actionable threads");
    assert.equal(find(closedEl, "plannotator-panel-work/t2"), null, "picker closed before click");

    fire(find(closedEl, "plannotator-menu-work/t2"), "on_open_change", true, env.cx);
    const panel = find(draw("work/t2", busy, "mods/t3-agents"), "plannotator-panel-work/t2");
    assert.ok(panel, "1+ actionable opens the popover");
    const text = strings(panel);
    assert.ok(text.includes("Icon direction v3") && text.includes("1 open"));
    assert.ok(text.includes("Audio feedback") && text.includes("unread"));
    assert.ok(!text.includes("Pi Wrapped"), "Done threads stay out of the popover");
    assert.equal(find(panel, "plannotator-pick-2-work/t2"), null, "only actionable rows");
    const footer = find(panel, "plannotator-inbox-work/t2");
    assert.ok(footer, "footer portal row");
    assert.equal(footer.style.accessibility_label, "Open Thoughtbox Inbox (8 done)");
    assert.ok(text.includes("Open Thoughtbox Inbox") && text.includes("(8 done)"));
    assert.ok(walk(panel).some((n) => n.source === "mods/t3-agents/icons/arrow-up-right.svg"), "external arrow on the footer");

    fire(find(panel, "plannotator-pick-0-work/t2"), "on_click", {}, env.cx);
    assert.equal(view.plannotatorMenu, null, "picking closes the popover");
    assert.deepEqual(plain(env.execCalls.pop().slice(0, 2)), ["open", ["-b", "app.zen-browser.zen", q.url]], "a row opens its thread");

    fire(find(draw("work/t2", busy, "mods/t3-agents"), "plannotator-menu-work/t2"), "on_open_change", true, env.cx);
    const panel2 = find(draw("work/t2", busy, "mods/t3-agents"), "plannotator-panel-work/t2");
    fire(find(panel2, "plannotator-inbox-work/t2"), "on_click", {}, env.cx);
    assert.deepEqual(plain(env.execCalls.pop().slice(0, 2)), ["open", ["-b", "app.zen-browser.zen", "https://work.ts.net:57348/#project=prj_TB"]], "the footer opens the project Inbox");

    // Enter on the footer, reached by keys, opens the Inbox too.
    fire(find(draw("work/t2", busy, "mods/t3-agents"), "plannotator-menu-work/t2"), "on_open_change", true, env.cx);
    view.plannotatorAt = 2;
    fire(find(draw("work/t2", busy, "mods/t3-agents"), "plannotator-panel-work/t2"), "on_action:t3_plannotator_pick", {}, env.cx);
    assert.deepEqual(plain(env.execCalls.pop().slice(0, 2)), ["open", ["-b", "app.zen-browser.zen", "https://work.ts.net:57348/#project=prj_TB"]]);
  }

  // 6c. Tracker: the probe's projects give a Lead with no session the portal; a plain shell with none gets nothing
  {
    const env = load();
    env.setExec(async () => ({ code: 0, stdout: JSON.stringify({
      ok: true, localUrl: "http://localhost:61726/", active: { sections: [] }, archived: { threads: [] }, lsof: "", ps: "", piPids: {},
      projects: [{ id: "prj_PL", name: "proj · .projects", root: "/Users/me/.projects/proj", combined: [] }],
    }) }));
    const terms = [
      { address: "t29j", state: "live", cwd: "/Users/me/.projects/proj", labels: { project: "proj", "project.role": "lead" } },
      { address: "t2bx", state: "live", cwd: "/Users/me/.projects/proj", labels: {} },
    ];
    const tracker = env.api.plannotatorTracker();
    const f1 = tracker.frame(terms);
    assert.equal(f1.forAddress("t29j"), null);
    f1.flush(env.cx);
    await env.drain();
    const f2 = tracker.frame(terms);
    const lead = plain(f2.forAddress("t29j"));
    assert.equal(lead.projectInboxUrl, "http://localhost:61726/#project=prj_PL");
    assert.equal(lead.projectName, "proj · .projects");
    assert.deepEqual(lead.actionable, []);
    assert.equal(f2.forAddress("t2bx"), null, "a shell in the folder isn't a Lead: no mark");
    tracker.close();
  }

  // 6d. Corner Stamp: the Project card's Inbox mark, same clicks and keys as the mail mark, its ring in the row's ground
  {
    const env = load();
    env.setExec(async () => ({ code: 0, stdout: "" }));
    const t = env.theme;
    const view = { hot: null, plannotatorMenu: null, plannotatorAt: -1, plannotatorKeys: env.cx.focus_handle() };
    env.api.stopsInit(view, env.cx);
    const draw = (address, info, o = {}) => env.api.plannotatorCornerStamp(view, o.theme ?? t, { mod: "mods/t3-inbox", address, info, now: 10_000, ground: "#111111", keyContext: "InboxPlannotatorMenu", actionName: "t3_inbox_plannotator_pick", ...o });
    const stampOf = (ring) => ring.items.find((n) => n.style.w === 11);
    const flapOf = (ring) => walk(ring).find((n) => n.source === "mods/t3-inbox/icons/mail-flap.svg");

    assert.equal(draw("t0", null), null, "no Inbox, no stamp");

    const quiet = { threads: [], actionable: [], doneCount: 0, projectName: "thoughtbox", projectInboxUrl: "http://localhost:61726/#project=prj_TB" };
    const el = draw("t1", quiet);
    assert.deepEqual([el.style.right, el.style.bottom], [-5.5, -5.5], "ring's outer corner 5.5 off the mark's: the stamp ends 4 past it");
    const ring = find(el, "plannotator-t1");
    assert.ok(ring, "quiet stamp drawn with the mail mark's id");
    assert.deepEqual([ring.style.p, ring.style.rounded, ring.style.bg], [1.5, 3.5, "#111111"], "1.5 knockout in the given ground");
    assert.equal(ring.style.accessibility_label, "Open thoughtbox Inbox");
    const st = stampOf(ring);
    assert.deepEqual([st.style.w, st.style.h, st.style.rounded, st.style.bg, st.style.border_color], [11, 9, 2, "#111111", t.muted], "quiet: 11x9, ground-filled, muted rule");
    const flap = flapOf(ring);
    assert.deepEqual([flap.style.left, flap.style.top, flap.style.w, flap.style.h, flap.style.text_color], [1, 1.25, 7, 4, t.muted], "the 7x4 flap at (1, 1.25)");
    assert.equal(find(el, "plannotator-menu-t1"), null, "quiet: no popover");
    let pressStopped = false;
    fire(ring, "on_mouse_down:left", {}, { ...env.cx, stop_propagation: () => { pressStopped = true; } });
    assert.ok(pressStopped, "a press stops at the stamp, so the row isn't lifted or opened");
    let clickStopped = false;
    fire(ring, "on_click", {}, { ...env.cx, stop_propagation: () => { clickStopped = true; } });
    assert.ok(clickStopped, "a click stops at the stamp");
    assert.deepEqual(plain(env.execCalls.pop().slice(0, 2)), ["open", ["-b", "app.zen-browser.zen", quiet.projectInboxUrl]], "quiet: one click opens the Inbox");

    view.hot = "plannotator-t1";
    const hotStamp = stampOf(find(draw("t1", quiet), "plannotator-t1"));
    assert.equal(hotStamp.style.border_color, t.foreground, "hovered, the quiet stamp brightens");
    view.hot = null;

    for (const ground of [t.chrome ?? "#18181b", t.hover, t.selected]) {
      const r = find(draw("t1", quiet, { ground }), "plannotator-t1");
      assert.equal(r.style.bg, ground, `ring follows the row ground ${ground}`);
      assert.equal(stampOf(r).style.bg, ground, "a quiet stamp's fill is the ground too");
    }

    const q = { id: "msg_a", subject: "Icon direction", openCount: 1, needsAttention: true, unread: false, archived: false, lastAt: 9000, url: "http://localhost:61726/#project=prj_TB&thread=msg_a" };
    const busy = { ...quiet, threads: [q], actionable: [q] };
    const lit = draw("t2", busy, { ground: t.hover });
    const litRing = find(lit, "plannotator-t2");
    const litStamp = stampOf(litRing);
    assert.deepEqual([litStamp.style.bg, litStamp.style.border_color, flapOf(litRing).style.text_color], [t.accent, t.accent, t.hover], "waiting: accent fill, flap cut in the ground");
    assert.equal(litRing.style.bg, t.hover);
    fire(find(lit, "plannotator-menu-t2"), "on_open_change", true, env.cx);
    assert.equal(view.plannotatorMenu, "t2", "waiting: the click opens the actionable popover");
    const panel = find(draw("t2", busy), "plannotator-panel-t2");
    assert.ok(panel && strings(panel).includes("Icon direction"));
    assert.ok(env.boundKeys.flat().some((k) => k.action === "t3_inbox_plannotator_pick" && k.context === "InboxPlannotatorMenu"), "Enter and Space bound in the Inbox's key context");
    const openStamp = stampOf(find(draw("t2", busy), "plannotator-t2"));
    assert.deepEqual([openStamp.style.bg, openStamp.style.border_color], [t.foreground, t.foreground], "menu open: lit as hovered");
    view.plannotatorAt = 0;
    fire(panel, "on_action:t3_inbox_plannotator_pick", {}, env.cx);
    assert.deepEqual(plain(env.execCalls.pop().slice(0, 2)), ["open", ["-b", "app.zen-browser.zen", q.url]], "Enter picks the thread");

    assert.deepEqual(plain(env.api.cornerStampColors(t, { lit: true, hot: false, ground: "#000000" })), { fill: t.accent, rule: t.accent, glyph: "#000000" });

    // Herdr's hover and selected are translucent washes over chrome: the stamp composites them, never paints them see-through.
    const { opaqueOver, cornerStampColors } = env.api;
    assert.equal(opaqueOver("#ffffff14", "#111317"), "#242629");
    assert.equal(opaqueOver("#ffffff24", "#111317"), "#333438");
    assert.equal(opaqueOver("#00000014", "#f4f4f5"), "#e1e1e2");
    assert.equal(opaqueOver("#202024", "#111317"), "#202024", "opaque stays as it is");
    assert.equal(opaqueOver("#ffffff14", undefined), "#ffffff14", "no base, nothing to composite over");
    for (const chrome of ["#111317", "#f4f4f5"]) {
      const th = { ...t, chrome };
      for (const ground of [chrome, "#ffffff14", "#ffffff24"]) {
        const solid = opaqueOver(ground, chrome);
        assert.match(solid, /^#[0-9a-f]{6}$/, `${ground} over ${chrome} is opaque`);
        assert.equal(cornerStampColors(th, { lit: false, hot: false, ground }).fill, solid, "quiet fill is the composited ground");
        for (const hot of [false, true]) assert.equal(cornerStampColors(th, { lit: true, hot, ground }).glyph, chrome, "waiting flap stays cut in chrome on rest, hover and selected");
        const r = find(draw("t1", quiet, { ground, theme: th }), "plannotator-t1");
        assert.equal(r.style.bg, solid, "the knockout ring is the composited ground");
      }
    }

    const ghost = draw("t3", busy, { ghost: true, ground: t.selected });
    assert.equal(walk(ghost).filter((n) => n.key).length, 0, "the lifted copy has no ids");
    assert.equal(walk(ghost).filter((n) => Object.keys(n.handlers).length).length, 0, "nor handlers");
    assert.equal(walk(ghost)[1].style.bg, t.selected, "its ring is the ghost's ground");
    assert.equal(stampOf(walk(ghost)[1]).style.bg, t.accent, "waiting still reads on the lifted copy");
  }

  // 7. Board card: `card=<crd_id>` label, its URL, and the dim mark that opens it
  {
    const env = load();
    const { api } = env;
    assert.equal(api.cardFromTerm({ labels: { card: "crd_01M9T75WCNCSE4JFHKEG4ZC89T" } }), "crd_01M9T75WCNCSE4JFHKEG4ZC89T");
    assert.equal(api.cardFromTerm({ labels: { card: "  crd_ABC  " } }), "crd_ABC", "trimmed");
    assert.equal(api.cardFromTerm({ labels: { card: "" } }), null, "empty label");
    assert.equal(api.cardFromTerm({ labels: { card: "crd_" } }), null, "bare prefix");
    assert.equal(api.cardFromTerm({ labels: { card: "msg_123" } }), null, "not a card id");
    assert.equal(api.cardFromTerm({ labels: { card: "crd_a&b" } }), null, "no URL-breaking characters");
    assert.equal(api.cardFromTerm({ labels: {} }), null);
    assert.equal(api.cardFromTerm(null), null);
    assert.equal(api.cardUrl("http://localhost:61726/", "crd_X1"), "http://localhost:61726/#board&card=crd_X1");
    assert.equal(api.cardUrl("", "crd_X1"), null, "no base, no link");
    assert.equal(api.cardUrl(null, "crd_X1"), null);
    assert.equal(api.cardUrl("http://localhost:61726", null), null);
    assert.equal(api.cardUrl("http://localhost:61726/", "crd_X1", "prj_P1"), "http://localhost:61726/#board&project=prj_P1&card=crd_X1", "a known project keeps one Board tab per project");
    assert.equal(api.cardUrl("http://localhost:61726/", "crd_X1", "nope&x"), "http://localhost:61726/#board&card=crd_X1", "a malformed project id is left out");
    assert.equal(api.cardUrl("http://localhost:61726/", "crd_X1", null), "http://localhost:61726/#board&card=crd_X1");

    env.setExec(async () => ({ code: 0, stdout: "" }));
    const view = { hot: null };
    env.api.stopsInit(view, env.cx);
    assert.equal(api.boardCardButton(view, env.theme, { mod: "mods/t3-inbox", address: "t0", card: null }), null, "no card, nothing drawn");
    const card = { id: "crd_X1", url: "http://localhost:61726/#board&card=crd_X1" };
    const el = api.boardCardButton(view, env.theme, { mod: "mods/t3-inbox", address: "t1", card });
    const btn = find(el, "board-card-t1");
    assert.ok(btn, "card mark drawn");
    assert.equal(btn.style.accessibility_label, "Open card on the board", "the label says what a click does");
    assert.equal(btn.style.text_color, env.theme.dim, "dim at rest");
    fire(btn, "on_click", {}, env.cx);
    assert.deepEqual(plain(env.execCalls.pop().slice(0, 2)), ["open", ["-b", "app.zen-browser.zen", "http://localhost:61726/#board&card=crd_X1"]], "click opens the card");
    assert.deepEqual(plain(api.boardCardLabel(card)), { label: "Open card on the board" }, "an unnamed card says what a click does");
    assert.deepEqual(plain(api.boardCardLabel({ ...card, title: "Wave 2", column: "in_review", you: "Approve the push" })), { label: "[in_review] Wave 2", hint: "You: Approve the push" }, "a named card shows [column] title and its you ask");
    assert.deepEqual(plain(api.boardCardLabel({ ...card, title: "Wave 2", column: "", you: " " })), { label: "Wave 2" }, "no column, no brackets; a blank you adds nothing");
    const named = api.boardCardButton(view, env.theme, { mod: "mods/t3-inbox", address: "t2", card: { ...card, title: "Wave 2", column: "todo" } });
    assert.equal(find(named, "board-card-t2").style.accessibility_label, "Open card on the board", "the button's label still says what a click does");
    const ghostEl = api.boardCardButton(view, env.theme, { mod: "mods/t3-inbox", address: "t1", card, ghost: true });
    assert.equal(find(ghostEl, "board-card-t1"), null, "the lifted copy has no ids");
  }

  // 8. Opener: Zen Browser first on macOS, the default browser when Zen fails or isn't installed; one command elsewhere
  {
    const env = load();
    const url = "http://localhost:61726/#board&project=prj_P1";
    env.setExec(async () => ({ code: 0 }));
    assert.equal(await env.api.openPlannotatorUrl(url), true);
    assert.deepEqual(plain(env.execCalls.map((c) => c.slice(0, 2))), [["open", ["-b", "app.zen-browser.zen", url]]], "Zen opens it; no second try");

    env.execCalls.length = 0;
    env.setExec(async (_cmd, args) => ({ code: args[0] === "-b" ? 1 : 0 }));
    assert.equal(await env.api.openPlannotatorUrl(url), true);
    assert.deepEqual(plain(env.execCalls.map((c) => c.slice(0, 2))), [["open", ["-b", "app.zen-browser.zen", url]], ["open", [url]]], "no Zen: plain open");
    assert.equal(env.notices.length, 0);

    env.execCalls.length = 0;
    env.setExec(async () => { throw new Error("gone"); });
    assert.equal(await env.api.openPlannotatorUrl(url), false);
    assert.equal(env.execCalls.length, 2, "both tried");
    assert.equal(env.notices.at(-1).title, "Couldn't open Plannotator Inbox");

    env.execCalls.length = 0;
    env.setPlatform("linux");
    env.setExec(async () => ({ code: 0 }));
    await env.api.openPlannotatorUrl(url);
    assert.deepEqual(plain(env.execCalls.map((c) => c.slice(0, 2))), [["xdg-open", [url]]]);
  }

  console.log("ok: Plannotator Inbox session links, Tailnet routing, thread picker and Board card mark");
})().catch((e) => { console.error(e); process.exitCode = 1; });
