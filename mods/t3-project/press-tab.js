// The Press tab: Press's two schedules and its editions on a rail, and the picked edition's page beside them (press.js).
// Narrow, the rail comes first and a picked edition takes its place, with a way back.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Textarea } from "gpui-base";
import { button, DISABLED } from "./button.js";
import { alpha } from "./color.js";
import { blank, sectionLabel, segmented } from "./parts.js";
import { markdownProse } from "./prose.js";
import { ageText, TONE, toggleSwitch } from "./crew-view.js";
import { tipped } from "./tipped.js";
import { crewIsScheduled, crewScheduleOn, scheduleTip, untilText } from "./room-model.js";
import { PRESS_JOBS, PRESS_SCOPES, PRESS_TEMPLATES, editionLabel, lastRun, promptLabel, runNote, runText, scheduleText } from "./press-model.js";

const MOD = "mods/t3-project";
const iso = (ms) => new Date(ms).toISOString();
const until = (ms) => untilText(iso(ms));

const hairline = (t) => alpha(t.foreground, "14");
/** Settings rows in one ruled card, a line between each two. */
const card = (t, id, rows) => v_flex().id(id).flex_none().mx(8).min_w(0).rounded(8).border(1).border_color(hairline(t)).bg(alpha(t.foreground, "06"))
  .children(rows.flatMap((row, i) => (i ? [div().h(1).flex_none().bg(hairline(t)), row] : [row])));
// Its words stand over the rows' own: the card's margin, border and padding.
const section = (t, title, ...body) => v_flex().flex_none().min_w(0).gap(8).child(div().px(21).child(sectionLabel(t, title))).children(body);

/** Starts a job's program. Without `text` it is the icon alone. */
function runButton(view, t, id, spec, { text = "", ...look } = /** @type {{ text?: string, variant?: "primary" | "outline" }} */ ({})) {
  const press = view.press, busy = press.running(spec.id), other = !busy && press.anyRunning(), missing = press.loaded && !press.data.bins[spec.name];
  const does = spec.id === "daily" ? "writes every day that has no Front Page yet, up to 7" : "writes the last full week", name = `Run ${spec.title} now`;
  const tip = busy ? `${spec.title} is running; its editions show here when it ends` : missing ? `${spec.name} isn't installed here` : other ? "Another Press run is active" : `${name}: ${does}`;
  return tipped(view, t, id, tip, button(t, id, { text: text && (busy ? "Running…" : text), icon: `${MOD}/icons/${busy ? "loader-circle" : "play"}.svg`, label: busy ? `${spec.title} is running` : name, surface: "card",
    color: busy ? t.working : undefined, hot: view.hot === id, disabled: busy || other || missing || !press.loaded, act: (cx) => press.start(spec.id, cx), ...look }));
}

const PROMPT_ABOUT = {
  daily: "Guides every Front Page and the project journals written with it.",
  weekly: "Guides the Weekly Edition.",
  project: "Guides only this project's part of the daily pages, on top of the Daily Press prompt.",
};

const PROMPTS = [["daily", "Daily"], ["weekly", "Weekly"], ["project", "This project"]];

