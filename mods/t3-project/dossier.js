// Shared Memory Decision Dossier renderer & action state used by both the wide Split Dossier pane (`main.js`)
// and the narrow floating Memory Decision Dossier overlay (`inspector.js`).
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { exec, run, settings, notify, appHome } from "herdr";
import { button } from "./button.js";
import { alpha } from "./color.js";
import { cliError, parseJson, relAge, urlOpeners, commitRepoCandidates } from "./model.js";
import { startPlannotatorSession, openInBrowser } from "./fb/fb-actions.js";
import {
  memoryHeadline, memorySubtype, findConflictingEntry, parseMemorySources, memoryProvenance,
  defaultLeadPrompt, memoryApproveArgs, memoryRejectArgs, askLeadArgs, safeHttpUrl, resolveLead,
} from "./room-model.js";

const MOD = "mods/t3-project";
const PROJ_WAIT = 15000;
const WARN = "#d4a656", OVER = "#d46a6a", OK = "#7ca69c", BLUE = "#6e87a1", PURPLE = "#8a82a6", ART = "#a1748f";
const FADE = /** @type {const} */ ({ duration: 150, easing: "ease-out" });
const SPRING_SNAPPY = /** @type {const} */ ({ response: 180, damping: 0.88 });
const SPRING_SETTLE = /** @type {const} */ ({ response: 220, damping: 0.9 });
// Reading column: about 72 characters of 13px prose, the measure of the Dossier in a wide split.
const MEASURE = 688, PAD = 24;
const GENERIC_REASON = /^(flagged as conflict by backfill disposition|historical record|shadow proposal\.?)$/i;

const STATE_COLOR = {
  current: OK,
  proposed: WARN,
  conflict: OVER,
  superseded: "#7f8a99",
  rejected: OVER,
};

const SOURCE_STYLE = {
  thread: { icon: "inbox", color: WARN },
  file: { icon: "file-text", color: BLUE },
  commit: { icon: "git-branch", color: OK },
  task: { icon: "terminal", color: PURPLE },
  session: { icon: "message-square", color: PURPLE },
  card: { icon: "kanban", color: BLUE },
  memory: { icon: "circle-check", color: OK },
  evidence: { icon: "link", color: ART },
  url: { icon: "external-link", color: BLUE },
};

const mono = () => /** @type {string} */ (settings().font_family);
const stopDown = (_e, cx) => cx.stop_propagation();

export function createDossierState() {
  const reasonInput = InputState.new({ placeholder: "Reason for rejecting…" });
  const leadInput = InputState.new({ placeholder: "Instruction for Lead…" });
  reasonInput.on("change", (_e, cx) => cx.notify());
  leadInput.on("change", (_e, cx) => cx.notify());
  return {
    entryId: "",
    choice: "incoming",
    rejectOpen: false,
    leadOpen: false,
    tab: "evidence",
    selectedSourceId: "",
    commitCache: new Map(),
    reasonInput,
    leadInput,
    busy: "",
    /** @type {{ entryId: string, kind: "approved" | "rejected" | "lead" | "error", text: string } | null} */
    feedback: null,
    copied: "",
    settled: true,
    settleGen: 0,
  };
}

export function releaseDossierState(state) {
  if (!state) return;
  state.reasonInput?.release();
  state.leadInput?.release();
}

export function syncDossierEntry(state, entry, existingEntry, cx, animate = false) {
  if (!state || !entry || state.entryId === entry.id) return;
  state.entryId = entry.id;
  state.choice = "incoming";
  state.rejectOpen = false;
  state.leadOpen = false;
  state.tab = "evidence";
  state.selectedSourceId = "";
  state.copied = "";
  state.reasonInput.set_value(
    entry.state === "conflict"
      ? (existingEntry ? `Keep existing rule (${existingEntry.id})` : "Keep existing rule over conflicting incoming entry")
      : "Not accurate for current project state",
  );
  state.leadInput.set_value(defaultLeadPrompt(entry, existingEntry));
  if (animate && cx?.timer?.after) {
    state.settled = false;
    const gen = ++state.settleGen;
    cx.timer.after(16, (c) => {
      if (state.settleGen !== gen) return;
      state.settled = true;
      c.notify();
    });
  } else {
    state.settled = true;
  }
}

function projExec(argv, on) {
  return exec("proj", argv, { on, timeout: PROJ_WAIT }).catch((e) => ({ code: -1, stdout: "", stderr: `Error: ${e?.message ?? e}` }));
}

function hcExec(argv, on) {
  return exec("hc", argv, { on, timeout: PROJ_WAIT }).catch((e) => ({ code: -1, stdout: "", stderr: `Error: ${e?.message ?? e}` }));
}

