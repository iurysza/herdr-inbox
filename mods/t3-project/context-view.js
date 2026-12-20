// Option 2 Context tab renderer for `t3-project`:
// target selector (Lead | Worker defaults | live workers), Apply changes reload bar,
// 7-part startup budget + docs, Opened on demand links, interactive Skills, Tool policy & MCP servers,
// embedded Project files tree, and wide split preview/Edit/Annotate pane.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { settings, home } from "herdr";
import { button } from "./button.js";
import { alpha } from "./color.js";
import { LIMIT, estTokens, formatTokens, formatTokensShort, formatTokensDetail, segments, budgetLevel } from "./model.js";
import { resolveLead } from "./room-model.js";
import {
  normalizeContextProfile, allToolPatterns, hasCustomOverrides,
  liveWorkerTargets, parseWorkerArgv, startupDocRows, resolveToolInfo, resolveMcpInfo,
  activeHarnessContext, harnessDisplayName,
} from "./context-model.js";

const MOD = "mods/t3-project";
export const CONTEXT_SPLIT_WIDTH = 620;
const SEG = {
  contract: "#545f6e",
  openWork: "#a8876e",
  onboarding: "#6e87a1",
  state: "#99a87a",
  memory: "#8a82a6",
  inlineLinks: "#7ca69c",
  artifacts: "#a1748f",
};
const WARN = "#d4a656", OVER = "#d46a6a", OK = "#7ca69c", PURPLE = "#8a82a6";

const mono = () => /** @type {string} */ (settings().font_family);
const low = (s) => String(s ?? "").trim().toLowerCase();
const domKey = (s) => String(s ?? "").replace(/[^a-zA-Z0-9_-]+/g, "_");
const stopDown = (_e, cx) => cx.stop_propagation();

function iconPath(name) {
  return `${MOD}/icons/${name}.svg`;
}

function formatTokenCount(estimatedTokens, bytes) {
  const tok = Number.isFinite(Number(estimatedTokens)) && Number(estimatedTokens) > 0
    ? Math.round(Number(estimatedTokens))
    : estTokens(bytes);
  if (tok === 0) return "0 tok";
  return tok < 1000 ? `~${tok} tok` : `~${(tok / 1000).toFixed(1)}k tok`;
}

function toggleSection(view, key, cx) {
  if (view.ctxOpen.has(key)) view.ctxOpen.delete(key);
  else view.ctxOpen.add(key);
  cx.notify();
}

function renderCheckbox(t, id, state, disabled, onClick, label) {
  // state: "all" | "some" | "none"
  const active = state !== "none";
  return h_flex().id(id).size(16).flex_none().items_center().justify_center().rounded(4)
    .border(1)
    .border_color(active ? alpha(OK, "88") : alpha(t.foreground, "26"))
    .bg(active ? alpha(OK, state === "all" ? "26" : "14") : alpha(t.foreground, "04"))
    .when(disabled, (el) => el.opacity(0.5))
    .when(!disabled, (el) => el.cursor_pointer().hover((s) => s.border_color(active ? OK : alpha(t.foreground, "55"))))
    .role("check_box").accessibility_label(label)
    .on_mouse_down("left", stopDown)
    .when(!disabled, (el) => el.on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); }))
    .when(state === "all", (el) => el.child(svg(iconPath("check")).size(11).flex_none().text_color(OK)))
    .when(state === "some", (el) => el.child(div().w(6).h(2).rounded(1).bg(OK)));
}

function renderSectionHead(view, t, key, title, right, warn = false, tip = "") {
  const open = view.ctxOpen.has(key);
  return h_flex().id(`t3-ctx-sec-${key}`).h(28).px(12).gap(6).flex_none().items_center().cursor_pointer()
    .text_size(11).font_medium().text_color(t.dim)
    .hover((s) => s.text_color(t.foreground))
    .role("button").accessibility_label(`${title} (${right})`)
    .when(Boolean(tip), (el) => el.tooltip(tip))
    .on_click((_e, cx) => toggleSection(view, key, cx))
    .child(svg(iconPath(open ? "chevron-down" : "chevron-right")).size(12).flex_none().text_color(t.dim))
    .child(div().flex_1().min_w(0).truncate().child(title))
    .child(div().id(`t3-ctx-sec-${key}-right`).flex_none().font_family(mono()).text_size(10).text_color(warn ? WARN : t.dim).child(right));
}

function renderApplyBanner(view, t, p, liveTerms) {
  const dirty = Boolean(view.leadContextDirty?.dirty);
  const canRevert = Boolean(view.leadContextDirty?.hasConfigChanges);
  const reload = view.leadReload ?? { busy: false, error: "" };
  const lead = resolveLead(p, view.room, liveTerms);
  const leadLive = Boolean(lead?.live);
  const items = view.leadContextDirty?.items ?? [];

  if (dirty || reload.busy || reload.error) {
    const dismissBtn = h_flex().id("t3-ctx-apply-dismiss").size(20).flex_none().items_center().justify_center().rounded(4)
      .cursor_pointer().text_color(t.dim).hover((s) => s.text_color(t.foreground).bg(alpha(t.foreground, "10")))
      .role("button").accessibility_label("Dismiss")
      .tooltip("Dismiss notice")
      .on_mouse_down("left", stopDown)
      .on_click((_e, cx) => {
        cx.stop_propagation();
        if (view.dismissLeadContextBanner) {
          view.dismissLeadContextBanner(cx);
        } else {
          view.leadContextDirty = { dirty: false, items: [], hasConfigChanges: false, hasDocChanges: false, docs: [] };
          view.leadReload = { busy: false, error: "" };
          cx.notify();
        }
      })
      .child(svg(iconPath("x")).size(12).flex_none());

    return v_flex().id("t3-ctx-apply-bar").flex_none().min_w(0).overflow_hidden().mx(12).mt(6).mb(4).px(10).py(8).gap(6).rounded(8)
      .border(1).border_color(alpha(reload.error ? OVER : WARN, "55"))
      .bg(alpha(reload.error ? OVER : WARN, "14"))
      .child(h_flex().w_full().min_w(0).items_center().gap(6)
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(div().id("t3-ctx-apply-text").truncate().text_size(12).font_medium().text_color(t.foreground)
            .child(leadLive ? "Lead context changed" : "Saved · applies when Lead wakes"))
          .when(items.length > 0 && leadLive, (el) => el.child(div().id("t3-ctx-apply-detail").truncate().text_size(10).font_family(mono()).text_color(t.dim).child(items.join(", ")))))
        .when(!reload.busy, (el) => el.child(dismissBtn)))
      .child(h_flex().id("t3-ctx-apply-actions").w_full().min_w(0).items_center().gap(6).flex_wrap()
        .when(canRevert, (el) => el.child(button(t, "t3-ctx-revert", {
          text: view.ctxSaving ? "Reverting…" : "Revert",
          variant: "outline",
          size: "xs",
          surface: "card",
          disabled: Boolean(reload.busy || view.ctxSaving),
          act: (cx) => view.revertLeadContext(cx),
        }).tooltip("Undo Lead skill, tool and MCP changes")))
        .when(leadLive, (el) => el.child(button(t, "t3-ctx-apply", {
          text: reload.busy ? "Reloading…" : "Apply changes",
          icon: iconPath(reload.busy ? "loader-circle" : "refresh-cw"),
          variant: "primary",
          size: "xs",
          disabled: Boolean(reload.busy || view.ctxSaving),
          act: (cx) => view.reloadLeadContext(cx),
        }).tooltip("Reload Lead with updated context")))
        .when(!leadLive, (el) => el.child(button(t, "t3-ctx-wake-lead", {
          text: reload.busy ? "Waking…" : "Wake Lead",
          icon: iconPath(reload.busy ? "loader-circle" : "play"),
          variant: "outline",
          size: "xs",
          surface: "card",
          disabled: Boolean(reload.busy || view.ctxSaving),
          act: (cx) => view.wakeLeadContext(cx),
        }).tooltip("Start Lead with updated context"))))
      .when(Boolean(reload.error), (el) => el.child(div().id("t3-ctx-apply-err").text_size(11).text_color(OVER).child(reload.error)));
  }

  if (view.workerContextSaved) {
    return h_flex().id("t3-ctx-worker-saved").flex_none().min_w(0).overflow_hidden().mx(12).mt(6).mb(4).px(10).py(6).gap(8).items_center().rounded(8)
      .bg(alpha(OK, "14")).border(1).border_color(alpha(OK, "40"))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(OK).child(view.workerContextSaved))
      .child(h_flex().id("t3-ctx-worker-saved-dismiss").size(18).flex_none().items_center().justify_center().rounded(4)
        .cursor_pointer().text_color(t.dim).hover((s) => s.text_color(t.foreground))
        .role("button").accessibility_label("Dismiss")
        .on_click((_e, cx) => { view.workerContextSaved = ""; cx.notify(); })
        .child(svg(iconPath("x")).size(11).flex_none()));
  }

  return null;
}

