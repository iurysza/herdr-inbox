// The space panel's Project Control Room (`t3-project`, docs/internals/specs/project.md):
// compact Inbox-grade header chrome + responsive Quiet Index & Split Decision Dossier for Memory,
// plus Cards, Agents, Files, Config, and draggable floating inspectors.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Popover, InputState, Input, Editor, EditorState } from "gpui-base";
import { checking, spaces, panes, terminals, focused, nextCommand, exec, run, readTextFile, writeTextFile, theme, settings, home, notify, props } from "herdr";
import { closeSurface } from "./panel.js";
import { watchPanelFocus } from "./panel-focus.js";
import { button } from "./button.js";
import { alpha } from "./color.js";
import { FileBrowser } from "./fb/fb-view.js";
import { buildTreeFromPaths } from "./fb/fb-model.js";
import {
  LIMIT, SECTIONS, CONFIG_KEYS, kb, normalizeList, normalizeShow, fallbackBudget, segments, budgetLevel, configText, configArgs,
  linkArgs, showArgs, LIST_ARGS, cliError, parseJson, withBudget, detectProject, plannotatorProjectId, inboxUrl, boardUrl, urlOpeners,
  projectFileRoots, pickerChoices, pickChoice, overBudgetText, groupCards, openCardCount, cardsNeedAttention, relAge, columnLabel, cardBoardUrl,
  threadUrl, artifactCounts,
} from "./model.js";
import {
  MEMORY_CATEGORIES, emptyRoom, classifyRoomError, normalizeRoom, normalizeConsolidateResult, roomArgs, consolidateArgs,
  pageQueryLimit, applyFirstPage, mergeNextPage, resolveLead, isLeadAgent, isTerminalLive, filterAgents, groupAgents, agentCounts,
  splitMemory, memoryAttention, agentsForCard, memoryForCard, formatCost, safeHttpUrl, parsePanelLink, matchCardWorkerAgent,
  findProjectFile, memoryHeadline, memoryPreview, memorySubtype, findConflictingEntry, parseMemorySources, formatDuration,
} from "./room-model.js";
import {
  STATUS_COLOR, MEMORY_STATE_COLOR, CONSOLIDATOR_COLOR, LEARNING_COLOR, registerRoomSnapshot, closeProjectOverlays, openAgentInspector,
  openConsolidatorInspector, openMemoryInspector, initOverlay, closeOverlayView, renderOverlay,
} from "./inspector.js";
import {
  createDossierState, releaseDossierState, syncDossierEntry, renderMemoryDossier, runApproveMemory,
} from "./dossier.js";

const MOD = "mods/t3-project";
const LOOK = 1000, FRESH = 15000, LIST = 60000, PROJ_WAIT = 10000, PAGE_SIZE = 40;
const SPLIT_WIDTH = 720, WIDE_CHROME = 620;
const FADE = /** @type {const} */ ({ duration: 150, easing: "ease-out" });
const SPRING_SNAPPY = /** @type {const} */ ({ response: 180, damping: 0.9 });
const SEG = { contract: "#545f6e", openWork: "#a8876e", onboarding: "#6e87a1", state: "#99a87a", memory: "#8a82a6", inlineLinks: "#7ca69c", artifacts: "#a1748f" };
const COL = { in_review: "#d4a656", in_progress: "#6e87a1", todo: "#7f8a99", backlog: "#6b7280" };
const WARN = "#d4a656", OVER = "#d46a6a", OK = "#7ca69c", BLUE = "#6e87a1", PURPLE = "#8a82a6";
const SRC_ICON = { thread: "inbox", file: "file-text", commit: "git-branch", task: "terminal", session: "message-square", card: "kanban", memory: "circle-check", evidence: "link", url: "external-link" };

const zoom = () => Number(settings()?.zoom) || 1;
const mono = () => /** @type {string} */ (settings().font_family);
const proj = (args, on) => exec("proj", args, { on, timeout: PROJ_WAIT }).catch((e) => ({ code: -1, stdout: "", stderr: `Error: ${e?.message ?? e}` }));

export default class Project extends View {
  init(_props, cx) {
    /** @type {string | null} */ this.overlayKind = null;
    if (props()?.overlayView) {
      initOverlay(this, cx);
      return;
    }

    this.handle = cx.focus_handle();
    /** @type {{ slug: string, by: string } | null} */ this.at = null;
    this.project = null; this.problem = ""; this.loading = false;
    this.room = emptyRoom({ available: false });
    this.roomLoaded = false; this.roomLoading = false; this.roomStaleError = "";
    this.roomLimit = PAGE_SIZE; this.roomHasMore = false; this.loadingMore = false;
    this.consolidateBusy = false; this.consolidateError = "";
    this.projectSeq = 0; this.loadSeq = 0; this.listSeq = 0;
    this.projects = []; this.listAt = 0; this.shownAt = 0; this.machine = null;
    this.focusedTerminal = ""; this.focusedPane = null; this.focusedCwd = "";
    this.tab = "cards";
    this.lastMainTab = "cards";
    this.budgetExpanded = false;
    /** @type {string} */ this.highlightCard = "";
    this.agentFilter = { status: "all", role: "all", cardId: "" };
    this.memSubTab = "knowledge";
    this.memFilter = { category: "all", knowledgeState: "all", cardId: "", taskId: "" };
    this.memFilterOpen = false;
    this.selectedMemId = "";
    this.hoveredMemId = "";
    /** Wide Agents tab: the task whose preview stands beside the list. */ this.selectedAgentId = "";
    this.dossier = createDossierState();
    /** Files tab's artifact pills: Deliverables always, Media and Scratch on demand. */ this.show = { media: false, scratch: false };
    /** @type {any} */ this.editing = null;
    /** @type {string | null} */ this.picking = null;
    /** @type {{ key: string, text: string } | null} */ this.saved = null;
    /** @type {any} */ this.fileEdit = null;
    this.rowError = {}; this.busy = new Set(); this.open = new Set(["context", "config", "trust"]);
    this.hot = null; this.width = 380;
    this.inbox = { base: null, ids: null };

    this.agentQueryInput = InputState.new({ placeholder: "Search tasks, cards, roles, models…" });
    this.agentQueryInput.on("change", (_e, cx) => cx.notify());
    this.memQueryInput = InputState.new({ placeholder: "Filter memory, sources…" });
    this.memQueryInput.on("change", (_e, cx) => cx.notify());

    this.browser = new FileBrowser({
      mod: MOD,
      id: "t3-project-fb",
      initialOpen: ["grp:core", "grp:links", "grp:artifacts"],
      placeholder: "Filter project files…",
      adapter: {
        machine: () => this.machine,
        terminal: () => this.focusedTerminal,
        pane: () => this.focusedPane,
        cwd: () => this.focusedCwd,
        homeDir: () => home(),
        localPath: async (node) => (this.machine ? null : node.path),
        canAct: (actionId, node) => {
          if (actionId === "edit") return Boolean(node?.editable && node.exists !== false && node.kind === "file" && !this.machine && !node.data?.bundle);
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
          return null;
        },
        handleKey: (e, state, cx) => {
          if (state.preview?.mode === "edit" && this.fileEdit) {
            if (e.keystroke === "cmd-s") { this.saveFileEdit(cx); return true; }
            if (e.keystroke === "escape") { this.cancelFileEdit(cx); return true; }
          }
          return false;
        },
        onClosePreview: () => this.stopFileEdit(),
        onEscape: () => {
          if (this.focusedPane) run("pane.focus", { pane: this.focusedPane });
          else closeSurface();
        },
      },
    }, cx);

    if (checking()) return;
    watchPanelFocus(this, "project", cx, () => (this.tab === "files" && this.browser.listFocus ? this.browser.listFocus : this.handle));
    cx.timer.every(LOOK, (cx) => this.look(cx));
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "close") {
          if (closeProjectOverlays()) { /* overlay closed first */ }
          else if (this.fileEdit) this.cancelFileEdit(cx);
          else if (this.browser.isPreviewOpen()) this.browser.closePreview(cx);
          else closeSurface();
        } else if (c === "tab:cards" || c === "tab:agents" || c === "tab:memory" || c === "tab:files" || c === "tab:config") {
          this.setTab(c.slice(4));
        } else if (c === "mem-sub:needs" || c === "mem-sub:knowledge" || c === "mem-sub:activity") {
          this.memSubTab = c.slice("mem-sub:".length);
          this.setTab("memory");
        } else if (c.startsWith("select-memory:") && this.project) {
          this.selectMemoryEntry(c.slice("select-memory:".length), cx, false);
        } else if (c.startsWith("open-memory:") && this.project) {
          this.selectMemoryEntry(c.slice("open-memory:".length), cx, true);
        } else if (c === "consolidator" && this.project) {
          openConsolidatorInspector({ slug: this.project.slug, machine: this.machine });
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
    this.stopEdit();
    this.stopFileEdit();
    releaseDossierState(this.dossier);
    this.agentQueryInput?.release();
    this.memQueryInput?.release();
  }

  selectMemoryEntry(entryId, cx, openFloatingWhenNarrow = false, presetChoice = null) {
    if (!entryId) return;
    const entry = this.room.memory.find((m) => m.id === entryId);
    this.selectedMemId = entryId;
    this.setTab("memory");
    if (entry) {
      syncDossierEntry(this.dossier, entry, findConflictingEntry(entry, this.room.memory), cx, true);
      if (presetChoice) {
        if (entry.state === "conflict") this.dossier.choice = presetChoice;
        else if (presetChoice === "existing") { this.dossier.rejectOpen = true; this.dossier.leadOpen = false; }
        else if (presetChoice === "lead") { this.dossier.leadOpen = true; this.dossier.rejectOpen = false; }
      }
      if (openFloatingWhenNarrow && this.width < SPLIT_WIDTH && this.project) {
        openMemoryInspector({ slug: this.project.slug, entryId: entry.id, machine: this.machine });
      }
    }
    cx.notify();
  }

