// Floating Control Room overlay for nexus-project: the draggable Agent Inspector (Overview / Report / Artifacts / Session
// + Peek / Focus / Explicit Resume / New Follow-up / Resolve).
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { exec, run, terminals, theme, settings, props, openOverlay, closeOverlay, notify } from "herdr";
import { button } from "./button.js";
import { initProjectFocus, stopsEnd, focusRoot, focusStop, kbdBtn, kbdSegWrap, kbdStop } from "./kbd.js";
import { alpha } from "./color.js";
import { chip, segmented } from "./parts.js";
import { ageText, crewBadges } from "./crew-view.js";
import { markdownProse } from "./prose.js";
import { tipped } from "./tipped.js";
import { cliError, parseJson } from "./model.js";
import {
  emptyRoom, normalizeRoom, normalizeSession, normalizeFollowUpResult, normalizeResumeResult, normalizeResolveResult, normalizeReloadLeadResult,
  classifySessionError, roomArgs, roomSessionArgs, roomResumeArgs, roomResolveArgs, leadReloadArgs, followUpArgs, isLeadAgent, isCrewAgent, roleLabel, isAgentLive, resolveLead, leadOnTerminal,
  childAgents, formatDuration, artifactDisplayName, defaultFollowUpCard,
  encodePanelLink, resolveDelegator, roomOn, terminalOn,
} from "./room-model.js";

const MOD = "mods/nexus-project";
const NEXUS_WAIT = 15000;
// What starts an agent (lead --reload, room resume, spawn) exits only once it is up, which nexus waits up to 20 s for.
const NEXUS_START_WAIT = 45000;
const WARN = "#d4a656", OVER = "#d46a6a", OK = "#7ca69c", BLUE = "#6e87a1";

export const STATUS_COLOR = {
  running: BLUE,
  blocked: WARN,
  failed: OVER,
  done: OK,
  unknown: "#7f8a99",
};

const mono = () => /** @type {string} */ (settings().font_family);
const nexusExec = (argv, on, timeout = NEXUS_WAIT) => exec("nexus", argv, { on, timeout }).catch((e) => ({ code: -1, stdout: "", stderr: `Error: ${e?.message ?? e}` }));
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
    mod: "nexus-project",
    kind: "window",
    frame: "none",
    key: "nexus-project-inspector",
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
  initProjectFocus(view, cx, { modal: true, pool: 128 });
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
  stopsEnd(view);
  releaseFollowUpInputs(view);
  overlayClosed(view.overlayId);
}

function releaseFollowUpInputs(view) {
  view.insFollowUp?.taskInput?.release();
  view.insFollowUp?.cardTitleInput?.release();
  view.insFollowUp?.modelInput?.release();
  view.insFollowUp = null;
}

/** The page's last answer for this window's project; the same slug on another machine is another project. */
function currentSnapshot(view) {
  const snap = getRoomSnapshot(view.overlaySlug);
  return snap && (snap.machine ?? null) === view.overlayMachine ? snap : null;
}

function currentRoom(view) {
  return currentSnapshot(view)?.room ?? emptyRoom({ available: false });
}

