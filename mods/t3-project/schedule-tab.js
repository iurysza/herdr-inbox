// The Crew tab: what runs by itself or on request, the reminders agents set, and the log of all of it, for this
// project or every one. A role unfolds in its card; its skills, instructions and memory are Context's.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, notify } from "herdr";
import { button } from "./button.js";
import { kbdBtn, kbdSegWrap, kbdStop, kbdToggle } from "./kbd.js";
import { alpha } from "./color.js";
import { badge, blank, segmented } from "./parts.js";
import { TONE, line, note, quiet, readout, ruled, sectionWith } from "./settings-card.js";
import { pill } from "./crew-view.js";
import { newCrewForm, scheduleForm } from "./crew-form.js";
import { openAgentInspector } from "./inspector.js";
import { tipped } from "./tipped.js";
import { crewAvailableTemplates, crewBuiltIn, crewCanSync, crewIsScheduled, crewScheduleOn, isAgentLive, reminderExpiry, reminderWhen, remindersClock, scheduleTip } from "./room-model.js";
import { formatSchedule } from "./schedule.js";
import { KIND_BADGE, LOG_KINDS, SCHEDULE_SCOPES, SCHEDULE_VIEWS, clockText, crewWhen, dayText, durationText, entryName, entryStatus, entryText, lastRunText, logDays, taskWhen } from "./schedule-model.js";

const RUNS = 5;
const iconPath = (name) => `mods/t3-project/icons/${name}.svg`;
const toneOf = (t, tone) => (tone === "accent" ? t.accent : TONE[tone] ?? t.dim);
const domKey = (s) => s.replace(/[^a-zA-Z0-9_-]+/g, "_");
const nameOf = (view, slug) => view.projects.find((p) => p.slug === slug)?.name || slug;
const problem = (id, text) => div().id(id).min_w(0).text_size(11).line_height("16px").text_color(TONE.bad).child(text);
/** An icon alone, kept from the row under it. */
const icon = (view, t, id, glyph, label, act, disabled = false) => tipped(view, t, id, label, kbdBtn(view, t, id, button(t, id, { icon: iconPath(glyph), label, surface: "card", hot: view.hot === id, disabled, act: (cx) => { cx.stop_propagation(); act(cx); } }), { disabled }));

// ---- The log's rows, also a role's own runs ----

/** What a press on an entry opens: a live run's terminal, else its report, else the run in the inspector. Null for one with neither. */
function entryOpens(view, p, e, liveTerms) {
  const agent = e.kind === "crew" && e.project === p.slug && e.runId ? view.room.agents.find((a) => a.crewRun === e.runId) : null;
  if (agent && isAgentLive(agent, liveTerms)) return { tip: `Peek ${agent.terminal}`, act: () => run("terminal.peek", { terminal: agent.terminal }) };
  if (e.artifact) return { tip: `Open ${e.artifact.split("/").at(-1)}`, act: (cx) => view.openRunArtifact(e.artifact, cx) };
  return agent ? { tip: "Open in the Agent Inspector", act: () => openAgentInspector({ slug: p.slug, taskId: agent.taskId, machine: view.machine }) } : null;
}

