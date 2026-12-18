// Shared Memory Decision Dossier renderer & action state used by both the wide Split Dossier pane (`main.js`)
// and the narrow floating Memory Decision Dossier overlay (`inspector.js`).
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { exec, run, settings, notify } from "herdr";
import { button } from "./button.js";
import { alpha } from "./color.js";
import { cliError, parseJson, relAge, urlOpeners } from "./model.js";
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

function loadCommitSummary(source, { project, machine, state, cx }) {
  if (!source?.sha || !/^[0-9a-f]{7,40}$/i.test(source.sha)) return;
  const key = source.target;
  if (state.commitCache.has(key)) return;
  const folders = Array.isArray(project?.folders) ? project.folders : [];
  const repoLow = (source.repo || "").toLowerCase();
  const matched = folders.find((f) => {
    const p = typeof f === "string" ? f : f?.path || "";
    const base = p.split("/").filter(Boolean).at(-1)?.toLowerCase() || "";
    return repoLow && (base === repoLow || repoLow.endsWith(`-${base}`) || base.endsWith(`-${repoLow}`));
  }) ?? folders[0];
  const cwd = typeof matched === "string" ? matched : matched?.path || project?.dir || "";
  if (!cwd) {
    state.commitCache.set(key, { loading: false, text: source.detail, error: "" });
    return;
  }
  state.commitCache.set(key, { loading: true, text: "", error: "" });
  cx.notify();
  cx.spawn(async (cx) => {
    const res = await exec(
      "git",
      ["--no-optional-locks", "show", "--no-patch", "--stat", "--format=%h %s%nAuthor: %an (%ar)%n%b", source.sha],
      { cwd, on: machine, timeout: 5000 },
    ).catch(() => null);
    if (res?.code === 0 && res.stdout?.trim()) {
      state.commitCache.set(key, { loading: false, text: res.stdout.trim(), error: "" });
    } else {
      state.commitCache.set(key, {
        loading: false,
        text: `${source.detail}\nLocal git object not found in ${cwd.split("/").filter(Boolean).at(-1) || cwd}.`,
        error: "",
      });
    }
    cx.notify();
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
  const activeSource = sources.find((s) => s.id === state.selectedSourceId) ?? null;
  const feedback = state.feedback?.entryId === entry.id ? state.feedback : null;
  const showReasonCallout = Boolean(entry.reason) && !GENERIC_REASON.test(entry.reason);

  const header = h_flex().id("t3-dossier-header").flex_none().w_full().max_w(MEASURE).px(PAD).pt(floating ? 16 : 20).pb(2).gap(10).items_start()
    .child(v_flex().flex_1().min_w(0).gap(6)
      .child(h_flex().items_center().gap(6).flex_wrap().text_size(11)
        .child(div().size(7).flex_none().rounded_full().bg(stColor))
        .child(div().font_medium().text_color(stColor).child(subtype))
        .child(div().text_color(t.dim).child("·"))
        .child(div().text_color(t.muted).child(entry.category))
        .when(Boolean(ageLabel), (el) => el.child(div().text_color(t.dim).child("·")).child(div().font_family(mono()).text_color(t.dim).child(ageLabel)))
        .child(div().text_color(t.dim).child("·"))
        .child(div().font_family(mono()).text_size(10).text_color(t.dim).child(entry.id)))
      .child(div().id("t3-dossier-title").text_size(floating ? 16 : 18).font_semibold().line_height(floating ? "22px" : "24px").text_color(t.foreground).child(headline)))
    .when(floating && Boolean(onClose), (el) => el.child(dossierBtn(view, t, "t3-dossier-close", {
      icon: "x", label: "Close dossier (Esc)", variant: "ghost", act: () => onClose(),
    })));

  // Feedback banner (animated opacity + micro top spring)
  const feedbackColor = feedback?.kind === "approved" ? OK : feedback?.kind === "lead" ? PURPLE : OVER;
  const feedbackBanner = feedback && h_flex().id(`t3-dossier-feedback-${entry.id}-${feedback.kind}`)
    .px(10).py(7).gap(8).items_center().rounded(7).border(1)
    .border_color(alpha(feedbackColor, "55")).bg(alpha(feedbackColor, "14"))
    .opacity(1).top(0).transition("opacity", FADE).spring("top", SPRING_SETTLE)
    .child(div().size(6).flex_none().rounded_full().bg(feedbackColor))
    .child(div().flex_1().min_w(0).text_size(12).text_color(feedbackColor).child(feedback.text));

  // Radio choice card helper (Option 2 Decision Sheet)
  const radioCard = (choiceId, title, desc, accentColor, extra = null, disabled = false, ref = "") => {
    const picked = state.choice === choiceId;
    return v_flex().id(`t3-dossier-choice-${choiceId}`).px(12).py(10).gap(6).rounded(8).border(1)
      .border_color(picked ? alpha(accentColor ?? BLUE, "b0") : t.border)
      .bg(picked ? alpha(accentColor ?? t.foreground, "0d") : alpha(t.foreground, "03"))
      .when(disabled, (el) => el.opacity(0.58))
      .when(!disabled, (el) => el.cursor_pointer().hover((s) => s.border_color(picked ? (accentColor ?? BLUE) : alpha(t.foreground, "28")))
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
      .child(div().text_size(11).font_medium().text_color(t.muted).child("Choose resolution"))
      .child(v_flex().gap(6)
        .child(radioCard("incoming", "Keep incoming", sides.incoming, OK, null, false, incomingRef))
        .child(radioCard("existing", "Keep existing", sides.existing, OVER,
          v_flex().pl(25).pt(2).gap(3).on_mouse_down("left", stopDown)
            .child(div().text_size(10).text_color(t.dim).child("Rejection reason"))
            .child(h_flex().h(26).px(8).rounded(6).border(1).border_color(t.border).bg(t.input).items_center()
              .child(Input.new(state.reasonInput).flex_1().h_full().text_size(11).text_color(t.foreground)))))
        .child(radioCard("lead",
          leadDisabled ? "Ask Lead to resolve (no live Lead terminal)" : `Ask ${leadLabel} to resolve`,
          leadDisabled ? "Start or focus a live Lead terminal to send a reconciliation instruction." : "Send a focused prompt to the live Lead terminal to inspect evidence and reconcile.",
          PURPLE,
          !leadDisabled ? v_flex().pl(25).pt(2).gap(3).on_mouse_down("left", stopDown)
            .child(div().text_size(10).text_color(t.dim).child(`Message to ${leadTerm}`))
            .child(h_flex().h(28).px(8).rounded(6).border(1).border_color(alpha(PURPLE, "55")).bg(t.input).items_center()
              .child(Input.new(state.leadInput).flex_1().h_full().text_size(11).text_color(t.foreground))) : null,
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
  } else if (entry.state === "proposed") {
    decisionSection = v_flex().id("t3-dossier-decision").gap(8)
      .child(h_flex().items_center().gap(6).flex_wrap()
        .child(dossierBtn(view, t, "t3-dossier-approve", {
          text: state.busy === "approve" ? "Promoting…" : "Approve to Current",
          icon: "check",
          size: "sm",
          variant: "primary",
          disabled: Boolean(state.busy),
          act: (cx) => runApproveMemory({ slug, machine, entry, state, cx, onDone: onMutated }),
        }))
        .child(dossierBtn(view, t, "t3-dossier-reject-toggle", {
          text: "Reject",
          icon: "x",
          size: "sm",
          variant: state.rejectOpen ? "danger" : "outline",
          disabled: Boolean(state.busy),
          act: (cx) => { state.rejectOpen = !state.rejectOpen; state.leadOpen = false; cx.notify(); },
        }))
        .child(dossierBtn(view, t, "t3-dossier-lead-toggle", {
          text: leadTerm ? `Ask ${leadLabel}` : "Ask Lead",
          icon: "crown",
          size: "sm",
          variant: "outline",
          disabled: Boolean(state.busy) || !leadTerm,
          tooltip: leadTerm ? `Send review prompt to ${leadTerm}` : "No live Lead terminal",
          act: (cx) => { state.leadOpen = !state.leadOpen; state.rejectOpen = false; cx.notify(); },
        })))
      .when(state.rejectOpen, (el) => el.child(v_flex().id("t3-dossier-reject-box").p(10).gap(6).rounded(8)
        .border(1).border_color(alpha(OVER, "44")).bg(alpha(OVER, "08"))
        .opacity(1).transition("opacity", FADE)
        .on_mouse_down("left", stopDown)
        .child(div().text_size(11).text_color(t.muted).child("Reason for rejecting this proposal"))
        .child(h_flex().h(28).px(8).rounded(6).border(1).border_color(t.border).bg(t.input).items_center()
          .child(Input.new(state.reasonInput).flex_1().h_full().text_size(12).text_color(t.foreground)))
        .child(h_flex().justify_end().gap(6)
          .child(dossierBtn(view, t, "t3-dossier-reject-cancel", { text: "Cancel", variant: "ghost", act: (cx) => { state.rejectOpen = false; cx.notify(); } }))
          .child(dossierBtn(view, t, "t3-dossier-reject-confirm", {
            text: state.busy === "reject" ? "Rejecting…" : "Reject entry",
            variant: "danger",
            disabled: Boolean(state.busy) || !state.reasonInput.value().trim(),
            act: (cx) => runRejectMemory({ slug, machine, entry, reason: state.reasonInput.value(), state, cx, onDone: onMutated }),
          })))))
      .when(state.leadOpen && Boolean(leadTerm), (el) => el.child(v_flex().id("t3-dossier-lead-box").p(10).gap(6).rounded(8)
        .border(1).border_color(alpha(PURPLE, "44")).bg(alpha(PURPLE, "08"))
        .opacity(1).transition("opacity", FADE)
        .on_mouse_down("left", stopDown)
        .child(div().text_size(11).text_color(PURPLE).child(`Instruction for ${leadLabel}`))
        .child(h_flex().h(28).px(8).rounded(6).border(1).border_color(t.border).bg(t.input).items_center()
          .child(Input.new(state.leadInput).flex_1().h_full().text_size(12).text_color(t.foreground)))
        .child(h_flex().justify_end().gap(6)
          .child(dossierBtn(view, t, "t3-dossier-lead-cancel", { text: "Cancel", variant: "ghost", act: (cx) => { state.leadOpen = false; cx.notify(); } }))
          .child(dossierBtn(view, t, "t3-dossier-lead-send", {
            text: state.busy === "lead" ? "Sending…" : "Send to Lead",
            variant: "primary",
            disabled: Boolean(state.busy) || !state.leadInput.value().trim(),
            act: (cx) => runAskLeadMemory({ machine, entry, leadTerminal: leadTerm, message: state.leadInput.value(), state, cx, onDone: onMutated }),
          })))));
  } else {
    const statusBannerColor = entry.state === "current" ? OK : t.dim;
    const statusText = entry.state === "current"
      ? "Accepted rule active in project memory"
      : entry.state === "superseded"
        ? "Superseded historical memory entry"
        : "Rejected memory entry";
    decisionSection = h_flex().id("t3-dossier-status-banner").px(10).py(7).gap(8).items_center().justify_between().rounded(7)
      .border(1).border_color(alpha(statusBannerColor, "38")).bg(alpha(statusBannerColor, "10"))
      .child(h_flex().items_center().gap(6).min_w(0)
        .child(div().size(6).flex_none().rounded_full().bg(statusBannerColor))
        .child(div().truncate().text_size(11).font_medium().text_color(statusBannerColor).child(statusText)))
      .when(Boolean(leadTerm), (el) => el.child(dossierBtn(view, t, "t3-dossier-ask-lead-quiet", {
        text: "Ask Lead", variant: "ghost", size: "micro",
        act: (cx) => { state.leadOpen = !state.leadOpen; cx.notify(); },
      })));
  }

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
    ["evidence", `Evidence (${sources.length})`],
    ["provenance", `Provenance (${provenance.length})`],
    ["raw", "Raw record"],
  ];
  const subTabs = h_flex().id("t3-dossier-tabs").gap(2).pb(6).border_b(1).border_color(t.border)
    .on_mouse_down("left", stopDown)
    .children(tabDefs.map(([id, label]) => {
      const on = state.tab === id;
      return div().id(`t3-dossier-tab-${id}`).h(24).px(9).flex().items_center().rounded(5).text_size(11).font_medium().cursor_pointer()
        .text_color(on ? t.foreground : t.dim)
        .when(on, (el) => el.bg(alpha(t.foreground, "12")))
        .when(!on, (el) => el.hover((s) => s.text_color(t.foreground).bg(alpha(t.foreground, "07"))))
        .role("tab").accessibility_label(label)
        .on_click((_e, cx) => { state.tab = id; cx.notify(); })
        .child(label);
    }));

  const renderSourceRow = (src) => {
    const st = SOURCE_STYLE[src.kind] ?? SOURCE_STYLE.evidence;
    const expanded = state.selectedSourceId === src.id;
    const commitInfo = src.actionKind === "commit" ? state.commitCache.get(src.target) : null;
    const openLabel = src.actionKind === "commit"
      ? (expanded ? "Hide" : "Summary")
      : src.actionKind === "file" ? "Files"
      : src.actionKind === "url" ? "Open"
      : src.actionKind === "task" || src.actionKind === "session" ? "Inspect"
      : src.actionKind === "card" ? "Board"
      : src.actionKind === "memory" ? "View"
      : (expanded ? "Hide" : "Details");

    return v_flex().id(`t3-dossier-src-wrap-${src.id}`).gap(4)
      .child(h_flex().id(`t3-dossier-src-${src.id}`).px(10).py(8).gap(9).items_center().rounded(7).border(1)
        .border_color(expanded ? alpha(BLUE, "99") : t.border)
        .bg(expanded ? alpha(BLUE, "10") : alpha(t.foreground, "03"))
        .cursor_pointer().hover((s) => s.border_color(expanded ? alpha(BLUE, "99") : alpha(t.foreground, "24")).bg(alpha(t.foreground, "07")))
        .role("button").accessibility_label(`${src.label} (${src.kind})`)
        .on_mouse_down("left", stopDown)
        .on_click((_e, cx) => activateSource(src, cx))
        .child(h_flex().size(24).flex_none().items_center().justify_center().rounded(5).bg(alpha(st.color, "1c"))
          .child(svg(`${MOD}/icons/${st.icon}.svg`).size(12).text_color(st.color)))
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(div().truncate().text_size(12).font_family(mono()).font_medium().text_color(t.foreground).child(src.label))
          .child(div().truncate().text_size(11).text_color(t.muted).child(src.desc)))
        .child(h_flex().flex_none().items_center().gap(3).text_size(10).text_color(t.dim)
          .child(openLabel)
          .child(svg(`${MOD}/icons/${src.actionKind === "commit" || src.actionKind === "inline" ? (expanded ? "chevron-down" : "chevron-right") : "arrow-up-right"}.svg`).size(11).text_color(t.dim))))
      .when(expanded && (src.actionKind === "commit" || src.actionKind === "inline"), (el) => el.child(
        v_flex().id(`t3-dossier-src-detail-${src.id}`).px(10).py(8).gap(4).rounded(6).border(1)
          .border_color(alpha(BLUE, "55")).bg(alpha(t.foreground, "04"))
          .opacity(1).transition("opacity", FADE)
          .child(h_flex().items_center().justify_between().gap(6)
            .child(div().text_size(10).font_family(mono()).font_medium().text_color(BLUE).child(src.raw))
            .child(dossierBtn(view, t, `t3-dossier-src-copy-${src.id}`, {
              text: state.copied === src.raw ? "Copied" : "Copy",
              size: "micro",
              variant: "ghost",
              act: (cx) => { cx.write_to_clipboard(src.raw); state.copied = src.raw; cx.notify(); },
            })))
          .child(div().text_size(11).font_family(mono()).line_height("16px").text_color(t.muted)
            .child(commitInfo?.loading ? "Loading commit summary…" : (commitInfo?.text || src.detail))),
      ));
  };

  let tabContent;
  if (state.tab === "evidence") {
    tabContent = sources.length
      ? v_flex().id("t3-dossier-evidence").gap(6)
          .children(sources.map(renderSourceRow))
          .when(Boolean(activeSource) && activeSource.actionKind !== "commit" && activeSource.actionKind !== "inline", (el) => el.child(
            v_flex().id("t3-dossier-src-preview").p(10).gap(4).rounded(7).border(1).border_color(alpha(BLUE, "66")).bg(alpha(t.foreground, "04"))
              .child(h_flex().items_center().justify_between().gap(6)
                .child(div().truncate().text_size(11).font_family(mono()).font_medium().text_color(BLUE).child(activeSource.label))
                .child(div().text_size(10).text_color(t.dim).child(activeSource.kind)))
              .child(div().text_size(11).font_family(mono()).line_height("16px").text_color(t.muted).child(activeSource.detail)),
          ))
      : div().py(18).text_center().text_size(12).text_color(t.dim).child("No linked sources recorded on this entry.");
  } else if (state.tab === "provenance") {
    tabContent = v_flex().id("t3-dossier-provenance").pl(10).border_l(1).border_color(t.border).gap(10)
      .children(provenance.map((step) => {
        const dotCol = step.tone === "conflict" ? OVER : step.tone === "ok" ? OK : step.tone === "warn" ? WARN : step.tone === "info" ? BLUE : t.dim;
        return h_flex().id(step.id).gap(8).items_start()
          .child(div().mt(4).size(7).flex_none().rounded_full().bg(dotCol))
          .child(v_flex().flex_1().min_w(0).gap(2)
            .child(div().text_size(10).font_family(mono()).text_color(t.dim)
              .child(`${step.when ? `${formatAgeLabel(step.when, now)} · ` : ""}${step.who}`))
            .child(div().text_size(12).line_height("17px").text_color(t.foreground).child(step.text)));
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
      .child(div().p(10).rounded(7).border(1).border_color(t.border).bg(alpha(t.foreground, "04"))
        .text_size(11).font_family(mono()).line_height("16px").text_color(t.muted).child(rawJson));
  }

  const body = v_flex().id("t3-dossier-scroll").flex_1().min_h(0).w_full().overflow_y_scrollbar()
    .on_mouse_down("left", stopDown)
    .child(header)
    .child(v_flex().id(`t3-dossier-body-${entry.id}`).relative().w_full().max_w(MEASURE).flex_none().px(PAD).pt(12).pb(floating ? 20 : 28).gap(16)
      .opacity(state.settled ? 1 : 0).top(state.settled ? 0 : 6)
      .transition("opacity", FADE).spring("top", SPRING_SETTLE)
      .child(div().id("t3-dossier-prose").text_size(13).font_normal().line_height("21px").text_color(alpha(t.foreground, "d9")).child(entry.text))
      .when(showReasonCallout, (el) => el.child(h_flex().id("t3-dossier-reason").px(10).py(7).gap(8).items_start().rounded(7)
        .border(1).border_color(alpha(stColor, "36")).bg(alpha(stColor, "0b"))
        .child(div().mt(5).size(5).flex_none().rounded_full().bg(stColor))
        .child(div().flex_1().min_w(0).text_size(12).line_height("17px").text_color(entry.state === "conflict" ? OVER : t.muted).child(entry.reason))))
      .when(Boolean(feedbackBanner), (el) => el.child(feedbackBanner))
      .when(Boolean(decisionSection), (el) => el.child(decisionSection))
      .when(entry.state !== "conflict" && entry.state !== "proposed" && state.leadOpen && Boolean(leadTerm), (el) => el.child(
        v_flex().id("t3-dossier-lead-quiet-box").p(10).gap(6).rounded(8)
          .border(1).border_color(alpha(PURPLE, "44")).bg(alpha(PURPLE, "08"))
          .on_mouse_down("left", stopDown)
          .child(div().text_size(11).text_color(PURPLE).child(`Message to ${leadLabel}`))
          .child(h_flex().h(28).px(8).rounded(6).border(1).border_color(t.border).bg(t.input).items_center()
            .child(Input.new(state.leadInput).flex_1().h_full().text_size(12).text_color(t.foreground)))
          .child(h_flex().justify_end().gap(6)
            .child(dossierBtn(view, t, "t3-dossier-lq-cancel", { text: "Cancel", variant: "ghost", act: (cx) => { state.leadOpen = false; cx.notify(); } }))
            .child(dossierBtn(view, t, "t3-dossier-lq-send", {
              text: state.busy === "lead" ? "Sending…" : "Send to Lead",
              variant: "primary",
              disabled: Boolean(state.busy) || !state.leadInput.value().trim(),
              act: (cx) => runAskLeadMemory({ machine, entry, leadTerminal: leadTerm, message: state.leadInput.value(), state, cx, onDone: onMutated }),
            }))),
      ))
      .child(v_flex().gap(10).pt(4)
        .child(subTabs)
        .child(tabContent)));

  return v_flex().id("t3-memory-dossier").flex_1().w_full().h_full().min_h(0).overflow_hidden()
    .child(body);
}
