// Floating Control Room overlay for t3-project: the draggable Agent Inspector (Overview / Report / Artifacts / Session
// + Peek / Focus / Explicit Resume / New Follow-up / Resolve).
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { exec, run, terminals, theme, settings, props, openOverlay, closeOverlay, notify } from "herdr";
import { button } from "./button.js";
import { alpha } from "./color.js";
import { crewBadges } from "./crew-view.js";
import { markdownProse } from "./prose.js";
import { cliError, parseJson, relAge } from "./model.js";
import {
  emptyRoom, normalizeRoom, normalizeSession, normalizeFollowUpResult, normalizeResumeResult, normalizeResolveResult, normalizeReloadLeadResult,
  classifySessionError, roomArgs, roomSessionArgs, roomResumeArgs, roomResolveArgs, leadReloadArgs, followUpArgs, isLeadAgent, isCrewAgent, roleLabel, isAgentLive, resolveLead,
  childAgents, formatDuration, artifactDisplayName, defaultFollowUpCard,
  encodePanelLink, resolveDelegator,
} from "./room-model.js";

const MOD = "mods/t3-project";
const PROJ_WAIT = 15000;
// proj lead --reload runs verifyStartup (up to 20s) before exiting.
const PROJ_RELOAD_WAIT = 45000;
const WARN = "#d4a656", OVER = "#d46a6a", OK = "#7ca69c", BLUE = "#6e87a1", PURPLE = "#8a82a6", ART = "#a1748f";

export const STATUS_COLOR = {
  running: BLUE,
  blocked: WARN,
  failed: OVER,
  done: OK,
  unknown: "#7f8a99",
};

const mono = () => /** @type {string} */ (settings().font_family);
const projExec = (argv, on, timeout = PROJ_WAIT) => exec("proj", argv, { on, timeout }).catch((e) => ({ code: -1, stdout: "", stderr: `Error: ${e?.message ?? e}` }));
const stopDown = (_e, cx) => cx.stop_propagation();

// Shared in-process state between the main Project panel and its floating window overlays (same JS module context).
/** @type {Map<string, { project: any, room: any, machine: any }>} */
const SNAPSHOTS = new Map();
/** @type {Set<string>} */
const OPEN_OVERLAYS = new Set();

export function registerRoomSnapshot(slug, snap) {
  if (slug) SNAPSHOTS.set(slug, snap);
}

export function getRoomSnapshot(slug) {
  return slug ? SNAPSHOTS.get(slug) ?? null : null;
}

export function overlayClosed(id) {
  if (id) OPEN_OVERLAYS.delete(id);
}

export function closeProjectOverlays() {
  if (!OPEN_OVERLAYS.size) return false;
  const ids = [...OPEN_OVERLAYS];
  OPEN_OVERLAYS.clear();
  for (const id of ids) closeOverlay(id);
  return true;
}

/** Open (or replace in-place) the draggable floating Agent Inspector window. */
export function openAgentInspector({ slug, taskId, tab = "overview", followUp = false, machine = null }) {
  if (!slug || !taskId) return "";
  const id = openOverlay({
    mod: "t3-project",
    kind: "window",
    frame: "none",
    key: "t3-project-inspector",
    width: 540,
    height: 580,
    props: { overlayView: "inspector", slug, taskId, tab, followUp: Boolean(followUp), machine },
  });
  if (id) OPEN_OVERLAYS.add(id);
  return id;
}

// ---- Lifecycle for overlay instances inside Project View ----

export function initOverlay(view, cx) {
  const p = props() ?? {};
  view.handle = cx.focus_handle();
  view.hot = null;
  view.overlayKind = p.overlayView;
  view.overlaySlug = p.slug || "";
  view.overlayMachine = p.machine ?? null;
  view.overlayId = p.overlay || "";
  if (view.overlayId) OPEN_OVERLAYS.add(view.overlayId);

  // A window of a kind this version no longer has (opened by a panel still running older code) closes itself.
  if (view.overlayKind !== "inspector") {
    if (view.overlayId) closeOverlay(view.overlayId);
    return;
  }

  if (view.overlayKind === "inspector") {
    view.insTaskId = p.taskId || "";
    view.insTab = ["overview", "report", "artifacts", "session"].includes(p.tab) ? p.tab : "overview";
    view.insLoading = false;
    view.insError = "";
    view.insFetchedAgent = null;
    view.insFetchSeq = 0;
    view.insResumeSeq = 0;
    view.insResolveSeq = 0;
    view.insReloadSeq = 0;
    view.insWantFollowUp = Boolean(p.followUp);
    view.insSession = { loading: false, data: null, error: "", kind: "", taskId: "" };
    view.insResume = { busy: false, error: "", terminal: "" };
    view.insResolve = { busy: false, error: "", resolved: false };
    view.insReload = { busy: false, error: "" };
    view.insFollowUp = null;
    view.insCopied = "";
    const agent = currentAgent(view);
    if (!agent && view.overlaySlug && view.insTaskId) refreshInspectorTask(view, cx);
    if (view.insWantFollowUp && agent) { view.insWantFollowUp = false; openFollowUpDrawer(view, agent, cx); }
    if (view.insTab === "session" && agent?.sessionId) loadInspectorSession(view, agent, cx);
    view.handle.focus();
    return;
  }

}

export function closeOverlayView(view) {
  releaseFollowUpInputs(view);
  overlayClosed(view.overlayId);
}

function releaseFollowUpInputs(view) {
  view.insFollowUp?.taskInput?.release();
  view.insFollowUp?.cardTitleInput?.release();
  view.insFollowUp?.modelInput?.release();
  view.insFollowUp = null;
}

function currentRoom(view) {
  return getRoomSnapshot(view.overlaySlug)?.room ?? emptyRoom({ available: false });
}