function renderTargetBar(view, t, activeTarget, liveWorkers) {
  const segBtn = (id, key, label) => {
    const on = activeTarget === key;
    return h_flex().id(id).h(22).px(9).flex_none().items_center().rounded(5).cursor_pointer()
      .text_size(11).font_medium()
      .text_color(on ? t.foreground : t.dim)
      .when(on, (el) => el.bg(alpha(t.foreground, "16")))
      .when(!on, (el) => el.hover((s) => s.text_color(t.foreground)))
      .role("tab").accessibility_label(label)
      .on_click((_e, cx) => { view.ctxTarget = key; view.ctxError = ""; view.ctxCompileError = ""; cx.notify(); })
      .child(div().whitespace_nowrap().child(label));
  };

  return h_flex().id("t3-ctx-targets").flex_none().w_full().min_w(0).px(12).pt(8).pb(4).gap(6).flex_wrap().items_center()
    .child(h_flex().id("t3-ctx-target-seg").p(2).gap(2).flex_none().items_center().rounded(7).border(1).border_color(alpha(t.border, "c0"))
      .child(segBtn("t3-ctx-target-lead", "lead", "Lead"))
      .child(segBtn("t3-ctx-target-worker", "worker", "Worker defaults")))
    .when(liveWorkers.length > 0, (el) => el
      .child(div().pl(2).text_size(11).text_color(t.dim).child("Live"))
      .children(liveWorkers.map((w) => {
        const key = `live:${w.address}`;
        const on = activeTarget === key;
        return h_flex().id(`t3-ctx-target-live-${domKey(w.address)}`).h(24).px(9).gap(6).flex_none().max_w(160).min_w(0).items_center().rounded(12).cursor_pointer()
          .text_size(11).font_medium()
          .text_color(on ? t.foreground : t.muted)
          .when(on, (b) => b.bg(alpha(t.foreground, "16")))
          .when(!on, (b) => b.border(1).border_color(alpha(t.border, "c0")).hover((s) => s.text_color(t.foreground).bg(alpha(t.foreground, "08"))))
          .role("tab").accessibility_label(`Live worker ${w.label}`)
          .tooltip(`${w.label} (${w.address}) · resolved at spawn`)
          .on_click((_e, cx) => { view.ctxTarget = key; view.ctxError = ""; view.ctxCompileError = ""; cx.notify(); })
          .child(div().size(6).flex_none().rounded_full().bg(OK))
          .child(div().min_w(0).truncate().child(w.label));
      })));
}

function renderRoleMeta(view, t, profile, activeTarget, liveInfo) {
  const isLead = activeTarget === "lead";
  const isLive = Boolean(liveInfo);

  const model = isLive
    ? (liveInfo.model || liveInfo.harness)
    : isLead
      ? (profile?.lead?.model || view.project?.config?.["lead.model"] || profile?.lead?.harness || "")
      : (profile?.workerDefaults?.model || view.project?.config?.["workerDefaults.model"] || profile?.workerDefaults?.harness || "");

  const summary = isLive
    ? "resolved at spawn · read-only"
    : isLead
      ? (profile?.lead?.skillMode === "filtered" ? "filtered skills" : "full skill set")
      : "applies to every proj spawn without overrides";

  const showReset = !isLive && profile && hasCustomOverrides(profile, isLead ? "lead" : "worker");
  const leadToolsNote = isLead && profile
    ? (profile.lead.effectiveExcludeTools.length ? `, ${profile.lead.effectiveExcludeTools.length} tools excluded` : ", no tool exclusions")
    : "";

  return v_flex().id("t3-ctx-meta").flex_none().w_full().min_w(0).px(14).pt(4).pb(6).gap(5)
    .child(h_flex().items_center().gap(6).flex_wrap()
      .when(Boolean(liveInfo?.address), (el) => el.child(div().font_family(mono()).text_size(11).text_color(t.dim).child(liveInfo.address)))
      .when(Boolean(model), (el) => el.child(div().min_w(0).truncate().font_family(mono()).text_size(11).text_color(t.dim).child(model)))
      .child(div().text_size(11).text_color(t.dim).child(`${summary}${leadToolsNote}`))
      .when(Boolean(showReset), (el) => el.child(h_flex().id("t3-ctx-reset").h(20).px(6).flex_none().items_center().rounded(4)
        .text_size(11).font_medium().text_color(t.accent)
        .when(view.ctxSaving, (b) => b.opacity(0.5))
        .when(!view.ctxSaving, (b) => b.cursor_pointer().hover((s) => s.bg(alpha(t.foreground, "0d"))))
        .role("button").accessibility_label("Reset defaults")
        .tooltip(`Clear custom ${isLead ? "Lead" : "worker"} skill, tool and MCP overrides`)
        .on_click((_e, cx) => { if (!view.ctxSaving) view.resetContextTarget(isLead ? "lead" : "worker", cx); })
        .child("Reset defaults"))))
    .when(Boolean(liveInfo?.diffChips?.length), (el) => el.child(h_flex().id("t3-ctx-live-diffs").flex_wrap().gap(4)
      .children(liveInfo.diffChips.map((d, i) => div().id(`t3-ctx-live-diff-${i}`).h(18).px(6).flex().flex_none().items_center().rounded(4)
        .font_family(mono()).text_size(10).bg(alpha(WARN, "22")).text_color(WARN).child(d)))))
    .when(Boolean(view.ctxError), (el) => el.child(div().id("t3-ctx-err").text_size(11).text_color(OVER).child(view.ctxError)));
}

function renderStartupSection(view, t, p, isLead) {
  const b = p.budget;
  const limit = b.limit || LIMIT;
  const parts = segments(b);
  const free = Math.max(0, 1 - parts.reduce((a, s) => a + s.share, 0));
  const bLevel = budgetLevel(b);
  const warn = bLevel !== "ok" || b.warnings.length > 0;
  const rows = startupDocRows(p, isLead);
  const activePreviewId = view.browser?.state?.preview?.id ?? "";
  const role = isLead ? "lead" : "worker";
  const roleLabel = isLead ? "Lead" : "Worker";
  const promptPreviewOpen = activePreviewId === `prompt:${role}`;
  const budgetReadout = `${formatTokensShort(b.total)} / ${formatTokensShort(limit)} tok`;
  const budgetTip = `${formatTokensDetail(b.total)} of ${formatTokensDetail(limit)}`;

  const bar = h_flex().id("t3-ctx-budget-bar").h(7).mx(14).mt(2).mb(6).rounded(4).overflow_hidden().bg(alpha(t.foreground, "10"))
    .children(parts.map((s) => div().id(`t3-ctx-seg-${s.key}`).h_full()
      .w(/** @type {`${number}%`} */ (`${Number((s.share * 100).toFixed(2))}%`))
      .bg(SEG[s.key]).tooltip(`${s.label}: ${formatTokensDetail(s.bytes)}`)))
    .when(free > 0, (el) => el.child(div().flex_1()));

  const rowNodes = rows.map((r) => {
    const file = r.file;
    const nodeId = file ? `core:${file.abs || file.name}` : "";
    const clickable = Boolean(file) || Boolean(r.generated);
    const selected = Boolean(file) && activePreviewId === nodeId;
    const dimRow = r.bytes === 0;
    const rowTip = r.generated
      ? `Compile and preview the ${roleLabel} startup prompt · ${formatTokensDetail(r.bytes)}`
      : formatTokensDetail(r.bytes);
    return h_flex().id(`t3-ctx-doc-${r.key}`).h(28).mx(8).pl(20).pr(10).gap(8).flex_none().items_center().rounded(7)
      .when(selected, (el) => el.bg(alpha(t.foreground, "14")))
      .when(!selected && clickable, (el) => el.cursor_pointer().hover((s) => s.bg(alpha(t.foreground, "08"))))
      .when(clickable, (el) => el.role("button")
        .accessibility_label(r.generated ? `Preview compiled ${roleLabel} prompt (${r.label})` : `Preview ${r.label}`)
        .tooltip(rowTip)
        .on_click((_e, cx) => {
          if (file) view.openContextFile(nodeId, cx);
          else view.previewCompiledPrompt(role, cx);
        }))
      .child(div().size(8).flex_none().rounded(2).bg(SEG[r.key] ?? t.dim).when(dimRow, (el) => el.opacity(0.38)))
      .child(div().min_w(0).truncate().text_size(12).text_color(dimRow ? t.dim : t.foreground).child(r.label))
      .when(Boolean(r.src), (el) => el.child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(r.src)))
      .child(div().flex_1())
      .when(r.warn, (el) => el.child(div().size(5).flex_none().rounded_full().bg(WARN).tooltip("Near or over tier cap")))
      .when(r.generated, (el) => el.child(div().h(18).px(5).flex().flex_none().items_center().rounded(4)
        .font_family(mono()).text_size(10).font_semibold().bg(alpha(PURPLE, "28")).text_color(alpha(t.foreground, "c8")).child("generated")))
      .child(div().flex_none().font_family(mono()).text_size(10).text_color(t.dim).tooltip(formatTokensDetail(r.bytes)).child(formatTokens(r.bytes)));
  });

  const previewRow = v_flex().id("t3-ctx-preview-prompt-row").flex_none().px(14).pt(4).pb(2).gap(4)
    .child(h_flex().items_center().gap(6)
      .child(button(t, "t3-ctx-preview-prompt", {
        text: view.ctxCompiling ? "Compiling…" : `Preview ${roleLabel} prompt`,
        icon: iconPath(view.ctxCompiling ? "loader-circle" : "eye"),
        variant: "outline",
        size: "micro",
        surface: "card",
        on: promptPreviewOpen,
        disabled: Boolean(view.ctxCompiling),
        act: (cx) => view.previewCompiledPrompt(role, cx),
      }).tooltip(`Compile and preview the ${roleLabel} startup prompt`)))
    .when(Boolean(view.ctxCompileError), (el) => el.child(div().id("t3-ctx-compile-err").text_size(11).text_color(OVER).child(view.ctxCompileError)));

  return v_flex().id("t3-ctx-sec-start-wrap").flex_none().w_full().min_w(0).overflow_hidden()
    .child(bar)
    .child(renderSectionHead(view, t, "start", "Project context", budgetReadout, warn, `Added on top by proj · ${budgetTip}`))
    .when(view.ctxOpen.has("start"), (el) => el.child(v_flex().id("t3-ctx-start-rows").pb(4).gap(1)
      .child(div().id("t3-ctx-start-sub").px(28).pb(2).text_size(10).text_color(t.dim).child("Added on top by proj"))
      .children(rowNodes)
      .child(previewRow)));
}

