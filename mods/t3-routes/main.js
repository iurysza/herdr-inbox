// The space panel's Routes page (docs/internals/specs/routes.md): the web servers this Mac serves, as cards, each one tap from its
// Tailnet link, a full-tab live Preview or Plannotator. Everything it learns or changes goes through `local-web-gateway` (model.js).
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { checking, spaces, panes, terminals, focused, nextCommand, exec, theme, settings, notify } from "herdr";
import { closeSurface, panelState, toggleWide } from "./panel.js";
import { watchPanelFocus } from "./panel-focus.js";
import { badge, blank, segmented } from "./parts.js";
import { button } from "./button.js";
import { alpha } from "./color.js";
import { nameText, isTextCut } from "./measured-text.js";
import { uiSurface } from "./ui-surface.js";
import { qrMatrix, qrRuns } from "./qr.js";
import { RoutePreview, CLAIMED, CTX } from "./preview.js";
import {
  GATEWAY, FILTERS, normalizeRoutes, normalizeMeta, filterRoutes, counts, shareUrl, viewUrl, listArgs, actionArgs, UNDO, switchAction,
  undoRoute, doneLabel, parseJson, cliError, urlOpeners, letter, bareUrl, spaceFolders, hue, sameProcess, killProblem, feedbackTarget, frontTerminal, agentName,
} from "./model.js";

const MOD = "mods/t3-routes";
// The focus each LOOK ms (no process); the list again each FRESH ms, only while the page is in front (ADR 0003).
const LOOK = 1000, FRESH = 5000, WAIT = 15000, UNDO_MS = 6000, COPIED_MS = 1200;
const STATUS = { exposed: ["Exposed", "ansi2"], local: ["Local", "dim"], down: ["Down", "ansi1"], external: ["External", "ansi4"] };

const zoom = () => Number(settings()?.zoom) || 1;
const mono = () => /** @type {string} */ (settings().font_family);
const gateway = (args, on) => exec(GATEWAY, args, { on, timeout: WAIT }).catch((e) => ({ code: -1, stdout: "", stderr: `Error: ${e?.message ?? e}` }));
// Two machines can serve the same port, so a card at work is known by both.
const busyKey = (r) => `${r.machine ?? ""}|${r.key}`;
const idOf = (key) => key.replace(/[^a-z0-9]+/gi, "-");