/** `own`: among one role's runs, which needn't say whose it is. */
const logRow = (view, t, p, e, liveTerms, id, { own = false, titles = {} } = {}) => (edge) => {
  const { word, tone } = entryStatus(e), text = entryText(e), opens = entryOpens(view, p, e, liveTerms), name = entryName(e, titles), took = durationText(e.ms);
  const said = div().id(`${id}-text`).min_w(0).truncate().text_size(12).line_height("17px").text_color(t.dim).child(text || (own ? "No summary" : ""));
  const row = edge(h_flex().id(id)).min_h(own ? 32 : 38).px(own ? 8 : 12).py(own ? 5 : 8).gap(10).min_w(0).items_center()
    .when(Boolean(opens), (el) => el.cursor_pointer().hover((s) => s.bg(alpha(t.foreground, "0a"))).role("button").accessibility_label(`${opens.tip}: ${name}, ${word}`).on_click((_e, cx) => opens.act(cx)))
    .child(tipped(view, t, `${id}-time`, `${dayText(e.at)} at ${clockText(e.at)}`, div().w(own ? 88 : 34).text_size(11).text_color(t.dim).whitespace_nowrap().child(own ? `${dayText(e.at)} ${clockText(e.at)}` : clockText(e.at))))
    .child(tipped(view, t, `${id}-what`, [text, opens?.tip].filter(Boolean).join(" · "), own ? said.flex_1() : v_flex().flex_1().min_w(0).gap(1)
      .child(h_flex().min_w(0).gap(6).items_center()
        .child(div().min_w(0).truncate().text_size(13).line_height("18px").text_color(t.foreground).child(name))
        .child(badge(t, `${id}-kind`, KIND_BADGE[e.kind]))
        .when(view.schedule.all() && Boolean(e.project), (el) => el.child(div().id(`${id}-project`).min_w(0).truncate().text_size(11).text_color(t.dim).child(nameOf(view, e.project)))))
      .when(Boolean(text), (el) => el.child(said)), { grow: true }))
    .when(Boolean(took), (el) => el.child(readout(`${id}-took`, took, t.dim)))
    .child(badge(t, `${id}-status`, word, { color: tone === "dim" ? undefined : toneOf(t, tone), ink: tone === "dim" ? t.dim : tone === "bad" ? TONE.bad : tone === "accent" ? t.accent : t.muted }))
    .when(Boolean(e.artifact), (el) => el.child(svg(iconPath("file-text")).size(12).flex_none().text_color(t.dim)));
  return opens ? kbdStop(view, t, id, row, own ? 6 : 8) : row;
};

// ---- Agents ----

function unfolded(view, t, p, c, slug, id, liveTerms) {
  const own = slug === p.slug, busy = view.crewBusy(slug, c.id), editing = own && view.crewSchedule?.crew === c.id, runs = view.schedule.runsOf("crew", slug, c.id).slice(0, RUNS);
  const act = (name, text, glyph, tip, press) => tipped(view, t, `${id}-${name}`, tip, kbdBtn(view, t, `${id}-${name}`, button(t, `${id}-${name}`, { text, icon: iconPath(glyph), label: `${text}: ${c.title}`, size: "xs", variant: "outline", surface: "card", disabled: busy, act: press }), { disabled: busy }));
  return v_flex().id(`${id}-more`).min_w(0).pl(34).pr(12).pb(12).gap(10)
    .when(editing, (el) => el.child(scheduleForm(view, t, c)))
    .when(!editing, (el) => el.child(h_flex().gap(6).flex_wrap().items_center()
      .when(crewCanSync(c), (e) => e.child(act("sync", "Update schedule", "refresh-cw", "Apply the schedule from role.json", (cx) => view.crewAction("sync", c.id, cx, slug))))
      .when(own && view.canSchedule(c), (e) => e.child(act("edit", crewIsScheduled(c) ? "Edit schedule" : "Set schedule", "clock", crewIsScheduled(c) ? "Change when it runs" : "Run it by itself, on a schedule", (cx) => view.openCrewSchedule(c, cx))))
      .when(!crewBuiltIn(c), (e) => e.child(c.paused ? act("resume", "Resume", "play", "Let it run again", (cx) => view.crewAction("resume", c.id, cx, slug)) : act("pause", "Pause", "pause", "Hold every run, also the Lead's, until resumed", (cx) => view.crewAction("pause", c.id, cx, slug))))
      .when(own, (e) => e.child(act("context", "Customize in Context", "settings", "Its skills, instructions, model and memory", (cx) => view.openCrewContext(c.id, cx))))))
    .child(v_flex().id(`${id}-runs`).min_w(0).mx(-8)
      .children(runs.map((e, i) => logRow(view, t, p, e, liveTerms, `${id}-run-${i}`, { own: true })((el) => el.rounded(6))))
      .when(!runs.length, (el) => el.child(div().id(`${id}-runs-none`).px(8).text_size(12).text_color(t.dim).child(view.schedule.problems.log ? `Couldn't read its runs: ${view.schedule.problems.log}` : view.schedule.log("crew") ? "No runs in the log." : "Reading its runs…"))));
}

