// The Crew tab: the project's crew on a rail, and beside it the picked one's state, actions, runs, memory and instructions.
// Narrow, the rail comes first and a picked one takes its place, with a way back.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, settings } from "herdr";
import { button } from "./button.js";
import { alpha } from "./color.js";
import { dot, sectionLabel } from "./parts.js";
import { relAge } from "./model.js";
import { codeSource, markdownProse } from "./prose.js";
import { STATUS_COLOR, openAgentInspector } from "./inspector.js";
import { ageText, crewBadges, cycle, pill, resultPill, toggleSwitch, TONE } from "./crew-view.js";
import { newCrewForm, scheduleForm } from "./crew-form.js";
import { pressLink } from "./press-tab.js";
import { tipped } from "./tipped.js";
import { crewAvailableTemplates, crewCanSync, crewClock, crewGroups, crewIsScheduled, crewMemoryText, crewPicked, crewRunsOf, crewScheduleOn, crewScheduleText, isAgentLive, scheduleTip, untilText } from "./room-model.js";
import { formatSchedule } from "./schedule.js";

const MOD = "mods/t3-project";
const RUNS = 6;
const mono = () => /** @type {string} */ (settings().font_family);
const toneOf = (t, tone) => TONE[tone] ?? t.dim;

function clockPill(view, t, id, c) {
  const clock = crewClock(c);
  return clock && tipped(view, t, id, clock.tip, pill(id, clock.text, toneOf(t, clock.tone)));
}

const writesPill = (view, t, id, writes) => tipped(view, t, id, writes === "none" ? "It may not change files" : "It works on a branch of its own and never pushes",
  pill(id, writes === "none" ? "read-only" : writes, writes === "none" ? t.dim : TONE.info));

function addTemplate(view, t, tpl, size) {
  const id = `t3-crew-tpl-add-${tpl.id}`, busy = view.busy.has(`crew-add:${tpl.id}`);
  return tipped(view, t, id, crewIsScheduled(tpl) ? "Add to this project's crew, with its schedule off" : "Add to this project's crew", button(t, id, {
    text: busy ? "Adding…" : "Add", icon: `${MOD}/icons/${busy ? "loader-circle" : "plus"}.svg`, label: `Add ${tpl.title}`, size, variant: "outline", surface: "card",
    disabled: busy, act: (cx) => view.addCrewTemplate(tpl, cx),
  }));
}
function addError(view, tpl) {
  const err = view.rowError[`crew-add:${tpl.id}`];
  return err && div().id(`t3-crew-tpl-err-${tpl.id}`).min_w(0).text_size(11).text_color(TONE.bad).child(err);
}
const templateCadence = (tpl) => formatSchedule(tpl.schedule) || (crewIsScheduled(tpl) ? "scheduled" : "on demand");

// Not rowShell: it has no page to open, so it doesn't light as the crew's rows do.
function templateRow(view, t, tpl) {
  const id = `t3-crew-tpl-${tpl.id}`, err = addError(view, tpl);
  return v_flex().id(id).flex_none().mx(8).px(10).py(6).gap(3)
    .child(h_flex().gap(8).min_w(0).items_center()
      .child(tipped(view, t, `${id}-about`, tpl.summary, v_flex().flex_1().min_w(0).gap(3)
        .child(div().min_w(0).truncate().text_size(13).font_medium().child(tpl.title))
        .child(h_flex().gap(4).min_w(0).items_center().text_size(11).text_color(t.dim)
          .when(crewIsScheduled(tpl), (el) => el.child(cycle(t.dim, 11)))
          .child(div().id(`${id}-line`).min_w(0).truncate().child(`${templateCadence(tpl)} · ${tpl.writes === "none" ? "read-only" : tpl.writes}`))), { grow: true }))
      .child(addTemplate(view, t, tpl, "micro")))
    .when(Boolean(err), (el) => el.child(err));
}