function currentAgent(view) {
  const room = currentRoom(view);
  const found = room.agents.find((a) => a.taskId === view.insTaskId);
  if (found) return found;
  if (view.insFetchedAgent?.taskId === view.insTaskId) return view.insFetchedAgent;
  return null;
}

function switchInspectorTask(view, taskId, cx, tab = "overview") {
  if (!taskId) return;
  releaseFollowUpInputs(view);
  view.insFetchSeq = (view.insFetchSeq ?? 0) + 1;
  view.insResumeSeq = (view.insResumeSeq ?? 0) + 1;
  view.insResolveSeq = (view.insResolveSeq ?? 0) + 1;
  view.insReloadSeq = (view.insReloadSeq ?? 0) + 1;
  view.insWantFollowUp = false;
  view.insTaskId = taskId;
  view.insTab = tab;
  view.insLoading = false;
  view.insError = "";
  view.insResume = { busy: false, error: "", terminal: "" };
  view.insResolve = { busy: false, error: "", resolved: false };
  view.insReload = { busy: false, error: "" };
  view.insSession = { loading: false, data: null, error: "", kind: "", taskId: "" };
  const agent = currentAgent(view);
  if (!agent) refreshInspectorTask(view, cx);
  else if (tab === "session" && agent.sessionId) loadInspectorSession(view, agent, cx);
  cx.notify();
}

function refreshInspectorTask(view, cx) {
  const targetId = view.insTaskId;
  const { argv, error } = roomArgs(view.overlaySlug, { task: targetId });
  if (error) { view.insError = error; cx.notify(); return; }
  const seq = (view.insFetchSeq = (view.insFetchSeq ?? 0) + 1);
  view.insLoading = true;
  view.insError = "";
  cx.notify();
  cx.spawn(async (cx) => {
    const res = await projExec(argv, view.overlayMachine);
    if (view.insFetchSeq !== seq || view.insTaskId !== targetId) return;
    view.insLoading = false;
    const raw = parseJson(res);
    if (!raw) {
      view.insError = cliError(res);
      cx.notify();
      return;
    }
    const norm = normalizeRoom(raw, view.overlaySlug);
    if (!norm.available) {
      view.insError = norm.error;
      cx.notify();
      return;
    }
    const hit = norm.agents.find((a) => a.taskId === targetId) ?? norm.agents[0] ?? null;
    if (hit) {
      view.insFetchedAgent = hit;
      if (view.insWantFollowUp) { view.insWantFollowUp = false; openFollowUpDrawer(view, hit, cx); }
      if (view.insTab === "session" && hit.sessionId && view.insSession.taskId !== hit.taskId) {
        loadInspectorSession(view, hit, cx);
      }
    } else {
      view.insError = `Task ${targetId} was not returned for ${view.overlaySlug}.`;
    }
    cx.notify();
  });
}

function loadInspectorSession(view, agent, cx) {
  if (!agent?.taskId) return;
  const { argv, error } = roomSessionArgs(view.overlaySlug, agent.taskId);
  if (error) {
    view.insSession = { loading: false, data: null, error, kind: "error", taskId: agent.taskId };
    cx.notify();
    return;
  }
  const targetId = agent.taskId;
  view.insSession = { loading: true, data: null, error: "", kind: "", taskId: targetId };
  cx.notify();
  cx.spawn(async (cx) => {
    const res = await projExec(argv, view.overlayMachine);
    if (view.insTaskId !== targetId) return;
    const raw = parseJson(res);
    if (!raw) {
      const info = classifySessionError(res, agent);
      view.insSession = { loading: false, data: null, error: info.message, kind: info.kind, taskId: targetId };
      cx.notify();
      return;
    }
    const norm = normalizeSession(raw);
    if (!norm) {
      view.insSession = { loading: false, data: null, error: "Invalid session response.", kind: "error", taskId: targetId };
      cx.notify();
      return;
    }
    view.insSession = { loading: false, data: norm, error: "", kind: "ok", taskId: targetId };
    cx.notify();
  });
}

function runExplicitResume(view, agent, cx) {
  if (view.insResume.busy) return;
  const { argv, error } = roomResumeArgs(view.overlaySlug, agent.taskId, agent.canResume);
  if (error) {
    view.insResume = { busy: false, error, terminal: "" };
    cx.notify();
    return;
  }
  const targetId = agent.taskId;
  const seq = (view.insResumeSeq = (view.insResumeSeq ?? 0) + 1);
  view.insResume = { busy: true, error: "", terminal: "" };
  cx.notify();
  cx.spawn(async (cx) => {
    const res = await projExec(argv, view.overlayMachine);
    if (view.insResumeSeq !== seq || view.insTaskId !== targetId) return;
    const raw = parseJson(res);
    if (!raw) {
      view.insResume = { busy: false, error: cliError(res), terminal: "" };
      cx.notify();
      return;
    }
    const parsed = normalizeResumeResult(raw, view.overlaySlug, targetId);
    if (!parsed.ok) {
      view.insResume = { busy: false, error: parsed.error, terminal: "" };
      cx.notify();
      return;
    }
    view.insResume = { busy: false, error: "", terminal: parsed.terminal };
    notify({ title: `Resumed ${agent.title}`, body: parsed.terminal ? `Opened visible terminal ${parsed.terminal}.` : "Opened visible session terminal.", level: "info" });
    run(encodePanelLink("refresh", view.overlaySlug));
    cx.notify();
  });
}