const roleRow = (view, t, p, c, slug, liveTerms) => (edge) => {
  const s = view.schedule, own = slug === p.slug, key = `${slug}/${c.id}`, id = `t3-sched-role-${domKey(own ? c.id : key)}`, open = s.open === key;
  const busy = view.crewBusy(slug, c.id), turning = view.busy.has(view.crewKey(slug, c.id, "crew-schedule")), err = view.crewError(slug, c.id);
  const last = lastRunText(s.runsOf("crew", slug, c.id)[0], c.lastRun), on = crewScheduleOn(c), down = c.clockworkState === "unavailable";
  return edge(v_flex().id(id)).min_w(0)
    .child(h_flex().min_h(50).pl(8).pr(12).py(5).gap(6).min_w(0).items_center()
      .child(kbdStop(view, t, `${id}-open`, h_flex().id(`${id}-open`).flex_1().min_w(0).px(4).py(4).gap(10).items_center().rounded(6).cursor_pointer().hover((st) => st.bg(alpha(t.foreground, "0a")))
        .role("button").accessibility_label(`${open ? "Hide" : "Show"} runs and schedule: ${c.title}`)
        .on_click((_e, cx) => view.foldCrew(open ? "" : key, cx))
        .child(svg(iconPath(open ? "chevron-down" : "chevron-right")).size(12).flex_none().text_color(t.dim))
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(h_flex().min_w(0).gap(6).items_center()
            .child(div().min_w(0).truncate().text_size(13).line_height("18px").font_medium().child(c.title))
            .when(c.running > 0, (el) => el.child(pill(`${id}-running`, `${c.running} running`, t.accent))))
          .child(h_flex().min_w(0).gap_x(6).flex_wrap().text_size(12).line_height("16px").text_color(t.dim)
            .child(tipped(view, t, `${id}-when`, scheduleTip(c.schedule), div().min_w(0).truncate().when(c.paused || c.clockworkState === "drift", (el) => el.text_color(TONE.warn)).child(`${crewWhen(c)}.`)))
            .child(tipped(view, t, `${id}-last`, last.text, div().min_w(0).truncate().when(last.tone === "bad", (el) => el.text_color(TONE.bad)).when(last.tone === "warn", (el) => el.text_color(t.muted)).child(last.text), { shrink: true })))), 6))
      .when(own, (el) => el.child(icon(view, t, `${id}-setup`, "settings", "Customize in Context", (cx) => view.openCrewContext(c.id, cx))))
      .when(!crewBuiltIn(c), (el) => el.child(icon(view, t, `${id}-play`, busy && !turning ? "loader-circle" : "play", busy && !turning ? "Working…" : `Run ${c.title} now`, (cx) => view.crewAction("run", c.id, cx, slug), busy)))
      .when(crewIsScheduled(c), (el) => el.child(kbdToggle(view, t, `${id}-toggle`, { on, name: c.title, locked: busy || down,
        label: turning ? "Updating schedule…" : down ? "Scheduler unavailable" : busy ? "Working…" : `Turn automatic schedule ${on ? "off" : "on"}`, act: (cx) => view.toggleCrewSchedule(c, cx, slug) }))))
    .when(Boolean(err), (el) => el.child(problem(`${id}-err`, err).pl(34).pr(12).pb(10)))
    .when(open, (el) => el.child(unfolded(view, t, p, c, slug, id, liveTerms)));
};

/** Scheduled roles in one card, and why their project's schedules couldn't be applied. */
const scheduled = (view, t, id, title, slug, side, rows) => {
  const err = view.crewError(slug);
  return sectionWith(t, id, title, side, ruled(t, `${id}-card`, rows)).when(Boolean(err), (el) => el.child(problem(`${id}-err`, `Schedules not updated: ${err}`).px(21)));
};