export function runApproveMemory({ slug, machine, entry, reason = "", state, cx, onDone }) {
  if (!entry || state.busy) return;
  const { argv, error } = memoryApproveArgs(slug, entry.id, reason);
  if (error) {
    state.feedback = { entryId: entry.id, kind: "error", text: error };
    cx.notify();
    return;
  }
  const targetId = entry.id;
  state.busy = "approve";
  state.feedback = null;
  cx.notify();
  cx.spawn(async (cx) => {
    const res = await projExec(argv, machine);
    state.busy = "";
    const raw = parseJson(res);
    if (!raw || res.code !== 0) {
      state.feedback = { entryId: targetId, kind: "error", text: cliError(res) };
      cx.notify();
      return;
    }
    state.feedback = { entryId: targetId, kind: "approved", text: `Promoted "${memoryHeadline(entry)}" to current memory.` };
    notify({ title: "Memory approved", body: memoryHeadline(entry), level: "info" });
    onDone?.(cx, "approved", targetId);
    cx.notify();
  });
}

export function runRejectMemory({ slug, machine, entry, reason, state, cx, onDone }) {
  if (!entry || state.busy) return;
  const { argv, error } = memoryRejectArgs(slug, entry.id, reason);
  if (error) {
    state.feedback = { entryId: entry.id, kind: "error", text: error };
    cx.notify();
    return;
  }
  const targetId = entry.id;
  state.busy = "reject";
  state.feedback = null;
  cx.notify();
  cx.spawn(async (cx) => {
    const res = await projExec(argv, machine);
    state.busy = "";
    const raw = parseJson(res);
    if (!raw || res.code !== 0) {
      state.feedback = { entryId: targetId, kind: "error", text: cliError(res) };
      cx.notify();
      return;
    }
    state.rejectOpen = false;
    state.feedback = { entryId: targetId, kind: "rejected", text: "Rejected incoming memory entry." };
    notify({ title: "Memory rejected", body: memoryHeadline(entry), level: "info" });
    onDone?.(cx, "rejected", targetId);
    cx.notify();
  });
}

export function runAskLeadMemory({ machine, entry, leadTerminal, message, state, cx, onDone }) {
  if (!entry || state.busy) return;
  const { argv, error } = askLeadArgs(leadTerminal, message);
  if (error) {
    state.feedback = { entryId: entry.id, kind: "error", text: error };
    cx.notify();
    return;
  }
  const targetId = entry.id;
  state.busy = "lead";
  state.feedback = null;
  cx.notify();
  cx.spawn(async (cx) => {
    const res = await hcExec(argv, machine);
    state.busy = "";
    if (res.code !== 0) {
      state.feedback = { entryId: targetId, kind: "error", text: cliError(res) || `hc send ${leadTerminal} failed.` };
      cx.notify();
      return;
    }
    state.leadOpen = false;
    state.feedback = { entryId: targetId, kind: "lead", text: `Sent to Lead (${leadTerminal}).` };
    notify({ title: `Sent to Lead (${leadTerminal})`, body: memoryHeadline(entry), level: "info" });
    onDone?.(cx, "lead", targetId);
    cx.notify();
  });
}

const SHA = /^[0-9a-f]{7,40}$/i;

/** Find the repo holding `source.sha` among the project's folders; cache and return { found, cwd, subject, text }. */
export async function resolveCommitInfo(source, { project, machine, state, cx }) {
  const key = source.target;
  const cached = state.commitCache.get(key);
  if (cached && !cached.loading) return cached;
  if (!cached) { state.commitCache.set(key, { loading: true, found: false, cwd: "", subject: "", text: "", error: "" }); cx?.notify(); }
  for (const cwd of commitRepoCandidates(source.repo, project?.folders, project?.dir)) {
    const res = await exec(
      "git",
      ["--no-optional-locks", "show", "--no-patch", "--stat", "--format=%h %s%nAuthor: %an (%ar)%n%b", source.sha],
      { cwd, on: machine, timeout: 5000 },
    ).catch(() => null);
    if (res?.code === 0 && res.stdout?.trim()) {
      const text = res.stdout.trim();
      const info = { loading: false, found: true, cwd, subject: (text.split("\n")[0] ?? "").replace(/^\S+\s*/, ""), text, error: "" };
      state.commitCache.set(key, info);
      return info;
    }
  }
  const info = { loading: false, found: false, cwd: "", subject: "", error: "",
    text: `${source.detail}\nLocal git object not found in ${project?.name || project?.slug || "project"} repos.` };
  state.commitCache.set(key, info);
  return info;
}

function loadCommitSummary(source, { project, machine, state, cx }) {
  if (!source?.sha || !SHA.test(source.sha) || state.commitCache.has(source.target)) return;
  state.commitCache.set(source.target, { loading: true, found: false, cwd: "", subject: "", text: "", error: "" });
  cx.notify();
  cx.spawn(async (cx) => {
    await resolveCommitInfo(source, { project, machine, state, cx });
    cx.notify();
  });
}

