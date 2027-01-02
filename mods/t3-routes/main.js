// The space panel's Ports page (docs/internals/specs/routes.md): the web servers this Mac serves, as rows, each one tap from its
// Tailnet link, a full-tab live Preview or Plannotator. Everything it learns or changes goes through `local-web-gateway` (model.js).
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { checking, spaces, panes, terminals, focused, nextCommand, exec, theme, settings, notify } from "herdr";
import { closeSurface, panelState, toggleWide } from "./panel.js";
import { watchPanelFocus } from "./panel-focus.js";
import { blank, segmented, sectionLabel } from "./parts.js";
import { TONE, hairline, readout, toggleSwitch } from "./settings-card.js";
import { button, tint } from "./button.js";
import { tipped } from "./tipped.js";
import { TEXT } from "./tokens.js";
import { alpha } from "./color.js";
import { nameText, isTextCut } from "./measured-text.js";
import { uiSurface } from "./ui-surface.js";
import { qrMatrix, qrRuns } from "./qr.js";
import { RoutePreview } from "./preview.js";
import {
  GATEWAY, FILTERS, normalizeRoutes, normalizeMeta, filterRoutes, sections, about, counts, shareUrl, viewUrl, listArgs, actionArgs, UNDO, switchAction,
  undoRoute, doneLabel, parseJson, cliError, urlOpeners, bareUrl, spaceFolders, sameProcess, killProblem, feedbackTarget, frontTerminal, agentName,
} from "./model.js";

