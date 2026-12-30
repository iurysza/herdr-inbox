// A web page drawn live in a mod's own element, by Mentions' browserd: one headless Chromium for every mod, its state under
// data/mentions-browser. Routes' Preview and Project's Press each hold one; the bar round the page is theirs.
import { div, image } from "gpui-kit";
import { v_flex } from "gpui-base";
import { exec, appHome, theme, settings, readTextFile } from "herdr";
import net from "net";
import { resolveNodeBin } from "./fb/fb-actions.js";

// Routes ships the daemon, Mentions' own byte for byte; ENGINE is its ENGINE_VERSION, DAEMON the folder Mentions' writes.
const BROWSERD = "mods/t3-routes/browserd.mjs", ENGINE = 9, DAEMON = "data/mentions-browser";
const STACK = 2, PROMOTE_MS = 18;
const KEYS = {
  enter: ["Enter", "Enter", 13], backspace: ["Backspace", "Backspace", 8], tab: ["Tab", "Tab", 9],
  delete: ["Delete", "Delete", 46], left: ["ArrowLeft", "ArrowLeft", 37], up: ["ArrowUp", "ArrowUp", 38],
  right: ["ArrowRight", "ArrowRight", 39], down: ["ArrowDown", "ArrowDown", 40], home: ["Home", "Home", 36],
  end: ["End", "End", 35], pageup: ["PageUp", "PageUp", 33], pagedown: ["PageDown", "PageDown", 34],
  space: [" ", "Space", 32], f5: ["F5", "F5", 116],
};
// Keys Herdr would take for focus or tabs before the page sees them; bound in CTX so the page gets them while it has the keyboard.
export const CLAIMED = ["tab", "shift-tab", "up", "down", "left", "right", "shift-up", "shift-down", "shift-left", "shift-right", "home", "end", "pageup", "pagedown", "enter", "alt-left", "alt-right"];
const EDIT = { a: "selectAll", c: "copy", x: "cut", z: "undo", y: "redo" };

const mods = (m) => (m?.alt ? 1 : 0) | (m?.control ? 2 : 0) | (m?.platform ? 4 : 0) | (m?.shift ? 8 : 0);
const scheme = (t) => {
  const m = /^#([0-9a-f]{6})/i.exec(t?.background ?? "");
  if (!m) return "dark";
  const n = parseInt(m[1], 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) < 140 ? "dark" : "light";
};
const utf8 = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  try { return decodeURIComponent(escape(s)); } catch { return s; }
};

export class BrowserView {
  /** `keyContext` and `keyActions` are the mod's own names for the claimed keys (bindKeys). @param {{ focus: any, isClosed: () => boolean, keyContext: string, keyActions: string }} o */
  constructor({ focus, isClosed, keyContext, keyActions }) {
    this.focus = focus; this.isClosed = isClosed; this.keyContext = keyContext; this.keyActions = keyActions;
    this.loadSeq = 0;
    this.sock = null; this.out = null; this.connecting = null;
    this.frames = []; this.incoming = null;
    this.nav = { url: "", title: "", canBack: false, canForward: false };
    this.loading = false; this.status = ""; this.error = ""; this.cursor = "default"; this.scheme = "";
    this.zoom = 1; this.css = { w: 460, h: 600 }; this.raw = { width: 460, height: 600 };
    this.buttons = 0; this.lastPos = null; this.pendingMove = null; this.pendingWheel = null; this.flushing = false; this.cursorAt = 0;
  }

  /** What the holder does on Escape, and when the page it shows changes. @param {any} _cx */
  onEscape(_cx) {}
  /** @param {any} _cx */
  onNav(_cx) {}

  bindKeys(cx) {
    try { cx.bind_keys(CLAIMED.map((k) => ({ keystroke: k, action: `${this.keyActions}::${k}`, context: this.keyContext }))); } catch { /* an older Herdr: the page gets them unclaimed */ }
  }

  /** The page goes out of sight: the daemon stops drawing, and a load still on its way is dropped. */
  pause() {
    this.loadSeq++;
    this.pendingMove = null; this.pendingWheel = null; this.buttons = 0; this.loading = false;
    this.send({ t: "pause" });
  }

  disconnect() { this.pause(); try { this.sock?.close(); } catch { /* gone */ } }

  resetView(url) {
    this.frames = []; this.incoming = null; this.error = ""; this.loading = true; this.status = "";
    this.nav = { url, title: "", canBack: false, canForward: false };
  }