function renderHarnessSection(view, t, profile, activeTarget, liveInfo) {
  const hc = profile?.harnessContext ?? null;
  if (!hc) return null;
  const role = activeHarnessContext(profile, activeTarget);
  const harnessKey = role?.harness || liveInfo?.harness || (activeTarget === "lead" ? profile.lead.harness : profile.workerDefaults.harness);
  const hLabel = harnessDisplayName(harnessKey);
  const title = hLabel ? `Harness context (${hLabel})` : "Harness context";
  const totalBytes = role?.totalBytes ?? 0;
  const totalTok = role?.estimatedTokens ?? 0;
  const readout = formatTokenCount(totalTok, totalBytes);
  const headTip = `Loaded automatically by ${hLabel || "the harness"} · ${formatTokensDetail(totalBytes)}`;
  const activePreviewId = view.browser?.state?.preview?.id ?? "";
  const files = role?.files ?? [];
  const isLead = activeTarget === "lead";

  const fileRows = files.length
    ? files.map((f, i) => {
        const skipped = Boolean(f.skippedReason);
        const clickable = Boolean(f.path);
        const nodeId = clickable ? `harness:file:${f.path}` : "";
        const selected = clickable && activePreviewId === nodeId;
        const tokText = skipped ? "0 tok" : formatTokenCount(f.estimatedTokens, f.bytes);
        const rowTip = skipped
          ? [f.path, `Skipped: ${f.skippedReason}`, f.bytes > 0 ? formatTokensDetail(f.bytes) : ""].filter(Boolean).join(" · ")
          : [f.path, formatTokensDetail(f.bytes)].filter(Boolean).join(" · ");
        return h_flex().id(`t3-ctx-hf-${i}`).h(28).mx(8).pl(20).pr(10).gap(6).flex_none().min_w(0).overflow_hidden().items_center().rounded(7)
          .when(skipped, (el) => el.opacity(0.64))
          .when(selected, (el) => el.bg(alpha(t.foreground, "14")))
          .when(!selected && clickable, (el) => el.cursor_pointer().hover((s) => s.bg(alpha(t.foreground, "08"))))
          .when(selected && clickable, (el) => el.cursor_pointer())
          .when(clickable, (el) => el.role("button").accessibility_label(`Preview ${f.label}`).tooltip(rowTip)
            .on_click((_e, cx) => view.openHarnessFile(f, "file", cx)))
          .when(!clickable && Boolean(rowTip), (el) => el.tooltip(rowTip))
          .child(svg(iconPath("file-text")).size(12).flex_none().text_color(t.dim))
          .child(div().min_w(0).truncate().text_size(12).text_color(skipped ? t.dim : t.foreground).child(f.label))
          .when(Boolean(f.scope), (el) => el.child(div().id(`t3-ctx-hf-scope-${i}`).h(16).px(5).flex().flex_none().items_center().rounded(4)
            .bg(alpha(t.foreground, "0c")).font_family(mono()).text_size(10).text_color(t.dim).child(f.scope)))
          .when(skipped, (el) => el.child(div().id(`t3-ctx-hf-skip-${i}`).h(16).px(5).flex().flex_none().items_center().rounded(4)
            .bg(alpha(WARN, "1e")).font_family(mono()).text_size(10).text_color(WARN).tooltip(f.skippedReason).child("skipped")))
          .child(div().flex_1())
          .child(div().id(`t3-ctx-hf-tok-${i}`).flex_none().font_family(mono()).text_size(10).text_color(t.dim)
            .tooltip(skipped ? `Skipped (${f.skippedReason}) · ${formatTokensDetail(f.bytes)}` : formatTokensDetail(f.bytes))
            .child(tokText));
      })
    : [div().id("t3-ctx-hf-empty").px(28).py(4).text_size(11).text_color(t.dim).child("No auto-loaded instruction files found.")];

  const ext = hc.extensions ?? { globalSettingsPath: "", projectSettingsPath: "", local: [], packages: [] };
  const extOpen = view.ctxOpen.has("harness:ext");
  const extSummary = `${ext.local.length} local · ${ext.packages.length} package${ext.packages.length === 1 ? "" : "s"}`;
  const settingsItems = [
    ext.globalSettingsPath ? { id: "t3-ctx-harness-settings-global", label: "Global settings.json", scope: "global", path: ext.globalSettingsPath } : null,
    ext.projectSettingsPath ? { id: "t3-ctx-harness-settings-project", label: "Project .pi/settings.json", scope: "project", path: ext.projectSettingsPath } : null,
  ].filter(Boolean);
  const extHasAny = settingsItems.length > 0 || ext.local.length > 0 || ext.packages.length > 0;

  const extBlock = v_flex().id("t3-ctx-harness-ext-wrap").flex_none().w_full().min_w(0).overflow_hidden()
    .child(h_flex().id("t3-ctx-harness-ext").h(28).mx(8).pl(16).pr(10).gap(6).flex_none().min_w(0).overflow_hidden().items_center().rounded(7).cursor_pointer()
      .hover((s) => s.bg(alpha(t.foreground, "08")))
      .role("button").accessibility_label(`Extensions & packages (${extSummary})`)
      .on_click((_e, cx) => toggleSection(view, "harness:ext", cx))
      .child(svg(iconPath(extOpen ? "chevron-down" : "chevron-right")).size(12).flex_none().text_color(t.dim))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).child("Extensions & packages"))
      .child(div().id("t3-ctx-harness-ext-right").flex_none().font_family(mono()).text_size(10).text_color(t.dim).child(extSummary)))
    .when(extOpen, (el) => el.child(v_flex().id("t3-ctx-harness-ext-body").pb(4).gap(1).min_w(0).overflow_hidden()
      .children(settingsItems.map((s) => {
        const nodeId = `harness:settings:${s.path}`;
        const selected = activePreviewId === nodeId;
        return h_flex().id(s.id).h(24).mx(8).pl(32).pr(10).gap(6).flex_none().min_w(0).overflow_hidden().items_center().rounded(6).cursor_pointer()
          .when(selected, (b) => b.bg(alpha(t.foreground, "14")))
          .when(!selected, (b) => b.hover((st) => st.bg(alpha(t.foreground, "08"))))
          .role("button").accessibility_label(`Preview ${s.label}`).tooltip(s.path)
          .on_click((_e, cx) => view.openHarnessFile(s, "settings", cx))
          .child(svg(iconPath("settings")).size(11).flex_none().text_color(t.dim))
          .child(div().min_w(0).truncate().text_size(11).text_color(t.foreground).child(s.label))
          .child(div().flex_1())
          .child(div().h(16).px(5).flex().flex_none().items_center().rounded(4)
            .bg(alpha(t.foreground, "0c")).font_family(mono()).text_size(10).text_color(t.dim).child(s.scope));
      }))
      .children(ext.local.map((le, i) => {
        const clickable = Boolean(le.path);
        const nodeId = clickable ? `harness:ext:${le.path}` : "";
        const selected = clickable && activePreviewId === nodeId;
        return h_flex().id(`t3-ctx-harness-ext-local-${i}`).h(24).mx(8).pl(32).pr(10).gap(6).flex_none().min_w(0).overflow_hidden().items_center().rounded(6)
          .when(selected, (b) => b.bg(alpha(t.foreground, "14")))
          .when(!selected && clickable, (b) => b.cursor_pointer().hover((st) => st.bg(alpha(t.foreground, "08"))))
          .when(selected && clickable, (b) => b.cursor_pointer())
          .when(clickable, (b) => b.role("button").accessibility_label(`Preview extension ${le.name}`).tooltip(le.path)
            .on_click((_e, cx) => view.openHarnessFile(le, "ext", cx)))
          .child(svg(iconPath("code-xml")).size(11).flex_none().text_color(t.dim))
          .child(div().min_w(0).truncate().font_family(mono()).text_size(11).text_color(t.foreground).child(le.name))
          .child(div().flex_1())
          .child(div().flex_none().font_family(mono()).text_size(10).text_color(t.dim).child("local"));
      }))
      .children(ext.packages.map((pkg, i) => h_flex().id(`t3-ctx-harness-ext-pkg-${i}`).h(24).mx(8).pl(32).pr(10).gap(6).flex_none().min_w(0).overflow_hidden().items_center().rounded(6)
        .when(!pkg.enabled, (b) => b.opacity(0.64))
        .tooltip(pkg.source || pkg.name)
        .child(div().min_w(0).truncate().font_family(mono()).text_size(11).text_color(pkg.enabled ? t.foreground : t.dim).child(pkg.name))
        .child(div().flex_1())
        .when(pkg.enabled, (b) => b.child(div().flex_none().font_family(mono()).text_size(10).text_color(t.dim).child(`${pkg.extensionCount} ext`)))
        .when(!pkg.enabled, (b) => b.child(div().h(16).px(5).flex().flex_none().items_center().rounded(4)
          .bg(alpha(t.foreground, "0e")).font_family(mono()).text_size(10).text_color(t.dim).child("disabled")))))
      .when(!extHasAny, (b) => b.child(div().px(34).py(4).text_size(11).text_color(t.dim).child("No extensions or packages configured.")))));

  const prompts = hc.prompts ?? [];
  const promptsOpen = view.ctxOpen.has("harness:prompts");
  const promptsSummary = `${prompts.length} template${prompts.length === 1 ? "" : "s"}`;

  const promptsBlock = v_flex().id("t3-ctx-harness-prompts-wrap").flex_none().w_full().min_w(0).overflow_hidden()
    .child(h_flex().id("t3-ctx-harness-prompts").h(28).mx(8).pl(16).pr(10).gap(6).flex_none().min_w(0).overflow_hidden().items_center().rounded(7).cursor_pointer()
      .hover((s) => s.bg(alpha(t.foreground, "08")))
      .role("button").accessibility_label(`Prompt templates (${promptsSummary})`)
      .on_click((_e, cx) => toggleSection(view, "harness:prompts", cx))
      .child(svg(iconPath(promptsOpen ? "chevron-down" : "chevron-right")).size(12).flex_none().text_color(t.dim))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).child("Prompt templates"))
      .child(div().id("t3-ctx-harness-prompts-right").flex_none().font_family(mono()).text_size(10).text_color(t.dim).child(promptsSummary)))
    .when(promptsOpen, (el) => el.child(v_flex().id("t3-ctx-harness-prompts-body").pb(4).gap(1).min_w(0).overflow_hidden()
      .when(prompts.length === 0, (b) => b.child(div().px(34).py(4).text_size(11).text_color(t.dim).child("No prompt templates found.")))
      .children(prompts.map((pr, i) => {
        const displayName = pr.name.startsWith("/") ? pr.name : `/${pr.name}`;
        const clickable = Boolean(pr.path);
        const nodeId = clickable ? `harness:prompt:${pr.path}` : "";
        const selected = clickable && activePreviewId === nodeId;
        const tip = [pr.path, formatTokensDetail(pr.bytes)].filter(Boolean).join(" · ");
        return h_flex().id(`t3-ctx-harness-prompt-${i}`).h(24).mx(8).pl(32).pr(10).gap(6).flex_none().min_w(0).overflow_hidden().items_center().rounded(6)
          .when(selected, (b) => b.bg(alpha(t.foreground, "14")))
          .when(!selected && clickable, (b) => b.cursor_pointer().hover((st) => st.bg(alpha(t.foreground, "08"))))
          .when(selected && clickable, (b) => b.cursor_pointer())
          .when(clickable, (b) => b.role("button").accessibility_label(`Preview prompt ${displayName}`).tooltip(tip)
            .on_click((_e, cx) => view.openHarnessFile(pr, "prompt", cx)))
          .when(!clickable && Boolean(tip), (b) => b.tooltip(tip))
          .child(div().min_w(0).truncate().font_family(mono()).text_size(11).text_color(t.foreground).child(displayName))
          .when(Boolean(pr.scope), (b) => b.child(div().h(16).px(5).flex().flex_none().items_center().rounded(4)
            .bg(alpha(t.foreground, "0c")).font_family(mono()).text_size(10).text_color(t.dim).child(pr.scope)))
          .child(div().flex_1())
          .child(div().flex_none().font_family(mono()).text_size(10).text_color(t.dim).tooltip(formatTokensDetail(pr.bytes)).child(formatTokenCount(pr.estimatedTokens, pr.bytes)));
      }))));

  return v_flex().id("t3-ctx-sec-harness-wrap").flex_none().w_full().min_w(0).overflow_hidden()
    .child(renderSectionHead(view, t, "harness", title, readout, false, headTip))
    .when(view.ctxOpen.has("harness"), (el) => el.child(v_flex().id("t3-ctx-harness-body").pb(4).gap(1).min_w(0).overflow_hidden()
      .child(div().id("t3-ctx-harness-sub").px(28).pb(2).text_size(10).text_color(t.dim).child(`Loaded automatically by ${hLabel || "the harness"}`))
      .children(fileRows)
      .when(!isLead, (b) => b.child(div().id("t3-ctx-harness-worker-note").px(28).pt(2).pb(2).text_size(11).text_color(t.dim)
        .child("Plus AGENTS.md from the spawned worker repo/worktree.")))
      .child(extBlock)
      .child(promptsBlock)));
}