function runResolveTask(view, agent, cx) {
  if (view.insResolve?.busy) return;
  const { argv, error } = roomResolveArgs(view.overlaySlug, agent.taskId, "done");
  if (error) {
    view.insResolve = { busy: false, error, resolved: false };
    cx.notify();
    return;
  }
  const targetId = agent.taskId;
  const seq = (view.insResolveSeq = (view.insResolveSeq ?? 0) + 1);
  view.insResolve = { busy: true, error: "", resolved: false };
  cx.notify();
  cx.spawn(async (cx) => {
    const res = await projExec(argv, view.overlayMachine);
    if (view.insResolveSeq !== seq || view.insTaskId !== targetId) return;
    const raw = parseJson(res);
    if (!raw) {
      view.insResolve = { busy: false, error: cliError(res), resolved: false };
      cx.notify();
      return;
    }
    const parsed = normalizeResolveResult(raw, view.overlaySlug, targetId);
    if (!parsed.ok) {
      view.insResolve = { busy: false, error: parsed.error, resolved: false };
      cx.notify();
      return;
    }
    view.insResolve = { busy: false, error: "", resolved: true };
    view.insFetchedAgent = { ...agent, status: parsed.status, resolutionNote: parsed.note || agent.resolutionNote };
    const snap = getRoomSnapshot(view.overlaySlug);
    if (snap?.room?.agents) {
      snap.room = {
        ...snap.room,
        agents: snap.room.agents.map((a) => (a.taskId === targetId ? { ...a, status: parsed.status, resolutionNote: parsed.note || a.resolutionNote } : a)),
      };
    }
    notify({ title: `Resolved ${agent.title}`, body: `Marked ${targetId} as ${parsed.status}.`, level: "info" });
    run(encodePanelLink("refresh", view.overlaySlug));
    cx.notify();
  });
}

function refreshInspectorLiveLead(view, cx, preferredTerminal = "") {
  const targetId = view.insTaskId;
  const { argv, error } = roomArgs(view.overlaySlug);
  if (error) { refreshInspectorTask(view, cx); return; }
  const seq = (view.insFetchSeq = (view.insFetchSeq ?? 0) + 1);
  view.insLoading = true;
  view.insError = "";
  cx.notify();
  cx.spawn(async (cx) => {
    const res = await projExec(argv, view.overlayMachine);
    if (view.insFetchSeq !== seq || view.insTaskId !== targetId) return;
    view.insLoading = false;
    const raw = parseJson(res);
    if (!raw) {
      view.insError = cliError(res);
      cx.notify();
      return;
    }
    const norm = normalizeRoom(raw, view.overlaySlug);
    if (!norm.available) {
      view.insError = norm.error;
      cx.notify();
      return;
    }
    const liveTerms = terminals();
    const byTerm = preferredTerminal
      ? norm.agents.find((a) => isLeadAgent(a) && a.terminal === preferredTerminal && isAgentLive(a, liveTerms))
        ?? norm.agents.find((a) => isLeadAgent(a) && a.terminal === preferredTerminal)
      : null;
    const hit = byTerm ?? resolveLead(preferredTerminal ? { lead: { terminal: preferredTerminal } } : null, norm, liveTerms)?.agent ?? null;
    if (hit) {
      view.insFetchedAgent = hit;
      if (hit.taskId !== targetId) {
        switchInspectorTask(view, hit.taskId, cx, view.insTab);
        return;
      }
      if (view.insTab === "session" && hit.sessionId && view.insSession.taskId !== hit.taskId) {
        loadInspectorSession(view, hit, cx);
      }
    }
    cx.notify();
  });
}

function runReloadLead(view, agent, cx) {
  if (view.insReload?.busy) return;
  const { argv, error } = leadReloadArgs(view.overlaySlug);
  if (error) {
    view.insReload = { busy: false, error };
    cx.notify();
    return;
  }
  const targetId = agent.taskId;
  const seq = (view.insReloadSeq = (view.insReloadSeq ?? 0) + 1);
  view.insReload = { busy: true, error: "" };
  cx.notify();
  cx.spawn(async (cx) => {
    const res = await projExec(argv, view.overlayMachine, PROJ_RELOAD_WAIT);
    if (view.insReloadSeq !== seq || view.insTaskId !== targetId) return;
    const raw = parseJson(res);
    if (!raw) {
      view.insReload = { busy: false, error: cliError(res) };
      cx.notify();
      return;
    }
    const parsed = normalizeReloadLeadResult(raw, view.overlaySlug);
    if (!parsed.ok) {
      view.insReload = { busy: false, error: parsed.error };
      cx.notify();
      return;
    }
    view.insReload = { busy: false, error: "" };
    notify({
      title: `Reloaded ${agent.title}`,
      body: parsed.terminal ? `Started fresh Lead in ${parsed.terminal}.` : "Started fresh Lead.",
      level: "info",
    });
    run(encodePanelLink("refresh", view.overlaySlug));
    if (parsed.taskId && parsed.taskId !== targetId) {
      switchInspectorTask(view, parsed.taskId, cx, view.insTab);
    } else {
      refreshInspectorLiveLead(view, cx, parsed.terminal);
    }
  });
}

function openFollowUpDrawer(view, agent, cx) {
  releaseFollowUpInputs(view);
  const def = defaultFollowUpCard(agent);
  const taskInput = InputState.new({ placeholder: "Describe the follow-up task…" });
  const cardTitleInput = InputState.new({ placeholder: "New Board card title…" });
  const modelInput = InputState.new({ placeholder: "Optional model (e.g. agy/gemini-4-neon)" });
  taskInput.on("change", (_e, cx) => cx.notify());
  taskInput.on("submit", (_e, cx) => submitFollowUp(view, agent, cx));
  cardTitleInput.on("change", (_e, cx) => cx.notify());
  modelInput.on("change", (_e, cx) => cx.notify());
  view.insFollowUp = {
    cardMode: def.mode,
    cardId: def.cardId,
    cardTitle: def.cardTitle,
    taskInput,
    cardTitleInput,
    modelInput,
    busy: false,
    error: "",
    result: null,
  };
  taskInput.focus();
  cx.notify();
}

