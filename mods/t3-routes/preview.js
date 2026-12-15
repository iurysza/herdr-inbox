// The Routes page's full-tab view: a route's page live in Mentions' browserd (one headless Chromium for both mods, its state
// under data/mentions-browser), or the same page in Plannotator, whose feedback goes to the route's agent by `hc send`.
import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, appHome, theme, settings, readTextFile, notify } from "herdr";
import net from "net";
import { button } from "./button.js";
import { alpha } from "./color.js";
import { resolveNodeBin, startPlannotatorSession, stopPlannotatorSession } from "./fb/fb-actions.js";

const MOD = "mods/t3-routes";
// browserd.mjs is Mentions' own, byte for byte: the version is its ENGINE_VERSION, the folder the one Mentions' daemon writes.
const ENGINE = 7, DAEMON = "data/mentions-browser";
const STACK = 2, PROMOTE_MS = 18, POLL_MS = 600;
const KEYS = {
  enter: ["Enter", "Enter", 13], backspace: ["Backspace", "Backspace", 8], tab: ["Tab", "Tab", 9],
  delete: ["Delete", "Delete", 46], left: ["ArrowLeft", "ArrowLeft", 37], up: ["ArrowUp", "ArrowUp", 38],
  right: ["ArrowRight", "ArrowRight", 39], down: ["ArrowDown", "ArrowDown", 40], home: ["Home", "Home", 36],
  end: ["End", "End", 35], pageup: ["PageUp", "PageUp", 33], pagedown: ["PageDown", "PageDown", 34],
  space: [" ", "Space", 32], f5: ["F5", "F5", 116],
};
// Keys Herdr would take for focus or tabs before the page sees them; bound in CTX so the page gets them while it has the keyboard.
export const CLAIMED = ["tab", "shift-tab", "up", "down", "left", "right", "shift-up", "shift-down", "shift-left", "shift-right", "home", "end", "pageup", "pagedown", "enter", "alt-left", "alt-right"];
export const CTX = "RoutesBrowser";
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
const sessionScript = () => `${appHome()}/${MOD}/fb/plannotator-session.mjs`;

export class RoutePreview {
  /** @param {{ focus: any, onClose: (cx: any) => void, isClosed: () => boolean }} host */
  constructor(host) {
    this.host = host;
    /** @type {null | { route: any, mode: "preview" | "annotate", url: string, target?: { address: string, name: string } | null, session?: any, error?: string, starting?: boolean }} */
    this.open = null;
    this.seq = 0;
    this.sock = null; this.out = null; this.connecting = null;
    this.frames = []; this.incoming = null;
    this.nav = { url: "", title: "", canBack: false, canForward: false };
    this.loading = false; this.status = ""; this.error = ""; this.cursor = "default";
    this.zoom = 1; this.css = { w: 460, h: 600 }; this.raw = { width: 460, height: 600 };
    this.buttons = 0; this.lastPos = null; this.pendingMove = null; this.pendingWheel = null; this.flushing = false; this.cursorAt = 0;
    this.copied = false;
  }

  isOpen() { return Boolean(this.open); }

  /** The route's page, live. */
  preview(route, url, cx) {
    this.stopSession();
    const seq = ++this.seq;
    this.open = { route, mode: "preview", url };
    this.load(url, seq, cx);
  }

  /** The route's page in Plannotator; notes go to `target` when it closes. */
  annotate(route, url, target, cx) {
    this.stopSession();
    const seq = ++this.seq;
    this.open = { route, mode: "annotate", url, target, starting: true };
    this.resetView(url);
    cx.notify();
    cx.spawn(async (cx) => {
      const data = await startPlannotatorSession({ scriptPath: sessionScript(), target: url, title: route.title, terminal: target?.address ?? "", appHomeDir: appHome() })
        .catch((e) => ({ ok: false, error: String(e?.message ?? e) }));
      if (this.seq !== seq || this.host.isClosed()) {
        if (data?.stateFile || data?.pid) stopPlannotatorSession({ scriptPath: sessionScript(), stateFile: data.stateFile, pid: data.pid });
        return;
      }
      if (!data?.ok || !data.url) { this.open = { ...this.open, starting: false, error: data?.error || "Plannotator didn't start." }; cx.notify(); return; }
      this.open = { ...this.open, starting: false, session: { url: data.url, stateFile: data.stateFile, pid: data.pid, done: false } };
      this.load(data.url, seq, cx);
      this.poll(seq, cx);
    });
  }

  close(cx) {
    ++this.seq;
    this.stopSession();
    this.pause();
    this.open = null;
    this.host.onClose(cx);
  }

  stopSession() {
    const s = this.open?.session;
    if (s && !s.done) { s.done = true; stopPlannotatorSession({ scriptPath: sessionScript(), stateFile: s.stateFile, pid: s.pid }); }
  }

  /** The panel went away: the daemon stops drawing, the view stays for when it's back. */
  pause() {
    this.pendingMove = null; this.pendingWheel = null; this.buttons = 0; this.loading = false;
    this.send({ t: "pause" });
  }

