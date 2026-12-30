// The Routes page's full-tab view: a route's page live (browser-view.js), or the same page in Plannotator, whose feedback goes to the route's agent by `hc send`.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, appHome, readTextFile, notify } from "herdr";
import { button } from "./button.js";
import { alpha } from "./color.js";
import { BrowserView } from "./browser-view.js";
import { startPlannotatorSession, stopPlannotatorSession } from "./fb/fb-actions.js";

const MOD = "mods/t3-routes";
const POLL_MS = 600;
const sessionScript = () => `${appHome()}/${MOD}/fb/plannotator-session.mjs`;

export class RoutePreview extends BrowserView {
  /** @param {{ focus: any, onClose: (cx: any) => void, isClosed: () => boolean }} host */
  constructor(host) {
    super({ focus: host.focus, isClosed: host.isClosed, keyContext: "RoutesBrowser", keyActions: "routes-browser" });
    this.host = host;
    /** @type {null | { route: any, mode: "preview" | "annotate", url: string, target?: { address: string, name: string } | null, session?: any, error?: string, starting?: boolean }} */
    this.open = null;
    this.seq = 0;
    this.copied = false;
  }

  isOpen() { return Boolean(this.open); }

  /** The route's page, live. */
  preview(route, url, cx) {
    this.stopSession();
    ++this.seq;
    this.open = { route, mode: "preview", url };
    this.load(url, cx);
  }

  /** The route's page in Plannotator; notes go to `target` when it closes. */
  annotate(route, url, target, cx) {
    this.stopSession();
    const seq = ++this.seq;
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
      if (!data?.ok || !data.url) { this.open = { ...this.open, starting: false, error: data?.error || "Plannotator didn't start." }; cx.notify(); return; }
      this.open = { ...this.open, starting: false, session: { url: data.url, stateFile: data.stateFile, pid: data.pid, done: false } };
      this.load(data.url, cx);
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

  onEscape(cx) { this.close(cx); }

  resume(cx) {
    if (!this.open || this.open.starting || this.open.error) return;
    this.load(this.open.mode === "annotate" ? this.open.session?.url : this.nav.url || this.open.url, cx);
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
    return this.area(t, "t3-routes-pv-view");
  }
}
