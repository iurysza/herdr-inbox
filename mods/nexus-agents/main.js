// Agents in grouped or priority views; a parent reads with its sub-agents (tree.js).
// A viewed done agent stays in Done until left.

import { View, div } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { agents, terminals, panes, spaces, focused, theme, layout, shared, setShared, setAgentOrder, settings, nextCommand, window, machines, checking } from "herdr";
import { crewAgents, crewLabels, parentOf, descendants, notNews, ownStatus, subAgents, treeStatus } from "./tree.js";
import { stopsInit, stopsEnd, stop, focusRoot, enter } from "./focus.js";
import { planMotion, flying, leavingRows } from "./motion.js";
import { agentEntries, agentStatus, STACK, RANK, SECTION } from "./rows.js";
import { plannotatorTracker } from "./plannotator.js";
import { sessionTitlesTracker } from "./session-titles.js";
import { sidebarParts } from "./sidebar.js";
import { initSidebarNav, requestSidebarFocus, sidebarKeyDown, syncSidebarFocus, stopSidebarFocus } from "./sidebar-nav.js";
import { KEY, readLocal } from "./store.js";
import { prunePins, setPinned } from "./pins.js";
import { machineOf, machineChoices, choiceLabel } from "./machine.js";
import { namer } from "./name.js";
import {
  readListsFilter, clearListsFilter, effectiveListsFilter, entryProgram,
  matchesAgentFilters, projectLabels, projectFacts, hasActiveListsFilters, activeListsFilterCount,
} from "./lists-filter.js";
import { UPDATED_BUCKETS, effectiveGrouping, updatedBucket } from "./view-order.js";
// Past this many rows the list is windowed (render); before its first measure it draws this tall, and two rows past each end.
const WINDOW_AT = 50, FIRST_H = 800, OVERDRAW = 74;

function revealVisible({ rail, stack } = sidebarParts(layout())) {
  return window()?.active !== false && !rail?.hidden && !stack?.hidden && stack?.active !== "inbox";
}

function listsLayoutVisible({ rail, stack } = sidebarParts(layout())) {
  return !rail?.hidden && !stack?.hidden && stack?.active !== "inbox";
}

export default class Agents extends View {
  async close() {
    this.plannotatorWatch?.cancel();
    this.plannotator?.close();
    this.sessionTitles?.close();
    stopSidebarFocus(this);
    this.cancelReveal();
    this.listScroll?.release();
    this.listScroll = null;
    stopsEnd(this);
  }

  init(_props, cx) {
    stopsInit(this, cx);
    this.plannotator = plannotatorTracker();
    this.sessionTitles = sessionTitlesTracker();
    this.plannotatorMenu = null;
    this.plannotatorAt = -1;
    this.plannotatorKeys = cx.focus_handle();
    /** @type {any} */ (this).fs.hold = () => Boolean(this.plannotatorMenu && this.plannotatorKeys?.is_focused());
    this.navHandle = cx.focus_handle();
    this.navItems = [];
    this.navKeyboard = false;
    this.navTarget = null;
    initSidebarNav(this, cx, {
      visible: () => listsLayoutVisible(),
      mode: "lists",
      targetId: () => {
        const hit = this.navTarget && this.navItems?.find((x) => x.key === this.navTarget);
        return hit?.id ?? this.navItems?.[0]?.id ?? null;
      },
    });
    this.listScroll = ScrollHandle.new();
    // pane.go onto this list (mod.json's "focusable"): the keyboard starts at the first visible stop.
    if (!checking()) cx.spawn(async (cx) => {
      for (;;) if (await nextCommand() === "focus" && this.firstStop) enter(this, cx, this.firstStop);
    });
    this.folded = readLocal("folded", {});
    // Each agent's last state and when it changed (ms), kept across restarts.
    this.changed = readLocal("changes", {});
    if (!checking()) this.startTimers(cx);
    // Older installs kept pins in this list's storage; move them over once, before the inbox writes any.
    if (shared(KEY.pins) == null && localStorage.getItem("pins")) {
      const legacy = readLocal("pins", null);
      if (Array.isArray(legacy)) setPinned(legacy);
    }
  }