  resume(cx) {
    if (!this.open || this.open.starting || this.open.error) return;
    this.load(this.open.mode === "annotate" ? this.open.session?.url : this.nav.url || this.open.url, this.seq, cx);
  }

  reload(cx) {
    if (this.open?.error && this.open.mode === "annotate") { const { route, url, target } = this.open; this.annotate(route, url, target, cx); return; }
    if (this.sock) this.send({ t: "reload" }); else this.resume(cx);
  }

  // How a Plannotator session ends: done (notes sent, or not) closes the view and says so; an error stays, with Retry.
  poll(seq, cx) {
    cx.timer.after(POLL_MS, (cx) => {
      const s = this.open?.session;
      if (this.seq !== seq || !s || s.done || this.host.isClosed()) return;
      cx.spawn(async (cx) => {
        const raw = await readTextFile(s.stateFile).catch(() => null);
        if (this.seq !== seq || s.done) return;
        let st = null;
        try { st = raw ? JSON.parse(raw) : null; } catch { st = null; }
        if (st?.status === "done") {
          s.done = true;
          exec("rm", ["-f", s.stateFile]).catch(() => {});
          const name = this.open?.target?.name ?? "";
          if (st.shouldSend && st.sent) notify({ title: "Notes sent", body: `${this.open.route.title} → ${name}`, level: "success" });
          else if (st.shouldSend && !st.terminal) notify({ title: "Notes not sent", body: "No agent to send them to: copy them from Plannotator next time, or assign the route.", level: "warning" });
          else if (st.shouldSend) notify({ title: "Couldn't send the notes", body: st.sendError || "hc send failed", level: "error" });
          this.close(cx);
          return;
        }
        if (st?.status === "error") {
          s.done = true;
          this.pause();
          this.open = { ...this.open, error: st.error || "Plannotator stopped with an error." };
          cx.notify();
          return;
        }
        this.poll(seq, cx);
      });
    });
  }

  resetView(url) {
    this.frames = []; this.incoming = null; this.error = ""; this.loading = true; this.status = "";
    this.nav = { url, title: "", canBack: false, canForward: false };
  }

  load(url, seq, cx) {
    if (!url) return;
    this.resetView(url);
    cx.notify();
    cx.spawn(async (cx) => {
      const ok = await this.connect(cx);
      if (!ok || this.seq !== seq || !this.open) return;
      this.send({ t: "open", url, zoom: this.zoom, scheme: scheme(theme()),
        size: { w: this.css.w, h: this.css.h, physW: Math.round(this.raw.width || this.css.w), physH: Math.round(this.raw.height || this.css.h) } });
    });
  }

