// The Nexus page for nexus's Chief, which works across projects: who it is, what needs the person, what is under way and
// what comes next. A row goes to its Lead or its Inbox thread; a stopped Lead can be woken and a stuck request closed.
import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { home, run, terminals } from "herdr";
import { button } from "./button.js";
import { kbdBtn, kbdStop } from "./kbd.js";
import { alpha } from "./color.js";
import { isTerminalLive } from "./room-model.js";
import { chiefFace } from "./lists-filter.js";
import { t3Settings } from "./layout-settings.js";
import { STATUS_COLOR } from "./inspector.js";
import { badge, blank, dot } from "./parts.js";
import { TONE, card, note, quiet, readout, ruled, sectionWith } from "./settings-card.js";
import { itemWords, requestOf, whyFirst, whyFirstFull } from "./chief-model.js";
import { clockText, dayText } from "./schedule-model.js";
import { tipped } from "./tipped.js";
import { TEXT } from "./tokens.js";

const WORDS = { working: ["Working", STATUS_COLOR.running], blocked: ["Needs you", STATUS_COLOR.blocked], error: ["Failed", STATUS_COLOR.failed], done: ["Done", STATUS_COLOR.done] };
const MINUTE = 60000;
const iconPath = (name) => `mods/t3-project/icons/${name}.svg`;
const KIND_ICON = { reminder: "alarm-clock", crew: "repeat", job: "clock" };

/** Who the Chief is, over its tabs while its project isn't read: an older nexus has none. */
export function renderChiefHead(view, t, chief) {
  chief ??= { title: "", status: "", address: "", machine: null, folder: "" };
  const face = chiefFace(chief.title, t3Settings()), [word, color] = WORDS[chief.status] ?? ["Idle", t.dim], root = home();
  const folder = root && (chief.folder === root || chief.folder.startsWith(`${root}/`)) ? `~${chief.folder.slice(root.length)}` : chief.folder;
  // HAL keeps its own colours, so it's an image, as in the Inbox.
  const mark = face.icon === "hal" ? image("mods/t3-project/icons/chief-hal.svg").w(16).h(16).flex_none()
    : svg("mods/t3-project/icons/chief-shepherd.svg").size(16).flex_none().text_color(t.foreground);
  return v_flex().id("t3-project-chief-identity").flex_none().w_full().max_w(760).mx_auto().pl(21).pr(13).pt(8).pb(4)
    .child(h_flex().h(24).gap(8).min_w(0).items_center().child(mark)
      .child(div().flex_1().min_w(0).truncate().text_size(TEXT.title).font_semibold().child(face.title))
      .child(h_flex().flex_none().gap(6).items_center().text_size(TEXT.body).text_color(t.muted).child(dot(color)).child(word))
      .child(tipped(view, t, "t3-project-chief-refresh", "Refresh", kbdBtn(view, t, "t3-project-chief-refresh", button(t, "t3-project-chief-refresh", { icon: iconPath("refresh-cw"), label: "Refresh", act: (cx) => { view.load(cx, true); view.chiefState.refresh(cx); } })), { below: true })))
    .child(h_flex().pl(24).gap_x(8).min_w(0).text_size(TEXT.label).line_height("16px").text_color(t.dim)
      .child(div().flex_none().child(chief.address))
      .when(Boolean(chief.machine), (el) => el.child(div().flex_none().child(chief.machine)))
      .when(Boolean(folder), (el) => el.child(tipped(view, t, "t3-project-chief-folder", folder, div().min_w(0).truncate().child(folder), { shrink: true, below: true }))));
}

/** Where a press on a project's row or item goes: its live Lead, else its Inbox thread, else nowhere. */
export function chiefOpens(view, project, liveTerms) {
  if (!project) return null;
  const address = view.machine && project.lead && !project.lead.includes("/") ? `${view.machine}/${project.lead}` : project.lead;
  if (isTerminalLive(address, liveTerms)) return { tip: `Go to ${project.name}'s Lead (${project.lead})`, act: () => run("agent.focus", { terminal: address }) };
  return project.thread ? { tip: `Open ${project.name}'s Inbox thread`, act: () => view.openValidatedUrl(project.thread) } : null;
}

const pressable = (view, t, id, el, opens, label) => {
  if (!opens) return el;
  return kbdStop(view, t, id, el.cursor_pointer().hover((s) => s.bg(alpha(t.foreground, "0a")))
    .role("button").accessibility_label(`${opens.tip}: ${label}`).on_click((_e, cx) => opens.act(cx)), 8);
};
const problem = (id, text) => div().id(id).min_w(0).pl(24).text_size(TEXT.label).line_height("16px").text_color(TONE.bad).child(text);