function renderLinksSection(view, t, p) {
  const links = p.files?.links ?? [];
  const activePreviewId = view.browser?.state?.preview?.id ?? "";
  const countText = `${links.length} link${links.length === 1 ? "" : "s"}`;

  const rowNodes = links.length
    ? links.map((l, i) => {
        const nodeId = `link:${l.label || l.abs || l.url || l.name}`;
        const selected = !l.url && activePreviewId === nodeId;
        const sizeText = l.url ? "url" : l.broken ? "broken" : formatTokens(l.bytes);
        const linkTip = l.url
          ? l.url
          : l.broken
            ? `${l.abs || l.rel || l.name} (broken)`
            : `${l.abs || l.rel || l.name} · ${formatTokensDetail(l.bytes)}`;
        return h_flex().id(`t3-ctx-link-${i}`).h(28).mx(8).pl(20).pr(10).gap(8).flex_none().items_center().rounded(7).cursor_pointer()
          .when(selected, (el) => el.bg(alpha(t.foreground, "14")))
          .when(!selected, (el) => el.hover((s) => s.bg(alpha(t.foreground, "08"))))
          .role("button").accessibility_label(`Open ${l.label || l.name}`)
          .tooltip(linkTip)
          .on_click((_e, cx) => {
            if (l.url) view.openValidatedUrl(l.url);
            else view.openContextFile(nodeId, cx);
          })
          .child(svg(iconPath(l.url ? "external-link" : "link")).size(12).flex_none().text_color(t.dim))
          .child(div().min_w(0).truncate().text_size(12).text_color(l.broken ? t.dim : t.foreground).child(l.label || l.name))
          .when(l.load === "inline", (el) => el.child(div().h(16).px(5).flex().flex_none().items_center().rounded(4)
            .font_family(mono()).text_size(10).bg(alpha(OK, "22")).text_color(OK).child("inline")))
          .child(div().flex_1())
          .child(div().flex_none().font_family(mono()).text_size(10).text_color(l.broken ? WARN : t.dim).child(sizeText));
      })
    : [div().px(28).py(4).text_size(11).text_color(t.dim).child("No knowledge links configured.")];

  return v_flex().id("t3-ctx-sec-links-wrap").flex_none().w_full().min_w(0).overflow_hidden()
    .child(renderSectionHead(view, t, "links", "Opened on demand", countText))
    .when(view.ctxOpen.has("links"), (el) => el.child(v_flex().id("t3-ctx-links-rows").pb(4).gap(1).children(rowNodes)));
}