function templateCard(view, t, tpl) {
  const id = `t3-crew-tpl-${tpl.id}`, err = addError(view, tpl);
  return v_flex().id(id).flex_none().min_w(0).gap(6).px(12).py(10).rounded(8).bg(alpha(t.foreground, "08"))
    .child(h_flex().gap(8).min_w(0).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(13).font_medium().child(tpl.title))
      .child(addTemplate(view, t, tpl, "xs")))
    .when(Boolean(tpl.summary), (el) => el.child(div().id(`${id}-summary`).min_w(0).text_size(12).line_height("17px").text_color(t.muted).child(tpl.summary)))
    .child(h_flex().gap(6).min_w(0).flex_wrap().items_center()
      .child(tipped(view, t, `${id}-cadence`, scheduleTip(tpl.schedule), pill(`${id}-cadence`, `${crewIsScheduled(tpl) ? "⟳ " : ""}${templateCadence(tpl)}`, t.dim)))
      .child(writesPill(view, t, `${id}-writes`, tpl.writes)))
    .when(Boolean(err), (el) => el.child(err));
}

const starterPicker = (view, t, available) => div().id("t3-crew-empty-scroll").size_full().overflow_y_scrollbar()
  .child(v_flex().id("t3-crew-empty-templates").w_full().max_w(640).mx_auto().px(16).pt(20).pb(28).gap(8)
    .child(v_flex().gap(2).pb(4)
      .child(div().text_size(13).font_medium().child("No crew yet"))
      .child(div().text_size(12).text_color(t.dim).child("Add a predefined role to start with.")))
    .children(available.map((tpl) => templateCard(view, t, tpl))));

const newButton = (view, t) => h_flex().flex_none().px(8).pt(8).child(button(t, "t3-crew-new-open", { text: "New recurring agent", icon: `${MOD}/icons/plus.svg`, size: "compact", variant: "outline", surface: "card", on: Boolean(view.crewForm), act: (cx) => view.openCrewForm(cx) }).w_full());

function railRow(view, t, c, picked) {
  const id = `t3-crew-row-${c.id}`, scheduled = crewIsScheduled(c), next = c.paused || c.clockworkState !== "enabled" ? "" : untilText(c.nextRunAt);
  const clock = clockPill(view, t, `${id}-clock`, c), result = c.lastRun && resultPill(view, t, `${id}-result`, c.lastRun, { last: true });
  const line = scheduled ? [formatSchedule(c.schedule) || "scheduled", next && `next ${next}`] : [c.lastRun ? ageText(c.lastRun.at) : "never run", c.lastRun?.target];
  return view.rowShell(t, id, picked).gap(3).cursor_pointer()
    .role("button").accessibility_label(`${c.title}${c.running ? `, ${c.running} running` : ""}`)
    .on_click((_e, cx) => view.pickCrew(c.id, cx))
    .child(h_flex().h(20).gap(8).min_w(0).items_center()
      .child(tipped(view, t, `${id}-dot`, c.running ? `${c.running} running` : "Not running",
        dot(c.running > 0 ? TONE.info : t.dim, { hollow: !c.running })))
      .child(div().flex_1().min_w(0).truncate().text_size(13).font_medium().child(c.title))
      .when(Boolean(clock), (el) => el.child(clock))
      .when(!scheduled && Boolean(result), (el) => el.child(result)))
    .child(h_flex().pl(14).gap(4).min_w(0).items_center().text_size(11).text_color(t.dim)
      .when(scheduled, (el) => el.child(cycle(t.dim, 11)))
      .child(tipped(view, t, `${id}-line`, scheduleTip(c.schedule), div().min_w(0).truncate().child(line.filter(Boolean).join(" · ")), { shrink: true })));
}

// `side` wraps under the title where both don't fit.
const section = (id, head, body, side = null) => v_flex().id(id).w_full().min_w(0).gap(6)
  .child(h_flex().min_h(24).gap_x(8).gap_y(2).flex_wrap().items_center().child(head).when(Boolean(side), (el) => el.child(side.ml_auto())))
  .when(Boolean(body), (el) => el.child(body));