function submitFollowUp(view, agent, cx) {
  const f = view.insFollowUp;
  if (!f || f.busy) return;
  if (f.cardMode === "new" && !f.cardTitleInput.value().trim()) {
    f.error = "Enter a title for the new card.";
    cx.notify();
    return;
  }
  const payload = {
    fromTaskId: agent.taskId,
    task: f.taskInput.value(),
    cardId: f.cardMode === "same" ? f.cardId : "",
    cardTitle: f.cardMode === "new" ? f.cardTitleInput.value() : "",
    model: f.modelInput.value(),
  };
  const { argv, error } = followUpArgs(view.overlaySlug, payload);
  if (error) { f.error = error; cx.notify(); return; }
  const targetId = agent.taskId;
  f.busy = true;
  f.error = "";
  cx.notify();
  cx.spawn(async (cx) => {
    const res = await projExec(argv, view.overlayMachine);
    if (view.insFollowUp !== f || view.insTaskId !== targetId) return;
    f.busy = false;
    const raw = parseJson(res);
    if (!raw) {
      f.error = cliError(res);
      cx.notify();
      return;
    }
    const parsed = normalizeFollowUpResult(raw, view.overlaySlug, targetId);
    if (!parsed.ok) {
      f.error = parsed.error;
      cx.notify();
      return;
    }
    f.result = { terminal: parsed.terminal, taskId: parsed.taskId, cardId: parsed.cardId };
    notify({ title: "Follow-up spawned", body: parsed.terminal ? `Started ${parsed.terminal} from ${agent.taskId}.` : `Spawned follow-up from ${agent.taskId}.`, level: "info" });
    run(encodePanelLink("refresh", view.overlaySlug));
    cx.notify();
  });
}

// ---- Renderers ----

export function renderOverlay(view, cx) {
  if (view.overlayKind !== "inspector") return div().id("t3-project-overlay-gone");
  return renderInspector(view, cx);
}

function pill(id, text, color, subtle = false) {
  return div().id(id).h(18).px(6).flex().flex_none().items_center().rounded(4).text_size(10).font_medium()
    .bg(alpha(color, subtle ? "18" : "24")).text_color(color).child(text);
}

function iconBtn(view, t, id, icon, label, act, opts = {}) {
  const disabled = Boolean(opts.disabled);
  return button(t, id, {
    icon: `${MOD}/icons/${icon}.svg`,
    label,
    size: opts.size ?? "xs",
    surface: "card",
    variant: opts.variant ?? "ghost",
    disabled,
    hot: view.hot === id,
  }).on_mouse_down("left", stopDown)
    .when(!disabled && Boolean(act), (el) => el.cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); act(cx); }))
    .tooltip(opts.tooltip ?? label)
    .on_hover((on, cx) => { view.hot = on ? id : view.hot === id ? null : view.hot; cx.notify(); });
}

function textBtn(view, t, id, text, icon, act, opts = {}) {
  const disabled = Boolean(opts.disabled);
  return button(t, id, {
    text,
    icon: icon ? `${MOD}/icons/${icon}.svg` : undefined,
    label: opts.label ?? text,
    size: opts.size ?? "xs",
    surface: "card",
    variant: opts.variant ?? "outline",
    disabled,
    hot: view.hot === id,
  }).on_mouse_down("left", stopDown)
    .when(!disabled && Boolean(act), (el) => el.cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); act(cx); }))
    .when(Boolean(opts.tooltip), (el) => el.tooltip(opts.tooltip))
    .on_hover((on, cx) => { view.hot = on ? id : view.hot === id ? null : view.hot; cx.notify(); });
}