function renderSkillsSection(view, t, profile, activeTarget, liveInfo) {
  if (!profile) {
    return v_flex().id("t3-ctx-sec-skills-wrap").flex_none().w_full().min_w(0).overflow_hidden()
      .child(renderSectionHead(view, t, "skills", "Skills", "unavailable"))
      .when(view.ctxOpen.has("skills"), (el) => el.child(div().id("t3-ctx-skills-unavail").px(24).py(6).text_size(11).text_color(t.dim)
        .child("Update proj for skill and tool visibility.")));
  }

  const activePreviewId = view.browser?.state?.preview?.id ?? "";
  const interactive = !liveInfo;
  const targetKey = activeTarget === "lead" ? "lead" : "worker";
  const resolvedList = liveInfo
    ? liveInfo.resolvedSkills
    : (activeTarget === "lead" ? profile.lead.resolvedSkills : profile.workerDefaults.resolvedSkills);
  const resolvedSet = new Set(resolvedList.map(low));
  const explicitSet = new Set((liveInfo ? liveInfo.explicitSkills : (activeTarget === "lead" ? profile.lead.skills : profile.workerDefaults.skills)).map(low));

  const byCat = new Map();
  for (const cat of profile.categories) byCat.set(cat, []);
  for (const s of profile.skills) {
    if (!byCat.has(s.category)) byCat.set(s.category, []);
    byCat.get(s.category).push(s);
  }

  const catGroups = [...byCat.entries()].map(([cat, list]) => {
    const enabled = list.filter((s) => resolvedSet.has(low(s.name))).length;
    const nonManual = list.filter((s) => !s.manualOnly);
    const nonManualEnabled = nonManual.filter((s) => resolvedSet.has(low(s.name))).length;
    const explicitCount = list.filter((s) => explicitSet.has(low(s.name)) && resolvedSet.has(low(s.name))).length;
    const checkState = enabled === 0
      ? "none"
      : (nonManual.length === 0 ? (enabled === list.length ? "all" : "some") : (nonManualEnabled === nonManual.length ? "all" : "some"));
    return { cat, list, enabled, total: list.length, explicitCount, checkState };
  });

  const renderCategoryBlock = (g, indent = 0) => {
    const openKey = `cat:${g.cat}`;
    const isOpen = view.ctxOpen.has(openKey);
    const ratio = g.total > 0 ? Math.round((g.enabled / g.total) * 100) : 0;
    const byNameOnly = !interactive && g.explicitCount > 0 && g.explicitCount === g.enabled;

    const headerRow = h_flex().id(`t3-ctx-cat-${domKey(g.cat)}`).h(28).mx(8).pl(16 + indent).pr(10).gap(7).flex_none().items_center().rounded(7).cursor_pointer()
      .hover((s) => s.bg(alpha(t.foreground, "08")))
      .on_click((_e, cx) => toggleSection(view, openKey, cx))
      .child(svg(iconPath(isOpen ? "chevron-down" : "chevron-right")).size(12).flex_none().text_color(t.dim))
      .when(interactive, (el) => el.child(renderCheckbox(
        t,
        `t3-ctx-cat-toggle-${domKey(g.cat)}`,
        g.checkState,
        view.ctxSaving,
        (cx) => view.toggleContextCategory(targetKey, g.cat, cx),
        `Toggle category ${g.cat}`,
      )))
      .child(div().min_w(0).truncate().text_size(12).text_color(g.enabled > 0 ? t.foreground : t.dim).child(g.cat))
      .when(byNameOnly, (el) => el.child(div().flex_none().font_family(mono()).text_size(10).text_color(t.accent).child("by name")))
      .child(div().flex_1())
      .child(h_flex().w(28).h(3).flex_none().rounded(2).overflow_hidden().bg(alpha(t.foreground, "12"))
        .when(ratio > 0, (el) => el.child(div().h_full().w(/** @type {`${number}%`} */ (`${ratio}%`)).bg(OK))))
      .child(div().flex_none().font_family(mono()).text_size(10).text_color(t.dim).child(`${g.enabled}/${g.total}`));

    const skillRows = isOpen
      ? v_flex().id(`t3-ctx-cat-skills-${domKey(g.cat)}`).pb(4).gap(1)
          .children(g.list.map((s) => {
            const on = resolvedSet.has(low(s.name));
            const explicit = explicitSet.has(low(s.name)) && on;
            const canOpen = Boolean(s.path);
            const selected = canOpen && activePreviewId === `skill:${s.dirName || s.name}`;
            const openBody = h_flex().id(`t3-ctx-skill-open-${domKey(s.name)}`).flex_1().min_w(0).h_full().px(4).gap(6).items_center().rounded(5)
              .when(selected, (el) => el.bg(alpha(t.foreground, "14")))
              .when(!selected && canOpen, (el) => el.cursor_pointer().hover((st) => st.bg(alpha(t.foreground, "08"))))
              .when(selected && canOpen, (el) => el.cursor_pointer())
              .when(canOpen, (el) => el.role("button").accessibility_label(`Preview ${s.name} SKILL.md`).tooltip(`Preview ${s.path}`)
                .on_click((_e, cx) => view.openSkillFile(s, cx)))
              .child(div().min_w(0).truncate().font_family(mono()).text_size(11).text_color(on ? t.foreground : t.dim).child(s.name))
              .when(s.manualOnly, (el) => el.child(div().h(16).px(5).flex().flex_none().items_center().rounded(4)
                .border(1).border_color(alpha(t.border, "c0")).font_family(mono()).text_size(10).text_color(t.dim).child("manual")))
              .when(s.projectLocal, (el) => el.child(div().h(16).px(5).flex().flex_none().items_center().rounded(4)
                .bg(alpha(t.accent, "1c")).font_family(mono()).text_size(10).text_color(t.accent).child("local")))
              .when(explicit && !interactive, (el) => el.child(div().h(16).px(5).flex().flex_none().items_center().rounded(4)
                .bg(alpha(t.accent, "20")).font_family(mono()).text_size(10).text_color(t.accent).child("--skill")));

            return h_flex().id(`t3-ctx-skill-${domKey(s.name)}`).h(24).mx(8).pl(36 + indent).pr(6).gap(4).flex_none().min_w(0).items_center().rounded(6)
              .when(interactive, (el) => el.child(renderCheckbox(
                t,
                `t3-ctx-skill-toggle-${domKey(s.name)}`,
                on ? "all" : "none",
                view.ctxSaving,
                (cx) => view.toggleContextSkill(targetKey, s.name, cx),
                `Toggle skill ${s.name}`,
              )))
              .when(!interactive, (el) => el.child(div().size(5).mr(2).flex_none().rounded_full().bg(on ? (explicit ? t.accent : OK) : alpha(t.foreground, "20"))))
              .child(openBody);
          }))
      : null;

    return v_flex().flex_none().child(headerRow).when(Boolean(skillRows), (el) => el.child(skillRows));
  };

  let bodyChildren;
  if (interactive) {
    // Keep category order stable while editing so toggling a category OFF never jumps it out from under the pointer.
    bodyChildren = catGroups.map((g) => renderCategoryBlock(g, 0));
  } else {
    const onCats = catGroups.filter((g) => g.enabled > 0);
    const offCats = catGroups.filter((g) => g.enabled === 0);
    bodyChildren = onCats.map((g) => renderCategoryBlock(g, 0));
    if (offCats.length > 0) {
      const offOpen = view.ctxOpen.has("cat:__filtered");
      const offTotal = offCats.reduce((n, g) => n + g.total, 0);
      bodyChildren.push(
        v_flex().flex_none()
          .child(h_flex().id("t3-ctx-cats-filtered").h(28).mx(8).pl(16).pr(10).gap(7).flex_none().items_center().rounded(7).cursor_pointer()
            .hover((s) => s.bg(alpha(t.foreground, "08")))
            .on_click((_e, cx) => toggleSection(view, "cat:__filtered", cx))
            .child(svg(iconPath(offOpen ? "chevron-down" : "chevron-right")).size(12).flex_none().text_color(t.dim))
            .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(`${offCats.length} categories filtered out`))
            .child(div().flex_none().font_family(mono()).text_size(10).text_color(t.dim).child(`0/${offTotal}`)))
          .when(offOpen, (el) => el.children(offCats.map((g) => renderCategoryBlock(g, 14)))),
      );
    }
  }

  return v_flex().id("t3-ctx-sec-skills-wrap").flex_none().w_full().min_w(0).overflow_hidden()
    .child(renderSectionHead(view, t, "skills", "Skills", `${resolvedList.length} of ${profile.skills.length}`))
    .when(view.ctxOpen.has("skills"), (el) => el.child(v_flex().id("t3-ctx-skills-body").pb(6).gap(1)
      .children(bodyChildren)
      .when(Boolean(liveInfo), (b) => b.child(div().px(26).pt(4).text_size(11).text_color(t.dim)
        .child(liveInfo.inferred ? "Resolved from worker defaults (terminal argv unavailable) · read-only" : "Resolved at spawn from terminal argv · read-only")))));
}