/** Open one commit's diff as a Plannotator code review; its comments go to the Lead's terminal. */
export function openCommitInPlannotator({ source, project, machine, leadTerminal, state, cx }) {
  if (!source?.sha || !SHA.test(source.sha) || state.reviewBusy) return;
  state.reviewBusy = source.id;
  cx.notify();
  cx.spawn(async (cx) => {
    try {
      const cached = state.commitCache.get(source.target);
      const info = cached?.found ? cached : await resolveCommitInfo(source, { project, machine, state, cx });
      if (!info.found) {
        notify({ title: "Commit not found", body: `${source.label} isn't in ${project?.name || project?.slug || "the project"}'s repos.`, level: "warning" });
        return;
      }
      const session = await startPlannotatorSession({
        scriptPath: `${appHome()}/${MOD}/fb/plannotator-session.mjs`,
        mode: "review",
        commit: source.sha,
        cwd: info.cwd,
        machine: machine || "",
        terminal: leadTerminal || "",
        title: `${source.repo ? `${source.repo}@` : ""}${source.sha.slice(0, 7)}${info.subject ? ` · ${info.subject}` : ""}`.slice(0, 120),
      });
      if (!session.ok) {
        notify({ title: "Couldn't open Plannotator", body: session.error, level: "warning" });
        return;
      }
      await openInBrowser(session.url);
    } finally {
      state.reviewBusy = "";
      cx.notify();
    }
  });
}

function openExternalUrl(url) {
  const clean = safeHttpUrl(url);
  if (!clean) return;
  (async () => {
    for (const [cmd, args] of urlOpeners(clean)) {
      if ((await exec(cmd, args).catch(() => null))?.code === 0) return;
    }
    notify({ title: "Couldn't open link", body: clean, level: "warning" });
  })();
}

