// The Routes page's full-tab view: a route's page live (browser-view.js), or the same page in Plannotator, whose feedback goes to the route's agent by `hc send`.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, appHome, readTextFile, notify } from "herdr";
import { button } from "./button.js";
import { blank } from "./parts.js";
import { hairline, readout } from "./settings-card.js";
import { tipped } from "./tipped.js";
import { TEXT } from "./tokens.js";
import { BrowserView } from "./browser-view.js";
import { startPlannotatorSession, stopPlannotatorSession } from "./fb/fb-actions.js";

const MOD = "mods/t3-routes";
const POLL_MS = 600;
const sessionScript = () => `${appHome()}/${MOD}/fb/plannotator-session.mjs`;
const ring = (el, on, t) => on ? el.relative().child(div().absolute().inset_0().rounded(8).border(2).border_color(t.accent)) : el;

export class RoutePreview extends BrowserView {
  /** @param {{ focus: any, onClose: (cx: any, focus: boolean) => void, isClosed: () => boolean, isShown: () => boolean }} host */
  constructor(host) {
    super({ focus: host.focus, isClosed: host.isClosed, keyContext: "RoutesBrowser", keyActions: "routes-browser" });
    this.host = host;
    /** @type {null | { route: any, mode: "preview" | "annotate", url: string, target?: { address: string, name: string } | null, session?: any, error?: string, starting?: boolean }} */
    this.open = null;
    this.seq = 0;
    this.copied = false;
    this.errFocus = "retry";
  }

  isOpen() { return Boolean(this.open); }

  /** The route's page, live. */
  preview(route, url, cx) {
    this.stopSession();
    ++this.seq;
    this.errFocus = "retry";
    this.open = { route, mode: "preview", url };
    this.load(url, cx);
  }

  /** The route's page in Plannotator; notes go to `target` when it closes. */
  annotate(route, url, target, cx) {
    this.stopSession();
    const seq = ++this.seq;
    this.errFocus = "retry";
    this.open = { route, mode: "annotate", url, target, starting: true };
    this.pause();
    this.resetView(url);
    cx.notify();
    cx.spawn(async (cx) => {
      const data = await startPlannotatorSession({ scriptPath: sessionScript(), target: url, title: route.title, terminal: target?.address ?? "", appHomeDir: appHome() })
        .catch((e) => ({ ok: false, error: String(e?.message ?? e) }));
      if (this.seq !== seq || this.host.isClosed()) {
        if (data?.stateFile || data?.pid) stopPlannotatorSession({ scriptPath: sessionScript(), stateFile: data.stateFile, pid: data.pid });
        return;
      }
      if (!data?.ok || !data.url) { this.loading = false; this.open = { ...this.open, starting: false, error: data?.error || "Plannotator didn't start." }; cx.notify(); return; }
      this.open = { ...this.open, starting: false, session: { url: data.url, stateFile: data.stateFile, pid: data.pid, done: false } };
      // Out of sight, the page waits for resume().
      if (this.host.isShown()) this.load(data.url, cx); else this.loading = false;
      this.poll(seq, cx);
    });
  }

  /** `focus`: the list takes the keyboard back. */
  close(cx, focus = true) {
    ++this.seq;
    this.stopSession();
    this.pause();
    this.open = null;
    this.host.onClose(cx, focus);
  }

  stopSession() {
    const s = this.open?.session;
    if (s && !s.done) { s.done = true; stopPlannotatorSession({ scriptPath: sessionScript(), stateFile: s.stateFile, pid: s.pid }); }
  }

  onEscape(cx) { this.close(cx); }

  resume(cx) {
    if (!this.open || this.open.starting || this.open.error) return;
    this.load(this.open.mode === "annotate" ? this.open.session?.url : this.nav.url || this.open.url, cx);
  }

