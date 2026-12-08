// chatsTracker (mods/t3-inbox/chats.js): never calls hc() or init's cx.notify() during render();
// all reloads and PID probes run inside cx.spawn with the task's own cx.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const kit = require("./check-kit.js");
const element = kit.elements();

(async () => {
  let inRender = false;
  let resolveHc, resolveWatch, resolveRead;
  const hcCalls = [];
  const initNotifies = [];
  const taskNotifies = [];
  const timers = [];
  let watchCanceled = false, pollCanceled = false;

  const makeTaskCx = (tag) => ({
    notify() {
      if (inRender) throw new Error(`cx.notify() during render via ${tag}`);
      taskNotifies.push(tag);
    },
    sleep: () => Promise.resolve(),
    spawn(fn) {
      Promise.resolve().then(() => fn(makeTaskCx(`${tag}.spawn`)));
      return { cancel() {} };
    },
    timer: {
      after(ms, fn) {
        const t = { ms, fn, canceled: false, cancel() { this.canceled = true; } };
        timers.push(t);
        return t;
      },
      every() { return { cancel() { pollCanceled = true; } }; },
    },
  });

  const initCx = {
    notify() {
      initNotifies.push(new Error("initCx.notify called").stack);
      if (inRender) throw new Error("cx.notify() is not allowed during the 'render' phase");
    },
    spawn(fn) {
      Promise.resolve().then(() => fn(makeTaskCx("init.spawn")));
      return { cancel() {} };
    },
    timer: {
      after(ms, fn) {
        const t = { ms, fn, canceled: false, cancel() { this.canceled = true; } };
        timers.push(t);
        return t;
      },
      every() { return { cancel() { pollCanceled = true; } }; },
    },
  };

  const sharedState = { "chats.seen": {} };
  const ctx = vm.createContext({
    div: () => element("div"),
    svg: (s) => element("svg", s),
    h_flex: () => element("h_flex"),
    checking: () => false,
    home: () => "/tmp/fake-home",
    settings: () => ({ font_family: "JetBrains Mono" }),
    shared: (k) => sharedState[k],
    setShared: (k, v) => { sharedState[k] = v; },
    run() {},
    window: () => ({ visible: true }),
    hc(args) {
      hcCalls.push({ args, inRender });
      return new Promise((r) => { resolveHc = r; });
    },
    watchFolder() {
      const p = new Promise((r) => { resolveWatch = r; });
      p.cancel = () => { watchCanceled = true; resolveWatch([]); };
      return p;
    },
    readTextFile() {
      return new Promise((r) => { resolveRead = r; });
    },
    Date, Map, Set, Number, String, Array, Object, JSON, Math, Promise, Boolean,
  });

  const src = `
    const alpha = (c, a) => c + a;
    const stop = (_v, _t, _id, el) => el;
    const within = () => false;
    const glow = () => () => {};
    const tip = (_v, _t, _id, _l, el) => el;
    ${kit.strip(fs.readFileSync(path.join(__dirname, "chats.js"), "utf8"))}
    globalThis.chats = { chatsTracker };
  `;
  vm.runInContext(src, ctx);

  const tracker = ctx.chats.chatsTracker();
  tracker.start(initCx);
  await new Promise((r) => setImmediate(r));

  const idxJson = JSON.stringify({
    agents: { "t1@1234": { fgPid: 1234, program: "pi" }, "t2@5678": { fgPid: 5678, program: "pi" } },
    threads: { th1: { id: "th1", a: "t1@1234", b: "t2@5678", aAddress: "t1", bAddress: "t2", lastAt: 100, lastFrom: "t2@5678" } },
  });
  resolveRead(idxJson);
  await new Promise((r) => setImmediate(r));
  assert.equal(initNotifies.length, 0, "reload never calls stashed initCx.notify()");
  assert.equal(taskNotifies.length, 1, "reload notifies through spawned task cx");

  // During render(): forAddress() queues PID probes without calling hc() synchronously.
  inRender = true;
  const term = { address: "t1", status: "idle", program: { key: "pi", agent: true } };
  const frame = tracker.frame([term]);
  frame.forAddress({ address: "t1", program: { key: "pi", agent: true } });
  frame.flush(initCx);
  inRender = false;

  assert.equal(hcCalls.length, 0, "no hc() call runs synchronously during render()");
  assert.equal(timers.length, 1, "flush() schedules deferred drain via cx.timer.after(0)");

  // Run the deferred timer callback outside render(), then resolve hc().
  timers[0].fn(makeTaskCx("timer.drain"));
  await new Promise((r) => setImmediate(r));
  assert.equal(hcCalls.length, 1, "hc() runs after render via deferred drain");
  assert.equal(hcCalls[0].inRender, false);

  resolveHc({ code: 0, stdout: JSON.stringify({ pid: 100, foreground: { pid: 1234 } }) });
  await new Promise((r) => setImmediate(r));
  assert.equal(initNotifies.length, 0, "probeFgPid never calls stashed initCx.notify()");
  assert.equal(taskNotifies.length, 2, "probeFgPid notifies through spawned task cx");

  // Close cancels watch and poll cleanly.
  tracker.close();
  assert.equal(watchCanceled, true, "close() cancels watchFolder handle");
  assert.equal(pollCanceled, true, "close() cancels fallback poll timer");

  console.log("ok: chatsTracker defers PID probes out of render and never notifies via stashed init cx.");
})().catch((e) => { console.error(e); process.exitCode = 1; });