export default class Routes extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.browserFocus = cx.focus_handle();
    this.closed = false;
    /** @type {any[]} */ this.routes = [];
    this.meta = { machine: null, dashboardUrl: null, tailnetDns: null };
    this.filter = "space"; this.sel = null; this.problem = ""; this.loading = false; this.loadedAt = 0; this.loadedOnce = false;
    this.machine = null; this.spaceName = ""; this.folders = []; this.shown = false;
    this.busy = new Set(); this.hot = null; this.copied = null; this.qr = null;
    /** The card whose Kill is being confirmed, as it was when asked. @type {any} */ this.confirmKill = null;
    /** @type {null | { text: string, action: string | null, route: any, spaceName: string, n: number }} */ this.notice = null;
    this.width = 380;
    this.preview = new RoutePreview({ focus: this.browserFocus, isClosed: () => this.closed, onClose: (cx) => { this.handle.focus(); cx.notify(); } });

    if (checking()) return;
    try { cx.bind_keys(CLAIMED.map((k) => ({ keystroke: k, action: `routes-browser::${k}`, context: CTX }))); } catch { /* an older Herdr: the page gets them unclaimed */ }
    watchPanelFocus(this, "routes", cx, () => (this.preview.isOpen() ? this.browserFocus : this.handle));
    cx.timer.every(LOOK, (cx) => this.look(cx));
    const ui = uiSurface({ mod: "t3-routes", read: () => this.uiRead() });
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (ui(c, cx)) continue;
        if (c === "close") this.back(cx) || closeSurface();
        else if (c === "refresh") this.load(cx, true);
        cx.notify();
      }
    });
  }

  /** The cards listed, for herdr-ctl (ui-surface.js), read only. A name drawn short is given whole and marked. */
  uiRead() {
    if (this.preview.isOpen()) return { info: "a preview covers the list", elements: [] };
    return { pending: !this.loadedOnce && !this.problem, info: this.problem ? "couldn't read routes" : "", elements: this.visible().map((r) => ({
      key: `route:${r.key}`, role: "row", label: r.title, value: r.status, selected: this.sel === r.key, cut: isTextCut(this, `route-${idOf(r.key)}`) })) };
  }

  close() { this.closed = true; this.preview.stopSession(); this.preview.pause(); try { this.preview.sock?.close(); } catch { /* gone */ } }

  // The space this page lists for, and whether it's in front: hidden, it reads nothing and the browser stops drawing.
  look(cx) {
    const s = panelState(), shown = s.open && s.page === "routes";
    if (shown !== this.shown) {
      this.shown = shown;
      if (this.preview.isOpen()) { if (shown) this.preview.resume(cx); else this.preview.pause(); }
    }
    if (!shown) return;
    const sp = spaces().find((x) => x.active);
    const machine = sp?.machine ?? null, folders = sp ? spaceFolders(sp, panes()) : [], spaceName = sp?.name ?? "";
    const changed = machine !== this.machine || spaceName !== this.spaceName || folders.join(",") !== this.folders.join(",");
    // Another machine's cards share these keys (`port:4317`): none stays to be pressed as this one's.
    if (machine !== this.machine) { this.routes = []; this.sel = this.qr = this.confirmKill = null; this.problem = ""; this.loadedOnce = false; this.loadedAt = 0; cx.notify(); }
    this.machine = machine; this.spaceName = spaceName; this.folders = folders;
    if (!sp && this.filter === "space" && !this.loadedOnce) this.filter = "all";
    if ((changed || Date.now() - this.loadedAt > FRESH) && !this.loading && ![...this.busy].some((k) => k.startsWith(busyKey({ machine, key: "" })))) this.load(cx, changed);
  }

  // Read at the press, so the notes go to the terminal in front then.
  front() {
    const term = frontTerminal(focused()?.terminal, terminals());
    return term?.address ? { address: term.address, name: agentName({ agentAlias: term.name || term.title, spaceName: this.spaceName }) } : null;
  }

  load(cx, fresh = false) {
    this.loading = true;
    if (fresh) cx.notify();
    const machine = this.machine;
    cx.spawn(async (cx) => {
      const res = await gateway(listArgs({ spaceName: this.spaceName, folders: this.folders }), machine);
      if (machine !== this.machine) { this.loading = false; return; }
      this.loading = false; this.loadedAt = Date.now(); this.loadedOnce = true;
      const doc = parseJson(res);
      if (res.code !== 0 || !doc || doc.ok === false) { this.problem = cliError(res); cx.notify(); return; }
      this.problem = ""; this.routes = normalizeRoutes(doc, machine); this.meta = normalizeMeta(doc);
      if (this.sel && !this.routes.some((r) => r.key === this.sel)) this.sel = null;
      // Another process there now, or none: what was asked no longer holds, and the new one was never asked about.
      if (this.confirmKill && !this.routes.some((r) => sameProcess(this.confirmKill, r))) this.confirmKill = null;
      cx.notify();
    });
  }

  // ---- actions ----
  run(action, r, cx, { undo = true, spaceName = this.spaceName } = {}) {
    const args = actionArgs(action, r, { spaceName });
    if (!args || this.busy.has(busyKey(r))) return;
    this.busy.add(busyKey(r)); this.confirmKill = null;
    cx.notify();
    cx.spawn(async (cx) => {
      const res = await gateway(args, r.machine);
      this.busy.delete(busyKey(r));
      const doc = parseJson(res), unkilled = action === "kill" ? killProblem(r, res) : null;
      if (unkilled) notify(unkilled);
      else if (res.code !== 0 || doc?.ok === false) {
        notify({ title: `Couldn't ${action} ${r.title}`, body: cliError(res), level: "error" });
      } else {
        const back = undo ? UNDO[action] ?? null : null;
        this.say(doneLabel(action, r), back, back ? undoRoute(action, r, doc) : null, spaceName, cx);
      }
      this.load(cx);
    });
  }

  // Only while that very process is still the one being asked about: a button drawn before it was dropped does nothing.
  killConfirmed(r, cx) { if (sameProcess(this.confirmKill, r)) this.run("kill", this.confirmKill, cx, { undo: false }); }

  // The Undo notice: one at a time, gone after UNDO_MS or once used. It keeps the space it was done in, as a pin is that space's.
  say(text, action, route, spaceName, cx) {
    const n = (this.notice?.n ?? 0) + 1;
    this.notice = { text, action, route, spaceName, n };
    cx.timer.after(UNDO_MS, (cx) => { if (this.notice?.n === n) { this.notice = null; cx.notify(); } });
    cx.notify();
  }

  undo(cx) {
    const u = this.notice;
    if (!u?.action) return;
    this.notice = null;
    this.run(u.action, u.route, cx, { undo: false, spaceName: u.spaceName });
  }

  flip(r, cx) { const a = switchAction(r); if (a) this.run(a, r, cx); }

  openOut(url) {
    if (!url) return;
    (async () => {
      for (const [cmd, args] of urlOpeners(url)) if ((await exec(cmd, args).catch(() => null))?.code === 0) return;
      notify({ title: "Couldn't open it", body: url, level: "warning" });
    })();
  }

  copy(url, cx) {
    if (!url) return;
    cx.write_to_clipboard(url);
    const n = this.copied = url;
    cx.timer.after(COPIED_MS, (cx) => { if (this.copied === n) { this.copied = null; cx.notify(); } });
    cx.notify();
  }

  // Preview and Annotate replace the whole page; a remote space's local link isn't this Mac's, so it loads the Tailnet one.
  urlFor(r) { return r.machine ? shareUrl(r) : viewUrl(r); }
  openPreview(r, cx) { if (!r || r.status === "down") return; this.sel = r.key; this.qr = null; this.preview.preview(r, this.urlFor(r), cx); this.browserFocus.focus(); }
  openAnnotate(r, cx) {
    if (!r?.canAnnotate || r.status === "down") return;
    this.sel = r.key; this.qr = null;
    this.preview.annotate(r, this.urlFor(r), feedbackTarget(r, this.front()), cx);
    this.browserFocus.focus();
  }

  /** Esc's and the panel's close: the QR sheet, a pending kill, the full-tab view, in that order; false when there's nothing. */
  back(cx) {
    if (this.qr) { this.qr = null; cx.notify(); return true; }
    if (this.confirmKill) { this.confirmKill = null; cx.notify(); return true; }
    if (this.preview.isOpen()) { this.preview.close(cx); return true; }
    return false;
  }

  visible() { return filterRoutes(this.routes, this.filter); }
  selected() { return this.routes.find((r) => r.key === this.sel) ?? null; }

  key(e, cx) {
    const k = e.keystroke, list = this.visible(), r = this.selected();
    if (k === "escape") return this.back(cx);
    if (this.qr) return false;
    if (k === "down" || k === "j" || k === "up" || k === "k") {
      if (!list.length) return true;
      const i = list.findIndex((x) => x.key === this.sel), step = k === "down" || k === "j" ? 1 : -1;
      this.sel = list[i < 0 ? (step > 0 ? 0 : list.length - 1) : Math.max(0, Math.min(list.length - 1, i + step))].key;
      cx.notify();
      return true;
    }
    const f = FILTERS[Number(k) - 1];
    if (f) { this.filter = /** @type {string} */ (f[0]); cx.notify(); return true; }
    if (k === "r") { this.load(cx, true); return true; }
    if (k === "cmd-z" && this.notice?.action) { this.undo(cx); return true; }
    if (!r) return false;
    if (k === "enter" || k === "space") this.openPreview(r, cx);
    else if (k === "a") this.openAnnotate(r, cx);
    else if (k === "o") this.openOut(shareUrl(r));
    else if (k === "y") this.copy(shareUrl(r), cx);
    else if (k === "q") { this.qr = r.key; cx.notify(); }
    else if (k === "e") this.flip(r, cx);
    else if (k === "h") this.run(r.hidden ? "unhide" : "hide", r, cx);
    else if (k === "p") this.run(r.pinned ? "unpin" : "pin", r, cx);
    else if (k === "x" && r.canKill && !this.busy.has(busyKey(r))) { this.confirmKill = r; cx.notify(); }
    else return false;
    return true;
  }

  // ---- view ----
  render(cx) {
    const t = theme();
    const root = v_flex().id("t3-routes").relative().size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(13)
      .on_size_change((size, cx) => { const w = size.width / zoom(); if (Math.abs(w - this.width) > 1) { this.width = w; cx.notify(); } });
    if (this.preview.isOpen()) {
      return root.child(this.preview.render(t, {
        wide: panelState().wide, toggleWide: () => toggleWide(), openOut: (u) => this.openOut(u), copy: (u, cx) => this.copy(u, cx),
        copied: Boolean(this.copied), hot: this.hot, hover: (id, on, cx) => this.hover(id, on, cx),
      }));
    }
    const list = this.visible(), n = counts(this.routes);
    return root.track_focus(this.handle)
      .on_key_down((e, cx) => { if (this.key(e, cx)) cx.stop_propagation(); })
      .child(this.head(t))
      .child(this.filters(t, n))
      .child(this.problem && !this.routes.length ? this.empty(t, "Couldn't read routes", this.problem)
        : !this.loadedOnce ? this.empty(t, "Reading routes…", "", true)
        : !list.length ? this.empty(t, this.filter === "hidden" ? "Nothing hidden" : this.filter === "space" ? "No routes in this space" : "No routes",
          this.filter === "space" ? "Start a server in this space, or look in All." : "")
        : div().id("t3-routes-list").flex_1().min_h(0).overflow_y_scrollbar()
          .child(v_flex().id("t3-routes-cards").px(12).pb(16).gap(8).children(list.map((r) => this.card(t, r)))))
      .when(Boolean(this.notice), (el) => el.child(this.noticeBar(t)))
      .when(Boolean(this.qr), (el) => el.child(this.qrSheet(t)));
  }

  hover(id, on, cx) { const next = on ? id : this.hot === id ? null : this.hot; if (next !== this.hot) { this.hot = next; cx.notify(); } }

  icon(t, id, icon, label, act, { disabled = false, color = undefined } = {}) {
    return button(t, id, { icon: `${MOD}/icons/${icon}.svg`, label, disabled, color, surface: "card", hot: this.hot === id, act: (cx) => act(cx) })
      .tooltip(label).on_hover((on, cx) => this.hover(id, on, cx))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation());
  }

  head(t) {
    return h_flex().id("t3-routes-head").flex_none().h(40).px(12).gap(6).items_center()
      .child(svg(`${MOD}/icons/radio-tower.svg`).size(14).flex_none().text_color(t.accent))
      .child(div().id("t3-routes-title").font_semibold().child("Routes"))
      .child(div().id("t3-routes-machine").flex_1().min_w(0).truncate().text_size(11).font_family(mono()).text_color(t.dim).child(this.meta.machine ?? ""))
      .when(Boolean(this.meta.dashboardUrl), (el) => el.child(this.icon(t, "t3-routes-dash", "globe", "Open the Tailnet dashboard", () => this.openOut(this.meta.dashboardUrl))))
      .child(this.icon(t, "t3-routes-refresh", "refresh-cw", "Refresh (r)", (cx) => this.load(cx, true)));
  }

  filters(t, n) {
    return div().flex_none().mx(12).mb(10).child(segmented(t, "t3-routes-filters", { items: FILTERS.map(([key, label]) => ({ key, label, count: n[key] })), value: this.filter, fill: true,
      cellId: (key) => `t3-routes-filter-${key}`, pick: (key, cx) => { this.filter = key; cx.notify(); }, wrap: (cell, item) => cell.tooltip(`${item.label} (${FILTERS.findIndex(([id]) => id === item.key) + 1})`) }));
  }

  empty(t, title, hint, loading = false) {
    return blank(t, "t3-routes-empty", { icon: `${MOD}/icons/radio-tower.svg`, color: loading ? t.working : undefined, title, hint });
  }

  chip(t, r) {
    const [label, tone] = STATUS[r.status];
    const c = t[tone] ?? t.dim;
    return badge(t, `t3-routes-chip-${idOf(r.key)}`, label, { size: "md", color: c });
  }

  // The Expose switch: on is exposed. Locked (faded, no press) for a route another tool maps, one that's down, or one it may not change.
  toggle(t, r) {
    const on = r.status === "exposed", action = switchAction(r), busy = this.busy.has(busyKey(r)), id = `t3-routes-sw-${idOf(r.key)}`;
    const label = on ? (action ? "Stop sharing on the Tailnet (e)" : "Exposed by another tool") : action ? "Expose on the Tailnet (e)" : "Can't expose this one";
    return h_flex().id(id).w(32).h(18).p(2).flex_none().rounded_full().items_center()
      .bg(on ? t.ansi2 : alpha(t.foreground, "24")).when(on, (el) => el.justify_end())
      .when(!action || busy, (el) => el.opacity(0.4))
      .role("switch").accessibility_label(label).tooltip(label)
      .when(Boolean(action) && !busy, (el) => el.cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); this.flip(r, cx); }))
      .child(div().size(14).rounded_full().bg(t.background));
  }

  card(t, r) {
    const id = idOf(r.key), sel = this.sel === r.key, busy = this.busy.has(busyKey(r)), live = r.status !== "down";
    const sub = [r.agent, r.port ? `:${r.port}` : null].filter(Boolean).join("  ");
    const killing = sameProcess(this.confirmKill, r);
    const act = (label, icon, a, disabled = false) => button(t, `t3-routes-${a}-${id}`, { variant: "outline", size: "compact", text: label, icon: `${MOD}/icons/${icon}.svg`, disabled, act: (cx) => a === "preview" ? this.openPreview(r, cx) : this.openAnnotate(r, cx) })
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation());
    return v_flex().id(`t3-routes-card-${id}`).flex_none().p(10).gap(8).rounded(8).border_1()
      .border_color(sel ? alpha(t.accent, "73") : t.border).bg(t.chrome).when(r.hidden, (el) => el.opacity(0.7))
      .on_mouse_down("left", (_e, cx) => { this.sel = r.key; this.handle.focus(); cx.notify(); })
      .child(h_flex().id(`t3-routes-top-${id}`).gap(10).items_center()
        .child(div().size(32).flex_none().rounded(6).flex().items_center().justify_center().bg(hue(r)).text_color("#ffffff").font_bold().text_size(13).child(letter(r)))
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(h_flex().gap(5).items_center().min_w(0)
            .when(r.pinned, (el) => el.child(svg(`${MOD}/icons/pin.svg`).size(12).flex_none().text_color(t.dim)))
            .child(nameText(this, `route-${id}`, r.title, { size: 13, weight: "semibold" })))
          .child(div().id(`t3-routes-sub-${id}`).truncate().text_size(11).text_color(t.dim).font_family(mono()).child(sub || bareUrl(shareUrl(r)))))
        .child(this.chip(t, r))
        .child(this.toggle(t, r)))
      .when(r.status === "exposed" && Boolean(r.tailnetUrl), (el) => el.child(div().id(`t3-routes-url-${id}`).truncate().text_size(11).font_family(mono()).text_color(t.dim).child(bareUrl(r.tailnetUrl)).tooltip(r.tailnetUrl)))
      .child(killing
        ? h_flex().id(`t3-routes-kill-${id}`).gap(6).items_center()
          .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.ansi1).child(`Kill ${r.process ?? "process"} ${r.pid}? It can't come back.`))
          .child(button(t, `t3-routes-kill-no-${id}`, { variant: "outline", size: "compact", text: "Cancel", act: (cx) => { this.confirmKill = null; cx.notify(); } }))
          .child(button(t, `t3-routes-kill-yes-${id}`, { variant: "danger", size: "compact", text: "Kill", act: (cx) => this.killConfirmed(r, cx) }))
        : h_flex().id(`t3-routes-acts-${id}`).gap(4).items_center()
          .child(act("Preview", "eye", "preview", !live))
          .child(act("Annotate", "message-square-text", "annotate", !live || !r.canAnnotate))
          .child(div().flex_1())
          .child(this.icon(t, `t3-routes-open-${id}`, "external-link", "Open in Zen (o)", () => this.openOut(shareUrl(r)), { disabled: !live }))
          .child(this.icon(t, `t3-routes-copy-${id}`, this.copied === shareUrl(r) ? "check" : "copy", "Copy URL (y)", (cx) => this.copy(shareUrl(r), cx)))
          .child(this.icon(t, `t3-routes-qr-${id}`, "qr-code", "QR code (q)", (cx) => { this.qr = r.key; cx.notify(); }, { disabled: !r.tailnetUrl }))
          .child(this.icon(t, `t3-routes-pin-${id}`, r.pinned ? "pin-off" : "pin", r.pinned ? "Unpin from this space (p)" : "Pin to this space (p)", (cx) => this.run(r.pinned ? "unpin" : "pin", r, cx), { disabled: busy || !this.spaceName }))
          .child(this.icon(t, `t3-routes-hide-${id}`, r.hidden ? "eye" : "eye-off", r.hidden ? "Show (h)" : "Hide (h)", (cx) => this.run(r.hidden ? "unhide" : "hide", r, cx), { disabled: busy }))
          .when(r.canKill, (el) => el.child(this.icon(t, `t3-routes-killb-${id}`, "power", "Kill the process (x)", (cx) => { this.confirmKill = r; cx.notify(); }, { disabled: busy }))));
  }

  noticeBar(t) {
    const u = this.notice;
    return h_flex().id("t3-routes-notice").absolute().bottom(12).left(12).right(12).h(36).px(12).gap(8).items_center().rounded(8)
      .bg(t.raised).border_1().border_color(t.border).shadow_md()
      .child(div().flex_1().min_w(0).truncate().text_size(12).child(u.text))
      .when(Boolean(u.action), (el) => el.child(button(t, "t3-routes-undo", { size: "compact", text: "Undo", label: "Undo (⌘Z)", act: (cx) => this.undo(cx) })));
  }

  // The QR sheet: dark modules on white whatever the theme, as a camera reads it, two modules of quiet zone round it.
  qrSheet(t) {
    const r = this.routes.find((x) => x.key === this.qr), url = r?.tailnetUrl ?? "";
    const m = url ? qrMatrix(url) : null;
    const side = m ? m.length + 4 : 0, px = side ? Math.max(2, Math.floor(Math.min(this.width - 80, 260) / side)) : 0;
    // Dark runs placed at absolute offsets on one white square: widths rounded one by one would add up along a row and clip it.
    const cells = [];
    if (m) qrRuns(m).forEach((runs, y) => runs.reduce((x, [dark, len]) => {
      if (dark) cells.push(div().absolute().left(px * (x + 2)).top(px * (y + 2)).w(px * len).h(px).bg("#000000"));
      return x + len;
    }, 0));
    return v_flex().id("t3-routes-qr").absolute().top(0).left(0).right(0).bottom(0).items_center().justify_center().bg(alpha(t.background, "e6"))
      .on_mouse_down("left", (_e, cx) => { this.qr = null; cx.notify(); })
      .child(v_flex().id("t3-routes-qr-card").p(16).gap(10).items_center().rounded(8).bg(t.chrome).border_1().border_color(t.border).shadow_md()
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .child(div().text_size(13).font_semibold().child(r?.title ?? ""))
        .child(m ? div().id("t3-routes-qr-code").relative().flex_none().size(px * side).bg("#ffffff").children(cells)
          : div().text_size(12).text_color(t.dim).child("This link is too long for a QR code."))
        .child(div().max_w(260).truncate().text_size(11).font_family(mono()).text_color(t.dim).child(bareUrl(url)))
        .child(h_flex().gap(6)
          .child(button(t, "t3-routes-qr-copy", { variant: "outline", size: "compact", text: this.copied === url ? "Copied" : "Copy URL", act: (cx) => this.copy(url, cx) }))
          .child(button(t, "t3-routes-qr-close", { variant: "outline", size: "compact", text: "Close", label: "Close (Esc)", act: (cx) => { this.qr = null; cx.notify(); } }))));
  }
}