  startTimers(cx) {
    // Behind the Inbox nothing is drawn or published, so nothing is sorted or grouped: only what outlives the tick is kept.
    cx.timer.every(1000, () => {
      const parts = sidebarParts(layout());
      // In view, render computes on every change Herdr reports; the tick covers only a list no one draws.
      if (parts.stack?.active !== "inbox") return revealVisible(parts) ? undefined : this.compute(parts);
      this.observe();
      this.agentOrder = null;
    });
    cx.timer.every(30000, (cx) => { if (revealVisible()) cx.notify(); }); // The rows' times move with nothing else changing.
    this.plannotatorWatch = cx.timer.every(30000, (cx) => {
      if (!revealVisible()) return;
      this.plannotator?.tick(cx);
      this.sessionTitles?.tick(cx);
    });
  }

  cancelReveal() {
    this.revealTimer?.cancel();
    this.revealTimer = null;
    this.reveal = null;
  }

  requestReveal(key, cx) {
    this.cancelReveal();
    if (!key) return;
    const request = this.reveal = { key, ready: false };
    this.revealTimer = cx.timer.after(0, (cx) => {
      if (this.reveal !== request) return;
      this.revealTimer = null;
      if (!revealVisible()) { this.cancelReveal(); return; }
      request.ready = true;
      cx.notify();
    });
  }

  isFolded(id, initial = true) {
    return this.folded[id] ?? initial;
  }

  toggleFold(id, cx, initial = true) {
    this.folded[id] = !this.isFolded(id, initial);
    localStorage.setItem("folded", JSON.stringify(this.folded));
    cx.notify();
  }

  // Stamps agents whose state changed. Done and idle count as one: looking at a
  // finished agent turns done into idle, and looking isn't the agent doing anything.
  track(list, sp, now) {
    let dirty = false;
    // As the tab has it: this list doesn't draw while the Inbox shows, so a frame's time would be when it came back.
    const changedAt = new Map(sp.flatMap((s) => s.tabs ?? []).map((c) => [c.id, c.changed_at]));
    for (const a of list) {
      const s = a.status === "done" ? "idle" : a.status;
      if (this.changed[a.address]?.s === s) continue;
      this.changed[a.address] = { s, at: changedAt.get(a.tab) ?? now };
      dirty = true;
    }
    if (!dirty) return;
    // Gone and old: the list alone is empty right after a start.
    const listed = new Set(list.map((a) => a.address));
    for (const [k, c] of Object.entries(this.changed)) if (!listed.has(k) && now - c.at > 30 * 86400000) delete this.changed[k];
    localStorage.setItem("changes", JSON.stringify(this.changed));
  }

  // Drops pins and fold choices of agents that ended. Only for machines the list has heard from:
  // right after a start, or while a machine connects, its agents aren't listed yet.
  prune(all) {
    const kept = prunePins(all);
    const heard = new Set(all.map((k) => machineOf(k.address)));
    const live = new Set(all.filter((k) => k.state === "live").map((k) => k.address));
    // Group headers (sp-…, sec-…, upd-…, mach-…, pinned) fold under the same store; only agents' entries end.
    const ended = Object.keys(this.folded).filter((k) => !/^(sp-|sec-|upd-|mach-|pinned$)/.test(k) && heard.has(machineOf(k)) && !live.has(k));
    for (const k of ended) delete this.folded[k];
    if (ended.length) localStorage.setItem("folded", JSON.stringify(this.folded));
    return kept;
  }

  // Looking at a done agent makes it idle; it stays with Done until you leave
  // it rather than drop away under you. Any other change moves it at once.
  hold(list) {
    const cur = list.find((a) => a.focused);
    const same = cur && cur.address === this.held?.address;
    // Arriving, or any change but done turning idle, sets what it was.
    if (!same || cur.status !== "idle") this.held = cur ? { address: cur.address, rank: RANK[cur.status] ?? 0 } : null;
  }

  word(a) {
    const sawDone = a.address === this.held?.address && this.held.rank === RANK.done && a.status === "idle";
    return sawDone ? "done" : a.status;
  }

  status(t, a, note = "", id) {
    return agentStatus(this, t, a, note, id);
  }

  // What every look owes, drawn or not: each agent's history, the done being read, and ended agents' pins and folds dropped.
  observe() {
    const every = agents(), all = terminals(), sp = spaces(), now = Date.now();
    const pins = this.prune(all);
    this.track(every, sp, now);
    this.hold(every);
    return { every, all, sp, now, pins };
  }

