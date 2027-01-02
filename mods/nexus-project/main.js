// The space panel's Project Control Room (`nexus-project`, docs/internals/specs/project.md):
// a one-line header, then Tasks, Sessions, Crew, Context, Changelog, Config and the draggable floating Agent Inspector.
// Project memory is MEMORY.md, read and edited in Files.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Popover, InputState, Input, Editor, EditorState, TextareaState } from "gpui-base";
import { checking, spaces, panes, terminals, focused, nextCommand, exec, run, readTextFile, writeTextFile, theme, settings, home, notify, props, layout } from "herdr";
import { closeSurface, surfaceBorn } from "./panel.js";
import { uiSurface } from "./ui-surface.js";
import { watchPanelFocus } from "./panel-focus.js";
import { button } from "./button.js";
import { initProjectFocus, armFocusMode, stopsEnd, enter, focusRoot, focusStop, onStop, kbdBtn, kbdSegWrap, kbdStop, moveStop, within } from "./kbd.js";
import { alpha } from "./color.js";
import { glow, tip } from "./tip.js";
import { markdownProse } from "./prose.js";
import { FileBrowser } from "./fb/fb-view.js";
import { buildTreeFromPaths } from "./fb/fb-model.js";
import {
  LIMIT, CONFIG_KEYS, formatTokensDetail, normalizeList, normalizeShow, fallbackBudget, budgetLevel, configText, configArgs,
  linkArgs, showArgs, LIST_ARGS, cliError, parseJson, withBudget, detectProject, plannotatorProjectId, inboxUrl, boardUrl, urlOpeners,
  projectFileRoots, pickerChoices, pickChoice, overBudgetText, groupCards, relAge, columnLabel, cardBoardUrl,
  threadUrl, utf8Bytes,
} from "./model.js";
import {
  emptyRoom, crewId, classifyRoomError, normalizeRoom, normalizeResolveResult, normalizeReloadLeadResult, roomArgs, roomResolveArgs, leadReloadArgs,
  pageQueryLimit, applyFirstPage, mergeNextPage, agentRowMeta, resolveLead, isLeadAgent, isTerminalLive, isAgentLive, filterAgents, groupAgents, agentCounts,
  agentsForCard, safeHttpUrl, parsePanelLink, matchCardWorkerAgent,
  findProjectFile, projectRelPath, projectOn, roomOn, formatDuration, isCrewAgent, roleLabel, crewResult, crewResultTip, crewResultTone, crewRunArgs, crewPauseArgs, crewResumeArgs, crewSyncArgs, crewEnableArgs, crewDisableArgs, crewAddArgs, crewWithAdded, crewScheduleOn, crewIsScheduled, crewBuiltIn, roleJsonSchedules,
  normalizeReminders, reminderWhen, reminderExpiry, remindersClock, remindSnoozeArgs, remindPauseArgs, remindResumeArgs, remindCancelArgs,
} from "./room-model.js";
import {
  normalizeContextProfile, withContextProfile, contextConfigArgs,
  CHIEF_SKILL, toggleChiefCategory, isGeneratedPath, toggleSkill, toggleCategory, toggleToolPattern, toggleMcpServer, resetTargetUpdates,
  crewSettings, crewTemplateDir, toggleCrewSkills, resetCrewSkills, withRoleFields,
  isLeadContextDoc, leadWakeArgs,
  captureLeadBaseline, computeLeadPending, revertLeadUpdates, skillFileNode, harnessFileNode,
  contextCompileArgs, normalizeCompiledPrompt, compiledPromptNode, toolInfoNode, mcpInfoNode, projectFileNode,
} from "./context-model.js";
import { tipped } from "./tipped.js";
import { TEXT } from "./tokens.js";
import { blank, chip as chipOf, clearButton, count as tally, dot, field, sectionHead, sectionLabel, segmented } from "./parts.js";
import { crewBadges } from "./crew-view.js";
import { TONE, card, sectionWith } from "./settings-card.js";
import { renderChief, renderChiefHead } from "./chief-view.js";
import { ChiefState } from "./chief-state.js";
import { CHIEF_SLUG, chiefLabels } from "./lists-filter.js";
import { ScheduleState } from "./schedule-state.js";
import { LOG_KINDS, SCHEDULE_SCOPES, SCHEDULE_VIEWS } from "./schedule-model.js";
import { renderScheduleTab } from "./schedule-tab.js";
import { crewIdFrom, crewNewArgs, crewShowArgs, presetOf, roleText, scheduleOf, syncProblem, withSchedule } from "./crew-schedule.js";
import { renderChangelogTab } from "./changelog-tab.js";
import { CONTEXT_SPLIT_WIDTH, contextTargets, renderContextTab, resolveContextTarget, renderToolInfoPreview, renderMcpInfoPreview } from "./context-view.js";
import {
  STATUS_COLOR, registerRoomSnapshot, closeProjectOverlays, openAgentInspector,
  initOverlay, closeOverlayView, renderOverlay,
} from "./inspector.js";

const MOD = "mods/nexus-project";
// The tab bar, in order: its keys and the names drawn (and read by herdr-ctl).
const MAIN_TABS = [["cards", "Tasks"], ["agents", "Sessions"], ["crew", "Crew"], ["context", "Context"], ["changelog", "Changelog"]];
// The Chief's: it hands work to Leads, so it has no tasks or workers of its own.
const CHIEF_TABS = [["overview", "Overview"], ["crew", "Schedule"], ["artifacts", "Artifacts"], ["context", "Context"], ["changelog", "Changelog"]];
const WORKER_KEYS = ["workerDefaults.model", "herdr.workerMode", "herdr.defaultWorktree"];
const LOOK = 1000, FRESH = 15000, IDLE_MAX = 60000, LIST = 60000, NEXUS_WAIT = 10000, NEXUS_RELOAD_WAIT = 45000, PAGE_SIZE = 40;
const SPLIT_WIDTH = 720;
const WARN = "#d4a656", OVER = "#d46a6a", OK = "#7ca69c";

const zoom = () => Number(settings()?.zoom) || 1;
const mono = () => /** @type {string} */ (settings().font_family);
let lastWidth = 380;
const nexus = (args, on, timeout = NEXUS_WAIT) => exec("nexus", args, { on, timeout }).catch((e) => ({ code: -1, stdout: "", stderr: `Error: ${e?.message ?? e}` }));

const findNode = (node, id) => node?.id === id ? node : (node?.children ?? []).reduce((hit, c) => hit ?? findNode(c, id), null);
/** The page is in front: the panel shown with this slot active. A layout without the slot (or none) counts as shown. */
function pageShown() {
  const root = typeof layout === "function" ? layout() : null, body = findNode(root, "panel-body");
  if (!body?.children?.some((c) => c.id === "project")) return true;
  return !findNode(root, "panel")?.hidden && body.active === "project";
}
/** `fn`'s last value, recomputed only when one of its first `n` arguments changes (by ===); the rest ride along. */
function memo(fn, n) {
  let keys = null, value;
  return (...args) => {
    const next = args.slice(0, n);
    if (keys && keys.every((k, i) => k === next[i])) return value;
    keys = next; value = fn(...args);
    return value;
  };
}
/** A string that changes when the set of live terminals does; the room helpers scan the list once per agent. */
const liveKey = (liveTerms) => liveTerms.map((k) => `${k?.address ?? ""}/${k?.id ?? ""}/${k?.state ?? ""}`).join(",");