/** Keeps `agent` as just read, also over the page's older answer, which currentAgent reads first. */
function keepAgent(view, agent) {
  view.insFetchedAgent = agent;
  const snap = currentSnapshot(view);
  if (snap?.room?.agents) snap.room = { ...snap.room, agents: snap.room.agents.map((a) => (a.taskId === agent.taskId ? agent : a)) };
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
  view.insCopied = "";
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
    const res = await nexusExec(argv, view.overlayMachine);
    if (view.insFetchSeq !== seq || view.insTaskId !== targetId) return;
    view.insLoading = false;
    const raw = parseJson(res);
    if (!raw) {
      view.insError = cliError(res);
      cx.notify();
      return;
    }
    const norm = roomOn(view.overlayMachine, normalizeRoom(raw, view.overlaySlug));
    if (!norm.available) {
      view.insError = norm.error;
      cx.notify();
      return;
    }
    const hit = norm.agents.find((a) => a.taskId === targetId) ?? null;
    if (hit) {
      keepAgent(view, hit);
      if (view.insWantFollowUp) { view.insWantFollowUp = false; openFollowUpDrawer(view, hit, cx); }
      if (view.insTab === "session" && hit.sessionId && view.insSession.taskId !== hit.taskId) {
        loadInspectorSession(view, hit, cx);
      }
    } else {
      view.insError = `Session ${targetId} was not returned for ${view.overlaySlug}.`;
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
    const res = await nexusExec(argv, view.overlayMachine);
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
    const res = await nexusExec(argv, view.overlayMachine, NEXUS_START_WAIT);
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
    view.insResume = { busy: false, error: "", terminal: terminalOn(view.overlayMachine, parsed.terminal) };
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
    const res = await nexusExec(argv, view.overlayMachine);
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
    keepAgent(view, { ...agent, status: parsed.status, resolutionNote: parsed.note || agent.resolutionNote });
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
    const res = await nexusExec(argv, view.overlayMachine);
    if (view.insFetchSeq !== seq || view.insTaskId !== targetId) return;
    view.insLoading = false;
    const raw = parseJson(res);
    if (!raw) {
      view.insError = cliError(res);
      cx.notify();
      return;
    }
    const norm = roomOn(view.overlayMachine, normalizeRoom(raw, view.overlaySlug));
    if (!norm.available) {
      view.insError = norm.error;
      cx.notify();
      return;
    }
    const liveTerms = terminals();
    const byTerm = preferredTerminal ? leadOnTerminal(norm.agents, preferredTerminal, liveTerms) : null;
    const hit = byTerm ?? resolveLead(preferredTerminal ? { lead: { terminal: preferredTerminal } } : null, norm, liveTerms)?.agent ?? null;
    if (hit) {
      keepAgent(view, hit);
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
    const res = await nexusExec(argv, view.overlayMachine, NEXUS_START_WAIT);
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
      refreshInspectorLiveLead(view, cx, terminalOn(view.overlayMachine, parsed.terminal));
    }
  });
}

function openFollowUpDrawer(view, agent, cx) {
  releaseFollowUpInputs(view);
  const def = defaultFollowUpCard(agent);
  const taskInput = InputState.new({ placeholder: "What to do next" });
  const cardTitleInput = InputState.new({ placeholder: "Title of the new task" });
  const modelInput = InputState.new({ placeholder: "Model (optional)" });
  const f = view.insFollowUp = {
    cardMode: def.mode,
    cardId: def.cardId,
    cardTitle: def.cardTitle,
    taskInput,
    cardTitleInput,
    modelInput,
    busy: false,
    error: "",
    result: null,
    focused: "task",
  };
  const wire = (k, inp) => {
    inp.on("change", (_e, cx) => cx.notify());
    inp.on("submit", (_e, cx) => submitFollowUp(view, agent, cx));
    inp.on("focus", (_e, cx) => { f.focused = k; cx.notify(); });
    inp.on("blur", (_e, cx) => { if (f.focused === k) f.focused = ""; cx.notify(); });
  };
  wire("task", taskInput);
  wire("cardTitle", cardTitleInput);
  wire("model", modelInput);
  taskInput.focus();
  cx.notify();
}

function submitFollowUp(view, agent, cx) {
  const f = view.insFollowUp;
  if (!f || f.busy) return;
  if (f.cardMode === "new" && !f.cardTitleInput.value().trim()) {
    f.error = "Enter a title for the new task.";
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
    const res = await nexusExec(argv, view.overlayMachine, NEXUS_START_WAIT);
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
    f.result = { terminal: terminalOn(view.overlayMachine, parsed.terminal), taskId: parsed.taskId, cardId: parsed.cardId };
    notify({ title: "Follow-up spawned", body: parsed.terminal ? `Started ${parsed.terminal} from ${agent.taskId}.` : `Spawned follow-up from ${agent.taskId}.`, level: "info" });
    run(encodePanelLink("refresh", view.overlaySlug));
    cx.notify();
  });
}

// ---- Renderers ----

export function renderOverlay(view, cx) {
  if (view.overlayKind !== "inspector") return div().id("nexus-project-overlay-gone");
  return renderInspector(view, cx);
}

function iconBtn(view, t, id, icon, label, act, opts = {}) {
  const disabled = Boolean(opts.disabled);
  return tipped(view, t, id, opts.tooltip ?? label, kbdBtn(view, t, id, button(t, id, {
    icon: `${MOD}/icons/${icon}.svg`,
    label,
    size: opts.size ?? "xs",
    surface: "card",
    variant: opts.variant ?? "ghost",
    disabled,
    hot: view.hot === id,
  }).on_mouse_down("left", stopDown)
    .when(!disabled && Boolean(act), (el) => el.cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); act(cx); })), { size: opts.size ?? "xs", disabled }));
}