function renderInspector(view, cx) {
  const t = theme();
  const room = currentRoom(view);
  const agent = currentAgent(view);
  const liveTerms = terminals();
  const live = agent ? isAgentLive(agent, liveTerms) : false;
  const close = () => closeOverlay(view.overlayId);

  const frame = v_flex().id("t3-project-inspector").size_full().rounded(12).overflow_hidden().border(1).border_color(t.border)
    .bg(t.popover).shadow_2xl().text_color(t.foreground).text_size(13)
    .track_focus(view.handle)
    .on_key_down((e, cx) => {
      if (e.keystroke === "cmd-w") { close(); cx.stop_propagation(); return; }
      if (e.keystroke === "escape") {
        if (view.insFollowUp) { releaseFollowUpInputs(view); view.handle.focus(); cx.notify(); }
        else close();
        cx.stop_propagation();
      }
    });

  // Draggable header bar (do not stop_propagation on header itself; controls inside stop_propagation).
  const statusColor = STATUS_COLOR[agent?.status ?? "unknown"] ?? t.dim;
  const header = h_flex().id("t3-ins-header").flex_none().px(12).py(10).gap(8).items_center().border_b(1).border_color(t.border)
    .child(svg(`${MOD}/icons/${isLeadAgent(agent) ? "crown" : "terminal"}.svg`).size(15).flex_none().text_color(isLeadAgent(agent) ? WARN : t.accent))
    .child(v_flex().flex_1().min_w(0).gap(2)
      .child(h_flex().items_center().gap(6).min_w(0)
        .child(div().id("t3-ins-title").flex_1().min_w(0).truncate().font_semibold().text_size(13).child(agent ? agent.title : view.insTaskId || ""))
        .when(Boolean(agent), (el) => el.child(pill("t3-ins-role", roleLabel(agent), isLeadAgent(agent) ? WARN : t.muted, true)))
        .when(Boolean(agent), (el) => el.child(pill("t3-ins-status", agent.status, statusColor))))
      .child(div().id("t3-ins-sub").truncate().text_size(11).font_family(mono()).text_color(t.dim)
        .child(`${view.overlaySlug} · ${view.insTaskId}${agent?.model ? ` · ${agent.model}` : ""}${agent?.terminal ? ` · ${agent.terminal}${live ? " (live)" : ""}` : ""}`)))
    .child(iconBtn(view, t, "t3-ins-refresh", view.insLoading ? "loader-circle" : "refresh-cw", "Refresh task", (cx) => refreshInspectorTask(view, cx)))
    .child(iconBtn(view, t, "t3-ins-close", "x", "Close inspector (Esc)", close));

  if (!agent) {
    return frame.child(header).child(
      v_flex().id("t3-ins-missing").flex_1().items_center().justify_center().gap(8).px(24).text_center()
        .on_mouse_down("left", stopDown)
        .child(svg(`${MOD}/icons/${view.insLoading ? "loader-circle" : "terminal"}.svg`).size(20).text_color(view.insLoading ? t.working : t.dim))
        .child(div().font_medium().child(view.insLoading ? `Loading ${view.insTaskId}…` : "Task unavailable"))
        .when(Boolean(view.insError), (el) => el.child(div().text_size(12).text_color(OVER).child(view.insError))),
    );
  }

  // Action bar: Peek live, Focus, Explicit Resume, Follow-up (identical affordances for Lead CLI and Workers).
  const resumeTip = agent.canResume
    ? `Resume ${isLeadAgent(agent) ? "Lead" : "worker"} session in a visible terminal`
    : !agent.sessionId
      ? "Cannot resume: no session attached to this task"
      : "Cannot resume: harness or session is not resumable";

  const actionBar = v_flex().id("t3-ins-actions").flex_none().px(12).py(8).gap(6).border_b(1).border_color(t.border)
    .on_mouse_down("left", stopDown)
    .child(h_flex().items_center().gap(6).flex_wrap()
      .when(live, (el) => el.child(textBtn(view, t, "t3-ins-peek", "Peek live", "eye", () => run("terminal.peek", { terminal: agent.terminal }), { tooltip: `Peek live terminal ${agent.terminal}` })))
      .when(live, (el) => el.child(textBtn(view, t, "t3-ins-focus", "Focus", "arrow-up-right", () => run("agent.focus", { terminal: agent.terminal }), { tooltip: `Focus terminal ${agent.terminal}` })))
      .when(live && isLeadAgent(agent), (el) => el.child(textBtn(view, t, "t3-ins-reload-lead",
        view.insReload?.busy ? "Reloading…" : "Reload Lead",
        view.insReload?.busy ? "loader-circle" : "refresh-cw",
        (cx) => runReloadLead(view, agent, cx),
        { disabled: Boolean(view.insReload?.busy), tooltip: "Reload Lead with a fresh session and environment" })))
      .child(textBtn(view, t, "t3-ins-resume", view.insResume.busy ? "Resuming…" : "Resume", view.insResume.busy ? "loader-circle" : "play",
        (cx) => runExplicitResume(view, agent, cx), { disabled: !agent.canResume || view.insResume.busy, tooltip: resumeTip }))
      .child(textBtn(view, t, "t3-ins-followup", view.insFollowUp ? "Hide follow-up" : "Follow-up", "git-branch",
        (cx) => { if (view.insFollowUp) { releaseFollowUpInputs(view); cx.notify(); } else openFollowUpDrawer(view, agent, cx); },
        { variant: view.insFollowUp ? "primary" : "outline", tooltip: `Spawn a fresh follow-up from ${agent.taskId}` }))
      .when(!live && agent.status === "blocked", (el) => el.child(textBtn(view, t, "t3-ins-resolve",
        view.insResolve?.busy ? "Resolving…" : "Resolve", view.insResolve?.busy ? "loader-circle" : "circle-check",
        (cx) => runResolveTask(view, agent, cx),
        { disabled: Boolean(view.insResolve?.busy), tooltip: `Mark ${agent.taskId} resolved (done)` }))))
    .when(Boolean(view.insReload?.error), (el) => el.child(div().id("t3-ins-reload-err").text_size(11).text_color(OVER).child(view.insReload.error)))
    .when(Boolean(view.insResolve?.error), (el) => el.child(div().id("t3-ins-resolve-err").text_size(11).text_color(OVER).child(view.insResolve.error)))
    .when(Boolean(view.insResume.error), (el) => el.child(div().id("t3-ins-resume-err").text_size(11).text_color(OVER).child(view.insResume.error)))
    .when(Boolean(view.insResume.terminal), (el) => el.child(h_flex().id("t3-ins-resume-ok").flex_wrap().items_center().gap(6).text_size(11).text_color(OK)
      .child(`Opened visible terminal ${view.insResume.terminal}.`)
      .child(textBtn(view, t, "t3-ins-resume-peek", "Peek", "eye", () => run("terminal.peek", { terminal: view.insResume.terminal })))
      .child(textBtn(view, t, "t3-ins-resume-focus", "Focus", "arrow-up-right", () => run("agent.focus", { terminal: view.insResume.terminal })))));

  // Tab bar: Overview / Report / Artifacts / Session
  const tabs = [
    ["overview", "Overview"],
    ["report", "Report"],
    ["artifacts", `Artifacts (${agent.artifacts.length})`],
    ["session", "Session"],
  ];
  const tabBar = h_flex().id("t3-ins-tabs").flex_none().mx(12).my(8).p(2).gap(2).rounded(6).border(1).border_color(t.border)
    .on_mouse_down("left", stopDown)
    .children(tabs.map(([id, label]) => {
      const on = view.insTab === id;
      return div().id(`t3-ins-tab-${id}`).flex_1().min_w(0).h(24).px(4).flex().items_center().justify_center().rounded(4).text_size(11).font_medium().cursor_pointer()
        .text_color(on ? t.foreground : t.dim).when(on, (el) => el.bg(alpha(t.foreground, "14")))
        .when(!on, (el) => el.hover((s) => s.text_color(t.foreground)))
        .role("tab").accessibility_label(label)
        .on_click((_e, cx) => {
          view.insTab = id;
          if (id === "session" && view.insSession.taskId !== agent.taskId && agent.sessionId) {
            loadInspectorSession(view, agent, cx);
          } else {
            cx.notify();
          }
        }).child(div().min_w(0).truncate().child(label));
    }));

  const body = div().id("t3-ins-body").flex_1().min_h(0).overflow_y_scrollbar().px(12).pb(12)
    .on_mouse_down("left", stopDown)
    .child(
      view.insTab === "overview" ? renderOverviewTab(view, t, agent, room, live, liveTerms)
        : view.insTab === "report" ? renderReportTab(view, t, agent, cx)
        : view.insTab === "artifacts" ? renderArtifactsTab(view, t, agent, cx)
        : renderSessionTab(view, t, agent),
    );

  return frame
    .child(header)
    .child(actionBar)
    .when(Boolean(view.insFollowUp), (el) => el.child(renderFollowUpDrawer(view, t, agent)))
    .child(tabBar)
    .child(body);
}