/** Which prompt is in use, or what just happened to it; a click opens its editor. */
function promptRow(view, t, target, label, name, i) {
  const press = view.press, id = `t3-press-prompt-${target}`, said = press.said?.target === target ? press.said : null, bad = said ? said.bad : Boolean(press.config.error);
  const text = !press.loaded ? "Reading…" : said ? said.text : press.config.error ? "Can't read press.json" : promptLabel(press.promptIn(target));
  const can = press.canPrompt(), open = press.form?.target === target;
  return h_flex().id(id).h(38).px(12).gap(8).min_w(0).items_center().when(i === 0, (el) => el.rounded_t(8)).when(i === PROMPTS.length - 1, (el) => el.rounded_b(8))
    .when(open, (el) => el.bg(alpha(t.foreground, "12")))
    .role("button").accessibility_label(`Edit prompt: ${name}. ${text}`)
    .when(can, (el) => el.cursor_pointer().when(!open, (row) => row.hover((s) => s.bg(alpha(t.foreground, "0a")))).on_click((_e, cx) => press.openPrompt(target, cx)))
    .child(tipped(view, t, `${id}-about`, view.machine ? "On another machine: edit it there" : PROMPT_ABOUT[target], div().flex_none().text_size(13).child(label)))
    .child(div().flex_1())
    .child(tipped(view, t, `${id}-label`, said ? said.text : press.config.error, div().min_w(0).truncate().text_size(12).text_color(bad ? TONE.bad : said ? t.muted : t.dim).child(text), { shrink: true }))
    .when(Boolean(said?.undo), (el) => el.child(button(t, `${id}-undo`, { text: "Undo", label: `Undo: ${name}`, size: "micro", variant: "plain", surface: "card", act: (cx) => { cx.stop_propagation(); press.undoReset(cx); } })
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())))
    .child(svg(`${MOD}/icons/chevron-right.svg`).size(12).flex_none().text_color(t.dim).when(!can, (el) => el.opacity(DISABLED)));
}

function promptForm(view, t, p, back) {
  const press = view.press, form = press.form, id = "t3-press-form", saving = Boolean(form.saving), used = press.promptIn(form.target);
  const title = form.target === "project" ? `${p.name || p.slug} prompt` : `${PRESS_JOBS.find((x) => x.id === form.target).title} prompt`;
  const act = (name, text, busy, variant, disabled, run) => button(t, `${id}-${name}`, { text: form.saving === name ? busy : text, icon: form.saving === name ? `${MOD}/icons/loader-circle.svg` : undefined, size: "compact", variant, surface: "card", disabled: saving || disabled, act: run });
  return v_flex().id(id).w_full().min_w(0).max_w(680).px(back ? 0 : 12).pt(20).pb(28).gap(20)
    .child(v_flex().min_w(0).px(21).gap(4)
      .child(div().id(`${id}-title`).text_size(18).line_height("24px").font_semibold().child(title))
      .child(div().id(`${id}-about`).text_size(12).line_height("18px").text_color(t.dim).child(PROMPT_ABOUT[form.target])))
    .child(section(t, "Start from a template", card(t, `${id}-templates`, [h_flex().p(8).gap(4).flex_wrap()
      .children(PRESS_TEMPLATES.map((x) => view.pill(t, `${id}-template-${x.id}`, x.label, null, form.template === x.id, (cx) => press.useTemplate(x.id, cx))))])))
    .child(section(t, "Prompt", card(t, `${id}-prompt`, [
      div().id(`${id}-text`).h(280).w_full().px(12).py(10).child(Textarea.new(form.text).size_full().text_size(12).text_color(t.foreground)),
      h_flex().min_h(36).pl(12).pr(8).py(6).gap(8).items_center()
        .child(div().id(`${id}-hint`).flex_1().min_w(0).text_size(11).line_height("16px").text_color(t.dim).child(press.config.error ? "Nothing is saved until press.json can be read." : used ? `In use: ${promptLabel(used)}` : "In use: Press's own default. Save to replace it."))
        .when(Boolean(form.kept), (el) => el.child(button(t, `${id}-restore`, { text: "Restore your text", size: "micro", variant: "plain", surface: "card", disabled: saving, act: (cx) => press.restore(cx) })))])))
    .child(v_flex().mx(8).gap(12)
      .when(Boolean(form.error), (el) => el.child(div().id(`${id}-err`).px(13).text_size(12).line_height("18px").text_color(TONE.bad).child(form.error)))
      .child(h_flex().gap(8).items_center()
        .child(act("reset", "Reset to default", "Resetting…", "ghost", !form.was, (cx) => press.resetPrompt(cx)).ml(5))
        .child(div().flex_1())
        .child(act("cancel", "Cancel", "Cancel", "outline", false, (cx) => press.closeForm(cx)))
        .child(act("save", "Save", "Saving…", "primary", false, (cx) => press.savePrompt(cx)))));
}