  // ---- browserd client, as Mentions' ----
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
        if (this.host.isClosed()) { try { sock.close(); } catch { /* gone */ } return false; }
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
        const res = await exec(await resolveNodeBin(), [`${appHome()}/${MOD}/browserd.mjs`, "--detach", "--app-home", appHome()], { timeout: 25000 });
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
        if (!chunk || this.host.isClosed() || this.sock !== sock) return;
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
    } else if (m.t === "nav") this.nav = { url: m.url || this.nav.url, title: m.title || this.nav.title, canBack: Boolean(m.canBack), canForward: Boolean(m.canForward) };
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
    if (e.key === "escape") { this.close(cx); return true; }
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

  // ---- the full-tab view ----
  /** @param {{ wide: boolean, toggleWide: () => void, openOut: (url: string) => void, copy: (url: string, cx: any) => void, copied: boolean, hot: string | null, hover: (id: string, on: boolean, cx: any) => void }} o */
  render(t, o) {
    const op = this.open, r = op.route, annotating = op.mode === "annotate";
    const shown = annotating ? op.url : this.nav.url || op.url;
    const icon = (id, name, label, act, disabled = false) => button(t, `t3-routes-pv-${id}`, { icon: `${MOD}/icons/${name}.svg`, label, disabled, hot: o.hot === id, act })
      .tooltip(label).on_hover((on, cx) => o.hover(id, on, cx));
    const sep = () => div().w(1).h(14).mx(2).flex_none().bg(alpha(t.foreground, "14"));
    const bar = v_flex().id("t3-routes-pv-bar").relative().flex_none().border_b(1).border_color(t.border)
      .child(h_flex().id("t3-routes-pv-row").h(36).px(8).gap(4).items_center()
        .child(button(t, "t3-routes-pv-back", { text: "Routes", icon: `${MOD}/icons/arrow-left.svg`, label: "Back to Routes (Esc)", hot: o.hot === "back", act: (cx) => this.close(cx) })
          .on_hover((on, cx) => o.hover("back", on, cx)))
        .child(sep())
        .when(this.nav.canBack || this.nav.canForward, (el) => el
          .child(icon("nav-back", "arrow-left", "Back in page (⌥←)", () => this.send({ t: "back" }), !this.nav.canBack)))
        .child(icon("reload", "refresh-cw", "Reload (⌘R)", (cx) => this.reload(cx)))
        .when(annotating, (el) => el.child(h_flex().id("t3-routes-pv-chip").h(20).px(6).gap(4).flex_none().min_w(0).items_center().rounded(4)
          .bg(alpha(t.accent, "1c")).text_size(11).font_medium().text_color(t.accent)
          .child(svg(`${MOD}/icons/plannotator.svg`).size(11).flex_none())
          .child(div().truncate().child(op.target ? `Plannotator → ${op.target.name}` : "Plannotator"))
          .tooltip(op.target ? `Notes go to ${op.target.name} when you send them` : "No agent: notes stay in Plannotator")))
        .child(div().id("t3-routes-pv-title").flex_1().min_w(0).px(4).truncate().text_size(12).font_medium()
          .child(annotating ? r.title : this.nav.title || r.title).tooltip(shown))
        .when(!annotating && this.zoom !== 1, (el) => el.child(div().id("t3-routes-pv-zoom").text_size(10).text_color(t.dim).child(`${Math.round(this.zoom * 100)}%`)))
        .child(icon("zen", "external-link", "Open in Zen (o)", () => o.openOut(annotating && op.session?.url ? op.session.url : shown)))
        .child(icon("copy", o.copied ? "check" : "copy", o.copied ? "Copied" : "Copy URL (y)", (cx) => o.copy(shown, cx)))
        .child(icon("wide", o.wide ? "minimize-2" : "maximize-2", o.wide ? "Narrow panel (f)" : "Widen panel (f)", () => o.toggleWide())))
      .when(this.loading || Boolean(op.starting), (el) => el.child(div().absolute().bottom(0).left(0).right(0).h(2).bg(t.accent)));
    return v_flex().id("t3-routes-pv").size_full().min_h(0).bg(t.background).child(bar).child(this.viewport(t, op, shown, o));
  }

  viewport(t, op, shown, o) {
    const err = op.error || this.error;
    if (err || op.starting) {
      return v_flex().id("t3-routes-pv-msg").flex_1().min_h(0).items_center().justify_center().gap(10).px(24).text_center()
        .child(svg(`${MOD}/icons/${err ? "globe" : "plannotator"}.svg`).size(20).text_color(err ? t.ansi1 : t.dim))
        .child(div().text_size(12).text_color(err ? t.foreground : t.dim).whitespace_normal().child(err || "Starting Plannotator…"))
        .when(Boolean(err), (el) => el.child(h_flex().gap(6)
          .child(button(t, "t3-routes-pv-retry", { variant: "outline", text: "Retry", act: (cx) => this.reload(cx) }))
          .child(button(t, "t3-routes-pv-out", { variant: "primary", text: "Open in Zen", act: () => o.openOut(shown) }))));
    }
    const layer = (f) => image(f.file).absolute().top(0).left(0).w_full().h_full();
    const layers = [...(this.incoming ? [layer(this.incoming)] : []), ...this.frames.map(layer)];
    const area = div().id("t3-routes-pv-view").relative().flex_1().w_full().min_h(0).overflow_hidden().bg(t.background)
      .when(this.cursor === "pointer", (el) => el.cursor_pointer())
      .when(this.cursor === "text", (el) => el.cursor_text())
      .track_focus(this.host.focus).tab_index(0).key_context(CTX)
      .on_size_change((size) => {
        if (!size?.width || !size?.height) return;
        const z = Number(settings()?.zoom) || 1, w = Math.max(240, Math.round(size.width / z)), h = Math.max(180, Math.round(size.height / z));
        const physW = Math.round(size.width), physH = Math.round(size.height);
        const rawChanged = Math.abs(physW - (this.raw.width || 0)) >= 2 || Math.abs(physH - (this.raw.height || 0)) >= 2;
        this.raw = size;
        if (Math.abs(w - this.css.w) >= 2 || Math.abs(h - this.css.h) >= 2 || rawChanged) { this.css = { w, h }; this.send({ t: "resize", w, h, physW, physH }); }
      })
      .on_mouse_down("left", (e, cx) => { this.host.focus.focus(); this.mouse("mousePressed", e, cx, "left"); cx.stop_propagation(); })
      .on_mouse_down("right", (e, cx) => { this.host.focus.focus(); this.mouse("mousePressed", e, cx, "right"); cx.stop_propagation(); })
      .on_window_mouse_up("left", (e, cx) => { if (this.buttons & 1) this.mouse("mouseReleased", e, cx, "left"); })
      .on_window_mouse_up("right", (e, cx) => { if (this.buttons & 2) this.mouse("mouseReleased", e, cx, "right"); })
      .on_window_mouse_move((e, cx) => { if (this.buttons) this.mouse("mouseMoved", e, cx); })
      .on_mouse_move((e, cx) => { if (!this.buttons) this.mouse("mouseMoved", e, cx); })
      .on_scroll_wheel((e, cx) => this.wheel(e, cx))
      .on_key_down((e, cx) => { if (this.key(e, cx)) cx.stop_propagation(); })
      .children(layers.length ? layers : [v_flex().size_full().items_center().justify_center()
        .child(div().text_size(12).text_color(t.dim).child(this.status || "Loading page…"))]);
    for (const k of CLAIMED) area.on_action(`routes-browser::${k}`, () => this.claimed(k));
    return area;
  }
}
