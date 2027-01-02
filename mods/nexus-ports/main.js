// The space panel's Ports page (docs/internals/specs/routes.md): the web servers this Mac serves, as rows, each one tap from its
// Tailnet link, a full-tab live Preview or Plannotator. Everything it learns or changes goes through `local-web-gateway` (model.js).
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { checking, spaces, panes, terminals, focused, nextCommand, exec, theme, settings, notify } from "herdr";
import { closeSurface, panelState } from "./panel.js";
import { watchPanelFocus } from "./panel-focus.js";
import { blank, segmented } from "./parts.js";
import { toggleSwitch } from "./settings-card.js";
import { button, tint } from "./button.js";
import { tipped } from "./tipped.js";
import { TEXT } from "./tokens.js";
import { alpha } from "./color.js";
import { nameText, isTextCut } from "./measured-text.js";
import { uiSurface } from "./ui-surface.js";
import { qrMatrix, qrRuns } from "./qr.js";
import { RoutePreview } from "./preview.js";
import {
  GATEWAY, FILTERS, normalizeRoutes, normalizeMeta, filterRoutes, about, shareUrl, viewUrl, canOpen, listArgs, actionArgs, undoAction, switchAction,
  undoRoute, doneLabel, parseJson, cliError, urlOpeners, bareUrl, spaceFolders, sameProcess, killProblem, feedbackTarget, frontTerminal, agentName,
} from "./model.js";

const MOD = "mods/nexus-ports";
// The focus each LOOK ms (no process); the list again each FRESH ms, only while the page is in front (ADR 0003).
const LOOK = 1000, FRESH = 5000, WAIT = 15000, UNDO_MS = 6000, COPIED_MS = 1200;
const ROUTES_KEYS = [
  { keystroke: "tab", action: "nexus_ports_tab", context: "NexusPorts" },
  { keystroke: "shift-tab", action: "nexus_ports_shift_tab", context: "NexusPorts" },
];
const FILTER_MIN_W = { space: 108, all: 60, hidden: 86 };

const zoom = () => Number(settings()?.zoom) || 1;
const iconPath = (name) => `${MOD}/icons/${name}.svg`;
const mono = () => /** @type {string} */ (settings().font_family);
const gateway = (args, on) => exec(GATEWAY, args, { on, timeout: WAIT }).catch((e) => ({ code: -1, stdout: "", stderr: `Error: ${e?.message ?? e}` }));
// Two machines can serve the same port, so a card at work is known by both.
const busyKey = (r) => `${r.machine ?? ""}|${r.key}`;
const idOf = (key) => key.replace(/[^a-z0-9]+/gi, "-");
const ring = (el, on, t, radius = 6) => on ? el.relative().child(div().absolute().inset_0().rounded(radius).border(2).border_color(t.accent)) : el;