const heading = sectionLabel;
function foldHeading(view, t, key, title, what) {
  const open = view.crewOpen.has(key), id = `t3-crew-fold-${key}`;
  return tipped(view, t, id, `${open ? "Hide" : "Show"} ${what}`, h_flex().h(24).gap(4).flex_none().items_center().cursor_pointer().text_size(11).font_medium().text_color(t.dim).hover((s) => s.text_color(t.foreground))
    .role("button").accessibility_label(title)
    .on_click((_e, cx) => { if (open) view.crewOpen.delete(key); else view.crewOpen.add(key); cx.notify(); })
    .child(svg(open ? `${MOD}/icons/chevron-down.svg` : `${MOD}/icons/chevron-right.svg`).size(12).flex_none().text_color(t.dim))
    .child(title));
}
const none = (t, id, text) => div().id(id).text_size(12).text_color(t.dim).child(text);

function runRow(view, t, p, a, liveTerms) {
  const id = `t3-crew-run-${a.taskId}`, live = isAgentLive(a, liveTerms), age = relAge(a.finishedAt || a.startedAt);
  const inspect = () => openAgentInspector({ slug: p.slug, taskId: a.taskId, machine: view.machine });
  return h_flex().id(id).h(28).mx(-8).px(8).gap(8).min_w(0).items_center().rounded(6).cursor_pointer().hover((s) => s.bg(alpha(t.foreground, "08")))
    .role("button").accessibility_label(`${live ? "Peek" : "Inspect"} ${a.title}`)
    .on_click(() => (live ? run("terminal.peek", { terminal: a.terminal }) : inspect()))
    .child(dot(STATUS_COLOR[a.status] ?? t.dim))
    .child(tipped(view, t, `${id}-title`, live ? `Peek ${a.terminal}` : "Open in the Agent Inspector", div().min_w(0).truncate().text_size(12).child(a.title), { grow: true }))
    .child(crewBadges(view, t, id, a))
    .when(live, (el) => el.child(view.icon(t, `${id}-inspect`, "arrow-up-right", "Open in the Agent Inspector", inspect)))
    .child(div().w(28).flex_none().text_size(10).font_family(mono()).text_color(t.dim).child(age));
}

function meter(view, t, c) {
  const share = c.memoryMaxBytes ? Math.min(1, c.memoryBytes / c.memoryMaxBytes) : 0, near = share > 0.9;
  return tipped(view, t, "t3-crew-memory-meter", "Its MEMORY.md, of the most it may hold", h_flex().gap(8).flex_none().items_center()
    .when(c.memoryMaxBytes > 0, (el) => el.child(h_flex().w(72).h(4).flex_none().rounded(2).overflow_hidden().bg(alpha(t.foreground, "14"))
      .child(div().h_full().w(/** @type {`${number}%`} */ (`${Math.round(share * 100)}%`)).bg(near ? TONE.warn : TONE.info))))
    .child(div().font_family(mono()).text_size(10).text_color(near ? TONE.warn : t.dim).child(crewMemoryText(c))));
}

function doc(view, t, c, name, id) {
  const docs = view.crewDocs?.id === c.id ? view.crewDocs : null, text = docs?.[name];
  if (!docs || text === undefined) return none(t, `${id}-loading`, "Reading…");
  if (text === null) return none(t, `${id}-missing`, `No crew/${c.id}/${name} yet.`);
  if (!text.trim()) return none(t, `${id}-empty`, "Empty so far.");
  return name.endsWith(".json") || view.crewSource.has(`${c.id}/${name}`) ? codeSource(`${id}-${c.id}-source`, text, name.endsWith(".json") ? "json" : "markdown", mono())
    : markdownProse(`${id}-${c.id}`, text, { color: alpha(t.foreground, "d9") });
}

