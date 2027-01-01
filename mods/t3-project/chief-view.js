// The Nexus page for nexus's Chief, which works across projects: who it is, what needs the person, what is under way and
// what comes next. It only tells: nothing here can be pressed.
import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { home } from "herdr";
import { chiefFace } from "./lists-filter.js";
import { t3Settings } from "./layout-settings.js";
import { STATUS_COLOR } from "./inspector.js";
import { badge, blank, dot } from "./parts.js";
import { card, note, quiet, readout, ruled, sectionWith } from "./settings-card.js";
import { TONE } from "./crew-view.js";
import { itemWords, whyFirst } from "./chief-model.js";
import { clockText, dayText } from "./schedule-model.js";
import { tipped } from "./tipped.js";
import { TEXT } from "./tokens.js";

const WORDS = { working: ["Working", STATUS_COLOR.running], blocked: ["Needs you", STATUS_COLOR.blocked], error: ["Failed", STATUS_COLOR.failed], done: ["Done", STATUS_COLOR.done] };
const MINUTE = 60000;
const iconPath = (name) => `mods/t3-project/icons/${name}.svg`;
const KIND_ICON = { reminder: "alarm-clock", crew: "repeat", job: "clock" };

function identity(view, t, chief) {
  const face = chiefFace(chief.title, t3Settings()), [word, color] = WORDS[chief.status] ?? ["Idle", t.dim], root = home();
  const folder = root && (chief.folder === root || chief.folder.startsWith(`${root}/`)) ? `~${chief.folder.slice(root.length)}` : chief.folder;
  // HAL keeps its own colours, so it's an image, as in the Inbox.
  const mark = face.icon === "hal" ? image("mods/t3-project/icons/chief-hal.svg").w(16).h(16).flex_none()
    : svg("mods/t3-project/icons/chief-shepherd.svg").size(16).flex_none().text_color(t.foreground);
  return v_flex().id("t3-project-chief-identity").flex_none().w_full().max_w(760).mx_auto().pl(21).pr(13).pt(8).pb(4)
    .child(h_flex().h(24).gap(8).min_w(0).items_center().child(mark)
      .child(div().flex_1().min_w(0).truncate().text_size(TEXT.title).font_semibold().child(face.title))
      .child(h_flex().flex_none().gap(6).items_center().text_size(TEXT.body).text_color(t.muted).child(dot(color)).child(word)))
    .child(h_flex().pl(24).gap_x(8).min_w(0).text_size(TEXT.label).line_height("16px").text_color(t.dim)
      .child(div().flex_none().child(chief.address))
      .when(Boolean(chief.machine), (el) => el.child(div().flex_none().child(chief.machine)))
      .when(Boolean(folder), (el) => el.child(tipped(view, t, "t3-project-chief-folder", folder, div().min_w(0).truncate().child(folder), { shrink: true, below: true }))));
}

/** `part` "needs" shows its whole title, as that is what the person has to read. `first` is why it comes first, if it does. */
const itemRow = (view, t, x, names, part, i, first) => (edge) => {
  const id = `t3-chief-${part}-${i}`, soon = part === "next", w = itemWords(x, names, { soon }), ink = TONE[w.tone] ?? t.dim, about = w.about.join(" · ");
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
  return edge(v_flex().id(id)).min_w(0).px(12).py(8).gap(1).child(row)
    .when(Boolean(why), (el) => el.child(h_flex().min_w(0).pl(24).text_size(TEXT.body).line_height("16px").text_color(t.dim)
      .child(tipped(view, t, `${id}-why`, whyFirst(first, Date.now(), true), div().min_w(0).truncate().child(`Why first: ${why}`), { shrink: true }))));
};

function gapsCard(t, gaps) {
  return card(t, "t3-chief-gaps", [v_flex().px(12).py(8).gap(2).min_w(0).text_size(TEXT.body).line_height("17px")
    .child(div().text_color(TONE.warn).child("This overview is incomplete"))
    .children(gaps.map((text, i) => div().id(`t3-chief-gap-${i}`).min_w(0).text_color(t.muted).child(text)))]);
}

function overview(view, t) {
  const s = view.chiefState, got = s.answer, empty = (icon, title, hint, color) => [blank(t, "t3-chief-none", { icon: iconPath(icon), inline: true, color, title, hint })];
  const items = got?.kind === "ok" && got.needs.length + got.active.length + got.next.length > 0, why = s.problem.replace(/\.$/, "");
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
    ruled(t, `t3-chief-${part}-card`, items.length ? items.map((x, i) => itemRow(view, t, x, got.names, part, i, x.id === first?.id ? first : null)) : [quiet(t, `t3-chief-${part}-none`, partial ? "None reported, but not everything could be read." : stale ? "None at the last read." : none)]), ...below);
  return [stale, gaps, section("needs", "Needs you", got.needs, "Nothing needs you."), section("active", "In progress", got.active, "Nothing is in progress."), section("next", "Coming up", got.next, "Nexus has nothing coming up.", ...got.scope.map((text, i) => note(t, `t3-chief-scope-${i}`, text)))];
}

/** @param {any} view @param {any} t @param {{ address: string, title: string, status: string, machine: string | null, folder: string }} chief */
export function renderChief(view, t, chief) {
  // Its times are in minutes, so a drawn page is good for one.
  view.reminderClock = Date.now() + MINUTE;
  return v_flex().id("t3-project-chief").size_full().min_h(0)
    .child(identity(view, t, chief))
    .child(div().id("t3-project-chief-scroll").flex_1().min_h(0).w_full().overflow_y_scrollbar()
      .child(v_flex().id("t3-project-chief-page").w_full().min_w(0).max_w(760).mx_auto().pt(12).pb(28).gap(20).children(overview(view, t).filter(Boolean))));
}