function textBtn(view, t, id, text, icon, act, opts = {}) {
  const disabled = Boolean(opts.disabled);
  return tipped(view, t, id, opts.tooltip ?? "", kbdBtn(view, t, id, button(t, id, {
    text,
    icon: icon ? `${MOD}/icons/${icon}.svg` : undefined,
    label: opts.label ?? text,
    size: opts.size ?? "xs",
    surface: "card",
    variant: opts.variant ?? "outline",
    disabled,
    hot: view.hot === id,
  }).when(Boolean(opts.minW), (el) => el.min_w(opts.minW))
    .on_mouse_down("left", stopDown)
    .when(!disabled && Boolean(act), (el) => el.cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); act(cx); })), { size: opts.size ?? "xs", disabled }));
}

function renderInspector(view, cx) {
  const t = theme();
  const room = currentRoom(view);
  const agent = currentAgent(view);
  const liveTerms = terminals();
  const live = agent ? isAgentLive(agent, liveTerms) : false;
  const close = () => closeOverlay(view.overlayId);

  const frame = focusRoot(view, v_flex().id("nexus-project-inspector").size_full().rounded(8).overflow_hidden().border(1).border_color(t.border)
    .bg(t.popover).shadow_2xl().text_color(t.foreground).text_size(13)
    .track_focus(view.handle)
    .on_key_down((e, cx) => {
      if (e.keystroke === "cmd-w") { close(); cx.stop_propagation(); return; }
      if (e.keystroke === "escape") {
        if (view.insFollowUp) { releaseFollowUpInputs(view); focusStop(view, "nexus-ins-followup"); cx.notify(); }
        else close();
        cx.stop_propagation();
      }
    }));

  // Draggable header bar (do not stop_propagation on header itself; controls inside stop_propagation).
  const statusColor = STATUS_COLOR[agent?.status ?? "unknown"] ?? t.dim;
  const header = h_flex().id("nexus-ins-header").flex_none().px(12).py(10).gap(8).items_center().border_b(1).border_color(t.border)
    .child(v_flex().flex_1().min_w(0).gap(2)
      .child(tipped(view, t, "nexus-ins-title", agent ? `${agent.title} (${agent.taskId})` : "", div().min_w(0).truncate().font_semibold().text_size(13).child(agent ? agent.title : view.insTaskId || ""), { shrink: true, below: true }))
      .when(Boolean(agent), (el) => el.child(h_flex().min_w(0).gap(6).text_size(12).text_color(t.dim)
        .child(div().id("nexus-ins-status").flex_none().text_color(statusColor).child(agent.status))
        .child(div().id("nexus-ins-sub").min_w(0).truncate().child([roleLabel(agent), agent.terminal && `${agent.terminal}${live ? "" : " (closed)"}`, agent.model || agent.harness].filter(Boolean).join(" · "))))))
    .child(iconBtn(view, t, "nexus-ins-refresh", view.insLoading ? "loader-circle" : "refresh-cw", "Refresh session", (cx) => refreshInspectorTask(view, cx)))
    .child(iconBtn(view, t, "nexus-ins-close", "x", "Close inspector (Esc)", close));

  if (!agent) {
    const skelActions = view.insLoading && h_flex().id("nexus-ins-actions-skel").flex_none().h(41).px(12).gap(6).items_center().border_b(1).border_color(t.border)
      .child(div().w(78).h(24).rounded(6).bg(alpha(t.foreground, "0a")))
      .child(div().w(88).h(24).rounded(6).bg(alpha(t.foreground, "0a")));
    const skelTabs = view.insLoading && div().id("nexus-ins-tabs-skel").flex_none().mx(12).my(8).h(28).rounded(6).bg(alpha(t.foreground, "08"));
    return frame.child(header)
      .when(Boolean(skelActions), (el) => el.child(skelActions))
      .when(Boolean(skelTabs), (el) => el.child(skelTabs))
      .child(
        v_flex().id("nexus-ins-missing").flex_1().items_center().justify_center().gap(8).px(24).text_center()
          .on_mouse_down("left", stopDown)
          .child(svg(`${MOD}/icons/${view.insLoading ? "loader-circle" : "terminal"}.svg`).size(20).text_color(view.insLoading ? t.working : t.dim))
          .child(div().font_medium().child(view.insLoading ? `Loading ${view.insTaskId}…` : "Session unavailable"))
          .when(Boolean(view.insError), (el) => el.child(div().text_size(12).text_color(OVER).child(view.insError))),
      );
  }

  // The Chief spawns no workers, and its chat is never reloaded from a page.
  const chief = currentSnapshot(view)?.project?.kind === "chief";
  const actionBar = v_flex().id("nexus-ins-actions").flex_none().px(12).py(8).gap(6).border_b(1).border_color(t.border)
    .on_mouse_down("left", stopDown)
    .child(h_flex().items_center().gap(6).flex_wrap()
      .when(live, (el) => el.child(textBtn(view, t, "nexus-ins-peek", "Peek", null, () => run("terminal.peek", { terminal: agent.terminal }))))
      .when(live, (el) => el.child(textBtn(view, t, "nexus-ins-focus", "Focus", null, () => run("agent.focus", { terminal: agent.terminal }))))
      .when(live && isLeadAgent(agent) && !chief, (el) => el.child(textBtn(view, t, "nexus-ins-reload-lead",
        view.insReload?.busy ? "Reloading…" : "Reload Lead",
        view.insReload?.busy ? "loader-circle" : null,
        (cx) => runReloadLead(view, agent, cx),
        { disabled: Boolean(view.insReload?.busy), tooltip: "Starts a fresh session", minW: 98 })))
      .when(agent.canResume, (el) => el.child(textBtn(view, t, "nexus-ins-resume", view.insResume.busy ? "Resuming…" : "Resume", view.insResume.busy ? "loader-circle" : null,
        (cx) => runExplicitResume(view, agent, cx), { disabled: view.insResume.busy, tooltip: "Opens its session in a terminal", minW: 84 })))
      .when(!chief, (el) => el.child(textBtn(view, t, "nexus-ins-followup", "Follow-up", null,
        (cx) => { if (view.insFollowUp) { releaseFollowUpInputs(view); cx.notify(); } else openFollowUpDrawer(view, agent, cx); },
        { tooltip: view.insFollowUp ? "Hide the follow-up" : "Starts a new worker from this one" })))
      .when(!live && agent.status === "blocked", (el) => el.child(textBtn(view, t, "nexus-ins-resolve",
        view.insResolve?.busy ? "Resolving…" : "Resolve", view.insResolve?.busy ? "loader-circle" : null,
        (cx) => runResolveTask(view, agent, cx),
        { disabled: Boolean(view.insResolve?.busy), tooltip: "Marks it done", minW: 82 }))))
    .when(Boolean(view.insReload?.error), (el) => el.child(div().id("nexus-ins-reload-err").text_size(11).text_color(OVER).child(view.insReload.error)))
    .when(Boolean(view.insResolve?.error), (el) => el.child(div().id("nexus-ins-resolve-err").text_size(11).text_color(OVER).child(view.insResolve.error)))
    .when(Boolean(view.insResume.error), (el) => el.child(div().id("nexus-ins-resume-err").text_size(11).text_color(OVER).child(view.insResume.error)))
    .when(Boolean(view.insResume.terminal), (el) => el.child(h_flex().id("nexus-ins-resume-ok").flex_wrap().items_center().gap(6).text_size(11).text_color(OK)
      .child(`Opened ${view.insResume.terminal}`)
      .child(textBtn(view, t, "nexus-ins-resume-peek", "Peek", null, () => run("terminal.peek", { terminal: view.insResume.terminal })))
      .child(textBtn(view, t, "nexus-ins-resume-focus", "Focus", null, () => run("agent.focus", { terminal: view.insResume.terminal })))));

  // Tab bar: Overview / Report / Artifacts / Session
  const tabs = [
    ["overview", "Overview"],
    ["report", "Report"],
    ["artifacts", "Artifacts"],
    ["session", "Session"],
  ];
  const tabBar = div().flex_none().mx(12).my(8).on_mouse_down("left", stopDown).child(segmented(t, "nexus-ins-tabs", {
    items: tabs.map(([key, label]) => ({ key, label })), value: view.insTab, cellId: (key) => `nexus-ins-tab-${key}`, fill: true,
    wrap: kbdSegWrap(view, t, (key) => `nexus-ins-tab-${key}`),
    pick: (key, cx) => {
      view.insTab = key;
      if (key === "session" && view.insSession.taskId !== agent.taskId && agent.sessionId) loadInspectorSession(view, agent, cx);
      else cx.notify();
    },
  }));

  const body = div().id("nexus-ins-body").flex_1().min_h(0).overflow_y_scrollbar().px(12).pb(12)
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
    const on = f.cardMode === mode, id = `nexus-fu-mode-${mode}`;
    return tipped(view, t, id, label, kbdStop(view, t, id, div().h(20).px(7).max_w_full().overflow_hidden().flex().items_center().rounded(4).text_size(11).font_medium().cursor_pointer()
      .text_color(on ? t.foreground : t.dim).bg(alpha(t.foreground, on ? "1a" : "08"))
      .role("button").accessibility_label(label)
      .on_click((_e, cx) => { f.cardMode = mode; cx.notify(); }).child(div().min_w(0).truncate().child(label)), 4));
  };
  return v_flex().id("nexus-ins-followup-drawer").flex_none().mx(12).mt(8).p(10).gap(8).rounded(8)
    .bg(alpha(t.foreground, "08"))
    .on_mouse_down("left", stopDown)
    .child(h_flex().h(28).px(8).rounded(6).border(1).border_color(f.focused === "task" ? t.accent : t.border).bg(t.input).items_center()
      .child(Input.new(f.taskInput).flex_1().h_full().text_size(12).text_color(t.foreground)))
    .child(h_flex().items_center().gap(4).flex_wrap()
      .child(div().text_size(11).text_color(t.dim).pr(4).child("Task:"))
      .when(Boolean(f.cardId), (el) => el.child(modePill("same", f.cardTitle || f.cardId)))
      .child(modePill("new", "New task"))
      // A follow-up stays on its parent's card or names a new one, so "No task" only applies when the parent has none.
      .when(!f.cardId, (el) => el.child(modePill("none", "No task"))))
    .when(f.cardMode === "new", (el) => el.child(h_flex().h(28).px(8).rounded(6).border(1).border_color(f.focused === "cardTitle" ? t.accent : t.border).bg(t.input).items_center()
      .child(Input.new(f.cardTitleInput).flex_1().h_full().text_size(12).text_color(t.foreground))))
    .child(h_flex().h(28).px(8).rounded(6).border(1).border_color(f.focused === "model" ? t.accent : t.border).bg(t.input).items_center()
      .child(Input.new(f.modelInput).flex_1().h_full().text_size(11).font_family(mono()).text_color(t.foreground)))
    .when(Boolean(f.error), (el) => el.child(div().id("nexus-fu-err").text_size(11).text_color(OVER).child(f.error)))
    .when(Boolean(f.result), (el) => el.child(h_flex().id("nexus-fu-ok").flex_wrap().items_center().gap(6).text_size(11).text_color(OK)
      .child(f.result.terminal ? `Started ${f.result.terminal}` : "Started")
      .when(Boolean(f.result.terminal), (e) => e.child(textBtn(view, t, "nexus-fu-peek", "Peek", null, () => run("terminal.peek", { terminal: f.result.terminal }))))
      .when(Boolean(f.result.taskId), (e) => e.child(textBtn(view, t, "nexus-fu-inspect", "Inspect", null, (cx) => switchInspectorTask(view, f.result.taskId, cx))))))
    .child(h_flex().items_center().justify_end().gap(6)
      .child(textBtn(view, t, "nexus-fu-cancel", "Cancel", null, (cx) => { releaseFollowUpInputs(view); focusStop(view, "nexus-ins-followup"); cx.notify(); }, { variant: "ghost" }))
      .child(textBtn(view, t, "nexus-fu-submit", f.busy ? "Starting…" : "Start", f.busy ? "loader-circle" : null,
        (cx) => submitFollowUp(view, agent, cx), { variant: "primary", disabled: f.busy || !f.taskInput.value().trim() || (f.cardMode === "new" && !f.cardTitleInput.value().trim()), minW: 82 })));
}

