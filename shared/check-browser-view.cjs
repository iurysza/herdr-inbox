// browser-view.js on a fake daemon: only the last page asked for opens, a pause drops one still on its way, and frames stack in order.
const assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm");
const { strip } = require("./check-kit.js");
(async () => {
  const sent = [];
  let join, feed;
  const files = { "state.json": '{"port":1,"version":9}', token: "tok\n" };
  const c = vm.createContext({ console, theme: () => ({ background: "#ffffff" }), settings: () => ({ zoom: 1 }), appHome: () => "/a", exec: async () => ({ code: 1, stdout: "", stderr: "no node" }), resolveNodeBin: async () => "node",
    readTextFile: async (f) => files[f.split("/").pop()] ?? null,
    net: { connect: () => new Promise((r) => { join = () => r({ write: async (s) => { sent.push(JSON.parse(s)); }, close() {}, read: () => new Promise((x) => { feed = x; }) }); }) } });
  vm.runInContext(`${strip(fs.readFileSync(`${__dirname}/browser-view.js`, "utf8"))};globalThis.V = BrowserView`, c);
  const after = [], cx = { notify() {}, spawn: (f) => { void f(cx); }, timer: { after: (_ms, f) => after.push(f) } };
  const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
  const make = () => new c.V({ focus: {}, isClosed: () => false, keyContext: "K", keyActions: "k" });
  const urls = () => sent.filter((m) => m.t === "open").map((m) => m.url);

  const v = make();
  v.load("file:///1", cx); v.load("file:///2", cx); await settle(); join(); await settle();
  assert.deepEqual([sent[0].t, sent[0].token, urls()], ["hello", "tok", ["file:///2"]]);
  assert.equal(v.schemeChanged(), false);
  v.load("file:///3", cx); v.pause(); await settle();
  assert.deepEqual([urls().length, sent.at(-1).t], [1, "pause"]);
  const line = (m) => Uint8Array.from(Buffer.from(`${JSON.stringify(m)}\n`));
  for (const n of [1, 2, 3]) { feed(line({ t: "frame", file: `f${n}`, w: 1, h: 1 })); await settle(); }
  after.splice(0).forEach((f) => f(cx));
  assert.deepEqual(Array.from(v.frames, (f) => f.file), ["f2", "f3"], "two stay, the newest on top");
  feed(null); await settle();
  assert.equal(v.sock, null, "the daemon went: the next load joins again");
  files.token = "";
  const w = make(); w.load("file:///4", cx); await settle();
  assert.deepEqual([w.error, w.loading], ["no node", false]);
  console.log("ok: a live page opens the last address asked for, stops when hidden and says why it couldn't start");
})().catch((e) => { console.error(e); process.exit(1); });
