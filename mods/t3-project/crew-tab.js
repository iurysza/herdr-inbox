// The Crew tab: the project's crew on a rail, and beside it the picked one's state, actions, runs, memory and instructions.
// Narrow, the rail comes first and a picked one takes its place, with a way back.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, settings } from "herdr";
import { button } from "./button.js";
import { alpha } from "./color.js";
import { relAge } from "./model.js";
import { markdownProse } from "./prose.js";
import { STATUS_COLOR, openAgentInspector } from "./inspector.js";
import { ageText, crewBadges, cycle, eventRow, pill, resultPill, TONE } from "./crew-view.js";
import { crewClock, crewEnableHint, crewEvents, crewGroups, crewIsScheduled, crewMemoryText, crewPicked, crewRunsOf, isAgentLive, untilText } from "./room-model.js";

const MOD = "mods/t3-project";
const RUNS = 6, EDITS = 5;
const mono = () => /** @type {string} */ (settings().font_family);
const toneOf = (t, tone) => TONE[tone] ?? t.dim;

function clockPill(t, id, c) {
  const clock = crewClock(c);
  return clock && pill(id, clock.text, toneOf(t, clock.tone)).tooltip(clock.tip);
}

function railRow(view, t, c, picked) {
  const id = `t3-crew-row-${c.id}`, scheduled = crewIsScheduled(c), next = c.paused || c.clockworkState !== "enabled" ? "" : untilText(c.nextRunAt);
  const clock = clockPill(t, `${id}-clock`, c), result = c.lastRun && resultPill(t, `${id}-result`, c.lastRun);
  const line = scheduled ? [c.schedule || "scheduled", next && `next ${next}`] : [c.lastRun ? ageText(c.lastRun.at) : "never run", c.lastRun?.target];
  return view.rowShell(t, id, picked).gap(3).cursor_pointer()
    .role("button").accessibility_label(`${c.title}${c.running ? `, ${c.running} running` : ""}`)
    .on_click((_e, cx) => view.pickCrew(c.id, cx))
    .child(h_flex().h(20).gap(8).min_w(0).items_center()
      .child(div().id(`${id}-dot`).size(6).flex_none().rounded_full().when(c.running > 0, (el) => el.bg(TONE.info)).when(!c.running, (el) => el.border(1).border_color(t.dim))
        .tooltip(c.running ? `${c.running} running` : "Not running"))
      .child(div().flex_1().min_w(0).truncate().text_size(13).font_medium().child(c.title))
      .when(Boolean(clock), (el) => el.child(clock))
      .when(!scheduled && Boolean(result), (el) => el.child(result)))
    .child(h_flex().pl(14).gap(4).min_w(0).items_center().text_size(11).text_color(t.dim)
      .when(scheduled, (el) => el.child(cycle(t.dim, 11)))
      .child(div().id(`${id}-line`).min_w(0).truncate().child(line.filter(Boolean).join(" · "))));
}

const section = (t, id, title, body, side = null) => v_flex().id(id).w_full().min_w(0).gap(6)
  .child(h_flex().h(22).gap(8).items_center()
    .child(div().flex_1().min_w(0).text_size(11).font_medium().text_color(t.dim).child(title)).when(Boolean(side), (el) => el.child(side)))
  .child(body);
const none = (t, id, text) => div().id(id).text_size(12).text_color(t.dim).child(text);

function runRow(view, t, p, a, liveTerms) {
  const id = `t3-crew-run-${a.taskId}`, live = isAgentLive(a, liveTerms), age = relAge(a.finishedAt || a.startedAt);
  const inspect = () => openAgentInspector({ slug: p.slug, taskId: a.taskId, machine: view.machine });
  return h_flex().id(id).h(30).mx(-8).px(8).gap(8).min_w(0).items_center().rounded(6).cursor_pointer().hover((s) => s.bg(alpha(t.foreground, "08")))
    .role("button").accessibility_label(`${live ? "Peek" : "Inspect"} ${a.title}`).tooltip(live ? `Peek ${a.terminal}` : "Open in the Agent Inspector")
    .on_click(() => (live ? run("terminal.peek", { terminal: a.terminal }) : inspect()))
    .child(div().size(6).flex_none().rounded_full().bg(STATUS_COLOR[a.status] ?? t.dim))
    .child(div().flex_1().min_w(0).truncate().text_size(12).child(a.title))
    .child(crewBadges(t, id, a))
    .when(live, (el) => el.child(view.icon(t, `${id}-inspect`, "arrow-up-right", "Open in the Agent Inspector", inspect)))
    .child(div().w(28).flex_none().text_size(10).font_family(mono()).text_color(t.dim).child(age));
}