function renderFollowUpDrawer(view, t, agent) {
  const f = view.insFollowUp;
  const modePill = (mode, label) => {
    const on = f.cardMode === mode;
    return div().id(`t3-fu-mode-${mode}`).h(20).px(7).max_w_full().overflow_hidden().flex().items_center().rounded(4).text_size(11).font_medium().cursor_pointer()
      .text_color(on ? t.foreground : t.dim).bg(alpha(t.foreground, on ? "1a" : "08"))
      .role("button").accessibility_label(label).tooltip(label)
      .on_click((_e, cx) => { f.cardMode = mode; cx.notify(); }).child(div().min_w(0).truncate().child(label));
  };
  return v_flex().id("t3-ins-followup-drawer").flex_none().mx(12).mt(8).p(10).gap(8).rounded(8)
    .border(1).border_color(alpha(t.accent, "55")).bg(alpha(t.foreground, "06"))
    .on_mouse_down("left", stopDown)
    .child(v_flex().min_w(0).gap(1)
      .child(div().min_w(0).truncate().text_size(12).font_medium().tooltip(`New follow-up from ${agent.title}`).child(`New follow-up from ${agent.title}`))
      .child(div().min_w(0).truncate().text_size(10).font_family(mono()).text_color(t.dim).child("Fresh worker · lineage + accepted knowledge")))
    .child(h_flex().h(28).px(8).rounded(6).border(1).border_color(t.border).bg(t.input).items_center()
      .child(Input.new(f.taskInput).flex_1().h_full().text_size(12).text_color(t.foreground)))
    .child(h_flex().items_center().gap(4).flex_wrap()
      .child(div().text_size(11).text_color(t.dim).pr(4).child("Card:"))
      .when(Boolean(f.cardId), (el) => el.child(modePill("same", `Same (${f.cardTitle || f.cardId})`)))
      .child(modePill("new", "New card title"))
      // proj follow-up always inherits parent.cardId when --card/--card-title are omitted, so "No card" only applies when the parent has none.
      .when(!f.cardId, (el) => el.child(modePill("none", "No card"))))
    .when(f.cardMode === "new", (el) => el.child(h_flex().h(26).px(8).rounded(6).border(1).border_color(t.border).bg(t.input).items_center()
      .child(Input.new(f.cardTitleInput).flex_1().h_full().text_size(12).text_color(t.foreground))))
    .child(h_flex().h(26).px(8).rounded(6).border(1).border_color(t.border).bg(t.input).items_center()
      .child(Input.new(f.modelInput).flex_1().h_full().text_size(11).font_family(mono()).text_color(t.foreground)))
    .when(Boolean(f.error), (el) => el.child(div().id("t3-fu-err").text_size(11).text_color(OVER).child(f.error)))
    .when(Boolean(f.result), (el) => el.child(h_flex().id("t3-fu-ok").flex_wrap().items_center().gap(6).text_size(11).text_color(OK)
      .child(f.result.terminal ? `Spawned ${f.result.terminal}` : "Follow-up spawned")
      .when(Boolean(f.result.terminal), (e) => e.child(textBtn(view, t, "t3-fu-peek", "Peek", "eye", () => run("terminal.peek", { terminal: f.result.terminal }))))
      .when(Boolean(f.result.taskId), (e) => e.child(textBtn(view, t, "t3-fu-inspect", "Inspect", "arrow-up-right", (cx) => switchInspectorTask(view, f.result.taskId, cx))))))
    .child(h_flex().items_center().justify_end().gap(6)
      .child(textBtn(view, t, "t3-fu-cancel", "Cancel", null, (cx) => { releaseFollowUpInputs(view); cx.notify(); }, { variant: "ghost" }))
      .child(textBtn(view, t, "t3-fu-submit", f.busy ? "Spawning…" : "Spawn follow-up", f.busy ? "loader-circle" : "git-branch",
        (cx) => submitFollowUp(view, agent, cx), { variant: "primary", disabled: f.busy || !f.taskInput.value().trim() || (f.cardMode === "new" && !f.cardTitleInput.value().trim()) })));
}

function metaRow(t, label, value, color = null) {
  return h_flex().gap(8).py(2).items_center().text_size(12)
    .child(div().w(104).flex_none().text_size(11).text_color(t.dim).child(label))
    .child(div().flex_1().min_w(0).truncate().font_family(mono()).text_size(11).text_color(color ?? t.foreground).child(value || "—"));
}

function linkChip(t, id, text, tip, act, color = null) {
  return div().id(id).h(22).px(7).max_w_full().overflow_hidden().flex().flex_none().items_center().gap(4).rounded(4).text_size(11).font_family(mono()).cursor_pointer()
    .bg(alpha(color ?? t.foreground, "14")).text_color(color ?? t.foreground)
    .hover((s) => s.bg(alpha(color ?? t.foreground, "26")))
    .role("button").accessibility_label(text)
    .on_mouse_down("left", stopDown)
    .tooltip(tip)
    .on_click((_e, cx) => { cx.stop_propagation(); act(cx); })
    .child(div().min_w(0).truncate().child(text));
}