  // `parts`: where the sidebar is, read once a look (layout() copies the whole tree).
  compute(parts = sidebarParts(layout())) {
    const { every, all, sp, now, pins } = this.observe(), f = focused(), ps = panes(), pinSet = new Set(pins);
    const listed = new Map(every.map((a) => [a.address, a.status]));
    // A mod pane has no agent of its own, and Herdr's is then the chosen one, else the first of all: it counts only in that tab, as in the inbox.
    const shown = f?.pane && !f.terminal && !every.some((a) => a.tab === f.tab && a.address === f.agent) ? null : f?.agent ?? f?.terminal;
    // A kept sub-agent (one with a pane) is in agents() too: under its parent it gets no row of its own, unless pinned, as Herdr's list (#539).
    const nested = new Set(every.flatMap((a) => descendants(all, a.address).map((k) => k.address)));
    // Filter using shared Lists filter (nexus.listsFilter) after observe(), which must still see every agent's pins and folds.
    const withSpaces = [...every, ...sp.filter((s) => s.machine).map((s) => ({ address: `${s.machine}/` }))];
    const known = machineChoices(machines(), withSpaces);
    const raw = effectiveListsFilter(readListsFilter(), known, sp);
    const byAddress = new Map(all.map((k) => [k.address, k]));
    const filters = hasActiveListsFilters(raw)
      ? { ...raw, ...projectFacts(every.map((a) => ({ space: a.space, ...projectLabels(byAddress.get(a.address)), ...crewLabels(byAddress.get(a.address)) }))) } : raw;
    // Crew alone lists every crew there is, each on its own, not under who it works for.
    const topAll = filters.crew === "only" ? crewAgents(every, all) : every.filter((a) => pinSet.has(a.address) || !nested.has(a.address));
    const paneById = new Map(ps.map((p) => [p.pane, p]));
    const tabChanged = new Map(sp.flatMap((s) => (s.tabs ?? []).map((c) => [c.id, c.changed_at || 0])));
    const under = subAgents(every, all);
    const nameOf = namer({ terminals: all, spaces: sp, agents: every, panes: ps });
    const list = hasActiveListsFilters(filters) ? topAll.filter((a) => {
      const kids = under(a.address), own = ownStatus(a.status, a.address, all);
      const st = treeStatus(own, kids);
      const term = byAddress.get(a.address);
      const visibleSt = st === "done" && notNews(term, own, kids) ? "idle" : st;
      const changed = tabChanged.get(a.tab) || 0;
      const since = this.changed[a.address]?.at || 0;
      const statusMs = term?.status_ms || 0;
      const created = term?.created_ms || 0;
      const activityAt = st === "working"
        ? Math.max(since, statusMs, changed, created) || now
        : (since || changed || statusMs || created || 0);
      return matchesAgentFilters({
        title: nameOf(a),
        branch: paneById.get(a.pane)?.branch ?? "",
        space: a.space,
        spaceName: a.space_name ?? "",
        machine: machineOf(a.address),
        programKey: entryProgram(a).key,
        notSeen: visibleSt === "blocked" || visibleSt === "done",
        activityAt,
        ...projectLabels(term),
        ...crewLabels(term),
      }, filters, now);
    }) : topAll;
    const top = new Set(list.map((a) => a.address));
    // A sub-agent folded away from view lights its nearest listed ancestor, as T3's resolveSidebarRowThreadId does.
    const ancestor = (() => {
      const seen = new Set();
      let address = shown;
      while (address && !top.has(address) && !seen.has(address)) { seen.add(address); address = parentOf(all, address); }
      return top.has(address) ? address : null;
    })();
    const fallbackGrouping = shared("agents.sort") === "grouped" ? "space" : "status";
    const grouping = effectiveGrouping(filters.grouping ?? fallbackGrouping, known, fallbackGrouping);
    const ordering = filters.ordering ?? "priority";
    const byPriority = grouping !== "space";
    // A kept sub-agent's word is still agents()' for its parent's tree.
    const facts = new Map(list.map((a) => {
      const address = a.address, kids = under(address), own = ownStatus(a.status, address, all);
      const s = treeStatus(own, kids);
      // Quiet labels drop only the dot. Reading Done does not move this row until you leave it.
      const status = s === "done" && notNews(byAddress.get(address), own, kids) ? "idle" : s;
      const rank = RANK[treeStatus(ownStatus(this.word(a), address, all), kids)] ?? 0;
      const term = byAddress.get(address);
      const since = this.changed[address]?.at ?? 0;
      const changed = tabChanged.get(a.tab) || 0;
      const statusMs = term?.status_ms || 0;
      const created = term?.created_ms || 0;
      const activityAt = s === "working"
        ? Math.max(since, statusMs, changed, created) || now
        : (since || changed || statusMs || created || 0);
      return [address, { own, status, rank, since, activityAt,
        pinned: pinSet.has(address), viewed: a.focused || (address === ancestor && this.isFolded(address)) }];
    }));
    const pinned = pins.map((p) => list.find((a) => a.address === p)).filter(Boolean);
    const rest = list.filter((a) => !pinSet.has(a.address));
    const of = (a) => facts.get(a.address);
    const byUpdated = (x, y) => (of(y).activityAt - of(x).activityAt) || (of(y).since - of(x).since) || (y.seq - x.seq);
    const byPriorityOrder = (x, y) => (of(y).rank - of(x).rank) || (of(y).since - of(x).since) || (y.seq - x.seq);
    const sorter = ordering === "updated" ? byUpdated : byPriorityOrder;
    const sortRest = (arr) => {
      if (grouping === "space" && filters.grouping == null && ordering === "priority") return arr;
      return [...arr].sort(sorter);
    };
    const orderedRest = sortRest(rest);
    const groups = /** @type {any[]} */ (pinned.length ? [{ id: "pinned", label: "Pinned", members: pinned }] : []);
    if (grouping === "none") {
      if (orderedRest.length) groups.push({ id: "all", headless: true, label: "", members: orderedRest });
    } else if (grouping === "status") {
      const byRank = new Map([4, 3, 2, 1].map((r) => [r, { id: `sec-${r}`, label: SECTION[r], space: null, members: [] }]));
      const statusSorted = [...rest].sort(sorter);
      for (const a of statusSorted) byRank.get(of(a).rank || RANK.idle).members.push(a);
      for (const g of byRank.values()) if (g.members.length) groups.push(g);
    } else if (grouping === "space") {
      if (filters.grouping == null && ordering === "priority") {
        for (const a of orderedRest) {
          const id = `sp-${a.space}`;
          if (groups.at(-1)?.id === id) groups.at(-1).members.push(a);
          else groups.push({ id, label: a.space_name || "", space: a.space, members: [a] });
        }
      } else {
        const bySpace = new Map();
        for (const a of orderedRest) {
          const id = `sp-${a.space}`;
          let g = bySpace.get(id);
          if (!g) { g = { id, label: a.space_name || "", space: a.space, members: [] }; bySpace.set(id, g); }
          g.members.push(a);
        }
        groups.push(...bySpace.values());
      }
    } else if (grouping === "updated") {
      const byBucket = new Map(UPDATED_BUCKETS.map((b) => [b.id, { id: `upd-${b.id}`, label: b.label, space: null, members: [] }]));
      for (const a of orderedRest) byBucket.get(updatedBucket(of(a).activityAt, now).id).members.push(a);
      for (const g of byBucket.values()) if (g.members.length) groups.push(g);
    } else if (grouping === "machine") {
      const byMachine = new Map(known.map((m) => [m, { id: `mach-${m}`, machine: m, label: choiceLabel(m), space: null, members: [] }]));
      for (const a of orderedRest) {
        const m = machineOf(a.address);
        if (!byMachine.has(m)) byMachine.set(m, { id: `mach-${m}`, machine: m, label: choiceLabel(m), space: null, members: [] });
        byMachine.get(m).members.push(a);
      }
      for (const g of byMachine.values()) if (g.members.length) groups.push(g);
    }
    // Visible top-level agents only (matching rows.js): unfolded groups plus the currently viewed row in a folded group.
    // A sub-agent with no pane can only open as a peek, a popup over the work.
    const ordered = groups.flatMap((g) => g.members);
    const visible = groups.flatMap((g) => (g.headless || !this.isFolded(g.id, g.id === "sec-1")
      ? g.members
      : g.members.filter((a) => facts.get(a.address).viewed)));
    const order = [...new Set(visible.map((a) => a.address))];
    const idle = [...new Set(visible.filter((a) => {
      const st = facts.get(a.address)?.status;
      return st === "idle" || st === "done";
    }).map((a) => a.address))];
    this.publishRows({ order, idle, view: ancestor }, parts);
    return { list: ordered, every, all, shown, ancestor, ps, sp, now, byPriority, grouping, ordering, facts, listed, groups, parts, known, filters };
  }