const templateRow = (view, t, tpl) => (edge) => {
  const id = `t3-crew-tpl-${tpl.id}`, busy = view.busy.has(`crew-add:${tpl.id}`), err = view.rowError[`crew-add:${tpl.id}`];
  const when = [formatSchedule(tpl.schedule) || (crewIsScheduled(tpl) ? "On a schedule" : "When the Lead asks"), tpl.writes === "none" ? "read-only" : "commits to its own branch"].join(", ");
  return edge(v_flex().id(id)).min_w(0).px(12).py(8).gap(4)
    .child(h_flex().gap(10).min_w(0).items_center()
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(div().min_w(0).truncate().text_size(13).line_height("18px").child(tpl.title))
        .child(tipped(view, t, `${id}-about`, tpl.summary, div().min_w(0).truncate().text_size(12).line_height("16px").text_color(t.dim).child(`${when}. ${tpl.summary}`), { shrink: true })))
      .child(tipped(view, t, `${id}-add`, crewIsScheduled(tpl) ? "Add to this project, with its schedule off" : "Add to this project", kbdBtn(view, t, `${id}-add`, button(t, `${id}-add`, { text: busy ? "Adding…" : "Add", icon: iconPath(busy ? "loader-circle" : "plus"), label: `Add ${tpl.title}`, size: "xs", variant: "outline", surface: "card", disabled: busy, act: (cx) => view.addCrewTemplate(tpl, cx) }), { disabled: busy }))))
    .when(Boolean(err), (el) => el.child(problem(`${id}-err`, err)));
};

const taskRow = (view, t, task) => (edge) => {
  const id = `t3-sched-task-${domKey(task.id)}`, entry = view.schedule.runsOf("task", "", task.id)[0], last = entry && lastRunText(entry, null);
  return edge(line(id)).py(8)
    .child(v_flex().flex_1().min_w(0).gap(1)
      .child(div().min_w(0).truncate().text_size(13).line_height("18px").text_color(task.on ? t.foreground : t.muted).child(task.id))
      .child(h_flex().min_w(0).gap_x(6).flex_wrap().text_size(12).line_height("16px").text_color(t.dim)
        .child(tipped(view, t, `${id}-when`, scheduleTip(task.schedule), div().child(`${taskWhen(task)}.`)))
        .when(Boolean(last), (el) => el.child(div().id(`${id}-last`).min_w(0).truncate().when(last.tone === "bad", (e) => e.text_color(TONE.bad)).child(last.text)))))
    .child(readout(`${id}-state`, task.on ? "On" : "Off", t.dim));
};

function agentsView(view, t, p, liveTerms) {
  const s = view.schedule, crew = view.room.crew, rows = (roles, slug) => roles.map((c) => roleRow(view, t, p, c, slug, liveTerms));
  const down = !view.room.available && !crew.length && (view.roomLoading ? "Reading this project's crew…" : `Couldn't read this project's crew: ${view.room.error || "nexus didn't answer."}`);
  if (!s.all()) {
    const timed = crew.filter(crewIsScheduled), asked = crew.filter((c) => !crewIsScheduled(c)), templates = crewAvailableTemplates(view.room, p.slug);
    const add = !down && kbdBtn(view, t, "t3-crew-new-open", button(t, "t3-crew-new-open", { text: "New agent", icon: iconPath("plus"), size: "micro", surface: "card", act: (cx) => view.openCrewForm(cx) }), { size: "micro" });
    return [scheduled(view, t, "t3-sched-scheduled", "Scheduled agents", p.slug, [add], timed.length ? rows(timed, p.slug) : [quiet(t, "t3-sched-scheduled-none", down || `No agent runs on a schedule yet. Add one here${templates.length ? ", or start from a template below" : ""}.`)]),
      asked.length > 0 && sectionWith(t, "t3-sched-asked", "On-demand agents", [], ruled(t, "t3-sched-asked-card", rows(asked, p.slug))),
      templates.length > 0 && sectionWith(t, "t3-sched-templates", "Templates", [], ruled(t, "t3-sched-templates-card", templates.map((tpl) => templateRow(view, t, tpl))))];
  }
  const groups = [[p.slug, crew], ...[...s.crews].sort(([a], [b]) => (nameOf(view, a).toLowerCase() < nameOf(view, b).toLowerCase() ? -1 : 1))]
    .map(([slug, roles]) => ({ slug, roles: roles.filter(crewIsScheduled) })).filter((g) => g.roles.length > 0);
  const waiting = s.reading && !s.readAt;
  return [...groups.map((g) => scheduled(view, t, `t3-sched-project-${g.slug}`, nameOf(view, g.slug), g.slug, [], rows(g.roles, g.slug))),
    down && note(t, "t3-sched-own-down", down),
    waiting ? note(t, "t3-sched-reading", "Reading the other projects…") : !groups.length && note(t, "t3-sched-none", "No project has a scheduled agent."),
    s.missing.length > 0 && note(t, "t3-sched-missing", `Couldn't read: ${s.missing.map((x) => nameOf(view, x)).join(", ")}.`),
    sectionWith(t, "t3-sched-tasks", "Other jobs", [readout("t3-sched-tasks-right", "managed in Clockwork", t.dim)], ruled(t, "t3-sched-tasks-card", s.tasks?.length ? s.tasks.map((x) => taskRow(view, t, x))
      : [quiet(t, "t3-sched-tasks-none", s.tasks ? "No other jobs." : s.problems.tasks ? `Couldn't read Clockwork: ${s.problems.tasks}` : "Reading…")]))];
}