function renderOverviewTab(view, t, agent, room, live, liveTerms) {
  const dur = formatDuration(agent.startedAt, agent.finishedAt);
  const children = childAgents(room.agents, agent.taskId);
  const parentAgent = agent.parentTaskId ? room.agents.find((a) => a.taskId === agent.parentTaskId) : null;
  const delegator = resolveDelegator(agent, room.agents, liveTerms);

  return v_flex().id("t3-ins-overview").gap(10)
    .child(v_flex().p(10).gap(2).rounded(8).border(1).border_color(t.border).bg(alpha(t.foreground, "04"))
      .child(metaRow(t, "Status", agent.status, STATUS_COLOR[agent.status] ?? t.foreground))
      .when(Boolean(agent.resolutionNote), (el) => el.child(metaRow(t, "Resolution", agent.resolutionNote, OK)))
      .child(metaRow(t, "Role", isCrewAgent(agent) ? `Crew · ${agent.crew || agent.role}` : roleLabel(agent)))
      .when(isCrewAgent(agent), (el) => el.child(h_flex().py(2).gap(8).items_center()
        .child(div().w(104).flex_none().text_size(11).text_color(t.dim).child("Run"))
        .child(crewBadges(t, "t3-ins-crew", agent))))
      .child(metaRow(t, "Harness", agent.harness || "—"))
      .child(metaRow(t, "Model", agent.model || "—"))
      .child(metaRow(t, "Terminal", agent.terminal ? `${agent.terminal} (${live ? "live" : "closed"})` : "none", live ? OK : t.dim))
      .child(metaRow(t, "Session", agent.sessionId || "none", agent.sessionId ? t.foreground : t.dim))
      .child(metaRow(t, "Resumable", agent.canResume ? "yes (explicit resume)" : "no", agent.canResume ? OK : t.dim))
      .child(metaRow(t, "Started", agent.startedAt ? `${relAge(agent.startedAt)} ago (${agent.startedAt})` : "—"))
      .child(metaRow(t, "Finished", agent.finishedAt ? `${relAge(agent.finishedAt)} ago${dur ? ` · ${dur}` : ""}` : (dur ? `running · ${dur}` : "—"))))
    .child(v_flex().gap(6)
      .child(div().text_size(11).font_medium().text_color(t.dim).child("Lineage & links"))
      .child(h_flex().flex_wrap().gap(6)
        .when(Boolean(agent.cardId), (el) => el.child(linkChip(t, "t3-ins-card", `Card: ${agent.cardTitle || agent.cardId}`,
          `Open card on Plannotator Board: ${agent.cardTitle || agent.cardId}`, () => run(encodePanelLink("open-card", view.overlaySlug, agent.cardId)), BLUE)))
        .when(Boolean(agent.parentTaskId), (el) => el.child(linkChip(t, "t3-ins-parent",
          `Parent: ${parentAgent ? parentAgent.title : agent.parentTaskId}`,
          "Inspect parent task", (cx) => switchInspectorTask(view, agent.parentTaskId, cx), PURPLE)))
        .when(Boolean(delegator) && delegator.kind === "task", (el) => el.child(linkChip(t, "t3-ins-delegator",
          `Delegated by: ${delegator.label}`, `Inspect ${delegator.taskId}`, (cx) => switchInspectorTask(view, delegator.taskId, cx), PURPLE)))
        .when(Boolean(delegator) && delegator.kind === "terminal", (el) => el.child(linkChip(t, "t3-ins-delegator",
          `Delegated by: ${delegator.label}`, `Focus live terminal ${delegator.terminal}`, () => run("agent.focus", { terminal: delegator.terminal }), OK)))
        .when(Boolean(delegator) && delegator.kind === "text", (el) => el.child(div().id("t3-ins-delegator").h(22).px(7).flex().flex_none().items_center().rounded(4)
          .text_size(11).font_family(mono()).bg(alpha(t.foreground, "0d")).text_color(t.dim).child(`Delegated by: ${delegator.label}`)))
        .when(!agent.cardId && !agent.parentTaskId && !delegator, (el) => el.child(div().text_size(12).text_color(t.dim).child("No linked card or parent.")))))
    .when(children.length > 0, (el) => el.child(v_flex().gap(4)
      .child(div().text_size(11).font_medium().text_color(t.dim).child(`Child tasks (${children.length})`))
      .child(h_flex().flex_wrap().gap(6)
        .children(children.map((c, i) => linkChip(t, `t3-ins-child-${i}`, `${c.title} (${c.status})`, `Inspect ${c.taskId}`,
          (cx) => switchInspectorTask(view, c.taskId, cx), STATUS_COLOR[c.status] ?? t.dim))))))
    .when(Boolean(agent.brief), (el) => el.child(v_flex().gap(4)
      .child(div().text_size(11).font_medium().text_color(t.dim).child("Brief"))
      .child(div().id("t3-ins-brief").p(10).rounded(8).border(1).border_color(t.border).bg(t.background)
        .child(markdownProse("t3-ins-brief-body", agent.brief, { size: 12, lineHeight: "18px" })))));
}

function renderReportTab(view, t, agent, _cx) {
  if (!agent.report?.trim()) {
    return v_flex().id("t3-ins-report-empty").items_center().justify_center().py(32).gap(6).text_center()
      .child(svg(`${MOD}/icons/file-text.svg`).size(18).text_color(t.dim))
      .child(div().font_medium().child("No report recorded"))
      .child(div().text_size(12).text_color(t.dim).child(agent.status === "running" ? "This task is still running." : "No original report was attached to this task."));
  }
  return v_flex().id("t3-ins-report").gap(8)
    .child(h_flex().items_center().justify_between()
      .child(div().text_size(11).font_medium().text_color(t.dim).child("Original report (preserved verbatim)"))
      .child(textBtn(view, t, "t3-ins-report-copy", view.insCopied === "report" ? "Copied" : "Copy", "copy", (cx) => {
        cx.write_to_clipboard(agent.report);
        view.insCopied = "report";
        cx.notify();
      })))
    .child(div().id("t3-ins-report-body").p(10).rounded(8).border(1).border_color(t.border).bg(t.background)
      .child(markdownProse("t3-ins-report-md", agent.report, { size: 12, lineHeight: "18px" })));
}

