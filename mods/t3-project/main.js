// The space panel's Project page (docs/internals/specs/project.md): the `proj` project the active terminal works in, its 16 KB
// context budget pinned on top, then its Cards (the Board's open cards), its Files (shared FileBrowser) or its Config. Everything it learns or changes goes through `proj` (model.js).
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Editor, EditorState } from "gpui-base";
import { checking, spaces, panes, terminals, focused, nextCommand, exec, run, readTextFile, writeTextFile, theme, settings, home, notify } from "herdr";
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

const MOD = "mods/t3-project";
// What a page looks at: the focus each LOOK ms (cheap, no process), the project again each FRESH ms while shown, the list each LIST.
const LOOK = 1000, FRESH = 15000, LIST = 60000, PROJ_WAIT = 10000;
// The budget's parts, as v2.html draws them; warn and over are the bar's readout past 90% and past the limit.
const SEG = { contract: "#545f6e", openWork: "#a8876e", onboarding: "#6e87a1", state: "#99a87a", memory: "#8a82a6", inlineLinks: "#7ca69c", artifacts: "#a1748f" };
// A card's column pill.
const COL = { in_review: "#d4a656", in_progress: "#6e87a1", todo: "#7f8a99", backlog: "#6b7280" };
const WARN = "#d4a656", OVER = "#d46a6a";

const zoom = () => Number(settings()?.zoom) || 1;
const mono = () => /** @type {string} */ (settings().font_family);
const proj = (args, on) => exec("proj", args, { on, timeout: PROJ_WAIT }).catch((e) => ({ code: -1, stdout: "", stderr: `Error: ${e?.message ?? e}` }));