// The file preview header's controls (fb-view.js `renderPreviewPane`), for one of the crew's files; none until it's read, or if it isn't there.
function docActions(view, t, c, name) {
  const text = view.crewDocs?.id === c.id ? view.crewDocs[name] : null, node = view.crewDocNode(c.id, name), b = view.browser;
  if (typeof text !== "string" || !node) return null;
  const icon = (id, glyph, tip, act) => tipped(view, t, `t3-crew-${id}-${name}`, tip, button(t, `t3-crew-${id}-${name}`, { icon: `${MOD}/icons/${glyph}.svg`, label: `${tip}: ${name}`, size: "micro", surface: "card", act }));
  const file = (id, glyph, tip) => b.canAct(id, node) && icon(id, glyph, tip, (cx) => view.crewDocAction(id, node, cx));
  const key = `${c.id}/${name}`, source = view.crewSource.has(key);
  const copied = b.copied && view.crewActed.copy === node.id, annotating = b.annotating && view.crewActed.annotate === node.id;
  return h_flex().id(`t3-crew-actions-${name}`).flex_none().gap(4).items_center()
    .child(tipped(view, t, `t3-crew-edit-${name}`, view.machine ? "On another machine: edit it there" : `Edit crew/${c.id}/${name}`, button(t, `t3-crew-edit-${name}`, { text: "Edit", icon: `${MOD}/icons/pencil.svg`, label: `Edit ${name}`, size: "micro", variant: "outline", surface: "card",
      disabled: !b.canAct("edit", node), act: (cx) => view.editCrewDoc(c.id, name, cx) })))
    .children([
      name.endsWith(".md") && text.trim() && icon("source", source ? "eye" : "code-xml", source ? "Rendered preview" : "View source", (cx) => {
        if (source) view.crewSource.delete(key); else view.crewSource.add(key);
        cx.notify();
      }),
      file("annotate", annotating ? "loader-circle" : "plannotator", "Annotate in Plannotator"),
      file("nvim", "square-pen", "Open in Neovim"),
      file("open", "app-window", "Open in Default app"),
      file("copy", copied ? "check" : "copy", copied ? "Copied" : "Copy path"),
      icon("expand", "maximize-2", "Expand preview", (cx) => view.expandCrewDoc(c.id, name, cx)),
    ].filter(Boolean));
}

function scheduleRow(view, t, c, scheduling, busy) {
  const on = crewScheduleOn(c), unavailable = c.clockworkState === "unavailable", locked = unavailable || busy;
  const tip = scheduling ? "Updating schedule…" : unavailable ? "Scheduler unavailable" : busy ? "Working…" : `Turn automatic schedule ${on ? "off" : "on"}`;
  return h_flex().id("t3-crew-schedule").min_w(0).gap(12).px(10).py(8).items_center().rounded(8).bg(alpha(t.foreground, "08"))
    .child(v_flex().flex_1().min_w(0).gap(2)
      .child(div().text_size(12).font_medium().text_color(t.foreground).child("Automatic runs"))
      .child(tipped(view, t, "t3-crew-schedule-text", scheduleTip(c.schedule), div().text_size(11).text_color(t.dim).child(crewScheduleText(c)), { shrink: true })))
    .when(view.canSchedule(c), (el) => el.child(button(t, "t3-crew-schedule-edit", { text: "Edit", icon: `${MOD}/icons/pencil.svg`, label: `Edit schedule: ${c.title}`, size: "micro", variant: "outline", surface: "card", disabled: busy, act: (cx) => view.openCrewSchedule(c, cx) })))
    .child(toggleSwitch(view, t, "t3-crew-schedule-toggle", { on, label: tip, locked, name: c.title, act: (cx) => view.toggleCrewSchedule(c, cx) }));
}