function renderArtifactsTab(view, t, agent, _cx) {
  if (!agent.artifacts.length) {
    return v_flex().id("t3-ins-artifacts-empty").items_center().justify_center().py(32).gap(6).text_center()
      .child(svg(`${MOD}/icons/folder-open.svg`).size(18).text_color(t.dim))
      .child(div().font_medium().child("No artifacts linked"))
      .child(div().text_size(12).text_color(t.dim).child("Artifacts reported by this task appear here."));
  }
  return v_flex().id("t3-ins-artifacts").gap(6)
    .children(agent.artifacts.map((rel, i) => h_flex().id(`t3-ins-art-${i}`).px(10).py(8).gap(8).items_center().rounded(6)
      .border(1).border_color(t.border).bg(t.background)
      .child(svg(`${MOD}/icons/file-text.svg`).size(14).flex_none().text_color(ART))
      .child(v_flex().flex_1().min_w(0).gap(1).cursor_pointer()
        .on_click(() => run(encodePanelLink("open", view.overlaySlug, rel)))
        .child(div().truncate().text_size(12).font_medium().child(artifactDisplayName(rel)))
        .child(div().truncate().text_size(10).font_family(mono()).text_color(t.dim).child(rel)))
      .child(textBtn(view, t, `t3-ins-art-open-${i}`, "Preview", "eye", () => run(encodePanelLink("open", view.overlaySlug, rel))))
      .child(iconBtn(view, t, `t3-ins-art-copy-${i}`, "copy", "Copy path", (cx) => {
        cx.write_to_clipboard(rel);
        view.insCopied = rel;
        cx.notify();
      }))));
}

function renderSessionTab(view, t, agent) {
  const s = view.insSession;
  if (!agent.sessionId && !s.loading && !s.data && !s.error) {
    return v_flex().id("t3-ins-session-none").items_center().justify_center().py(32).gap(8).text_center()
      .child(svg(`${MOD}/icons/message-square.svg`).size(18).text_color(t.dim))
      .child(div().font_medium().child("No session attached"))
      .child(div().text_size(12).text_color(t.dim).child("This task has no recorded harness session. History cannot be read without a verified session ID."))
      .child(textBtn(view, t, "t3-ins-session-probe", "Check anyway", "refresh-cw", (cx) => loadInspectorSession(view, agent, cx), { variant: "ghost" }));
  }
  if (s.loading) {
    return v_flex().id("t3-ins-session-loading").items_center().justify_center().py(32).gap(8)
      .child(svg(`${MOD}/icons/loader-circle.svg`).size(18).text_color(t.working))
      .child(div().text_size(12).text_color(t.dim).child("Reading bounded session dialogue (read-only)…"));
  }
  if (s.error) {
    const title = s.kind === "expired" ? "Session expired"
      : s.kind === "isolated" ? "Cross-project verification failed"
      : s.kind === "offline" ? "Session reader offline"
      : s.kind === "none" ? "No session recorded"
      : "Couldn't read session";
    return v_flex().id("t3-ins-session-err").items_center().justify_center().py(32).gap(8).text_center()
      .child(svg(`${MOD}/icons/message-square.svg`).size(18).text_color(s.kind === "none" ? t.dim : WARN))
      .child(div().font_medium().child(title))
      .child(div().text_size(12).text_color(t.dim).child(s.error))
      .child(textBtn(view, t, "t3-ins-session-retry", "Retry", "refresh-cw", (cx) => loadInspectorSession(view, agent, cx)));
  }
  if (!s.data) {
    return v_flex().id("t3-ins-session-idle").items_center().justify_center().py(32).gap(8)
      .child(textBtn(view, t, "t3-ins-session-load", "Load bounded dialogue", "message-square", (cx) => loadInspectorSession(view, agent, cx)));
  }
  if (!s.data.messages.length) {
    return v_flex().id("t3-ins-session-empty").items_center().justify_center().py(32).gap(8).text_center()
      .child(div().font_medium().child("No user-facing dialogue"))
      .child(div().text_size(12).text_color(t.dim).child("Session returned no user or assistant messages."))
      .child(textBtn(view, t, "t3-ins-session-reload", "Refresh", "refresh-cw", (cx) => loadInspectorSession(view, agent, cx)));
  }
  return v_flex().id("t3-ins-session").gap(8)
    .child(h_flex().items_center().justify_between().gap(6)
      .child(div().text_size(11).text_color(t.dim).child(`Bounded read-only view · ${s.data.messages.length} message${s.data.messages.length === 1 ? "" : "s"}`))
      .child(textBtn(view, t, "t3-ins-session-refresh", "Refresh", "refresh-cw", (cx) => loadInspectorSession(view, agent, cx), { variant: "ghost" })))
    .when(s.data.truncated, (el) => el.child(div().id("t3-ins-session-trunc").px(8).py(5).rounded(6).bg(alpha(WARN, "1a")).text_size(11).text_color(WARN)
      .child("Bounded history: older or larger turns were truncated. Use explicit Resume to open the full session.")))
    .children(s.data.messages.map((m, i) => {
      const isUser = m.role.toLowerCase() === "user";
      return v_flex().id(`t3-ins-msg-${i}`).p(8).gap(4).rounded(6).border(1)
        .border_color(isUser ? alpha(BLUE, "44") : t.border)
        .bg(isUser ? alpha(BLUE, "0c") : t.background)
        .child(div().text_size(10).font_medium().font_family(mono()).text_color(isUser ? BLUE : OK).child(m.role))
        .child(div().text_size(12).line_height("17px").child(m.text));
    }));
}
