// The Press tab: Press's two schedules and its editions on a rail, and the picked edition's page beside them (press.js).
// Narrow, the rail comes first and a picked edition takes its place, with a way back.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { button } from "./button.js";
import { alpha } from "./color.js";
import { blank, segmented } from "./parts.js";
import { markdownProse } from "./prose.js";
import { ageText, TONE, toggleSwitch } from "./crew-view.js";
import { tipped } from "./tipped.js";
import { crewIsScheduled, crewScheduleOn, scheduleTip, untilText } from "./room-model.js";
import { PRESS_JOBS, PRESS_SCOPES, editionLabel, lastRun, runNote, scheduleLine } from "./press-model.js";

const MOD = "mods/t3-project";
const iso = (ms) => new Date(ms).toISOString();
const until = (ms) => untilText(iso(ms));

function runButton(view, t, id, spec, size, variant, text = "Run now") {
  const press = view.press, busy = press.running(spec.id), other = !busy && press.anyRunning(), missing = press.loaded && !press.data.bins[spec.name];
  const tip = busy ? "Writing now; its editions show here when it ends" : missing ? `${spec.name} isn't installed here` : other ? "Another Press run is active"
    : spec.id === "daily" ? "Write every day that has no Front Page yet, up to 7" : "Write the last full week";
  return tipped(view, t, id, tip, button(t, id, { text: busy ? "Running…" : text, icon: `${MOD}/icons/${busy ? "loader-circle" : "play"}.svg`, label: `${text}: ${spec.title}`, size, variant, surface: "card",
    disabled: busy || other || missing || !press.loaded, act: (cx) => press.start(spec.id, cx) }));
}

function jobCard(view, t, spec) {
  const press = view.press, job = press.jobs?.[spec.id] ?? null, manual = press.data.runs[spec.name], id = `t3-press-${spec.id}`;
  const last = lastRun(press.history[spec.id], manual), error = press.errors[spec.id] || (last?.tone === "bad" || manual?.code === 0 ? runNote(manual) : "");
  const busy = press.busy.has(`job:${spec.id}`), missing = !job && !press.data.bins[spec.name], down = press.loaded && !press.jobs;
  const tip = busy ? "Updating schedule…" : down ? "Scheduler unavailable" : missing && press.loaded ? `${spec.name} isn't installed here` : `Turn ${spec.title} ${job?.on ? "off" : "on"}`;
  return v_flex().id(id).min_w(0).px(10).py(8).gap(2)
    .child(h_flex().gap(8).min_w(0).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(13).font_medium().child(spec.title))
      .child(toggleSwitch(view, t, `${id}-toggle`, { on: Boolean(job?.on), label: tip, locked: busy || down || missing || !press.loaded, act: (cx) => press.toggle(spec.id, cx) })))
    .child(h_flex().gap(8).min_w(0).items_center()
      .child(v_flex().flex_1().min_w(0).text_size(11).line_height("16px").text_color(t.dim)
        .child(tipped(view, t, `${id}-when`, scheduleTip(job?.schedule || spec.schedule), div().min_w(0).truncate().child(!press.loaded ? "Reading…" : down ? "Scheduler unavailable" : scheduleLine(spec, job, until)), { shrink: true }))
        .child(h_flex().id(`${id}-last`).gap(3).min_w(0)
          .child(div().flex_none().child(last ? `Last run ${ageText(iso(last.at))}` : "No runs yet"))
          .when(Boolean(last), (el) => el.child(div().min_w(0).truncate().text_color(last.tone === "good" || last.tone === "dim" ? t.dim : TONE[last.tone]).child(`· ${last.word}`)))))
      .child(runButton(view, t, `${id}-run`, spec, "micro", "outline")))
    .when(Boolean(error), (el) => el.child(div().id(`${id}-note`).min_w(0).text_size(11).text_color(press.errors[spec.id] || last?.tone === "bad" ? TONE.bad : t.dim).child(error)));
}