/** One schedule: its name over when it runs and how it last went, then Run now and its switch. */
function jobRow(view, t, spec) {
  const press = view.press, job = press.jobs?.[spec.id] ?? null, manual = press.data.runs[spec.name], id = `t3-press-${spec.id}`, age = (ms) => ageText(iso(ms));
  const last = lastRun(press.history[spec.id], manual), failed = Boolean(press.errors[spec.id]) || last?.tone === "bad", error = press.errors[spec.id] || (failed || manual?.code === 0 ? runNote(manual) : "");
  const busy = press.busy.has(`job:${spec.id}`), missing = !job && !press.data.bins[spec.name], down = press.loaded && !press.jobs, running = press.running(spec.id);
  const tip = busy ? "Updating schedule…" : down ? "Scheduler unavailable" : missing && press.loaded ? `${spec.name} isn't installed here` : `Turn ${spec.title} ${job?.on ? "off" : "on"}`;
  const more = !press.loaded || down ? "" : [job?.on ? job.next && `Next run ${until(job.next)}` : "Off: it runs only when you start it", last && `Last run ${age(last.at)}: ${last.word}`, scheduleTip(job?.schedule || spec.schedule)].filter(Boolean).join(" · ");
  return v_flex().id(id).min_w(0).px(12).py(10).gap(6)
    .child(h_flex().gap(12).min_w(0).items_center()
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().min_w(0).truncate().text_size(13).line_height("18px").font_medium().child(spec.title))
        .child(tipped(view, t, `${id}-when`, more, h_flex().min_w(0).text_size(12).line_height("16px").text_color(t.dim)
          .child(div().flex_none().child(!press.loaded ? "Reading…" : down ? "Scheduler unavailable" : scheduleText(spec, job)))
          .when(press.loaded, (el) => el.child(div().flex_none().whitespace_nowrap().child("\u00a0·\u00a0"))
            .child(div().id(`${id}-last`).min_w(0).truncate().when(!running && ["warn", "bad"].includes(last?.tone), (e) => e.text_color(TONE[last.tone])).child(runText(last, running, age)))), { shrink: true })))
      .child(h_flex().flex_none().gap(8).items_center()
        .child(runButton(view, t, `${id}-run`, spec))
        .child(toggleSwitch(view, t, `${id}-toggle`, { on: Boolean(job?.on), label: tip, locked: busy || down || missing || !press.loaded, act: (cx) => press.toggle(spec.id, cx) }))))
    .when(Boolean(error), (el) => el.child(div().id(`${id}-note`).min_w(0).text_size(11).line_height("16px").text_color(failed ? TONE.bad : t.dim).child(error)));
}

/** A quiet line that opens another tab: what it is, how it stands, and where it goes. `ruled`: a card, as the settings rows beside it. */
export function tabLink(view, t, id, { icon, text, label, act, ruled = false }) {
  return h_flex().id(id).h(ruled ? 40 : 32).flex_none().mx(8).px(ruled ? 12 : 10).gap(8).min_w(0).items_center().rounded(8).cursor_pointer().text_size(12).text_color(ruled ? t.foreground : t.muted)
    .when(ruled, (el) => el.border(1).border_color(hairline(t)).bg(alpha(t.foreground, "06"))).hover((s) => s.bg(alpha(t.foreground, ruled ? "0f" : "08")))
    .role("button").accessibility_label(`${label}: ${text}`)
    .on_click((_e, cx) => { act(cx); cx.notify(); })
    .child(svg(`${MOD}/icons/${icon}.svg`).size(14).flex_none().text_color(t.dim))
    .child(div().flex_1().min_w(0).truncate().child(text))
    .child(div().flex_none().text_color(ruled ? t.dim : t.foreground).child(label))
    .child(svg(`${MOD}/icons/chevron-right.svg`).size(12).flex_none().text_color(t.dim));
}
function crewLink(view, t) {
  const crew = view.room.crew, on = crew.filter((c) => crewIsScheduled(c) && crewScheduleOn(c) && !c.paused).length;
  const text = !view.room.available ? "Crew" : `${crew.length} role${crew.length === 1 ? "" : "s"} · ${on} scheduled`;
  return tabLink(view, t, "t3-press-crew", { icon: "repeat", text, label: "Open Crew", ruled: true, act: (cx) => view.setTab("crew", cx) });
}
/** Press in one line, for the Crew tab. */
export function pressLink(view, t) {
  const press = view.press, latest = press.data.editions.front[0], job = press.jobs?.daily;
  const text = !press.loaded ? "Daily Press" : [press.jobs ? `Daily ${job?.on ? "on" : "off"}` : "Daily", latest ? `latest ${editionLabel(latest.key)}` : "no editions yet"].join(" · ");
  return tabLink(view, t, "t3-crew-press", { icon: "newspaper", text, label: "Open Press", act: (cx) => view.setTab("press", cx) });
}