  publishRows(drawn, parts) {
    if (parts.stack?.active !== "inbox") {
      if (JSON.stringify(drawn) !== JSON.stringify(shared(KEY.agentsRows) ?? null)) setShared(KEY.agentsRows, drawn);
      const key = JSON.stringify(drawn.order);
      if (key !== this.agentOrder || shared(KEY.agentOrder) !== "lists") {
        this.agentOrder = key;
        setAgentOrder(drawn.order);
        if (shared(KEY.agentOrder) !== "lists") setShared(KEY.agentOrder, "lists");
      }
    } else this.agentOrder = null;
  }

  render(cx) {
    const t = theme();
    const data = this.compute();
    const { list, filters } = data;
    const filtered = hasActiveListsFilters(filters);
    const onlyMachine = filtered && filters.machine.length === 1 && activeListsFilterCount(filters) === 1 ? choiceLabel(filters.machine[0]) : null;
    const plannotator = this.plannotator?.frame(data.all);
    const sessionTitles = this.sessionTitles?.frame(data.all, data.sp, data.every);
    const entries = agentEntries(this, t, { ...data, plannotator });
    if (this.plannotatorMenu && !entries.some((e) => e.key === this.plannotatorMenu || e.key === `sub-${this.plannotatorMenu}`)) this.plannotatorMenu = null;
    this.firstStop = entries.length
      ? (entries[0].key.startsWith("m:") ? entries[0].key.slice(2) : `ag-${entries[0].key}`)
      : (filtered ? "ag-clear-filters" : null);

    // The list's motion, as nexus-inbox's and T3's (Sidebar.motion.ts). Folds and the sort play it too: T3 skips only a bottom shelf's
    // opening (Sidebar.tsx), and this list starts at the top.
    planMotion(this, entries, cx);
    // A row no longer drawn has no hover listener, so it never reports the pointer leaving it: forget it, or its card comes back with it.
    const gone = this.hovered;
    if (gone && !entries.some((e) => e.key === gone)) {
      this.hovered = this.hot = null;
      /** @type {any} */ (this).detailsWait?.cancel();
      if (this.details === gone) this.details = null;
      if (this.detailsOut === gone) this.detailsOut = null;
    }
    const target = (data.shown && entries.some((e) => e.key === `sub-${data.shown}`) ? `sub-${data.shown}`
      : data.shown && entries.some((e) => e.key === data.shown) ? data.shown
      : data.ancestor && entries.some((e) => e.key === data.ancestor) ? data.ancestor : null);
    if (!revealVisible(data.parts)) this.cancelReveal();
    else if (this.inView !== undefined && target !== this.inView) this.requestReveal(target === this.hovered ? null : target, cx);
    this.inView = target;
    if (this.reveal && (!target || this.reveal.key !== target || this.hovered === target)) this.cancelReveal();
    // A long list draws only the rows in view, scrolled by the wheel (windowed). shortcut: windowed, Tab reaches only the rows drawn;
    // switch to a host virtual list when its rows can hold handlers.
    const windowed = entries.length > WINDOW_AT;
    const z = Number(settings()?.zoom) || 1, at = /** @type {any} */ (this).motion.at, total = entries.reduce((sum, e) => sum + e.h, 0);
    const seen = this.listH ?? FIRST_H;
    if (windowed && this.reveal?.ready) {
      const box = at.get(target);
      this.cancelReveal();
      if (box) {
        const cur = this.listTop ?? 0;
        if (box.y < cur) this.listTop = box.y;
        else if (box.y + box.h > cur + seen) this.listTop = Math.max(0, box.y + box.h - seen);
      }
    }
    const top = this.listTop = windowed ? Math.max(0, Math.min(this.listTop ?? 0, total - seen)) : 0;
    const exits = leavingRows(this, windowed ? top : 0);
    if (!windowed && this.reveal?.ready) {
      const rowAt = entries.findIndex((e) => e.key === target);
      this.cancelReveal();
      if (rowAt >= 0 && this.listScroll) this.listScroll.scroll_to_item(exits.length + rowAt);
    }
    const rows = windowed
      ? entries.filter((e) => at.get(e.key).y + e.h > top - OVERDRAW && at.get(e.key).y < top + seen + OVERDRAW)
        .map((e) => div().absolute().left(e.indent || 0).right(0).top(at.get(e.key).y - top).child(flying(this, e.key, e.el())))
      : entries.map((e) => flying(this, e.key, e.el()).when(Boolean(e.indent), (el) => el.pl(e.indent)));
    plannotator?.flush(cx);
    sessionTitles?.flush(cx);
    this.navTarget = target;
    this.navItems = entries.map((e, i) => ({ ...e.nav, key: e.key, scrollIndex: exits.length + i })).filter((x) => x.id);
    if (!checking()) {
      syncSidebarFocus(this, cx, {
        visible: listsLayoutVisible(data.parts),
        mode: "lists",
        targetId: () => {
          const hit = target && this.navItems.find((x) => x.key === target);
          return hit?.id ?? this.navItems[0]?.id ?? null;
        },
      });
    }

    return focusRoot(this, v_flex()
      .id("nexus-agents-root")
      .track_focus(this.navHandle).tab_index(0)
      .on_mouse_down("left", () => { this.navKeyboard = false; this.navHandle.focus(); })
      .on_key_down((e, cx) => {
        sidebarKeyDown(this, e, cx, {
          items: this.navItems,
          onEdgeUp: () => requestSidebarFocus("spaces", "last"),
          reveal: (it) => {
            if (windowed) {
              const box = /** @type {any} */ (this).motion?.at?.get(it.key);
              if (box) {
                const cur = this.listTop ?? 0;
                if (box.y < cur) this.listTop = box.y;
                else if (box.y + box.h > cur + seen) this.listTop = Math.max(0, box.y + box.h - seen);
              }
            } else if (it.scrollIndex != null) {
              this.listScroll?.scroll_to_item(it.scrollIndex);
            }
          },
        });
      })
      .size_full()
      .min_h(0)
      .bg(t.chrome)
      .border_t(1)
      .border_color(t.border)
      .text_size(14)
      .child(
          h_flex()
            .id("agents-heading")
            .pl(18).pr(8)
            .h(31)
            .flex_none()
            .items_center()
            .child(div().flex_1().text_size(12).font_medium().text_color(t.muted).child("Agents")),
      )
      .when(list.length === 0 && filtered, (el) =>
        el.child(v_flex().px(16).py(24).gap(4).items_center().text_center().text_size(12).line_height("16px").text_color(t.dim)
          .child(div().child(onlyMachine ? `No agents on ${onlyMachine}.` : "No agents match the current filters."))
          .child(stop(this, t, "ag-clear-filters", div().id("ag-clear-filters").px(4).rounded(4).font_medium().text_color(t.foreground)
            .hover((s) => s.underline()).cursor_pointer().role("button").accessibility_label("Clear filters")
            .on_click((_e, cx) => { clearListsFilter(); cx.notify(); }).child("Clear filters"), 4))))
      .when(list.length === 0 && !filtered, (el) =>
        el.child(div().px(16).py(24).text_center().text_size(12).line_height("16px").text_color(t.dim).child("No agent status yet. Agents show up here when they report their status. Older versions and agents inside tmux may not.")),
      )
      .when(!windowed, (el) => el.child(v_flex().id("ag-list").flex_1().min_h(0).px(8).pb(8)
        // The rows in one box that scrolls, so the leaving ones placed in it scroll with them.
        .child(v_flex().id("ag-content").relative().w_full().flex_1().min_h(0).gap(STACK).overflow_y_scroll()
          .when(Boolean(this.listScroll), (c) => c.track_scroll(this.listScroll))
          .on_scroll_wheel(() => this.cancelReveal())
          .children(exits).children(rows))))
      .when(windowed, (el) => el.child(v_flex().id("ag-list").flex_1().min_h(0).px(8).pb(8)
        .child(div().id("ag-window").relative().size_full().overflow_hidden()
          .on_size_change((size, cx) => { const h = size.height / z; if (h !== this.listH) { this.listH = h; cx.notify(); } })
          .on_scroll_wheel((e, cx) => {
            cx.stop_propagation();
            this.cancelReveal();
            const next = Math.max(0, Math.min(top - e.delta.y / z, total - seen));
            if (next !== top) { this.listTop = next; cx.notify(); }
          })
          .children(exits).children(rows)))));
  }
}