export default class Routes extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.browserFocus = cx.focus_handle();
    this.listScroll = ScrollHandle.new();
    this.closed = false;
    this.keyFocus = false;
    this.focusAt = null;
    this.qrFocus = "close";
    this.killFocus = "cancel";
    /** @type {any[]} */ this.routes = [];
    this.meta = normalizeMeta(null);
    this.filter = "space"; this.sel = null; this.problem = ""; this.loading = false; this.loadedAt = 0; this.loadedOnce = false;
    /** The row whose actions show. @type {string | null} */ this.open = null;
    /** Reads asked for, and when one last went well. */ this.reads = 0; this.readAt = 0;
    this.machine = null; this.spaceName = ""; this.folders = []; this.shown = false;
    this.busy = new Set(); this.hot = null; /** The row under the pointer. @type {string | null} */ this.over = null; this.copied = null; this.qr = null;
    /** The card whose Kill is being confirmed, as it was when asked. @type {any} */ this.confirmKill = null;
    /** @type {null | { text: string, action: string | null, route: any, spaceName: string, n: number }} */ this.notice = null;
    this.width = 380;
    this.preview = new RoutePreview({ focus: this.browserFocus, isClosed: () => this.closed, isShown: () => this.shown, onClose: (cx, focus) => { if (focus) this.handle.focus(); cx.notify(); } });

    if (checking()) return;
    try { cx.bind_keys(ROUTES_KEYS); } catch {}
    this.preview.bindKeys(cx);
    watchPanelFocus(this, "routes", cx, () => {
      if (this.preview.isOpen()) return this.browserFocus;
      this.keyFocus = true; this.focusAt = null;
      if (!this.selected() && this.visible().length) { this.sel = this.visible()[0].key; this.reveal(this.sel); }
      return this.handle;
    });
    cx.timer.every(LOOK, (cx) => this.look(cx));
    const ui = uiSurface({ mod: "nexus-ports", read: () => this.uiRead() });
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

  close() { this.closed = true; this.listScroll?.release(); this.listScroll = null; this.preview.stopSession(); this.preview.disconnect(); }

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
    if (machine !== this.machine) { this.routes = []; this.meta = normalizeMeta(null); this.sel = this.open = this.qr = this.confirmKill = null; this.problem = ""; this.loadedOnce = false; this.loadedAt = 0; cx.notify(); }
    this.machine = machine; this.spaceName = spaceName; this.folders = folders;
    if (!sp && this.filter === "space" && !this.loadedOnce) this.filter = "all";
    if ((changed || (!this.loading && Date.now() - this.loadedAt > FRESH)) && ![...this.busy].some((k) => k.startsWith(busyKey({ machine, key: "" })))) this.load(cx, changed);
  }

  // Read at the press, so the notes go to the terminal in front then.
  front() {
    const term = frontTerminal(focused()?.terminal, terminals());
    return term?.address ? { address: term.address, name: agentName({ agentAlias: term.name || term.title, spaceName: this.spaceName }) } : null;
  }

  load(cx, fresh = false) {
    this.loading = true;
    if (fresh) cx.notify();
    const machine = this.machine, n = ++this.reads;
    cx.spawn(async (cx) => {
      const res = await gateway(listArgs({ spaceName: this.spaceName, folders: this.folders }), machine);
      // A slow read from before an action would put the old rows back for a moment.
      if (n !== this.reads) return;
      if (machine !== this.machine) { this.loading = false; return; }
      this.loading = false; this.loadedAt = Date.now(); this.loadedOnce = true;
      const doc = parseJson(res);
      if (res.code !== 0 || !doc || doc.ok === false) { this.problem = cliError(res); cx.notify(); return; }
      this.problem = ""; this.readAt = this.loadedAt; this.routes = normalizeRoutes(doc, machine); this.meta = normalizeMeta(doc);
      if (this.sel && !this.routes.some((r) => r.key === this.sel)) this.sel = null;
      if (this.keyFocus && this.handle?.is_focused() && !this.selected() && this.visible().length) this.sel = this.visible()[0].key;
      if (this.qr && !this.routes.some((r) => r.key === this.qr && r.tailnetUrl)) this.qr = null;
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
        const back = undo ? undoAction(action, doc) : null;
        // An Undo's own result is the row back where it was.
        if (undo) this.say(doneLabel(action, r), back, back ? undoRoute(action, r, doc) : null, spaceName, cx);
      }
      this.load(cx);
    });
  }

  // Only while that very process is still the one being asked about: a button drawn before it was dropped does nothing.
  killConfirmed(r, cx) { if (sameProcess(this.confirmKill, r)) this.run("kill", this.confirmKill, cx); }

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

  // Preview and Annotate replace the whole page.
  openPreview(r, cx) { if (!canOpen(r)) return; this.sel = r.key; this.qr = null; this.preview.preview(r, viewUrl(r), cx); this.browserFocus.focus(); }
  openAnnotate(r, cx) {
    if (!r?.canAnnotate || !canOpen(r)) return;
    this.sel = r.key; this.qr = null;
    this.preview.annotate(r, viewUrl(r), feedbackTarget(r, this.front()), cx);
    this.browserFocus.focus();
  }

  openQr(r, cx) { if (r?.tailnetUrl) { this.qr = r.key; this.qrFocus = "close"; cx.notify(); } }
  askKill(r, cx) { this.confirmKill = r; this.killFocus = "cancel"; this.reveal(r.key); cx.notify(); }

  /** Esc's and the panel's close: the QR sheet, a pending kill, the full-tab view, in that order; false when there's nothing. */
  back(cx) {
    if (this.qr) { this.qr = null; cx.notify(); return true; }
    if (this.confirmKill) { this.confirmKill = null; cx.notify(); return true; }
    if (this.preview.isOpen()) { this.preview.close(cx); return true; }
    return false;
  }

  /** The rows in the order they are drawn, which the arrows and herdr-ctl follow. */
  visible() { return filterRoutes(this.routes, this.filter); }
  // Folding a row also drops its Kill question, which would otherwise hold it open.
  unfold(r, on, cx) {
    this.sel = r.key; this.open = on ? r.key : this.open === r.key ? null : this.open;
    if (!on && this.confirmKill?.key === r.key) this.confirmKill = null;
    if (on) this.reveal(r.key);
    cx.notify();
  }
  isOpen(r) { return this.open === r.key || sameProcess(this.confirmKill, r); }

  /** Direct-child index of `key` in the scroll container, matching `list()`. */
  reveal(key) {
    if (!key || !this.listScroll) return;
    const i = this.visible().findIndex((r) => r.key === key);
    if (i >= 0) this.listScroll.scroll_to_item(i + 1);
  }

  setFilter(key, cx) { this.filter = key; this.listScroll?.scroll_to_item(0); cx.notify(); }

  stops() {
    const out = [];
    for (const [k] of FILTERS) out.push(`filter:${k}`);
    if (this.meta?.dashboardUrl) out.push("dash");
    if (this.visible().length) out.push("list");
    if (this.notice?.action) out.push("undo");
    return out;
  }

  activeStop() {
    const list = this.stops();
    if (this.focusAt && list.includes(this.focusAt)) return this.focusAt;
    return list.includes("list") ? "list" : null;
  }

  ringAt(id) { return Boolean(this.keyFocus && this.handle?.is_focused() && !this.qr && !this.confirmKill && this.activeStop() === id); }

  stepFocus(dir, cx) {
    this.keyFocus = true;
    if (this.qr) { this.qrFocus = "close"; cx.notify(); return; }
    if (this.confirmKill) { this.killFocus = this.killFocus === "cancel" ? "kill" : "cancel"; cx.notify(); return; }
    const list = this.stops();
    if (!list.length) return;
    const cur = this.activeStop(), i = list.indexOf(cur);
    const next = list[i < 0 ? (dir > 0 ? 0 : list.length - 1) : (i + dir + list.length) % list.length];
    this.focusAt = next === "list" ? null : next;
    if (next === "list" && !this.selected() && this.visible().length) { this.sel = this.visible()[0].key; this.reveal(this.sel); }
    cx.notify();
  }

  pressStop(stop, cx) {
    if (stop === "dash") this.openOut(this.meta.dashboardUrl);
    else if (stop.startsWith("filter:")) this.setFilter(stop.slice(7), cx);
    else if (stop === "undo") { this.focusAt = null; this.undo(cx); }
  }
  /** The picked row while it is listed, so no key reaches one out of sight. */
  selected() { return this.visible().find((r) => r.key === this.sel) ?? null; }

  key(e, cx) {
    const k = e.keystroke, list = this.visible(), r = this.selected();
    if (k === "escape") return this.back(cx);
    if (this.qr) {
      const qrRoute = this.routes.find((x) => x.key === this.qr), url = qrRoute?.tailnetUrl ?? "";
      if (k === "left" || k === "right") { this.keyFocus = true; cx.notify(); return true; }
      if (k === "y") { this.copy(url, cx); return true; }
      if (k === "enter" || k === "space") { this.keyFocus = true; this.qr = null; cx.notify(); return true; }
      return !(e.modifiers?.platform || e.modifiers?.control || /^(cmd|ctrl)-/.test(k));
    }
    if (this.confirmKill) {
      if (k === "left" || k === "right") { this.keyFocus = true; this.killFocus = this.killFocus === "cancel" ? "kill" : "cancel"; cx.notify(); return true; }
      if (k === "enter" || k === "space") {
        this.keyFocus = true;
        if (this.killFocus === "kill") this.killConfirmed(this.confirmKill, cx);
        else { this.confirmKill = null; cx.notify(); }
        return true;
      }
      return !(e.modifiers?.platform || e.modifiers?.control || /^(cmd|ctrl)-/.test(k));
    }
    if (k === "down" || k === "j" || k === "up" || k === "k" || k === "home" || k === "end") {
      this.keyFocus = true; this.focusAt = null;
      if (!list.length) { cx.notify(); return true; }
      const i = list.findIndex((x) => x.key === this.sel), step = k === "down" || k === "j" ? 1 : -1;
      this.sel = (k === "home" ? list[0] : k === "end" ? list[list.length - 1]
        : list[i < 0 ? (step > 0 ? 0 : list.length - 1) : Math.max(0, Math.min(list.length - 1, i + step))]).key;
      this.reveal(this.sel);
      cx.notify();
      return true;
    }
    const at = this.activeStop();
    if (at && at !== "list") {
      if (at.startsWith("filter:") && (k === "left" || k === "right")) {
        const i = FILTERS.findIndex(([fk]) => `filter:${fk}` === at);
        if (i >= 0) { this.keyFocus = true; this.focusAt = `filter:${FILTERS[(i + (k === "right" ? 1 : -1) + FILTERS.length) % FILTERS.length][0]}`; cx.notify(); return true; }
      }
      if (k === "enter" || k === "space") { this.keyFocus = true; this.pressStop(at, cx); return true; }
    }
    const f = FILTERS[Number(k) - 1];
    if (f) { this.keyFocus = true; this.setFilter(/** @type {string} */ (f[0]), cx); return true; }
    if (k === "r") { this.load(cx, true); return true; }
    if (k === "cmd-z" && this.notice?.action) { this.undo(cx); return true; }
    if (!r) return false;
    if (k === "enter" || k === "space") this.openPreview(r, cx);
    else if (k === "right" || k === "left") { this.keyFocus = true; this.unfold(r, k === "right", cx); }
    else if (k === "a") this.openAnnotate(r, cx);
    else if (k === "o") { if (canOpen(r)) this.openOut(shareUrl(r)); }
    else if (k === "y") this.copy(shareUrl(r), cx);
    else if (k === "q") this.openQr(r, cx);
    else if (k === "e") this.flip(r, cx);
    else if (k === "h") this.run(r.hidden ? "unhide" : "hide", r, cx);
    else if (k === "p") this.run(r.pinned ? "unpin" : "pin", r, cx);
    else if (k === "x" && r.canKill && !this.busy.has(busyKey(r))) { this.keyFocus = true; this.askKill(r, cx); }
    else return false;
    return true;
  }

  // ---- view ----
  render(cx) {
    const t = theme();
    const root = v_flex().id("nexus-ports").relative().size_full().min_h(0).min_w(0).overflow_hidden().bg(t.background).text_color(t.foreground).text_size(TEXT.title)
      .on_size_change((size, cx) => { const w = size.width / zoom(); if (Math.abs(w - this.width) > 1) { this.width = w; cx.notify(); } });
    if (this.preview.isOpen()) {
      return root.child(this.preview.render(this, t, { openOut: (u) => this.openOut(u), copy: (u, cx) => this.copy(u, cx), copied: this.copied }));
    }
    return root.track_focus(this.handle)
      .key_context("NexusPorts")
      .on_action("nexus_ports_tab", (_e, cx) => { cx.stop_propagation(); this.stepFocus(1, cx); })
      .on_action("nexus_ports_shift_tab", (_e, cx) => { cx.stop_propagation(); this.stepFocus(-1, cx); })
      .on_mouse_down("left", (_e, cx) => { if (this.keyFocus || this.focusAt) { this.keyFocus = false; this.focusAt = null; cx.notify(); } })
      .on_key_down((e, cx) => { if (this.key(e, cx)) cx.stop_propagation(); })
      .child(this.bar(t))
      .child(this.list(t))
      .when(Boolean(this.notice), (el) => el.child(this.noticeBar(t)))
      .when(Boolean(this.qr), (el) => el.child(this.qrSheet(t)));
  }

  /** An icon alone; its press stays off the row under it. */
  icon(t, id, icon, label, act, { disabled = false, below = false, name = label, lit = false } = {}) {
    return tipped(this, t, id, label, ring(button(t, id, { icon: iconPath(icon), label: name, disabled, surface: "card", hot: this.hot === id, act: (cx) => { cx.stop_propagation(); act(cx); } }), lit, t, 8), { below });
  }

  // The panel's tab already names the page; only another machine's list says whose it is. A failed refresh is told here, in room of
  // its own, so the rows it leaves standing don't move.
  bar(t) {
    const stale = this.problem && this.routes.length > 0, at = new Date(this.readAt);
    const clock = `${at.getHours()}:${String(at.getMinutes()).padStart(2, "0")}`;
    return h_flex().id("nexus-ports-bar").flex_none().w_full().max_w(760).mx_auto().min_w(0).px(12).pt(8).pb(8).gap(8).items_center()
      .child(segmented(t, "nexus-ports-filters", { items: FILTERS.map(([key, label]) => ({ key, label })), value: this.filter,
        cellId: (key) => `nexus-ports-filter-${key}`, pick: (key, cx) => this.setFilter(key, cx),
        wrap: (cell, item) => ring(cell.min_w(FILTER_MIN_W[item.key] ?? 60), this.ringAt(`filter:${item.key}`), t, 6) }))
      .child(div().id("nexus-ports-machine").flex_1().min_w(0).truncate().text_size(TEXT.label).text_color(t.dim).child(this.machine && !stale ? this.meta.machine ?? this.machine : ""))
      .when(Boolean(stale), (el) => el.child(tipped(this, t, "nexus-ports-stale", `${this.problem[0].toUpperCase()}${this.problem.slice(1).replace(/\.$/, "")}. Last read at ${clock}.`,
        div().min_w(0).truncate().text_size(TEXT.label).text_color(t.muted).child("Couldn't refresh"), { shrink: true, below: true })))
      .when(Boolean(this.meta.dashboardUrl), (el) => el.child(this.icon(t, "nexus-ports-dash", "globe", "Open the Tailnet dashboard", () => this.openOut(this.meta.dashboardUrl), { below: true, lit: this.ringAt("dash") })));
  }

  list(t) {
    if (!this.loadedOnce && !this.problem) return this.skeleton(t);
    const rows = this.visible();
    if (!rows.length) return this.empty(t);
    // Each row is a direct child of the scroll container so scroll_to_item can reveal it.
    const items = [div().h(2).flex_none(), ...rows.map((r) => div().flex_none().w_full().max_w(760).mx_auto().px(4).child(this.row(t, r))), div().h(64).flex_none()];
    return v_flex().id(`nexus-ports-list-${this.filter}`).flex_1().min_h(0).w_full().overflow_y_scrollbar().gap(1)
      .when(Boolean(this.listScroll), (el) => el.track_scroll(this.listScroll))
      .children(items);
  }

  skeleton(t) {
    const bar = (w, h, op = "0e") => div().w(w).h(h).flex_none().rounded(4).bg(alpha(t.foreground, op));
    const skRow = (i, titleW, subW) => h_flex().id(`nexus-ports-skel-row-${i}`).min_h(44).px(8).py(4).gap(8).min_w(0).items_center()
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(h_flex().h(18).items_center().child(bar(titleW, 12)))
        .child(h_flex().h(16).items_center().child(bar(subW, 10, "0a"))))
      .child(div().w(34).h(20).flex_none().rounded_full().bg(alpha(t.foreground, "0a")));
    return div().id("nexus-ports-list-loading").flex_1().min_h(0).w_full().overflow_y_scrollbar()
      .child(v_flex().id("nexus-ports-page").w_full().min_w(0).max_w(760).mx_auto().px(4).pt(2).pb(64).gap(1)
        .children([skRow(0, 124, 96), skRow(1, 152, 118), skRow(2, 108, 84)]));
  }

  empty(t) {
    const say = (title, hint = "", color = undefined) => blank(t, "nexus-ports-empty", { icon: iconPath("radio-tower"), color, title, hint });
    if (this.problem && !this.routes.length) return say("Couldn't read the ports", this.problem[0].toUpperCase() + this.problem.slice(1));
    if (!this.loadedOnce) return say("Reading ports…", "", t.working);
    if (this.filter === "hidden") return say("Nothing hidden");
    return say(this.filter === "all" || !this.routes.some((r) => !r.hidden) ? "No ports" : "No ports in this space");
  }

  // On while exposed. None for a port that's down or that another tool exposes: there is nothing to switch.
  toggle(t, r) {
    if (r.status === "external" || r.status === "down") return null;
    const on = r.status === "exposed", action = switchAction(r), busy = this.busy.has(busyKey(r));
    const label = busy ? "Working…" : on ? (action ? "Stop sharing on the Tailnet (e)" : "Exposed by another tool") : action ? "Expose on the Tailnet (e)" : "Can't expose this one";
    return toggleSwitch(this, t, `nexus-ports-sw-${idOf(r.key)}`, { on, label, name: r.title, locked: !action || busy, act: (cx) => this.flip(r, cx) });
  }

  // Preview and Copy link keep their place but show only on the row pointed at, picked or open, so no name moves as they come.
  row(t, r) {
    const id = idOf(r.key), sel = this.sel === r.key, open = this.isOpen(r), url = shareUrl(r), copied = this.copied === url, text = about(r), sw = this.toggle(t, r);
    const lit = sel && this.ringAt("list");
    return v_flex().id(`nexus-ports-row-${id}`).flex_none().min_w(0)
      .child(ring(h_flex().id(`nexus-ports-open-${id}`).min_h(44).px(8).py(4).gap(8).min_w(0).items_center().rounded(6).cursor_pointer()
        .when(sel, (el) => el.bg(tint(t, "chrome", true))).when(!sel, (el) => el.hover((st) => st.bg(tint(t, "chrome", false))))
        .on_hover((on, cx) => { if (on) this.over = r.key; else if (this.over === r.key) this.over = null; cx.notify(); })
        .role("button").accessibility_label(`${open ? "Hide" : "Show"} link and actions: ${r.title}`).when(lit, (el) => el.aria_active_descendant())
        .on_click((_e, cx) => { this.handle.focus(); this.unfold(r, !open, cx); })
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(h_flex().min_w(0).gap(6).items_center()
            .child(tipped(this, t, `nexus-ports-name-${id}`, isTextCut(this, `route-${id}`) ? r.title : "", div().min_w(0).line_height("18px").when(r.status === "down", (el) => el.text_color(t.muted))
              .child(nameText(this, `route-${id}`, r.title, { size: TEXT.title, weight: "medium" })), { shrink: true }))
            .when(r.pinned, (el) => el.child(svg(iconPath("pin")).size(12).flex_none().text_color(t.dim))))
          .when(Boolean(text), (el) => el.child(div().id(`nexus-ports-about-${id}`).min_w(0).truncate().text_size(TEXT.body).line_height("16px").text_color(t.dim).child(text))))
        // A press here isn't the row's, but the page still takes the keyboard, so ⌘Z undoes a switch just clicked.
        .child(h_flex().id(`nexus-ports-side-${id}`).flex_none().gap(8).items_center().on_mouse_down("left", (_e, cx) => { this.handle.focus(); cx.stop_propagation(); })
          .child(h_flex().gap(4).items_center().opacity(sel || open || this.over === r.key ? 1 : 0)
            .child(canOpen(r) ? this.icon(t, `nexus-ports-preview-${id}`, "eye", "Preview (↵)", (cx) => this.openPreview(r, cx), { name: `Preview ${r.title}` }) : div().w(24).h(24).flex_none())
            .child(this.icon(t, `nexus-ports-copy-${id}`, copied ? "check" : "copy", copied ? "Copied" : "Copy link (y)", (cx) => this.copy(url, cx), { name: `Copy link: ${r.title}` })))
          .child(sw ?? div().w(34).h(20).flex_none())), lit, t, 6))
      .when(open, (el) => el.child(this.unfolded(t, r, id, url)));
  }

  // Under an open row: its link, then what can be done to it, or the Kill question in its place.
  unfolded(t, r, id, url) {
    const busy = this.busy.has(busyKey(r)), live = canOpen(r);
    const act = (name, text, tip, press, disabled = busy, minW = 0) => tipped(this, t, `nexus-ports-${name}-${id}`, tip,
      button(t, `nexus-ports-${name}-${id}`, { text, label: `${text}: ${r.title}`, surface: "card", hot: this.hot === `nexus-ports-${name}-${id}`, disabled, act: press }).when(minW > 0, (el) => el.min_w(minW)));
    const killMsg = `Kill ${r.process ?? "process"} ${r.pid}?`;
    return v_flex().id(`nexus-ports-more-${id}`).min_w(0).px(8).pt(2).pb(8).gap(4)
      .child(tipped(this, t, `nexus-ports-url-${id}`, url, div().min_w(0).truncate().text_size(TEXT.label).line_height("16px").font_family(mono()).text_color(t.muted).child(bareUrl(url)), { shrink: true }))
      .child(sameProcess(this.confirmKill, r)
        ? h_flex().id(`nexus-ports-kill-${id}`).h(24).min_w(0).gap(4).items_center()
          .child(tipped(this, t, `nexus-ports-kill-tip-${id}`, killMsg, div().min_w(0).truncate().text_size(TEXT.body).line_height("16px").child(killMsg), { grow: true }))
          .child(ring(button(t, `nexus-ports-kill-no-${id}`, { variant: "outline", surface: "card", text: "Cancel", act: (cx) => { this.confirmKill = null; this.handle.focus(); cx.notify(); } }), Boolean(this.keyFocus && this.handle?.is_focused() && !this.qr && this.killFocus === "cancel"), t, 8))
          .child(ring(button(t, `nexus-ports-kill-yes-${id}`, { variant: "danger", surface: "card", text: "Kill", act: (cx) => { this.killConfirmed(r, cx); this.handle.focus(); } }), Boolean(this.keyFocus && this.handle?.is_focused() && !this.qr && this.killFocus === "kill"), t, 8))
        // Pulled back by a button's own padding, so the first word stands under the link.
        : h_flex().id(`nexus-ports-acts-${id}`).min_w(0).ml(-8).flex_wrap().items_center()
          .when(live, (el) => el.child(act("out", "Open", "Open in Zen (o)", () => this.openOut(url), false)))
          .when(live && r.canAnnotate, (el) => el.child(act("annotate", "Annotate", "Annotate in Plannotator (a)", (cx) => this.openAnnotate(r, cx), false)))
          .when(Boolean(r.tailnetUrl), (el) => el.child(act("qr", "QR code", "QR code (q)", (cx) => this.openQr(r, cx), false)))
          .when(Boolean(this.spaceName), (el) => el.child(r.pinned ? act("pin", "Unpin", "Unpin from this space (p)", (cx) => this.run("unpin", r, cx), busy, 68) : act("pin", "Pin", "Pin to this space (p)", (cx) => this.run("pin", r, cx), busy, 68)))
          .child(r.hidden ? act("hide", "Show", "Show (h)", (cx) => this.run("unhide", r, cx), busy, 62) : act("hide", "Hide", "Hide (h)", (cx) => this.run("hide", r, cx), busy, 62))
          .when(r.canKill, (el) => el.child(act("killb", "Kill", "Kill the process (x)", (cx) => this.askKill(r, cx)))));
  }

  noticeBar(t) {
    const u = this.notice;
    return h_flex().id("nexus-ports-notice-at").absolute().bottom(12).left(0).right(0).px(8).justify_center()
      .child(h_flex().id("nexus-ports-notice").w_full().max_w(744).h(36).pl(12).pr(6).gap(8).items_center().rounded(8).bg(t.chrome).border_1().border_color(t.border).shadow_md()
        .child(div().flex_1().min_w(0).truncate().text_size(TEXT.body).child(u.text))
        .when(Boolean(u.action), (el) => el.child(tipped(this, t, "nexus-ports-undo", "Undo (⌘Z)", ring(button(t, "nexus-ports-undo", { text: "Undo", variant: "plain", surface: "card", act: (cx) => this.undo(cx) }), this.ringAt("undo"), t, 8)))));
  }

  // The QR sheet: dark modules on white whatever the theme, as a camera reads it, two modules of quiet zone round it.
  qrSheet(t) {
    const r = this.routes.find((x) => x.key === this.qr), url = r?.tailnetUrl ?? "";
    if (this.qrCode?.url !== url) this.qrCode = { url, matrix: qrMatrix(url) };
    const m = this.qrCode.matrix;
    const side = m ? m.length + 4 : 0, px = side ? Math.max(2, Math.floor(Math.min(this.width - 80, 260) / side)) : 0;
    // Dark runs placed at absolute offsets on one white square: widths rounded one by one would add up along a row and clip it.
    const cells = [];
    if (m) qrRuns(m).forEach((runs, y) => runs.reduce((x, [dark, len]) => {
      if (dark) cells.push(div().absolute().left(px * (x + 2)).top(px * (y + 2)).w(px * len).h(px).bg("#000000"));
      return x + len;
    }, 0));
    const qrKey = Boolean(this.keyFocus && this.handle?.is_focused());
    return v_flex().id("nexus-ports-qr").absolute().top(0).left(0).right(0).bottom(0).items_center().justify_center().bg(alpha(t.background, "e6"))
      .on_mouse_down("left", (_e, cx) => { this.qr = null; this.keyFocus = false; this.handle.focus(); cx.notify(); })
      .child(v_flex().id("nexus-ports-qr-card").max_w(Math.max(200, this.width - 24)).p(16).gap(12).items_center().rounded(8).bg(t.chrome).border_1().border_color(t.border).shadow_md()
        .on_mouse_down("left", (_e, cx) => { if (this.keyFocus) { this.keyFocus = false; cx.notify(); } cx.stop_propagation(); })
        .child(div().max_w_full().truncate().text_size(TEXT.title).line_height("18px").font_medium().child(r?.title ?? ""))
        .child(m ? div().id("nexus-ports-qr-code").relative().flex_none().size(px * side).rounded(4).overflow_hidden().bg("#ffffff").children(cells)
          : div().text_size(TEXT.body).text_color(t.dim).child("This link is too long for a QR code."))
        .child(ring(button(t, "nexus-ports-qr-close", { variant: "outline", surface: "card", text: "Close", label: "Close (Esc)", act: (cx) => { this.qr = null; this.handle.focus(); cx.notify(); } }), qrKey, t, 8)));
  }
}