  load(url, cx) {
    if (!url) return;
    const seq = ++this.loadSeq;
    this.resetView(url);
    cx.notify();
    cx.spawn(async (cx) => {
      if (!await this.connect(cx) || this.loadSeq !== seq) return;
      this.scheme = scheme(theme());
      this.send({ t: "open", url, zoom: this.zoom, scheme: this.scheme,
        size: { w: this.css.w, h: this.css.h, physW: Math.round(this.raw.width || this.css.w), physH: Math.round(this.raw.height || this.css.h) } });
    });
  }

  /** The window went from light to dark, or back, since the page was asked for. */
  schemeChanged() { return Boolean(this.scheme) && this.scheme !== scheme(theme()); }

  reload(cx) { if (this.sock) this.send({ t: "reload" }); else this.load(this.nav.url, cx); }

  send(msg) {
    const out = this.out;
    if (!out) return;
    const last = out.queue[out.queue.length - 1];
    if ((msg.t === "resize" && last?.t === "resize") || (msg.t === "mouse" && msg.type === "mouseMoved" && last?.t === "mouse" && last.type === "mouseMoved")) out.queue[out.queue.length - 1] = msg;
    else if (msg.t === "wheel" && last?.t === "wheel") { last.dx += msg.dx; last.dy += msg.dy; last.x = msg.x; last.y = msg.y; }
    else out.queue.push(msg);
    if (!out.writing) void this.flush(out);
  }

  async flush(out) {
    out.writing = true;
    try { while (this.out === out && out.queue.length) await out.sock.write(JSON.stringify(out.queue.shift()) + "\n"); }
    catch { try { out.sock.close(); } catch { /* gone */ } }
    finally { out.writing = false; }
  }

  async connect(cx) {
    if (this.sock && this.out) return true;
    if (this.connecting) return this.connecting;
    this.connecting = (async () => {
      this.error = "";
      const join = async (port, token) => {
        const sock = await net.connect("127.0.0.1", port);
        if (this.isClosed()) { try { sock.close(); } catch { /* gone */ } return false; }
        await sock.write(JSON.stringify({ t: "hello", token }) + "\n");
        this.sock = sock; this.out = { sock, queue: [], writing: false };
        this.status = "Loading page…";
        cx.spawn(async (cx) => this.readLoop(sock, cx));
        return true;
      };
      try {
        try {
          const [st, tok] = await Promise.all([readTextFile(`${appHome()}/${DAEMON}/state.json`).catch(() => null), readTextFile(`${appHome()}/${DAEMON}/token`).catch(() => null)]);
          const state = st ? JSON.parse(st) : null, token = (tok || "").trim();
          if (state?.port && state?.version === ENGINE && token && await join(state.port, token)) return true;
        } catch { /* cold start below */ }
        this.status = "Starting browser…";
        cx.notify();
        const res = await exec(await resolveNodeBin(), [`${appHome()}/${BROWSERD}`, "--detach", "--app-home", appHome()], { timeout: 25000 });
        if (res.code !== 0) throw new Error((res.stderr || res.stdout || `exit ${res.code}`).trim());
        const info = JSON.parse(res.stdout.trim());
        return await join(info.port, info.token);
      } catch (e) {
        this.error = String(e?.message ?? e); this.status = ""; this.loading = false;
        cx.notify();
        return false;
      } finally { this.connecting = null; }
    })();
    return this.connecting;
  }

