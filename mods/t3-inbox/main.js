// The Inbox, as T3's: the agents still asking for attention as cards, latest news first, with Working, Snoozed and Settled below.
// Settled and snoozed live on the agent's own terminal (`settled=<ms>:<turn>`, `snoozed=<wake ms>`): every mod sees them and they end with it.

import { View } from "gpui-kit";
import { v_flex, InputState, ScrollHandle } from "gpui-base";
import { agents, terminals, panes, spaces, focused, theme, shared, setShared, setAgentOrder, props, nextCommand, settings, layout, window, machines, checking, knownAgents } from "herdr";
import { modStatus, programOf, namer } from "./name.js";
import { crewAgents, crewLabels, crewRuns, descendants, ownStatus, stillSettled, terminalByAddress } from "./tree.js";
import { inboxFacts } from "./facts.js";
import { inboxWorktrees } from "./worktree.js";
import { plannotatorTracker } from "./plannotator.js";
import { sessionTitlesTracker } from "./session-titles.js";
import { REMINDERS_FRESH, remindersByCard, remindersTracker } from "./reminders.js";
import { rosterTracker } from "./crew-roster.js";
import { stopsInit, stopsEnd, focusRoot, enter } from "./focus.js";
import { uiSurface, filterElements, withFixedSwitches } from "./ui-surface.js";
import { FIRST, trackInboxRows, inboxInView, inboxFields, inboxSections, splitChief, crewTucked, sinceSeen } from "./row-model.js";
import { DAY, initCustom, customView } from "./snooze.js";
import { SEARCH_KEYS, inboxFilterItems, inboxSearchResults, pickInboxSpace, clearAllFilters, applyCustomRange, activateFilterItem, matchesFilters, hasActiveFilters } from "./filter.js";
import { normalizeGrouping, normalizeOrdering, effectiveGrouping } from "./view-order.js";
import { PROJECT_KEY_PREFIX, entryProgram, projectLabels, chiefLabels, chiefFace, projectFacts, inScope, matchesCrew, matchesUpdated, matchQuality, normalizeMachines, activeMachines, readListsFilter, writeListsFilter, clearListsFilter } from "./lists-filter.js";
import { subLeft } from "./submenu.js";
import { step } from "./list.js";
import { inboxActions } from "./actions.js";
import { inboxDrag } from "./drag.js";
import { inboxRowView } from "./row-view.js";
import { inboxList, searchList } from "./list-view.js";
import { chiefSlot } from "./chief-view.js";
import { sidebarParts } from "./sidebar.js";
import { initSidebarNav, sidebarKeyDown, syncSidebarFocus, stopSidebarFocus, leaveSidebar } from "./sidebar-nav.js";
import { t3Settings } from "./layout-settings.js";
import { KEY, readLocal } from "./store.js";
import { machineOf, machineChoices } from "./machine.js";
import { rememberNotice, forgetNotice, undoNotice } from "./notice.js";
import { prunePins } from "./pins.js";
import { writeLabel } from "./labels.js";

// The list's cursor (sidebar-nav.js) holds the keyboard with no stop drawn, so Tab there would find nowhere to go.
const TAB_DRAWN = 50;
const NAV_TAB = [["tab", "t3_inbox_nav_tab"], ["shift-tab", "t3_inbox_nav_tab_back"]].map(([keystroke, action]) => ({ keystroke, action, context: "InboxNav" }));

// A label write render keeps asking for waits this long (ms) after failing.
const RETRY = 60000;

function revealVisible({ rail, stack } = sidebarParts(layout()), active = window()?.active) {
  return active && !rail?.hidden && !stack?.hidden && (!stack || stack.active === "inbox");
}

function inboxVisible({ rail, stack } = sidebarParts(layout()), active = window()?.active) {
  return active !== false && !rail?.hidden && !stack?.hidden && stack?.active !== "lists";
}

function inboxLayoutVisible({ rail, stack } = sidebarParts(layout())) {
  return !rail?.hidden && !stack?.hidden && stack?.active !== "lists";
}

function hasBrand(node) {
  return !node?.hidden && ((node?.content?.mod === "t3-chrome" && !node.content.props?.footer && !node.content.props?.part && !node.content.props?.view)
    || (node?.children ?? []).some(hasBrand));
}

export default class Inbox extends View {
  async close() {
    if (this.subState) subLeft(this.subState);
    this.worktrees?.close();
    this.clockTimer?.cancel();
    this.minuteTimer?.cancel();
    this.plannotatorWatch?.cancel();
    this.plannotator?.close();
    this.sessionTitles?.close();
    this.remindersWatch?.cancel();
    this.reminders?.close();
    this.roster?.close();
    stopSidebarFocus(this);
    this.cancelReveal();
    this.listScroll?.release();
    this.searchScroll?.release();
    this.filterScroll?.release();
    this.listScroll = null;
    this.searchScroll = null;
    this.filterScroll = null;
    stopsEnd(this);
  }