/** `part` "needs" shows its whole title, as that is what the person has to read. `first` is why it comes first, if it does. */
const itemRow = (view, t, x, got, part, i, first, liveTerms) => (edge) => {
  const s = view.chiefState, id = `t3-chief-${part}-${i}`, soon = part === "next", w = itemWords(x, got.names, { soon }), ink = TONE[w.tone] ?? t.dim, about = w.about.join(" · ");
  const opens = chiefOpens(view, got.projects.find((p) => p.slug === x.project), liveTerms), request = requestOf(x.id), reply = s.replies.get(x.id)?.reply ?? "";
  const busy = s.busy.has(x.id), armed = s.armed === x.id, err = s.errors[x.id];
  const title = div().min_w(0).text_size(TEXT.title).line_height("18px").text_color(x.status === "paused" ? t.muted : t.foreground).child(x.title);
  const why = whyFirst(first), row = h_flex().min_w(0).gap(10).items_start()
    .child(h_flex().h(18).flex_none().items_center().child(svg(iconPath(KIND_ICON[x.kind] ?? "message-square")).size(14).flex_none().text_color(ink)))
    .child(v_flex().flex_1().min_w(0).gap(1)
      .child(part === "needs" ? title : tipped(view, t, `${id}-title`, x.title, title.truncate(), { shrink: true }))
      .child(h_flex().min_w(0).gap(6).text_size(TEXT.body).line_height("16px").text_color(t.dim)
        .when(soon && Boolean(w.clock), (el) => el.child(div().flex_none().text_color(t.muted).child(w.clock)))
        .child(tipped(view, t, `${id}-about`, about, div().min_w(0).truncate().child(about), { shrink: true }))))
    .child(h_flex().h(18).flex_none().gap(6).items_center()
      .when(Boolean(w.badge), (el) => el.child(badge(t, `${id}-status`, w.badge, { color: w.late ? TONE.warn : TONE[w.tone] })))
      .when(Boolean(w.time), (el) => el.child(tipped(view, t, `${id}-time`, soon ? "" : w.clock, readout(`${id}-time-text`, w.time, w.late ? TONE.warn : t.dim)))));
  return pressable(view, t, id, edge(v_flex().id(id)).min_w(0).px(12).py(8).gap(2), opens, x.title).child(row)
    .when(Boolean(why), (el) => el.child(h_flex().min_w(0).pl(24).text_size(TEXT.body).line_height("16px").text_color(t.dim)
      .child(tipped(view, t, `${id}-why`, whyFirstFull(first), div().min_w(0).child(`Why first: ${why}`), { grow: true }))))
    .when(Boolean(reply), (el) => el.child(div().id(`${id}-reply`).min_w(0).pl(24).text_size(TEXT.body).line_height("17px").text_color(t.muted).child(`Lead: ${reply}`)))
    .when(Boolean(request), (el) => el.child(h_flex().pl(18).pt(2).child(tipped(view, t, `${id}-close`, armed ? "It can't be reopened" : "Stop tracking this request",
      kbdBtn(view, t, `${id}-close`, button(t, `${id}-close`, { text: busy ? "Closing…" : armed ? "Press again to close" : "Close request", label: `Close request: ${x.title}`, size: "micro", surface: "card", color: armed ? TONE.bad : undefined, disabled: busy,
        act: (cx) => { cx.stop_propagation(); s.close(x.id, cx); } }), { size: "micro", disabled: busy })))))
    .when(Boolean(err), (el) => el.child(problem(`${id}-err`, err)));
};