function renderToolsSection(view, t, profile, activeTarget, liveInfo) {
  if (!profile) {
    return v_flex().id("t3-ctx-sec-tools-wrap").flex_none().w_full().min_w(0).overflow_hidden()
      .child(renderSectionHead(view, t, "tools", "Tool policy", "unavailable"));
  }

  const activePreviewId = view.browser?.state?.preview?.id ?? "";
  const interactive = !liveInfo;
  const targetKey = activeTarget === "lead" ? "lead" : "worker";
  const effExcluded = liveInfo
    ? liveInfo.effectiveExcludeTools
    : (activeTarget === "lead" ? profile.lead.effectiveExcludeTools : profile.workerDefaults.effectiveExcludeTools);
  const excludedSet = new Set(effExcluded.map(low));
  const knownByPat = new Map((profile.knownTools ?? []).map((k) => [low(k.pattern), k]));
  const patterns = allToolPatterns(profile, liveInfo ? liveInfo.effectiveExcludeTools : []);
  const readout = effExcluded.length ? `${effExcluded.length} excluded` : "nothing excluded";

  const rows = patterns.map((pat) => {
    const excluded = excludedSet.has(low(pat));
    const badgeColor = excluded ? OVER : OK;
    const selected = activePreviewId === `tool:${low(pat)}`;
    const meta = knownByPat.get(low(pat)) ?? null;

    const openBody = h_flex().id(`t3-ctx-tool-open-${domKey(pat)}`).flex_1().min_w(0).h_full().px(4).gap(6).items_center().rounded(5)
      .cursor_pointer()
      .when(selected, (el) => el.bg(alpha(t.foreground, "14")))
      .when(!selected, (el) => el.hover((s) => s.bg(alpha(t.foreground, "08"))))
      .role("button").accessibility_label(`Inspect tool policy ${pat}`)
      .tooltip(meta?.summary || `Inspect tool pattern ${pat}`)
      .on_click((_e, cx) => view.openToolInfo(pat, cx))
      .child(div().min_w(0).truncate().font_family(mono()).text_size(11).text_color(excluded ? t.dim : t.foreground).child(pat));

    const pill = h_flex().id(`t3-ctx-tool-pill-${domKey(pat)}`).h(18).px(6).flex_none().items_center().rounded(4)
      .font_family(mono()).text_size(10).font_semibold()
      .bg(alpha(badgeColor, "20")).text_color(badgeColor)
      .when(view.ctxSaving && interactive, (el) => el.opacity(0.5))
      .when(interactive && !view.ctxSaving, (el) => el
        .cursor_pointer()
        .hover((s) => s.bg(alpha(badgeColor, "36")))
        .role("button").accessibility_label(`Toggle ${pat}: ${excluded ? "excluded" : "allowed"}`)
        .tooltip(excluded ? `Allow ${pat}` : `Exclude ${pat}`)
        .on_mouse_down("left", stopDown)
        .on_click((_e, cx) => { cx.stop_propagation(); view.toggleContextTool(targetKey, pat, cx); }))
      .child(excluded ? "excluded" : "allowed");

    return h_flex().id(`t3-ctx-tool-${domKey(pat)}`).h(26).mx(8).pl(16).pr(10).gap(6).flex_none().min_w(0).items_center().rounded(6)
      .child(openBody)
      .child(pill);
  });

  return v_flex().id("t3-ctx-sec-tools-wrap").flex_none().w_full().min_w(0).overflow_hidden()
    .child(renderSectionHead(view, t, "tools", "Tool policy", readout))
    .when(view.ctxOpen.has("tools"), (el) => el.child(v_flex().id("t3-ctx-tools-body").pb(6).gap(1)
      .children(rows)
      .when(Boolean(liveInfo), (b) => b.child(div().px(26).pt(4).text_size(11).text_color(t.dim).child("Resolved at spawn · read-only")))));
}

function renderMcpSection(view, t, profile, activeTarget, liveInfo) {
  if (!profile) {
    return v_flex().id("t3-ctx-sec-mcps-wrap").flex_none().w_full().min_w(0).overflow_hidden()
      .child(renderSectionHead(view, t, "mcps", "MCP servers", "unavailable"));
  }

  const activePreviewId = view.browser?.state?.preview?.id ?? "";
  const interactive = !liveInfo;
  const targetKey = activeTarget === "lead" ? "lead" : "worker";
  const servers = profile.mcpServers ?? [];
  const resolved = liveInfo
    ? (liveInfo.resolvedMcps ?? [])
    : (activeTarget === "lead" ? profile.lead.resolvedMcps : profile.workerDefaults.resolvedMcps);
  const noMcp = liveInfo
    ? Boolean(liveInfo.noMcp)
    : (activeTarget === "lead" ? profile.lead.noMcp : profile.workerDefaults.noMcp);
  const resolvedSet = new Set(resolved.map(low));
  const readout = servers.length === 0
    ? "0 configured"
    : `${resolved.length} of ${servers.length}${noMcp ? " · off" : ""}`;

  const rows = servers.length
    ? servers.map((srv) => {
        const enabled = resolvedSet.has(low(srv.name));
        const selected = activePreviewId === `mcp:${low(srv.name)}`;
        const tipText = srv.description || [srv.transport, srv.target || srv.toolPattern].filter(Boolean).join(" · ");

        const openBody = h_flex().id(`t3-ctx-mcp-open-${domKey(srv.name)}`).flex_1().min_w(0).h_full().px(4).gap(6).items_center().rounded(5)
          .cursor_pointer()
          .when(selected, (el) => el.bg(alpha(t.foreground, "14")))
          .when(!selected, (el) => el.hover((s) => s.bg(alpha(t.foreground, "08"))))
          .role("button").accessibility_label(`Inspect MCP server ${srv.name}`)
          .tooltip(tipText)
          .on_click((_e, cx) => view.openMcpInfo(srv.name, cx))
          .child(div().min_w(0).truncate().font_family(mono()).text_size(11).text_color(enabled ? t.foreground : t.dim).child(srv.name));

        const pill = h_flex().id(`t3-ctx-mcp-pill-${domKey(srv.name)}`).h(18).px(6).flex_none().items_center().rounded(4)
          .font_family(mono()).text_size(10).font_semibold()
          .when(enabled, (el) => el.bg(alpha(OK, "20")).text_color(OK))
          .when(!enabled, (el) => el.bg(alpha(t.foreground, "0e")).text_color(t.dim))
          .when(view.ctxSaving && interactive, (el) => el.opacity(0.5))
          .when(interactive && !view.ctxSaving, (el) => el
            .cursor_pointer()
            .hover((s) => enabled
              ? s.bg(alpha(OK, "36"))
              : s.bg(alpha(t.foreground, "1c")).text_color(t.foreground))
            .role("button").accessibility_label(`Toggle ${srv.name}: ${enabled ? "enabled" : "disabled"}`)
            .tooltip(enabled ? `Disable ${srv.name}` : `Enable ${srv.name}`)
            .on_mouse_down("left", stopDown)
            .on_click((_e, cx) => { cx.stop_propagation(); view.toggleContextMcp(targetKey, srv.name, cx); }))
          .child(enabled ? "enabled" : "disabled");

        return h_flex().id(`t3-ctx-mcp-${domKey(srv.name)}`).h(26).mx(8).pl(16).pr(10).gap(6).flex_none().min_w(0).items_center().rounded(6)
          .child(openBody)
          .child(pill);
      })
    : [div().id("t3-ctx-mcps-empty").px(24).py(6).text_size(11).text_color(t.dim).child("No MCP servers configured in ~/.pi/agent/mcp.json")];

  return v_flex().id("t3-ctx-sec-mcps-wrap").flex_none().w_full().min_w(0).overflow_hidden()
    .child(renderSectionHead(view, t, "mcps", "MCP servers", readout))
    .when(view.ctxOpen.has("mcps"), (el) => el.child(v_flex().id("t3-ctx-mcps-body").pb(6).gap(1)
      .children(rows)
      .when(Boolean(liveInfo), (b) => b.child(div().px(26).pt(4).text_size(11).text_color(t.dim)
        .child(liveInfo.inferred ? "Resolved from worker defaults (terminal argv unavailable) · read-only" : "Resolved at spawn · read-only")))));
}

function resolveContextTarget(view, p, profile, liveTerms) {
  const lead = resolveLead(p, view.room, liveTerms);
  const liveWorkers = liveWorkerTargets(liveTerms, p.slug, lead?.terminal || p.lead?.terminal || "", view.room?.agents ?? []);
  let activeTarget = view.ctxTarget || "lead";
  let liveInfo = null;
  if (activeTarget.startsWith("live:")) {
    const addr = activeTarget.slice(5);
    const hit = liveWorkers.find((w) => w.address === addr);
    if (hit) liveInfo = parseWorkerArgv(hit.term, profile, hit.agent);
    else activeTarget = "lead";
  }
  return { activeTarget, liveWorkers, liveInfo, isLead: activeTarget === "lead" };
}