const metaRow = (t, label, value) => h_flex().gap(8).py(2).items_start().text_size(12).line_height("18px")
  .child(div().w(88).flex_none().text_color(t.dim).child(label)).child(typeof value === "string" ? div().flex_1().min_w(0).child(value) : value);

const linkChip = (view, t, id, text, tip, act, color = null) => tipped(view, t, id, tip, kbdStop(view, t, id, chip(t, id, text, act, { color, mono: false }), 4));

function renderOverviewTab(view, t, agent, room, live, liveTerms) {
  const dur = formatDuration(agent.startedAt, agent.finishedAt);
  const children = childAgents(room.agents, agent.taskId);
  const parentAgent = agent.parentTaskId ? room.agents.find((a) => a.taskId === agent.parentTaskId) : null;
  const delegator = resolveDelegator(agent, room.agents, liveTerms, view.overlayMachine);

  const link = (id, label, tip, act) => h_flex().flex_1().min_w(0).child(linkChip(view, t, id, label, tip, act));
  const started = agent.startedAt && ageText(agent.startedAt);
  const elapsed = dur && `${agent.finishedAt ? "took" : agent.status === "running" ? "running for" : agent.status} ${dur}`;

  return v_flex().id("nexus-ins-overview").gap(16)
    .child(v_flex()
      .when(Boolean(agent.resolutionNote), (el) => el.child(metaRow(t, "Resolution", agent.resolutionNote)))
      .when(isCrewAgent(agent), (el) => el.child(metaRow(t, "Run", crewBadges(view, t, "nexus-ins-crew", agent))))
      .when(Boolean(started), (el) => el.child(metaRow(t, "Started", tipped(view, t, "nexus-ins-started", agent.startedAt, div().flex_none().child([started, elapsed].filter(Boolean).join(", "))))))
      .when(Boolean(agent.cardId), (el) => el.child(metaRow(t, "Task", link("nexus-ins-card", agent.cardTitle || agent.cardId, "Open on the Board", () => run(encodePanelLink("open-card", view.overlaySlug, agent.cardId))))))
      .when(Boolean(agent.parentTaskId), (el) => el.child(metaRow(t, "Parent", link("nexus-ins-parent", parentAgent ? parentAgent.title : agent.parentTaskId, agent.parentTaskId, (cx) => switchInspectorTask(view, agent.parentTaskId, cx)))))
      .when(Boolean(delegator), (el) => el.child(metaRow(t, "Delegated by", delegator.kind === "text" ? div().id("nexus-ins-delegator").flex_1().min_w(0).child(delegator.label)
        : link("nexus-ins-delegator", delegator.label, delegator.taskId ?? `Focus ${delegator.terminal}`, (cx) => (delegator.kind === "task" ? switchInspectorTask(view, delegator.taskId, cx) : run("agent.focus", { terminal: delegator.terminal }))))))
      .when(children.length > 0, (el) => el.child(metaRow(t, "Started by it", h_flex().flex_1().min_w(0).flex_wrap().gap(4)
        .children(children.map((c, i) => linkChip(view, t, `nexus-ins-child-${i}`, c.title, c.status, (cx) => switchInspectorTask(view, c.taskId, cx), ["blocked", "failed"].includes(c.status) ? STATUS_COLOR[c.status] : null)))))))
    .when(Boolean(agent.brief), (el) => el.child(v_flex().gap(4)
      .child(div().text_size(11).font_medium().text_color(t.dim).child("Brief"))
      .child(div().id("nexus-ins-brief")
        .child(markdownProse("nexus-ins-brief-body", agent.brief, { size: 12, lineHeight: "18px" })))));
}