function meter(t, c) {
  const share = c.memoryMaxBytes ? Math.min(1, c.memoryBytes / c.memoryMaxBytes) : 0, near = share > 0.9;
  return h_flex().id("t3-crew-memory-meter").gap(8).flex_none().items_center().tooltip("Its MEMORY.md, of the most it may hold")
    .when(c.memoryMaxBytes > 0, (el) => el.child(h_flex().w(72).h(4).flex_none().rounded(2).overflow_hidden().bg(alpha(t.foreground, "14"))
      .child(div().h_full().w(/** @type {`${number}%`} */ (`${Math.round(share * 100)}%`)).bg(near ? TONE.warn : TONE.info))))
    .child(div().font_family(mono()).text_size(10).text_color(near ? TONE.warn : t.dim).child(crewMemoryText(c)));
}

function doc(view, t, c, name, id) {
  const docs = view.crewDocs?.id === c.id ? view.crewDocs : null, text = docs?.[name];
  if (!docs || text === undefined) return none(t, `${id}-loading`, "Reading…");
  if (text === null) return none(t, `${id}-missing`, `No crew/${c.id}/${name} yet.`);
  return text.trim() ? markdownProse(`${id}-${c.id}`, text, { color: alpha(t.foreground, "d9") }) : none(t, `${id}-empty`, "Empty so far.");
}

function detail(view, t, p, c, liveTerms, back) {
  const key = `crew:${c.id}`, busy = view.busy.has(key), syncing = view.busy.has("crew:"), err = view.rowError[key] || view.rowError["crew:"];
  const scheduled = crewIsScheduled(c), clock = clockPill(t, "t3-crew-d-clock", c), next = c.paused || c.clockworkState !== "enabled" ? "" : untilText(c.nextRunAt);
  const act = (name, text, icon, tip, verb, disabled, /** @type {"primary" | "outline"} */ variant = "outline") => button(t, `t3-crew-${name}`, {
    text, icon: `${MOD}/icons/${icon}.svg`, label: `${text}: ${c.title}`, size: "xs", variant, surface: "card", disabled, act: (cx) => view.crewAction(verb, c.id, cx),
  }).tooltip(tip);
  const edit = (name) => {
    const has = view.crewDocs?.id === c.id && typeof view.crewDocs[name] === "string";
    return button(t, `t3-crew-edit-${name}`, { text: "Edit", icon: `${MOD}/icons/pencil.svg`, label: `Edit ${name}`, size: "micro", variant: "outline", surface: "card",
      disabled: !has || Boolean(view.machine), act: (cx) => view.editCrewDoc(c.id, name, cx) }).tooltip(view.machine ? "On another machine: edit it there" : `Edit crew/${c.id}/${name}`);
  };
  const runs = crewRunsOf(view.room.agents, c.id), edits = crewEvents(view.room.contextEvents, c.id);
  const cadence = scheduled ? [c.schedule || "scheduled", next && `next ${next}`].filter(Boolean).join(" · ") : c.triggers.includes("event") ? "on events" : "on demand";
  return v_flex().id(`t3-crew-detail-${c.id}`).w_full().min_w(0).max_w(760).px(back ? 16 : 24).pt(back ? 10 : 20).pb(28).gap(20)
    .child(v_flex().min_w(0).gap(8)
      .when(back, (el) => el.child(h_flex().child(button(t, "t3-crew-back", { text: "Crew", icon: `${MOD}/icons/arrow-left.svg`, label: "Back to the crew", size: "xs", act: (cx) => view.pickCrew("", cx) }).ml(-8))))
      .child(h_flex().gap(8).min_w(0).items_center()
        .child(div().id("t3-crew-d-title").min_w(0).truncate().text_size(18).line_height("24px").font_semibold().child(c.title))
        .when(c.running > 0, (el) => el.child(pill("t3-crew-d-running", `${c.running} running`, TONE.info))))
      .child(h_flex().gap_x(8).gap_y(4).flex_wrap().items_center().text_size(12).text_color(t.muted)
        .child(pill("t3-crew-d-writes", c.writes === "none" ? "read-only" : c.writes, c.writes === "none" ? t.dim : TONE.info)
          .tooltip(c.writes === "none" ? "It may not change files" : "It works on a branch of its own and never pushes"))
        .when(Boolean(clock), (el) => el.child(clock))
        .child(h_flex().id("t3-crew-d-cadence").gap(4).items_center().when(scheduled, (el) => el.child(cycle(t.dim, 12))).child(cadence))
        .when(Boolean(c.model), (el) => el.child(div().id("t3-crew-d-model").font_family(mono()).text_size(11).text_color(t.dim).child(c.model))))
      .child(h_flex().gap(6).flex_wrap().items_center()
        .child(act("run", busy ? "Working…" : "Run now", busy ? "loader-circle" : "play", "Run it once now", "run", busy, "primary"))
        .child(c.paused ? act("resume", "Resume", "play", "Let it run again", "resume", busy) : act("pause", "Pause", "pause", "Hold its runs until resumed", "pause", busy))
        .when(scheduled, (el) => el.child(act("sync", syncing ? "Syncing…" : "Sync Clockwork", syncing ? "loader-circle" : "refresh-cw",
          "Bring the project's Clockwork jobs up to date; a new one starts disabled", "sync", syncing))))
      // Enabling is a person's to do, in a terminal: shown, never run from here.
      .when(scheduled && c.clockworkState === "disabled", (el) => el.child(v_flex().id("t3-crew-enable").gap(4).px(10).py(8).rounded(8).bg(alpha(t.foreground, "08"))
        .child(div().text_size(12).text_color(t.muted).child("Its schedule is off. To turn it on, run this in a terminal:"))
        .child(h_flex().id("t3-crew-enable-command").gap_x(7).flex_wrap().font_family(mono()).text_size(12)
          .children(crewEnableHint(p.slug, c.id).split(" ").map((word) => h_flex().flex_none()
            // The mono font joins "--" and draws it over the gap before it: one dash at a time.
            .children(word.startsWith("--") ? ["-", "-", word.slice(2)].map((part) => div().child(part)) : [word]))))))
      .when(Boolean(err), (el) => el.child(div().id("t3-crew-err").text_size(12).text_color(TONE.bad).child(err))))
    .child(section(t, "t3-crew-runs", "Recent runs", runs.length
      ? v_flex().min_w(0).children(runs.slice(0, RUNS).map((a) => runRow(view, t, p, a, liveTerms)))
      : none(t, "t3-crew-runs-none", c.lastRun ? `Last ran ${ageText(c.lastRun.at)}; that run isn't among the loaded agents.` : "It hasn't run yet."),
    runs.length > RUNS && button(t, "t3-crew-runs-all", { text: `All ${runs.length}`, label: "Its runs in Agents", size: "micro", act: (cx) => view.showCrewRuns(c.id, cx) })))
    .child(section(t, "t3-crew-memory", "Memory", doc(view, t, c, "MEMORY.md", "t3-crew-memory-md"), h_flex().gap(10).items_center().child(meter(t, c)).child(edit("MEMORY.md"))))
    .child(section(t, "t3-crew-edits", "Recent context edits", edits.length
      ? v_flex().min_w(0).mx(-8).children(edits.slice(0, EDITS).map((e, i) => eventRow(view, t, e, `t3-crew-edit-row-${i}`, { px: 8, scope: false })))
      : none(t, "t3-crew-edits-none", "No edits to its files recorded yet.")))
    // Last, as the longest: what changes from run to run stays above it.
    .child(section(t, "t3-crew-role", "Role instructions", doc(view, t, c, "ROLE.md", "t3-crew-role-md"), edit("ROLE.md")));
}

