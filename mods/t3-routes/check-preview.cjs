// Ports' full-tab view (preview.js) over a stand-in for the live page: what Retry, Esc, a hidden page and a session's end do.
const assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm");
const kit = require("../../shared/check-kit.js"), { find } = kit, el = kit.elements();

const calls = [], timers = [], said = [];
let started = { ok: false, error: "no plannotator" }, state = null, focused = true, shown = true;
// browser-view.js's own state, as its load, pause and daemon leave it (shared/check-browser-view.cjs checks the real one).
class BrowserView {
  constructor({ focus }) { this.focus = focus; this.resetView(""); this.loading = false; this.sock = null; this.zoom = 1; }
  resetView(url) { this.error = ""; this.loading = true; this.nav = { url, title: "" }; }
  load(url) { if (!url) return; calls.push(["load", url]); this.resetView(url); }
  pause() { calls.push(["pause"]); this.loading = false; }
  send(m) { calls.push(["send", m.t]); }
  area(_t, id) { return el().id(id); }
}
const c = vm.createContext({ BrowserView, div: el, v_flex: el, h_flex: el, blank: (_t, id) => el().id(id), button: (_t, id) => el().id(id), tipped: (_v, _t, _id, _label, x) => x,
  hairline: () => "", readout: () => el(), TEXT: {}, appHome: () => "/app", exec: async (cmd, args) => { calls.push([cmd, ...args]); return { code: 0 }; }, readTextFile: async () => state,
  notify: (n) => said.push(n.title), startPlannotatorSession: async () => started, stopPlannotatorSession: async ({ stateFile }) => { calls.push(["stop", stateFile]); } });
vm.runInContext(`${kit.strip(fs.readFileSync(`${__dirname}/preview.js`, "utf8"))};globalThis.P = RoutePreview`, c);

const cx = { notify() {}, stop_propagation() {}, spawn: (f) => { void f(cx); }, timer: { after: (_ms, f) => timers.push(f) } };
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
const route = { title: "App" }, theme = new Proxy({}, { get: () => "#000000" });
const closed = [];
const make = () => { calls.length = timers.length = closed.length = said.length = 0; return new c.P({ focus: { is_focused: () => focused }, isClosed: () => false, isShown: () => shown, onClose: (_cx, focus) => closed.push(focus) }); };
const draw = (p) => p.render({ hot: null }, theme, { wide: false, toggleWide() {}, openOut() {}, copy() {}, copied: null });
const did = (name) => calls.filter((x) => x[0] === name);

(async () => {
  // A page that failed stays with the daemon: reloading it there would leave the error up over the page that came back.
  const p = make();
  p.preview(route, "http://a/", cx);
  p.sock = {}; p.error = "refused"; p.loading = false;
  p.reload(cx);
  assert.deepEqual([p.error, did("load").length, did("send").length], ["", 2, 0], "Retry asks for the page anew");
  p.loading = false; p.reload(cx);
  assert.equal(did("send").length, 1, "a page that shows is reloaded where it is");

  const a = make();
  a.annotate(route, "http://a/", null, cx); await settle();
  assert.deepEqual([a.open.error, a.loading], ["no plannotator", false], "nothing loads once it has failed");

  const message = find(draw(a), "t3-routes-pv-msg");
  message.handlers.on_key_down({ key: "escape" }, cx);
  assert.deepEqual([message.style.track_focus, a.isOpen()], [a.focus, false], "Esc works with no page drawn");

  started = { ok: true, url: "http://p/", stateFile: "/s", pid: 2 };
  const h = make();
  h.annotate(route, "http://a/", null, cx); shown = false; await settle();
  assert.equal(did("load").length, 0, "not drawn while hidden");
  shown = true; h.resume(cx);
  assert.deepEqual(did("load"), [["load", "http://p/"]], "drawn once it's in front");

  // Sent from Zen, say, while the keyboard was in a terminal: the view closes and leaves the keyboard there.
  const end = async (had) => {
    const d = make();
    d.annotate(route, "http://a/", null, cx); await settle();
    focused = had; state = '{"status":"done"}';
    timers.shift()(cx); await settle();
    return [d.isOpen(), ...closed];
  };
  assert.deepEqual([await end(false), await end(true)], [[false, false], [false, true]]);

  console.log("routes preview ok");
})().catch((e) => { console.error(e); process.exit(1); });