export default class Project extends View {
  init(_props, cx) {
    /** @type {string | null} */ this.overlayKind = null;
    if (props()?.overlayView) {
      initOverlay(this, cx);
      return;
    }

    this.handle = cx.focus_handle();
    /** @type {any} */ this.fs = null;
    initProjectFocus(this, cx, {
      pool: 256,
      hold: () => Boolean(
        this.handle?.is_focused?.()
        || this.browser?.listFocus?.is_focused?.()
        || this.querying
        || this.ctxFinding
        || this.editing
        || this.fileEdit
        || this.crewForm
        || this.crewSchedule
        || this.agentFilterOpen
      ),
    });
    /** @type {{ slug: string, by: string } | null} */ this.at = null;
    /** The focused terminal when it is nexus's Chief (chief-view.js). @type {any} */ this.chief = null;
    this.project = null; this.problem = ""; this.loading = false;
    this.room = emptyRoom({ available: false });
    this.roomLoaded = false; this.roomLoading = false; this.roomStaleError = "";
    this.roomLimit = PAGE_SIZE; this.roomHasMore = false; this.loadingMore = false;
    /** Set once an offset page comes back short: a page-0 refresh then never offers Load more again. */ this.roomExhausted = false;
    this.projectSeq = 0; this.loadSeq = 0; this.listSeq = 0; this.pageSeq = 0;
    this.projects = []; this.listAt = 0; this.shownAt = 0; this.machine = null;
    this.focusedTerminal = ""; this.focusedMachine = undefined; this.focusedPane = null; this.focusedCwd = "";
    this.tab = "cards";
    this.lastMainTab = "cards";
    /** @type {string | null} */ this.previewReturnTab = null;
    /** @type {string} */ this.highlightCard = "";
    this.agentFilter = { status: "all", role: "all", cardId: "" };
    this.agentFilterOpen = false;
    this.hoveredAgentId = "";
    this.resolvingTaskId = "";
    /** Wide Sessions tab: the one whose preview stands beside the list. */ this.selectedAgentId = "";
    /** @type {any} */ this.editing = null;
    /** @type {string | null} */ this.picking = null;
    /** @type {{ key: string, text: string } | null} */ this.saved = null;
    /** @type {any} */ this.fileEdit = null;
    this.rowError = {}; this.busy = new Set(); this.open = new Set(["reminders"]);
    /** The reminder the pointer is on, the one whose Cancel was pressed once, and when a drawn countdown next changes (ms). */
    this.hoveredReminder = ""; this.reminderArmed = ""; this.reminderClock = Infinity;
    /** Crew tab: the new agent being filled in, and the role whose schedule is being changed. @type {any} */ this.crewForm = null;
    /** @type {any} */ this.crewSchedule = null;
    /** The projects whose sync was asked for again while one ran. */ this.crewSyncAgain = new Set();
    this.schedule = new ScheduleState(this);
    this.chiefState = new ChiefState(this);
    /** Changelog tab: the scope it is kept to ("": all). */ this.changelogScope = "";
    this.ctxTarget = "lead";
    /** The skill categories unfolded, and narrow, whether the list of targets is. */ this.ctxOpen = new Set(); this.ctxPicking = false;
    /** The crew role shown: its files as last read. @type {any} */ this.ctxRole = null; this.ctxRoleSeq = 0;
    this.ctxSkillInput = InputState.new({ placeholder: "Find a skill" });
    this.ctxSkillInput.on("change", (_e, cx) => cx.notify());
    this.ctxSkillInput.on("focus", (_e, cx) => { this.ctxFinding = true; armFocusMode(this, cx); cx.notify(); });
    this.ctxSkillInput.on("blur", (_e, cx) => { this.ctxFinding = false; cx.notify(); });
    this.ctxSaving = false;
    this.ctxError = "";
    this.ctxCompiling = false;
    this.ctxCompileError = "";
    this.ctxCompileSeq = 0;
    this.ctxFilesLimit = 100;
    /** @type {any} */ this.externalPreviewNode = null;
    /** @type {any} */ this.leadContextBaseline = null;
    this.refreshLeadBaselineOnLoad = false;
    this.leadContextDirty = { dirty: false, items: [], hasConfigChanges: false, hasDocChanges: false, docs: [] };
    this.leadReload = { busy: false, error: "" };
    this.leadReloadSeq = 0;
    /** What the last change on this page did, and a crew role's file before it. */ this.ctxSaved = "";
    /** @type {{ id: string, text: string, made: string } | null} */ this.ctxUndo = null;
    this.hot = null; this.width = lastWidth;
    this.inbox = { base: null, ids: null };

    // Render reads these every frame; they change only with a new answer, the live terminals or the filter.
    this.roomCounts = memo((agents, _live, terms) => agentCounts(agents, terms), 2);
    this.agentGroups = memo((agents, _live, query, status, role, cardId, terms) =>
      groupAgents(filterAgents(agents, { query, status, role, cardId }, terms), terms).filter((g) => g.agents.length > 0), 6);
    this.cardGroups = memo((board) => groupCards(board).filter((g) => g.cards.length), 1);

    this.agentQueryInput = InputState.new({ placeholder: "Search sessions" });
    this.agentQueryInput.on("change", (_e, cx) => cx.notify());
    this.agentQueryInput.on("focus", (_e, cx) => { this.querying = true; armFocusMode(this, cx); cx.notify(); });
    this.agentQueryInput.on("blur", (_e, cx) => { this.querying = false; cx.notify(); });

    this.browser = new FileBrowser({
      mod: MOD,
      id: "nexus-project-fb",
      initialOpen: ["grp:core", "grp:links", "grp:artifacts"],
      placeholder: "Filter project files…",
      adapter: {
        machine: () => this.machine,
        terminal: () => this.focusedTerminal,
        terminalMachine: () => this.focusedMachine,
        pane: () => this.focusedPane,
        cwd: () => this.focusedCwd,
        homeDir: () => home(),
        localPath: async (node) => (this.machine ? null : node.path),
        canAct: (actionId, node) => {
          if (actionId === "edit") return Boolean(node?.editable && node.exists !== false && node.kind === "file" && !this.machine && !node.data?.bundle);
          // localPath brings nothing over from another machine, so these would act on this one's path.
          if (this.machine && node?.kind === "file" && (actionId === "annotate" || actionId === "open")) return false;
          return undefined;
        },
        extraActions: [
          {
            id: "edit",
            label: "Edit",
            key: "E",
            keyLabel: "E",
            icon: "pencil",
            run: (node, { cx }) => this.beginFileEdit(node, cx),
          },
        ],
        renderPreview: (node, { preview }, t, cx) => {
          if (preview.mode === "edit" && this.fileEdit?.id === node.id) {
            return this.editSheetView(t, this.fileEdit, cx);
          }
          if (node?.data?.toolInfo) {
            return renderToolInfoPreview(this, node, preview, t, terminals(), cx);
          }
          if (node?.data?.mcpInfo) {
            return renderMcpInfoPreview(this, node, preview, t, terminals(), cx);
          }
          return null;
        },
        handleKey: (e, state, cx) => {
          if (state.preview?.mode === "edit" && this.fileEdit) {
            if (e.keystroke === "cmd-s") { this.saveFileEdit(cx); return true; }
            if (e.keystroke === "escape") { this.cancelFileEdit(cx); return true; }
          }
          return false;
        },
        onClosePreview: (cx) => {
          this.stopFileEdit();
          this.externalPreviewNode = null;
          const back = this.previewReturnTab;
          this.previewReturnTab = null;
          if (back && this.tab === "context") {
            this.setTab(back, cx);
            this.handle.focus();
            cx?.notify();
          }
        },
        onEscape: () => {
          if (this.focusedPane) run("pane.focus", { pane: this.focusedPane });
          else closeSurface();
        },
      },
    }, cx);

    // Keep synthetic external previews (e.g. SKILL.md outside project tree roots) alive across setRoots/rebuildRows and key actions.
    const baseClosePreview = this.browser.closePreview.bind(this.browser);
    this.browser.closePreview = (cx) => {
      const open = this.browser.isPreviewOpen();
      baseClosePreview(cx);
      // It leaves the keyboard on its list, which the tab gone back to doesn't draw.
      if (open && this.tab !== "context" && !this.fileEdit) this.handle.focus();
    };
    // A preview that would take the place of unsaved text doesn't open; one over an untouched edit ends it.
    const baseOpenPreview = this.browser.openPreview.bind(this.browser);
    this.browser.openPreview = (nodeOrId, cx, opts) => {
      if (this.keepsEdit(typeof nodeOrId === "string" ? nodeOrId : nodeOrId?.id)) { this.externalPreviewNode = this.fileEdit.node ?? null; cx?.notify(); return; }
      baseOpenPreview(nodeOrId, cx, opts);
    };
    const basePreviewNode = this.browser.previewNode.bind(this.browser);
    this.browser.previewNode = () => {
      const hit = basePreviewNode();
      if (hit) return hit;
      if (this.externalPreviewNode && this.browser.state.preview?.id === this.externalPreviewNode.id) {
        return this.externalPreviewNode;
      }
      return null;
    };
    if (typeof this.browser.rebuildRows === "function") {
      const baseRebuildRows = this.browser.rebuildRows.bind(this.browser);
      this.browser.rebuildRows = () => {
        const ext = this.externalPreviewNode;
        const prev = ext && this.browser.state.preview?.id === ext.id ? this.browser.state.preview : null;
        baseRebuildRows();
        if (prev && !this.browser.state.preview) {
          this.browser.state = { ...this.browser.state, preview: prev };
        }
      };
    }

    if (checking()) return;
    watchPanelFocus(this, "project", cx, () => {
      armFocusMode(this, cx);
      return ["context", "artifacts"].includes(this.tab) && this.browser.listFocus ? this.browser.listFocus : this.handle;
    });
    cx.timer.every(LOOK, (cx) => { this.look(cx); if (!this.closed) this.schedule.tick(!this.hidden, cx); });
    const ui = uiSurface({ mod: "nexus-project", read: () => this.uiRead(), born: () => `${surfaceBorn("project")}:${this.project?.slug ?? ""}` });
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (ui(c, cx)) continue;
        if (c === "focus") {
          enter(this, cx, this.firstStopId());
        } else if (c === "close") {
          if (closeProjectOverlays()) { /* overlay closed first */ }
          else if (this.fileEdit) this.cancelFileEdit(cx);
          else if (this.browser.isPreviewOpen()) this.browser.closePreview(cx);
          else closeSurface();
        } else if ([...MAIN_TABS, ...CHIEF_TABS].some(([id]) => c === `tab:${id}`) || ["tab:files", "tab:config", "tab:schedule"].includes(c)) {
          this.setTab(c.slice(4), cx);
        } else {
          const link = parsePanelLink(c);
          if (link) this.handlePanelLink(link, cx);
        }
        cx.notify();
      }
    });
  }

  close() {
    if (this.overlayKind) {
      closeOverlayView(this);
      return;
    }
    this.closed = true;
    stopsEnd(this);
    this.loadSeq++; this.listSeq++;
    this.stopEdit();
    this.stopFileEdit();
    this.dropCrewForms();
    this.agentQueryInput?.release();
    this.ctxSkillInput?.release();
    this.browser?.release();
  }

  /** This page for herdr-ctl (ui-surface.js): the tab bar, and the rows of the tab in front. Left alone while the person types here. */
  uiRead() {
    const p = this.project;
    // Just opened, it has yet to list the projects, then to look which one this is: "no project" is an answer only after both.
    if (!p && !this.isChief()) return { pending: this.at ? !this.problem : this.listing || Date.now() - this.listAt < 2 * LOOK || !this.listAt, info: this.at?.slug ?? "no project", elements: [] };
    const busy = this.editing || this.picking || this.fileEdit || this.crewForm || this.crewSchedule || this.querying || this.ctxFinding ? "someone is typing in it" : undefined;
    /** @type {any[]} */ const elements = this.tabs().map(([id, label]) => ({ key: `tab:${id}`, role: "tab", label, value: this.tab === id, pick: true, busy, act: (_want, cx) => this.setTab(id, cx) }));
    if (this.tab === "overview") {
      const { answer: got, problem, replies } = this.chiefState, row = (part, x) => ({ key: `chief:${part}:${x.id}`, role: "row", label: x.title, value: x.status || null, detail: [part, x.project, replies.get(x.id)?.reply].filter(Boolean).join(" · ") });
      for (const [part, items] of [["needs you", got?.needs], ["in progress", got?.active], ["coming up", got?.next]]) for (const x of items ?? []) elements.push(row(part, x));
      for (const x of got?.projects ?? []) elements.push({ key: `chief:project:${x.slug}`, role: "row", label: x.name, value: x.state || null, detail: x.lead || "no Lead" });
      const state = got?.kind === "ok" ? [got.gaps.length && "incomplete", problem && "not refreshed", ...got.scope] : [got ? "no overview from this nexus" : problem && "couldn't read the overview"];
      return { pending: !got && !problem, info: [p?.name || this.chief?.title || "Chief", ...state.filter(Boolean)].join("; "), elements };
    }
    if (!p) return { pending: !this.problem, info: this.problem || CHIEF_SLUG, elements };
    if (this.tab === "artifacts") for (const r of this.browser.rows) elements.push({ key: `file:${r.id}`, role: "row", label: r.node?.name ?? r.id, value: null });
    if (this.tab === "cards") {
      const live = terminals();
      for (const c of p.board?.cards ?? []) {
        elements.push({ key: `card:${c.id}`, role: "row", label: c.title, value: c.column, detail: c.id, selected: this.highlightCard === c.id });
        // Two cards can share a title, so a worker names its card by id. Another machine's terminals can't be looked up by the Board's address.
        for (const w of c.workers) elements.push({ key: `worker:${c.id}:${w.terminal}`, role: "worker", label: [w.terminal, w.name].filter(Boolean).join(" "),
          value: this.machine || isTerminalLive(w.terminal, live) ? w.status || null : "not live", detail: `on ${c.id}` });
      }
    }
    if (this.tab === "crew") {
      const s = this.schedule;
      const picks = (/** @type {"view" | "scope" | "kind"} */ what, items) => { for (const [id, label] of items) elements.push({ key: `schedule-${what}:${id}`, role: "tab", label, value: s[what] === id, pick: true, busy, act: (_want, cx) => s.pick(what, id, cx) }); };
      picks("view", SCHEDULE_VIEWS); picks("scope", SCHEDULE_SCOPES);
      if (s.view === "log") picks("kind", LOG_KINDS);
    }
    if (this.tab === "context") {
      const now = resolveContextTarget(this, p, normalizeContextProfile(p.contextProfile), terminals());
      for (const x of contextTargets(this.room, now.liveWorkers, this.isChief())) elements.push({ key: `context:${x.key}`, role: "tab", label: x.label, value: now.activeTarget === x.key, pick: true, busy, act: (_want, cx) => this.selectContextTarget(x.key, cx) });
    }
    if (this.tab === "agents") {
      elements.push({ key: "query", role: "textbox", label: "Search sessions", value: this.agentQueryInput.value(), busy, fill: (text) => this.agentQueryInput.set_value(text) });
      const { status, role, cardId } = this.agentFilter, live = terminals();
      for (const a of filterAgents(this.room.agents, { query: this.agentQueryInput.value(), status, role, cardId }, live)) elements.push({ key: `session:${a.taskId}`, role: "row", label: a.title, value: a.status });
    }
    return { info: p.name ?? p.slug, elements };
  }

  isChief() { return Boolean(this.chief) || this.project?.kind === "chief" || this.at?.slug === CHIEF_SLUG; }
  tabs() { return this.isChief() ? CHIEF_TABS : MAIN_TABS; }
  /** The tab `id` asks for, or the first one where this page hasn't got it. */
  tabFor(id) {
    const want = id === "schedule" ? "crew" : id === "files" ? "context" : id;
    return want === "config" || this.tabs().some(([k]) => k === want) ? want : this.tabs()[0][0];
  }

  setTab(id, cx = null) {
    const next = this.tabFor(id);
    this.tab = next;
    if (next !== "config") this.lastMainTab = next;
    this.previewReturnTab = null;
    this.stopEdit();
    this.picking = null;
    if (this.fs) this.fs.last = null;
    if (cx && next === "crew") this.schedule.refresh(cx);
    if (next === "context") this.readContextRole(cx);
  }

  toggleContextOpen(key, cx) {
    if (!this.ctxOpen.delete(key)) this.ctxOpen.add(key);
    cx.notify();
  }

  /** Whose settings Context shows; what was open for the last one closes. */
  selectContextTarget(key, cx) {
    if (this.fileEdit?.dirty) { this.sayUnsaved(); return; }
    this.previewReturnTab = null;
    if (this.browser.isPreviewOpen()) this.browser.closePreview(cx);
    this.stopEdit();
    this.setContextTarget(key, cx);
    cx.notify();
  }

  setContextTarget(key, cx) {
    this.ctxPicking = false;
    if (this.ctxTarget !== key) {
      this.ctxTarget = key;
      this.ctxError = ""; this.ctxCompileError = ""; this.ctxSaved = ""; this.ctxUndo = null;
      this.ctxSkillInput.set_value("");
    }
    this.readContextRole(cx);
  }

  // The crew role Context shows: its files, and its template's, which hold what it inherits.
  readContextRole(cx) {
    const id = crewId(this.ctxTarget.startsWith("crew:") ? this.ctxTarget.slice(5) : ""), dir = this.project?.dir;
    if (!cx || !id || !dir) return;
    const on = this.machine, seq = ++this.ctxRoleSeq, read = (path) => readTextFile(path, { on }).then((text) => text ?? null, () => null);
    if (this.ctxRole?.id !== id) this.ctxRole = { id };
    cx.spawn(async (cx) => {
      const names = ["ROLE.md", "MEMORY.md", "role.json"], texts = await Promise.all(names.map((f) => read(`${dir}/crew/${id}/${f}`)));
      const base = crewTemplateDir(dir, texts[2]), [template, shared] = base ? await Promise.all([read(`${base}/role.json`), read(`${base}/ROLE.md`)]) : [null, null];
      if (this.closed || this.ctxRoleSeq !== seq) return;
      this.ctxRole = { id, ...Object.fromEntries(names.map((f, i) => [f, texts[i]])), bytes: Object.fromEntries(names.map((f, i) => [f, utf8Bytes(texts[i] ?? "")])), template, templatePath: shared === null ? "" : `${base}/ROLE.md` };
      cx.notify();
    });
  }

  /**
   * Changes one crew role's role.json: `change(text)` gives `{ text }` or `{ error }`. nexus refuses a whole role for one field it
   * doesn't know, which would stop its runs, so it reads the file back and a refused one is put back as it was.
   */
  saveContextRole(id, change, cx, { undo = true } = {}) {
    const slug = this.project?.slug, shown = this.ctxRole, key = `crew:${id}`;
    if (!slug || this.machine || this.ctxSaving || shown?.id !== id || typeof shown["role.json"] !== "string") return;
    if (this.busy.has(key) || this.busy.has("crew:")) { this.ctxError = "Its schedule is being changed. Try again in a moment."; cx.notify(); return; }
    const was = shown["role.json"], next = change(was);
    if (next.error || next.text === was) { this.ctxError = next.error ?? ""; if (!next.error) this.stopEdit(); cx.notify(); return; }
    const file = `${this.project.dir}/crew/${id}/role.json`, pSeq = this.projectSeq;
    this.ctxSaving = true; this.ctxError = ""; this.ctxSaved = ""; this.ctxUndo = null;
    this.busy.add(key);
    cx.notify();
    cx.spawn(async (cx) => {
      const save = async () => {
        if (await readTextFile(file) !== was) return "role.json changed on disk since it was read. Look again, then make the change.";
        await writeTextFile(file, next.text, was);
        const res = await nexus(crewShowArgs(slug, id).argv, null);
        if (parseJson(res)) return "";
        await writeTextFile(file, was, next.text);
        return /unknown field/.test(res.stderr ?? "") ? "This nexus can't keep skills with a crew role yet. Update nexus, then try again. Nothing was changed." : `nexus refused it, so nothing was changed: ${cliError(res)}`;
      };
      const problem = await save().catch((e) => String(e?.message ?? e));
      if (this.closed || this.projectSeq !== pSeq) return;
      this.busy.delete(key);
      this.ctxSaving = false;
      const here = this.ctxTarget === key;
      if (here) this.ctxError = problem;
      if (!problem) {
        if (this.ctxRole?.id === id) this.ctxRole = { ...this.ctxRole, "role.json": next.text };
        if (this.editing?.key === `${key}:model`) this.stopEdit();
        if (here) { this.ctxSaved = undo ? "Saved · applies to its next run" : "Undone"; this.ctxUndo = undo ? { id, text: was, made: next.text } : null; }
      }
      this.readContextRole(cx);
      this.load(cx, true);
      cx.notify();
    });
  }

  toggleCrewSkill(id, what, name, cx) {
    this.saveContextRole(id, (text) => toggleCrewSkills(text, normalizeContextProfile(this.project?.contextProfile), this.ctxRole.template, what, name), cx);
  }

  resetCrewSkills(id, cx) { this.saveContextRole(id, resetCrewSkills, cx); }
  // Only what was saved here is undone: an edit made since stays.
  undoCrewRole(cx) {
    const undo = this.ctxUndo;
    if (undo) this.saveContextRole(undo.id, (text) => (text === undo.made ? { text: undo.text } : { error: "role.json changed again since, so there is nothing to undo here." }), cx, { undo: false });
  }
  setCrewWrites(id, writes, cx) { this.changeCrewField(id, "writes", writes, cx); }

  changeCrewField(id, key, value, cx) {
    this.saveContextRole(id, (text) => {
      const role = crewSettings(null, text, this.ctxRole.template);
      return role.error ? role : withRoleFields(text, { [key]: value }, role.base);
    }, cx);
  }

  startCrewModel(id, model, cx) {
    this.stopEdit(); this.picking = null;
    const input = InputState.new({ value: model, placeholder: "provider/model:effort" });
    input.on("submit", (_e, cx) => this.saveCrewModel(id, cx));
    this.editing = { key: `crew:${id}:model`, input };
    input.focus();
    cx.notify();
  }

  saveCrewModel(id, cx) {
    const model = this.editing?.input.value().trim() ?? "";
    if (/\s/.test(model)) { this.ctxError = "A model has no spaces, such as claude-code/claude-opus-5-6:medium."; cx.notify(); return; }
    this.changeCrewField(id, "model", model, cx);
  }

  openContextFile(nodeId, cx) {
    if (!nodeId) return;
    this.externalPreviewNode = null;
    this.browser.openPreview(nodeId, cx, { expanded: false });
    cx.notify();
  }

  openSkillFile(skill, cx) {
    const node = skillFileNode(skill, home());
    if (!node) return;
    this.externalPreviewNode = node;
    this.browser.openPreview(node, cx, { expanded: false });
    cx.notify();
  }

  openHarnessFile(item, kind, cx) {
    let node = harnessFileNode(item, kind);
    if (!node) return;
    // The Chief's own AGENTS.md can be edited here; what agent-workspace generates is changed at its source.
    const own = [this.project?.dir, ...(this.project?.folders ?? [])].some((d) => d && node.path.startsWith(`${d.replace(/\/+$/, "")}/`));
    if (this.isChief() && own && /\.md$/i.test(node.path) && !isGeneratedPath(node.path, home())) node = { ...node, editable: true, icon: "file-text" };
    this.externalPreviewNode = node;
    this.browser.openPreview(node, cx, { expanded: false });
    cx.notify();
  }

  // A file of the project by its path there: a crew's ROLE.md or MEMORY.md, or what a context event names.
  openProjectPath(path, cx, { node = null } = {}) {
    // Edits logged before nexus 2 name the manifest as it was called then.
    const rel = path === "project.json" ? "nexus.json" : path;
    node ??= projectFileNode(this.project?.dir, rel);
    this.previewFromHere();
    const listed = this.project?.files?.core?.find((f) => f.rel === rel || f.name === rel);
    if (listed) return this.openContextFile(`core:${listed.abs || listed.name}`, cx);
    if (!node) return;
    const role = /^crew\/([^/]+)\//.exec(rel)?.[1];
    if (role) this.setContextTarget(`crew:${role}`, cx);
    this.externalPreviewNode = node;
    this.browser.openPreview(node, cx, { expanded: false });
    cx.notify();
  }

  /** Files open in Context; closing the preview comes back to the tab it was opened from. */
  previewFromHere() {
    if (["context", "artifacts"].includes(this.tab)) return;
    this.previewReturnTab = this.tab;
    this.tab = this.lastMainTab = "context";
  }

  /** What a run made, wherever it is: a page opens in the browser, any other file in the full preview. */
  openRunArtifact(path, cx) {
    if (/\.html?$/i.test(path) && !this.machine) { this.openOut(path); return; }
    const node = harnessFileNode({ label: path.split("/").at(-1), path });
    if (!node) return;
    this.previewFromHere();
    this.externalPreviewNode = node;
    this.browser.openPreview(node, cx, { expanded: true });
    this.browser.focusList();
    cx.notify();
  }

  /** Unfolds one role in Crew, `<slug>/<id>`, or none. */
  foldCrew(key, cx) {
    this.dropCrewForms();
    this.schedule.open = key;
    cx.notify();
  }

  openInCrew(id, cx) {
    Object.assign(this.schedule, { view: "agents", scope: "project" });
    this.setTab("crew", cx);
    this.foldCrew(`${this.project.slug}/${id}`, cx);
  }

  openCrewContext(id, cx) {
    this.setTab("context", cx);
    this.selectContextTarget(`crew:${id}`, cx);
  }

  crewDocNode(id, name) {
    const node = projectFileNode(this.project?.dir, `crew/${id}/${name}`), previewMode = name.endsWith(".json") ? "json" : "markdown";
    return node && { ...node, editable: true, previewMode, data: { ...node.data, previewMode } };
  }

  // A saved role.json reaches its background job by itself; nexus leaves a new job off and one that's on, on.
  syncSavedRole(file, text, cx) {
    const c = this.room.crew.find((x) => file.abs === this.crewDocNode(x.id, "role.json")?.path);
    if (c && (crewIsScheduled(c) || roleJsonSchedules(text))) this.crewAction("sync", c.id, cx);
  }

  // Crew shows every project's roles, so what one is doing is kept by project too; this one's needs no slug. With no id: its whole sync.
  crewKey(slug, id = "", kind = "crew") { return `${kind}:${slug === this.project?.slug ? "" : `${slug}/`}${id}`; }
  crewBusy(slug, id) { return this.busy.has(this.crewKey(slug, id)) || this.busy.has(this.crewKey(slug)); }
  /** With no id: why the project's sync failed. */
  crewError(slug, id = "") { return this.rowError[this.crewKey(slug, id)] ?? ""; }
  reloadCrew(slug, cx) {
    if (slug === this.project?.slug) this.load(cx, true);
    this.schedule.refresh(cx);
  }

  // `nexus crew` from its row: one at a time per crew, its error under it. Sync is the whole project's.
  crewAction(verb, id, cx, slug = this.project?.slug) {
    if (!slug) return;
    const whole = this.crewKey(slug), key = verb === "sync" ? whole : this.crewKey(slug, id);
    if (this.busy.has(key)) {
      // The sync under way may have read role.json before this save.
      if (verb === "sync") this.crewSyncAgain.add(slug);
      return;
    }
    if (verb === "sync") this.crewSyncAgain.delete(slug);
    const { argv, error } = verb === "run" ? crewRunArgs(slug, id) : verb === "pause" ? crewPauseArgs(slug, id)
      : verb === "resume" ? crewResumeArgs(slug, id) : crewSyncArgs(slug);
    if (error) { this.rowError[key] = error; cx.notify(); return; }
    const pSeq = this.projectSeq, machine = this.machine;
    this.busy.add(key);
    delete this.rowError[key];
    delete this.rowError[whole];
    cx.notify();
    cx.spawn(async (cx) => {
      const res = await nexus(argv, machine, NEXUS_RELOAD_WAIT);
      if (this.closed || this.projectSeq !== pSeq || this.machine !== machine) return;
      this.busy.delete(key);
      if (res.code !== 0) this.rowError[key] = cliError(res);
      if (verb === "sync" && this.crewSyncAgain.has(slug)) this.crewAction("sync", id, cx, slug);
      this.reloadCrew(slug, cx);
      cx.notify();
    });
  }

  /** @param {"snooze" | "pause" | "resume" | "cancel"} verb */
  remindAction(verb, id, cx) {
    const slug = this.project?.slug, key = `remind:${id}`;
    if (!slug || this.busy.has(key)) return;
    this.reminderArmed = "";
    const build = { snooze: remindSnoozeArgs, pause: remindPauseArgs, resume: remindResumeArgs, cancel: remindCancelArgs }[verb];
    const { argv, error } = build(id);
    if (error) { this.rowError[key] = error; cx.notify(); return; }
    const pSeq = this.projectSeq, machine = this.machine;
    this.busy.add(key);
    delete this.rowError[key];
    cx.notify();
    cx.spawn(async (cx) => {
      const res = await nexus(argv, machine);
      if (this.closed || this.projectSeq !== pSeq || this.project?.slug !== slug || this.machine !== machine) return;
      this.busy.delete(key);
      if (res.code !== 0) this.rowError[key] = cliError(res);
      this.reloadCrew(slug, cx);
      cx.notify();
    });
  }

  // Adds a predefined role and unfolds its row. A scheduled one is synced too, which registers its job turned off; only the switch turns it on.
  addCrewTemplate(tpl, cx) {
    const slug = this.project?.slug, key = `crew-add:${tpl.id}`;
    if (!slug || this.busy.has(key)) return;
    const { argv, error } = crewAddArgs(slug, tpl.id);
    if (error) { this.rowError[key] = error; cx.notify(); return; }
    const pSeq = this.projectSeq, machine = this.machine;
    this.busy.add(key);
    delete this.rowError[key];
    cx.notify();
    cx.spawn(async (cx) => {
      const res = await nexus(argv, machine, NEXUS_RELOAD_WAIT);
      if (this.projectSeq === pSeq) this.busy.delete(key);
      if (this.closed || this.projectSeq !== pSeq || this.project?.slug !== slug || this.machine !== machine) return;
      if (res.code !== 0) this.rowError[key] = cliError(res);
      else {
        // Shown at once: until the reload lands, the template would still offer Add.
        this.room = crewWithAdded(this.room, tpl);
        this.foldCrew(`${slug}/${tpl.id}`, cx);
        if (crewIsScheduled(tpl)) this.crewAction("sync", tpl.id, cx);
        this.load(cx, true);
      }
      cx.notify();
    });
  }

  dropCrewForms() {
    for (const f of [this.crewForm, this.crewSchedule]) for (const k of ["title", "id", "custom", "instructions"]) f?.[k]?.release();
    this.crewForm = this.crewSchedule = null;
  }

  closeCrewForm(cx) {
    const back = this.crewForm ? "nexus-crew-new-open" : this.crewSchedule?.crew ? `nexus-sched-role-${this.crewSchedule.crew.replace(/[^a-zA-Z0-9_-]+/g, "_")}-edit` : "";
    this.dropCrewForms();
    if (back && this.fs?.keyboard) focusStop(this, back);
    else this.handle.focus();
    cx.notify();
  }

  openCrewForm(cx) {
    if (this.crewForm) return;
    if (this.fileEdit?.dirty) { this.sayUnsaved(); return; }
    this.stopFileEdit();
    this.dropCrewForms();
    const form = this.crewForm = { title: InputState.new({ placeholder: "Docs gardener" }), id: InputState.new({ placeholder: "docs-gardener" }), custom: InputState.new({ placeholder: "0 9 * * MON-FRI" }),
      instructions: TextareaState.new({ placeholder: "What to check, how to decide, and when it is done", rows: 5 }), preset: "daily", writes: "none", saving: false, error: "", focused: "title" };
    // The ID follows the title until it's written by hand.
    let made = "";
    form.title.on("change", (_e, cx) => { if (form.id.value() === made) form.id.set_value(made = crewIdFrom(form.title.value())); cx.notify(); });
    form.id.on("change", (_e, cx) => cx.notify());
    form.custom.on("change", (_e, cx) => cx.notify());
    for (const k of ["title", "id", "custom"]) form[k].on("submit", (_e, cx) => this.addCrewRole(cx));
    for (const k of ["title", "id", "custom", "instructions"]) {
      form[k].on("focus", (_e, cx) => { form.focused = k; armFocusMode(this, cx); cx.notify(); });
      form[k].on("blur", (_e, cx) => { if (form.focused === k) form.focused = ""; cx.notify(); });
    }
    armFocusMode(this, cx);
    form.title.focus();
    cx.notify();
  }

  // Adds a role of one's own, writes its instructions and unfolds its row. As with a template, a schedule is registered turned off.
  addCrewRole(cx) {
    const slug = this.project?.slug, form = this.crewForm, dir = this.project?.dir;
    if (!slug || !form || form.saving) return;
    const title = form.title.value(), told = this.machine ? "" : form.instructions.value().trim();
    const { argv, id, expr, error } = crewNewArgs(slug, { title, id: form.id.value(), preset: form.preset, custom: form.custom.value(), writes: form.writes }, this.room.crew.map((c) => c.id));
    form.error = error ?? "";
    if (error) { cx.notify(); return; }
    const pSeq = this.projectSeq, machine = this.machine;
    form.saving = true;
    cx.notify();
    cx.spawn(async (cx) => {
      const res = await nexus(argv, machine, NEXUS_RELOAD_WAIT);
      let unwritten = "";
      if (res.code === 0 && told) {
        const file = `${dir}/crew/${id}/ROLE.md`;
        await readTextFile(file).then((was) => writeTextFile(file, roleText(title, told), was)).catch((e) => { unwritten = `Its instructions weren't saved: ${e?.message ?? e}`; });
      }
      if (this.closed || this.projectSeq !== pSeq || this.project?.slug !== slug || this.machine !== machine) return;
      form.saving = false;
      if (res.code !== 0) { form.error = cliError(res); cx.notify(); return; }
      this.room = crewWithAdded(this.room, { id, title: title.trim(), writes: form.writes, schedule: expr, triggers: expr ? ["schedule", "lead"] : ["lead"] });
      this.foldCrew(`${slug}/${id}`, cx);
      if (unwritten) this.rowError[`crew:${id}`] = unwritten;
      if (expr) this.crewAction("sync", id, cx);
      this.load(cx, true);
      cx.notify();
    });
  }

  /** Only this computer's files can be written. */
  canSchedule(c) { return !this.machine && !crewBuiltIn(c); }

  openCrewSchedule(c, cx) {
    const { argv } = crewShowArgs(this.project?.slug, c.id), preset = presetOf(c.schedule);
    if (!argv || !this.canSchedule(c)) return;
    this.dropCrewForms();
    const form = this.crewSchedule = { crew: c.id, custom: InputState.new({ value: preset === "custom" ? c.schedule : "", placeholder: "0 9 * * MON-FRI" }), preset, role: null, saving: false, error: "", focused: preset === "custom" ? "custom" : "" };
    form.custom.on("change", (_e, cx) => cx.notify());
    form.custom.on("submit", (_e, cx) => this.saveCrewSchedule(cx));
    form.custom.on("focus", (_e, cx) => { form.focused = "custom"; armFocusMode(this, cx); cx.notify(); });
    form.custom.on("blur", (_e, cx) => { if (form.focused === "custom") form.focused = ""; cx.notify(); });
    if (preset === "custom") { armFocusMode(this, cx); form.custom.focus(); }
    else if (this.fs?.keyboard) focusStop(this, `nexus-crew-sched-preset-${preset}`);
    cx.notify();
    cx.spawn(async (cx) => {
      const role = parseJson(await nexus(argv, null))?.role ?? null;
      if (this.crewSchedule !== form) return;
      form.role = role;
      cx.notify();
    });
  }

  // role.json, then its job; one that's on stays on. nexus leaves the job of a role that lost its schedule running, so that one is turned off first.
  saveCrewSchedule(cx) {
    const form = this.crewSchedule, slug = this.project?.slug, c = this.room.crew.find((x) => x.id === form?.crew), key = `crew:${c?.id}`;
    if (!slug || !c || form.saving || this.busy.has(key) || this.busy.has("crew:")) return;
    const { expr, error } = scheduleOf(form.preset, form.custom.value());
    form.error = error ?? "";
    if (error) { cx.notify(); return; }
    if (expr === c.schedule) { this.closeCrewForm(cx); return; }
    const file = `${this.project.dir}/crew/${c.id}/role.json`, pSeq = this.projectSeq, held = [key, "crew:"];
    const moved = () => this.closed || this.projectSeq !== pSeq || this.machine !== null;
    for (const k of held) this.busy.add(k);
    form.saving = true;
    delete this.rowError[key]; delete this.rowError["crew:"];
    cx.notify();
    cx.spawn(async (cx) => {
      const save = async () => {
        const role = form.role ?? parseJson(await nexus(crewShowArgs(slug, c.id).argv, null))?.role;
        if (!role) return "Couldn't read this role from nexus. Nothing was changed.";
        const was = await readTextFile(file), next = withSchedule(was ?? "", role, expr);
        if (next.error) return next.error;
        if (!expr && c.clockworkState !== "none") {
          const off = await nexus(crewDisableArgs(slug, c.id).argv, null, NEXUS_RELOAD_WAIT);
          if (off.code !== 0) return `Couldn't turn its schedule off: ${cliError(off)}`;
        }
        await writeTextFile(file, next.text, was);
        if (!expr) return "";
        const res = await nexus(crewSyncArgs(slug).argv, null, NEXUS_RELOAD_WAIT), problem = syncProblem(res, c.id, cliError(res));
        if (problem) await writeTextFile(file, was, next.text);
        return problem;
      };
      const problem = await save().catch((e) => String(e?.message ?? e));
      if (this.projectSeq === pSeq) for (const k of held) this.busy.delete(k);
      if (moved()) return;
      form.saving = false; form.error = problem;
      if (!problem) {
        this.room = { ...this.room, crew: this.room.crew.map((x) => (x.id === c.id ? { ...x, schedule: expr, nextRunAt: "", clockworkState: !expr ? "none" : x.clockworkState === "enabled" ? "enabled" : "disabled",
          triggers: expr ? [...new Set(["schedule", ...x.triggers])] : x.triggers.filter((k) => k !== "schedule") } : x)) };
        if (this.crewSchedule === form) this.dropCrewForms();
      }
      this.reloadCrew(slug, cx);
      cx.notify();
    });
  }

  // A role's schedule switch. nexus won't enable a job that's missing or out of date, so that one is synced first; turning on holds the project's sync.
  toggleCrewSchedule(c, cx, slug = this.project?.slug) {
    if (!slug || this.crewBusy(slug, c.id) || c.clockworkState === "unavailable") return;
    const key = this.crewKey(slug, c.id), whole = this.crewKey(slug);
    const on = crewScheduleOn(c), sync = !on && (c.clockworkState === "none" || c.clockworkState === "drift");
    const { argv, error } = on ? crewDisableArgs(slug, c.id) : crewEnableArgs(slug, c.id);
    if (error) { this.rowError[key] = error; cx.notify(); return; }
    const pSeq = this.projectSeq, machine = this.machine, held = [key, this.crewKey(slug, c.id, "crew-schedule"), ...(on ? [] : [whole])];
    const moved = () => this.closed || this.projectSeq !== pSeq || this.machine !== machine;
    for (const k of held) this.busy.add(k);
    if (!on) this.crewSyncAgain.delete(slug);
    delete this.rowError[key];
    delete this.rowError[whole];
    cx.notify();
    cx.spawn(async (cx) => {
      const flip = () => nexus(argv, machine, NEXUS_RELOAD_WAIT);
      const syncThenFlip = async () => {
        const synced = await nexus(crewSyncArgs(slug).argv, machine, NEXUS_RELOAD_WAIT);
        return synced.code !== 0 || moved() ? synced : flip();
      };
      let res = await (sync ? syncThenFlip() : flip());
      // The room says "disabled" even when role.json has changed since; only nexus's refusal, by its hint, tells.
      if (!on && !sync && res.code !== 0 && !moved() && /^hint: nexus crew sync /m.test(res.stderr ?? "")) res = await syncThenFlip();
      // Another project cleared `busy`: what's in it now isn't this one's.
      if (this.projectSeq === pSeq) for (const k of held) this.busy.delete(k);
      if (moved()) return;
      if (res.code !== 0) this.rowError[key] = cliError(res);
      // Shown at once: until the reload lands, the old state would ask for a second press.
      else {
        const raw = parseJson(res), next = { clockworkState: on ? "disabled" : "enabled", nextRunAt: on ? "" : String(raw?.role?.nextRunAt ?? raw?.nextRunAt ?? "") }, turn = (roles) => roles.map((x) => (x.id === c.id ? { ...x, ...next } : x));
        if (slug === this.project?.slug) this.room = { ...this.room, crew: turn(this.room.crew) };
        else this.schedule.crews.set(slug, turn(this.schedule.crews.get(slug) ?? []));
      }
      if (!on && this.crewSyncAgain.has(slug)) this.crewAction("sync", c.id, cx, slug);
      this.reloadCrew(slug, cx);
      cx.notify();
    });
  }

  openToolInfo(pattern, cx) { this.openInfo(toolInfoNode(pattern, normalizeContextProfile(this.project?.contextProfile)), cx); }
  openMcpInfo(serverName, cx) { this.openInfo(mcpInfoNode(serverName, normalizeContextProfile(this.project?.contextProfile)), cx); }

  // Its page works out the rest for whoever is picked, as it draws (context-view.js).
  openInfo(node, cx) {
    if (!node) return;
    this.externalPreviewNode = node;
    this.browser.openPreview(node, cx, { expanded: false });
    cx.notify();
  }

  previewCompiledPrompt(role, cx) {
    const slug = this.project?.slug;
    if (!slug || this.ctxCompiling) return;
    const targetRole = role === "lead" ? "lead" : "worker";
    const { argv, error } = contextCompileArgs(slug, targetRole);
    if (error) {
      this.ctxCompileError = error;
      cx.notify();
      return;
    }
    const pSeq = this.projectSeq;
    const machine = this.machine;
    const seq = ++this.ctxCompileSeq;
    this.ctxCompiling = true;
    this.ctxCompileError = "";
    cx.notify();
    cx.spawn(async (cx) => {
      const res = await nexus(argv, machine);
      if (this.ctxCompileSeq !== seq || this.projectSeq !== pSeq || this.project?.slug !== slug || this.machine !== machine) return;
      this.ctxCompiling = false;
      const raw = parseJson(res);
      const compiled = normalizeCompiledPrompt(raw, targetRole);
      if (!compiled) {
        this.ctxCompileError = raw ? "nexus context did not return a file path." : cliError(res);
        cx.notify();
        return;
      }
      const node = compiledPromptNode(compiled);
      if (!node) {
        this.ctxCompileError = "Compiled prompt path was empty.";
        cx.notify();
        return;
      }
      this.externalPreviewNode = node;
      this.browser.openPreview(node, cx, { expanded: false });
      cx.notify();
    });
  }

  handlePanelLink(link, cx) {
    if (link.action === "refresh") {
      if (!link.slug || this.at?.slug === link.slug) this.load(cx, true);
      return;
    }
    if (link.slug && this.project?.slug !== link.slug) {
      notify({ title: "Different project active", body: `Switch to project ${link.slug} to jump to this item.`, level: "info" });
      return;
    }
    if (!this.project) return;
    if (link.action === "open") {
      this.openFile(link.target, cx);
    } else if (link.action === "open-card") {
      this.openPlannotator(cx, { card: link.target });
    } else if (link.action === "focus-card") {
      this.highlightCard = link.target;
      this.setTab("cards");
    } else if (link.action === "focus-agents-card") {
      this.agentQueryInput.set_value("");
      this.agentFilter = { status: "all", role: "all", cardId: link.target };
      this.setTab("agents");
    } else if (link.action === "inspect") {
      openAgentInspector({ slug: this.project.slug, taskId: link.target, machine: this.machine });
    }
  }

  // A file by name, relPath or absPath, previewed in Context: one nexus lists, else any in the project's folder. A web page opens in the browser.
  openFile(want, cx) {
    const p = this.project;
    if (!p) return;
    if (safeHttpUrl(want)) { this.openValidatedUrl(want); return; }
    const f = findProjectFile(p, want), node = f ? null : projectFileNode(p.dir, projectRelPath(p, want));
    if (!f && !node) { notify({ title: "Not in this project's files", body: want, level: "warning" }); return; }
    const returnTo = this.tab !== "context" ? this.tab : null;
    this.setTab("context");
    this.previewReturnTab = returnTo;
    this.externalPreviewNode = node;
    const id = node ?? (f.group === "core"
      ? `core:${f.abs || f.name}`
      : f.group === "links"
        ? `link:${f.label || f.abs || f.url || f.name}`
        : `art:${f.abs || f.rel || f.name}`);
    this.browser.openPreview(id, cx, { expanded: Boolean(returnTo) });
    cx.notify();
  }

  refreshRoots(cx) {
    if (this.project) this.browser.setRoots(projectFileRoots(this.project, buildTreeFromPaths), cx);
  }

  // The project this page follows: the focused terminal's label, its space or its folder (model.js detectProject).
  look(cx) {
    if (this.closed) return;
    // Hidden, it reads nothing: the next look once it's in front catches up (the last answer stays on screen meanwhile).
    if (!pageShown()) { this.hidden = true; return; }
    const reshown = this.hidden;
    this.hidden = false;
    if (this.reminderClock <= Date.now()) { this.reminderClock = Infinity; cx.notify(); }
    const f = focused(), sp = spaces().find((s) => s.active);
    if (!sp) return;
    const machine = sp.machine ?? null;
    const moved = machine !== this.machine;
    if (moved) {
      this.machine = machine; this.projects = []; this.listText = null; this.listAt = 0; this.listing = false; this.listSeq++;
      this.inbox = { base: null, ids: null };
    }
    const pane = f?.cwd ? null : panes().find((p) => sp.tabs.some((tb) => tb.id === p.tab) && p.cwd);
    // By address first: another machine's terminal may have the same id.
    const all = terminals(), listed = (at) => at ? all.find((k) => k.address === at) ?? all.find((k) => k.id === at) : null;
    const front = listed(f?.terminal), term = f?.terminal ? front : listed(pane?.terminal);
    const cwd = f?.cwd || pane?.cwd || sp.folder || "";
    // Notes go only to the terminal in focus, never to the pane `term` falls back to.
    this.focusedTerminal = front?.address || f?.terminal || "";
    // The terminal's own machine, not the space's: a local space can show another machine's terminal. Undefined when not listed.
    this.focusedMachine = front?.address ? (front.address.includes("/") ? front.address.split("/")[0] : null) : undefined;
    this.focusedPane = f?.pane ?? this.focusedPane;
    this.focusedCwd = cwd;
    const label = typeof term?.labels?.project === "string" ? term.labels.project.trim() : "";
    // Before its space or folder is looked at: a project may own either.
    const role = chiefLabels(term);
    const chief = role && { address: term.address, title: role.title, status: term.status ?? "", machine, folder: cwd };
    const newChief = (chief?.address ?? null) !== (this.chief?.address ?? null);
    const chiefChanged = JSON.stringify(chief) !== JSON.stringify(this.chief);
    this.chief = chief;
    if (Date.now() - this.listAt > LIST && !this.listing) this.list(cx);
    const at = chief ? { slug: CHIEF_SLUG, by: "role" } : detectProject({ label, spaceName: sp.name, cwd, projects: this.projects, root: `${home()}/.projects` })
      ?? (label ? { slug: label, by: "label" } : null);
    // The same slug on another machine is another project.
    if (moved || newChief || (at?.slug ?? null) !== (this.at?.slug ?? null)) {
      this.projectSeq++;
      this.loadSeq++;
      this.inflight = 0; this.reloadQueued = false; this.spinning = false; this.forceApply = false; this.sameStreak = 0;
      this.showText = null; this.roomText = null;
      this.at = at; this.project = null; this.problem = "";
      this.tab = this.tabFor(this.tab); this.lastMainTab = this.tabFor(this.lastMainTab);
      this.loading = false; this.roomLoading = false; this.loadingMore = false;
      this.busy.clear(); this.reminderArmed = ""; this.hoveredReminder = "";
      this.room = emptyRoom({ available: false }); this.roomLoaded = false; this.roomStaleError = "";
      this.roomLimit = PAGE_SIZE; this.roomHasMore = false; this.roomExhausted = false;
      this.highlightCard = "";
      this.agentQueryInput.set_value("");
      this.agentFilter = { status: "all", role: "all", cardId: "" };
      this.agentFilterOpen = false;
      this.hoveredAgentId = ""; this.resolvingTaskId = "";
      this.crewSyncAgain.clear(); this.schedule.reset();
      this.dropCrewForms();
      this.changelogScope = "";
      this.ctxTarget = "lead";
      this.ctxSaving = false;
      this.ctxError = "";
      this.ctxCompiling = false;
      this.ctxCompileError = "";
      this.ctxCompileSeq++;
      this.ctxFilesLimit = 100;
      this.externalPreviewNode = null;
      this.leadContextBaseline = null;
      this.refreshLeadBaselineOnLoad = false;
      this.leadContextDirty = { dirty: false, items: [], hasConfigChanges: false, hasDocChanges: false, docs: [] };
      this.leadReload = { busy: false, error: "" };
      this.leadReloadSeq++;
      this.ctxSaved = ""; this.ctxUndo = null; this.ctxRole = null; this.ctxRoleSeq++; this.ctxPicking = false;
      this.ctxSkillInput.set_value("");
      this.stopFileEdit(); this.stopEdit(); this.picking = null; this.saved = null; this.rowError = {};
      this.browser.closePreview(cx);
      this.browser.setRoots([], cx);
      if (at) this.load(cx, true); else cx.notify();
    } else if (at && !this.loading && !this.fileEdit?.dirty) {
      // Unchanged answers back off (15 s, 30 s, 60 s); a terminal that starts, ends or changes status brings it back to 15 s.
      const activity = terminals().map((k) => `${k?.address ?? ""}:${k?.state ?? ""}:${k?.status ?? ""}`).join(",");
      if (activity !== this.activity) { this.activity = activity; this.sameStreak = 0; }
      const every = reshown ? FRESH : Math.min(IDLE_MAX, FRESH * 2 ** Math.min(this.sameStreak, 2));
      if (Date.now() - this.shownAt > every) this.load(cx);
    } else if (chiefChanged) cx.notify();
    // A project of kind "chief" may only be known by its answer.
    if (this.project && !this.tabs().some(([id]) => id === this.tab) && this.tab !== "config") { this.setTab(this.tab, cx); cx.notify(); }
    if (this.isChief() && this.tab === "overview") this.chiefState.tick(machine, cx);
  }

  list(cx) {
    const machine = this.machine;
    const seq = ++this.listSeq;
    this.listing = true;
    cx.spawn(async (cx) => {
      const res = await nexus(LIST_ARGS, machine);
      if (this.closed || this.listSeq !== seq || this.machine !== machine) return;
      this.listing = false; this.listAt = Date.now();
      if (res.code === 0 && res.stdout === this.listText) return;
      const raw = parseJson(res);
      if (raw) { this.projects = normalizeList(raw); this.listText = res.stdout; cx.notify(); }
    });
  }

  // One read in flight per project: a load asked for meanwhile runs once after it, so it still sees any write that asked.
  load(cx, fresh = false) {
    const slug = this.at?.slug;
    if (!slug) return;
    // Refresh, a write or a project change applies the answer whole; only the background poll may skip an unchanged one.
    if (fresh) { this.spinning = true; this.forceApply = true; }
    if (this.inflight) {
      this.reloadQueued = true;
      if (fresh) cx.notify();
      return;
    }
    const machine = this.machine;
    const pSeq = this.projectSeq;
    const seq = ++this.loadSeq;
    const desiredLimit = this.roomLimit;
    const pageSeq = this.pageSeq;
    this.inflight = seq;
    const force = Boolean(this.forceApply);
    this.forceApply = false;
    this.loading = true; this.roomLoading = true; this.shownAt = Date.now();
    if (fresh) cx.notify();
    cx.spawn(async (cx) => {
      const rArgs = roomArgs(slug, { limit: pageQueryLimit(desiredLimit), offset: 0 });
      const [showRes, roomRes] = await Promise.all([
        nexus(showArgs(slug), machine),
        rArgs.argv ? nexus(rArgs.argv, machine) : Promise.resolve({ code: 1, stdout: "", stderr: rArgs.error }),
      ]);
      const stale = () => {
        if (!(this.closed || this.loadSeq !== seq || this.projectSeq !== pSeq || this.at?.slug !== slug || this.machine !== machine)) return false;
        if (this.inflight === seq) this.inflight = 0;
        return true;
      };
      if (stale()) return;
      const settle = (changed) => {
        this.inflight = 0;
        const spun = this.spinning;
        if (this.reloadQueued) { this.reloadQueued = false; this.load(cx); }
        else this.spinning = false;
        if (changed && this.tab === "context") this.readContextRole(cx);
        this.sameStreak = changed ? 0 : (this.sameStreak ?? 0) + 1;
        if (changed || spun) cx.notify();
      };

      // The same bytes as the answer on screen: nothing to parse, rebuild or draw (nexus show is ~280 KB on a busy project).
      const roomKey = `${desiredLimit}\n${roomRes.stdout ?? ""}`;
      const showSame = !force && showRes.code === 0 && showRes.stdout === this.showText && this.project === this.showFor && !this.problem && !this.refreshLeadBaselineOnLoad;
      const roomSame = !force && roomRes.code === 0 && roomKey === this.roomText && this.room === this.roomFor && !this.roomStaleError && this.pageSeq === pageSeq;
      if (showSame && roomSame) {
        this.loading = false; this.roomLoading = false;
        settle(false);
        return;
      }

      const rawShow = showSame ? null : parseJson(showRes);
      let nextProject = this.project;
      let showProblem = "";
      if (!rawShow) {
        showProblem = cliError(showRes);
      } else {
        const p = normalizeShow(rawShow, home());
        const budget = p.budget ?? await this.estimate(p);
        if (stale()) return;
        nextProject = projectOn(machine, { ...p, budget, reminders: normalizeReminders(rawShow.reminders, slug) });
      }

      this.loading = false;
      this.roomLoading = false;
      if (showSame) {
        // Unchanged: the project, its roots and preview stay as they are.
      } else if (!rawShow) {
        this.problem = showProblem;
        this.showText = null;
      } else {
        this.project = nextProject;
        this.problem = "";
        if (nextProject.contextProfile && (!this.leadContextBaseline || this.refreshLeadBaselineOnLoad)) {
          this.leadContextBaseline = captureLeadBaseline(nextProject.contextProfile);
          this.refreshLeadBaselineOnLoad = false;
        }
        this.syncLeadContextDirty();
        this.refreshRoots(cx);
        this.showText = showRes.stdout; this.showFor = this.project;
      }

      const rawRoom = roomSame ? null : parseJson(roomRes);
      // A Load more that landed meanwhile holds a longer list than this page-0 request asked for: keep it.
      if (roomSame || this.pageSeq !== pageSeq) {
        // Kept as it is.
      } else if (!rawRoom) {
        const info = classifyRoomError(roomRes);
        if (this.roomLoaded && this.room.available) {
          this.roomStaleError = info.message;
        } else {
          this.room = emptyRoom({ available: false, legacy: info.kind === "legacy", error: info.message });
          this.roomStaleError = "";
        }
      } else {
        const norm = roomOn(machine, normalizeRoom(rawRoom, slug));
        if (!norm.available) {
          if (this.roomLoaded && this.room.available) this.roomStaleError = norm.error;
          else this.room = norm;
        } else {
          const paged = applyFirstPage(this.room.agents, norm.agents, desiredLimit);
          this.room = { ...norm, agents: paged.agents };
          this.roomLoaded = true;
          this.roomStaleError = "";
          this.roomHasMore = paged.hasMore && !this.roomExhausted;
          this.roomText = roomKey; this.roomFor = this.room;
        }
      }

      if (this.project) {
        registerRoomSnapshot(slug, { project: this.project, room: this.room, machine });
      }
      settle(true);
    });
  }

  loadMoreAgents(cx) {
    const slug = this.project?.slug;
    if (!slug || this.loadingMore) return;
    const machine = this.machine;
    const pSeq = this.projectSeq;
    const offset = this.room.agents.length;
    const { argv, error } = roomArgs(slug, { limit: pageQueryLimit(PAGE_SIZE), offset });
    if (error) { this.roomStaleError = error; cx.notify(); return; }
    this.loadingMore = true;
    cx.notify();
    cx.spawn(async (cx) => {
      const res = await nexus(argv, machine);
      if (this.projectSeq !== pSeq || this.at?.slug !== slug || this.machine !== machine) return;
      this.loadingMore = false;
      const raw = parseJson(res);
      if (!raw) {
        this.roomStaleError = classifyRoomError(res).message;
        cx.notify();
        return;
      }
      const norm = roomOn(machine, normalizeRoom(raw, slug));
      if (!norm.available) {
        this.roomStaleError = norm.error;
        cx.notify();
        return;
      }
      const merged = mergeNextPage(this.room.agents, norm.agents, PAGE_SIZE);
      this.pageSeq++;
      this.room = { ...this.room, agents: merged.agents, consolidator: norm.consolidator };
      this.roomLimit = merged.roomLimit;
      this.roomHasMore = merged.hasMore;
      this.roomExhausted = !merged.hasMore;
      this.roomStaleError = "";
      registerRoomSnapshot(slug, { project: this.project, room: this.room, machine });
      cx.notify();
    });
  }

  // An older nexus without contextBudget: the budget worked out here from the files (model.js fallbackBudget).
  async estimate(p) {
    const on = this.machine, read = (path) => path ? readTextFile(path, { on }).catch(() => null) : Promise.resolve(null);
    const [onboarding, state, memory] = await Promise.all([p.onboardingFile, p.stateFile, p.memoryFile].map((f) => read(f.startsWith("/") ? f : `${p.dir}/${f}`)));
    const links = await Promise.all(p.knowledge.map(async (l) => ({ ...l, body: l.url || l.load !== "inline" ? null : await read(l.target) })));
    return fallbackBudget({ onboarding, state, memory, onboardingFile: p.onboardingFile, stateFile: p.stateFile, memoryFile: p.memoryFile, links });
  }

  async run(cx, key, argv, done) {
    if (this.busy.has(key)) return;
    const slug = this.project?.slug;
    const pSeq = this.projectSeq;
    const machine = this.machine;
    this.busy.add(key); delete this.rowError[key]; cx.notify();
    const res = await nexus(argv, machine);
    if (this.projectSeq !== pSeq || this.project?.slug !== slug || this.machine !== machine) return;
    this.busy.delete(key);
    const raw = parseJson(res);
    if (!raw) this.rowError[key] = cliError(res);
    else { this.project = withBudget(this.project, raw); done?.(raw); this.load(cx); }
    cx.notify();
  }

  setConfig(cx, key, value) {
    const { argv, error } = configArgs(this.project.slug, key, value);
    if (error) { this.rowError[key] = error; cx.notify(); return; }
    this.run(cx, key, argv, (raw) => { if (raw.config) this.project = { ...this.project, config: { ...this.project.config, ...pick(raw.config) } }; this.stopEdit(); });
  }

  pick(cx, key, chosen) {
    const r = pickChoice(this.project.slug, key, this.project.config[key], chosen);
    this.picking = null;
    if (r.error) { this.rowError[key] = r.error; cx.notify(); return; }
    if (!r.write) { cx.notify(); return; }
    this.run(cx, key, r.argv, (raw) => {
      if (raw.config) this.project = { ...this.project, config: { ...this.project.config, ...pick(raw.config) } };
      this.saved = { key, text: r.note };
    });
  }

  startPick(cx, key) {
    this.stopEdit(); this.saved = null; delete this.rowError[key]; this.picking = key;
    const k = CONFIG_KEYS.find((x) => x.key === key), choices = k && pickerChoices(k);
    if (this.fs?.keyboard && choices?.length) focusStop(this, `nexus-project-key-${key}-pick-${choices[0]}`);
    else this.handle.focus();
    cx.notify();
  }
  toggleLink(cx, link) { this.run(cx, `link:${link.label}`, linkArgs(this.project.slug, link.label, link.load)); }

  startEdit(cx, key) {
    this.stopEdit(); this.picking = null; this.saved = null;
    const input = InputState.new({ value: configText(this.project.config[key]) });
    input.on("submit", (_e, cx) => this.setConfig(cx, key, input.value()));
    this.editing = { key, input };
    input.focus();
    cx.notify();
  }

  stopEdit() { this.editing?.input.release(); this.editing = null; }

  syncLeadContextDirty(docs = null) {
    const nextDocs = docs ?? (this.leadContextDirty?.docs ?? []);
    this.leadContextDirty = computeLeadPending(this.leadContextBaseline, this.project?.contextProfile, nextDocs);
  }

  dismissLeadContextBanner(cx) {
    this.leadContextBaseline = captureLeadBaseline(this.project?.contextProfile);
    this.leadContextDirty = { dirty: false, items: [], hasConfigChanges: false, hasDocChanges: false, docs: [] };
    this.leadReload = { busy: false, error: "" };
    cx.notify();
  }

  applyContextUpdates(target, updates, cx) {
    if (!this.project || this.ctxSaving || !updates.length) return;
    if (target === "lead" && !this.leadContextBaseline && this.project.contextProfile) {
      this.leadContextBaseline = captureLeadBaseline(this.project.contextProfile);
    }
    const slug = this.project.slug;
    const pSeq = this.projectSeq;
    const machine = this.machine;
    this.ctxSaving = true;
    this.ctxError = "";
    cx.notify();
    cx.spawn(async (cx) => {
      let ok = true;
      for (const u of updates) {
        const { argv, error } = contextConfigArgs(slug, u.key, u.value);
        if (error) { this.ctxError = error; ok = false; break; }
        const res = await nexus(argv, machine);
        if (this.projectSeq !== pSeq || this.project?.slug !== slug || this.machine !== machine) return;
        const raw = parseJson(res);
        if (!raw) { this.ctxError = cliError(res); ok = false; break; }
        this.project = withContextProfile(withBudget(this.project, raw), raw);
        registerRoomSnapshot(slug, { project: this.project, room: this.room, machine });
      }
      this.ctxSaving = false;
      if (target === "lead") {
        this.syncLeadContextDirty();
      }
      if (ok) {
        this.ctxError = "";
        if (target === "worker") {
          this.ctxSaved = "Saved · applies to next worker spawn";
        }
      }
      cx.notify();
    });
  }

  toggleContextSkill(target, skillName, cx) {
    const profile = normalizeContextProfile(this.project?.contextProfile);
    if (!profile || (this.isChief() && target === "lead" && skillName.toLowerCase() === CHIEF_SKILL && profile.lead.resolvedSkills.some((x) => x.toLowerCase() === CHIEF_SKILL))) return;
    const { updates } = toggleSkill(profile, target, skillName);
    this.applyContextUpdates(target, updates, cx);
  }

  toggleContextCategory(target, category, cx) {
    const profile = normalizeContextProfile(this.project?.contextProfile);
    if (!profile) return;
    const { updates } = this.isChief() && target === "lead" ? toggleChiefCategory(profile, category) : toggleCategory(profile, target, category);
    this.applyContextUpdates(target, updates, cx);
  }

  toggleContextTool(target, pattern, cx) {
    const profile = normalizeContextProfile(this.project?.contextProfile);
    if (!profile) return;
    const { updates } = toggleToolPattern(profile, target, pattern);
    this.applyContextUpdates(target, updates, cx);
  }

  toggleContextMcp(target, serverName, cx) {
    const profile = normalizeContextProfile(this.project?.contextProfile);
    if (!profile) return;
    const { updates } = toggleMcpServer(profile, target, serverName);
    this.applyContextUpdates(target, updates, cx);
  }

  resetContextTarget(target, cx) {
    const profile = normalizeContextProfile(this.project?.contextProfile);
    if (!profile) return;
    const updates = resetTargetUpdates(profile, target);
    this.applyContextUpdates(target, updates, cx);
  }

  revertLeadContext(cx) {
    const profile = normalizeContextProfile(this.project?.contextProfile);
    if (!profile || !this.leadContextBaseline) return;
    const updates = revertLeadUpdates(this.leadContextBaseline, profile);
    if (!updates.length) {
      this.syncLeadContextDirty();
      cx.notify();
      return;
    }
    this.applyContextUpdates("lead", updates, cx);
  }

  runLeadCommand(argv, okTitle, okBody, cx) {
    const slug = this.project?.slug;
    if (!slug || this.leadReload.busy) return;
    const pSeq = this.projectSeq;
    const machine = this.machine;
    const seq = ++this.leadReloadSeq;
    this.leadReload = { busy: true, error: "" };
    cx.notify();
    cx.spawn(async (cx) => {
      const res = await nexus(argv, machine, NEXUS_RELOAD_WAIT);
      if (this.leadReloadSeq !== seq || this.projectSeq !== pSeq || this.project?.slug !== slug || this.machine !== machine) return;
      const raw = parseJson(res);
      if (!raw) {
        this.leadReload = { busy: false, error: cliError(res) };
        cx.notify();
        return;
      }
      const parsed = normalizeReloadLeadResult(raw, slug);
      if (!parsed.ok) {
        this.leadReload = { busy: false, error: parsed.error };
        cx.notify();
        return;
      }
      this.leadReload = { busy: false, error: "" };
      this.leadContextBaseline = captureLeadBaseline(this.project?.contextProfile);
      this.refreshLeadBaselineOnLoad = true;
      this.leadContextDirty = { dirty: false, items: [], hasConfigChanges: false, hasDocChanges: false, docs: [] };
      notify({ title: okTitle, body: okBody(parsed), level: "info" });
      this.load(cx, true);
      cx.notify();
    });
  }

  reloadLeadContext(cx) {
    const { argv, error } = leadReloadArgs(this.project?.slug);
    if (error) { this.leadReload = { busy: false, error }; cx.notify(); return; }
    const who = this.isChief() ? "Chief" : "Lead";
    this.runLeadCommand(argv, `Reloaded ${who}`, (parsed) => parsed.terminal ? `Started fresh ${who} in ${parsed.terminal}.` : `Started fresh ${who}.`, cx);
  }

  wakeLeadContext(cx) {
    const { argv, error } = leadWakeArgs(this.project?.slug);
    if (error) { this.leadReload = { busy: false, error }; cx.notify(); return; }
    const who = this.isChief() ? "Chief" : "Lead";
    this.runLeadCommand(argv, `Started ${who}`, (parsed) => parsed.terminal ? `${who} running in ${parsed.terminal}.` : `${who} started with updated context.`, cx);
  }

  /** Whether an edit of another file than `id` has unsaved text, and says so; one without ends. */
  keepsEdit(id) {
    if (!this.fileEdit || this.fileEdit.id === id) return false;
    if (!this.fileEdit.dirty) { this.stopFileEdit(); return false; }
    this.sayUnsaved();
    return true;
  }

  sayUnsaved() { notify({ title: "Finish the open edit first", body: `${this.fileEdit.file.name} has unsaved changes.`, level: "warning" }); }

  beginFileEdit(node, cx) {
    if (!node?.editable || node.exists === false || node.kind !== "file" || this.machine || this.keepsEdit(node.id)) return;
    if (this.fileEdit?.dirty) return;
    this.stopFileEdit();
    // A crew role's files aren't in the tree previewNode looks in.
    this.externalPreviewNode = node;
    const edit = { id: node.id, node, file: node.data ?? { name: node.name, abs: node.path }, original: null, editor: null, loading: true, dirty: false, saving: false, error: "" };
    this.fileEdit = edit;
    const keepSplit = this.tab === "context" && this.width >= CONTEXT_SPLIT_WIDTH && !this.browser.isExpanded();
    if (!this.browser.isPreviewOpen() || this.browser.previewNode()?.id !== node.id) {
      this.browser.openPreview(node, cx, { expanded: !keepSplit, mode: "edit" });
    } else {
      if (!keepSplit) this.browser.setExpanded(true, cx);
      this.browser.setPreviewMode("edit", cx);
    }
    cx.notify();
    cx.spawn(async (cx) => {
      const text = await readTextFile(edit.file.abs, { on: this.machine }).catch((e) => { edit.error = String(e?.message ?? e); return null; });
      if (this.fileEdit !== edit) return;
      edit.loading = false;
      if (text == null) {
        if (!edit.error) edit.error = "It doesn't exist yet.";
        cx.notify();
        return;
      }
      edit.original = text;
      edit.editor = EditorState.new({
        value: text,
        soft_wrap: true,
        font_family: mono(),
        font_size: 12,
        language: edit.file.previewMode === "json" ? "json" : "markdown",
      });
      edit.editor.on("change", (_e, cx) => { edit.dirty = edit.editor.value() !== edit.original; cx.notify(); });
      edit.editor.focus();
      cx.notify();
    });
  }

  saveFileEdit(cx) {
    const s = this.fileEdit;
    if (!s?.editor || s.saving) return;
    const text = s.editor.value(), pSeq = this.projectSeq;
    s.saving = true; s.error = ""; cx.notify();
    cx.spawn(async (cx) => {
      try {
        await writeTextFile(s.file.abs, text, s.original);
        if (this.closed || this.projectSeq !== pSeq) return;
        s.original = text; s.dirty = false; s.saving = false;
        if (isLeadContextDoc(s.file, this.project) || (this.isChief() && s.file.harnessFile)) {
          const prevDocs = this.leadContextDirty?.docs ?? [];
          const nextDocs = prevDocs.includes(s.file.name) ? prevDocs : [...prevDocs, s.file.name];
          this.syncLeadContextDirty(nextDocs);
        }
        if (this.fileEdit === s) {
          this.stopFileEdit();
          this.browser.setPreviewText(text);
          this.browser.setPreviewMode("preview", cx);
          this.browser.focusList();
        }
        this.readContextRole(cx);
        this.load(cx);
        this.syncSavedRole(s.file, text, cx);
      } catch (e) {
        s.error = /stale|match|changed/i.test(String(e?.message ?? e))
          ? "It changed on disk since it opened. Close and open it again."
          : String(e?.message ?? e);
        s.saving = false;
      }
      cx.notify();
    });
  }

  cancelFileEdit(cx) {
    this.stopFileEdit();
    this.browser.setPreviewMode("preview", cx);
    this.browser.focusList();
    cx.notify();
  }

  stopFileEdit() {
    this.fileEdit?.editor?.release();
    this.fileEdit = null;
  }

  openOut(target) {
    if (!target) return;
    cx_open(target, this.machine);
  }

  openValidatedUrl(url) {
    const clean = safeHttpUrl(url);
    if (!clean) return;
    cx_open(clean, null, urlOpeners(clean));
  }

  async inboxLinks(projectPath = this.project?.plannotatorPath ?? "", machine = this.machine) {
    if (!this.inbox.base) {
      const raw = await readTextFile(`${home()}/.plannotator/inbox/inbox.json`, { on: machine }).catch(() => null);
      let cfg = null; try { cfg = JSON.parse(raw ?? ""); } catch { cfg = null; }
      const local = typeof cfg?.url === "string" ? cfg.url.replace(/\/+$/, "") : "", tail = typeof cfg?.tailscale?.url === "string" ? cfg.tailscale.url.replace(/\/+$/, "") : "";
      this.inbox.base = (machine ? tail || local : local || tail) || null;
    }
    // Asked again when it isn't among those known: it may have been added since.
    if (!plannotatorProjectId(this.inbox.ids, projectPath)) this.inbox.ids = parseJson(await exec("plannotator", ["inbox", "projects", "--json"], { on: machine, timeout: NEXUS_WAIT }).catch(() => null));
    return { base: this.inbox.base, id: plannotatorProjectId(this.inbox.ids, projectPath) };
  }

  openPlannotator(cx, where) {
    const projectPath = this.project?.plannotatorPath ?? "";
    const fallbackBoard = (this.project?.board?.boardUrl ?? "").replace(/\/?#.*$/, "").replace(/\/+$/, "") || null;
    const machine = this.machine;
    cx.spawn(async () => {
      const links = await this.inboxLinks(projectPath, machine);
      const base = links.base || fallbackBoard, id = links.id;
      const url = where === "board" ? boardUrl(base, id) : where === "inbox" ? inboxUrl(base, id)
        : where?.thread ? threadUrl(base, id, where.thread) : where?.card ? cardBoardUrl(base, id, where.card) : null;
      if (url) cx_open(url, null, urlOpeners(url)); else notify({ title: "Plannotator unavailable", body: "The Plannotator Inbox isn't running here.", level: "warning" });
    });
  }

  firstStopId() {
    if (!this.project && this.isChief()) return "nexus-project-chief-refresh";
    const lead = this.project ? resolveLead(this.project, this.room, terminals()) : null;
    return lead?.agent ? "nexus-project-lead-strip" : "nexus-project-budget-head";
  }

  render(cx) {
    if (this.overlayKind) return renderOverlay(this, cx);
    const t = theme();
    const expanded = ["context", "artifacts"].includes(this.tab) && this.browser.isExpanded();
    const root = focusRoot(this, v_flex().id("nexus-project").relative().size_full().min_h(0).min_w(0).overflow_hidden().bg(t.background).text_color(t.foreground).text_size(13)
      .track_focus(this.handle)
      .on_mouse_down("left", () => { if (!this.editing && !this.fileEdit && this.tab === "config") this.handle.focus(); })
      .on_size_change((size, cx) => {
        const w = size.width / zoom();
        if (Math.abs(w - this.width) > 1) {
          this.width = w;
          lastWidth = w;
          cx.notify();
        }
      })
      .on_key_down((e, cx) => {
        if ((e.keystroke === "tab" || e.keystroke === "shift-tab") && !this.fs?.handles?.size && !this.editing && !this.fileEdit) {
          enter(this, cx, this.firstStopId());
          cx.stop_propagation();
          return;
        }
        if (e.keystroke === "escape" && this.agentFilterOpen) {
          this.agentFilterOpen = false;
          focusStop(this, "nexus-agent-filter-btn");
          cx.stop_propagation();
          cx.notify();
          return;
        }
        if (e.keystroke === "escape" && this.editing) {
          const wasKey = this.editing.key;
          this.stopEdit();
          if (this.fs?.keyboard) focusStop(this, this.tab === "context" ? "nexus-ctx-model-edit" : `nexus-project-key-${wasKey}-value`);
          cx.stop_propagation(); cx.notify(); return;
        }
        if (e.keystroke === "escape" && this.picking) {
          const wasKey = this.picking;
          this.picking = null;
          if (this.fs?.keyboard) focusStop(this, `nexus-project-key-${wasKey}-value`);
          cx.stop_propagation(); cx.notify(); return;
        }
        if (e.keystroke === "cmd-s" && this.fileEdit) { this.saveFileEdit(cx); cx.stop_propagation(); return; }
        if (e.keystroke === "escape" && this.tab === "crew" && (this.crewForm || this.crewSchedule)) { this.closeCrewForm(cx); cx.stop_propagation(); return; }
        if (this.tab === "context" && this.ctxFinding && e.keystroke === "escape") { this.ctxSkillInput.set_value(""); this.browser.listFocus?.focus(); cx.stop_propagation(); cx.notify(); return; }
        if (this.tab === "context" && (this.editing || this.ctxFinding)) return;
        // The file tree's keys, where it is drawn: elsewhere they would move a selection nobody sees.
        if (this.tab === "context" && (this.ctxTarget === "project" || this.browser.isPreviewOpen() || e.keystroke === "escape") && this.browser.key(e, cx)) cx.stop_propagation();
      }));
    if (!this.at) return root.child(this.empty(t, "No project here", "Focus a terminal of a nexus project, or one in its folder or space."));
    const p = this.project;
    // Its Overview is another read than the project's, so it stands without it.
    if (!p && this.isChief()) return root.child(renderChiefHead(this, t, this.chief)).child(this.toggle(t))
      .child(this.tab === "overview" ? renderChief(this, t) : this.problem ? this.empty(t, "Couldn't read the Chief's project", this.problem) : this.empty(t, "Loading the Chief's project…", "", true));
    if (!p) {
      if (this.problem) return root.child(this.empty(t, "Couldn't read the project", this.problem));
      const skelHeader = h_flex().id("nexus-project-card-skel").flex_none().w_full().min_w(0).h(40).px(12).items_center().gap(12)
        .child(div().w(120).h(14).rounded(4).bg(alpha(t.foreground, "10")))
        .child(div().flex_1())
        .child(div().w(108).h(20).rounded(6).bg(alpha(t.foreground, "0a")));
      return root.child(skelHeader).child(this.toggle(t)).child(this.empty(t, `Loading ${this.at.slug}…`, "", true));
    }
    const liveTerms = terminals();
    this.liveKey = liveKey(liveTerms);
    return root
      .child(this.headerChrome(t, p, liveTerms))
      .when(!expanded, (el) => el.child(this.toggle(t)))
      .when(this.tab === "overview", (el) => el.child(renderChief(this, t)))
      .when(this.tab === "artifacts", (el) => el.child(this.browser.render(t, cx)))
      .when(this.tab === "cards", (el) => el.child(div().id("nexus-project-cards-body").flex_1().min_h(0).overflow_y_scrollbar().child(this.cards(t, p, liveTerms))))
      .when(this.tab === "agents", (el) => el.child(this.agentsTab(t, p, liveTerms)))
      .when(this.tab === "crew", (el) => el.child(renderScheduleTab(this, t, p, liveTerms)))
      .when(this.tab === "context", (el) => el.child(renderContextTab(this, t, p, liveTerms, cx).track_focus(this.browser.listFocus)))
      .when(this.tab === "changelog", (el) => el.child(renderChangelogTab(this, t)))
      .when(this.tab === "config", (el) => el.child(div().id("nexus-project-body").flex_1().min_h(0).overflow_y_scrollbar().child(this.config(t, p))));
  }

  empty(t, title, hint, loading = false) {
    return blank(t, "nexus-project-empty", { icon: `${MOD}/icons/${loading ? "loader-circle" : "nexus-warp"}.svg`, color: loading ? t.working : undefined, title, hint });
  }

  icon(t, id, icon, label, act, on = false, below = false) {
    return tipped(this, t, id, label, kbdBtn(this, t, id, button(t, id, { icon: `${MOD}/icons/${icon}.svg`, label, on, hot: this.hot === id })
      .cursor_pointer()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); act(cx); })), { below });
  }

  // One row shape for Tasks and Sessions: a floating rounded highlight and no rules between rows.
  rowShell(t, id, selected = false) {
    return v_flex().id(id).relative().flex_none().mx(8).px(10).py(8).rounded(8)
      .when(selected, (el) => el.bg(alpha(t.foreground, "12")))
      .when(!selected, (el) => el.hover((s) => s.bg(alpha(t.foreground, "08"))));
  }

  pill(t, id, label, count, on, act, dotColor = null) {
    return kbdStop(this, t, id, h_flex().id(id).h(24).px(8).gap(4).flex_none().items_center().rounded(6).cursor_pointer().text_size(12).font_medium()
      .text_color(on ? t.foreground : t.dim)
      .when(on, (el) => el.bg(alpha(t.foreground, "12")))
      .when(!on, (el) => el.hover((s) => s.text_color(t.foreground).bg(alpha(t.foreground, "08"))))
      .role("tab").aria_selected(on).accessibility_label(count != null ? `${label} (${count})` : label)
      .on_click((_e, cx) => { act(cx); cx.notify(); })
      .child(div().whitespace_nowrap().child(label))
      .when(count != null, (el) => el.child(tally(t, count)))
      .when(Boolean(dotColor), (el) => el.child(dot(dotColor))), 6);
  }

  searchField(t, id, input, focused = false) {
    return field(t, id, { icon: `${MOD}/icons/search.svg`, focused })
      .child(Input.new(input).flex_1().h_full().text_size(12).text_color(t.foreground))
      .when(Boolean(input.value()), (el) => el.child(kbdBtn(this, t, `${id}-clear`, clearButton(t, `${id}-clear`, `${MOD}/icons/x.svg`, "Clear search", (cx) => { input.set_value(""); cx.notify(); }), { size: "tiny" })));
  }

  groupHead(t, title) { return sectionHead(t, null, title, { px: 18 }); }

  // The project bar: its name, its Lead, and what the page can't do itself. The context budget speaks up only when it is a problem.
  headerChrome(t, p, liveTerms) {
    const who = this.isChief() ? "Chief" : "Lead", lead = resolveLead(p, this.room, liveTerms), agent = lead?.agent;
    const leadTip = lead ? [agent?.title || who, lead.terminal, agent?.status].filter(Boolean).join(" · ") : `No active ${who}`;
    const over = budgetLevel(p.budget) === "over" || Boolean(overBudgetText(p.budget)), crowded = over || budgetLevel(p.budget) === "warn" || p.budget.warnings.length > 0;
    const pressed = (id, label, act) => h_flex().id(id).h(28).px(8).gap(6).flex_none().items_center().rounded(8).text_size(12)
      .when(Boolean(act), (el) => el.cursor_pointer().hover((s) => s.bg(alpha(t.foreground, "0a"))).role("button").accessibility_label(label).on_click((_e, cx) => { act(cx); cx.notify(); }));

    const leadEl = pressed("nexus-project-lead-strip", `Inspect ${who}: ${leadTip}`, agent && (() => openAgentInspector({ slug: p.slug, taskId: agent.taskId, machine: this.machine })))
      .text_color(lead ? t.muted : t.dim)
      .when(Boolean(lead), (el) => el.child(dot(STATUS_COLOR[lead.status] ?? (lead.live ? OK : t.dim))))
      .child(lead ? who : `No ${who}`);
    return h_flex().id("nexus-project-card").flex_none().w_full().min_w(0).overflow_hidden().h(40).px(12).gap(8).items_center()
      .child(tipped(this, t, "nexus-project-name", `${p.name || p.slug} (${p.slug})`, div().min_w(0).truncate().text_size(13).font_semibold().child(p.name || p.slug), { grow: true, below: true }))
      .when(crowded, (el) => el.child(tipped(this, t, "nexus-project-budget-alert", overBudgetText(p.budget) || p.budget.warnings[0] || `${formatTokensDetail(p.budget.total)} of ${formatTokensDetail(p.budget.limit || LIMIT)}`,
        kbdStop(this, t, "nexus-project-budget-alert", pressed("nexus-project-budget-alert", "Show what the context budget goes to", (cx) => { this.setTab("context", cx); this.selectContextTarget("lead", cx); })
          .text_color(over ? OVER : WARN).child(over ? "Context over budget" : "Context nearly full"), 8), { below: true })))
      .child(tipped(this, t, "nexus-project-lead-strip", leadTip, agent ? kbdStop(this, t, "nexus-project-lead-strip", leadEl, 8) : leadEl, { below: true }))
      .child(h_flex().flex_none().items_center().gap(4)
        .child(this.icon(t, "nexus-project-board", "kanban", "Open Board", (cx) => this.openPlannotator(cx, "board"), false, true))
        .child(this.icon(t, "nexus-project-inbox", "inbox", "Open Inbox", (cx) => this.openPlannotator(cx, "inbox"), false, true))
        .child(this.icon(t, "nexus-project-config-gear", "settings", this.tab === "config" ? "Back from Config" : "Project config",
          (cx) => { this.setTab(this.tab === "config" ? this.lastMainTab : "config", cx); cx.notify(); }, this.tab === "config", true))
        .child(this.icon(t, "nexus-project-refresh", this.spinning ? "loader-circle" : "refresh-cw", "Refresh", (cx) => { this.roomExhausted = false; this.load(cx, true); if (this.tab === "overview") this.chiefState.refresh(cx); }, false, true)));
  }

  // Primary navigation: Tasks | Sessions | Crew | Context | Changelog on one hairline (Config lives in the header gear).
  // Their keys stay `cards` and `agents`, as nexus's fields and the `tab:` commands name them.
  toggle(t) {
    // All five fit at 360.
    const tight = this.width < 420;
    const list = this.tabs();
    const tab = (id, label) => {
      const on = this.tab === id, tabId = `nexus-project-tab-${id}`;
      return kbdStop(this, t, tabId, h_flex().id(tabId).relative().h(32).px(tight ? 6 : 8).flex_none().items_center().justify_center()
        .cursor_pointer().text_size(12).font_medium()
        .text_color(on ? t.foreground : t.dim)
        .when(!on, (el) => el.hover((s) => s.text_color(t.foreground)))
        .role("tab").aria_selected(on).accessibility_label(label)
        .on_click((_e, cx) => { this.setTab(id, cx); cx.notify(); })
        .child(div().whitespace_nowrap().child(label))
        .when(on, (el) => el.child(div().id(`${tabId}-bar`).absolute().bottom(0).left(tight ? 6 : 8).right(tight ? 6 : 8).h(1).bg(t.foreground))), 6);
    };

    return h_flex().id("nexus-project-toggle").flex_none().w_full().min_w(0).overflow_hidden().h(32).px(8).gap(tight ? 0 : 4).items_center()
      .border_b(1).border_color(alpha(t.border, "b0"))
      .on_key_down((e, cx) => {
        if (e.keystroke !== "left" && e.keystroke !== "right") return;
        const cur = onStop(this);
        const idx = list.findIndex(([id]) => `nexus-project-tab-${id}` === cur);
        if (idx < 0) return;
        const next = list[(idx + (e.keystroke === "right" ? 1 : -1) + list.length) % list.length][0];
        this.setTab(next, cx);
        focusStop(this, `nexus-project-tab-${next}`);
        cx.stop_propagation();
        cx.notify();
      })
      .children(list.map(([id, label]) => tab(id, label)));
  }

  // ---- Tasks (the Board's open cards) ----

  cards(t, p, liveTerms) {
    const b = p.board;
    const note = (id, title, hint = "", icon = "kanban") => blank(t, `nexus-project-cards-${id}`, { icon: `${MOD}/icons/${icon}.svg`, title, hint, inline: true });
    const footer = b.uncardedWorkers > 0
      ? div().id("nexus-project-uncarded").px(18).pt(4).pb(12).text_size(12).text_color(t.dim).child(b.uncardedWorkers === 1 ? "1 live worker has no task" : `${b.uncardedWorkers} live workers have no task`)
      : null;
    const highlightedCard = this.highlightCard ? (b.cards.find((c) => c.id === this.highlightCard) || null) : null;
    const focusAction = (id, label, act) => kbdStop(this, t, id, div().id(id).h(20).px(6).flex().flex_none().items_center().rounded(4).cursor_pointer()
      .text_color(t.muted).hover((s) => s.text_color(t.foreground).bg(alpha(t.foreground, "10")))
      .role("button").accessibility_label(label)
      .on_click((_e, cx) => { act(cx); cx.notify(); }).child(label), 4);
    const body = v_flex().id("nexus-project-cards").pt(6).pb(10)
      .when(Boolean(this.highlightCard), (el) => el.child(h_flex().id("nexus-project-card-focus-bar").pl(18).pr(12).pb(6).gap(4).items_center().text_size(12)
        .child(div().id("nexus-project-card-focus-text").flex_1().min_w(0).truncate().text_color(t.muted)
          .child(highlightedCard ? `Highlighted: ${highlightedCard.title}` : b.available ? `${this.highlightCard} is closed` : this.highlightCard))
        .child(focusAction("nexus-project-card-focus-board", "Open on Board", (cx) => this.openPlannotator(cx, { card: this.highlightCard })))
        .child(focusAction("nexus-project-card-focus-clear", "Clear", () => { this.highlightCard = ""; }))));
    const withFooter = (el) => footer ? el.child(footer) : el;
    if (!b.available) return withFooter(body.child(note("offline", "Board offline", "Plannotator didn't answer.", "inbox")));
    if (b.legacy) return withFooter(body.child(note("legacy", "No task details from this nexus", "Update nexus to see them.")));
    const groups = this.cardGroups(b);
    if (!groups.length) return withFooter(body.child(note("none", "No open tasks")));
    const now = Date.now();
    const groupNode = (g) => v_flex().id(`nexus-project-cards-${g.key}`).flex_none().gap(2).pb(8)
      .child(this.groupHead(t, g.title))
      .children(g.cards.map((c) => this.cardRow(t, p, c, now, liveTerms)));
    // Wide: the groups stand side by side as the Board's columns, so the width carries structure instead of one long row.
    if (this.width >= SPLIT_WIDTH && groups.length > 1) {
      return withFooter(body.child(h_flex().id("nexus-project-cards-columns").w_full().items_start()
        .children(groups.map((g) => v_flex().id(`nexus-project-cards-col-${g.key}`).flex_1().min_w(0)
          .child(groupNode(g))))));
    }
    return withFooter(body.children(groups.map(groupNode)));
  }

  chip(t, id, text, tip, act, color = null) {
    return tipped(this, t, id, tip, kbdStop(this, t, id, chipOf(t, id, text, act, { color, mono: false }), 4));
  }

  // A press opens the task on the Board. One line says where it stands: what it asks, else what was last heard.
  cardRow(t, p, c, now, liveTerms) {
    const id = `nexus-project-card-${c.id}`, age = relAge(c.heardAt, now), highlighted = this.highlightCard === c.id;
    const sessions = agentsForCard(this.room.agents, c.id).length, line = c.you || c.say;
    // A closed worker is one of its sessions. Another machine's terminals can't be looked up by the Board's address.
    const workers = c.workers.filter((w) => this.machine || isTerminalLive(w.terminal, liveTerms));
    const open = (w) => {
      const matched = matchCardWorkerAgent(agentsForCard(this.room.agents, c.id), this.room.agents, w.terminal, liveTerms);
      if (matched) openAgentInspector({ slug: p.slug, taskId: matched.taskId, machine: this.machine });
      else if (isTerminalLive(w.terminal, liveTerms)) run("agent.focus", { terminal: w.terminal });
      else notify({ title: "Terminal no longer live", body: w.terminal, level: "info" });
    };
    return this.rowShell(t, id).gap(4).cursor_pointer()
      .when(highlighted, (el) => el.bg(alpha(t.accent, "18")))
      .role("button").accessibility_label(`Open on the Board: ${c.title}`)
      .on_click((_e, cx) => this.openPlannotator(cx, { card: c.id }))
      .child(h_flex().id(`${id}-top`).h(20).items_center().gap(8)
        .child(tipped(this, t, `${id}-title`, [c.title, c.initiative, columnLabel(c.column)].filter(Boolean).join(" · "), div().min_w(0).truncate().text_size(13).font_medium().child(c.title), { grow: true }))
        .when(Boolean(age), (el) => el.child(tipped(this, t, `${id}-age`, c.stale ? "Stale: no word in a while" : "Last heard", h_flex().min_w(26).flex_none().justify_end().font_family(mono()).text_size(11).text_color(c.stale ? WARN : t.dim).child(age))))
        .when(Boolean(c.threadId), (el) => el.child(this.icon(t, `${id}-thread`, "inbox", "Open its thread", (cx) => this.openPlannotator(cx, { thread: c.threadId })))))
      .when(Boolean(line), (el) => el.child(tipped(this, t, `${id}-line`, c.you ? c.say : "", div().min_w(0).text_size(12).line_height("17px").text_color(c.you ? t.foreground : t.muted).child(line), { shrink: true })))
      .when(workers.length > 0 || sessions > 0, (el) => el.child(h_flex().id(`${id}-chips`).pt(2).flex_wrap().gap(4)
        .children(workers.map((w, i) => this.chip(t, `${id}-w-${i}`, w.name || w.terminal, [w.terminal, w.status].filter(Boolean).join(" · "), () => open(w), ["blocked", "failed"].includes(w.status) ? WARN : null)))
        .when(sessions > 0, (e) => e.child(this.chip(t, `${id}-agents`, `${sessions} session${sessions === 1 ? "" : "s"}`, "", (cx) => {
          this.agentQueryInput.set_value("");
          this.agentFilter = { status: "all", role: "all", cardId: c.id };
          this.setTab("agents");
          cx.notify();
        })))));
  }

  // ---- Sessions (nexus room's agents) ----

  // Clockwork's reminders to this project's terminals: folded by its head, each row's actions in the time's place on hover.
  remindersSection(t, p) {
    const list = p.reminders ?? [], now = Date.now(), open = this.open.has("reminders");
    this.reminderClock = this.tab === "agents" ? remindersClock(list, now) : Infinity;
    if (!list.length) return null;
    return v_flex().id("nexus-project-reminders").flex_none().gap(2).mb(8)
      .child(kbdStop(this, t, "nexus-project-reminders-head", sectionHead(t, "nexus-project-reminders-head", "Reminders", { px: 18, arrow: `${MOD}/icons/chevron-${open ? "down" : "right"}.svg`,
        toggle: (cx) => { if (open) this.open.delete("reminders"); else this.open.add("reminders"); cx.notify(); } })
        .accessibility_label(`${open ? "Hide" : "Show"} reminders`), 6))
      .when(open, (el) => el.children(list.map((r) => this.reminderRow(t, r, now))));
  }

  reminderRow(t, r, now) {
    const id = `nexus-reminder-${r.id}`, key = `remind:${r.id}`, busy = this.busy.has(key), error = this.rowError[key];
    const armed = this.reminderArmed === r.id, paused = r.status === "paused", over = this.hoveredReminder === r.id;
    const showActs = over || within(this, [id, `${id}-snooze`, `${id}-pause`, `${id}-resume`, `${id}-cancel`]);
    const when = reminderWhen(r, now), expiry = reminderExpiry(r, now);
    const act = (verb, icon, label) => this.icon(t, `${id}-${verb}`, icon, label, (cx) => this.remindAction(verb, r.id, cx));
    // A cancelled reminder can't come back, so it takes a second press.
    const cancel = this.icon(t, `${id}-cancel`, "x", armed ? "Press again to cancel" : "Cancel reminder", (cx) => {
      if (armed) { this.remindAction("cancel", r.id, cx); return; }
      this.reminderArmed = r.id;
      cx.notify();
    }, armed);
    const focus = () => (r.alive ? run("agent.focus", { terminal: r.terminal }) : notify({ title: "Terminal no longer live", body: r.terminal, level: "info" }));
    return kbdStop(this, t, id, this.rowShell(t, id).gap(3)
      .when(Boolean(r.terminal), (el) => el.cursor_pointer().role("button").accessibility_label(`Focus ${r.terminal}: ${r.message}`).on_click(focus))
      .when(!r.terminal, (el) => el.role("group").accessibility_label(`Reminder: ${r.message}`))
      .on_hover((on, cx) => {
        if (on) this.hoveredReminder = r.id;
        else if (this.hoveredReminder === r.id) { this.hoveredReminder = ""; this.reminderArmed = ""; }
        cx.notify();
      })
      .child(h_flex().h(20).items_center().gap(8)
        .child(tipped(this, t, `${id}-message`, [r.message, expiry].filter(Boolean).join(" · "), div().min_w(0).truncate().text_size(TEXT.title).text_color(paused ? t.dim : t.foreground).child(r.message), { grow: true }))
        .when(!showActs && Boolean(r.terminal), (el) => el.child(div().id(`${id}-terminal`).flex_none().text_size(TEXT.label).text_color(r.alive ? t.dim : WARN).child(r.alive ? r.terminal : `${r.terminal} closed`)))
        .when(!showActs, (el) => el.child(div().id(`${id}-when`).flex_none().whitespace_nowrap().font_family(mono()).text_size(TEXT.label).text_color(when === "due" ? t.accent : t.dim).child(when)))
        .when(showActs && busy, (el) => el.child(svg(`${MOD}/icons/loader-circle.svg`).size(12).flex_none().text_color(t.dim)))
        .when(showActs && !busy, (el) => el.child(h_flex().id(`${id}-acts`).flex_none().items_center().gap(4)
          .when(r.status === "active", (e) => e.child(act("snooze", "alarm-clock", "Snooze reminder 15m")))
          .child(paused ? act("resume", "play", "Resume reminder") : act("pause", "pause", "Pause reminder"))
          .child(cancel))))
      .when(Boolean(error), (el) => el.child(div().id(`${id}-error`).text_size(TEXT.label).text_color(OVER).child(error))), 8);
  }

  agentsTab(t, p, liveTerms) {
    const query = this.agentQueryInput.value();
    const live = this.liveKey ?? liveKey(liveTerms);
    const counts = this.roomCounts(this.room.agents, live, liveTerms);
    const { status, role, cardId } = this.agentFilter;
    const groups = this.agentGroups(this.room.agents, live, query, status, role, cardId, liveTerms);
    const hasFilter = Boolean(query.trim() || this.agentFilter.status !== "all" || this.agentFilter.role !== "all" || this.agentFilter.cardId);

    const f = this.agentFilter;
    const activeFilters = (f.status !== "all" ? 1 : 0) + (f.role !== "all" ? 1 : 0);
    const filterIds = ["nexus-af-all", "nexus-af-active", ...(counts.blocked > 0 ? ["nexus-af-blocked"] : []), ...(counts.failed > 0 ? ["nexus-af-failed"] : []), "nexus-af-done", "nexus-ar-all", "nexus-ar-lead", "nexus-ar-worker", "nexus-ar-crew", ...(activeFilters > 0 ? ["nexus-af-reset"] : [])];
    const filterRow = (id, label, active, act) => kbdStop(this, t, id, h_flex().id(id).h(28).px(8).gap(8).items_center().rounded(6).cursor_pointer()
      .text_size(12).text_color(active ? t.foreground : t.muted)
      .when(active, (el) => el.bg(alpha(t.foreground, "0f")))
      .when(!active, (el) => el.hover((s) => s.bg(alpha(t.foreground, "08")).text_color(t.foreground)))
      .role("button").accessibility_label(label)
      .on_click((_e, c) => { act(); this.agentFilterOpen = false; if (this.fs?.keyboard) focusStop(this, "nexus-agent-filter-btn"); c.notify(); })
      .child(div().flex_1().truncate().child(label))
      .when(active, (el) => el.child(svg(`${MOD}/icons/check.svg`).size(12).flex_none().text_color(t.accent))), 6);
    const statusRow = (key, label, count) => filterRow(`nexus-af-${key}`, `${label} (${count})`, f.status === key, () => { f.status = key; });
    const roleRow = (key, label) => filterRow(`nexus-ar-${key}`, label, f.role === key, () => { f.role = key; });
    const summary = [f.status !== "all" ? f.status : "", f.role === "lead" ? "Lead" : f.role === "worker" ? "Workers" : f.role === "crew" ? "Crew" : ""].filter(Boolean).join(" · ");

    const filterOn = activeFilters > 0 || this.agentFilterOpen;
    const filterTrigger = kbdBtn(this, t, "nexus-agent-filter-btn", button(t, "nexus-agent-filter-btn", { icon: `${MOD}/icons/list-filter.svg`, text: summary || undefined, label: "Filter sessions by status or role", on: filterOn, size: "compact" })
      .cursor_pointer().on_hover(glow(this, "nexus-agent-filter-btn")), { size: "compact" })
      .on_key_down((e, c) => {
        if (e.keystroke !== "enter" && e.keystroke !== "space" && e.keystroke !== "down") return;
        this.agentFilterOpen = !this.agentFilterOpen || e.keystroke === "down";
        if (this.agentFilterOpen) focusStop(this, filterIds[0]);
        c.stop_propagation();
        c.notify();
      });

    const filterPopover = Popover.new("nexus-agent-filter-popover").anchor("top_right").open(this.agentFilterOpen)
      .on_open_change((open, c) => { this.agentFilterOpen = open; if (!open && this.fs?.keyboard) focusStop(this, "nexus-agent-filter-btn"); c.notify(); })
      .trigger(filterTrigger)
      .content(v_flex().id("nexus-agent-filter-menu").w(208).p(4).gap(2).rounded(8).border(1).border_color(t.border).bg(t.popover).shadow_xl()
        .on_key_down((e, c) => {
          if (e.keystroke === "escape") { this.agentFilterOpen = false; focusStop(this, "nexus-agent-filter-btn"); c.stop_propagation(); c.notify(); return; }
          if (e.keystroke === "down" || e.keystroke === "up") { moveStop(this, filterIds, e.keystroke === "down" ? 1 : -1, c); c.stop_propagation(); }
        })
        .child(div().px(8).pt(4).pb(2).text_size(10).font_medium().text_color(t.dim).child("Status"))
        .child(statusRow("all", "All", counts.total))
        .child(statusRow("active", "Active", counts.active))
        .when(counts.blocked > 0, (el) => el.child(statusRow("blocked", "Blocked", counts.blocked)))
        .when(counts.failed > 0, (el) => el.child(statusRow("failed", "Failed", counts.failed)))
        .child(statusRow("done", "Done", counts.done))
        .child(div().h(1).my(2).mx(4).bg(t.border))
        .child(div().px(8).pt(2).pb(2).text_size(10).font_medium().text_color(t.dim).child("Role"))
        .child(roleRow("all", "All roles"))
        .child(roleRow("lead", "Lead"))
        .child(roleRow("worker", "Workers"))
        .child(roleRow("crew", "Crew"))
        .when(activeFilters > 0, (el) => el
          .child(div().h(1).my(2).mx(4).bg(t.border))
          .child(filterRow("nexus-af-reset", "Reset filters", false, () => { f.status = "all"; f.role = "all"; }))));

    const searchAndFilters = v_flex().id("nexus-agents-controls").flex_none().px(12).pt(10).pb(6).gap(8)
      .child(h_flex().items_center().gap(6)
        .child(div().flex_1().min_w(0).child(this.searchField(t, "nexus-agents-search", this.agentQueryInput, Boolean(this.querying))))
        .child(tip(this, t, "nexus-agent-filter-btn", "Filter by status or role", filterPopover, { off: this.agentFilterOpen }).flex_none()))
      .when(Boolean(f.cardId), (el) => el.child(h_flex().id("nexus-agents-card-filter").px(2).items_center().gap(6).text_size(12).text_color(t.muted)
        .child(div().flex_1().min_w(0).truncate().child(`Task: ${p.board.cards.find((c) => c.id === f.cardId)?.title ?? f.cardId}`))
        .child(kbdStop(this, t, "nexus-agents-card-filter-clear", div().id("nexus-agents-card-filter-clear").flex_none().px(4).rounded(4).cursor_pointer().text_color(t.dim).hover((s) => s.text_color(t.foreground)).role("button").accessibility_label("Clear task filter")
          .on_click((_e, cx) => { f.cardId = ""; cx.notify(); }).child("Clear"), 4))));

    const listBody = v_flex().id("nexus-agents-list").pt(2).pb(12).gap(2)
      .when(Boolean(this.roomStaleError), (el) => el.child(div().id("nexus-agents-stale").px(18).pb(6).text_size(12).text_color(WARN)
        .child(`Couldn't refresh: ${this.roomStaleError}`)));
    const reminders = this.remindersSection(t, p);
    if (reminders) listBody.child(reminders);

    if (!this.room.available) {
      const projTerms = liveTerms.filter((k) => k?.labels?.project === p.slug);
      const stateNode = this.roomLoading
        ? this.empty(t, "Loading sessions…", "", true)
        : v_flex().id("nexus-agents-unavail").px(16).py(18).gap(8).items_center().text_center()
            .child(svg(`${MOD}/icons/terminal.svg`).size(18).text_color(t.dim))
            .child(div().font_medium().child(this.room.legacy ? "No sessions from this nexus" : "Couldn't read the sessions"))
            .child(div().text_size(12).text_color(t.dim).child(this.room.error || "Update nexus to see them."))
            .when(projTerms.length > 0, (el) => el.child(v_flex().w_full().mt(8).gap(4).text_left()
              .child(div().text_size(11).font_medium().text_color(t.dim).child("Live terminals"))
              .children(projTerms.map((term, i) => h_flex().id(`nexus-legacy-term-${i}`).px(10).py(6).gap(6).items_center().rounded(8).bg(alpha(t.foreground, "08"))
                .child(div().flex_1().min_w(0).truncate().font_family(mono()).text_size(11).child(`${term.address}${term.title ? ` · ${term.title}` : ""}`))
                .child(this.icon(t, `nexus-legacy-peek-${i}`, "eye", "Peek terminal", () => run("terminal.peek", { terminal: term.address })))
                .child(this.icon(t, `nexus-legacy-focus-${i}`, "arrow-up-right", "Focus terminal", () => run("agent.focus", { terminal: term.address })))))));
      return v_flex().id("nexus-project-agents-body").flex_1().min_h(0)
        .when(this.roomLoading, (el) => el.child(searchAndFilters))
        .child(div().flex_1().min_h(0).overflow_y_scrollbar().child(listBody.child(stateNode)));
    }

    const more = this.roomHasMore && f.status !== "active" && h_flex().justify_center().pt(6)
      .child(kbdBtn(this, t, "nexus-agents-more", button(t, "nexus-agents-more", {
        text: this.loadingMore ? "Loading…" : "Load more history",
        size: "xs",
        variant: "outline",
        disabled: this.loadingMore,
        act: (cx) => this.loadMoreAgents(cx),
      }).min_w(130), { disabled: this.loadingMore }));
    if (!groups.length) {
      const emptyNode = v_flex().id("nexus-agents-empty").items_center().gap(6).px(24).py(28).text_center()
        .child(svg(`${MOD}/icons/terminal.svg`).size(18).text_color(t.dim))
        .child(div().font_medium().child(hasFilter ? "No sessions match" : "No sessions yet"))
        .when(hasFilter, (el) => el.child(kbdBtn(this, t, "nexus-agents-clear", button(t, "nexus-agents-clear", {
          text: "Clear filters",
          size: "xs",
          variant: "outline",
          act: (cx) => {
            this.agentQueryInput.set_value("");
            this.agentFilter = { status: "all", role: "all", cardId: "" };
            cx.notify();
          },
        }))))
        .when(Boolean(more), (el) => el.child(more));
      return v_flex().id("nexus-project-agents-body").flex_1().min_h(0)
        .child(searchAndFilters)
        .child(div().flex_1().min_h(0).overflow_y_scrollbar().child(listBody.child(emptyNode)));
    }

    const now = Date.now();
    const isSplit = this.width >= SPLIT_WIDTH;
    const shown = groups.flatMap((g) => g.agents);
    const picked = isSplit ? (shown.find((a) => a.taskId === this.selectedAgentId) ?? shown[0]) : null;
    const list = div().id("nexus-agents-scroll").flex_1().min_h(0).overflow_y_scrollbar()
      .child(
        listBody
          .children(groups.map((g, gi) => v_flex().id(`nexus-agents-group-${g.key}`).flex_none().gap(2).when(gi > 0, (el) => el.mt(8))
            .child(this.groupHead(t, g.title))
            .children(g.agents.map((a) => this.agentRow(t, p, a, now, liveTerms, isSplit, picked?.taskId ?? "", g.key === "active" ? "running" : "done")))))
          .when(Boolean(more), (el) => el.child(more)),
      );
    if (!isSplit) return v_flex().id("nexus-project-agents-body").flex_1().min_h(0).child(searchAndFilters).child(list);
    return h_flex().id("nexus-project-agents-body").flex_1().min_h(0).w_full().overflow_hidden()
      .child(h_flex().id("nexus-agents-split").size_full().min_h(0).items_stretch().overflow_hidden()
        .child(v_flex().id("nexus-agents-rail").w(Math.round(Math.min(440, Math.max(360, this.width * 0.38)))).flex_none().h_full().min_h(0)
          .child(searchAndFilters)
          .child(list))
        .child(this.canvas(t, "nexus-agents-preview-pane")
          .child(div().id("nexus-agents-preview-scroll").size_full().overflow_y_scrollbar().child(this.agentPreview(t, p, picked, now, liveTerms)))));
  }

  resolveAgent(slug, agent, cx) {
    if (!slug || !agent?.taskId || this.resolvingTaskId) return;
    const { argv, error } = roomResolveArgs(slug, agent.taskId, "done");
    if (error) {
      notify({ title: "Couldn't resolve session", body: error, level: "error" });
      return;
    }
    const targetId = agent.taskId;
    const seq = this.projectSeq;
    this.resolvingTaskId = targetId;
    cx.notify();
    cx.spawn(async (cx) => {
      const res = await nexus(argv, this.machine);
      if (this.projectSeq !== seq) return;
      this.resolvingTaskId = "";
      const raw = parseJson(res);
      if (!raw) {
        notify({ title: "Couldn't resolve session", body: cliError(res), level: "error" });
        cx.notify();
        return;
      }
      const parsed = normalizeResolveResult(raw, slug, targetId);
      if (!parsed.ok) {
        notify({ title: "Couldn't resolve session", body: parsed.error, level: "error" });
        cx.notify();
        return;
      }
      this.room = {
        ...this.room,
        agents: this.room.agents.map((a) => (a.taskId === targetId ? { ...a, status: parsed.status, resolutionNote: parsed.note || a.resolutionNote } : a)),
      };
      registerRoomSnapshot(slug, { project: this.project, room: this.room, machine: this.machine });
      notify({ title: `Resolved ${agent.title}`, body: `Marked ${targetId} as ${parsed.status}.`, level: "info" });
      this.load(cx, true);
      cx.notify();
    });
  }

  // Wide Sessions tab: the picked one read beside the list; the floating inspector stays one click away for session and follow-up.
  agentPreview(t, p, a, now, liveTerms) {
    if (!a) return div();
    const col = STATUS_COLOR[a.status] ?? t.dim;
    const live = isAgentLive(a, liveTerms);
    const dur = formatDuration(a.startedAt, a.finishedAt, now);
    const open = (tab, followUp = false) => openAgentInspector({ slug: p.slug, taskId: a.taskId, tab, followUp, machine: this.machine });
    const meta = [roleLabel(a), a.terminal && `${a.terminal}${live ? "" : " (closed)"}`, a.model || a.harness, dur].filter(Boolean).join(" · ");
    const section = (label) => sectionLabel(t, label);
    const prose = (id, text) => markdownProse(id, text, { color: alpha(t.foreground, "d9") });
    const act = (id, text, fn, tip = "") => tipped(this, t, id, tip, kbdBtn(this, t, id, button(t, id, { text, label: text, size: "xs", surface: "card", variant: "outline", hot: this.hot === id })
      .cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); fn(cx); })));

    return v_flex().id(`nexus-agent-preview-${a.taskId}`).w_full().max_w(688).mx_auto().px(24).pt(20).pb(28).gap(16)
      .child(v_flex().gap(8)
        .child(div().id("nexus-agent-preview-title").text_size(18).font_semibold().line_height("24px").child(a.title))
        .child(h_flex().items_center().gap(8).flex_wrap().text_size(12)
          .child(div().id("nexus-ap-status").font_medium().text_color(col).child(a.status))
          .child(div().id("nexus-ap-meta").min_w(0).text_color(t.muted).child(meta))
          .when(isCrewAgent(a), (el) => el.child(crewBadges(this, t, "nexus-ap-crew", a)))))
      .child(h_flex().gap(6).flex_wrap().items_center()
        .child(act("nexus-ap-open", "Open inspector", () => open("overview")))
        .when(live, (el) => el.child(act("nexus-ap-peek", "Peek terminal", () => run("terminal.peek", { terminal: a.terminal }))))
        .child(act("nexus-ap-follow", "Follow-up", () => open("overview", true)))
        .when(!live && a.status === "blocked", (el) => el.child(act("nexus-ap-resolve", this.resolvingTaskId === a.taskId ? "Resolving…" : "Resolve", (cx) => this.resolveAgent(p.slug, a, cx))))
        .when(Boolean(a.cardId), (el) => el.child(act("nexus-ap-card", "Open task", (cx) => this.openPlannotator(cx, { card: a.cardId }), a.cardTitle || a.cardId))))
      .when(Boolean(a.resolutionNote), (el) => el.child(v_flex().gap(4).child(section("Resolution")).child(prose("nexus-ap-resolution", a.resolutionNote))))
      .when(a.artifacts.length > 0, (el) => el.child(v_flex().id("nexus-ap-artifacts").gap(6).child(section("Artifacts"))
        .child(h_flex().flex_wrap().gap(4)
          .children(a.artifacts.map((rel, i) => this.chip(t, `nexus-ap-art-${i}`, rel.split("/").at(-1), rel, (cx) => this.openFile(rel, cx)))))))
      .when(Boolean(a.report), (el) => el.child(v_flex().gap(6).child(section("Report")).child(prose("nexus-ap-report", a.report))))
      .when(Boolean(a.brief), (el) => el.child(v_flex().gap(6).child(section("Brief")).child(prose("nexus-ap-brief", a.brief))))
      .when(!a.brief && !a.report && !a.artifacts.length, (el) => el.child(
        div().text_size(12).text_color(t.dim).child("Nothing recorded yet.")));
  }

  // One line: a status or verdict only when it isn't the one its group implies (`usual`).
  agentRow(t, p, a, now, liveTerms, isSplit = false, pickedId = "", usual = "") {
    const id = `nexus-agent-${a.taskId}`, live = isAgentLive(a, liveTerms), age = relAge(a.finishedAt || a.startedAt, now);
    const verdict = isCrewAgent(a) ? crewResult(a) : "", tone = TONE[crewResultTone(verdict)], flagged = ["warn", "bad"].includes(crewResultTone(verdict));
    const word = flagged ? verdict : a.status === usual ? "" : a.status;
    const selected = isSplit && pickedId === a.taskId, showPeek = live && (this.hoveredAgentId === a.taskId || within(this, [id, `${id}-peek`]));
    return kbdStop(this, t, id, this.rowShell(t, id, selected).cursor_pointer()
      .role("button").accessibility_label(`${a.title}, ${a.status}`)
      .on_hover((over, cx) => {
        const next = over ? a.taskId : (this.hoveredAgentId === a.taskId ? "" : this.hoveredAgentId);
        if (next !== this.hoveredAgentId) { this.hoveredAgentId = next; cx.notify(); }
      })
      .on_click((_e, cx) => {
        if (isSplit) { this.selectedAgentId = a.taskId; cx.notify(); }
        else openAgentInspector({ slug: p.slug, taskId: a.taskId, machine: this.machine });
      })
      .child(h_flex().h(20).items_center().gap(8).text_size(11).text_color(t.dim)
        .child(tipped(this, t, `${id}-title`, `${a.title} (${a.taskId})`, div().min_w(0).truncate().text_size(13).text_color(t.foreground).child(a.title), { grow: true }))
        .when(Boolean(word), (el) => el.child(tipped(this, t, `${id}-state`, flagged ? crewResultTip(a) : "", div().flex_none().text_color(flagged ? tone : STATUS_COLOR[a.status] ?? t.dim).child(word))))
        .child(div().id(`${id}-meta`).flex_none().child(agentRowMeta(a, isLeadAgent(a))))
        // The button takes the age's place, so the row keeps its shape.
        .child(h_flex().w(28).h(20).flex_none().items_center().justify_end().font_family(mono())
          .child(showPeek ? this.icon(t, `${id}-peek`, "eye", `Peek ${a.terminal}`, () => run("terminal.peek", { terminal: a.terminal })) : age))), 8);
  }

  // The reading surface beside a list rail: one raised panel, told apart by its background instead of a rule.
  canvas(t, id) {
    return v_flex().id(id).flex_1().min_w(0).min_h(0).mt(8).mr(8).mb(8).rounded(8).overflow_hidden().bg(alpha(t.foreground, "09"));
  }

  // ---- Config (reached via Config gear in header) ----

  config(t, p) {
    const links = p.budget.links, tr = p.trust, keys = CONFIG_KEYS.filter((k) => !this.isChief() || !WORKER_KEYS.includes(k.key));
    return v_flex().id("nexus-project-config").w_full().max_w(760).mx_auto().pt(12).pb(28).gap(20)
      .child(sectionWith(t, "nexus-project-group-config", "nexus.json", [], card(t, "nexus-project-keys", keys.map((k) => this.keyRow(t, p, k)))))
      .when(links.length > 0, (el) => el.child(sectionWith(t, "nexus-project-group-context", "Context links", [], card(t, "nexus-project-links", links.map((l, i) => this.linkRow(t, l, i))))))
      .when(tr.configured || tr.state !== "none", (el) => el.child(sectionWith(t, "nexus-project-group-trust", "Bootstrap", [], card(t, "nexus-project-trust-card", [this.trustRow(t, p)]))));
  }

  linkRow(t, l, i) {
    const key = `link:${l.label}`, busy = this.busy.has(key), err = this.rowError[key], disabled = busy || Boolean(l.url);
    return v_flex().id(`nexus-project-link-${i}`).min_h(38).px(12).py(6).justify_center()
      .child(h_flex().id(`nexus-project-link-${i}-row`).gap(10).items_center()
        .child(tipped(this, t, `nexus-project-link-${i}-label`, `${l.target} · ${formatTokensDetail(l.bytes)}`, div().flex_1().min_w(0).truncate().text_size(13).text_color(l.exists ? t.foreground : t.dim).child(l.label), { grow: true }))
        .child(segmented(t, `nexus-project-link-${i}-load`, { items: ["inline", "reference"].map((key) => ({ key, label: key })), value: l.load, size: "sm", disabled,
          cellId: (load) => `nexus-project-link-${i}-${load}`, pick: (load, cx) => { if (load !== l.load) this.toggleLink(cx, l); },
          wrap: kbdSegWrap(this, t, (load) => `nexus-project-link-${i}-${load}`, { size: "sm", disabled }) })))
      .when(l.load === "inline" && !l.inlined, (el) => el.child(div().id(`nexus-project-link-${i}-note`).text_size(11).text_color(WARN).child("Not inlined: missing, or over the 8 KB cap for links.")))
      .when(Boolean(err), (el) => el.child(div().id(`nexus-project-link-${i}-err`).text_size(11).text_color(OVER).child(err)));
  }

  keyRow(t, p, k) {
    const value = p.config[k.key], editing = this.editing?.key === k.key, busy = this.busy.has(k.key), err = this.rowError[k.key];
    const text = configText(value), choices = pickerChoices(k), picking = this.picking === k.key && Boolean(choices);
    const saved = this.saved?.key === k.key ? this.saved.text : "";
    const strip = h_flex().id(`nexus-project-key-${k.key}-picker`).flex_1().min_w(0).h(22).items_center().gap(4)
      .child(segmented(t, `nexus-project-key-${k.key}-choices`, { items: (choices ?? []).map((c) => ({ key: c, label: c })), value: text, size: "sm", mono: true,
        cellId: (c) => `nexus-project-key-${k.key}-pick-${c}`, pick: (c, cx) => { this.pick(cx, k.key, c); if (this.fs?.keyboard) focusStop(this, `nexus-project-key-${k.key}-value`); },
        wrap: kbdSegWrap(this, t, (c) => `nexus-project-key-${k.key}-pick-${c}`, { size: "sm", wrap: (cell, c) => tipped(this, t, `nexus-project-key-${k.key}-pick-${c.key}`, "", cell) }) }))
      .child(tipped(this, t, `nexus-project-key-${k.key}-pick-cancel`, "Cancel (Esc)", kbdBtn(this, t, `nexus-project-key-${k.key}-pick-cancel`, clearButton(t, `nexus-project-key-${k.key}-pick-cancel`, `${MOD}/icons/x.svg`, "Cancel", (cx) => { this.picking = null; if (this.fs?.keyboard) focusStop(this, `nexus-project-key-${k.key}-value`); cx.notify(); }), { size: "tiny" })));
    const valEl = div().flex_1().min_w(0).truncate().h(22).flex().items_center().px(4).rounded(4).text_size(12).font_family(mono())
      .text_color(text ? t.foreground : t.dim).when(busy, (el) => el.opacity(0.5))
      .when(!busy, (el) => el.cursor_pointer().hover((s) => s.bg(alpha(t.foreground, "0d"))).role("button").accessibility_label(`Edit ${k.label}: ${text || "empty"}`))
      .on_click((_e, cx) => { if (busy) return; if (choices) this.startPick(cx, k.key); else this.startEdit(cx, k.key); })
      .child(text || "—");
    return v_flex().id(`nexus-project-key-${k.key}`).min_h(38).px(12).py(6).gap(2).justify_center()
      .child(h_flex().id(`nexus-project-key-${k.key}-row`).gap(8).items_center()
        .child(tipped(this, t, `nexus-project-key-${k.key}-label`, k.key, div().w(130).flex_none().text_size(13).child(k.label)))
        .child(editing
          ? div().flex_1().min_w(0).h(22).child(Input.new(this.editing.input).w_full().h_full().text_size(12).font_family(mono()))
          : picking ? strip
          : tipped(this, t, `nexus-project-key-${k.key}-value`, "", busy ? valEl : kbdStop(this, t, `nexus-project-key-${k.key}-value`, valEl, 4), { grow: true })))
      .when(editing && k.kind === "list", (el) => el.child(div().id(`nexus-project-key-${k.key}-hint`).text_size(11).text_color(t.dim).child("Separate with commas.")))
      .when(Boolean(saved) && !picking && !busy, (el) => el.child(div().id(`nexus-project-key-${k.key}-saved`).text_size(10).text_color(t.dim).child(saved)))
      .when(Boolean(err), (el) => el.child(div().id(`nexus-project-key-${k.key}-err`).text_size(11).text_color(OVER).child(err)));
  }

  trustRow(t, p) {
    const tr = p.trust, color = tr.mismatch ? OVER : tr.trusted ? OK : t.dim;
    const word = !tr.configured && tr.state === "none" ? "" : tr.mismatch ? "changed since approved" : tr.trusted ? "trusted" : tr.state;
    return v_flex().id("nexus-project-trust").min_h(38).px(12).py(8).gap(3).justify_center()
      .child(h_flex().id("nexus-project-trust-row").gap(8).items_center()
        .child(div().flex_1().text_size(12).text_color(color).child(word))
        .when(Boolean(tr.sha), (el) => el.child(tipped(this, t, "nexus-project-trust-sha", tr.sha, div().font_family(mono()).text_size(11).text_color(t.dim).child(tr.sha.slice(0, 12))))))
      .when(Boolean(tr.reason), (el) => el.child(div().id("nexus-project-trust-reason").text_size(11).text_color(t.dim).child(tr.reason)))
      .when(tr.configured && !tr.trusted, (el) => el.child(div().id("nexus-project-trust-hint").text_size(11).text_color(t.dim)
        .child(`Approve in a terminal: nexus trust approve ${p.slug}`)));
  }

  editSheetView(t, s, _cx) {
    const head = h_flex().id("nexus-project-sheet-head").flex_none().h(36).px(8).gap(4).items_center().border_b(1).border_color(t.border)
      .child(this.icon(t, "nexus-project-sheet-back", "chevron-left", "Back", (cx) => this.cancelFileEdit(cx)))
      .child(tipped(this, t, "nexus-project-sheet-name", s.file.abs, div().flex_1().min_w(0).truncate().text_size(12).font_medium().child(s.file.name), { grow: true }))
      .child(kbdBtn(this, t, "nexus-project-sheet-cancel", button(t, "nexus-project-sheet-cancel", { text: "Cancel", act: (cx) => this.cancelFileEdit(cx) })))
      .child(kbdBtn(this, t, "nexus-project-sheet-save", button(t, "nexus-project-sheet-save", { text: s.saving ? "Saving…" : "Save", variant: "primary", disabled: !s.dirty || s.saving, act: (cx) => this.saveFileEdit(cx) }).min_w(64), { disabled: !s.dirty || s.saving }));
    const body = s.loading
      ? this.empty(t, "Reading…", "", true)
      : s.editor
        ? div().id("nexus-project-sheet-editor").flex_1().min_h(0).child(Editor.new(s.editor).size_full())
        : this.empty(t, "Couldn't open editor", s.error || "Unable to read file.");
    return v_flex().id("nexus-project-sheet").flex_1().min_h(0).w_full().bg(t.background)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(head)
      .when(Boolean(s.error), (el) => el.child(div().id("nexus-project-sheet-err").flex_none().px(12).py(4).text_size(11).text_color(OVER).child(s.error)))
      .child(body);
  }
}

const pick = (cfg) => Object.fromEntries(CONFIG_KEYS.map(({ key }) => [key, cfg[key]]));

/** @param {[string, string[]][]} [tries] */
function cx_open(target, on, tries = /\.html?$/i.test(target) && !on ? [["open", ["-b", "app.zen-browser.zen", target]], ["open", [target]]] : [["open", [target]]]) {
  const url = /^https?:\/\//.test(target);
  (async () => {
    for (const [cmd, args] of tries) if ((await exec(cmd, args, { on: url ? null : on }).catch(() => null))?.code === 0) return;
    notify({ title: "Couldn't open it", body: target, level: "warning" });
  })();
}
