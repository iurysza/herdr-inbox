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
    + "\nglobalThis.api = { sessionFromTerm, parsePresenceLsof, propagatePidParents, plannotatorBaseUrl, normalizePlannotatorThreads, openPlannotatorUrl, plannotatorTracker, plannotatorButton, cardFromTerm, cardUrl, boardCardButton, stopsInit };";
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
    assert.deepEqual(plain(f2.cardFor("jetson-nano/t101")), { id: "crd_REMOTE1", url: "https://jetson-nano.example.ts.net:57348/#board&project=prj_REMOTE&card=crd_REMOTE1" }, "remote card opens on its Tailnet Board, in its project");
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

  // 6. plannotatorButton: hidden when none, direct open on 1 thread, accent dot + Popover picker on 2+ threads
  {
    const env = load();
    env.setExec(async () => ({ code: 0, stdout: "" }));
    const view = { hot: null, plannotatorMenu: null, plannotatorAt: -1, plannotatorKeys: env.cx.focus_handle() };
    env.api.stopsInit(view, env.cx);

    assert.equal(env.api.plannotatorButton(view, env.theme, { mod: "mods/t3-inbox", address: "t0", info: null, now: 10_000 }), null);

    const quietSingle = {
      hasOpen: false,
      openCount: 0,
      threads: [{ id: "msg_1", subject: "Single quiet", openCount: 0, needsAttention: false, unread: false, archived: false, lastAt: 5000, url: "http://localhost:61726/#thread=msg_1" }],
    };
    const singleEl = env.api.plannotatorButton(view, env.theme, { mod: "mods/t3-inbox", address: "t1", info: quietSingle, now: 10_000 });
    assert.ok(find(singleEl, "plannotator-t1"), "renders icon button");
    assert.equal(find(singleEl, "plannotator-t1-dot"), null, "no accent dot when no open question");
    fire(find(singleEl, "plannotator-t1"), "on_click", {}, env.cx);
    assert.deepEqual(plain(env.execCalls.pop().slice(0, 2)), ["open", ["-b", "app.zen-browser.zen", "http://localhost:61726/#thread=msg_1"]], "1-thread click jumps straight to URL, in Zen");

    const multiOpen = {
      hasOpen: true,
      openCount: 2,
      threads: [
        { id: "msg_a", subject: "Open decision", openCount: 2, needsAttention: true, unread: true, archived: false, lastAt: 9000, url: "https://work.ts.net:57348/#thread=msg_a" },
        { id: "msg_b", subject: "Older summary", openCount: 0, needsAttention: false, unread: false, archived: true, lastAt: 4000, url: "https://work.ts.net:57348/#thread=msg_b" },
      ],
    };
    const drawMulti = () => env.api.plannotatorButton(view, env.theme, { mod: "mods/t3-agents", address: "work/t2", info: multiOpen, now: 10_000 });
    const closedEl = drawMulti();
    assert.ok(find(closedEl, "plannotator-work/t2-dot"), "accent dot shown when a thread has an open question");
    assert.equal(find(closedEl, "plannotator-panel-work/t2"), null, "picker closed before click");

    fire(find(closedEl, "plannotator-menu-work/t2"), "on_open_change", true, env.cx);
    assert.equal(view.plannotatorMenu, "work/t2");
    const openEl = drawMulti();
    const panel = find(openEl, "plannotator-panel-work/t2");
    assert.ok(panel, "2+ threads opens Popover picker");
    assert.ok(strings(panel).includes("Open decision"));
    assert.ok(strings(panel).includes("2 open"));
    assert.ok(strings(panel).includes("Older summary"));
    assert.ok(strings(panel).includes("archived"));

    fire(find(panel, "plannotator-pick-1-work/t2"), "on_click", {}, env.cx);
    assert.equal(view.plannotatorMenu, null, "selecting a thread closes picker");
    assert.deepEqual(plain(env.execCalls.pop().slice(0, 2)), ["open", ["-b", "app.zen-browser.zen", "https://work.ts.net:57348/#thread=msg_b"]], "opens chosen thread URL");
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