/** A quiet line that opens another tab: what it is, how it stands, and where it goes. */
export function tabLink(view, t, id, { icon, text, label, act }) {
  return h_flex().id(id).h(32).flex_none().mx(8).px(10).gap(8).min_w(0).items_center().rounded(8).cursor_pointer().text_size(12).text_color(t.muted).hover((s) => s.bg(alpha(t.foreground, "08")))
    .role("button").accessibility_label(`${label}: ${text}`)
    .on_click((_e, cx) => { act(cx); cx.notify(); })
    .child(svg(`${MOD}/icons/${icon}.svg`).size(14).flex_none().text_color(t.dim))
    .child(div().flex_1().min_w(0).truncate().child(text))
    .child(div().flex_none().text_color(t.foreground).child(label))
    .child(svg(`${MOD}/icons/chevron-right.svg`).size(12).flex_none().text_color(t.dim));
}
function crewLink(view, t) {
  const crew = view.room.crew, on = crew.filter((c) => crewIsScheduled(c) && crewScheduleOn(c) && !c.paused).length;
  const text = !view.room.available ? "Crew" : `${crew.length} role${crew.length === 1 ? "" : "s"} · ${on} scheduled`;
  return tabLink(view, t, "t3-press-crew", { icon: "repeat", text, label: "Open Crew", act: (cx) => view.setTab("crew", cx) });
}
/** Press in one line, for the Crew tab. */
export function pressLink(view, t) {
  const press = view.press, latest = press.data.editions.front[0], job = press.jobs?.daily;
  const text = !press.loaded ? "Daily Press" : [press.jobs ? `Daily ${job?.on ? "on" : "off"}` : "Daily", latest ? `latest ${editionLabel(latest.key)}` : "no editions yet"].join(" · ");
  return tabLink(view, t, "t3-crew-press", { icon: "newspaper", text, label: "Open Press", act: (cx) => view.setTab("press", cx) });
}

function editionRow(view, t, e, picked) {
  const id = `t3-press-edition-${e.scope}-${e.key}`, label = editionLabel(e.key);
  return view.rowShell(t, id, picked).gap(2).cursor_pointer()
    .role("button").accessibility_label([label, e.headline].filter(Boolean).join(": "))
    .on_click((_e, cx) => view.press.pick(e, cx))
    .child(div().id(`${id}-date`).min_w(0).truncate().text_size(11).text_color(t.dim).child(label))
    .child(div().id(`${id}-headline`).min_w(0).text_size(13).line_height("18px").text_color(picked ? t.foreground : t.muted).child(e.headline || "Untitled edition"));
}

function noEditions(view, t, p, inline) {
  const press = view.press, daily = PRESS_JOBS[0], weekly = PRESS_JOBS[1];
  if (!press.loaded) return blank(t, "t3-press-empty", { icon: `${MOD}/icons/loader-circle.svg`, color: t.working, title: "Reading editions…", inline });
  if (press.problem) return blank(t, "t3-press-empty", { icon: `${MOD}/icons/newspaper.svg`, title: "Couldn't read the editions", hint: press.problem, inline });
  const [title, hint, spec] = press.scope === "project" ? [`No journal for ${p.name || p.slug} yet`, "It gets a page on each day it had a real change.", daily]
    : press.scope === "weekly" ? ["No Weekly Edition yet", "It is written from a finished week's Front Pages.", weekly] : ["No Front Page yet", "One page a day, across every project.", daily];
  const front = press.scope !== "front" && press.data.editions.front.length > 0;
  return blank(t, "t3-press-empty", { icon: `${MOD}/icons/newspaper.svg`, title, hint, inline })
    .child(h_flex().pt(4).gap(6).flex_wrap().justify_center()
      .child(runButton(view, t, "t3-press-empty-run", spec, "xs", front ? "outline" : "primary", `Run ${spec.title}`))
      .when(front, (el) => el.child(button(t, "t3-press-empty-front", { text: "Switch to Front Page", size: "xs", variant: "primary", surface: "card", act: (cx) => press.setScope("front", cx) }))));
}

function rail(view, t, p, wide) {
  const press = view.press, list = press.list(), current = press.current();
  return div().id("t3-press-rail-scroll").flex_1().min_h(0).overflow_y_scrollbar().child(v_flex().id("t3-press-rail").pt(8).pb(12).gap(4)
    .child(v_flex().id("t3-press-jobs").flex_none().mx(8).rounded(8).bg(alpha(t.foreground, "08"))
      .child(jobCard(view, t, PRESS_JOBS[0]))
      .child(div().h(1).mx(10).bg(alpha(t.foreground, "0d")))
      .child(jobCard(view, t, PRESS_JOBS[1])))
    .child(crewLink(view, t))
    .child(div().flex_none().mx(8).mt(4).mb(2).child(segmented(t, "t3-press-scopes", { items: PRESS_SCOPES.map(([key, label]) => ({ key, label })), value: press.scope, fill: true,
      cellId: (key) => `t3-press-scope-${key}`, pick: (key, cx) => press.setScope(key, cx) })))
    .children(list.map((e) => editionRow(view, t, e, wide && e === current)))
    .when(!list.length && wide, (el) => el.child(div().id("t3-press-none").px(18).py(6).text_size(12).text_color(t.dim).child(press.loaded ? "None yet" : "Reading…")))
    .when(!list.length && !wide, (el) => el.child(noEditions(view, t, p, true))));
}