// ---- Reminders ----

const reminderRow = (view, t, r, now) => (edge) => {
  const id = `t3-sched-reminder-${domKey(r.id)}`, key = `remind:${r.id}`, busy = view.busy.has(key), err = view.rowError[key], armed = view.reminderArmed === r.id;
  const address = view.machine && !r.terminal.includes("/") ? `${view.machine}/${r.terminal}` : r.terminal, when = reminderWhen(r, now);
  const focus = () => (r.alive ? run("agent.focus", { terminal: address }) : notify({ title: "Terminal no longer live", body: r.terminal, level: "info" }));
  return edge(v_flex().id(id)).min_w(0).px(12).py(8).gap(4)
    .on_hover((over, cx) => { if (!over && view.reminderArmed === r.id) { view.reminderArmed = ""; cx.notify(); } })
    .child(h_flex().gap(10).min_w(0).items_center()
      .child(svg(iconPath(r.kind === "routine" ? "repeat" : r.kind === "after" ? "hourglass" : "clock")).size(14).flex_none().text_color(t.dim))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(tipped(view, t, `${id}-message`, r.message, div().min_w(0).truncate().text_size(13).line_height("18px").text_color(r.status === "paused" ? t.muted : t.foreground).child(r.message), { shrink: true }))
        .child(h_flex().id(`${id}-about`).min_w(0).gap_x(6).flex_wrap().items_center().text_size(12).line_height("16px").text_color(t.dim)
          .child(div().id(`${id}-when`).flex_none().text_color(when === "due" ? t.accent : t.muted).child(when.charAt(0).toUpperCase() + when.slice(1)))
          .when(Boolean(r.terminal), (el) => el.child(view.chip(t, `${id}-terminal`, `to ${r.terminal}`, r.alive ? `Focus ${r.terminal}` : `${r.terminal} is closed`, focus, r.alive ? null : TONE.warn)))
          .when(view.schedule.all(), (el) => el.child(div().id(`${id}-project`).flex_none().child(r.project ? nameOf(view, r.project) : "No project")))
          .when(Boolean(r.expires), (el) => el.child(div().flex_none().child(reminderExpiry(r, now))))))
      // A cancelled reminder can't come back, so it takes a second press.
      .child(kbdBtn(view, t, `${id}-cancel`, button(t, `${id}-cancel`, { text: busy ? "Cancelling…" : armed ? "Press again to cancel" : "Cancel", label: `Cancel reminder: ${r.message}`, size: "xs", surface: "card", color: armed ? TONE.bad : undefined, disabled: busy, act: (cx) => {
        if (armed) { view.remindAction("cancel", r.id, cx); return; }
        view.reminderArmed = r.id;
        cx.notify();
      } }), { disabled: busy })))
    .when(Boolean(err), (el) => el.child(problem(`${id}-err`, err).pl(24)));
};

function remindersView(view, t, p) {
  const s = view.schedule, list = s.all() ? s.reminders : p.reminders ?? [], now = Date.now();
  view.reminderClock = remindersClock(list, now);
  if (!list?.length) {
    const bad = s.all() && s.problems.reminders;
    return [blank(t, "t3-sched-reminders-none", { icon: iconPath("alarm-clock"), inline: true, title: bad ? "Couldn't read the reminders" : list ? "No open reminders" : "Reading reminders…",
      hint: bad || (list ? "An agent sets one to come back to something later. It shows here until it is delivered." : "") })];
  }
  return [sectionWith(t, "t3-sched-reminders", "Agent follow-ups", [readout("t3-sched-reminders-count", `${list.length} open`, t.dim)], ruled(t, "t3-sched-reminders-card", list.map((r) => reminderRow(view, t, r, now))))
    .child(note(t, "t3-sched-reminders-note", "Agents set these for themselves or each other. Each one is sent to its terminal as a message."))];
}