function renderReportTab(view, t, agent, _cx) {
  if (!agent.report?.trim()) {
    return v_flex().id("nexus-ins-report-empty").items_center().justify_center().py(32).gap(6).text_center()
      .child(div().text_color(t.dim).child(agent.status === "running" ? "No report yet" : "No report"));
  }
  return v_flex().id("nexus-ins-report").gap(8)
    .child(h_flex().justify_end()
      .child(textBtn(view, t, "nexus-ins-report-copy", view.insCopied === "report" ? "Copied" : "Copy", null, (cx) => {
        cx.write_to_clipboard(agent.report);
        view.insCopied = "report";
        cx.notify();
      }, { minW: 68 })))
    .child(div().id("nexus-ins-report-body")
      .child(markdownProse("nexus-ins-report-md", agent.report, { size: 12, lineHeight: "18px" })));
}

function renderArtifactsTab(view, t, agent, _cx) {
  if (!agent.artifacts.length) {
    return v_flex().id("nexus-ins-artifacts-empty").items_center().justify_center().py(32).gap(6).text_center()
      .child(div().text_color(t.dim).child("No artifacts"));
  }
  return v_flex().id("nexus-ins-artifacts").gap(2)
    .children(agent.artifacts.map((rel, i) => h_flex().id(`nexus-ins-art-${i}`).mx(-8).px(8).py(6).gap(8).items_center().rounded(6).cursor_pointer().hover((s) => s.bg(alpha(t.foreground, "0a")))
      .role("button").accessibility_label(`Preview ${rel}`).on_click(() => run(encodePanelLink("open", view.overlaySlug, rel)))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(div().truncate().text_size(13).child(artifactDisplayName(rel)))
        .child(div().truncate().text_size(11).text_color(t.dim).child(rel)))
      .child(iconBtn(view, t, `nexus-ins-art-copy-${i}`, view.insCopied === rel ? "check" : "copy", view.insCopied === rel ? "Copied" : "Copy path", (cx) => {
        cx.write_to_clipboard(rel);
        view.insCopied = rel;
        cx.notify();
      }))));
}