function detail(view, t, p, c, liveTerms, back) {
  const key = `crew:${c.id}`, busy = view.busy.has(key), syncing = view.busy.has("crew:"), scheduling = view.busy.has(`crew-schedule:${c.id}`), err = view.rowError[key] || view.rowError["crew:"];
  const scheduled = crewIsScheduled(c), clock = clockPill(view, t, "t3-crew-d-clock", c), next = c.paused || c.clockworkState !== "enabled" ? "" : untilText(c.nextRunAt);
  const act = (name, text, icon, tip, verb, disabled, /** @type {"primary" | "outline"} */ variant = "outline") => tipped(view, t, `t3-crew-${name}`, tip, button(t, `t3-crew-${name}`, {
    text, icon: `${MOD}/icons/${icon}.svg`, label: `${text}: ${c.title}`, size: "xs", variant, surface: "card", disabled, act: (cx) => view.crewAction(verb, c.id, cx),
  }));
  const off = scheduled && c.clockworkState === "disabled", working = busy && !scheduling;
  const configured = view.crewDocs?.id === c.id && typeof view.crewDocs["role.json"] === "string";
  const runs = crewRunsOf(view.room.agents, c.id), editing = view.crewSchedule?.crew === c.id;
  const cadence = scheduled ? [formatSchedule(c.schedule) || "scheduled", next && `next ${next}`].filter(Boolean).join(" · ") : c.triggers.includes("event") ? "on events" : "on demand";
  return v_flex().id(`t3-crew-detail-${c.id}`).w_full().min_w(0).max_w(760).px(back ? 16 : 24).pt(back ? 10 : 20).pb(28).gap(20)
    .child(v_flex().min_w(0).gap(8)
      .when(back, (el) => el.child(h_flex().child(button(t, "t3-crew-back", { text: "Crew", icon: `${MOD}/icons/arrow-left.svg`, label: "Back to the crew", size: "xs", act: (cx) => view.pickCrew("", cx) }).ml(-8))))
      .child(h_flex().gap(8).min_w(0).items_center()
        .child(div().id("t3-crew-d-title").min_w(0).truncate().text_size(18).line_height("24px").font_semibold().child(c.title))
        .when(c.running > 0, (el) => el.child(pill("t3-crew-d-running", `${c.running} running`, TONE.info))))
      .child(h_flex().gap_x(8).gap_y(4).flex_wrap().items_center().text_size(12).text_color(t.muted)
        .child(writesPill(view, t, "t3-crew-d-writes", c.writes))
        .when(Boolean(clock), (el) => el.child(clock))
        .child(tipped(view, t, "t3-crew-d-cadence", scheduleTip(c.schedule), h_flex().gap(4).items_center().when(scheduled, (el) => el.child(cycle(t.dim, 12))).child(cadence)))
        .when(Boolean(c.model), (el) => el.child(div().id("t3-crew-d-model").font_family(mono()).text_size(11).text_color(t.dim).child(c.model))))
      .child(h_flex().gap(6).flex_wrap().items_center()
        .child(act("run", working ? "Working…" : "Run now", working ? "loader-circle" : "play", "Run it once now", "run", busy, "primary"))
        .when(c.paused, (el) => el.child(act("resume", "Resume", "play", "Let it run again", "resume", busy)))
        .when(!c.paused && !off, (el) => el.child(act("pause", "Pause", "pause", "Hold its runs until resumed", "pause", busy)))
        .when(crewCanSync(c), (el) => el.child(act("sync", syncing ? "Applying…" : "Update schedule", syncing ? "loader-circle" : "refresh-cw",
          "Apply the schedule from role.json to the background scheduler", "sync", syncing || busy)))
        .when(!scheduled && !editing && view.canSchedule(c), (el) => el.child(tipped(view, t, "t3-crew-schedule-set", "Run it by itself, on a schedule", button(t, "t3-crew-schedule-set", {
          text: "Set schedule", icon: `${MOD}/icons/clock.svg`, label: `Set schedule: ${c.title}`, size: "xs", variant: "outline", surface: "card", disabled: busy, act: (cx) => view.openCrewSchedule(c, cx) })))))
      .when(editing, (el) => el.child(scheduleForm(view, t, c)))
      .when(scheduled && !editing, (el) => el.child(scheduleRow(view, t, c, scheduling, busy || syncing)))
      .when(Boolean(err), (el) => el.child(div().id("t3-crew-err").text_size(12).text_color(TONE.bad).child(err))))
    .child(section("t3-crew-runs", heading(t, "Recent runs"), runs.length
      ? v_flex().min_w(0).children(runs.slice(0, RUNS).map((a) => runRow(view, t, p, a, liveTerms)))
      : none(t, "t3-crew-runs-none", c.lastRun ? `Last ran ${ageText(c.lastRun.at)}; that run isn't among the loaded sessions.` : "It hasn't run yet."),
    runs.length > RUNS && button(t, "t3-crew-runs-all", { text: `All ${runs.length}`, label: "Its runs in Sessions", size: "micro", act: (cx) => view.showCrewRuns(c.id, cx) })))
    .child(section("t3-crew-memory", h_flex().flex_none().gap(10).items_center().child(heading(t, "Memory")).child(meter(view, t, c)), doc(view, t, c, "MEMORY.md", "t3-crew-memory-md"), docActions(view, t, c, "MEMORY.md")))
    // Last, as the longest and the setup: what changes from run to run stays above.
    .child(section("t3-crew-role", heading(t, "Role instructions"), doc(view, t, c, "ROLE.md", "t3-crew-role-md"), docActions(view, t, c, "ROLE.md")))
    // nexus's own crew has no role.json: nothing to configure.
    .when(configured, (el) => el.child(section("t3-crew-config", foldHeading(view, t, "config", "Role config · role.json", "its schedule, model and limits"),
      view.crewOpen.has("config") ? doc(view, t, c, "role.json", "t3-crew-config-json") : null, docActions(view, t, c, "role.json"))));
}