const MOD = "mods/t3-routes";
// The focus each LOOK ms (no process); the list again each FRESH ms, only while the page is in front (ADR 0003).
const LOOK = 1000, FRESH = 5000, WAIT = 15000, UNDO_MS = 6000, COPIED_MS = 1200;
const ROUTES_KEYS = [
  { keystroke: "tab", action: "t3_routes_tab", context: "T3Routes" },
  { keystroke: "shift-tab", action: "t3_routes_shift_tab", context: "T3Routes" },
];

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
    this.qrFocus = "copy";
    this.killFocus = "cancel";
    /** @type {any[]} */ this.routes = [];
    this.meta = { machine: null, dashboardUrl: null, tailnetDns: null };
    this.filter = "space"; this.sel = null; this.problem = ""; this.loading = false; this.loadedAt = 0; this.loadedOnce = false;
    /** The row whose actions show. @type {string | null} */ this.open = null;
    /** Reads asked for, and when one last went well. */ this.reads = 0; this.readAt = 0;
    this.machine = null; this.spaceName = ""; this.folders = []; this.shown = false;
    this.busy = new Set(); this.hot = null; this.copied = null; this.qr = null;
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

  openQr(r, cx) { if (r?.tailnetUrl) { this.qr = r.key; this.qrFocus = "copy"; cx.notify(); } }
  askKill(r, cx) { this.confirmKill = r; this.killFocus = "cancel"; this.reveal(r.key); cx.notify(); }

  /** Esc's and the panel's close: the QR sheet, a pending kill, the full-tab view, in that order; false when there's nothing. */
  back(cx) {
    if (this.qr) { this.qr = null; cx.notify(); return true; }
    if (this.confirmKill) { this.confirmKill = null; cx.notify(); return true; }
    if (this.preview.isOpen()) { this.preview.close(cx); return true; }
    return false;
  }

  sections() { return sections(filterRoutes(this.routes, this.filter)); }
  /** The rows in the order they are drawn, which the arrows and herdr-ctl follow. */
  visible() { return this.sections().flatMap((s) => s.routes); }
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
    let i = 1;
    for (const [si, s] of this.sections().entries()) {
      if (si > 0) i++;
      i++;
      for (const r of s.routes) { if (r.key === key) { this.listScroll.scroll_to_item(i); return; } i++; }
    }
  }

  setFilter(key, cx) { this.filter = key; this.listScroll?.scroll_to_item(0); cx.notify(); }

  showAllAvailable() {
    return Boolean(!this.sections().length && !(this.problem && !this.routes.length) && this.loadedOnce && this.filter === "space" && counts(this.routes).all);
  }

  stops() {
    const out = [];
    if (this.meta?.dashboardUrl) out.push("dash");
    out.push("refresh");
    for (const [k] of FILTERS) out.push(`filter:${k}`);
    if (this.visible().length) out.push("list");
    else if (this.showAllAvailable()) out.push("show-all");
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
    if (this.qr) { this.qrFocus = this.qrFocus === "copy" ? "close" : "copy"; cx.notify(); return; }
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
    else if (stop === "refresh") this.load(cx, true);
    else if (stop.startsWith("filter:")) this.setFilter(stop.slice(7), cx);
    else if (stop === "show-all") {
      this.focusAt = null;
      this.setFilter("all", cx);
      if (this.visible().length) { this.sel = this.visible()[0].key; this.reveal(this.sel); }
    } else if (stop === "undo") { this.focusAt = null; this.undo(cx); }
  }

  /** The picked row while it is listed, so no key reaches one out of sight. */
  selected() { return this.visible().find((r) => r.key === this.sel) ?? null; }

  key(e, cx) {
    const k = e.keystroke, list = this.visible(), r = this.selected();
    if (k === "escape") return this.back(cx);
    if (this.qr) {
      const qrRoute = this.routes.find((x) => x.key === this.qr), url = qrRoute?.tailnetUrl ?? "";
      if (k === "left" || k === "right") { this.keyFocus = true; this.qrFocus = this.qrFocus === "copy" ? "close" : "copy"; cx.notify(); return true; }
      if (k === "y") { this.copy(url, cx); return true; }
      if (k === "enter" || k === "space") { this.keyFocus = true; if (this.qrFocus === "copy") this.copy(url, cx); else { this.qr = null; cx.notify(); } return true; }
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
    else if (k === "o") this.openOut(shareUrl(r));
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
    const root = v_flex().id("t3-routes").relative().size_full().min_h(0).min_w(0).overflow_hidden().bg(t.background).text_color(t.foreground).text_size(TEXT.title)
      .on_size_change((size, cx) => { const w = size.width / zoom(); if (Math.abs(w - this.width) > 1) { this.width = w; cx.notify(); } });
    if (this.preview.isOpen()) {
      return root.child(this.preview.render(this, t, { wide: panelState().wide, toggleWide: () => toggleWide(), openOut: (u) => this.openOut(u), copy: (u, cx) => this.copy(u, cx), copied: this.copied }));
    }
    return root.track_focus(this.handle)
      .key_context("T3Routes")
      .on_action("t3_routes_tab", (_e, cx) => { cx.stop_propagation(); this.stepFocus(1, cx); })
      .on_action("t3_routes_shift_tab", (_e, cx) => { cx.stop_propagation(); this.stepFocus(-1, cx); })
      .on_mouse_down("left", (_e, cx) => { if (this.keyFocus || this.focusAt) { this.keyFocus = false; this.focusAt = null; cx.notify(); } })
      .on_key_down((e, cx) => { if (this.key(e, cx)) cx.stop_propagation(); })
      .child(this.head(t))
      .child(this.bar(t))
      .child(this.list(t))
      .when(Boolean(this.notice), (el) => el.child(this.noticeBar(t)))
      .when(Boolean(this.qr), (el) => el.child(this.qrSheet(t)));
  }

  /** An icon alone; its press stays off the row under it. */
  icon(t, id, icon, label, act, { disabled = false, below = false, name = label, lit = false } = {}) {
    return tipped(this, t, id, label, ring(button(t, id, { icon: iconPath(icon), label: name, disabled, surface: "card", hot: this.hot === id, act: (cx) => { cx.stop_propagation(); act(cx); } }), lit, t, 8), { below });
  }

  head(t) {
    return h_flex().id("t3-routes-head").flex_none().h(40).px(12).gap(4).items_center()
      .child(svg(iconPath("radio-tower")).size(14).flex_none().text_color(t.accent))
      .child(div().id("t3-routes-title").flex_none().pl(4).font_semibold().child("Ports"))
      .child(div().id("t3-routes-machine").flex_1().min_w(0).pl(4).truncate().text_size(TEXT.body).text_color(t.dim).child(this.meta.machine ?? ""))
      .when(Boolean(this.meta.dashboardUrl), (el) => el.child(this.icon(t, "t3-routes-dash", "globe", "Open the Tailnet dashboard", () => this.openOut(this.meta.dashboardUrl), { below: true, lit: this.ringAt("dash") })))
      .child(this.icon(t, "t3-routes-refresh", "refresh-cw", "Refresh (r)", (cx) => this.load(cx, true), { below: true, lit: this.ringAt("refresh") }));
  }

  // A failed refresh is told here, in room of its own, so the rows it leaves standing don't move.
  bar(t) {
    const n = counts(this.routes), stale = this.problem && this.routes.length > 0, at = new Date(this.readAt);
    const clock = `${at.getHours()}:${String(at.getMinutes()).padStart(2, "0")}`;
    return h_flex().id("t3-routes-bar").flex_none().w_full().max_w(760).mx_auto().min_w(0).px(8).pt(4).pb(8).gap(8).items_center().justify_between()
      .child(segmented(t, "t3-routes-filters", { items: FILTERS.map(([key, label]) => ({ key, label, count: n[key] })), value: this.filter,
        cellId: (key) => `t3-routes-filter-${key}`, pick: (key, cx) => this.setFilter(key, cx),
        wrap: (cell, item) => ring(cell, this.ringAt(`filter:${item.key}`), t, 6) }))
      .when(Boolean(stale), (el) => el.child(tipped(this, t, "t3-routes-stale", `${this.problem[0].toUpperCase()}${this.problem.slice(1).replace(/\.$/, "")}. Last read at ${clock}.`,
        div().min_w(0).truncate().pr(5).text_size(TEXT.label).text_color(t.muted).child("Couldn't refresh"), { shrink: true, below: true })));
  }

  list(t) {
    const groups = this.sections();
    if (!groups.length) return this.empty(t);
    // Each row is a direct child of the scroll container so scroll_to_item can reveal it; spacers keep the vertical padding out of GPUI's scroll box.
    const items = [div().h(8).flex_none()];
    for (const [si, s] of groups.entries()) {
      if (si > 0) items.push(div().h(20).flex_none());
      items.push(h_flex().id(`t3-routes-${s.key}`).flex_none().w_full().max_w(760).mx_auto().pl(21).pr(13).pb(8).min_h(28).gap(8).min_w(0).items_center()
        .child(sectionLabel(t, s.title)).child(div().flex_1()).child(readout(`t3-routes-${s.key}-count`, String(s.routes.length), t.dim)));
      s.routes.forEach((r, ri) => {
        const first = ri === 0, last = ri === s.routes.length - 1;
        items.push(div().flex_none().w_full().max_w(760).mx_auto().px(8)
          .child(this.row(t, r)((el) => el.bg(alpha(t.foreground, "06")).border_l(1).border_r(1).border_t(1).border_color(hairline(t))
            .when(first, (e) => e.rounded_t(8)).when(last, (e) => e.border_b(1).rounded_b(8)))));
      });
    }
    items.push(div().h(this.notice ? 64 : 28).flex_none());
    return v_flex().id(`t3-routes-list-${this.filter}`).flex_1().min_h(0).w_full().overflow_y_scrollbar()
      .when(Boolean(this.listScroll), (el) => el.track_scroll(this.listScroll))
      .children(items);
  }

  empty(t) {
    const say = (title, hint = "", color = undefined) => blank(t, "t3-routes-empty", { icon: iconPath("radio-tower"), color, title, hint });
    if (this.problem && !this.routes.length) return say("Couldn't read the ports", this.problem[0].toUpperCase() + this.problem.slice(1));
    if (!this.loadedOnce) return say("Reading ports…", "", t.working);
    if (this.filter === "hidden") return say("Nothing hidden");
    if (this.filter === "all" || !counts(this.routes).all) return say("No ports", "A web server shows here while it runs.");
    return say("No ports in this space", "A web server started in this space shows here.")
      .child(ring(button(t, "t3-routes-show-all", { text: "Show all ports", variant: "outline", surface: "card", act: (cx) => { this.setFilter("all", cx); } }), this.ringAt("show-all"), t, 8));
  }

  // On while exposed. None for a port that's down or that another tool exposes: there is nothing to switch.
  toggle(t, r) {
    if (r.status === "external" || r.status === "down") return null;
    const on = r.status === "exposed", action = switchAction(r), busy = this.busy.has(busyKey(r));
    const label = busy ? "Working…" : on ? (action ? "Stop sharing on the Tailnet (e)" : "Exposed by another tool") : action ? "Expose on the Tailnet (e)" : "Can't expose this one";
    return toggleSwitch(this, t, `t3-routes-sw-${idOf(r.key)}`, { on, label, name: r.title, locked: !action || busy, act: (cx) => this.flip(r, cx) });
  }

  row(t, r) {
    const id = idOf(r.key), sel = this.sel === r.key, open = this.isOpen(r), url = shareUrl(r), copied = this.copied === url, { state, text } = about(r), sw = this.toggle(t, r);
    const lit = sel && this.ringAt("list");
    return (edge) => edge(v_flex().id(`t3-routes-row-${id}`)).min_w(0)
      .child(h_flex().min_h(50).pl(8).pr(12).py(5).gap(6).min_w(0).items_center()
        .child(ring(h_flex().id(`t3-routes-open-${id}`).flex_1().min_w(0).px(4).py(4).gap(10).items_center().rounded(6).cursor_pointer()
          .when(sel, (el) => el.bg(tint(t, "chrome", true))).when(!sel, (el) => el.hover((st) => st.bg(tint(t, "chrome", false))))
          .role("button").accessibility_label(`${open ? "Hide" : "Show"} link and actions: ${r.title}`).when(lit, (el) => el.aria_active_descendant())
          .on_click((_e, cx) => { this.handle.focus(); this.unfold(r, !open, cx); })
          .child(svg(iconPath(open ? "chevron-down" : "chevron-right")).size(12).flex_none().text_color(t.dim))
          .child(v_flex().flex_1().min_w(0).gap(1)
            .child(tipped(this, t, `t3-routes-name-${id}`, isTextCut(this, `route-${id}`) ? r.title : "", div().min_w(0).line_height("18px").child(nameText(this, `route-${id}`, r.title, { size: TEXT.title, weight: "medium" })), { shrink: true }))
            .child(h_flex().id(`t3-routes-about-${id}`).min_w(0).gap(4).text_size(TEXT.body).line_height("16px").text_color(t.dim)
              .when(Boolean(state), (el) => el.child(div().flex_none().when(r.status === "down", (e) => e.text_color(TONE.bad)).child(state)))
              .child(div().min_w(0).truncate().child(state && text ? `· ${text}` : text)))), lit, t, 6))
        .when(r.status !== "down", (el) => el.child(this.icon(t, `t3-routes-preview-${id}`, "eye", "Preview (↵)", (cx) => this.openPreview(r, cx), { name: `Preview ${r.title}` })))
        .child(this.icon(t, `t3-routes-copy-${id}`, copied ? "check" : "copy", copied ? "Copied" : "Copy link (y)", (cx) => this.copy(url, cx), { name: `Copy link: ${r.title}` }))
        .when(Boolean(sw), (el) => el.child(sw)))
      .when(open, (el) => el.child(this.unfolded(t, r, id, url)));
  }

  // Under an open row: its link with what opens it elsewhere, then what can be done to it, or the Kill question in its place.
  unfolded(t, r, id, url) {
    const busy = this.busy.has(busyKey(r)), live = r.status !== "down";
    const act = (name, text, icon, tip, press, disabled = busy) => tipped(this, t, `t3-routes-${name}-${id}`, tip,
      button(t, `t3-routes-${name}-${id}`, { text, icon: iconPath(icon), label: `${text}: ${r.title}`, variant: "outline", surface: "card", disabled, act: press }));
    return v_flex().id(`t3-routes-more-${id}`).min_w(0).pl(34).pr(12).pb(12).gap(8)
      .child(h_flex().id(`t3-routes-link-${id}`).h(24).min_w(0).gap(6).items_center()
        .child(tipped(this, t, `t3-routes-url-${id}`, url, div().min_w(0).truncate().text_size(TEXT.label).font_family(mono()).text_color(t.muted).child(bareUrl(url)), { grow: true }))
        .when(live, (el) => el.child(this.icon(t, `t3-routes-out-${id}`, "external-link", "Open in Zen (o)", () => this.openOut(url))))
        .when(Boolean(r.tailnetUrl), (el) => el.child(this.icon(t, `t3-routes-qr-${id}`, "qr-code", "QR code (q)", (cx) => this.openQr(r, cx)))))
      .child(sameProcess(this.confirmKill, r)
        ? h_flex().id(`t3-routes-kill-${id}`).min_h(24).min_w(0).gap(6).items_center()
          .child(div().flex_1().min_w(0).text_size(TEXT.body).line_height("16px").child(`Kill ${r.process ?? "process"} ${r.pid}? It can't come back.`))
          .child(ring(button(t, `t3-routes-kill-no-${id}`, { variant: "outline", surface: "card", text: "Cancel", act: (cx) => { this.confirmKill = null; this.handle.focus(); cx.notify(); } }), Boolean(this.keyFocus && this.handle?.is_focused() && !this.qr && this.killFocus === "cancel"), t, 8))
          .child(ring(button(t, `t3-routes-kill-yes-${id}`, { variant: "danger", surface: "card", text: "Kill", act: (cx) => { this.killConfirmed(r, cx); this.handle.focus(); } }), Boolean(this.keyFocus && this.handle?.is_focused() && !this.qr && this.killFocus === "kill"), t, 8))
        : h_flex().id(`t3-routes-acts-${id}`).min_w(0).gap(6).flex_wrap().items_center()
          .when(live && r.canAnnotate, (el) => el.child(act("annotate", "Annotate", "message-square-text", "Annotate in Plannotator (a)", (cx) => this.openAnnotate(r, cx), false)))
          .when(Boolean(this.spaceName), (el) => el.child(r.pinned ? act("pin", "Unpin", "pin-off", "Unpin from this space (p)", (cx) => this.run("unpin", r, cx)) : act("pin", "Pin", "pin", "Pin to this space (p)", (cx) => this.run("pin", r, cx))))
          .child(r.hidden ? act("hide", "Show", "eye", "Take it out of Hidden (h)", (cx) => this.run("unhide", r, cx)) : act("hide", "Hide", "eye-off", "Move it to Hidden (h)", (cx) => this.run("hide", r, cx)))
          .when(r.canKill, (el) => el.child(act("killb", "Kill", "power", "Kill the process (x)", (cx) => this.askKill(r, cx)))));
  }

  noticeBar(t) {
    const u = this.notice;
    return h_flex().id("t3-routes-notice-at").absolute().bottom(12).left(0).right(0).px(8).justify_center()
      .child(h_flex().id("t3-routes-notice").w_full().max_w(744).h(36).pl(12).pr(6).gap(8).items_center().rounded(8).bg(t.chrome).border_1().border_color(t.border).shadow_md()
        .child(div().flex_1().min_w(0).truncate().text_size(TEXT.body).child(u.text))
        .when(Boolean(u.action), (el) => el.child(tipped(this, t, "t3-routes-undo", "Undo (⌘Z)", ring(button(t, "t3-routes-undo", { text: "Undo", variant: "plain", surface: "card", act: (cx) => this.undo(cx) }), this.ringAt("undo"), t, 8)))));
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
    return v_flex().id("t3-routes-qr").absolute().top(0).left(0).right(0).bottom(0).items_center().justify_center().bg(alpha(t.background, "e6"))
      .on_mouse_down("left", (_e, cx) => { this.qr = null; this.keyFocus = false; this.handle.focus(); cx.notify(); })
      .child(v_flex().id("t3-routes-qr-card").max_w(Math.max(200, this.width - 24)).p(16).gap(12).items_center().rounded(8).bg(t.chrome).border_1().border_color(t.border).shadow_md()
        .on_mouse_down("left", (_e, cx) => { if (this.keyFocus) { this.keyFocus = false; cx.notify(); } cx.stop_propagation(); })
        .child(v_flex().w(260).max_w_full().min_w(0).gap(1).items_center()
          .child(div().max_w_full().truncate().text_size(TEXT.title).line_height("18px").font_medium().child(r?.title ?? ""))
          .child(div().max_w_full().truncate().text_size(TEXT.label).line_height("16px").font_family(mono()).text_color(t.dim).child(bareUrl(url))))
        .child(m ? div().id("t3-routes-qr-code").relative().flex_none().size(px * side).rounded(4).overflow_hidden().bg("#ffffff").children(cells)
          : div().text_size(TEXT.body).text_color(t.dim).child("This link is too long for a QR code."))
        .child(h_flex().gap(6)
          .child(ring(button(t, "t3-routes-qr-copy", { variant: "outline", surface: "card", icon: iconPath(this.copied === url ? "check" : "copy"), text: this.copied === url ? "Copied" : "Copy link", act: (cx) => this.copy(url, cx) }), qrKey && this.qrFocus === "copy", t, 8))
          .child(ring(button(t, "t3-routes-qr-close", { variant: "outline", surface: "card", text: "Close", label: "Close (Esc)", act: (cx) => { this.qr = null; this.handle.focus(); cx.notify(); } }), qrKey && this.qrFocus === "close", t, 8))));
  }
}