function renderSessionTab(view, t, agent) {
  const s = view.insSession;
  if (!agent.sessionId && !s.loading && !s.data && !s.error) {
    return v_flex().id("nexus-ins-session-none").items_center().justify_center().py(32).gap(8).text_center()
      .child(div().font_medium().child("No session attached"))
      .child(div().text_size(12).text_color(t.dim).child("This run recorded no session."))
      .child(textBtn(view, t, "nexus-ins-session-probe", "Check anyway", null, (cx) => loadInspectorSession(view, agent, cx), { variant: "ghost" }));
  }
  if (s.loading) {
    return v_flex().id("nexus-ins-session-loading").items_center().justify_center().py(32).gap(8)
      .child(svg(`${MOD}/icons/loader-circle.svg`).size(18).text_color(t.working))
      .child(div().text_size(12).text_color(t.dim).child("Reading the session…"));
  }
  if (s.error) {
    const title = s.kind === "expired" ? "Session expired"
      : s.kind === "isolated" ? "This session belongs to another project"
      : s.kind === "offline" ? "Session reader offline"
      : s.kind === "none" ? "No session recorded"
      : "Couldn't read session";
    return v_flex().id("nexus-ins-session-err").items_center().justify_center().py(32).gap(8).text_center()
      .child(div().font_medium().child(title))
      .child(div().text_size(12).text_color(t.dim).child(s.error))
      .child(textBtn(view, t, "nexus-ins-session-retry", "Retry", null, (cx) => loadInspectorSession(view, agent, cx)));
  }
  if (!s.data) {
    return v_flex().id("nexus-ins-session-idle").items_center().justify_center().py(32).gap(8)
      .child(textBtn(view, t, "nexus-ins-session-load", "Load session", null, (cx) => loadInspectorSession(view, agent, cx)));
  }
  if (!s.data.messages.length) {
    return v_flex().id("nexus-ins-session-empty").items_center().justify_center().py(32).gap(8).text_center()
      .child(div().font_medium().child("No messages"))
      .child(textBtn(view, t, "nexus-ins-session-reload", "Refresh", null, (cx) => loadInspectorSession(view, agent, cx)));
  }
  return v_flex().id("nexus-ins-session").gap(8)
    .when(s.data.truncated, (el) => el.child(div().id("nexus-ins-session-trunc").text_size(12).text_color(t.dim)
      .child(agent.canResume ? "Older or longer messages are cut. Resume opens the whole session." : "Older or longer messages are cut.")))
    .children(s.data.messages.map((m, i) => {
      const isUser = m.role.toLowerCase() === "user";
      return v_flex().id(`nexus-ins-msg-${i}`).gap(2).when(isUser, (el) => el.px(10).py(8).rounded(8).bg(alpha(t.foreground, "0a")))
        .child(div().text_size(11).font_medium().text_color(t.dim).child(isUser ? "You" : "Agent"))
        .child(div().text_size(12).line_height("17px").child(m.text));
    }));
}