function shortSummary(text, max = 112) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > max * 0.55 ? cut.slice(0, sp) : cut).replace(/[,;:\-–—]+$/, "").trim()}…`;
}

/**
 * The two sides of a conflict as distinct one-liners. Curated entries carry both summaries; older ones fall back
 * to the conflicting entry's text and never repeat the prose already shown above the cards.
 */
export function conflictSides(entry, existing) {
  const prose = shortSummary(entry.text, 160);
  const incomingRaw = shortSummary(entry.incomingSummary, 160);
  const incoming = incomingRaw && incomingRaw !== prose ? incomingRaw : "Promote this entry to current memory.";
  const existingText = entry.existingSummary || (existing ? existing.text : "");
  return {
    incoming,
    existing: existingText ? shortSummary(existingText, 160) : "Reject this entry and keep the current project rule.",
  };
}

function formatAgeLabel(iso, now) {
  const age = relAge(iso, now);
  if (!age) return "";
  const ms = Date.parse(iso);
  if (Number.isFinite(ms) && now - ms > 7 * 86400000) {
    const d = new Date(ms);
    return `${d.toLocaleString("en-US", { month: "short" })} ${d.getDate()}`;
  }
  return `${age} ago`;
}

function dossierBtn(view, t, id, opts) {
  const disabled = Boolean(opts.disabled);
  return button(t, id, {
    text: opts.text,
    icon: opts.icon ? `${MOD}/icons/${opts.icon}.svg` : undefined,
    label: opts.label ?? opts.text,
    size: opts.size ?? "xs",
    surface: "card",
    variant: opts.variant ?? "outline",
    disabled,
    hot: view.hot === id,
  })
    .on_mouse_down("left", stopDown)
    .when(!disabled && Boolean(opts.act), (el) => el.cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); opts.act(cx); }))
    .when(Boolean(opts.tooltip), (el) => el.tooltip(opts.tooltip))
    .on_hover((on, cx) => { view.hot = on ? id : view.hot === id ? null : view.hot; cx.notify(); });
}

/**
 * Render the editorial Memory Decision Dossier.
 * Works identically inside the wide Split View (`floating: false`) and the narrow floating window (`floating: true`).
 */
export function renderMemoryDossier({
  view, t, cx, slug, machine, project, room, liveTerms, entry, state,
  floating = false, onClose = null, onOpenFile = null, onOpenTask = null,
  onOpenCard = null, onSelectMemory = null, onMutated = null,
}) {
  if (!entry) {
    return v_flex().id("t3-dossier-empty").size_full().items_center().justify_center().gap(6).px(28).text_center()
      .child(svg(`${MOD}/icons/file-text.svg`).size(20).text_color(t.dim))
      .child(div().text_size(13).font_medium().text_color(t.foreground).child("Select a memory entry"))
      .child(div().text_size(12).text_color(t.dim).child("Inspect provenance, compare conflicts, or approve proposals here."));
  }

  const now = Date.now();
  const existing = findConflictingEntry(entry, room?.memory);
  syncDossierEntry(state, entry, existing, cx, false);

  const lead = resolveLead(project, room, liveTerms);
  const leadTerm = lead?.live && lead?.terminal ? lead.terminal : "";
  const leadLabel = leadTerm ? `Lead (${leadTerm})` : "Lead";
  const stColor = STATE_COLOR[entry.state] ?? t.dim;
  const subtype = memorySubtype(entry);
  const headline = memoryHeadline(entry);
  const ageLabel = formatAgeLabel(entry.createdAt, now);
  const sources = parseMemorySources(entry, room, project);
  const provenance = memoryProvenance(entry, room, project);
  const feedback = state.feedback?.entryId === entry.id ? state.feedback : null;
  const showReasonCallout = Boolean(entry.reason) && !GENERIC_REASON.test(entry.reason);

  const settledState = entry.state !== "conflict" && entry.state !== "proposed";
  const noteTinted = entry.state === "conflict";
  const note = showReasonCallout ? entry.reason
    : entry.state === "superseded" ? "Replaced by a newer entry"
    : entry.state === "rejected" ? "Rejected, kept for the record"
    : entry.state === "proposed" ? "Waiting for your approval"
    : "";
  const metaItem = (id, label, value) => h_flex().id(id).flex_none().items_center().gap(6)
    .child(div().text_color(t.dim).child(label))
    .child(value);
  const metaStrip = h_flex().id("t3-dossier-meta").items_center().gap_x(16).gap_y(4).flex_wrap().text_size(12)
    .child(metaItem("t3-dossier-meta-status", "Status", h_flex().items_center().gap(6)
      .child(div().size(6).flex_none().rounded_full().bg(stColor))
      .child(div().font_medium().text_color(stColor).child(subtype))))
    .child(metaItem("t3-dossier-meta-category", "Category", div().text_color(t.muted).child(entry.category)))
    .when(Boolean(ageLabel), (el) => el.child(metaItem("t3-dossier-meta-age", "Age", div().text_color(t.muted).child(ageLabel))))
    .child(div().id("t3-dossier-meta-id").flex_none().font_family(mono()).text_size(10).text_color(t.dim).tooltip(entry.id)
      .child(entry.id.length > 16 ? `…${entry.id.slice(-8)}` : entry.id));

  const headerActions = h_flex().id("t3-dossier-actions").flex_none().items_center().gap(4)
    .when(settledState && Boolean(leadTerm), (el) => el.child(dossierBtn(view, t, "t3-dossier-ask-lead-quiet", {
      text: "Ask Lead", icon: "crown", variant: state.leadOpen ? "outline" : "ghost",
      tooltip: `Send a prompt about this entry to ${leadTerm}`,
      act: (cx) => { state.leadOpen = !state.leadOpen; cx.notify(); },
    })))
    .when(entry.state === "proposed", (el) => el
      .child(dossierBtn(view, t, "t3-dossier-lead-toggle", {
        text: "Ask Lead", icon: "crown", variant: state.leadOpen ? "outline" : "ghost",
        disabled: Boolean(state.busy) || !leadTerm,
        tooltip: leadTerm ? `Send review prompt to ${leadTerm}` : "No live Lead terminal",
        act: (cx) => { state.leadOpen = !state.leadOpen; state.rejectOpen = false; cx.notify(); },
      }))
      .child(dossierBtn(view, t, "t3-dossier-reject-toggle", {
        text: "Reject", variant: state.rejectOpen ? "danger" : "outline",
        disabled: Boolean(state.busy),
        act: (cx) => { state.rejectOpen = !state.rejectOpen; state.leadOpen = false; cx.notify(); },
      }))
      .child(dossierBtn(view, t, "t3-dossier-approve", {
        text: state.busy === "approve" ? "Approving…" : "Approve", icon: "check", variant: "primary",
        disabled: Boolean(state.busy),
        tooltip: "Approve to current memory",
        act: (cx) => runApproveMemory({ slug, machine, entry, state, cx, onDone: onMutated }),
      })))
    .when(floating && Boolean(onClose), (el) => el.child(dossierBtn(view, t, "t3-dossier-close", {
      icon: "x", label: "Close dossier (Esc)", variant: "ghost", act: () => onClose(),
    })));

  const header = v_flex().id("t3-dossier-header").flex_none().w_full().max_w(MEASURE).px(PAD).pt(floating ? 18 : 24).gap(10)
    .child(h_flex().items_start().gap(12)
      .child(div().id("t3-dossier-title").flex_1().min_w(0).text_size(floating ? 16 : 18).font_semibold().line_height(floating ? "22px" : "24px").text_color(t.foreground).child(headline))
      .child(headerActions))
    .child(metaStrip)
    .when(Boolean(note), (el) => el.child(div().id("t3-dossier-reason").text_size(12).line_height("18px")
      .text_color(noteTinted ? OVER : t.dim).child(note)));

  // A reply field that opens under the header: one tinted surface, no frame around the frame.
  const replyBox = (id, color, label, input, cancel, confirm) => v_flex().id(id).p(12).gap(8).rounded(8).bg(alpha(color, "12"))
    .opacity(1).transition("opacity", FADE)
    .on_mouse_down("left", stopDown)
    .child(div().text_size(11).font_medium().text_color(color).child(label))
    .child(h_flex().h(30).px(10).rounded(6).bg(t.input).items_center()
      .child(Input.new(input).flex_1().h_full().text_size(12).text_color(t.foreground)))
    .child(h_flex().justify_end().gap(4).child(cancel).child(confirm));

  // Feedback banner (animated opacity + micro top spring)
  const feedbackColor = feedback?.kind === "approved" ? OK : feedback?.kind === "lead" ? PURPLE : OVER;
  const feedbackBanner = feedback && h_flex().id(`t3-dossier-feedback-${entry.id}-${feedback.kind}`)
    .px(12).py(8).gap(8).items_center().rounded(8).bg(alpha(feedbackColor, "16"))
    .opacity(1).top(0).transition("opacity", FADE).spring("top", SPRING_SETTLE)
    .child(div().size(6).flex_none().rounded_full().bg(feedbackColor))
    .child(div().flex_1().min_w(0).text_size(12).text_color(feedbackColor).child(feedback.text));

  // Radio choice card helper (Option 2 Decision Sheet)
  const radioCard = (choiceId, title, desc, accentColor, extra = null, disabled = false, ref = "") => {
    const picked = state.choice === choiceId;
    return v_flex().id(`t3-dossier-choice-${choiceId}`).px(12).py(10).gap(8).rounded(8)
      .when(picked, (el) => el.bg(alpha(t.foreground, "12")))
      .when(disabled, (el) => el.opacity(0.58))
      .when(!disabled, (el) => el.cursor_pointer().when(!picked, (e) => e.hover((s) => s.bg(alpha(t.foreground, "08"))))
        .on_mouse_down("left", stopDown)
        .on_click((_e, cx) => { state.choice = choiceId; cx.notify(); }))
      .child(h_flex().items_start().gap(10)
        .child(div().mt(2).size(15).flex_none().rounded_full().border(1).border_color(picked ? (accentColor ?? BLUE) : t.dim)
          .flex().items_center().justify_center()
          .child(div().id(`t3-dossier-radio-${choiceId}`).size(7).rounded_full().bg(accentColor ?? BLUE)
            .opacity(picked ? 1 : 0).spring("opacity", SPRING_SNAPPY)))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(h_flex().items_baseline().gap(8)
            .child(div().flex_none().text_size(12).font_semibold().text_color(choiceId === "lead" ? PURPLE : t.foreground).child(title))
            .when(Boolean(ref), (el) => el.child(div().min_w(0).truncate().text_size(10).font_family(mono()).text_color(t.dim).child(ref))))
          .child(div().text_size(12).font_normal().line_height("18px").text_color(t.muted).child(desc))))
      .when(picked && Boolean(extra), (el) => el.child(extra));
  };

  const confirmConflict = (cx) => {
    if (state.choice === "incoming") {
      runApproveMemory({ slug, machine, entry, state, cx, onDone: onMutated });
    } else if (state.choice === "existing") {
      runRejectMemory({ slug, machine, entry, reason: state.reasonInput.value(), state, cx, onDone: onMutated });
    } else if (state.choice === "lead") {
      runAskLeadMemory({ machine, entry, leadTerminal: leadTerm, message: state.leadInput.value(), state, cx, onDone: onMutated });
    }
  };

  const confirmHint = state.choice === "incoming" ? "Promotes the incoming entry to current memory."
    : state.choice === "existing" ? (state.reasonInput.value().trim() ? "Rejects the incoming entry; the existing rule stays." : "Add a reason to reject the incoming entry.")
    : leadTerm ? `Sends the prompt to ${leadTerm}; nothing changes yet.` : "No live Lead terminal.";

  let decisionSection = null;
  if (entry.state === "conflict") {
    const incomingRef = entry.topic || entry.id;
    const sides = conflictSides(entry, existing);
    const leadDisabled = !leadTerm;
    decisionSection = v_flex().id("t3-dossier-decision").gap(8)
      .child(div().text_size(11).font_medium().text_color(t.dim).child("Choose resolution"))
      .child(v_flex().gap(2)
        .child(radioCard("incoming", "Keep incoming", sides.incoming, OK, null, false, incomingRef))
        .child(radioCard("existing", "Keep existing", sides.existing, OVER,
          v_flex().pl(25).pt(2).gap(3).on_mouse_down("left", stopDown)
            .child(div().text_size(10).text_color(t.dim).child("Rejection reason"))
            .child(h_flex().h(30).px(10).rounded(6).bg(t.input).items_center()
              .child(Input.new(state.reasonInput).flex_1().h_full().text_size(12).text_color(t.foreground)))))
        .child(radioCard("lead",
          leadDisabled ? "Ask Lead to resolve (no live Lead terminal)" : `Ask ${leadLabel} to resolve`,
          leadDisabled ? "Start or focus a live Lead terminal to send a reconciliation instruction." : "Send a focused prompt to the live Lead terminal to inspect evidence and reconcile.",
          PURPLE,
          !leadDisabled ? v_flex().pl(25).pt(2).gap(3).on_mouse_down("left", stopDown)
            .child(div().text_size(10).text_color(t.dim).child(`Message to ${leadTerm}`))
            .child(h_flex().h(30).px(10).rounded(6).bg(t.input).items_center()
              .child(Input.new(state.leadInput).flex_1().h_full().text_size(12).text_color(t.foreground))) : null,
          leadDisabled)))
      .child(h_flex().pt(4).items_center().gap(10)
        .child(dossierBtn(view, t, "t3-dossier-confirm", {
          text: state.busy ? "Applying…" : "Confirm decision",
          size: "sm",
          variant: "primary",
          disabled: Boolean(state.busy) || (state.choice === "lead" && leadDisabled) || (state.choice === "existing" && !state.reasonInput.value().trim()),
          act: (cx) => confirmConflict(cx),
        }))
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(confirmHint)));
  } else if (entry.state === "proposed" && (state.rejectOpen || (state.leadOpen && leadTerm))) {
    decisionSection = v_flex().id("t3-dossier-decision").gap(8)
      .when(state.rejectOpen, (el) => el.child(replyBox("t3-dossier-reject-box", OVER, "Reason for rejecting this proposal", state.reasonInput,
        dossierBtn(view, t, "t3-dossier-reject-cancel", { text: "Cancel", variant: "ghost", act: (cx) => { state.rejectOpen = false; cx.notify(); } }),
        dossierBtn(view, t, "t3-dossier-reject-confirm", {
          text: state.busy === "reject" ? "Rejecting…" : "Reject entry",
          variant: "danger",
          disabled: Boolean(state.busy) || !state.reasonInput.value().trim(),
          act: (cx) => runRejectMemory({ slug, machine, entry, reason: state.reasonInput.value(), state, cx, onDone: onMutated }),
        }))))
      .when(state.leadOpen && Boolean(leadTerm), (el) => el.child(replyBox("t3-dossier-lead-box", PURPLE, `Instruction for ${leadLabel}`, state.leadInput,
        dossierBtn(view, t, "t3-dossier-lead-cancel", { text: "Cancel", variant: "ghost", act: (cx) => { state.leadOpen = false; cx.notify(); } }),
        dossierBtn(view, t, "t3-dossier-lead-send", {
          text: state.busy === "lead" ? "Sending…" : "Send to Lead",
          variant: "primary",
          disabled: Boolean(state.busy) || !state.leadInput.value().trim(),
          act: (cx) => runAskLeadMemory({ machine, entry, leadTerminal: leadTerm, message: state.leadInput.value(), state, cx, onDone: onMutated }),
        }))));
  } else if (settledState && state.leadOpen && leadTerm) {
    decisionSection = replyBox("t3-dossier-lead-quiet-box", PURPLE, `Message to ${leadLabel}`, state.leadInput,
      dossierBtn(view, t, "t3-dossier-lq-cancel", { text: "Cancel", variant: "ghost", act: (cx) => { state.leadOpen = false; cx.notify(); } }),
      dossierBtn(view, t, "t3-dossier-lq-send", {
        text: state.busy === "lead" ? "Sending…" : "Send to Lead",
        variant: "primary",
        disabled: Boolean(state.busy) || !state.leadInput.value().trim(),
        act: (cx) => runAskLeadMemory({ machine, entry, leadTerminal: leadTerm, message: state.leadInput.value(), state, cx, onDone: onMutated }),
      }));
  }

  const reviewCommit = (src, cx) => openCommitInPlannotator({ source: src, project, machine, leadTerminal: leadTerm, state, cx });

  // Click handler for typed evidence source rows
  const activateSource = (src, cx) => {
    const toggled = state.selectedSourceId === src.id ? "" : src.id;
    state.selectedSourceId = toggled;
    if (src.actionKind === "commit" && toggled) {
      loadCommitSummary(src, { project, machine, state, cx });
    } else if (src.actionKind === "file" && onOpenFile) {
      onOpenFile(src.target, cx);
    } else if (src.actionKind === "url") {
      openExternalUrl(src.target);
    } else if (src.actionKind === "task" && onOpenTask) {
      onOpenTask(src.target, "overview", cx);
    } else if (src.actionKind === "session" && onOpenTask && src.target) {
      onOpenTask(src.target, "session", cx);
    } else if (src.actionKind === "terminal" && src.target) {
      run("terminal.peek", { terminal: src.target });
    } else if (src.actionKind === "card" && onOpenCard) {
      onOpenCard(src.target, cx);
    } else if (src.actionKind === "memory" && onSelectMemory) {
      onSelectMemory(src.target, cx);
    }
    cx.notify();
  };

  // Bottom tabs: Evidence | Provenance | Raw
  const tabDefs = [
    ["evidence", "Evidence", sources.length],
    ["provenance", "Provenance", provenance.length],
    ["raw", "Raw record", null],
  ];
  const subTabs = h_flex().id("t3-dossier-tabs").h(30).gap(16).items_center().border_b(1).border_color(alpha(t.border, "b0"))
    .on_mouse_down("left", stopDown)
    .children(tabDefs.map(([id, label, count]) => {
      const on = state.tab === id;
      return h_flex().id(`t3-dossier-tab-${id}`).relative().h(30).gap(6).items_center().text_size(12).font_medium().cursor_pointer()
        .text_color(on ? t.foreground : t.dim)
        .when(!on, (el) => el.hover((s) => s.text_color(t.foreground)))
        .role("tab").accessibility_label(count != null ? `${label} (${count})` : String(label))
        .on_click((_e, cx) => { state.tab = id; cx.notify(); })
        .child(String(label))
        .when(count != null, (el) => el.child(div().text_size(10).font_family(mono()).text_color(t.dim).child(String(count))))
        .when(on, (el) => el.child(div().id(`t3-dossier-tab-${id}-bar`).absolute().bottom(-1).left(0).right(0).h(1).bg(t.foreground)));
    }));

  // Evidence is one list: a row per source, hairlines between rows, the action named at the right edge.
  const renderSourceRow = (src, i) => {
    const st = SOURCE_STYLE[src.kind] ?? SOURCE_STYLE.evidence;
    const expands = src.actionKind === "commit" || src.actionKind === "inline";
    const expanded = expands && state.selectedSourceId === src.id;
    const commitInfo = src.actionKind === "commit" ? state.commitCache.get(src.target) : null;
    const openLabel = expands ? (expanded ? "Hide" : src.actionKind === "commit" ? "Summary" : "Details")
      : src.actionKind === "file" ? "Files"
      : src.actionKind === "url" ? "Open"
      : src.actionKind === "card" ? "Board"
      : src.actionKind === "memory" ? "View"
      : "Inspect";

    return v_flex().id(`t3-dossier-src-wrap-${src.id}`)
      .when(i > 0, (el) => el.border_t(1).border_color(alpha(t.foreground, "0f")))
      .child(h_flex().id(`t3-dossier-src-${src.id}`).h(40).px(12).gap(10).items_center()
        .cursor_pointer().hover((s) => s.bg(alpha(t.foreground, "08")))
        .role("button").accessibility_label(`${src.label} (${src.kind})`)
        .on_mouse_down("left", stopDown)
        .on_click((_e, cx) => activateSource(src, cx))
        .child(svg(`${MOD}/icons/${st.icon}.svg`).size(14).flex_none().text_color(st.color))
        .child(h_flex().flex_1().min_w(0).items_baseline().gap(8)
          .child(div().flex_shrink_1().min_w(0).truncate().text_size(13).text_color(t.foreground).child(src.title || src.label))
          .when(Boolean(src.hint), (el) => el.child(div().flex_none().max_w(200).truncate().text_size(11).font_family(mono()).text_color(t.dim).child(src.hint))))
        .when(src.actionKind === "commit", (el) => el.child(dossierBtn(view, t, `t3-dossier-src-review-${src.id}`, {
          icon: "plannotator",
          label: "Review commit in Plannotator",
          tooltip: "Review commit in Plannotator",
          size: "micro",
          variant: "ghost",
          disabled: state.reviewBusy === src.id,
          act: (cx) => reviewCommit(src, cx),
        })))
        .child(h_flex().flex_none().items_center().gap(4).text_size(11).text_color(t.dim)
          .child(openLabel)
          .child(svg(`${MOD}/icons/${expands ? (expanded ? "chevron-down" : "chevron-right") : "arrow-up-right"}.svg`).size(11).text_color(t.dim))))
      .when(expanded, (el) => el.child(
        v_flex().id(`t3-dossier-src-detail-${src.id}`).pl(36).pr(12).pb(10).gap(4)
          .opacity(1).transition("opacity", FADE)
          .child(div().text_size(11).font_family(mono()).line_height("16px").text_color(t.muted)
            .child(commitInfo?.loading ? "Loading commit summary…" : (commitInfo?.text || src.detail)))
          .child(h_flex().items_center().gap(8)
            .child(div().flex_1().min_w(0).truncate().text_size(10).font_family(mono()).text_color(t.dim).child(src.raw))
            .when(src.actionKind === "commit", (el) => el.child(dossierBtn(view, t, `t3-dossier-src-review-btn-${src.id}`, {
              text: state.reviewBusy === src.id ? "Opening…" : "Review in Plannotator",
              icon: "plannotator",
              size: "micro",
              variant: "ghost",
              disabled: Boolean(commitInfo?.loading) || commitInfo?.found === false || state.reviewBusy === src.id,
              act: (cx) => reviewCommit(src, cx),
            })))
            .child(dossierBtn(view, t, `t3-dossier-src-copy-${src.id}`, {
              text: state.copied === src.raw ? "Copied" : "Copy",
              size: "micro",
              variant: "ghost",
              act: (cx) => { cx.write_to_clipboard(src.raw); state.copied = src.raw; cx.notify(); },
            }))),
      ));
  };

  let tabContent;
  if (state.tab === "evidence") {
    tabContent = sources.length
      ? v_flex().id("t3-dossier-evidence").rounded(8).overflow_hidden().bg(alpha(t.foreground, "08"))
          .children(sources.map(renderSourceRow))
      : div().py(18).text_center().text_size(12).text_color(t.dim).child("No linked sources recorded on this entry.");
  } else if (state.tab === "provenance") {
    tabContent = v_flex().id("t3-dossier-provenance").gap(12)
      .children(provenance.map((step) => {
        const dotCol = step.tone === "conflict" ? OVER : step.tone === "ok" ? OK : step.tone === "warn" ? WARN : step.tone === "info" ? BLUE : t.dim;
        return h_flex().id(step.id).gap(8).items_start()
          .child(div().mt(5).size(6).flex_none().rounded_full().bg(dotCol))
          .child(v_flex().flex_1().min_w(0).gap(2)
            .child(div().text_size(10).font_family(mono()).text_color(t.dim)
              .child(`${step.when ? `${formatAgeLabel(step.when, now)} · ` : ""}${step.who}`))
            .child(div().text_size(12).line_height("18px").text_color(alpha(t.foreground, "d9")).child(step.text)));
      }));
  } else {
    const rawJson = JSON.stringify({
      id: entry.id,
      state: entry.state,
      category: entry.category,
      topic: entry.topic || undefined,
      authority: entry.authority || undefined,
      supersedesId: entry.supersedesId || undefined,
      createdAt: entry.createdAt || undefined,
      reason: entry.reason || undefined,
      taskId: entry.taskId || undefined,
      cardId: entry.cardId || undefined,
      threadUrl: entry.threadUrl || undefined,
      sourceIds: entry.sourceIds,
      text: entry.text,
    }, null, 2);
    tabContent = v_flex().id("t3-dossier-raw").gap(6)
      .child(h_flex().items_center().justify_between()
        .child(div().text_size(11).text_color(t.dim).child("Verbatim memory record"))
        .child(dossierBtn(view, t, "t3-dossier-copy-raw", {
          text: state.copied === "raw" ? "Copied" : "Copy JSON",
          icon: "copy",
          size: "micro",
          variant: "ghost",
          act: (cx) => { cx.write_to_clipboard(rawJson); state.copied = "raw"; cx.notify(); },
        })))
      .child(div().p(12).rounded(8).bg(alpha(t.foreground, "08"))
        .text_size(11).font_family(mono()).line_height("16px").text_color(t.muted).child(rawJson));
  }

  const body = v_flex().id("t3-dossier-scroll").flex_1().min_h(0).w_full().overflow_y_scrollbar()
    .on_mouse_down("left", stopDown)
    .child(header)
    .child(v_flex().id(`t3-dossier-body-${entry.id}`).relative().w_full().max_w(MEASURE).flex_none().px(PAD).pt(16).pb(floating ? 20 : 28).gap(16)
      .opacity(state.settled ? 1 : 0).top(state.settled ? 0 : 6)
      .transition("opacity", FADE).spring("top", SPRING_SETTLE)
      .child(div().id("t3-dossier-prose").max_w(640).text_size(14).font_normal().line_height("23px").text_color(alpha(t.foreground, "e0")).child(entry.text))
      .when(Boolean(feedbackBanner), (el) => el.child(feedbackBanner))
      .when(Boolean(decisionSection), (el) => el.child(decisionSection))
      .child(v_flex().gap(12).pt(8)
        .child(subTabs)
        .child(tabContent)));

  return v_flex().id("t3-memory-dossier").flex_1().w_full().h_full().min_h(0).overflow_hidden()
    .child(body);
}