/** Read-only preview card rendered inside the FileBrowser preview pane when inspecting a Tool policy pattern. */
export function renderToolInfoPreview(view, node, preview, t, liveTerms, _cx) {
  const p = view.project;
  const profile = normalizeContextProfile(p?.contextProfile);
  const baseInfo = node?.data?.toolInfo ?? null;
  const pat = baseInfo?.pattern || node?.name || "";
  let info = baseInfo;
  if (p && profile && pat) {
    const { activeTarget, liveInfo } = resolveContextTarget(view, p, profile, liveTerms);
    const effExcluded = liveInfo
      ? liveInfo.effectiveExcludeTools
      : (activeTarget === "lead" ? profile.lead.effectiveExcludeTools : profile.workerDefaults.effectiveExcludeTools);
    const excluded = effExcluded.some((x) => low(x) === low(pat));
    info = resolveToolInfo(pat, profile, {
      target: activeTarget === "lead" ? "lead" : "worker",
      excluded,
      liveInfo,
    });
  }
  if (!info) return null;

  const badgeColor = info.excluded ? OVER : OK;
  const sectionLabel = (text) => div().text_size(11).font_medium().text_color(t.dim).child(text);
  const prose = (id, text) => div().id(id).text_size(13).line_height("20px").text_color(alpha(t.foreground, "de")).child(text);

  const header = h_flex().id("t3-ctx-tool-pv-head").flex_none().h(34).px(8).gap(4).items_center()
    .border_b(1).border_color(t.border)
    .child(h_flex().id("t3-ctx-tool-pv-back").h(24).px(6).gap(4).flex_none().items_center().rounded(5)
      .bg(alpha(t.foreground, "0a")).text_size(11).font_medium().text_color(t.foreground).cursor_pointer()
      .role("button").accessibility_label("Close preview").tooltip("Close preview (esc)")
      .hover((s) => s.bg(alpha(t.foreground, "14")))
      .on_click((_e, c) => { c.stop_propagation(); view.browser.closePreview(c); })
      .child(svg(iconPath("arrow-left")).size(12).flex_none().text_color(t.muted))
      .child(div().child("Back")))
    .child(div().id("t3-ctx-tool-pv-name").flex_1().min_w(0).px(4).truncate().font_family(mono()).text_size(12).font_medium().text_color(t.foreground).child(info.pattern))
    .child(h_flex().id("t3-ctx-tool-pv-expand").size(24).flex_none().items_center().justify_center().rounded(5)
      .cursor_pointer().role("button")
      .accessibility_label(preview?.expanded ? "Split view" : "Expand preview")
      .tooltip(preview?.expanded ? "Split view (f)" : "Expand preview (f)")
      .hover((s) => s.bg(alpha(t.foreground, "10")))
      .on_click((_e, c) => { c.stop_propagation(); view.browser.setExpanded(!preview?.expanded, c); })
      .child(svg(iconPath(preview?.expanded ? "minimize-2" : "maximize-2")).size(12).flex_none().text_color(t.muted)));

  const body = div().id("t3-ctx-tool-pv-body").flex_1().min_h(0).w_full().overflow_y_scrollbar()
    .child(v_flex().w_full().max_w(640).px(20).py(18).gap(14)
      .child(v_flex().gap(8)
        .child(div().id("t3-ctx-tool-pv-pattern").font_family(mono()).text_size(16).font_semibold().text_color(t.foreground).child(info.pattern))
        .child(h_flex().items_center().gap(6).flex_wrap()
          .child(div().id("t3-ctx-tool-pv-status").h(20).px(7).flex().flex_none().items_center().rounded(4)
            .font_family(mono()).text_size(11).font_semibold()
            .bg(alpha(badgeColor, "20")).text_color(badgeColor)
            .child(info.status))
          .child(div().id("t3-ctx-tool-pv-target").h(20).px(7).flex().flex_none().items_center().rounded(4)
            .bg(alpha(t.foreground, "0e")).text_size(11).text_color(t.muted)
            .child(info.targetLabel))
          .when(!info.known, (el) => el.child(div().id("t3-ctx-tool-pv-custom").h(20).px(7).flex().flex_none().items_center().rounded(4)
            .bg(alpha(PURPLE, "22")).font_family(mono()).text_size(10).text_color(alpha(t.foreground, "c8"))
            .child("custom pattern")))))
      .child(v_flex().gap(4)
        .child(sectionLabel("What it controls"))
        .child(prose("t3-ctx-tool-pv-summary", info.summary || info.fallbackSummary)))
      .when(Boolean(info.workerDefaultReason), (el) => el.child(v_flex().gap(4)
        .child(sectionLabel("Why workers exclude it by default"))
        .child(prose("t3-ctx-tool-pv-reason", info.workerDefaultReason))))
      .when(info.envFlags.length > 0, (el) => el.child(v_flex().id("t3-ctx-tool-pv-env").gap(6)
        .child(sectionLabel("Environment flags when excluded"))
        .child(h_flex().flex_wrap().gap(6)
          .children(info.envFlags.map((flag, i) => div().id(`t3-ctx-tool-pv-env-${i}`).h(22).px(8).flex().flex_none().items_center().rounded(5)
            .border(1).border_color(alpha(t.border, "c0")).bg(alpha(t.foreground, "08"))
            .font_family(mono()).text_size(11).text_color(t.foreground).child(flag))))))
      .child(v_flex().gap(4)
        .child(sectionLabel("Controlled by"))
        .child(div().id("t3-ctx-tool-pv-field").font_family(mono()).text_size(11).text_color(t.muted).child(info.controllingField))));

  return v_flex().id("t3-ctx-tool-pv").size_full().min_h(0).bg(t.background)
    .on_mouse_down("left", (_e, c) => { view.browser?.listFocus?.focus(); c.stop_propagation(); })
    .child(header)
    .child(body);
}

/** Read-only preview card rendered inside the FileBrowser preview pane when inspecting an MCP server. */
export function renderMcpInfoPreview(view, node, preview, t, liveTerms, _cx) {
  const p = view.project;
  const profile = normalizeContextProfile(p?.contextProfile);
  const baseInfo = node?.data?.mcpInfo ?? null;
  const name = baseInfo?.name || node?.name || "";
  let info = baseInfo;
  if (p && profile && name) {
    const { activeTarget, liveInfo } = resolveContextTarget(view, p, profile, liveTerms);
    const resolved = liveInfo
      ? (liveInfo.resolvedMcps ?? [])
      : (activeTarget === "lead" ? profile.lead.resolvedMcps : profile.workerDefaults.resolvedMcps);
    const noMcp = liveInfo
      ? Boolean(liveInfo.noMcp)
      : (activeTarget === "lead" ? profile.lead.noMcp : profile.workerDefaults.noMcp);
    const enabled = resolved.some((x) => low(x) === low(name));
    info = resolveMcpInfo(name, profile, {
      target: activeTarget === "lead" ? "lead" : "worker",
      enabled,
      noMcp,
      liveInfo,
      homeDir: home(),
      projectDir: p.dir || "",
    });
  }
  if (!info) return null;

  const sectionLabel = (text) => div().text_size(11).font_medium().text_color(t.dim).child(text);
  const prose = (id, text) => div().id(id).text_size(13).line_height("20px").text_color(alpha(t.foreground, "de")).child(text);

  const header = h_flex().id("t3-ctx-mcp-pv-head").flex_none().h(34).px(8).gap(4).items_center()
    .border_b(1).border_color(t.border)
    .child(h_flex().id("t3-ctx-mcp-pv-back").h(24).px(6).gap(4).flex_none().items_center().rounded(5)
      .bg(alpha(t.foreground, "0a")).text_size(11).font_medium().text_color(t.foreground).cursor_pointer()
      .role("button").accessibility_label("Close preview").tooltip("Close preview (esc)")
      .hover((s) => s.bg(alpha(t.foreground, "14")))
      .on_click((_e, c) => { c.stop_propagation(); view.browser.closePreview(c); })
      .child(svg(iconPath("arrow-left")).size(12).flex_none().text_color(t.muted))
      .child(div().child("Back")))
    .child(div().id("t3-ctx-mcp-pv-name").flex_1().min_w(0).px(4).truncate().font_family(mono()).text_size(12).font_medium().text_color(t.foreground).child(info.name))
    .child(h_flex().id("t3-ctx-mcp-pv-expand").size(24).flex_none().items_center().justify_center().rounded(5)
      .cursor_pointer().role("button")
      .accessibility_label(preview?.expanded ? "Split view" : "Expand preview")
      .tooltip(preview?.expanded ? "Split view (f)" : "Expand preview (f)")
      .hover((s) => s.bg(alpha(t.foreground, "10")))
      .on_click((_e, c) => { c.stop_propagation(); view.browser.setExpanded(!preview?.expanded, c); })
      .child(svg(iconPath(preview?.expanded ? "minimize-2" : "maximize-2")).size(12).flex_none().text_color(t.muted)));

  const body = div().id("t3-ctx-mcp-pv-body").flex_1().min_h(0).w_full().overflow_y_scrollbar()
    .child(v_flex().w_full().max_w(640).px(20).py(18).gap(14)
      .child(v_flex().gap(8)
        .child(div().id("t3-ctx-mcp-pv-server").font_family(mono()).text_size(16).font_semibold().text_color(t.foreground).child(info.name))
        .child(h_flex().items_center().gap(6).flex_wrap()
          .child(div().id("t3-ctx-mcp-pv-status").h(20).px(7).flex().flex_none().items_center().rounded(4)
            .font_family(mono()).text_size(11).font_semibold()
            .when(info.enabled, (el) => el.bg(alpha(OK, "20")).text_color(OK))
            .when(!info.enabled, (el) => el.bg(alpha(t.foreground, "0e")).text_color(t.dim))
            .child(info.status))
          .child(div().id("t3-ctx-mcp-pv-target").h(20).px(7).flex().flex_none().items_center().rounded(4)
            .bg(alpha(t.foreground, "0e")).text_size(11).text_color(t.muted)
            .child(info.targetLabel))
          .when(info.noMcp, (el) => el.child(div().id("t3-ctx-mcp-pv-nomcp").h(20).px(7).flex().flex_none().items_center().rounded(4)
            .bg(alpha(WARN, "20")).font_family(mono()).text_size(10).text_color(WARN)
            .child("--no-mcp")))))
      .when(info.noMcp, (el) => el.child(div().id("t3-ctx-mcp-pv-nomcp-note").text_size(12).line_height("18px").text_color(t.dim)
        .child("All MCP servers are off for this target (--no-mcp), so Pi opens zero MCP connections.")))
      .when(Boolean(info.description), (el) => el.child(v_flex().gap(4)
        .child(sectionLabel("Description"))
        .child(prose("t3-ctx-mcp-pv-desc", info.description))))
      .when(Boolean(info.transport || info.target), (el) => el.child(v_flex().gap(6)
        .child(sectionLabel("Transport"))
        .child(h_flex().items_center().gap(8).flex_wrap()
          .when(Boolean(info.transport), (b) => b.child(div().id("t3-ctx-mcp-pv-transport").h(20).px(7).flex().flex_none().items_center().rounded(4)
            .border(1).border_color(alpha(t.border, "c0")).bg(alpha(t.foreground, "08"))
            .font_family(mono()).text_size(11).text_color(t.foreground).child(info.transport)))
          .when(Boolean(info.target), (b) => b.child(div().id("t3-ctx-mcp-pv-endpoint").min_w(0).font_family(mono()).text_size(12).text_color(alpha(t.foreground, "de")).child(info.target))))))
      .child(v_flex().gap(6)
        .child(sectionLabel("Tool namespace"))
        .child(h_flex().items_center().gap(8).flex_wrap()
          .child(div().id("t3-ctx-mcp-pv-pattern").h(22).px(8).flex().flex_none().items_center().rounded(5)
            .border(1).border_color(alpha(t.border, "c0")).bg(alpha(t.foreground, "08"))
            .font_family(mono()).text_size(11).text_color(t.foreground).child(info.toolPattern))
          .when(Boolean(info.exposure), (b) => b.child(div().id("t3-ctx-mcp-pv-exposure").h(20).px(7).flex().flex_none().items_center().rounded(4)
            .bg(alpha(PURPLE, "22")).font_family(mono()).text_size(10).text_color(alpha(t.foreground, "c8"))
            .child(info.exposure)))))
      .when(Boolean(info.source || info.displaySourcePath), (el) => el.child(v_flex().gap(6)
        .child(sectionLabel("Source"))
        .child(h_flex().items_center().gap(8).flex_wrap()
          .when(Boolean(info.source), (b) => b.child(div().id("t3-ctx-mcp-pv-source").h(20).px(7).flex().flex_none().items_center().rounded(4)
            .bg(alpha(t.foreground, "0e")).font_family(mono()).text_size(10).text_color(t.muted).child(info.source)))
          .when(Boolean(info.displaySourcePath), (b) => b.child(div().id("t3-ctx-mcp-pv-source-path").min_w(0).font_family(mono()).text_size(11).text_color(t.muted)
            .when(Boolean(info.sourcePath), (x) => x.tooltip(info.sourcePath))
            .child(info.displaySourcePath))))))
      .child(v_flex().gap(4)
        .child(sectionLabel("Controlled by"))
        .child(div().id("t3-ctx-mcp-pv-field").font_family(mono()).text_size(11).text_color(t.muted).child(info.controllingField))));

  return v_flex().id("t3-ctx-mcp-pv").size_full().min_h(0).bg(t.background)
    .on_mouse_down("left", (_e, c) => { view.browser?.listFocus?.focus(); c.stop_propagation(); })
    .child(header)
    .child(body);
}