function reader(view, t, e, wide) {
  const press = view.press, page = press.page, html = press.asPage(e), away = html && press.away(), older = press.beside(1), newer = press.beside(-1);
  const icon = (id, glyph, label, act, disabled = false) => tipped(view, t, `t3-press-${id}`, label, button(t, `t3-press-${id}`, { icon: `${MOD}/icons/${glyph}.svg`, label, disabled, surface: "card", hot: view.hot === `t3-press-${id}`, act }), { below: true });
  const node = { id: `press:${e.id}`, kind: "file", name: `${editionLabel(e.key)} (Press)`, path: e.html || e.md, exists: true, data: {} }, annotating = view.browser.annotating && view.crewActed.annotate === node.id;
  const bar = h_flex().id("t3-press-bar").h(36).px(8).gap(4).flex_none().items_center().border_b(1).border_color(alpha(t.border, "b0"))
    .when(!wide, (el) => el.child(button(t, "t3-press-back", { text: "Press", icon: `${MOD}/icons/arrow-left.svg`, label: "Back to the editions", size: "xs", act: (cx) => press.back(cx) })))
    .child(icon("older", "chevron-left", older ? `Previous: ${editionLabel(older.key)}` : "No earlier edition", (cx) => press.pick(older, cx), !older))
    .child(icon("newer", "chevron-right", newer ? `Next: ${editionLabel(newer.key)}` : "No later edition", (cx) => press.pick(newer, cx), !newer))
    .child(div().id("t3-press-title").flex_1().min_w(0).px(4).truncate().text_size(12).font_medium().child(away ? page.nav.title || page.nav.url : editionLabel(e.key)))
    .when(away, (el) => el.child(button(t, "t3-press-return", { text: "Back to edition", size: "xs", surface: "card", act: (cx) => press.retry(cx) })))
    .child(icon("refresh", page.loading && html ? "loader-circle" : "refresh-cw", "Refresh", (cx) => press.reload(cx)))
    .when(!away && view.browser.canAct("annotate", node), (el) => el.child(icon("annotate", annotating ? "loader-circle" : "plannotator", "Annotate in Plannotator", (cx) => view.crewDocAction("annotate", node, cx))))
    .when(!view.machine, (el) => el.child(icon("zen", "external-link", "Open in Zen Browser", () => press.openOut())));
  const text = press.text?.id === `${e.id}@${e.stamp}` ? press.text.text : null;
  const body = !html
    ? div().id(`t3-press-text-${e.scope}-${e.key}`).flex_1().min_h(0).w_full().overflow_y_scrollbar().child(v_flex().w_full().max_w(760).mx_auto().px(24).pt(20).pb(28)
      .child(text ? markdownProse("t3-press-md", text, { color: alpha(t.foreground, "d9") })
        : div().id("t3-press-text-none").text_size(12).text_color(t.dim).child(!e.md ? "This edition has only a web page, which can't be shown from another machine." : text === null ? "Reading…" : "This edition is empty.")))
    : page.error
      ? blank(t, "t3-press-error", { icon: `${MOD}/icons/newspaper.svg`, color: TONE.bad, title: "Couldn't show this page", hint: page.error })
        .child(h_flex().pt(4).gap(6)
          .child(button(t, "t3-press-retry", { text: "Retry", size: "xs", variant: "primary", surface: "card", act: (cx) => press.retry(cx) }))
          .when(Boolean(e.md), (el) => el.child(button(t, "t3-press-as-text", { text: "Read as text", size: "xs", variant: "outline", surface: "card", act: (cx) => press.showText(cx) }))))
      : page.area(t, "t3-press-page");
  return v_flex().id("t3-press-reader").size_full().min_h(0).child(bar).child(body);
}

export function renderPressTab(view, t, p) {
  const press = view.press, wide = press.wide(), e = press.current(), body = v_flex().id("t3-project-press-body").flex_1().min_h(0).min_w(0).w_full();
  if (!wide) return body.child(press.opened && e ? reader(view, t, e, false) : rail(view, t, p, false));
  return body.overflow_hidden().child(h_flex().id("t3-press-split").size_full().min_h(0).items_stretch().overflow_hidden()
    .child(v_flex().id("t3-press-rail-wrap").w(Math.round(Math.min(360, Math.max(300, view.width * 0.3)))).flex_none().h_full().min_h(0).child(rail(view, t, p, true)))
    .child(view.canvas(t, "t3-press-pane").child(e ? reader(view, t, e, true) : noEditions(view, t, p, false))));
}