  init(_props, cx) {
    if (props()?.customSnooze) return initCustom(this, cx);
    stopsInit(this, cx);
    this.worktrees = inboxWorktrees();
    this.plannotator = plannotatorTracker();
    this.sessionTitles = sessionTitlesTracker();
    this.reminders = remindersTracker();
    this.roster = rosterTracker();
    /** Since when each terminal has been in its state (row-model.js sinceSeen). */
    this.stateSeen = new Map();
    /** The reminder whose Cancel was pressed once (reminders.js). */
    this.reminderArmed = null;
    this.listScroll = ScrollHandle.new();
    this.searchScroll = ScrollHandle.new();
    this.filterScroll = ScrollHandle.new();
    this.filterFocus = cx.focus_handle();
    this.knownAgents = [];
    this.knownAgentsAt = 0;
    this.knownAgentsLoading = false;
    // A menu of its own holds the keyboard off every stop for as long as it's open, and gives it back to the one it opened from.
    // Only while the keyboard's really in it: one left open as the Inbox hid would hold the mode with the keyboard back in the terminal.
    /** @type {any} */ (this).fs.hold = () => (this.napMenu && this.napKeys.is_focused())
      || (this.plannotatorMenu && this.plannotatorKeys?.is_focused())
      || (this.scopeOpen && (this.filterFocus?.is_focused() || this.searching || this.titleFocused || this.rangeFocused))
      || this.inlineFocused;
    // Each agent's last state, when we saw it set going or come back (ms; 0: before we were watching), the turns
    // it had ended then, and for one that just stopped, when its run started.
    this.changed = readLocal("changes", {});
    this.open = localStorage.getItem("settled.open") === "true";
    this.workOpen = localStorage.getItem("working.open") === "true";
    this.workTopOpen = localStorage.getItem("working.topOpen") !== "false";
    this.napOpen = localStorage.getItem("snoozed.open") === "true";
    // Cards whose Automation is folded; open by default, as it's there only while something runs.
    this.foldedAutomation = readLocal("automation.folded", {});
    this.foldedGroups = readLocal("groups.folded", {});
    // Project cards folded to one row; open by default.
    this.foldedCards = readLocal("cards.folded", {});
    // Other cards whose sub-agents are folded away; open by default, as the Agents list's.
    this.foldedSubs = readLocal("subs.folded", {});
    // The card whose snooze menu is open, and the row its keys are on.
    this.napMenu = null;
    this.napAt = -1;
    this.napKeys = cx.focus_handle();
    this.plannotatorMenu = null;
    this.plannotatorAt = -1;
    this.plannotatorKeys = cx.focus_handle();
    this.navHandle = cx.focus_handle();
    this.navItems = [];
    this.navKeyboard = false;
    this.navInView = null;
    initSidebarNav(this, cx, {
      visible: () => inboxLayoutVisible(),
      mode: "inbox",
      targetId: () => {
        const hit = this.navInView && this.navItems?.find((x) => x.id === `card-${this.navInView}` || x.id === `slim-${this.navInView}`);
        return hit?.id ?? this.navItems?.[0]?.id ?? null;
      },
    });
    this.limit = FIRST;
    // Labels written but not back from the core yet: label → address → value ("" = removed).
    this.pending = { settled: {}, snoozed: {} };
    this.unsettledBefore = { ...(shared(KEY.unsettled) ?? {}) };
    // Labels with writes under way, by `key address`: how many, and whether the label can't yet be taken at its word.
    this.writing = {};
    // Writes that failed, and when.
    this.refused = {};
    this.hovered = null;
    // Each row's drawn height (logical px, by `kind:address`), for where rows sit when the list moves.
    this.rowH = {};
    // Multi-facet filter state: persisted facets live in localStorage; Title query lives in memory.
    this.scope = readLocal("scope", []);
    this.machine = normalizeMachines(readLocal("machine", []));
    this.notSeen = localStorage.getItem("filter.notSeen") === "true";
    this.leadsOnly = localStorage.getItem("filter.leads") === "true";
    this.hideChief = localStorage.getItem("filter.chief") === "true";
    this.projectsOnly = localStorage.getItem("filter.projects") === "true";
    ({ crew: this.crew, crewKind: this.crewKind } = readLocal("filter.crew", { crew: null, crewKind: null }));
    this.grouping = normalizeGrouping(localStorage.getItem("filter.grouping"), "none");
    this.ordering = normalizeOrdering(localStorage.getItem("filter.ordering"), "priority");
    this.updated = localStorage.getItem("filter.updated") || null;
    this.customRange = readLocal("filter.range", null);
    if (this.updated === "custom" && !this.customRange) this.updated = null;
    this.agentFilter = readLocal("filter.agents", []);
    this.titleFilter = "";
    this.scopeOpen = false;
    this.scopeAt = -1;
    this.scopeKeys = false;
    this.subMenu = null;
    this.subAt = -1;
    this.subKeys = false;
    this.subState = {};
    this.customOpen = false;
    this.customError = null;
    this.titleFocused = false;
    this.searching = false;
    this.rangeFocused = false;
    this.titleInput = InputState.new({ placeholder: "Search title, branch, space..." });
    this.titleInput.on("focus", (_e, cx) => { this.titleFocused = true; cx.notify(); });
    this.titleInput.on("blur", (_e, cx) => { this.titleFocused = false; cx.notify(); });
    this.titleInput.on("change", (_e, cx) => {
      this.titleFilter = this.titleInput.value().trim();
      this.limit = FIRST;
      cx.notify();
    });
    this.titleInput.on("submit", (_e, cx) => {
      this.filterHandledSubmitAt = Date.now();
      const item = this.scopeAt >= 0 ? this.matches(cx)[this.scopeAt] : null;
      if (item?.kind === "submenu") {
        this.subMenu = item.value;
        this.subAt = 0;
        this.subKeys = true;
        this.filterFocus?.focus();
        cx.notify();
      } else if (item) {
        activateFilterItem(this, item, cx);
      }
    });
    this.search = InputState.new({ placeholder: "Find a project" });
    this.search.on("change", (_e, cx) => { this.scopeAt = -1; cx.notify(); });
    this.search.on("submit", (_e, cx) => {
      const items = this.matches(cx);
      const item = this.scopeAt >= 0 ? items[this.scopeAt] : items.find((x) => x.kind === "project");
      if (item) activateFilterItem(this, item, cx);
    });
    // An input can't be asked whether it has the keyboard.
    this.search.on("focus", () => { this.searching = true; });
    this.search.on("blur", () => { this.searching = false; });
    const rangeField = () => {
      const input = InputState.new({ placeholder: "YYYY-MM-DD" });
      input.on("focus", () => { this.rangeFocused = true; });
      input.on("blur", () => { this.rangeFocused = false; });
      input.on("change", (_e, cx) => { if (this.customError) { this.customError = null; cx.notify(); } });
      input.on("submit", (_e, cx) => applyCustomRange(this, cx));
      return input;
    };
    this.rangeFrom = rangeField();
    this.rangeTo = rangeField();
    this.refreshKnownAgents(cx);
    this.inline = { query: "", at: null };
    this.inlineFocused = false;
    this.inlineInput = InputState.new({ placeholder: "Search" });
    this.inlineInput.on("focus", (_e, cx) => { this.inlineFocused = true; cx.notify(); });
    this.inlineInput.on("blur", (_e, cx) => { this.inlineFocused = false; cx.notify(); });
    this.inlineInput.on("change", (_e, cx) => this.changeInline(cx));
    this.inlineInput.on("submit", (_e, cx) => this.submitInline(cx));
    cx.bind_keys([...SEARCH_KEYS, ...NAV_TAB]);
    // Takes the keyboard while a row is lifted, so Esc can put it back.
    this.keys = cx.focus_handle();
    // A check keeps no timers or command loop: one left running would never settle (herdr-app check).
    if (checking()) return;
    // A Working time is drawn again once it reads differently (`clockAt`, list-view.js).
    // Render says when again each time, so a list hidden meanwhile draws nothing.
    this.clockTimer = cx.timer.every(1000, (cx) => {
      if (window()?.visible === false) return;
      const parts = sidebarParts(layout()), inboxMode = parts.stack?.active !== "lists";
      if (this.clockAt <= Date.now() && inboxVisible(parts)) {
        // render() runs compute() + publishRows() once; avoid computing twice on every working tick.
        this.clockAt = Infinity;
        cx.notify();
        return;
      }
      if (props()?.home) {
        // In view, a change in what Herdr reports redraws it and render publishes; hidden, nothing does, so the tick does.
        if (inboxMode && !inboxVisible(parts)) this.compute(cx, true, parts);
        else if (inboxMode) return;
        else this.agentOrder = null;
      }
    });
    // The cards' times (5m, 2h) move on by the minute, as T3's do.
    this.minuteTimer = cx.timer.every(60000, (cx) => {
      if (window()?.visible !== false && inboxVisible()) cx.notify();
    });
    this.plannotatorWatch = cx.timer.every(30000, (cx) => {
      if (!inboxVisible()) return;
      this.plannotator?.tick(cx);
      this.sessionTitles?.tick(cx);
    });
    this.reminders.tick(cx);
    this.remindersWatch = cx.timer.every(REMINDERS_FRESH, (cx) => {
      if (window()?.visible !== false && inboxVisible()) { this.reminders.tick(cx); this.roster.tick(cx); }
    });
    // `t3-inbox.settle`: the settle key standalone (keys.json); the layout binds `t3-tabs.settle`, which the tab bar handles even when hidden.
    // `t3-inbox.custom-snooze:<address>:<wake ms>`: the Custom dialog, a copy of this mod with no loop of its own.
    // `t3-inbox.undo`: the undo notice's Undo, when the sidebar footer (t3-chrome) shows it.
    const ui = uiSurface({ mod: "t3-inbox", read: (cx) => this.uiRead(cx) });
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (ui(command, cx)) continue;
        if (command === "settle") this.settleKey(cx);
        else if (command.startsWith("custom-snooze:")) this.customSnooze(command.slice("custom-snooze:".length), cx);
        else if (command === "undo") await this.undo(cx);
        else if (command === "filter") {
          if (hasBrand(layout())) { setShared("t3.filterToggle", Date.now()); continue; }
          this.scopeOpen = !this.scopeOpen;
          if (this.subState) subLeft(this.subState);
          this.subState = {};
          if (this.scopeOpen) {
            this.scopeAt = -1;
            this.scopeKeys = false;
            this.subMenu = null;
            this.subAt = -1;
            this.subKeys = false;
            this.titleInput.set_value(this.titleFilter ?? "");
            this.search.set_value("");
            this.refreshKnownAgents(cx);
            const focusSearch = () => { if (this.scopeOpen && !this.titleFocused) (this.titleInput ?? this.filterFocus)?.focus(); };
            focusSearch();
            cx.timer.after(50, focusSearch);
          } else {
            this.subMenu = null;
            this.subAt = -1;
            this.subKeys = false;
            this.customOpen = false;
            this.customError = null;
            this.rangeFocused = false;
            this.titleFocused = false;
            this.searching = false;
          }
        }
        // pane.go onto this list (mod.json's "focusable"): the keyboard starts at Search.
        else if (command === "focus") {
          const previous = /** @type {any} */ (this).fs.last;
          enter(this, cx, "inbox-search");
          if (this.inline.query || !previous || previous === "inbox-search") this.inlineInput.focus();
        }
        cx.notify();
      }
    });
  }

  refreshKnownAgents(cx) {
    if (checking() || typeof knownAgents !== "function" || this.knownAgentsLoading || Date.now() - this.knownAgentsAt < 60000) return;
    this.knownAgentsLoading = true;
    cx.spawn(async (cx) => {
      try {
        const list = await knownAgents().catch(() => null);
        if (Array.isArray(list)) {
          this.knownAgents = list;
          this.knownAgentsAt = Date.now();
          cx.notify();
        }
      } finally {
        this.knownAgentsLoading = false;
      }
    });
  }

  /** The Inbox for herdr-ctl (ui-surface.js): the filter, where it is this mod's own, and the cards as listed. */
  uiRead(cx) {
    const model = this.compute(cx, false), titles = new Map(model.entries.map((x) => [x.address, x]));
    const busy = this.scopeOpen ? "the filter is open" : undefined;
    const filter = model.sharedFilter ? [] : [
      { key: "title", role: "textbox", label: "Search titles", value: this.titleFilter ?? "", busy, fill: (text) => { this.titleInput.set_value(text); this.titleFilter = text; } },
      ...filterElements(withFixedSwitches((filters) => inboxFilterItems(this, { ...model, filters }), model.filters), (item, cx) => activateFilterItem(this, item, cx)).map((el) => ({ ...el, busy })),
    ];
    const cards = [...new Map([...(model.chief ? [model.chief] : []), ...model.pinned, ...model.busyRows, ...model.visibleOut, ...model.napRows, ...model.rows].map((a) => [a.address, a])).values()];
    return { needs: model.sharedFilter ? ["t3-chrome"] : [], info: `${cards.length} of ${model.entries.length} listed`, elements: [...filter, ...cards.map((a) => ({
      key: `card:${a.address}`, role: "row", label: a === model.chief ? model.chiefFace.title : titles.get(a.address)?.title ?? model.nameOf(a), value: model.state(a), detail: a.space_name || undefined }))] };
  }

  matches(cx) { return inboxFilterItems(this, this.compute(cx, false)); }

  clearFilters(cx) {
    if (hasBrand(layout())) { clearListsFilter(); this.limit = FIRST; cx.notify(); return; }
    clearAllFilters(this, cx);
  }

  cancelReveal() {
    this.revealTimer?.cancel();
    this.revealTimer = null;
    this.reveal = null;
  }

  // A route reveal follows the viewed row. A search reveal follows one result for that exact query.
  requestReveal(address, cx, query = "") {
    this.cancelReveal();
    if (!address || !(query ? this.searchScroll : this.listScroll)) return;
    const request = this.reveal = { address, query, ready: false };
    // The next draw resolves the latest destination against its actual children.
    this.revealTimer = cx.timer.after(0, (cx) => {
      if (this.reveal !== request) return;
      this.revealTimer = null;
      if (!revealVisible()) { this.cancelReveal(); return; }
      request.ready = true;
      cx.notify();
    });
  }

  revealDrawn(inView, indices, searchQuery = "") {
    const request = this.reveal;
    if (!request) return;
    const { address, query, ready } = request;
    if (query ? query !== searchQuery : searchQuery || address !== inView || this.hovered === address) { this.cancelReveal(); return; }
    if (!ready) return;
    const index = indices.get(address);
    this.cancelReveal();
    // This only queues the index; Herdr consumes it with the layout we just described.
    if (index !== undefined) (query ? this.searchScroll : this.listScroll).scroll_to_item(index);
  }

  pick(s, shift, cx) { pickInboxSpace(this, s, shift, cx); }

  clearInline(cx, restore = false) {
    if (!this.inline.query) return;
    this.inline = { query: "", at: null };
    this.inlineInput.set_value("");
    if (this.hot === "inbox-search-clear") this.hot = null;
    if (this.reveal?.query) this.cancelReveal();
    if (restore) this.inlineInput.focus();
    cx.notify();
  }

  changeInline(cx) {
    const query = this.inlineInput.value().trim();
    if (query === this.inline.query) return;
    this.inline = { query, at: null };
    this.napMenu = null;
    this.plannotatorMenu = null;
    if (query && this.reveal && !this.reveal.query) this.searchRoute = this.reveal.address;
    this.cancelReveal();
    cx.notify();
  }

  inlineIndex(results) { return Math.max(0, results.findIndex(({ a }) => a.address === this.inline.at)); }

  inlineStep(key, cx) {
    const { query } = this.inline;
    if (!query) return;
    const results = inboxSearchResults(this.compute(cx, false), query);
    const to = step({ key }, this.inlineIndex(results), results.length);
    if (to < 0) return;
    this.highlightInline(results[to].a.address, cx, true);
  }

  highlightInline(address, cx, reveal = false) {
    if (!this.inline.query || (!reveal && this.inline.at === address)) return;
    this.inline.at = address;
    if (reveal && revealVisible()) this.requestReveal(address, cx, this.inline.query);
    else if (this.reveal?.query) this.cancelReveal();
    cx.notify();
  }

  submitInline(cx, address = null) {
    const { query } = this.inline;
    if (!query) return;
    const base = this.compute(cx, false), results = inboxSearchResults(base, query);
    const result = address ? results.find(({ a }) => a.address === address) : results[this.inlineIndex(results)];
    if (!result) return;
    this.searchRoute = null;
    this.clearInline(cx);
    inboxActions(this, base).go(result.a);
  }

  // Tab in the list: from a stop, the next one. From the cursor, its row becomes the stop, and the walk goes on once that's drawn.
  navTab(by, cx) {
    const go = () => { if (by > 0) globalThis.window.focus_next(); else globalThis.window.focus_prev(); };
    if (!this.navHandle.is_focused()) return go();
    const self = /** @type {any} */ (this);
    this.navKeyboard = false;
    self.fs.last = null;
    enter(this, cx, self.navId ?? this.navItems[0]?.id ?? "inbox-search");
    cx.timer.after(TAB_DRAWN, go);
  }

  settleKey(cx) {
    inboxActions(this, this.compute(cx)).settleInView(cx);
  }

  customSnooze(answer, cx) {
    inboxActions(this, this.compute(cx)).customSnooze(answer, cx);
  }

  track(list, all, now, cx) {
    const { changes, waits, dirty } = trackInboxRows(this.changed, list, all, now);
    for (const ms of waits) cx.timer.after(ms, (cx) => cx.notify());
    if (!dirty) return;
    // The row fields and handlers read this object live.
    for (const key of Object.keys(this.changed)) if (!(key in changes)) delete this.changed[key];
    Object.assign(this.changed, changes);
    localStorage.setItem("changes", JSON.stringify(this.changed));
  }

  // Shown at once; the label comes back from the core a moment later.
  setLabel(key, addr, value, cx, failed = null) {
    this.pending[key][addr] = value;
    const slot = `${key} ${addr}`, w = this.writing[slot] ?? (this.writing[slot] = { out: 0, unsure: false });
    // Overlapping writes can land either way round: keep the last intent until all have answered, then say it again.
    w.unsure = w.unsure || w.out > 0;
    w.out++;
    cx.spawn(async (cx) => {
      const written = await writeLabel(addr, key, value);
      if (--w.out === 0) delete this.writing[slot];
      if (!written) {
        if (this.pending[key][addr] === value) delete this.pending[key][addr];
        failed?.();
        this.refused[`${key} ${addr} ${value}`] = Date.now();
      }
      if (w.out === 0 && w.unsure && this.pending[key][addr] !== undefined) this.setLabel(key, addr, this.pending[key][addr], cx);
      cx.notify();
    });
  }

  // For what render asks for on every draw until the label changes: unchecked, a failing write would be retried and
  // reported on every draw.
  setLabelDue(key, addr, value, cx) {
    const write = `${key} ${addr} ${value}`;
    if (Date.now() - (this.refused[write] ?? -Infinity) < RETRY) return;
    delete this.refused[write];
    this.setLabel(key, addr, value, cx);
  }

  get notice() { return shared(KEY.notice); }
  remember(action, count, undo, cx) { return rememberNotice(action, count, undo, cx); }
  forget(cx) { forgetNotice(cx); }
  undo(cx) { return undoNotice(cx); }

  compute(cx, publish = true, parts = sidebarParts(layout())) {
    const now = Date.now();
    const runs = agents(), all = terminals(), ps = panes(), sp = spaces(), f = focused();
    // `pane:<id>` is a mod card's address, in t3-inbox.rows too. Docked alone, keep the original one-card-per-agentless-tab rule.
    // Home's mod is no one's work, whatever it reports (docs/adr/0005).
    const homeSpace = shared(KEY.home), withHome = props()?.home, modPanes = new Map();
    for (const p of ps) if (p.mod) { const xs = modPanes.get(p.tab); if (xs) xs.push(p); else modPanes.set(p.tab, [p]); }
    // Crew without a pane isn't in agents(), but the Crew filter lists it, and its Lead may be gone.
    const peeks = crewAgents(runs, all).filter((a) => a.peek);
    const every = [...runs, ...peeks, ...sp.filter((s) => s.id !== homeSpace).flatMap((s) => s.tabs.flatMap((c) => {
      const cards = (modPanes.get(c.id) ?? []).filter((x) => programOf(x)?.inbox);
      return (withHome ? cards : runs.some(a => a.tab === c.id) ? [] : cards.slice(0, 1)).map(p => ({ ...p,
        address: `pane:${p.pane}`, status: modStatus(p) ?? "idle", focused: p.pane === f?.pane,
        space: s.id, space_name: s.name, program: { name: p.title, ...programOf(p) } }));
    }))];
    const sharedFilter = hasBrand(parts.rail);
    // Crew tucked under a card lights that card, as a sub-agent without one does.
    const cardsOf = new Set(every.map((a) => a.address)), crewShown = (sharedFilter ? readListsFilter().crew : this.crew) === "only";
    const pinnedNow = new Set(prunePins(all));
    const tucked = (a, blocked) => !(/** @type {any} */ (a).mod) && !pinnedNow.has(a.address) && crewTucked(all, cardsOf, a.address, blocked);
    const inView = inboxInView(crewShown ? every : every.filter((a) => !tucked(a, true)), all, f);
    // As T3's route reveal: an agent brought into view from elsewhere (a key, the picker, its pane) that the space
    // filter hides widens the filter to every space, kept. Not on the first draw, and a filter you pick isn't undone.
    // Only while the Inbox is the mode (or docked alone): moving about in Lists isn't bringing a card into view.
    const sidebar = parts, { stack } = sidebar, inboxMode = !stack || stack.active === "inbox", active = window()?.active;
    const routeChanged = this.inView !== undefined && inView !== this.inView;
    const searching = Boolean(this.inline.query), visible = revealVisible(sidebar, active);
    // As in T3, a route reached while search replaces the list waits until the normal rows return.
    if (searching && routeChanged) this.searchRoute = visible ? inView : null;
    const normalRoute = !searching && (routeChanged || (this.searchRoute && this.searchRoute === inView));
    if (!searching || !visible) this.searchRoute = null;
    const spMachine = new Map(sp.map((s) => [s.id, s.machine ?? ""]));
    const machineOfEntry = (a) => (/** @type {any} */ (a).mod ? spMachine.get(a.space) ?? "" : machineOf(a.address));
    const reportedMachines = machines();
    const known = machineChoices(reportedMachines, every.filter((a) => !(/** @type {any} */ (a).mod)));
    if (!visible) this.cancelReveal();
    else if (normalRoute) this.requestReveal(inView === this.hovered ? null : inView, cx);
    this.inView = inView;
    const term = terminalByAddress(all);
    // The key reports an explicit return; a label cleared by Undo, even in another window, keeps its place.
    const unsettled = shared(KEY.unsettled) ?? {};
    const returned = new Set(all.filter((k) => unsettled[k.address] !== undefined && unsettled[k.address] !== this.unsettledBefore[k.address]
      && !k.labels?.settled && this.pending.settled[k.address] === undefined).map((k) => k.address));
    for (const addr of returned) this.unsettledBefore[addr] = unsettled[addr];
    for (const [key, of] of Object.entries(this.pending)) {
      for (const [k, v] of Object.entries(of)) if (!term.has(k) || (!this.writing[`${key} ${k}`]?.unsure && (term.get(k).labels?.[key] ?? "") === v)) delete of[k];
    }
    const facts = inboxFacts(term, ps, sp);
    const fields = inboxFields({ every, all, term, pending: this.pending, changed: this.changed, now, inView });
    const { viewing, settledAt, kids, state, running, napUntil, hidden, woke, since, working, begun } = fields;
    // New work brings a settled agent back (tree.js). Hidden ones too.
    for (const a of every) {
      const label = this.pending.settled[a.address] ?? term.get(a.address)?.labels?.settled;
      if (label && !stillSettled({ labels: { settled: label }, turn: term.get(a.address)?.turn }, ownStatus(a.status, a.address, all), kids.get(a.address))) this.setLabelDue("settled", a.address, "", cx);
    }
    // Pins are shared across Inbox and Agents; pruning here covers default Inbox mode and standalone herdr-t3-inbox too.
    const pins = [...pinnedNow];
    const wake = (a, cx) => this.setLabel("snoozed", a.address, "", cx);
    // A snooze ends on a failure in its tree (a program's error doesn't stay said), a new turn in view (the person gave
    // it work), or, with the Inbox selected (docs/adr/0002), being looked at once it has woken. In the layout, t3-tabs handles
    // failure and new-turn clearing (ADR 0002 & 0003); here only woke-on-view runs, and standalone keeps all three.
    const failed = (a) => term.get(a.address)?.status === "error" || descendants(all, a.address).some((k) => k.status === "error");
    for (const a of every) {
      const until = napUntil(a);
      if (!until) continue;
      const wokeNow = inboxMode && active && viewing(a) && until <= now;
      const turned = !withHome && active && viewing(a) && running(a) && ["idle", "done"].includes(this.changed[a.address]?.s);
      if (wokeNow || (!withHome && (failed(a) || turned))) this.setLabelDue("snoozed", a.address, "", cx);
    }
    const tabs = new Map(sp.flatMap((s) => s.tabs.map((c) => [c.id, c])));
    this.track(every.map((a) => ({
      address: a.address, s: state(a) === "blocked" ? "blocked" : running(a) ? "working"
        : state(a) === "done" && kids.get(a.address).includes("working") ? "done" : "idle",
      turn: term.get(a.address)?.turn ?? 0, excluded: pins.includes(a.address) || Boolean(settledAt(a)) || hidden(a), returned: returned.has(a.address),
      // A mod pane first seen is one just opened.
      first: /** @type {any} */ (a).mod ? now : 0,
      // Its own word's change: with a sub-agent speaking for it, the tab's time needn't be about that.
      // shortcut: a tab's time is its latest agent's, so two agents changing in one hidden tab both read the later; fine until agents() gives each its own.
      changed: state(a) === ownStatus(a.status, a.address, all) ? tabs.get(a.tab)?.changed_at : null,
    })), all, now, cx);
    const nameOf = namer({ terminals: all, spaces: sp, agents: every, panes: ps });
    const { chief, rest: entries } = splitChief(every.map((a) => {
      const fact = facts(a);
      const program = entryProgram(a);
      const st = state(a);
      const ownSt = ownStatus(a.status, a.address, all);
      const sAt = settledAt(a);
      const baseSince = since(a);
      const tabChanged = tabs.get(a.tab)?.changed_at || 0;
      const created = term.get(a.address)?.created_ms || 0;
      const activityAt = working(a)
        ? Math.max(baseSince, begun(a), tabChanged, created) || now
        : (baseSince || tabChanged || sAt?.[0] || created || 0);
      return {
        a, address: a.address, title: nameOf(a), branch: fact.branch,
        settledAt: sAt, hidden: hidden(a), working: working(a), viewing: viewing(a),
        since: baseSince, activityAt, begun: begun(a), napUntil: napUntil(a),
        blocked: st === "blocked",
        statusBucket: st === "blocked" ? "blocked" : (st === "done" || woke(a)) ? "done" : "idle",
        notSeen: st === "blocked" || ownSt === "done" || woke(a),
        machine: machineOfEntry(a),
        program, programKey: program.key,
        ...projectLabels(term.get(a.address)),
        ...crewLabels(a.mod ? null : term.get(a.address)),
        crewTucked: tucked(a, st === "blocked"),
        chief: a.mod ? null : chiefLabels(term.get(a.address)),
      };
    }));
    const currentScope = (raw) => raw.filter((id) => id.startsWith(PROJECT_KEY_PREFIX) || sp.some((s) => s.id === id));
    const projectOf = projectFacts(entries.map((x) => ({ ...x, space: x.a.space })));
    const currentFilters = () => {
      if (sharedFilter) {
        const sf = readListsFilter();
        return {
          machine: activeMachines(sf.machine, known),
          scope: currentScope(sf.scope),
          titleQuery: sf.titleQuery,
          notSeen: sf.notSeen,
          leadsOnly: sf.leadsOnly,
          projectsOnly: sf.projectsOnly,
          hideChief: sf.hideChief,
          crew: sf.crew,
          crewKind: sf.crewKind,
          ...projectOf,
          updated: sf.updated,
          customRange: sf.customRange,
          agentFilter: sf.agentFilter,
          grouping: effectiveGrouping(sf.grouping ?? "none", known, "none"),
          ordering: sf.ordering,
        };
      }
      return {
        machine: activeMachines(this.machine, known),
        scope: currentScope(this.scope),
        titleQuery: this.titleFilter,
        notSeen: this.notSeen,
        leadsOnly: this.leadsOnly,
        projectsOnly: this.projectsOnly,
        hideChief: this.hideChief,
        crew: this.crew,
        crewKind: this.crewKind,
        ...projectOf,
        updated: this.updated,
        customRange: this.customRange,
        agentFilter: this.agentFilter,
        grouping: effectiveGrouping(this.grouping, known, "none"),
        ordering: this.ordering,
      };
    };
    // Route reveal: an external jump to a filtered-out agent widens whichever filter(s) hid it.
    if (inboxMode && normalRoute && inView && hasActiveFilters(currentFilters())) {
      const target = entries.find((x) => x.address === inView);
      const cur = currentFilters();
      if (cur.hideChief && chief && inView === chief.address) {
        if (sharedFilter) writeListsFilter({ hideChief: false });
        else { this.hideChief = false; localStorage.setItem("filter.chief", "false"); }
      }
      if (target && !matchesFilters(target, cur, now)) {
        /** @type {any} */ const patch = {};
        if (cur.scope.length && !inScope(target.a.space, target.projectSlug, cur.scope, cur.spaceSlugs)) {
          if (sharedFilter) patch.scope = [];
          else { this.scope = []; localStorage.setItem("scope", "[]"); }
          this.limit = FIRST;
        }
        if (cur.machine.length && !cur.machine.includes(target.machine)) {
          if (sharedFilter) patch.machine = [];
          else { this.machine = []; localStorage.setItem("machine", "[]"); }
          this.limit = FIRST;
        }
        if (cur.titleQuery) {
          const q = cur.titleQuery.normalize("NFC").toLowerCase().trim().replace(/\s+/gu, " ");
          if (matchQuality(target.title, q, true) === 0 && matchQuality(target.branch, q, false) === 0 && matchQuality(target.a?.space_name ?? "", q, false) === 0) {
            if (sharedFilter) patch.titleQuery = "";
            else { this.titleFilter = ""; this.titleInput?.set_value(""); }
            this.limit = FIRST;
          }
        }
        if (cur.notSeen && !target.notSeen) {
          if (sharedFilter) patch.notSeen = false;
          else { this.notSeen = false; localStorage.setItem("filter.notSeen", "false"); }
          this.limit = FIRST;
        }
        if (cur.leadsOnly && !target.lead) {
          if (sharedFilter) patch.leadsOnly = false;
          else { this.leadsOnly = false; localStorage.setItem("filter.leads", "false"); }
          this.limit = FIRST;
        }
        if (cur.projectsOnly && !target.projectSlug) {
          if (sharedFilter) patch.projectsOnly = false;
          else { this.projectsOnly = false; localStorage.setItem("filter.projects", "false"); }
          this.limit = FIRST;
        }
        if (!matchesCrew(target, cur)) {
          if (sharedFilter) { patch.crew = null; patch.crewKind = null; }
          else { this.crew = this.crewKind = null; localStorage.setItem("filter.crew", "null"); }
          this.limit = FIRST;
        }
        if (cur.updated && !matchesUpdated(target.activityAt, cur.updated, cur.customRange, now)) {
          if (sharedFilter) { patch.updated = null; patch.customRange = null; }
          else { this.updated = null; localStorage.setItem("filter.updated", ""); }
          this.limit = FIRST;
        }
        if (cur.agentFilter.length && !cur.agentFilter.includes(target.programKey)) {
          if (sharedFilter) patch.agentFilter = [];
          else { this.agentFilter = []; localStorage.setItem("filter.agents", "[]"); }
          this.limit = FIRST;
        }
        if (sharedFilter && Object.keys(patch).length > 0) writeListsFilter(patch);
      }
    }
    const filters = currentFilters();
    // Live crew, for the filter's rows.
    const crew = crewRuns(runs, all);
    const { scope, machine } = filters;
    const workingTop = t3Settings().workingPosition === "top";
    const workExpanded = workingTop ? this.workTopOpen : this.workOpen;
    const sections = inboxSections(entries, {
      scope, machine, pins, workOpen: workExpanded, napOpen: this.napOpen, open: this.open, limit: this.limit,
      filter: (x) => matchesFilters(x, filters, now),
      ordering: filters.ordering,
      grouping: filters.grouping,
      now,
      known,
    });
    const { pinned, out, busyRows, napRows, rows, next } = sections;
    const chiefRow = filters.hideChief ? null : chief?.a ?? null;
    // A menu whose card went (snoozed, gone) or now needs the person closes, as T3's.
    if (this.napMenu && ![...pinned, ...out, ...busyRows].some((a) => a.address === this.napMenu && state(a) !== "blocked")) this.napMenu = null;
    if (this.plannotatorMenu && ![...(chiefRow ? [chiefRow] : []), ...pinned, ...out, ...busyRows, ...napRows, ...rows].some((a) => a.address === this.plannotatorMenu)) this.plannotatorMenu = null;
    // Back on time: the next wake redraws (the minute tick would be up to a minute late).
    if (next !== this.nextWake) {
      this.wakeTimer?.cancel();
      this.nextWake = next;
      this.wakeTimer = next < Infinity ? cx.timer.after(Math.min(next - now, DAY), (cx) => { this.nextWake = null; cx.notify(); }) : null;
    }
    const visibleOut = (sections.outGroups ?? [{ headless: true, members: out }])
      .flatMap((g) => (g.headless || !this.foldedGroups?.[g.id] ? g.members : g.members.filter(viewing)));
    const orderedCards = [
      ...(chiefRow ? [chiefRow] : []),
      ...(workingTop ? [...pinned, ...busyRows, ...visibleOut] : [...pinned, ...visibleOut, ...busyRows]),
    ];
    const reminders = remindersByCard(this.reminders?.list() ?? [], entries, new Set(orderedCards.map((a) => a.address)));
    const idle = orderedCards.filter((a) => !working(a) && !a.mod && !settledAt(a) && !a.peek && (state(a) === "idle" || state(a) === "done")).map((a) => a.address);
    if (publish) this.publishRows(inboxMode, orderedCards, [...napRows, ...rows], inView, idle);
    return { now, all, ps, sp, f, every, nameOf, entries, crew, sinceOf: sinceSeen(this.stateSeen, all, runs, now), chief: chiefRow, chiefFace: chiefFace(chief?.chief.title, t3Settings()), filters, sharedFilter, reportedMachines, inView, inboxMode, scope, machine, known, term, pins, wake, facts, ...fields, ...sections, visibleOut, workingTop, workExpanded, idle, reminders };
  }

  // `cards` lead the rows, and say how many: the tab bar's Settle goes on to the next of them (t3.settings).
  publishRows(inboxMode, cards, rest, view, idle = []) {
    if (!inboxMode) { this.agentOrder = null; return; }
    // Crew without a pane has nowhere for the next-agent keys to go.
    cards = cards.filter((a) => !a.peek);
    const visible = [...cards, ...rest.filter((a) => !a.peek)];
    const drawn = { order: visible.map((a) => a.address), idle, view, cards: cards.length };
    if (JSON.stringify(drawn) !== JSON.stringify(shared(KEY.inboxRows) ?? null)) setShared(KEY.inboxRows, drawn);
    const order = visible.filter((a) => !a.mod).map((a) => a.address);
    if (JSON.stringify(order) !== this.agentOrder || shared(KEY.agentOrder) !== "inbox") {
      this.agentOrder = JSON.stringify(order);
      setAgentOrder(order);
      if (shared(KEY.agentOrder) !== "inbox") setShared(KEY.agentOrder, "inbox");
    }
  }

  render(cx) {
    if (props()?.customSnooze) return customView(this);
    const t = theme(), zoom = Number(settings()?.zoom) || 1;
    const model = this.compute(cx, false), { pinned, out, visibleOut = out, busyRows, napRows, inView, inboxMode } = model;
    const tree = v_flex().id("t3-inbox-root").relative().size_full().min_h(0).bg(t.chrome).text_size(14)
      .on_size_change((size) => { this.height = size.height / zoom; this.width = size.width / zoom; });
    const cards = [
      ...(model.chief ? [model.chief] : []),
      ...(model.workingTop ? [...pinned, ...busyRows, ...visibleOut] : [...pinned, ...visibleOut, ...busyRows]),
    ];
    let drawn = new Set();
    let hasSub = (_id) => false;
    const { query } = this.inline;
    const sessionTitles = this.sessionTitles?.frame(model.all, model.sp, model.every.filter((a) => !a.peek));
    if (query) {
      // No cards request checkout data while the compact results are drawn.
      this.worktrees.frame().flush(cx);
      this.plannotator?.frame().flush(cx);
      sessionTitles?.flush(cx);
      this.publishRows(inboxMode, cards, [...napRows, ...model.rows], inView, model.idle);
      const results = inboxSearchResults(model, query);
      const at = results[this.inlineIndex(results)]?.a.address ?? null;
      if (at !== this.inline.at) {
        this.inline.at = at;
        if (revealVisible()) this.requestReveal(at, cx, query);
      }
      const { top, list } = searchList(this, t, model, results);
      tree.child(top).when(Boolean(model.chief), (el) => el.child(chiefSlot(this, t, model))).child(list);
    } else {
      const actions = inboxActions(this, model), drag = inboxDrag(this, t, model, actions);
      this.publishRows(inboxMode, cards, [...napRows, ...drag.rows], inView, model.idle);
      drawn = new Set([...cards, ...napRows, ...drag.rows].map((a) => a.address));
      const rows = inboxRowView(this, t, model, actions, drag);
      hasSub = rows.hasSub;
      const { top, list } = inboxList(this, t, model, drag, rows, cx);
      // The Chief's card is the first stop, above the list's (list-view.js), as it's drawn above them.
      if (model.chief) this.navItems = [{ id: `card-${model.chief.address}`, ...rows.navCard?.(model.chief), activate: (cx) => { leaveSidebar(this, cx); rows.go?.(model.chief); } }, ...this.navItems];
      this.navInView = inView;
      const navWrap = v_flex().id("inbox-nav-wrap").flex_1().min_h(0)
        .track_focus(this.navHandle).tab_stop(false).key_context("InboxNav")
        .on_action(NAV_TAB[0].action, (_e, cx) => this.navTab(1, cx))
        .on_action(NAV_TAB[1].action, (_e, cx) => this.navTab(-1, cx))
        .on_mouse_down("left", () => { this.navKeyboard = false; this.navHandle.focus(); })
        .on_key_down((e, cx) => {
          sidebarKeyDown(this, e, cx, {
            items: this.navItems,
            reveal: (it) => { if (it.scrollIndex != null) this.listScroll?.scroll_to_item(it.scrollIndex); },
            onSearch: () => { this.inlineInput?.focus(); },
          });
        })
        .when(Boolean(model.chief), (el) => el.child(chiefSlot(this, t, model, rows.card(model.chief, false))))
        .child(list);
      drag.root(tree).child(top).child(navWrap);
      const ghost = drag.ghost(rows);
      if (ghost) tree.child(ghost);
      rows.flushCheckouts(cx);
      rows.flushPlannotator(cx);
      rows.flushRoster(cx);
      sessionTitles?.flush(cx);
    }
    if (!checking()) {
      syncSidebarFocus(this, cx, {
        visible: inboxLayoutVisible(),
        mode: "inbox",
        targetId: () => {
          const hit = this.navItems?.find((x) => x.id === `card-${inView}` || x.id === `slim-${inView}`);
          return hit?.id ?? this.navItems?.[0]?.id ?? null;
        },
      });
    }
    // A row that left the list under the pointer (to the folded Working shelf, or filtered out) never reports the pointer
    // leaving it: forget it, or its card and Settle come back with it.
    const gone = this.hovered;
    if (this.reminderArmed && !hasSub(`reminder-${this.reminderArmed}`)) this.reminderArmed = null;
    if (gone && !drawn.has(gone) && !hasSub(gone)) {
      this.hovered = null;
      /** @type {any} */ (this).detailsWait?.cancel();
      if (this.details === gone) this.details = null;
      if (this.detailsOut === gone) this.detailsOut = null;
      if (this.hot?.startsWith(`${gone}-`)) this.hot = null;
    }
    return focusRoot(this, tree);
  }
}