function renderFilesSection(view, t, p) {
  const artCount = p.files?.artifacts?.length ?? 0;
  const readout = `${artCount} artifact${artCount === 1 ? "" : "s"}`;
  const open = view.ctxOpen.has("files");
  const rows = view.browser?.rows ?? [];
  const selNode = view.browser?.selectedNode?.() ?? null;
  const selFile = selNode && selNode.kind !== "folder" ? selNode : null;
  const limit = view.ctxFilesLimit || 100;
  const shownRows = rows.slice(0, limit);
  const remaining = Math.max(0, rows.length - shownRows.length);

  // Render tree rows inline inside the single Context rail scroll container (never nesting fb-view's scrollList, whose wheel handler stops propagation and traps outer scrolling).
  const treeContent = rows.length && view.browser?.renderRow
    ? v_flex().id("t3-ctx-files-rows").w_full().min_w(0)
        .children(shownRows.map((row, i) => view.browser.renderRow(t, row, i)))
        .when(remaining > 0, (el) => el.child(h_flex().id("t3-ctx-files-more").h(26).mx(8).mt(2).px(10).items_center().justify_center().rounded(6)
          .cursor_pointer().text_size(11).font_medium().text_color(t.accent)
          .hover((s) => s.bg(alpha(t.foreground, "08")))
          .role("button").accessibility_label(`Show more files (${remaining} remaining)`)
          .on_click((_e, cx) => { view.ctxFilesLimit = limit + 100; cx.notify(); })
          .child(`Show more (${remaining} remaining)`)))
    : view.browser?.renderEmpty
      ? div().h(96).w_full().child(view.browser.renderEmpty(t))
      : div().px(16).py(8).text_size(12).text_color(t.dim).child("No files");

  return v_flex().id("t3-ctx-sec-files-wrap").flex_none().w_full().min_w(0).overflow_hidden()
    .child(div().h(1).mx(14).my(6).bg(alpha(t.border, "90")))
    .child(renderSectionHead(view, t, "files", "Project files", readout))
    .when(open, (el) => el.child(v_flex().id("t3-ctx-files-body").flex_none().w_full().min_w(0).pb(8)
      .when(Boolean(view.browser?.renderFilterBar), (b) => b.child(view.browser.renderFilterBar(t)))
      .child(v_flex().id("t3-ctx-files-tree").flex_none().w_full().min_w(0).py(4).child(treeContent))
      .when(Boolean(selFile && view.browser?.renderActionBar), (b) => b.child(view.browser.renderActionBar(t, selFile)))));
}

export function renderContextTab(view, t, p, liveTerms, cx) {
  const profile = normalizeContextProfile(p.contextProfile);
  const { activeTarget, liveWorkers, liveInfo, isLead } = resolveContextTarget(view, p, profile, liveTerms);

  const preview = view.browser?.state?.preview ?? null;
  const pNode = preview ? view.browser?.previewNode?.() : null;
  const wide = view.width >= CONTEXT_SPLIT_WIDTH;

  if (preview && pNode && preview.expanded && view.browser?.renderPreviewPane) {
    return v_flex().id("t3-project-context-body").flex_1().min_h(0).min_w(0).w_full().overflow_hidden()
      .child(view.browser.renderPreviewPane(t, pNode, preview, cx));
  }

  if (!wide && preview && pNode && view.browser?.renderPreviewPane) {
    return v_flex().id("t3-project-context-body").flex_1().min_h(0).min_w(0).w_full().overflow_hidden()
      .child(view.browser.renderPreviewPane(t, pNode, preview, cx));
  }

  const banner = renderApplyBanner(view, t, p, liveTerms);
  const harnessSection = renderHarnessSection(view, t, profile, activeTarget, liveInfo);
  const railContent = v_flex().id("t3-ctx-rail-content").w_full().min_w(0)
    .child(renderTargetBar(view, t, activeTarget, liveWorkers))
    .when(Boolean(banner), (el) => el.child(banner))
    .child(renderRoleMeta(view, t, profile, activeTarget, liveInfo))
    .child(renderStartupSection(view, t, p, isLead))
    .when(Boolean(harnessSection), (el) => el.child(harnessSection))
    .child(renderLinksSection(view, t, p))
    .child(renderSkillsSection(view, t, profile, activeTarget, liveInfo))
    .child(renderToolsSection(view, t, profile, activeTarget, liveInfo))
    .child(renderMcpSection(view, t, profile, activeTarget, liveInfo))
    .child(renderFilesSection(view, t, p))
    .child(div().flex_none().h(14));

  if (!wide) {
    return div().id("t3-project-context-body").flex_1().min_h(0).min_w(0).w_full().overflow_y_scrollbar()
      .child(railContent);
  }

  const railW = Math.round(Math.min(400, Math.max(280, Math.min(view.width * 0.38, view.width - 280))));
  const previewPane = preview && pNode && view.browser?.renderPreviewPane
    ? view.browser.renderPreviewPane(t, pNode, preview, cx)
    : v_flex().id("t3-ctx-preview-empty").size_full().items_center().justify_center().gap(8).px(24).text_center()
        .child(svg(iconPath("file-text")).size(20).text_color(t.dim))
        .child(div().text_size(12).text_color(t.dim).child("Select a doc, harness file, link, skill, tool, MCP server or project file to preview."));

  return h_flex().id("t3-project-context-body").flex_1().min_h(0).min_w(0).w_full().overflow_hidden()
    .child(h_flex().id("t3-ctx-split").size_full().min_h(0).min_w(0).items_stretch().overflow_hidden()
      .child(v_flex().id("t3-ctx-rail-wrap").w(railW).flex_none().h_full().min_h(0).min_w(0).overflow_hidden()
        .child(div().id("t3-ctx-rail").flex_1().min_h(0).min_w(0).w_full().overflow_y_scrollbar()
          .child(railContent)))
      .child(view.canvas(t, "t3-ctx-preview-pane").child(previewPane)));
}