export default class Project extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    /** @type {{ slug: string, by: string } | null} */ this.at = null;
    this.project = null; this.problem = ""; this.loading = false;
    this.projects = []; this.listAt = 0; this.shownAt = 0; this.machine = null;
    this.focusedTerminal = ""; this.focusedPane = null; this.focusedCwd = "";
    this.tab = "cards";
    /** Files tab's artifact pills: Deliverables always, Media and Scratch on demand. */ this.show = { media: false, scratch: false };
    /** @type {any} */ this.editing = null;
    /** @type {string | null} */ this.picking = null;
    /** @type {{ key: string, text: string } | null} */ this.saved = null;
    /** @type {any} */ this.fileEdit = null;
    this.rowError = {}; this.busy = new Set(); this.open = new Set(["context", "config", "trust"]);
    this.hot = null; this.width = 380;
    this.inbox = { base: null, ids: null };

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
          // Text only: proj marks a video, image or studio bundle not editable, and an older proj's extension says the same.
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
          if (this.fileEdit) this.cancelFileEdit(cx);
          else if (this.browser.isPreviewOpen()) this.browser.closePreview(cx);
          else closeSurface();
        } else if (c === "refresh") {
          this.load(cx, true);
        } else if (c === "tab:cards" || c === "tab:files" || c === "tab:config") {
          this.tab = c.slice(4);
          this.stopEdit();
          if (this.tab === "files") this.browser.focusList();
        } else if (c.startsWith("open:") && this.project) {
          this.openFile(c.slice(5), cx);
        }
        cx.notify();
      }
    });
  }

  // A file by name, relPath or absPath, previewed in Files; an artifact behind an off pill turns its pill on first.
  openFile(want, cx) {
    const p = this.project;
    if (!p) return;
    const all = [...p.files.core, ...p.files.links, ...p.files.artifacts];
    const f = all.find((x) => x.name === want || x.rel === want || x.abs === want)
      ?? p.files.artifacts.find((x) => x.rel && want.endsWith("/" + x.rel.replace(/^artifacts\//, "")));
    if (!f) { notify({ title: "Not in this project's files", body: want, level: "warning" }); return; }
    this.tab = "files";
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
    if (machine !== this.machine) { this.machine = machine; this.projects = []; this.listAt = 0; this.inbox = { base: null, ids: null }; }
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
      this.at = at; this.project = null; this.problem = ""; this.stopFileEdit(); this.stopEdit(); this.picking = null; this.saved = null; this.rowError = {};
      this.browser.closePreview(cx);
      this.browser.setRoots([], cx);
      if (at) this.load(cx, true); else cx.notify();
    } else if (at && Date.now() - this.shownAt > FRESH && !this.loading && !this.fileEdit?.dirty) {
      this.load(cx);
    }
  }

  list(cx) {
    this.listing = true;
    cx.spawn(async (cx) => {
      const raw = parseJson(await proj(LIST_ARGS, this.machine));
      this.listing = false; this.listAt = Date.now();
      if (raw) { this.projects = normalizeList(raw); cx.notify(); }
    });
  }

  load(cx, fresh = false) {
    const slug = this.at?.slug;
    if (!slug) return;
    this.loading = true; this.shownAt = Date.now();
    if (fresh) cx.notify();
    cx.spawn(async (cx) => {
      const res = await proj(showArgs(slug), this.machine);
      if (this.at?.slug !== slug) return;
      this.loading = false;
      const raw = parseJson(res);
      if (!raw) { this.problem = cliError(res); cx.notify(); return; }
      const p = normalizeShow(raw, home());
      this.project = { ...p, budget: p.budget ?? await this.estimate(p) };
      this.problem = "";
      this.refreshRoots(cx);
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
    this.busy.add(key); delete this.rowError[key]; cx.notify();
    const res = await proj(argv, this.machine);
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

  // A choice or switch row writes only from its picker: the current value or Cancel closes it with no write.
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

  // Project inline Edit + safe writeTextFile save (refreshes `proj show` so the 16 KB budget bar updates immediately).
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
        s.original = text;
        s.dirty = false;
        s.saving = false;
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

  // The Plannotator Inbox's address and this project's id there, read once a machine; the token in the same file is never read out.
  async inboxLinks() {
    if (!this.inbox.base) {
      const raw = await readTextFile(`${home()}/.plannotator/inbox/inbox.json`, { on: this.machine }).catch(() => null);
      let cfg = null; try { cfg = JSON.parse(raw ?? ""); } catch { cfg = null; }
      const local = typeof cfg?.url === "string" ? cfg.url.replace(/\/+$/, "") : "", tail = typeof cfg?.tailscale?.url === "string" ? cfg.tailscale.url.replace(/\/+$/, "") : "";
      this.inbox.base = (this.machine ? tail || local : local || tail) || null;
    }
    if (!this.inbox.ids) this.inbox.ids = parseJson(await exec("plannotator", ["inbox", "projects", "--json"], { on: this.machine, timeout: PROJ_WAIT }).catch(() => null));
    return { base: this.inbox.base, id: plannotatorProjectId(this.inbox.ids, this.project?.plannotatorPath ?? "") };
  }

  // `where`: "board", "inbox", or { card } / { thread } for one card or its thread. Zen first, then the default browser.
  openPlannotator(cx, where) {
    cx.spawn(async () => {
      const links = await this.inboxLinks();
      // proj's boardUrl names the Board when this machine's inbox.json doesn't.
      const base = links.base || (this.project?.board?.boardUrl ?? "").replace(/\/?#.*$/, "").replace(/\/+$/, "") || null, id = links.id;
      const url = where === "board" ? boardUrl(base, id) : where === "inbox" ? inboxUrl(base, id)
        : where?.thread ? threadUrl(base, id, where.thread) : where?.card ? cardBoardUrl(base, id, where.card) : null;
      if (url) cx_open(url, null, urlOpeners(url)); else notify({ title: "Plannotator unavailable", body: "The Plannotator Inbox isn't running here.", level: "warning" });
    });
  }

  render(cx) {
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
    return root
      .child(this.card(t, p))
      .child(this.budget(t, p.budget))
      .when(!expanded, (el) => el.child(this.toggle(t)))
      .when(this.tab === "cards", (el) => el.child(div().id("t3-project-cards-body").flex_1().min_h(0).overflow_y_scrollbar().child(this.cards(t, p))))
      .when(this.tab === "files", (el) => el.when(!expanded, (e) => e.child(this.filePills(t, p))).child(this.browser.render(t, cx)))
      .when(this.tab === "config", (el) => el.child(div().id("t3-project-body").flex_1().min_h(0).overflow_y_scrollbar().child(this.config(t, p))));
  }

  empty(t, title, hint, loading = false) {
    return v_flex().id("t3-project-empty").size_full().items_center().justify_center().gap(6).px(24).text_center()
      .child(svg(`${MOD}/icons/${loading ? "loader-circle" : "folder-kanban"}.svg`).size(20).text_color(loading ? t.working : t.dim))
      .child(div().id("t3-project-empty-title").text_size(13).font_medium().child(title))
      .when(Boolean(hint), (el) => el.child(div().id("t3-project-empty-hint").text_size(12).text_color(t.dim).child(hint)));
  }

  icon(t, id, icon, label, act) {
    return button(t, id, { icon: `${MOD}/icons/${icon}.svg`, label, hot: this.hot === id, act })
      .tooltip(label).on_hover((on, cx) => { this.hot = on ? id : this.hot === id ? null : this.hot; cx.notify(); });
  }

  // Compact card: name and slug, the Board, Inbox and folder, and the lead's state in one quiet line.
  card(t, p) {
    const lead = p.lead ? `lead ${p.lead.terminal} · ${p.lead.status}` : "no lead";
    return v_flex().id("t3-project-card").flex_none().px(12).pt(10).pb(8).gap(2).border_b(1).border_color(t.border)
      .child(h_flex().id("t3-project-card-top").items_center().gap(6)
        .child(svg(`${MOD}/icons/folder-kanban.svg`).size(14).flex_none().text_color(t.accent))
        .child(div().id("t3-project-name").flex_1().min_w(0).truncate().font_semibold().child(p.name || p.slug))
        .child(this.icon(t, "t3-project-board", "kanban", "Open Board", (cx) => this.openPlannotator(cx, "board")))
        .child(this.icon(t, "t3-project-inbox", "inbox", "Open Inbox", (cx) => this.openPlannotator(cx, "inbox")))
        .child(this.icon(t, "t3-project-folder", "folder-open", "Open folder", () => this.openOut(p.dir)))
        .child(this.icon(t, "t3-project-refresh", this.loading ? "loader-circle" : "refresh-cw", "Refresh", (cx) => this.load(cx, true))))
      .child(div().id("t3-project-meta").truncate().text_size(11).font_family(mono()).text_color(t.dim)
        .child(`${p.slug} · ${lead}${p.workers ? ` · ${p.workers} worker${p.workers === 1 ? "" : "s"}` : ""}`));
  }

  // Pinned: the 16 KB meter, its parts in proj's order, a warning once it's past the limit.
  budget(t, b) {
    const level = budgetLevel(b), color = level === "over" ? OVER : level === "warn" ? WARN : t.dim;
    const parts = segments(b), free = Math.max(0, 1 - parts.reduce((a, s) => a + s.share, 0));
    return v_flex().id("t3-project-budget").flex_none().px(12).py(8).gap(6).border_b(1).border_color(t.border)
      .child(h_flex().id("t3-project-budget-head").items_center().justify_between().text_size(11)
        .child(div().id("t3-project-budget-label").text_color(t.dim).child(b.estimated ? "Context budget (estimated)" : "Context budget"))
        .child(div().id("t3-project-budget-readout").font_family(mono()).text_color(color).child(`${kb(b.total)} / ${kb(b.limit || LIMIT)} KB`)))
      .child(h_flex().id("t3-project-budget-bar").h(6).w_full().rounded(3).overflow_hidden().bg(alpha(t.foreground, "0f"))
        .children(parts.map((s) => div().id(`t3-project-seg-${s.key}`).h_full().w(/** @type {`${number}%`} */ (`${Number((s.share * 100).toFixed(2))}%`)).bg(SEG[s.key]).tooltip(`${s.label} ${kb(s.bytes)} KB`)))
        .when(free > 0, (el) => el.child(div().id("t3-project-seg-free").flex_1())))
      .child(h_flex().id("t3-project-budget-legend").flex_wrap().gap_x(10).gap_y(2).text_size(10).text_color(t.dim)
        .children(SECTIONS.filter(([k]) => b.sections[k] > 0 || k === "contract").map(([k, label]) => h_flex().id(`t3-project-legend-${k}`).items_center().gap(4)
          .child(div().w(6).h(6).rounded(1).bg(SEG[k])).child(`${label} ${kb(b.sections[k])}`))))
      .when(Boolean(overBudgetText(b)), (el) => el.child(div().id("t3-project-budget-alert").text_size(11).text_color(OVER).child(overBudgetText(b))))
      .when(b.warnings.length > 0, (el) => el.children(b.warnings.map((w, i) => div().id(`t3-project-warn-${i}`).text_size(11).text_color(WARN).child(w))));
  }

  toggle(t) {
    const board = this.project?.board, dot = cardsNeedAttention(board);
    const seg = (id, label, withDot = false) => {
      const on = this.tab === id;
      return div().id(`t3-project-tab-${id}`).flex_1().h(24).flex().items_center().justify_center().rounded(4).text_size(12).font_medium().cursor_pointer()
        .text_color(on ? t.foreground : t.dim).when(on, (el) => el.bg(alpha(t.foreground, "14"))).when(!on, (el) => el.hover((s) => s.text_color(t.foreground)))
        .role("tab").accessibility_label(label)
        .on_click((_e, cx) => {
          this.tab = id;
          this.stopEdit(); this.picking = null;
          if (id === "files") this.browser.focusList();
          cx.notify();
        }).child(h_flex().items_center().gap(5).child(label)
          .when(withDot, (el) => el.child(div().id(`t3-project-tab-${id}-dot`).size(6).rounded_full().bg(WARN).tooltip("A card is stale or asks for you"))));
    };
    return h_flex().id("t3-project-toggle").flex_none().mx(12).my(8).p(2).gap(2).rounded(6).border(1).border_color(t.border)
      .child(seg("cards", `Cards (${openCardCount(board)})`, dot)).child(seg("files", "Files")).child(seg("config", "Config"));
  }

  // ---- Cards ----

  cards(t, p) {
    const b = p.board;
    const note = (id, title, hint, icon = "kanban") => v_flex().id(`t3-project-cards-${id}`).items_center().gap(6).px(24).py(28).text_center()
      .child(svg(`${MOD}/icons/${icon}.svg`).size(18).text_color(t.dim))
      .child(div().text_size(13).font_medium().child(title))
      .when(Boolean(hint), (el) => el.child(div().text_size(12).text_color(t.dim).child(hint)));
    const footer = b.uncardedWorkers > 0
      ? h_flex().id("t3-project-uncarded").mx(12).mt(8).mb(12).px(10).py(6).gap(6).items_center().rounded(6).bg(alpha(WARN, "1a")).text_size(11).text_color(WARN)
        .child(div().flex_1().child(`${b.uncardedWorkers} live worker${b.uncardedWorkers === 1 ? "" : "s"} on no card. Spawn with --card so the Board tracks them.`))
      : null;
    const body = v_flex().id("t3-project-cards").pb(8);
    const withFooter = (el) => footer ? el.child(footer) : el;
    if (!b.available) return withFooter(body.child(note("offline", "Board offline", "Plannotator didn't answer proj. Cards come back when it does.", "inbox")));
    if (b.legacy) return withFooter(body.child(note("legacy", "No card details from this proj", "Update proj for cards here; the Board still opens from the header.")));
    const groups = groupCards(b).filter((g) => g.cards.length);
    if (!groups.length) return withFooter(body.child(note("none", "No open cards", "Nothing on this project's Board is open.")));
    const now = Date.now();
    return withFooter(body
      .children(groups.map((g) => v_flex().id(`t3-project-cards-${g.key}`).flex_none()
        .child(h_flex().h(26).px(12).items_center().gap(6).text_size(11).font_medium().text_color(g.key === "needs" ? WARN : t.dim)
          .child(div().flex_1().child(g.title)).child(div().font_family(mono()).child(String(g.cards.length))))
        .children(g.cards.map((c) => this.cardRow(t, c, now))))));
  }

  chip(t, id, text, tip, act, color = null) {
    return div().id(id).h(18).px(6).flex().flex_none().items_center().rounded(4).text_size(10).font_family(mono()).cursor_pointer()
      .bg(alpha(color ?? t.foreground, "14")).text_color(color ?? t.muted).hover((s) => s.bg(alpha(color ?? t.foreground, "26")).text_color(t.foreground))
      .tooltip(tip).on_click((_e, cx) => { cx.stop_propagation(); act(cx); }).child(text);
  }

  cardRow(t, c, now) {
    const id = `t3-project-card-${c.id}`, col = COL[c.column] ?? t.dim, age = relAge(c.heardAt, now);
    return v_flex().id(id).mx(8).mb(4).px(8).py(6).gap(4).rounded(6).border(1).border_color(c.stale ? alpha(WARN, "66") : t.border)
      .child(h_flex().id(`${id}-top`).items_center().gap(6)
        .child(div().id(`${id}-col`).h(16).px(5).flex().flex_none().items_center().rounded(3).text_size(10).font_medium().bg(alpha(col, "26")).text_color(col).child(columnLabel(c.column)))
        .child(div().id(`${id}-title`).flex_1().min_w(0).truncate().text_size(12).font_medium().tooltip(c.initiative ? `${c.title} · ${c.initiative}` : c.title).child(c.title))
        .when(Boolean(age), (el) => el.child(div().id(`${id}-age`).flex_none().text_size(10).font_family(mono()).text_color(c.stale ? WARN : t.dim).tooltip(c.stale ? "Stale: no word in a while" : "Last heard").child(age)))
        .child(this.icon(t, `${id}-board`, "kanban", "Open card on the Board", (cx) => this.openPlannotator(cx, { card: c.id })))
        .when(Boolean(c.threadId), (el) => el.child(this.icon(t, `${id}-thread`, "inbox", "Open its thread", (cx) => this.openPlannotator(cx, { thread: c.threadId })))))
      .when(Boolean(c.you), (el) => el.child(div().id(`${id}-you`).text_size(11).text_color(WARN).child(`You: ${c.you}`)))
      .when(Boolean(c.say), (el) => el.child(div().id(`${id}-say`).text_size(11).text_color(t.dim).child(c.say)))
      .when(c.workers.length > 0 || c.artifacts.length > 0, (el) => el.child(h_flex().id(`${id}-chips`).flex_wrap().gap(4)
        .children(c.workers.map((w, i) => this.chip(t, `${id}-w-${i}`, w.name ? `${w.terminal} · ${w.name}` : w.terminal,
          `Focus ${w.terminal}${w.status ? ` (${w.status})` : ""}`, () => run("agent.focus", { terminal: w.terminal }))))
        .children(c.artifacts.map((a, i) => this.chip(t, `${id}-a-${i}`, a.name, `Preview ${a.rel}`, (cx) => this.openFile(a.rel, cx), SEG.artifacts)))));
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
    // A choice or a switch opens a picker on a click and writes only on a different pick; text and lists open an input.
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

  // Read-only on purpose: a bootstrap script runs as the person, so only `proj trust` in a terminal approves it.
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

  // Inline Edit view rendered inside the FileBrowser preview slot (budget stays pinned above).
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

// A file, folder or URL handed to the system's opener (or `tries` in turn), on the space's machine for a path.
/** @param {[string, string[]][]} [tries] */
function cx_open(target, on, tries = [["open", [target]]]) {
  const url = /^https?:\/\//.test(target);
  (async () => {
    for (const [cmd, args] of tries) if ((await exec(cmd, args, { on: url ? null : on }).catch(() => null))?.code === 0) return;
    notify({ title: "Couldn't open it", body: target, level: "warning" });
  })();
}