function editionRow(view, t, e, picked) {
  const id = `t3-press-edition-${e.scope}-${e.key}`, label = editionLabel(e.key);
  return view.rowShell(t, id, picked).px(12).py(10).gap(4).border(1).border_color(picked ? hairline(t) : "#00000000").cursor_pointer()
    .role("button").accessibility_label([label, e.headline].filter(Boolean).join(": "))
    .on_click((_e, cx) => view.press.pick(e, cx))
    .child(div().id(`${id}-date`).min_w(0).truncate().text_size(11).text_color(picked ? t.muted : t.dim).child(label))
    .child(div().id(`${id}-headline`).min_w(0).text_size(13).line_height("18px").font_medium().text_color(picked ? t.foreground : alpha(t.foreground, "cc")).child(e.headline || "Untitled edition"));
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
      .child(runButton(view, t, "t3-press-empty-run", spec, { text: `Run ${spec.title}`, variant: front ? "outline" : "primary" }))
      .when(front, (el) => el.child(button(t, "t3-press-empty-front", { text: "Switch to Front Page", size: "xs", variant: "primary", surface: "card", act: (cx) => press.setScope("front", cx) }))));
}

function rail(view, t, p, wide) {
  const press = view.press, list = press.list(), current = press.current();
  return div().id("t3-press-rail-scroll").flex_1().min_h(0).overflow_y_scrollbar().child(v_flex().id("t3-press-rail").pt(12).pb(16).gap(20)
    .child(section(t, "Schedules", card(t, "t3-press-jobs", PRESS_JOBS.map((spec) => jobRow(view, t, spec)))))
    .child(section(t, "Prompts", card(t, "t3-press-prompts", PROMPTS.map(([target, label], i) => promptRow(view, t, target, label, PRESS_JOBS.find((x) => x.id === target)?.title ?? (p.name || p.slug), i)))))
    .child(crewLink(view, t))
    .child(section(t, "Editions",
      div().flex_none().mx(8).child(segmented(t, "t3-press-scopes", { items: PRESS_SCOPES.map(([key, label]) => ({ key, label })), value: press.scope, fill: true,
        cellId: (key) => `t3-press-scope-${key}`, pick: (key, cx) => press.setScope(key, cx) })),
      ...(list.length ? [v_flex().id("t3-press-editions").min_w(0).gap(4).children(list.map((e) => editionRow(view, t, e, wide && !press.form && e === current)))]
        : [wide ? div().id("t3-press-none").px(21).py(6).text_size(12).text_color(t.dim).child(press.loaded ? "None yet" : "Reading…") : noEditions(view, t, p, true)]))));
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
  const form = () => div().id("t3-press-form-scroll").flex_1().min_h(0).w_full().overflow_y_scrollbar().child(promptForm(view, t, p, !wide));
  if (!wide && press.form) return body.child(form());
  if (!wide) return body.child(press.opened && e ? reader(view, t, e, false) : rail(view, t, p, false));
  return body.overflow_hidden().child(h_flex().id("t3-press-split").size_full().min_h(0).items_stretch().overflow_hidden()
    .child(v_flex().id("t3-press-rail-wrap").w(Math.round(Math.min(360, Math.max(300, view.width * 0.3)))).flex_none().h_full().min_h(0).child(rail(view, t, p, true)))
    .child(view.canvas(t, "t3-press-pane").child(press.form ? form() : e ? reader(view, t, e, true) : noEditions(view, t, p, false))));
}