// ---- Log ----

function logView(view, t, p, liveTerms) {
  const s = view.schedule, log = s.log(s.kind), [, label] = LOG_KINDS.find(([k]) => k === s.kind), bad = s.problems.log;
  const titles = Object.fromEntries([[p.slug, view.room.crew], ...s.crews].flatMap(([slug, roles]) => roles.map((c) => [`${slug}/${c.id}`, c.title])));
  const pills = h_flex().id("t3-sched-kinds").px(13).gap(4).flex_wrap().children(LOG_KINDS.map(([k, text]) => view.pill(t, `t3-sched-kind-${k}`, text, null, s.kind === k, (cx) => s.pick("kind", k, cx))));
  const warn = (text, i) => note(t, `t3-sched-log-warn-${i}`, text);
  if (log?.entries.length) return [pills, bad && warn(`Couldn't refresh the log: ${bad}`, "stale"), ...logDays(log.entries).map((day, i) => sectionWith(t, `t3-sched-day-${i}`, day.title, [],
    ruled(t, `t3-sched-day-${i}-card`, day.entries.map((e, n) => logRow(view, t, p, e, liveTerms, `t3-sched-log-${i}-${n}`, { titles }))))), ...log.warnings.map(warn)];
  // Neither belongs to a project, so here there never are any.
  const elsewhere = !s.all() && ["task", "press"].includes(s.kind);
  const [title, hint] = bad && !log ? ["Couldn't read the log", bad] : !log ? ["Reading the log…", ""] : elsewhere ? [`${label} ${s.kind === "press" ? "runs" : ""}`.trim() + " belong to no project", "All projects has them."]
    : ["Nothing logged yet", s.all() ? "Runs, skips and reminders show here as they happen." : "This project's runs, skips and reminders show here as they happen."];
  return [pills, blank(t, "t3-sched-log-none", { icon: iconPath("clock"), inline: true, title, hint })
    .when(elsewhere && Boolean(log), (el) => el.child(kbdBtn(view, t, "t3-sched-log-all", button(t, "t3-sched-log-all", { text: "Show all projects", size: "xs", variant: "outline", surface: "card", act: (cx) => s.pick("scope", "all", cx) })))), ...(log?.warnings ?? []).map(warn)];
}

export function renderScheduleTab(view, t, p, liveTerms) {
  const s = view.schedule, body = v_flex().id("t3-project-crew-body").flex_1().min_h(0).min_w(0).w_full();
  if (view.crewForm) return body.child(div().id("t3-crew-new-scroll").flex_1().min_h(0).w_full().overflow_y_scrollbar().child(newCrewForm(view, t, view.width < 480)));
  const seg = (what, items) => segmented(t, `t3-sched-${what}`, { items: items.map(([key, label]) => ({ key, label })), value: s[what], cellId: (key) => `t3-sched-${what}-${key}`, pick: (key, cx) => s.pick(what, key, cx), wrap: kbdSegWrap(view, t, (key) => `t3-sched-${what}-${key}`) });
  const page = s.view === "log" ? logView(view, t, p, liveTerms) : s.view === "reminders" ? remindersView(view, t, p) : agentsView(view, t, p, liveTerms);
  return body
    .child(h_flex().id("t3-sched-bar").flex_none().w_full().max_w(760).mx_auto().min_w(0).px(8).pt(12).pb(8).gap(8).flex_wrap().items_center().justify_between()
      .child(seg("view", SCHEDULE_VIEWS)).child(seg("scope", SCHEDULE_SCOPES)))
    // Keyed by what it shows, so each opens at its top.
    .child(div().id(`t3-sched-scroll-${s.view}-${s.scope}`).flex_1().min_h(0).w_full().overflow_y_scrollbar()
      .child(v_flex().id("t3-sched-page").w_full().min_w(0).max_w(760).mx_auto().pt(8).pb(28).gap(20).children(page.filter(Boolean))));
}