export function renderCrewTab(view, t, p, liveTerms, wide, cx) {
  const crew = view.room.crew, body = (el) => v_flex().id("t3-project-crew-body").flex_1().min_h(0).min_w(0).w_full().child(el);
  if (!crew.length) {
    const [title, hint] = !view.room.available ? view.roomLoading ? ["Loading crew…", ""] : ["Crew unavailable", view.room.error || "proj didn't answer."]
      : ["No crew yet", `Add one in a terminal: proj crew add ${p.slug} reviewer --from reviewer`];
    return body(view.empty(t, title, hint, !view.room.available && view.roomLoading));
  }
  const c = crewPicked(crew, view.selectedCrewId, wide);
  const list = () => div().id("t3-crew-rail-scroll").flex_1().min_h(0).overflow_y_scrollbar().child(v_flex().id("t3-crew-rail").pt(6).pb(12)
    .children(crewGroups(crew).map((g, i) => v_flex().id(`t3-crew-group-${g.key}`).flex_none().gap(2).when(i > 0, (el) => el.mt(8))
      .child(view.groupHead(t, g.title, g.crew.length)).children(g.crew.map((x) => railRow(view, t, x, wide && x.id === c?.id))))));
  const open = c && view.fileEdit?.inPlace && view.fileEdit.id.startsWith(`ctxfile:crew/${c.id}/`) ? view.fileEdit : null;
  // Keyed by crew, so each one opens at its top.
  const page = () => open ? view.editSheetView(t, open, cx)
    : div().id(`t3-crew-detail-scroll-${c.id}`).flex_1().min_h(0).w_full().overflow_y_scrollbar().child(detail(view, t, p, c, liveTerms, !wide));
  if (!wide) return body(c ? page() : list());
  return h_flex().id("t3-project-crew-body").flex_1().min_h(0).w_full().overflow_hidden()
    .child(h_flex().id("t3-crew-split").size_full().min_h(0).items_stretch().overflow_hidden()
      .child(v_flex().id("t3-crew-rail-wrap").w(Math.round(Math.min(360, Math.max(280, view.width * 0.32)))).flex_none().h_full().min_h(0).child(list()))
      .child(view.canvas(t, "t3-crew-pane").child(page())));
}