export function renderCrewTab(view, t, p, liveTerms, wide, cx) {
  const crew = view.room.crew, available = crewAvailableTemplates(view.room), body = (el) => v_flex().id("t3-project-crew-body").flex_1().min_h(0).min_w(0).w_full().child(el);
  const form = () => div().id("t3-crew-new-scroll").flex_1().min_h(0).w_full().overflow_y_scrollbar().child(newCrewForm(view, t, !wide));
  const press = () => div().flex_none().w_full().py(4).border_t(1).border_color(alpha(t.border, "80")).child(pressLink(view, t));
  if (view.crewForm && (!wide || !crew.length)) return body(form());
  if (!crew.length) {
    if (view.room.available) return body(newButton(view, t)).child(available.length ? starterPicker(view, t, available).flex_1().min_h(0) : view.empty(t, "No crew yet", "Add an agent that works on this project by itself.")).child(press());
    const [title, hint] = view.roomLoading ? ["Loading crew…", ""] : ["Crew unavailable", view.room.error || "nexus didn't answer."];
    return body(view.empty(t, title, hint, view.roomLoading));
  }
  const c = crewPicked(crew, view.selectedCrewId, wide);
  const list = () => v_flex().flex_1().min_h(0).w_full().child(newButton(view, t)).child(rows()).child(press());
  const rows = () => div().id("t3-crew-rail-scroll").flex_1().min_h(0).overflow_y_scrollbar().child(v_flex().id("t3-crew-rail").pt(6).pb(12)
    .children(crewGroups(crew).map((g, i) => v_flex().id(`t3-crew-group-${g.key}`).flex_none().gap(2).when(i > 0, (el) => el.mt(8))
      .child(view.groupHead(t, g.title, g.crew.length)).children(g.crew.map((x) => railRow(view, t, x, wide && !view.crewForm && x.id === c?.id)))))
    .when(available.length > 0, (el) => el.child(v_flex().id("t3-crew-group-templates").flex_none().gap(2).mt(8)
      .child(view.groupHead(t, "Available templates", available.length)).children(available.map((tpl) => templateRow(view, t, tpl))))));
  const open = c && view.fileEdit?.inPlace && view.fileEdit.id.startsWith(`ctxfile:crew/${c.id}/`) ? view.fileEdit : null;
  // Keyed by crew, so each one opens at its top.
  const page = () => open ? view.editSheetView(t, open, cx)
    : div().id(`t3-crew-detail-scroll-${c.id}`).flex_1().min_h(0).w_full().overflow_y_scrollbar().child(detail(view, t, p, c, liveTerms, !wide));
  if (!wide) return body(c ? page() : list());
  return h_flex().id("t3-project-crew-body").flex_1().min_h(0).w_full().overflow_hidden()
    .child(h_flex().id("t3-crew-split").size_full().min_h(0).items_stretch().overflow_hidden()
      .child(v_flex().id("t3-crew-rail-wrap").w(Math.round(Math.min(360, Math.max(280, view.width * 0.32)))).flex_none().h_full().min_h(0).child(list()))
      .child(view.canvas(t, "t3-crew-pane").child(view.crewForm ? form() : page())));
}