  async readLoop(sock, cx) {
    let buf = "";
    try {
      for (;;) {
        const chunk = await sock.read(1 << 18).catch(() => null);
        if (!chunk || this.isClosed() || this.sock !== sock) return;
        buf += utf8(chunk);
        let i, any = false, frame = null;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 1);
          let m;
          try { m = line ? JSON.parse(line) : null; } catch { m = null; }
          if (!m || m.t === "ping" || m.t === "hello") continue;
          any = true;
          if (m.t === "frame") frame = m; else this.onMsg(m, cx);
        }
        if (frame) this.onMsg(frame, cx);
        if (any) cx.notify();
      }
    } finally {
      if (this.sock === sock) { this.sock = null; this.out = null; this.loading = false; try { sock.close(); } catch { /* gone */ } }
    }
  }

  promote() {
    if (!this.incoming) return;
    this.frames.push(this.incoming); this.incoming = null;
    while (this.frames.length > STACK) this.frames.shift();
  }

  onMsg(m, cx) {
    if (m.t === "frame") {
      const f = { file: m.file, w: m.w, h: m.h };
      if (this.incoming) this.promote();
      this.incoming = f; this.status = "";
      cx.timer.after(PROMOTE_MS, (cx) => { if (this.incoming === f) { this.promote(); cx.notify(); } });
    } else if (m.t === "nav") {
      this.nav = { url: m.url || this.nav.url, title: m.title || this.nav.title, canBack: Boolean(m.canBack), canForward: Boolean(m.canForward) };
      this.onNav(cx);
    }
    else if (m.t === "loading") this.loading = Boolean(m.on);
    else if (m.t === "cursor") this.cursor = m.cursor || "default";
    else if (m.t === "copied" && m.text) cx.write_to_clipboard(m.text);
    // A page's alert or confirm has no sheet here, as Annotate's own Send asks one: it's accepted so the page goes on.
    else if (m.t === "dialog") this.send({ t: "dialog", accept: true });
    else if (m.t === "error") { this.error = m.message || "Browser error"; this.loading = false; }
    else if (m.t === "status") this.status = m.status || "";
  }

  point(e) {
    const p = e.local_position;
    if (!p) return null;
    const bw = e.bounds?.width || this.raw.width || 1, bh = e.bounds?.height || this.raw.height || 1;
    const f = this.frames[this.frames.length - 1] || this.incoming;
    const cw = f?.w || Math.round(this.css.w / this.zoom), ch = f?.h || Math.round(this.css.h / this.zoom);
    return { x: Math.max(0, Math.min(cw - 1, Math.round((p.x * cw) / bw))), y: Math.max(0, Math.min(ch - 1, Math.round((p.y * ch) / bh))) };
  }

  later(cx) {
    if (this.flushing) return;
    this.flushing = true;
    cx.timer.after(16, () => {
      this.flushing = false;
      if (this.pendingMove) { const m = this.pendingMove; this.pendingMove = null; this.send(m); }
      if (this.pendingWheel) { const w = this.pendingWheel; this.pendingWheel = null; this.send(w); }
    });
  }

  mouse(type, e, cx, button = "none") {
    const pt = this.point(e) || (type === "mouseReleased" ? this.lastPos : null);
    if (!pt) return;
    this.lastPos = pt;
    const bit = button === "right" ? 2 : 1;
    if (type === "mousePressed") this.buttons |= bit;
    if (type === "mouseReleased") this.buttons &= ~bit;
    const ev = { t: "mouse", type, x: pt.x, y: pt.y, button: button !== "none" ? button : (this.buttons & 1 ? "left" : "none"), buttons: this.buttons,
      clickCount: type === "mouseMoved" ? 0 : (e.click_count || 1), modifiers: mods(e.modifiers) };
    if (type !== "mouseMoved") { if (this.pendingMove) { this.send(this.pendingMove); this.pendingMove = null; } this.send(ev); return; }
    this.pendingMove = ev;
    this.later(cx);
    if (!this.buttons && Date.now() - this.cursorAt > 200) { this.cursorAt = Date.now(); this.send({ t: "cursor", x: pt.x, y: pt.y }); }
  }

  wheel(e, cx) {
    const pt = this.point(e);
    if (!pt) return;
    const z = (Number(settings()?.zoom) || 1) * this.zoom, dx = -(e.delta?.x ?? 0) / z, dy = -(e.delta?.y ?? 0) / z;
    if (this.pendingWheel) Object.assign(this.pendingWheel, { dx: this.pendingWheel.dx + dx, dy: this.pendingWheel.dy + dy, x: pt.x, y: pt.y });
    else this.pendingWheel = { t: "wheel", x: pt.x, y: pt.y, dx, dy, modifiers: mods(e.modifiers) };
    this.later(cx);
  }

  namedKey(name, m) {
    const spec = KEYS[name];
    if (!spec) return;
    const [key, code, vk] = spec, base = { key, code, windowsVirtualKeyCode: vk, modifiers: m };
    this.send({ t: "key", event: { ...base, type: "rawKeyDown" } });
    if (key === "Enter") this.send({ t: "key", event: { ...base, type: "char", text: "\r" } });
    else if (key === " " && !(m & 6)) this.send({ t: "key", event: { ...base, type: "char", text: " " } });
    this.send({ t: "key", event: { ...base, type: "keyUp" } });
  }

  claimed(chord) {
    const parts = chord.split("-"), name = parts.pop();
    if (parts.includes("alt") && (name === "left" || name === "right")) { this.send({ t: name === "left" ? "back" : "forward" }); return; }
    this.namedKey(name, (parts.includes("alt") ? 1 : 0) | (parts.includes("ctrl") ? 2 : 0) | (parts.includes("shift") ? 8 : 0));
  }

  setZoom(z, cx) {
    const next = Math.max(0.4, Math.min(1.5, Number(z.toFixed(2))));
    if (Math.abs(next - this.zoom) < 0.01) return;
    this.zoom = next;
    this.send({ t: "zoom", zoom: next });
    cx.notify();
  }

  /** A key while the page has the keyboard; true when the page took it. Escape leaves; ⌘ chords other than editing go to Herdr. */
  key(e, cx) {
    if (e.key === "escape") { this.onEscape(cx); return true; }
    const m = e.modifiers ?? {}, mm = mods(m), ctl = Boolean(m.control || m.platform), k = e.key;
    if ((ctl && k === "r") || k === "f5") { this.reload(cx); return true; }
    if (ctl && (k === "-" || k === "_")) { this.setZoom(this.zoom - 0.15, cx); return true; }
    if (ctl && (k === "=" || k === "+")) { this.setZoom(this.zoom + 0.15, cx); return true; }
    if (ctl && k === "0") { this.setZoom(1, cx); return true; }
    if (m.alt && !ctl && (k === "left" || k === "right")) { this.send({ t: k === "left" ? "back" : "forward" }); return true; }
    if (ctl && k === "v") { const text = cx.read_from_clipboard(); if (text) this.send({ t: "text", text }); return true; }
    if (ctl && EDIT[k]) {
      const base = { key: k, code: "Key" + k.toUpperCase(), windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0), modifiers: mm };
      this.send({ t: "key", event: { ...base, type: "rawKeyDown", commands: [EDIT[k]] } });
      this.send({ t: "key", event: { ...base, type: "keyUp" } });
      if (k === "c" || k === "x") this.send({ t: "copy" });
      return true;
    }
    if (ctl) return false;
    if (KEYS[k]) { this.namedKey(k, mm); return true; }
    if (e.key_char) { this.send({ t: "text", text: e.key_char }); return true; }
    return false;
  }

  /** The page itself, filling what it's given. @param {any} t @param {string} id */
  area(t, id) {
    const layer = (f) => image(f.file).absolute().top(0).left(0).w_full().h_full();
    const layers = [...(this.incoming ? [layer(this.incoming)] : []), ...this.frames.map(layer)];
    const area = div().id(id).relative().flex_1().w_full().min_h(0).overflow_hidden().bg(t.background)
      .when(this.cursor === "pointer", (el) => el.cursor_pointer())
      .when(this.cursor === "text", (el) => el.cursor_text())
      .track_focus(this.focus).tab_index(0).key_context(this.keyContext)
      .on_size_change((size) => {
        if (!size?.width || !size?.height) return;
        const z = Number(settings()?.zoom) || 1, w = Math.max(240, Math.round(size.width / z)), h = Math.max(180, Math.round(size.height / z));
        const physW = Math.round(size.width), physH = Math.round(size.height);
        const rawChanged = Math.abs(physW - (this.raw.width || 0)) >= 2 || Math.abs(physH - (this.raw.height || 0)) >= 2;
        this.raw = size;
        if (Math.abs(w - this.css.w) >= 2 || Math.abs(h - this.css.h) >= 2 || rawChanged) { this.css = { w, h }; this.send({ t: "resize", w, h, physW, physH }); }
      })
      .on_mouse_down("left", (e, cx) => { this.focus.focus(); this.mouse("mousePressed", e, cx, "left"); cx.stop_propagation(); })
      .on_mouse_down("right", (e, cx) => { this.focus.focus(); this.mouse("mousePressed", e, cx, "right"); cx.stop_propagation(); })
      .on_window_mouse_up("left", (e, cx) => { if (this.buttons & 1) this.mouse("mouseReleased", e, cx, "left"); })
      .on_window_mouse_up("right", (e, cx) => { if (this.buttons & 2) this.mouse("mouseReleased", e, cx, "right"); })
      .on_window_mouse_move((e, cx) => { if (this.buttons) this.mouse("mouseMoved", e, cx); })
      .on_mouse_move((e, cx) => { if (!this.buttons) this.mouse("mouseMoved", e, cx); })
      .on_scroll_wheel((e, cx) => this.wheel(e, cx))
      .on_key_down((e, cx) => { if (this.key(e, cx)) cx.stop_propagation(); })
      .children(layers.length ? layers : [v_flex().size_full().items_center().justify_center()
        .child(div().text_size(12).text_color(t.dim).child(this.status || "Loading page…"))]);
    for (const k of CLAIMED) area.on_action(`${this.keyActions}::${k}`, () => this.claimed(k));
    return area;
  }
}