const STATES = { "needs-iury": ["Needs you", "warn"], blocked: ["Blocked", "warn"], working: ["Working", "info"], stopped: ["Stopped", "dim"] };
const projectRow = (view, t, p, liveTerms) => (edge) => {
  const s = view.chiefState, id = `t3-chief-project-${p.slug}`, key = `wake:${p.slug}`, busy = s.busy.has(key), opens = chiefOpens(view, p, liveTerms);
  const live = Boolean(p.lead) && isTerminalLive(view.machine && !p.lead.includes("/") ? `${view.machine}/${p.lead}` : p.lead, liveTerms);
  const [word, tone] = STATES[p.state] ?? [live ? "Idle" : "Stopped", "dim"], about = p.question || p.blocked || p.summary;
  return pressable(view, t, id, edge(v_flex().id(id)).min_w(0).px(12).py(8).gap(2), opens, p.name)
    .child(h_flex().min_w(0).gap(10).items_center()
      .child(h_flex().w(14).flex_none().justify_center().child(dot(TONE[tone] ?? t.dim, { hollow: !live })))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(div().min_w(0).truncate().text_size(TEXT.title).line_height("18px").child(p.name))
        .when(Boolean(about), (el) => el.child(tipped(view, t, `${id}-about`, about, div().min_w(0).truncate().text_size(TEXT.body).line_height("16px").text_color(t.dim).child(about), { shrink: true }))))
      .child(readout(`${id}-state`, word, TONE[tone] ?? t.dim))
      .when(Boolean(p.thread) && live, (el) => el.child(tipped(view, t, `${id}-thread`, "Open its Inbox thread", kbdBtn(view, t, `${id}-thread`, button(t, `${id}-thread`, { icon: iconPath("inbox"), label: `Open ${p.name}'s Inbox thread`, surface: "card",
        act: (cx) => { cx.stop_propagation(); view.openValidatedUrl(p.thread); } })))))
      .when(!live, (el) => el.child(tipped(view, t, `${id}-wake`, `Start ${p.name}'s Lead`, kbdBtn(view, t, `${id}-wake`, button(t, `${id}-wake`, { text: busy ? "Waking…" : "Wake", icon: iconPath(busy ? "loader-circle" : "play"), label: `Wake ${p.name}'s Lead`, variant: "outline", surface: "card", disabled: busy,
        act: (cx) => { cx.stop_propagation(); s.wake(p.slug, cx); } }), { disabled: busy })))))
    .when(Boolean(s.errors[key]), (el) => el.child(problem(`${id}-err`, s.errors[key])));
};

function gapsCard(t, gaps) {
  return card(t, "t3-chief-gaps", [v_flex().px(12).py(8).gap(2).min_w(0).text_size(TEXT.body).line_height("17px")
    .child(div().text_color(TONE.warn).child("This overview is incomplete"))
    .children(gaps.map((text, i) => div().id(`t3-chief-gap-${i}`).min_w(0).text_color(t.muted).child(text)))]);
}

function overview(view, t, liveTerms) {
  const s = view.chiefState, got = s.answer, empty = (icon, title, hint, color) => [blank(t, "t3-chief-none", { icon: iconPath(icon), inline: true, color, title, hint })];
  const items = got?.kind === "ok" && got.projects.length + got.needs.length + got.active.length + got.next.length > 0, why = s.problem.replace(/\.$/, "");
  // An old answer with nothing in it can't say there is nothing now.
  if (s.problem && !items) return empty("circle-dashed", "Couldn't read the overview", `${why}.`);
  if (!got) return empty("loader-circle", "Reading the overview…", "", t.working);
  const stale = s.problem && note(t, "t3-chief-stale", `Couldn't refresh: ${why}. Last read ${dayText(s.answeredAt)} ${clockText(s.answeredAt)}.`);
  if (got.kind === "legacy") return empty("nexus-warp", "No overview from this nexus", "Update nexus to see what needs you, what is in progress and what is coming up.");
  if (got.kind === "newer") return empty("nexus-warp", "This nexus is newer than this page", "Update Herdr Inbox to read its overview.");
  const partial = got.gaps.length > 0, gaps = partial && gapsCard(t, got.gaps);
  if (!partial && !items && !got.scope.length) return empty("circle-check", "All clear", "Nothing needs you, nothing is in progress and nothing is coming up.");
  const first = s.current() ? got.first : null;
  const section = (part, title, items, none, ...below) => sectionWith(t, `t3-chief-${part}`, title, [items.length > 0 && readout(`t3-chief-${part}-count`, String(items.length), t.dim)],
    ruled(t, `t3-chief-${part}-card`, items.length ? items.map((x, i) => itemRow(view, t, x, got, part, i, x.id === first?.id ? first : null, liveTerms)) : [quiet(t, `t3-chief-${part}-none`, partial ? "None reported, but not everything could be read." : stale ? "None at the last read." : none)]), ...below);
  return [stale, gaps, section("needs", "Needs you", got.needs, "Nothing needs you."), section("active", "In progress", got.active, "Nothing is in progress."),
    got.projects.length > 0 && sectionWith(t, "t3-chief-projects", "Projects", [readout("t3-chief-projects-count", String(got.projects.length), t.dim)], ruled(t, "t3-chief-projects-card", got.projects.map((p) => projectRow(view, t, p, liveTerms)))),
    section("next", "Coming up", got.next, "Nexus has nothing coming up.", ...got.scope.map((text, i) => note(t, `t3-chief-scope-${i}`, text)))];
}

/** The Overview tab's page. */
export function renderChief(view, t) {
  // Its times are in minutes, so a drawn page is good for one.
  view.reminderClock = Date.now() + MINUTE;
  return div().id("t3-project-chief").flex_1().min_h(0).w_full().overflow_y_scrollbar()
    .child(v_flex().id("t3-project-chief-page").w_full().min_w(0).max_w(760).mx_auto().pt(12).pb(28).gap(20).children(overview(view, t, terminals()).filter(Boolean)));
}