  setTab(id) {
    this.tab = id;
    if (id !== "config") this.lastMainTab = id;
    this.stopEdit();
    this.picking = null;
    if (id === "files") this.browser.focusList();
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
    } else if (link.action === "focus-card") {
      this.highlightCard = link.target;
      this.setTab("cards");
    } else if (link.action === "focus-agents-card") {
      this.agentQueryInput.set_value("");
      this.agentFilter = { status: "all", role: "all", cardId: link.target };
      this.setTab("agents");
    } else if (link.action === "focus-memory-card") {
      this.memQueryInput.set_value("");
      this.memFilter = { category: "all", knowledgeState: "all", cardId: link.target, taskId: "" };
      const hasConflict = memoryForCard(this.room.memory, link.target).some((m) => m.state === "conflict");
      this.memSubTab = hasConflict ? "needs" : "knowledge";
      this.setTab("memory");
    } else if (link.action === "focus-memory-task") {
      this.memQueryInput.set_value("");
      this.memFilter = { category: "all", knowledgeState: "all", cardId: "", taskId: link.target };
      this.memSubTab = "activity";
      this.setTab("memory");
    } else if (link.action === "inspect") {
      openAgentInspector({ slug: this.project.slug, taskId: link.target, machine: this.machine });
    }
  }

  // A file by name, relPath or absPath, previewed in Files; an artifact behind an off pill turns its pill on first.
  openFile(want, cx) {
    const p = this.project;
    if (!p) return;
    const f = findProjectFile(p, want);
    if (!f) { notify({ title: "Not in this project's files", body: want, level: "warning" }); return; }
    this.setTab("files");
    if (f.group === "artifacts" && f.category !== "deliverable" && !this.show[f.category]) { this.show = { ...this.show, [f.category]: true }; this.refreshRoots(cx); }
    const id = f.group === "core"
      ? `core:${f.abs || f.name}`
      : f.group === "links"
        ? `link:${f.label || f.abs || f.url || f.name}`
        : `art:${f.abs || f.rel || f.name}`;
    this.browser.openPreview(id, cx, { expanded: true });
    cx.notify();
  }

  refreshRoots(cx) {
    if (this.project) this.browser.setRoots(projectFileRoots(this.project, buildTreeFromPaths, this.show), cx);
  }

  // The project this page follows: the focused terminal's label, its space or its folder (model.js detectProject).
  look(cx) {
    const f = focused(), sp = spaces().find((s) => s.active);
    if (!sp) return;
    const machine = sp.machine ?? null;
    if (machine !== this.machine) {
      this.machine = machine; this.projects = []; this.listAt = 0; this.listing = false; this.listSeq++;
      this.inbox = { base: null, ids: null };
    }
    const term = f?.terminal ? terminals().find((k) => k.address === f.terminal || k.id === f.terminal) : null;
    const cwd = f?.cwd || panes().find((p) => sp.tabs.some((tb) => tb.id === p.tab) && p.cwd)?.cwd || sp.folder || "";
    this.focusedTerminal = f?.terminal || term?.address || "";
    this.focusedPane = f?.pane ?? this.focusedPane;
    this.focusedCwd = cwd;
    const label = typeof term?.labels?.project === "string" ? term.labels.project.trim() : "";
    if (Date.now() - this.listAt > LIST && !this.listing) this.list(cx);
    const at = detectProject({ label, spaceName: sp.name, cwd, projects: this.projects, root: `${home()}/.projects` })
      ?? (label ? { slug: label, by: "label" } : null);
    if ((at?.slug ?? null) !== (this.at?.slug ?? null)) {
      this.projectSeq++;
      this.loadSeq++;
      this.at = at; this.project = null; this.problem = "";
      this.loading = false; this.roomLoading = false; this.loadingMore = false; this.consolidateBusy = false;
      this.busy.clear();
      this.room = emptyRoom({ available: false }); this.roomLoaded = false; this.roomStaleError = "";
      this.roomLimit = PAGE_SIZE; this.roomHasMore = false; this.consolidateError = "";
      this.highlightCard = "";
      this.agentQueryInput.set_value("");
      this.memQueryInput.set_value("");
      this.agentFilter = { status: "all", role: "all", cardId: "" };
      this.memFilter = { category: "all", knowledgeState: "all", cardId: "", taskId: "" };
      this.memFilterOpen = false;
      this.selectedMemId = "";
      this.hoveredMemId = "";
      this.budgetExpanded = false;
      this.stopFileEdit(); this.stopEdit(); this.picking = null; this.saved = null; this.rowError = {};
      this.browser.closePreview(cx);
      this.browser.setRoots([], cx);
      if (at) this.load(cx, true); else cx.notify();
    } else if (at && Date.now() - this.shownAt > FRESH && !this.loading && !this.fileEdit?.dirty) {
      this.load(cx);
    }
  }

  list(cx) {
    const machine = this.machine;
    const seq = ++this.listSeq;
    this.listing = true;
    cx.spawn(async (cx) => {
      const raw = parseJson(await proj(LIST_ARGS, machine));
      if (this.listSeq !== seq || this.machine !== machine) return;
      this.listing = false; this.listAt = Date.now();
      if (raw) { this.projects = normalizeList(raw); cx.notify(); }
    });
  }

  load(cx, fresh = false) {
    const slug = this.at?.slug;
    if (!slug) return;
    const machine = this.machine;
    const pSeq = this.projectSeq;
    const seq = ++this.loadSeq;
    const desiredLimit = this.roomLimit;
    this.loading = true; this.roomLoading = true; this.shownAt = Date.now();
    if (fresh) cx.notify();
    cx.spawn(async (cx) => {
      const rArgs = roomArgs(slug, { limit: pageQueryLimit(desiredLimit), offset: 0 });
      const [showRes, roomRes] = await Promise.all([
        proj(showArgs(slug), machine),
        rArgs.argv ? proj(rArgs.argv, machine) : Promise.resolve({ code: 1, stdout: "", stderr: rArgs.error }),
      ]);
      const stale = () => this.loadSeq !== seq || this.projectSeq !== pSeq || this.at?.slug !== slug || this.machine !== machine;
      if (stale()) return;

      const rawShow = parseJson(showRes);
      let nextProject = this.project;
      let showProblem = "";
      if (!rawShow) {
        showProblem = cliError(showRes);
      } else {
        const p = normalizeShow(rawShow, home());
        const budget = p.budget ?? await this.estimate(p);
        if (stale()) return;
        nextProject = { ...p, budget };
      }

      this.loading = false;
      this.roomLoading = false;
      if (!rawShow) {
        this.problem = showProblem;
      } else {
        this.project = nextProject;
        this.problem = "";
        this.refreshRoots(cx);
      }

      const rawRoom = parseJson(roomRes);
      if (!rawRoom) {
        const info = classifyRoomError(roomRes);
        if (this.roomLoaded && this.room.available) {
          this.roomStaleError = info.message;
        } else {
          this.room = emptyRoom({ available: false, legacy: info.kind === "legacy", error: info.message });
          this.roomStaleError = "";
        }
      } else {
        const norm = normalizeRoom(rawRoom, slug);
        if (!norm.available) {
          if (this.roomLoaded && this.room.available) this.roomStaleError = norm.error;
          else this.room = norm;
        } else {
          const paged = applyFirstPage(this.room.agents, norm.agents, desiredLimit);
          this.room = { ...norm, agents: paged.agents };
          this.roomLoaded = true;
          this.roomStaleError = "";
          this.roomHasMore = paged.hasMore;
        }
      }

      if (this.project) {
        registerRoomSnapshot(slug, { project: this.project, room: this.room, machine });
      }
      cx.notify();
    });
  }

  loadMoreAgents(cx) {
    const slug = this.project?.slug;
    if (!slug || this.loadingMore) return;
    const machine = this.machine;
    const pSeq = this.projectSeq;
    const seq = this.loadSeq;
    const offset = this.room.agents.length;
    const { argv, error } = roomArgs(slug, { limit: pageQueryLimit(PAGE_SIZE), offset });
    if (error) { this.roomStaleError = error; cx.notify(); return; }
    this.loadingMore = true;
    cx.notify();
    cx.spawn(async (cx) => {
      const res = await proj(argv, machine);
      if (this.projectSeq !== pSeq || this.at?.slug !== slug || this.machine !== machine) return;
      this.loadingMore = false;
      if (this.loadSeq !== seq) { cx.notify(); return; }
      const raw = parseJson(res);
      if (!raw) {
        this.roomStaleError = classifyRoomError(res).message;
        cx.notify();
        return;
      }
      const norm = normalizeRoom(raw, slug);
      if (!norm.available) {
        this.roomStaleError = norm.error;
        cx.notify();
        return;
      }
      const merged = mergeNextPage(this.room.agents, norm.agents, PAGE_SIZE);
      this.room = { ...this.room, agents: merged.agents, consolidator: norm.consolidator };
      this.roomLimit = merged.roomLimit;
      this.roomHasMore = merged.hasMore;
      this.roomStaleError = "";
      registerRoomSnapshot(slug, { project: this.project, room: this.room, machine });
      cx.notify();
    });
  }

  triggerConsolidate(cx) {
    const slug = this.project?.slug;
    if (!slug || this.consolidateBusy) return;
    const { argv, error } = consolidateArgs(slug, this.room.consolidator.status);
    if (error) { this.consolidateError = error; cx.notify(); return; }
    const machine = this.machine;
    const pSeq = this.projectSeq;
    this.consolidateBusy = true;
    this.consolidateError = "";
    cx.notify();
    cx.spawn(async (cx) => {
      const res = await proj(argv, machine);
      if (this.projectSeq !== pSeq || this.at?.slug !== slug || this.machine !== machine) return;
      this.consolidateBusy = false;
      const raw = parseJson(res);
      if (!raw) {
        this.consolidateError = cliError(res);
        cx.notify();
        return;
      }
      const parsed = normalizeConsolidateResult(raw, slug);
      if (!parsed.ok) {
        this.consolidateError = parsed.error;
        cx.notify();
        return;
      }
      notify({
        title: parsed.alreadyProcessing ? "Consolidation already running" : "Memory consolidation started",
        body: parsed.alreadyProcessing
          ? (parsed.terminal ? `Already running in ${parsed.terminal}.` : "A Neon consolidation batch is already running.")
          : (parsed.terminal ? `Running visible Neon batch in ${parsed.terminal}.` : "Neon shadow batch queued."),
        level: "info",
      });
      this.load(cx);
      cx.notify();
    });
  }

  // An older proj without contextBudget: the budget worked out here from the files (model.js fallbackBudget).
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
    const res = await proj(argv, machine);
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

  startPick(cx, key) { this.stopEdit(); this.saved = null; delete this.rowError[key]; this.picking = key; this.handle.focus(); cx.notify(); }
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

  beginFileEdit(node, cx) {
    if (!node?.editable || node.exists === false || node.kind !== "file" || this.machine) return;
    this.stopFileEdit();
    const edit = { id: node.id, node, file: node.data ?? { name: node.name, abs: node.path }, original: null, editor: null, loading: true, dirty: false, saving: false, error: "" };
    this.fileEdit = edit;
    if (!this.browser.isPreviewOpen() || this.browser.previewNode()?.id !== node.id) {
      this.browser.openPreview(node, cx, { expanded: true, mode: "edit" });
    } else {
      this.browser.setExpanded(true, cx);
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
    const text = s.editor.value();
    s.saving = true; s.error = ""; cx.notify();
    cx.spawn(async (cx) => {
      try {
        await writeTextFile(s.file.abs, text, s.original);
        s.original = text; s.dirty = false; s.saving = false;
        this.browser.setPreviewText(text);
        this.stopFileEdit();
        this.browser.setPreviewMode("preview", cx);
        this.browser.focusList();
        this.load(cx);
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
    if (!this.inbox.ids) this.inbox.ids = parseJson(await exec("plannotator", ["inbox", "projects", "--json"], { on: machine, timeout: PROJ_WAIT }).catch(() => null));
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

  render(cx) {
    if (this.overlayKind) return renderOverlay(this, cx);
    const t = theme();
    const expanded = this.tab === "files" && this.browser.isExpanded();
    const root = v_flex().id("t3-project").relative().size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(13)
      .track_focus(this.handle)
      .on_mouse_down("left", () => { if (!this.editing && !this.fileEdit && this.tab === "config") this.handle.focus(); })
      .on_size_change((size, cx) => { const w = size.width / zoom(); if (Math.abs(w - this.width) > 1) { this.width = w; cx.notify(); } })
      .on_key_down((e, cx) => {
        if (e.keystroke === "escape" && this.editing) { this.stopEdit(); cx.stop_propagation(); cx.notify(); return; }
        if (e.keystroke === "escape" && this.picking) { this.picking = null; cx.stop_propagation(); cx.notify(); return; }
        if (e.keystroke === "cmd-s" && this.fileEdit) { this.saveFileEdit(cx); cx.stop_propagation(); return; }
        if (this.tab === "files" && this.browser.key(e, cx)) cx.stop_propagation();
      });
    if (!this.at) return root.child(this.empty(t, "No project here", "Focus a terminal of a proj project, or one in its folder or space."));
    const p = this.project;
    if (!p) return root.child(this.problem ? this.empty(t, "Couldn't read the project", this.problem) : this.empty(t, `Loading ${this.at.slug}…`, "", true));
    const liveTerms = terminals();
    return root
      .child(this.headerChrome(t, p, liveTerms))
      .when(!expanded, (el) => el.child(this.toggle(t, p, liveTerms)))
      .when(this.tab === "cards", (el) => el.child(div().id("t3-project-cards-body").flex_1().min_h(0).overflow_y_scrollbar().child(this.cards(t, p, liveTerms))))
      .when(this.tab === "agents", (el) => el.child(this.agentsTab(t, p, liveTerms)))
      .when(this.tab === "memory", (el) => el.child(this.memoryTab(t, p, liveTerms, cx)))
      .when(this.tab === "files", (el) => el.when(!expanded, (e) => e.child(this.filePills(t, p))).child(this.browser.render(t, cx)))
      .when(this.tab === "config", (el) => el.child(div().id("t3-project-body").flex_1().min_h(0).overflow_y_scrollbar().child(this.config(t, p))));
  }

  empty(t, title, hint, loading = false) {
    return v_flex().id("t3-project-empty").size_full().items_center().justify_center().gap(6).px(24).text_center()
      .child(svg(`${MOD}/icons/${loading ? "loader-circle" : "folder-kanban"}.svg`).size(20).text_color(loading ? t.working : t.dim))
      .child(div().id("t3-project-empty-title").text_size(13).font_medium().child(title))
      .when(Boolean(hint), (el) => el.child(div().id("t3-project-empty-hint").text_size(12).text_color(t.dim).child(hint)));
  }

  icon(t, id, icon, label, act, on = false) {
    return button(t, id, { icon: `${MOD}/icons/${icon}.svg`, label, on, hot: this.hot === id })
      .cursor_pointer()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); act(cx); })
      .tooltip(label).on_hover((over, cx) => { this.hot = over ? id : this.hot === id ? null : this.hot; cx.notify(); });
  }

  // Compact Inbox-sidebar-grade top chrome: one sleek project header bar + inline status pills (Lead, Consolidator, Budget)
  // and on-demand Budget breakdown drawer so >50% of vertical space goes back to content.
  headerChrome(t, p, liveTerms) {
    const wide = this.width >= WIDE_CHROME;
    const lead = resolveLead(p, this.room, liveTerms);
    const leadColor = lead ? (STATUS_COLOR[lead.status] ?? (lead.live ? OK : t.dim)) : t.dim;
    const leadFullLabel = lead ? (lead.agent ? lead.agent.title : `Lead ${lead.terminal}`) : "No active Lead";
    const leadShort = lead ? (lead.terminal ? `Lead · ${lead.terminal}` : "Lead") : "No Lead";

    const c = this.room.consolidator;
    const conColor = CONSOLIDATOR_COLOR[c.status] ?? t.dim;
    const conLive = isTerminalLive(c.terminal, liveTerms);
    const cost = formatCost(c.costUsd);
    const conAge = c.lastRunAt ? relAge(c.lastRunAt) : "";
    const conLabel = this.room.legacy ? "Legacy"
      : !this.room.available && this.room.error ? "Offline"
      : c.status === "processing" ? "Syncing"
      : "Consolidator";
    const conCanRun = this.room.available && c.status !== "processing" && c.status !== "unavailable" && !this.consolidateBusy;

    const b = p.budget;
    const bLevel = budgetLevel(b), bColor = bLevel === "over" ? OVER : bLevel === "warn" ? WARN : t.dim;
    const parts = segments(b), free = Math.max(0, 1 - parts.reduce((a, s) => a + s.share, 0));
    const overLine = overBudgetText(b);
    const hasBudgetAlert = Boolean(overLine) || b.warnings.length > 0;

    // Quiet inline Lead pill (click inspects Lead; live peek icon stays 1 click away)
    const leadPill = h_flex().id("t3-project-lead-strip").h(22).px(6).gap(5).flex_none().items_center().rounded(5)
      .when(Boolean(lead?.agent), (el) => el.cursor_pointer().hover((s) => s.bg(alpha(t.foreground, "0c")))
        .role("button").accessibility_label(`Inspect Lead: ${leadFullLabel}`)
        .on_click(() => openAgentInspector({ slug: p.slug, taskId: lead.agent.taskId, machine: this.machine })))
      .tooltip(lead?.agent ? `${leadFullLabel} (${lead.status}) · click to inspect` : leadFullLabel)
      .child(div().size(5).flex_none().rounded_full().bg(leadColor))
      .child(div().id("t3-project-lead-title").text_size(11).font_medium().text_color(lead ? t.muted : t.dim).whitespace_nowrap().child(leadShort))
      .when(Boolean(lead?.live && lead?.terminal), (el) => el.child(
        button(t, "t3-project-lead-peek", { icon: `${MOD}/icons/eye.svg`, size: "tiny", surface: "chrome", label: `Peek Lead (${lead.terminal})`, hot: this.hot === "t3-project-lead-peek" })
          .cursor_pointer().tooltip(`Peek Lead (${lead.terminal})`)
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_hover((over, cx) => { this.hot = over ? "t3-project-lead-peek" : this.hot === "t3-project-lead-peek" ? null : this.hot; cx.notify(); })
          .on_click((_e, cx) => { cx.stop_propagation(); run("terminal.peek", { terminal: lead.terminal }); }),
      ));

    // Quiet inline Consolidator pill (click opens Consolidator inspector)
    const conPill = h_flex().id("t3-project-consolidator-bar").h(22).gap(2).flex_none().items_center()
      .child(h_flex().id("t3-project-consolidator-open").h(22).px(6).gap(5).items_center().rounded(5).cursor_pointer()
        .hover((s) => s.bg(alpha(t.foreground, "0c")))
        .role("button").accessibility_label("Open Memory Consolidator")
        .tooltip(c.summary || `${c.model || "Memory consolidator"}${cost ? ` · ${cost}` : ""}${conAge ? ` · ${conAge} ago` : ""} · click for history`)
        .on_click(() => openConsolidatorInspector({ slug: p.slug, machine: this.machine }))
        .child(div().size(5).flex_none().rounded_full().bg(conColor))
        .child(div().text_size(11).text_color(c.status === "failed" ? OVER : t.muted).whitespace_nowrap().child(conLabel))
        .when(c.pending > 0, (el) => el.child(div().id("t3-project-con-pending").h(15).px(4).flex().flex_none().items_center().rounded(3)
          .text_size(10).font_family(mono()).bg(alpha(WARN, "18")).text_color(WARN).tooltip(`${c.pending} pending consolidation`).child(String(c.pending))))
        .when(wide && Boolean(conAge) && this.room.available, (el) => el.child(div().text_size(10).font_family(mono()).text_color(t.dim).child(conAge))))
      .when(conLive, (el) => el.child(this.icon(t, "t3-project-con-peek", "eye", `Peek consolidator (${c.terminal})`, () => run("terminal.peek", { terminal: c.terminal }))))
      .when(wide && conCanRun, (el) => el.child(this.icon(t, "t3-project-con-run", this.consolidateBusy ? "loader-circle" : "play",
        "Run Neon shadow consolidation batch", (cx) => this.triggerConsolidate(cx))));

    // Compact Budget chip (tiny stacked bar + mono readout; click toggles full 7-segment drawer)
    const budgetChip = h_flex().id("t3-project-budget-head").h(22).px(6).gap(5).flex_none().items_center().rounded(5).cursor_pointer()
      .when(this.budgetExpanded, (el) => el.bg(alpha(t.foreground, "10")))
      .hover((s) => s.bg(alpha(t.foreground, "0c")))
      .role("button").accessibility_label("Toggle 7-part context budget breakdown")
      .tooltip(`Context budget ${kb(b.total)} / ${kb(b.limit || LIMIT)} KB · click for breakdown`)
      .on_click((_e, cx) => { this.budgetExpanded = !this.budgetExpanded; cx.notify(); })
      .child(h_flex().w(28).h(4).flex_none().rounded(2).overflow_hidden().bg(alpha(t.foreground, "12"))
        .children(parts.map((s) => div().h_full().w(/** @type {`${number}%`} */ (`${Number((s.share * 100).toFixed(2))}%`)).bg(SEG[s.key])))
        .when(free > 0, (el) => el.child(div().flex_1())))
      .child(div().id("t3-project-budget-readout").text_size(10).font_family(mono()).text_color(bColor).whitespace_nowrap()
        .child(`${kb(b.total)}/${kb(b.limit || LIMIT)}K`))
      .when(hasBudgetAlert && !this.budgetExpanded, (el) => el.child(div().size(5).flex_none().rounded_full().bg(bLevel === "over" ? OVER : WARN)));

    // Collapsible Budget breakdown drawer (hidden at rest, 0px wasted)
    const budgetDrawer = this.budgetExpanded && v_flex().id("t3-project-budget").flex_none().px(12).py(8).gap(6)
      .border_t(1).border_color(alpha(t.border, "70")).bg(alpha(t.foreground, "03"))
      .opacity(1).top(0).transition("opacity", FADE).spring("top", SPRING_SNAPPY)
      .child(h_flex().items_center().justify_between().text_size(11)
        .child(div().id("t3-project-budget-label").text_color(t.muted).child(b.estimated ? "Context budget (estimated)" : "Context budget"))
        .child(div().font_family(mono()).text_color(bColor).child(`${kb(b.total)} / ${kb(b.limit || LIMIT)} KB`)))
      .child(h_flex().id("t3-project-budget-bar").h(5).w_full().rounded(3).overflow_hidden().bg(alpha(t.foreground, "0f"))
        .children(parts.map((s) => div().id(`t3-project-seg-${s.key}`).h_full().w(/** @type {`${number}%`} */ (`${Number((s.share * 100).toFixed(2))}%`)).bg(SEG[s.key]).tooltip(`${s.label} ${kb(s.bytes)} KB`)))
        .when(free > 0, (el) => el.child(div().id("t3-project-seg-free").flex_1())))
      .child(h_flex().id("t3-project-budget-legend").flex_wrap().gap_x(10).gap_y(3).text_size(10).text_color(t.dim)
        .children(SECTIONS.filter(([k]) => b.sections[k] > 0 || k === "contract").map(([k, label]) => h_flex().id(`t3-project-legend-${k}`).items_center().gap(4)
          .child(div().w(6).h(6).rounded(1).bg(SEG[k])).child(`${label} ${kb(b.sections[k])}K`))))
      .when(Boolean(overLine), (el) => el.child(div().id("t3-project-budget-alert").text_size(11).text_color(OVER).child(overLine)))
      .when(b.warnings.length > 0, (el) => el.children(b.warnings.map((w, i) => div().id(`t3-project-warn-${i}`).text_size(11).text_color(WARN).child(w))));

    const actions = h_flex().flex_none().items_center().gap(2)
      .child(this.icon(t, "t3-project-board", "kanban", "Open Board", (cx) => this.openPlannotator(cx, "board")))
      .child(this.icon(t, "t3-project-inbox", "inbox", "Open Inbox", (cx) => this.openPlannotator(cx, "inbox")))
      .child(this.icon(t, "t3-project-folder", "folder-open", "Open folder", () => this.openOut(p.dir)))
      .child(this.icon(t, "t3-project-config-gear", "settings", this.tab === "config" ? "Back from Config" : "Project config",
        (cx) => { this.setTab(this.tab === "config" ? this.lastMainTab : "config"); cx.notify(); }, this.tab === "config"))
      .child(this.icon(t, "t3-project-refresh", this.loading ? "loader-circle" : "refresh-cw", "Refresh", (cx) => this.load(cx, true)));

    return v_flex().id("t3-project-card").flex_none()
      .child(h_flex().id("t3-project-card-top").h(36).px(12).items_center().gap(8)
        .child(h_flex().items_center().gap(6).min_w(0).when(!wide, (el) => el.flex_1())
          .child(svg(`${MOD}/icons/folder-kanban.svg`).size(14).flex_none().text_color(t.accent))
          .child(div().id("t3-project-name").min_w(0).truncate().text_size(13).font_semibold().tooltip(`${p.name || p.slug} (${p.slug})`).child(p.name || p.slug)))
        .when(wide, (el) => el
          .child(div().w(1).h(14).flex_none().bg(alpha(t.border, "aa")))
          .child(leadPill)
          .child(conPill)
          .child(budgetChip)
          .child(div().flex_1()))
        .child(actions))
      .when(!wide, (el) => el.child(h_flex().id("t3-project-status-rail").px(12).pb(6).gap(4).items_center().overflow_hidden()
        .child(leadPill)
        .child(conPill)
        .child(div().flex_1())
        .child(budgetChip)))
      .when(Boolean(this.consolidateError), (el) => el.child(div().id("t3-project-con-err").px(12).pb(4).text_size(10).text_color(OVER).child(this.consolidateError)))
      .when(Boolean(budgetDrawer), (el) => el.child(budgetDrawer));
  }

  // Quiet underline primary navigation: Cards | Agents | Memory | Files (Config lives in the header gear).
  toggle(t, p, liveTerms) {
    const board = p.board, cardDot = cardsNeedAttention(board);
    const ac = agentCounts(this.room.agents, liveTerms);
    const agentCount = this.room.available ? ac.total : p.workers;
    const agentDot = ac.blocked > 0 ? WARN : ac.failed > 0 ? OVER : null;
    const memAtt = memoryAttention(this.room.memory);
    const memDot = memAtt.conflicts > 0 ? OVER : memAtt.proposed > 0 ? WARN : null;
    const narrow = this.width < 400;

    const tab = (id, label, count, dotColor = null, dotTip = "") => {
      const on = this.tab === id;
      return h_flex().id(`t3-project-tab-${id}`).relative().h(30).px(narrow ? 6 : 10).gap(5).flex_none().items_center().justify_center()
        .cursor_pointer().text_size(12).font_medium()
        .text_color(on ? t.foreground : t.dim)
        .when(!on, (el) => el.hover((s) => s.text_color(t.foreground)))
        .role("tab").accessibility_label(count != null ? `${label} (${count})` : label)
        .on_click((_e, cx) => { this.setTab(id); cx.notify(); })
        .child(div().whitespace_nowrap().child(label))
        .when(count != null, (el) => el.child(div().text_size(10).font_family(mono()).text_color(on ? t.muted : t.dim).child(String(count))))
        .when(Boolean(dotColor), (el) => el.child(div().id(`t3-project-tab-${id}-dot`).size(5).flex_none().rounded_full().bg(dotColor).tooltip(dotTip)))
        .when(on, (el) => el.child(div().id(`t3-project-tab-${id}-bar`).absolute().bottom(0).left(4).right(4).h(2).rounded_full().bg(t.foreground)));
    };

    return h_flex().id("t3-project-toggle").flex_none().h(30).px(8).gap(2).items_center()
      .border_t(1).border_b(1).border_color(t.border)
      .child(tab("cards", "Cards", openCardCount(board), cardDot ? WARN : null, "A card is stale or asks for you"))
      .child(tab("agents", "Agents", agentCount, agentDot, ac.blocked > 0 ? "An agent is blocked" : "An agent failed"))
      .child(tab("memory", "Memory", this.room.memory.length, memDot, memAtt.conflicts > 0 ? `${memAtt.conflicts} memory conflict(s) need you` : `${memAtt.proposed} proposed memory entries`))
      .child(tab("files", "Files", null));
  }

  // ---- Cards ----

  cards(t, p, liveTerms) {
    const b = p.board;
    const note = (id, title, hint, icon = "kanban") => v_flex().id(`t3-project-cards-${id}`).items_center().gap(6).px(24).py(28).text_center()
      .child(svg(`${MOD}/icons/${icon}.svg`).size(18).text_color(t.dim))
      .child(div().text_size(13).font_medium().child(title))
      .when(Boolean(hint), (el) => el.child(div().text_size(12).text_color(t.dim).child(hint)));
    const footer = b.uncardedWorkers > 0
      ? h_flex().id("t3-project-uncarded").mx(12).mt(8).mb(12).px(10).py(6).gap(6).items_center().rounded(6).bg(alpha(WARN, "1a")).text_size(11).text_color(WARN)
        .child(div().flex_1().child(`${b.uncardedWorkers} live worker${b.uncardedWorkers === 1 ? "" : "s"} on no card. Spawn with --card so the Board tracks them.`))
      : null;
    const highlightedTitle = this.highlightCard ? (b.cards.find((c) => c.id === this.highlightCard)?.title || this.highlightCard) : "";
    const body = v_flex().id("t3-project-cards").pb(10)
      .when(Boolean(this.highlightCard), (el) => el.child(h_flex().id("t3-project-card-focus-bar").mx(12).mt(6).mb(4).px(8).py(5).gap(6).items_center().rounded(6)
        .bg(alpha(t.accent, "18")).text_size(11)
        .child(div().flex_1().min_w(0).truncate().child(`Highlighted card: ${highlightedTitle}`))
        .child(div().cursor_pointer().text_color(t.dim).hover((s) => s.text_color(t.foreground))
          .on_click((_e, cx) => { this.highlightCard = ""; cx.notify(); }).child("Clear ×"))));
    const withFooter = (el) => footer ? el.child(footer) : el;
    if (!b.available) return withFooter(body.child(note("offline", "Board offline", "Plannotator didn't answer proj. Cards come back when it does.", "inbox")));
    if (b.legacy) return withFooter(body.child(note("legacy", "No card details from this proj", "Update proj for cards here; the Board still opens from the header.")));
    const groups = groupCards(b).filter((g) => g.cards.length);
    if (!groups.length) return withFooter(body.child(note("none", "No open cards", "Nothing on this project's Board is open.")));
    const now = Date.now();
    const groupNode = (g) => v_flex().id(`t3-project-cards-${g.key}`).flex_none()
      .child(h_flex().h(26).px(12).items_center().gap(6).text_size(11).font_medium().text_color(g.key === "needs" ? WARN : t.dim)
        .child(div().flex_1().child(g.title)).child(div().font_family(mono()).child(String(g.cards.length))))
      .children(g.cards.map((c) => this.cardRow(t, p, c, now, liveTerms)));
    // Wide: the groups stand side by side as the Board's columns, so the width carries structure instead of one long row.
    if (this.width >= SPLIT_WIDTH && groups.length > 1) {
      return withFooter(body.child(h_flex().id("t3-project-cards-columns").w_full().items_start()
        .children(groups.map((g, i) => v_flex().id(`t3-project-cards-col-${g.key}`).flex_1().min_w(0)
          .when(i > 0, (el) => el.border_l(1).border_color(alpha(t.border, "70")))
          .child(groupNode(g))))));
    }
    return withFooter(body.children(groups.map(groupNode)));
  }

  chip(t, id, text, tip, act, color = null) {
    return div().id(id).h(18).px(6).max_w_full().overflow_hidden().flex().flex_none().items_center().rounded(4).text_size(10).font_family(mono()).cursor_pointer()
      .bg(alpha(color ?? t.foreground, "14")).text_color(color ?? t.muted).hover((s) => s.bg(alpha(color ?? t.foreground, "26")).text_color(t.foreground))
      .role("button").accessibility_label(text)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .tooltip(tip).on_click((_e, cx) => { cx.stop_propagation(); act(cx); }).child(div().min_w(0).truncate().child(text));
  }

  cardRow(t, p, c, now, liveTerms) {
    const id = `t3-project-card-${c.id}`, col = COL[c.column] ?? t.dim, age = relAge(c.heardAt, now);
    const highlighted = this.highlightCard === c.id;
    const roomAgents = agentsForCard(this.room.agents, c.id);
    const cardMem = memoryForCard(this.room.memory, c.id);
    const memConflicts = cardMem.filter((m) => m.state === "conflict").length;

    return v_flex().id(id).px(12).py(9).gap(4).border_b(1).border_color(alpha(t.border, "70"))
      .when(highlighted, (el) => el.bg(alpha(t.accent, "0c")))
      .when(!highlighted, (el) => el.hover((s) => s.bg(alpha(t.foreground, "04"))))
      .child(h_flex().id(`${id}-top`).items_center().gap(6)
        .child(div().id(`${id}-col`).h(16).px(5).flex().flex_none().items_center().rounded(3).text_size(10).font_medium().bg(alpha(col, "26")).text_color(col).child(columnLabel(c.column)))
        .child(div().id(`${id}-title`).flex_1().min_w(0).truncate().text_size(12).font_medium().tooltip(c.initiative ? `${c.title} · ${c.initiative}` : c.title).child(c.title))
        .when(Boolean(age), (el) => el.child(div().id(`${id}-age`).flex_none().text_size(10).font_family(mono()).text_color(c.stale ? WARN : t.dim).tooltip(c.stale ? "Stale: no word in a while" : "Last heard").child(age)))
        .child(this.icon(t, `${id}-board`, "kanban", "Open card on the Board", (cx) => this.openPlannotator(cx, { card: c.id })))
        .when(Boolean(c.threadId), (el) => el.child(this.icon(t, `${id}-thread`, "inbox", "Open its thread", (cx) => this.openPlannotator(cx, { thread: c.threadId })))))
      .when(Boolean(c.you), (el) => el.child(div().id(`${id}-you`).text_size(11).text_color(WARN).child(`You: ${c.you}`)))
      .when(Boolean(c.say), (el) => el.child(div().id(`${id}-say`).text_size(11).text_color(t.dim).child(c.say)))
      .when(c.workers.length > 0 || c.artifacts.length > 0 || roomAgents.length > 0 || cardMem.length > 0, (el) => el.child(h_flex().id(`${id}-chips`).flex_wrap().gap(4)
        .children(c.workers.map((w, i) => {
          const matched = matchCardWorkerAgent(roomAgents, this.room.agents, w.terminal, liveTerms);
          const live = isTerminalLive(w.terminal, liveTerms);
          return this.chip(t, `${id}-w-${i}`, w.name ? `${w.terminal} · ${w.name}` : w.terminal,
            matched ? `Inspect ${matched.title} (${matched.status})` : `Focus ${w.terminal}${w.status ? ` (${w.status})` : ""}`,
            () => {
              if (matched) openAgentInspector({ slug: p.slug, taskId: matched.taskId, machine: this.machine });
              else if (live) run("agent.focus", { terminal: w.terminal });
              else notify({ title: "Terminal no longer live", body: w.terminal, level: "info" });
            }, live ? OK : null);
        }))
        .when(roomAgents.length > 0, (e) => e.child(this.chip(t, `${id}-agents`, `${roomAgents.length} task${roomAgents.length === 1 ? "" : "s"}`,
          "Filter Agents tab to this card", (cx) => {
            this.agentQueryInput.set_value("");
            this.agentFilter = { status: "all", role: "all", cardId: c.id };
            this.setTab("agents");
            cx.notify();
          }, BLUE)))
        .when(cardMem.length > 0, (e) => e.child(this.chip(t, `${id}-mem`,
          memConflicts > 0 ? `${memConflicts} conflict${memConflicts === 1 ? "" : "s"}` : `${cardMem.length} memor${cardMem.length === 1 ? "y" : "ies"}`,
          "Filter Memory tab to this card", (cx) => {
            this.memQueryInput.set_value("");
            this.memFilter = { category: "all", knowledgeState: "all", cardId: c.id, taskId: "" };
            this.memSubTab = memConflicts > 0 ? "needs" : "knowledge";
            this.setTab("memory");
            cx.notify();
          }, memConflicts > 0 ? OVER : PURPLE)))
        .children(c.artifacts.map((a, i) => this.chip(t, `${id}-a-${i}`, a.name, `Preview ${a.rel}`, (cx) => this.openFile(a.rel, cx), SEG.artifacts)))));
  }

  // ---- Agents Tab ----

  agentsTab(t, p, liveTerms) {
    const query = this.agentQueryInput.value();
    const counts = agentCounts(this.room.agents, liveTerms);
    const filtered = filterAgents(this.room.agents, { ...this.agentFilter, query }, liveTerms);
    const groups = groupAgents(filtered, liveTerms).filter((g) => g.agents.length > 0);
    const hasFilter = Boolean(query.trim() || this.agentFilter.status !== "all" || this.agentFilter.role !== "all" || this.agentFilter.cardId);

    const pill = (id, label, on, act) => div().id(id).h(20).px(7).flex().flex_none().items_center().rounded(10).text_size(10).font_medium().cursor_pointer()
      .border(1).border_color(on ? alpha(t.foreground, "38") : t.border).text_color(on ? t.foreground : t.dim)
      .when(on, (el) => el.bg(alpha(t.foreground, "14")))
      .role("button").accessibility_label(label)
      .on_click((_e, cx) => { act(); cx.notify(); }).child(label);

    const statusPills = [
      pill("t3-af-all", `All (${counts.total})`, this.agentFilter.status === "all", () => { this.agentFilter.status = "all"; }),
      pill("t3-af-active", `Active (${counts.active})`, this.agentFilter.status === "active", () => { this.agentFilter.status = "active"; }),
      ...(counts.blocked > 0 ? [pill("t3-af-blocked", `Blocked (${counts.blocked})`, this.agentFilter.status === "blocked", () => { this.agentFilter.status = "blocked"; })] : []),
      ...(counts.failed > 0 ? [pill("t3-af-failed", `Failed (${counts.failed})`, this.agentFilter.status === "failed", () => { this.agentFilter.status = "failed"; })] : []),
      pill("t3-af-done", `Done (${counts.done})`, this.agentFilter.status === "done", () => { this.agentFilter.status = "done"; }),
    ];
    const rolePills = [
      pill("t3-ar-all", "All roles", this.agentFilter.role === "all", () => { this.agentFilter.role = "all"; }),
      pill("t3-ar-lead", "Lead", this.agentFilter.role === "lead", () => { this.agentFilter.role = "lead"; }),
      pill("t3-ar-worker", "Workers", this.agentFilter.role === "worker", () => { this.agentFilter.role = "worker"; }),
    ];
    const stackedFilters = this.width < 480;
    const singleRowControls = this.width >= SPLIT_WIDTH;
    const agentSearchBox = h_flex().h(26).px(8).gap(6).items_center().rounded(6).border(1).border_color(alpha(t.border, "99")).bg(alpha(t.foreground, "05"))
      .when(singleRowControls, (el) => el.w(220).flex_none())
      .when(!singleRowControls, (el) => el.w_full())
      .child(svg(`${MOD}/icons/search.svg`).size(12).flex_none().text_color(t.dim))
      .child(Input.new(this.agentQueryInput).flex_1().h_full().text_size(11).text_color(t.foreground))
      .when(Boolean(query), (el) => el.child(div().cursor_pointer().text_size(11).text_color(t.dim)
        .role("button").accessibility_label("Clear search")
        .on_click((_e, cx) => { this.agentQueryInput.set_value(""); cx.notify(); }).child("×")));

    const searchAndFilters = v_flex().id("t3-agents-controls").flex_none().px(12).py(6).gap(6).border_b(1).border_color(t.border)
      .when(singleRowControls, (el) => el.child(h_flex().items_center().gap(8)
        .child(h_flex().gap(4).flex_wrap().items_center().children(statusPills).child(div().w(1).h(12).mx(2).bg(t.border)).children(rolePills))
        .child(div().flex_1())
        .child(agentSearchBox)))
      .when(!singleRowControls, (el) => el
        .child(agentSearchBox)
        .when(stackedFilters, (e) => e
          .child(h_flex().gap(4).flex_wrap().items_center().children(statusPills))
          .child(h_flex().gap(4).flex_wrap().items_center().children(rolePills)))
        .when(!stackedFilters, (e) => e.child(h_flex().gap(4).flex_wrap().items_center()
          .children(statusPills)
          .child(div().w(1).h(12).mx(2).bg(t.border))
          .children(rolePills))))
      .when(Boolean(this.agentFilter.cardId), (el) => el.child(h_flex().items_center().gap(6).text_size(11).text_color(BLUE)
        .child(div().flex_1().min_w(0).truncate().child(`Filtered to card: ${this.agentFilter.cardId}`))
        .child(div().flex_none().cursor_pointer().text_color(t.dim).role("button").accessibility_label("Clear card filter")
          .on_click((_e, cx) => { this.agentFilter.cardId = ""; cx.notify(); }).child("Clear ×"))));

    const listBody = v_flex().id("t3-agents-list").pb(12)
      .when(Boolean(this.roomStaleError), (el) => el.child(div().id("t3-agents-stale").mx(12).mt(6).px(8).py(5).rounded(6).bg(alpha(WARN, "1a")).text_size(11).text_color(WARN)
        .child(`Showing last good snapshot (stale): ${this.roomStaleError}`)));

    if (!this.room.available) {
      const projTerms = liveTerms.filter((k) => k?.labels?.project === p.slug);
      const stateNode = this.roomLoading
        ? this.empty(t, "Loading agents…", "", true)
        : v_flex().id("t3-agents-unavail").px(16).py(18).gap(8).items_center().text_center()
            .child(svg(`${MOD}/icons/terminal.svg`).size(18).text_color(t.dim))
            .child(div().font_medium().child(this.room.legacy ? "Control room unavailable in this proj" : "Control room offline"))
            .child(div().text_size(12).text_color(t.dim).child(this.room.error || "Update proj for task history, floating inspector and memory."))
            .when(projTerms.length > 0, (el) => el.child(v_flex().w_full().mt(8).gap(4).text_left()
              .child(div().text_size(11).font_medium().text_color(t.dim).child(`Live terminals only (${projTerms.length})`))
              .children(projTerms.map((term, i) => h_flex().id(`t3-legacy-term-${i}`).px(8).py(6).gap(6).items_center().rounded(6).border(1).border_color(t.border)
                .child(div().flex_1().min_w(0).truncate().font_family(mono()).text_size(11).child(`${term.address}${term.title ? ` · ${term.title}` : ""}`))
                .child(this.icon(t, `t3-legacy-peek-${i}`, "eye", "Peek terminal", () => run("terminal.peek", { terminal: term.address })))
                .child(this.icon(t, `t3-legacy-focus-${i}`, "arrow-up-right", "Focus terminal", () => run("agent.focus", { terminal: term.address })))))));
      return v_flex().id("t3-project-agents-body").flex_1().min_h(0)
        .child(div().flex_1().min_h(0).overflow_y_scrollbar().child(listBody.child(stateNode)));
    }

    if (!groups.length) {
      const emptyNode = v_flex().id("t3-agents-empty").items_center().gap(6).px(24).py(28).text_center()
        .child(svg(`${MOD}/icons/terminal.svg`).size(18).text_color(t.dim))
        .child(div().font_medium().child(hasFilter ? "No agents match" : "No agents recorded"))
        .child(div().text_size(12).text_color(t.dim).child(hasFilter ? "Try clearing the search or status filters." : "Spawn a worker or start a Lead to track tasks here."))
        .when(hasFilter, (el) => el.child(button(t, "t3-agents-clear", {
          text: "Clear filters",
          size: "xs",
          variant: "outline",
          act: (cx) => {
            this.agentQueryInput.set_value("");
            this.agentFilter = { status: "all", role: "all", cardId: "" };
            cx.notify();
          },
        })));
      return v_flex().id("t3-project-agents-body").flex_1().min_h(0)
        .child(searchAndFilters)
        .child(div().flex_1().min_h(0).overflow_y_scrollbar().child(listBody.child(emptyNode)));
    }

    const now = Date.now();
    const isSplit = this.width >= SPLIT_WIDTH;
    const shown = groups.flatMap((g) => g.agents);
    const picked = isSplit ? (shown.find((a) => a.taskId === this.selectedAgentId) ?? shown[0]) : null;
    const list = div().id("t3-agents-scroll").min_h(0).overflow_y_scrollbar()
      .when(isSplit, (el) => el.w(Math.round(Math.min(520, Math.max(380, this.width * 0.44)))).flex_none().h_full().border_r(1).border_color(t.border))
      .when(!isSplit, (el) => el.flex_1())
      .child(
        listBody
          .children(groups.map((g) => v_flex().id(`t3-agents-group-${g.key}`).flex_none()
            .child(h_flex().h(24).px(12).items_center().gap(6).text_size(11).font_medium().text_color(g.key === "active" ? BLUE : t.dim)
              .child(div().flex_1().child(g.title)).child(div().font_family(mono()).child(String(g.agents.length))))
            .children(g.agents.map((a) => this.agentRow(t, p, a, now, liveTerms, isSplit, picked?.taskId ?? "")))))
          .when(this.roomHasMore, (el) => el.child(h_flex().justify_center().pt(6)
            .child(button(t, "t3-agents-more", {
              text: this.loadingMore ? "Loading…" : "Load more history",
              size: "xs",
              variant: "outline",
              disabled: this.loadingMore,
              act: (cx) => this.loadMoreAgents(cx),
            })))),
      );
    return v_flex().id("t3-project-agents-body").flex_1().min_h(0)
      .child(searchAndFilters)
      .when(!isSplit, (el) => el.child(list))
      .when(isSplit, (el) => el.child(h_flex().id("t3-agents-split").flex_1().min_h(0).w_full().items_stretch().overflow_hidden()
        .child(list)
        .child(div().id("t3-agents-preview-pane").flex_1().min_w(0).h_full().min_h(0).overflow_y_scrollbar().bg(alpha(t.foreground, "02"))
          .child(this.agentPreview(t, p, picked, now, liveTerms)))));
  }

  // Wide Agents tab: the picked task read beside the list; the floating inspector stays one click away for session and follow-up.
  agentPreview(t, p, a, now, liveTerms) {
    if (!a) return div();
    const col = STATUS_COLOR[a.status] ?? t.dim;
    const live = isTerminalLive(a.terminal, liveTerms);
    const dur = formatDuration(a.startedAt, a.finishedAt, now);
    const open = (tab, followUp = false) => openAgentInspector({ slug: p.slug, taskId: a.taskId, tab, followUp, machine: this.machine });
    const meta = [
      a.terminal ? `${a.terminal} ${live ? "live" : "closed"}` : "",
      a.model || a.harness,
      dur,
    ].filter(Boolean);
    const section = (label) => div().text_size(11).font_medium().text_color(t.dim).child(label);
    const prose = (id, text) => div().id(id).text_size(13).line_height("21px").text_color(alpha(t.foreground, "d9")).child(text);
    const act = (id, text, icon, fn, /** @type {"outline" | "primary"} */ variant = "outline") => button(t, id, { text, icon: `${MOD}/icons/${icon}.svg`, label: text, size: "xs", surface: "card", variant, hot: this.hot === id })
      .cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); fn(cx); })
      .on_hover((over, cx) => { this.hot = over ? id : this.hot === id ? null : this.hot; cx.notify(); });

    return v_flex().id(`t3-agent-preview-${a.taskId}`).w_full().max_w(688).px(24).pt(20).pb(28).gap(16)
      .child(v_flex().gap(6)
        .child(h_flex().items_center().gap(6).flex_wrap().text_size(11)
          .child(div().size(7).flex_none().rounded_full().bg(col))
          .child(div().font_medium().text_color(col).child(a.status))
          .child(div().text_color(t.dim).child("·"))
          .child(div().text_color(t.muted).child(isLeadAgent(a) ? "Lead" : a.role))
          .children(meta.flatMap((m, i) => [div().id(`t3-ap-sep-${i}`).text_color(t.dim).child("·"), div().id(`t3-ap-meta-${i}`).font_family(mono()).text_size(10).text_color(t.dim).child(m)])))
        .child(div().id("t3-agent-preview-title").text_size(18).font_semibold().line_height("24px").child(a.title)))
      .child(h_flex().gap(6).flex_wrap().items_center()
        .child(act("t3-ap-open", "Open inspector", "arrow-up-right", () => open("overview"), "primary"))
        .when(live, (el) => el.child(act("t3-ap-peek", "Peek terminal", "eye", () => run("terminal.peek", { terminal: a.terminal }))))
        .child(act("t3-ap-session", "Session", "message-square", () => open("session")))
        .child(act("t3-ap-follow", "Follow-up", "git-branch", () => open("overview", true))))
      .when(Boolean(a.brief), (el) => el.child(v_flex().gap(6).child(section("Brief")).child(prose("t3-ap-brief", a.brief))))
      .when(Boolean(a.report), (el) => el.child(v_flex().gap(6).child(section("Report")).child(prose("t3-ap-report", a.report))))
      .when(a.learnings.length > 0, (el) => el.child(v_flex().gap(8).child(section(`Learnings (${a.learnings.length})`))
        .children(a.learnings.map((l, i) => h_flex().id(`t3-ap-learn-${i}`).gap(8).items_start()
          .child(div().mt(1).h(16).px(5).flex().flex_none().items_center().rounded(3).text_size(10).font_medium()
            .bg(alpha(LEARNING_COLOR[l.kind] ?? t.dim, "22")).text_color(LEARNING_COLOR[l.kind] ?? t.dim).child(l.kind))
          .child(div().flex_1().min_w(0).text_size(12).line_height("18px").text_color(t.muted).child(l.text))))))
      .when(a.artifacts.length > 0, (el) => el.child(v_flex().gap(6).child(section(`Artifacts (${a.artifacts.length})`))
        .child(h_flex().flex_wrap().gap(4)
          .children(a.artifacts.map((rel, i) => this.chip(t, `t3-ap-art-${i}`, rel.split("/").at(-1), `Preview ${rel}`, (cx) => this.openFile(rel, cx), SEG.artifacts))))))
      .when(!a.brief && !a.report && !a.learnings.length && !a.artifacts.length, (el) => el.child(
        div().text_size(12).text_color(t.dim).child("No brief, report or learnings recorded for this task yet.")));
  }

  agentRow(t, p, a, now, liveTerms, isSplit = false, pickedId = "") {
    const id = `t3-agent-${a.taskId}`;
    const col = STATUS_COLOR[a.status] ?? t.dim;
    const live = isTerminalLive(a.terminal, liveTerms);
    const lead = isLeadAgent(a);
    const age = relAge(a.finishedAt || a.startedAt, now);

    const selected = isSplit && pickedId === a.taskId;
    return v_flex().id(id).relative().px(12).py(9).gap(4).border_b(1).border_color(alpha(t.border, "70"))
      .cursor_pointer()
      .when(selected, (el) => el.bg(alpha(t.foreground, "0b")).child(div().id(`${id}-selbar`).absolute().left(0).top(6).bottom(6).w(2).rounded_r(2).bg(col)))
      .when(!selected, (el) => el.hover((s) => s.bg(alpha(t.foreground, "05"))))
      .on_click((_e, cx) => {
        if (isSplit) { this.selectedAgentId = a.taskId; cx.notify(); }
        else openAgentInspector({ slug: p.slug, taskId: a.taskId, machine: this.machine });
      })
      .child(h_flex().items_center().gap(5)
        .child(div().h(16).px(5).flex().flex_none().items_center().rounded(3).text_size(10).font_medium().bg(alpha(col, "24")).text_color(col).child(a.status))
        .when(lead, (el) => el.child(div().h(16).px(5).flex().flex_none().items_center().rounded(3).text_size(10).font_medium().bg(alpha(WARN, "22")).text_color(WARN).child("Lead")))
        .child(div().flex_1().min_w(0).truncate().text_size(12).font_medium().tooltip(`${a.title} (${a.taskId})`).child(a.title))
        .when(Boolean(age), (el) => el.child(div().flex_none().text_size(10).font_family(mono()).text_color(t.dim).child(age)))
        .when(live, (el) => el.child(this.icon(t, `${id}-peek`, "eye", `Peek live terminal (${a.terminal})`, () => run("terminal.peek", { terminal: a.terminal }))))
        .child(this.icon(t, `${id}-ses`, "message-square", a.sessionId ? "View bounded session history" : "Session (none attached)",
          () => openAgentInspector({ slug: p.slug, taskId: a.taskId, tab: "session", machine: this.machine })))
        .child(this.icon(t, `${id}-fu`, "git-branch", "Spawn follow-up",
          () => openAgentInspector({ slug: p.slug, taskId: a.taskId, followUp: true, machine: this.machine }))))
      .child(h_flex().items_center().gap(6).flex_wrap().text_size(10).font_family(mono()).text_color(t.dim)
        .when(Boolean(a.terminal), (el) => el.child(div().text_color(live ? OK : t.dim).child(`${a.terminal}${live ? " ●" : ""}`)))
        .when(Boolean(a.model), (el) => el.child(div().truncate().child(a.model)))
        .when(Boolean(a.harness) && !a.model, (el) => el.child(div().child(a.harness)))
        .when(a.consolidation === "pending", (el) => el.child(div().text_color(WARN).child("pending consolidation")))
        .when(a.canResume, (el) => el.child(div().text_color(OK).child("resumable"))))
      .when(Boolean(a.cardId) || a.learnings.length > 0 || a.artifacts.length > 0, (el) => el.child(h_flex().flex_wrap().gap(4)
        .when(Boolean(a.cardId), (e) => e.child(this.chip(t, `${id}-card`, a.cardTitle || a.cardId, "Jump to card in Cards tab",
          (cx) => { this.highlightCard = a.cardId; this.setTab("cards"); cx.notify(); }, BLUE)))
        .when(a.learnings.length > 0, (e) => e.child(this.chip(t, `${id}-learn`, `${a.learnings.length} learning${a.learnings.length === 1 ? "" : "s"}`,
          "Inspect learnings", () => openAgentInspector({ slug: p.slug, taskId: a.taskId, tab: "learnings", machine: this.machine }), PURPLE)))
        .when(a.artifacts.length > 0, (e) => e.child(this.chip(t, `${id}-arts`, `${a.artifacts.length} artifact${a.artifacts.length === 1 ? "" : "s"}`,
          "Inspect artifacts", () => openAgentInspector({ slug: p.slug, taskId: a.taskId, tab: "artifacts", machine: this.machine }), SEG.artifacts)))));
  }

  // ---- Memory Tab: Quiet Index + Responsive Split Decision Dossier ----

  memoryTab(t, p, liveTerms, cx) {
    const query = this.memQueryInput.value();
    const split = splitMemory(this.room.memory, { ...this.memFilter, query });
    const isSplit = this.width >= SPLIT_WIDTH;
    const activeFilters = (this.memFilter.category !== "all" ? 1 : 0)
      + (this.memSubTab === "knowledge" && this.memFilter.knowledgeState !== "all" ? 1 : 0);
    const hasFilter = Boolean(query.trim() || activeFilters > 0 || this.memFilter.cardId || this.memFilter.taskId);

    const subTab = (id, label, count, dotColor = null) => {
      const on = this.memSubTab === id;
      return h_flex().id(`t3-mem-sub-${id}`).h(24).px(8).gap(4).flex_none().items_center().rounded(5).cursor_pointer()
        .text_size(11).font_medium()
        .text_color(on ? t.foreground : t.dim)
        .when(on, (el) => el.bg(alpha(t.foreground, "10")))
        .when(!on, (el) => el.hover((s) => s.text_color(t.foreground).bg(alpha(t.foreground, "06"))))
        .role("tab").accessibility_label(`${label} (${count})`)
        .on_click((_e, c) => { this.memSubTab = id; c.notify(); })
        .child(div().whitespace_nowrap().child(label))
        .child(div().text_size(10).font_family(mono()).text_color(on ? t.muted : t.dim).child(String(count)))
        .when(Boolean(dotColor), (el) => el.child(div().size(5).flex_none().rounded_full().bg(dotColor)));
    };

    const filterRow = (id, label, active, act) => h_flex().id(id).h(26).px(8).gap(8).items_center().rounded(5).cursor_pointer()
      .text_size(12).text_color(active ? t.foreground : t.muted)
      .when(active, (el) => el.bg(alpha(t.foreground, "0f")))
      .when(!active, (el) => el.hover((s) => s.bg(alpha(t.foreground, "08")).text_color(t.foreground)))
      .role("button").accessibility_label(label)
      .on_click((_e, c) => { act(); c.notify(); })
      .child(div().flex_1().truncate().child(label))
      .when(active, (el) => el.child(svg(`${MOD}/icons/check.svg`).size(12).flex_none().text_color(t.accent)));

    const filterTrigger = h_flex().id("t3-mem-filter-btn").h(24).px(7).gap(4).flex_none().items_center().rounded(5).cursor_pointer()
      .border(1).border_color(activeFilters > 0 || this.memFilterOpen ? alpha(t.foreground, "26") : alpha(t.border, "aa"))
      .bg(activeFilters > 0 || this.memFilterOpen ? alpha(t.foreground, "10") : alpha(t.foreground, "03"))
      .hover((s) => s.bg(alpha(t.foreground, "0c")))
      .text_size(11).text_color(activeFilters > 0 || this.memFilterOpen ? t.foreground : t.dim)
      .role("button").accessibility_label("Filter memory by category or state")
      .tooltip("Filter by category or state")
      .child(svg(`${MOD}/icons/list-filter.svg`).size(12).flex_none().text_color(activeFilters > 0 ? t.accent : t.dim))
      .when(activeFilters > 0, (el) => el.child(div().text_size(10).font_family(mono()).text_color(t.foreground)
        .child(this.memFilter.category !== "all" ? this.memFilter.category : this.memFilter.knowledgeState)));

    const filterPopover = Popover.new("t3-mem-filter-popover").anchor("top_right").open(this.memFilterOpen)
      .on_open_change((open, c) => { this.memFilterOpen = open; c.notify(); })
      .trigger(filterTrigger)
      .content(v_flex().id("t3-mem-filter-menu").w(208).p(6).gap(4).rounded(8).border(1).border_color(t.border).bg(t.popover).shadow_xl()
        .child(div().px(8).pt(2).pb(1).text_size(10).font_medium().text_color(t.dim).child("Category"))
        .child(filterRow("t3-mc-all", "All kinds", this.memFilter.category === "all", () => { this.memFilter.category = "all"; this.memFilterOpen = false; }))
        .children(MEMORY_CATEGORIES.map((cat) => filterRow(`t3-mc-${cat}`, cat.charAt(0).toUpperCase() + cat.slice(1),
          this.memFilter.category === cat, () => { this.memFilter.category = cat; this.memFilterOpen = false; })))
        .when(this.memSubTab === "knowledge", (el) => el
          .child(div().h(1).my(2).bg(t.border))
          .child(div().px(8).pt(1).pb(1).text_size(10).font_medium().text_color(t.dim).child("Knowledge state"))
          .child(filterRow("t3-ms-all", "All", this.memFilter.knowledgeState === "all", () => { this.memFilter.knowledgeState = "all"; this.memFilterOpen = false; }))
          .child(filterRow("t3-ms-cur", `Current (${split.counts.current})`, this.memFilter.knowledgeState === "current", () => { this.memFilter.knowledgeState = "current"; this.memFilterOpen = false; }))
          .child(filterRow("t3-ms-prop", `Proposed (${split.counts.proposed})`, this.memFilter.knowledgeState === "proposed", () => { this.memFilter.knowledgeState = "proposed"; this.memFilterOpen = false; })))
        .when(activeFilters > 0, (el) => el
          .child(div().h(1).my(2).bg(t.border))
          .child(filterRow("t3-mf-reset", "Reset filters", false, () => {
            this.memFilter.category = "all";
            this.memFilter.knowledgeState = "all";
            this.memFilterOpen = false;
          }))));

    const searchBox = h_flex().id("t3-mem-search").h(26).px(8).gap(6).items_center().rounded(6)
      .border(1).border_color(alpha(t.border, "99")).bg(alpha(t.foreground, "05"))
      .when(isSplit, (el) => el.w(240).flex_none())
      .when(!isSplit, (el) => el.w_full())
      .child(svg(`${MOD}/icons/search.svg`).size(12).flex_none().text_color(t.dim))
      .child(Input.new(this.memQueryInput).flex_1().h_full().text_size(11).text_color(t.foreground))
      .when(Boolean(query), (el) => el.child(div().cursor_pointer().text_size(11).text_color(t.dim)
        .role("button").accessibility_label("Clear search")
        .on_click((_e, c) => { this.memQueryInput.set_value(""); c.notify(); }).child("×")));

    const subTabRow = h_flex().items_center().gap(2)
      .child(subTab("needs", "Needs you", split.counts.needsYou, split.counts.conflicts > 0 ? OVER : split.counts.proposed > 0 ? WARN : null))
      .child(subTab("knowledge", "Knowledge", split.counts.knowledge))
      .child(subTab("activity", "Activity", split.counts.activity));

    const controls = v_flex().id("t3-mem-controls").flex_none().px(12).py(6).gap(6).border_b(1).border_color(t.border)
      .when(isSplit, (el) => el.child(h_flex().items_center().gap(8)
        .child(subTabRow)
        .child(div().flex_1())
        .child(searchBox)
        .child(filterPopover)))
      .when(!isSplit, (el) => el
        .child(h_flex().items_center().justify_between().gap(6)
          .child(subTabRow)
          .child(filterPopover))
        .child(searchBox))
      .when(Boolean(this.memFilter.cardId || this.memFilter.taskId), (el) => el.child(h_flex().items_center().gap(6).text_size(11).text_color(PURPLE)
        .child(div().flex_1().min_w(0).truncate().child(this.memFilter.cardId ? `Filtered to card: ${this.memFilter.cardId}` : `Filtered to task: ${this.memFilter.taskId}`))
        .child(div().flex_none().cursor_pointer().text_color(t.dim).role("button").accessibility_label("Clear memory filter")
          .on_click((_e, c) => { this.memFilter.cardId = ""; this.memFilter.taskId = ""; c.notify(); }).child("Clear ×"))));

    const listBody = v_flex().id("t3-mem-list").pb(12)
      .when(Boolean(this.roomStaleError), (el) => el.child(div().mx(12).mt(6).px(8).py(5).rounded(6).bg(alpha(WARN, "1a")).text_size(11).text_color(WARN)
        .child(`Showing last good memory snapshot (stale): ${this.roomStaleError}`)));

    if (!this.room.available) {
      const stateNode = this.roomLoading
        ? this.empty(t, "Loading project memory…", "", true)
        : v_flex().id("t3-mem-unavail").items_center().gap(6).px(24).py(28).text_center()
            .child(svg(`${MOD}/icons/clock.svg`).size(18).text_color(t.dim))
            .child(div().font_medium().child(this.room.legacy ? "Project memory unavailable in this proj" : "Project memory offline"))
            .child(div().text_size(12).text_color(t.dim).child(this.room.error || "Update proj for knowledge, conflicts and consolidation."));
      return v_flex().id("t3-project-memory-body").flex_1().min_h(0)
        .child(div().flex_1().min_h(0).overflow_y_scrollbar().child(listBody.child(stateNode)));
    }

    const items = this.memSubTab === "knowledge" ? split.knowledge
      : this.memSubTab === "activity" ? split.activity
      : split.needsYou;

    if (!items.length) {
      const title = hasFilter ? "No memory entries match"
        : this.memSubTab === "needs" ? "Nothing needs review"
        : this.memSubTab === "knowledge" ? "No knowledge recorded yet"
        : "No memory activity yet";
      const hint = hasFilter ? "Try clearing the search or filters."
        : this.memSubTab === "needs" ? "Conflicts, stale decisions and proposed shadow entries appear here."
        : "Run a consolidation batch or submit learnings to populate project memory.";
      const emptyNode = v_flex().id("t3-mem-empty").items_center().gap(6).px(24).py(28).text_center()
        .child(svg(`${MOD}/icons/circle-check.svg`).size(18).text_color(t.dim))
        .child(div().font_medium().child(title))
        .child(div().text_size(12).text_color(t.dim).child(hint))
        .when(hasFilter, (el) => el.child(button(t, "t3-mem-clear", {
          text: "Clear filters",
          size: "xs",
          variant: "outline",
          act: (c) => {
            this.memQueryInput.set_value("");
            this.memFilter = { category: "all", knowledgeState: "all", cardId: "", taskId: "" };
            c.notify();
          },
        })));
      return v_flex().id("t3-project-memory-body").flex_1().min_h(0)
        .child(controls)
        .child(div().flex_1().min_h(0).overflow_y_scrollbar().child(listBody.child(emptyNode)));
    }

    const now = Date.now();
    const activeEntry = items.find((m) => m.id === this.selectedMemId) ?? (isSplit ? items[0] : null);
    const activeId = activeEntry?.id ?? "";
    const lead = resolveLead(p, this.room, liveTerms);
    const leadTerm = lead?.live && lead?.terminal ? lead.terminal : "";

    const renderItems = () => {
      if (this.memSubTab === "needs") {
        const groups = [
          { key: "conflicts", title: "Conflicts & drift", color: OVER, rows: split.conflicts },
          { key: "proposed", title: "Proposed (shadow mode)", color: WARN, rows: split.proposed },
        ].filter((g) => g.rows.length > 0);
        return listBody.children(groups.map((g, gi) => v_flex().id(`t3-mem-grp-${g.key}`).flex_none()
          .child(h_flex().h(26).px(14).mt(gi > 0 ? 6 : 2).items_center().gap(6).text_size(11).font_medium().text_color(g.color)
            .child(div().flex_1().child(g.title)).child(div().font_family(mono()).child(String(g.rows.length))))
          .children(g.rows.map((e) => this.memoryRow(t, p, e, now, isSplit, activeId, leadTerm)))));
      }
      return listBody
        .when(this.memSubTab === "activity" && Boolean(this.room.consolidator.summary), (el) => el.child(
          h_flex().id("t3-mem-con-note").mx(12).mt(8).mb(4).px(10).py(7).gap(8).items_center().rounded(6)
            .border(1).border_color(alpha(t.border, "99")).bg(alpha(t.foreground, "04")).cursor_pointer()
            .hover((s) => s.bg(alpha(t.foreground, "08")))
            .on_click(() => openConsolidatorInspector({ slug: p.slug, machine: this.machine }))
            .child(div().size(6).flex_none().rounded_full().bg(CONSOLIDATOR_COLOR[this.room.consolidator.status] ?? t.dim))
            .child(v_flex().flex_1().min_w(0).gap(1)
              .child(div().text_size(10).font_family(mono()).text_color(t.dim).child(`Last consolidation · ${this.room.consolidator.lastRunAt ? relAge(this.room.consolidator.lastRunAt, now) + " ago" : "—"}`))
              .child(div().truncate().text_size(11).text_color(t.muted).child(this.room.consolidator.summary))),
        ))
        .children(items.map((e) => this.memoryRow(t, p, e, now, isSplit, activeId, leadTerm)));
    };

    if (isSplit) {
      const indexW = Math.round(Math.min(410, Math.max(350, this.width * 0.36)));
      const dossierNode = renderMemoryDossier({
        view: this,
        t,
        cx,
        slug: p.slug,
        machine: this.machine,
        project: p,
        room: this.room,
        liveTerms,
        entry: activeEntry,
        state: this.dossier,
        floating: false,
        onOpenFile: (rel, c) => this.openFile(rel, c),
        onOpenTask: (taskId, tab) => openAgentInspector({ slug: p.slug, taskId, tab, machine: this.machine }),
        onOpenCard: (cardId, c) => { this.highlightCard = cardId; this.setTab("cards"); c.notify(); },
        onSelectMemory: (nextId, c) => this.selectMemoryEntry(nextId, c, false),
        onMutated: (c) => this.load(c, true),
      });
      return v_flex().id("t3-project-memory-body").flex_1().min_h(0).overflow_hidden()
        .child(controls)
        .child(h_flex().id("t3-mem-split").flex_1().min_h(0).w_full().overflow_hidden().items_stretch()
          .child(v_flex().id("t3-mem-index-pane").w(indexW).flex_none().h_full().min_h(0).overflow_y_scrollbar().border_r(1).border_color(t.border).child(renderItems()))
          .child(v_flex().id("t3-mem-dossier-pane").flex_1().min_w(0).h_full().min_h(0).overflow_hidden().bg(alpha(t.foreground, "02")).child(dossierNode)));
    }

    return v_flex().id("t3-project-memory-body").flex_1().min_h(0).overflow_hidden()
      .child(controls)
      .child(v_flex().id("t3-mem-index-pane").flex_1().min_h(0).w_full().overflow_y_scrollbar().child(renderItems()));
  }

  // Quiet Index row (Things 3 / Bear editorial typography): borderless hairline rows, crisp headline + muted preview,
  // quiet typed source counts, and smooth hover quick-actions without cluttering resting rows.
  memoryRow(t, p, e, now, isSplit, selectedId, leadTerm) {
    const id = `t3-mem-${e.id}`;
    const col = MEMORY_STATE_COLOR[e.state] ?? t.dim;
    const selected = selectedId === e.id;
    const hovered = this.hoveredMemId === e.id;
    const actionable = e.state === "conflict" || e.state === "proposed";
    // In split mode the Dossier beside the selected row already carries its actions.
    const hasQuick = actionable && !(isSplit && selected);
    const showQuick = hasQuick && hovered;
    const age = relAge(e.createdAt, now);
    const headline = memoryHeadline(e);
    const preview = memoryPreview(e);
    const subtype = memorySubtype(e);
    const sources = parseMemorySources(e, this.room, p);
    const uniqueKinds = [...new Set(sources.map((s) => s.kind).filter((k) => !(e.threadUrl && k === "thread")))].slice(0, 3);
    const mutedRow = e.state === "superseded" || e.state === "rejected";
    const rowFeedback = this.dossier?.feedback?.entryId === e.id ? this.dossier.feedback : null;

    return h_flex().id(id).relative().px(14).py(10).gap(10).items_start().cursor_pointer()
      .border_b(1).border_color(alpha(t.border, "70"))
      .when(selected, (el) => el.bg(alpha(t.foreground, "0b")))
      .when(!selected, (el) => el.hover((s) => s.bg(alpha(t.foreground, "05"))))
      .role("button").accessibility_label(`${headline} (${subtype})`)
      .on_hover((over, cx) => {
        const next = over ? e.id : (this.hoveredMemId === e.id ? "" : this.hoveredMemId);
        if (next !== this.hoveredMemId) { this.hoveredMemId = next; cx.notify(); }
      })
      .on_click((_e, cx) => this.selectMemoryEntry(e.id, cx, !isSplit))
      .when(selected, (el) => el.child(div().id(`${id}-selbar`).absolute().left(0).top(6).bottom(6).w(2).rounded_r(2).bg(col)))
      .child(div().pt(5).flex_none()
        .child(div().size(7).rounded_full().bg(col)))
      .child(v_flex().flex_1().min_w(0).gap(3)
        .child(h_flex().items_baseline().gap(8)
          .child(div().id(`${id}-title`).flex_1().min_w(0).truncate().text_size(13).font_medium()
            .text_color(mutedRow ? t.dim : t.foreground).child(headline))
          .when(Boolean(age), (el) => el.child(div().flex_none().text_size(10).font_family(mono()).text_color(t.dim).child(age))))
        .when(Boolean(preview), (el) => el.child(div().id(`${id}-text`).text_size(11).line_height("16px").text_color(mutedRow ? t.dim : t.muted).child(preview)))
        .when(Boolean(rowFeedback), (el) => {
          const fCol = rowFeedback.kind === "approved" ? OK : rowFeedback.kind === "lead" ? PURPLE : OVER;
          return h_flex().id(`${id}-feedback`).mt(3).px(7).py(4).gap(6).items_center().rounded(5)
            .border(1).border_color(alpha(fCol, "44")).bg(alpha(fCol, "12"))
            .opacity(1).transition("opacity", FADE)
            .child(div().truncate().text_size(10).text_color(fCol).child(rowFeedback.text));
        })
        .child(h_flex().mt(2).min_h(22).items_center().justify_between().gap(6)
          .child(h_flex().min_w(0).items_center().gap(6).text_size(10)
            .child(div().flex_none().font_medium().text_color(col).child(subtype))
            .child(div().flex_none().text_color(t.dim).child("·"))
            .child(div().truncate().text_color(t.dim).child(e.category))
            .when(sources.length > 0, (el) => el.child(h_flex().flex_none().items_center().gap(3).pl(2).text_color(t.dim)
              .children(uniqueKinds.map((k) => svg(`${MOD}/icons/${SRC_ICON[k] ?? "link"}.svg`).size(11).flex_none().text_color(t.dim)))
              .child(div().font_family(mono()).text_size(10).text_color(t.dim).child(String(sources.length)))))
            .when(Boolean(e.threadUrl), (el) => el.child(
              button(t, `${id}-thread`, { icon: `${MOD}/icons/inbox.svg`, size: "tiny", surface: "row", label: "Open Plannotator thread", hot: this.hot === `${id}-thread` })
                .cursor_pointer().tooltip("Open Plannotator thread")
                .on_mouse_down("left", (_ev, c) => c.stop_propagation())
                .on_hover((o, c) => { this.hot = o ? `${id}-thread` : this.hot === `${id}-thread` ? null : this.hot; c.notify(); })
                .on_click((_ev, c) => { c.stop_propagation(); this.openValidatedUrl(e.threadUrl); }),
            )))
          .when(hasQuick, (el) => el.child(
            h_flex().id(`${id}-quick`).flex_none().items_center().gap(4)
              .opacity(showQuick ? 1 : 0).transition("opacity", FADE)
              .when(!showQuick, (q) => q.invisible())
              .on_mouse_down("left", (_ev, c) => c.stop_propagation())
              .child(div().id(`${id}-quick-approve`).h(21).w(22).flex().items_center().justify_center().rounded(5)
                .border(1).border_color(alpha(OK, "55")).bg(alpha(OK, "14")).cursor_pointer()
                .hover((s) => s.bg(alpha(OK, "28"))).role("button").accessibility_label("Approve memory entry").tooltip("Approve to current memory")
                .on_click((_ev, cx) => {
                  cx.stop_propagation();
                  runApproveMemory({ slug: p.slug, machine: this.machine, entry: e, state: this.dossier, cx, onDone: (c) => this.load(c, true) });
                })
                .child(svg(`${MOD}/icons/check.svg`).size(11).text_color(OK)))
              .child(div().id(`${id}-quick-reject`).h(21).w(22).flex().items_center().justify_center().rounded(5)
                .border(1).border_color(t.border).bg(alpha(t.foreground, "04")).cursor_pointer()
                .hover((s) => s.border_color(alpha(OVER, "66")).bg(alpha(OVER, "18"))).role("button").accessibility_label("Reject memory entry").tooltip("Reject with reason")
                .on_click((_ev, cx) => {
                  cx.stop_propagation();
                  this.selectMemoryEntry(e.id, cx, !isSplit, "existing");
                })
                .child(svg(`${MOD}/icons/x.svg`).size(11).text_color(t.muted)))
              .child(div().id(`${id}-quick-lead`).h(21).px(6).flex().items_center().rounded(5)
                .border(1).border_color(alpha(PURPLE, "50")).bg(alpha(PURPLE, "14")).cursor_pointer()
                .hover((s) => s.bg(alpha(PURPLE, "28"))).text_size(10).font_medium().text_color(PURPLE)
                .role("button").accessibility_label("Ask Lead to resolve")
                .tooltip(leadTerm ? `Ask Lead (${leadTerm}) to resolve` : "Open Lead prompt in dossier")
                .on_click((_ev, cx) => {
                  cx.stop_propagation();
                  this.selectMemoryEntry(e.id, cx, !isSplit, "lead");
                })
                .child("Ask Lead")),
          ))));
  }

  // ---- Files ----

  filePills(t, p) {
    const n = artifactCounts(p.files.artifacts);
    const pill = (key, label, on, act) => div().id(`t3-project-pill-${key}`).h(22).px(8).flex().flex_none().items_center().rounded(11).text_size(11).font_medium()
      .border(1).border_color(on ? alpha(t.foreground, "33") : t.border).text_color(on ? t.foreground : t.dim).when(on, (el) => el.bg(alpha(t.foreground, "14")))
      .when(Boolean(act), (el) => el.cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { cx.stop_propagation(); act(cx); }))
      .child(label);
    const flip = (key) => (cx) => { this.show = { ...this.show, [key]: !this.show[key] }; this.refreshRoots(cx); cx.notify(); };
    return h_flex().id("t3-project-pills").flex_none().px(12).pb(2).gap(6).items_center()
      .child(pill("deliverables", `Deliverables (${n.deliverable})`, true, null))
      .when(n.media > 0, (el) => el.child(pill("media", `+ Media (${n.media})`, this.show.media, flip("media"))))
      .when(n.scratch > 0, (el) => el.child(pill("scratch", `+ Scratch (${n.scratch})`, this.show.scratch, flip("scratch"))));
  }

  // ---- Config (reached via Config gear in header) ----

  group(t, id, title, count, body) {
    const open = this.open.has(id);
    return v_flex().id(`t3-project-group-${id}`).flex_none()
      .child(h_flex().id(`t3-project-group-${id}-head`).h(26).px(12).gap(6).items_center().cursor_pointer().text_size(11).font_medium().text_color(t.dim)
        .hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => { if (open) this.open.delete(id); else this.open.add(id); cx.notify(); })
        .child(div().w(10).child(open ? "▾" : "▸")).child(div().flex_1().child(title)).when(count != null, (el) => el.child(div().font_family(mono()).child(String(count)))))
      .when(open, (el) => el.child(body));
  }

  config(t, p) {
    const links = p.budget.links;
    return v_flex().id("t3-project-config").pb(12)
      .child(h_flex().px(12).py(4).items_center().justify_between().text_size(11).text_color(t.dim)
        .child("Project settings")
        .child(div().cursor_pointer().hover((s) => s.text_color(t.foreground))
          .on_click((_e, cx) => { this.setTab(this.lastMainTab); cx.notify(); }).child("Done")))
      .child(this.group(t, "context", "Context links", links.length, v_flex().id("t3-project-links")
        .children(links.length ? links.map((l, i) => this.linkRow(t, l, i)) : [div().id("t3-project-links-none").px(28).py(4).text_size(12).text_color(t.dim).child("No links")])))
      .child(this.group(t, "config", "project.json", null, v_flex().id("t3-project-keys").children(CONFIG_KEYS.map((k) => this.keyRow(t, p, k)))))
      .child(this.group(t, "trust", "Bootstrap", null, this.trustRow(t, p)));
  }

  linkRow(t, l, i) {
    const key = `link:${l.label}`, busy = this.busy.has(key), err = this.rowError[key];
    const pill = (load) => {
      const on = l.load === load;
      return div().id(`t3-project-link-${i}-${load}`).px(6).h(18).flex().items_center().rounded(3).text_size(10).font_medium()
        .text_color(on ? t.foreground : t.dim).when(on, (el) => el.bg(alpha(t.foreground, "1a")))
        .when(!on && !busy && !l.url, (el) => el.cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { cx.stop_propagation(); this.toggleLink(cx, l); }))
        .child(load);
    };
    return v_flex().id(`t3-project-link-${i}`).pl(28).pr(12).py(3).border_b(1).border_color(alpha(t.border, "80"))
      .child(h_flex().id(`t3-project-link-${i}-row`).gap(6).items_center().text_size(12)
        .child(div().flex_1().min_w(0).truncate().text_color(l.exists ? t.foreground : t.dim).tooltip(l.target).child(l.label))
        .child(div().font_family(mono()).text_size(11).text_color(l.inlined ? SEG.inlineLinks : t.dim).child(`${kb(l.bytes)}K`))
        .child(h_flex().id(`t3-project-link-${i}-load`).p(1).gap(1).rounded(4).border(1).border_color(t.border).when(busy, (el) => el.opacity(0.5))
          .child(pill("inline")).child(pill("reference"))))
      .when(l.load === "inline" && !l.inlined, (el) => el.child(div().id(`t3-project-link-${i}-note`).text_size(10).text_color(WARN).child("Inline but not inlined: past the 8 KB link cap or missing.")))
      .when(Boolean(err), (el) => el.child(div().id(`t3-project-link-${i}-err`).text_size(11).text_color(OVER).child(err)));
  }

  keyRow(t, p, k) {
    const value = p.config[k.key], editing = this.editing?.key === k.key, busy = this.busy.has(k.key), err = this.rowError[k.key];
    const text = configText(value), choices = pickerChoices(k), picking = this.picking === k.key && Boolean(choices);
    const saved = this.saved?.key === k.key ? this.saved.text : "";
    const chip = (c) => {
      const on = c === text;
      return div().id(`t3-project-key-${k.key}-pick-${c}`).px(6).h(18).flex().items_center().rounded(3).text_size(11).font_family(mono()).cursor_pointer()
        .text_color(on ? t.foreground : t.dim).when(on, (el) => el.bg(alpha(t.foreground, "1a"))).when(!on, (el) => el.hover((s) => s.text_color(t.foreground)))
        .tooltip(on ? "Current value" : `Set ${c}`)
        .on_click((_e, cx) => { cx.stop_propagation(); this.pick(cx, k.key, c); })
        .child(c);
    };
    const strip = h_flex().id(`t3-project-key-${k.key}-picker`).flex_1().min_w(0).h(22).items_center().gap(4)
      .child(h_flex().id(`t3-project-key-${k.key}-choices`).p(1).gap(1).rounded(4).border(1).border_color(t.border).children((choices ?? []).map(chip)))
      .child(div().id(`t3-project-key-${k.key}-pick-cancel`).w(18).h(18).flex().items_center().justify_center().rounded(3).text_size(12).text_color(t.dim).cursor_pointer()
        .hover((s) => s.text_color(t.foreground).bg(alpha(t.foreground, "0d"))).tooltip("Cancel (Esc)")
        .on_click((_e, cx) => { cx.stop_propagation(); this.picking = null; cx.notify(); }).child("×"));
    return v_flex().id(`t3-project-key-${k.key}`).pl(28).pr(12).py(4).gap(2).border_b(1).border_color(alpha(t.border, "80"))
      .child(h_flex().id(`t3-project-key-${k.key}-row`).gap(8).items_center()
        .child(div().w(110).flex_none().text_size(11).text_color(t.dim).tooltip(k.key).child(k.label))
        .child(editing
          ? div().flex_1().min_w(0).h(22).child(Input.new(this.editing.input).w_full().h_full().text_size(12).font_family(mono()))
          : picking ? strip
          : div().id(`t3-project-key-${k.key}-value`).flex_1().min_w(0).truncate().h(22).flex().items_center().px(4).rounded(3).text_size(12).font_family(mono())
            .text_color(text ? t.foreground : t.dim).when(busy, (el) => el.opacity(0.5))
            .when(!busy, (el) => el.cursor_pointer().hover((s) => s.bg(alpha(t.foreground, "0d"))))
            .tooltip(choices ? "Click to choose" : "Click to edit, Enter to save")
            .on_click((_e, cx) => { if (busy) return; if (choices) this.startPick(cx, k.key); else this.startEdit(cx, k.key); })
            .child(text || "—")))
      .when(editing, (el) => el.child(div().id(`t3-project-key-${k.key}-hint`).text_size(10).text_color(t.dim)
        .child(k.kind === "list" ? "Comma-separated. Empty clears. Enter saves, Esc cancels." : "Enter saves, Esc cancels.")))
      .when(picking, (el) => el.child(div().id(`t3-project-key-${k.key}-hint`).text_size(10).text_color(t.dim).child("Pick a value to save it. Esc or × cancels.")))
      .when(Boolean(saved) && !picking && !busy, (el) => el.child(div().id(`t3-project-key-${k.key}-saved`).text_size(10).text_color(t.dim).child(saved)))
      .when(Boolean(err), (el) => el.child(div().id(`t3-project-key-${k.key}-err`).text_size(11).text_color(OVER).child(err)));
  }

  trustRow(t, p) {
    const tr = p.trust, color = tr.mismatch ? OVER : tr.trusted ? SEG.inlineLinks : t.dim;
    const word = !tr.configured && tr.state === "none" ? "none configured" : tr.mismatch ? "changed since approved" : tr.trusted ? "trusted" : tr.state;
    return v_flex().id("t3-project-trust").pl(28).pr(12).py(4).gap(3)
      .child(h_flex().id("t3-project-trust-row").gap(8).items_center()
        .child(svg(`${MOD}/icons/lock.svg`).size(12).flex_none().text_color(t.dim))
        .child(div().flex_1().text_size(12).text_color(color).child(word))
        .when(Boolean(tr.sha), (el) => el.child(div().font_family(mono()).text_size(11).text_color(t.dim).tooltip(tr.sha).child(tr.sha.slice(0, 12)))))
      .when(Boolean(tr.reason), (el) => el.child(div().id("t3-project-trust-reason").text_size(11).text_color(t.dim).child(tr.reason)))
      .when(tr.configured && !tr.trusted, (el) => el.child(div().id("t3-project-trust-hint").text_size(11).text_color(t.dim)
        .child(`Approve in a terminal: proj trust ${p.slug}`)));
  }

  editSheetView(t, s, _cx) {
    const head = h_flex().id("t3-project-sheet-head").flex_none().h(36).px(8).gap(4).items_center().border_b(1).border_color(t.border)
      .child(this.icon(t, "t3-project-sheet-back", "chevron-left", "Back", (cx) => this.cancelFileEdit(cx)))
      .child(div().id("t3-project-sheet-name").flex_1().min_w(0).truncate().text_size(12).font_medium().tooltip(s.file.abs).child(s.file.name))
      .child(button(t, "t3-project-sheet-cancel", { text: "Cancel", act: (cx) => this.cancelFileEdit(cx) }))
      .child(button(t, "t3-project-sheet-save", { text: s.saving ? "Saving…" : "Save", variant: "primary", disabled: !s.dirty || s.saving, act: (cx) => this.saveFileEdit(cx) }));
    const body = s.loading
      ? this.empty(t, "Reading…", "", true)
      : s.editor
        ? div().id("t3-project-sheet-editor").flex_1().min_h(0).child(Editor.new(s.editor).size_full())
        : this.empty(t, "Couldn't open editor", s.error || "Unable to read file.");
    return v_flex().id("t3-project-sheet").flex_1().min_h(0).w_full().bg(t.background)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(head)
      .when(Boolean(s.error), (el) => el.child(div().id("t3-project-sheet-err").flex_none().px(12).py(4).text_size(11).text_color(OVER).child(s.error)))
      .child(body);
  }
}

const pick = (cfg) => Object.fromEntries(CONFIG_KEYS.map(({ key }) => [key, cfg[key]]));

/** @param {[string, string[]][]} [tries] */
function cx_open(target, on, tries = [["open", [target]]]) {
  const url = /^https?:\/\//.test(target);
  (async () => {
    for (const [cmd, args] of tries) if ((await exec(cmd, args, { on: url ? null : on }).catch(() => null))?.code === 0) return;
    notify({ title: "Couldn't open it", body: target, level: "warning" });
  })();
}