  reload(cx) {
    if (this.open?.error && this.open.mode === "annotate") { const { route, url, target } = this.open; this.annotate(route, url, target, cx); return; }
    if (this.sock && !this.error) this.send({ t: "reload" }); else this.resume(cx);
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
          this.close(cx, this.focus.is_focused());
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

  // ---- the full-tab view ----
  /** @param {any} view @param {any} t @param {{ wide: boolean, toggleWide: () => void, openOut: (url: string) => void, copy: (url: string, cx: any) => void, copied: string | null }} o */
  render(view, t, o) {
    const op = this.open, r = op.route, annotating = op.mode === "annotate";
    const shown = annotating ? op.url : this.nav.url || op.url, copied = o.copied === shown;
    const icon = (name, glyph, label, act, disabled = false) => { const id = `t3-routes-pv-${name}`; return tipped(view, t, id, label, button(t, id, { icon: `${MOD}/icons/${glyph}.svg`, label, disabled, surface: "card", hot: view.hot === id, act }), { below: true }); };
    const bar = v_flex().id("t3-routes-pv-bar").relative().flex_none().border_b(1).border_color(t.border)
      .child(h_flex().id("t3-routes-pv-row").h(40).pl(8).pr(12).gap(4).min_w(0).items_center()
        .child(tipped(view, t, "t3-routes-pv-back", "Back to Ports (Esc)", button(t, "t3-routes-pv-back", { text: "Ports", icon: `${MOD}/icons/arrow-left.svg`, label: "Back to Ports", surface: "card", hot: view.hot === "t3-routes-pv-back", act: (cx) => this.close(cx) }), { below: true }))
        .child(div().w(1).h(14).mx(2).flex_none().bg(hairline(t)))
        .child(tipped(view, t, "t3-routes-pv-title", shown, div().min_w(0).px(4).truncate().text_size(TEXT.title).font_medium().child(annotating ? r.title : this.nav.title || r.title), { grow: true, below: true }))
        .when(annotating && !op.error, (el) => el.child(tipped(view, t, "t3-routes-pv-chip", op.target ? `Notes go to ${op.target.name} when you send them` : "No agent: notes stay in Plannotator",
          div().min_w(0).truncate().px(4).text_size(TEXT.label).text_color(t.dim).child(op.target ? `Notes to ${op.target.name}` : "Notes stay here"), { shrink: true, below: true })))
        .when(!annotating && this.zoom !== 1, (el) => el.child(readout("t3-routes-pv-zoom", `${Math.round(this.zoom * 100)}%`, t.dim)))
        .when(this.nav.canBack || this.nav.canForward, (el) => el.child(icon("nav-back", "chevron-left", "Back in page (⌥←)", () => this.send({ t: "back" }), !this.nav.canBack)))
        .child(icon("reload", "refresh-cw", "Reload (⌘R)", (cx) => this.reload(cx)))
        .child(icon("zen", "external-link", "Open in Zen", () => o.openOut(annotating && op.session?.url ? op.session.url : shown)))
        .child(icon("copy", copied ? "check" : "copy", copied ? "Copied" : "Copy link", (cx) => o.copy(shown, cx)))
        .child(icon("wide", o.wide ? "minimize-2" : "maximize-2", o.wide ? "Restore panel" : "Expand panel", () => o.toggleWide())))
      .when(this.loading || Boolean(op.starting), (el) => el.child(div().absolute().bottom(0).left(0).right(0).h(2).bg(t.accent)));
    return v_flex().id("t3-routes-pv").size_full().min_h(0).bg(t.background).child(bar).child(this.viewport(t, op, shown, o));
  }

  viewport(t, op, shown, o) {
    const err = op.error || this.error, annotating = op.mode === "annotate";
    if (err || op.starting) {
      const lit = Boolean(err && this.focus?.is_focused());
      const toggle = (cx) => { if (!err) return; this.errFocus = this.errFocus === "retry" ? "out" : "retry"; cx.notify(); };
      const activate = (cx) => { if (!err) return; if (this.errFocus === "out") o.openOut(shown); else this.reload(cx); };
      return blank(t, "t3-routes-pv-msg", { icon: `${MOD}/icons/${err ? "globe" : "plannotator"}.svg`, color: err ? undefined : t.working,
        title: err ? annotating ? "Couldn't annotate this page" : "Couldn't show this page" : "Starting Plannotator…", hint: err })
        .track_focus(this.focus).key_context(this.keyContext)
        .on_action(`${this.keyActions}::tab`, (_e, cx) => { cx.stop_propagation(); toggle(cx); })
        .on_action(`${this.keyActions}::shift-tab`, (_e, cx) => { cx.stop_propagation(); toggle(cx); })
        .on_action(`${this.keyActions}::left`, (_e, cx) => { cx.stop_propagation(); toggle(cx); })
        .on_action(`${this.keyActions}::right`, (_e, cx) => { cx.stop_propagation(); toggle(cx); })
        .on_action(`${this.keyActions}::enter`, (_e, cx) => { cx.stop_propagation(); activate(cx); })
        .on_key_down((e, cx) => {
          if (e.key === "escape") { this.onEscape(cx); cx.stop_propagation(); return; }
          if (!err) return;
          if (e.key === "left" || e.key === "right") { toggle(cx); cx.stop_propagation(); }
          else if (e.key === "enter" || e.key === "space") { activate(cx); cx.stop_propagation(); }
          else if (e.key === "r") { this.reload(cx); cx.stop_propagation(); }
        })
        .when(Boolean(err), (el) => el.child(h_flex().gap(6)
          .child(ring(button(t, "t3-routes-pv-retry", { variant: "outline", surface: "card", text: "Retry", act: (cx) => this.reload(cx) }), lit && this.errFocus === "retry", t))
          .child(ring(button(t, "t3-routes-pv-out", { variant: "outline", surface: "card", text: "Open in Zen", act: () => o.openOut(shown) }), lit && this.errFocus === "out", t))));
    }
    return this.area(t, "t3-routes-pv-view");
  }
}
