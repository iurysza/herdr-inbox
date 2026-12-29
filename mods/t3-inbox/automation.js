// A card's Automation: its project's crew and reminders at work, in one band that folds. With none at work there is no band.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Popup } from "gpui-base";
import { run } from "herdr";
import { button, radiusOf } from "./button.js";
import { alpha } from "./color.js";
import { detailsAt, detailsCard, detailsFor, detailsLine } from "./details.js";
import { stop, within } from "./focus.js";
import { foldArrow } from "./motion.js";
import { glow, tip } from "./tip.js";
import { subAgentName } from "./name.js";
import { crewFace } from "./row-model.js";
import { crewItems, nextClock } from "./crew-roster.js";
import { formatSchedule } from "./schedule.js";
import { openReminder, pressCancel } from "./reminders.js";
import { elapsed, gutter, quietGlyph, quietRow, rollupMark } from "./quiet.js";
import { leaveSidebar } from "./sidebar-nav.js";
import { RADIUS, ROW, TEXT } from "./tokens.js";

const AUTOMATION_WORDS = { live: "Running", blocked: "Needs you" };
const foldId = (address) => `automation-fold-${address}`;

/** Which cards' Automation is folded, kept by card address; open by default. */
function toggleAutomation(view, address, open) {
  view.foldedAutomation = { ...(view.foldedAutomation ?? {}), [address]: true };
  if (open) delete view.foldedAutomation[address];
  localStorage.setItem("automation.folded", JSON.stringify(view.foldedAutomation));
}

/**
 * One draw's bands. `hasPane(address)`: a crew run's terminal has a pane to go to, else it opens as a peek. `drawn`: the ids of the rows drawn, for the view.
 * @param {any} view @param {any} t
 * @param {{ now: number, delay: number, ps: any[], shown: string | null, sinceOf: (address: string) => number, hasPane: (address: string) => boolean, go: (a: any) => void, justDropped: () => boolean, drawn: Set<string> }} o
 */
export function automationBands(view, t, { now, delay, ps, shown, sinceOf, hasPane, go, justDropped, drawn }) {
  const glyph = (path) => svg(path).size(12).flex_none().text_color(t.muted);

  const crewItem = ({ role, run: job, state }) => {
    const face = crewFace(job.k), next = role?.scheduled ? nextClock(role.next, now) : "", since = state === "live" ? elapsed(sinceOf(job.k.address), now) : "";
    const words = [AUTOMATION_WORDS[state], since && `for ${since}`].filter(Boolean).join(" ");
    return { kind: "crew", id: `crew-row-${job.k.address}`, state, error: role ? view.roster?.error(role.key) : "", busy: Boolean(role && view.roster?.busy(role.key)),
      name: [role?.title || face.role || subAgentName(job.k), face.target].filter(Boolean).join(" · "), time: since, on: job.k.address === shown,
      open: (cx) => { leaveSidebar(view, cx); if (hasPane(job.k.address)) go({ address: job.k.address }); else run("terminal.peek", { terminal: job.k.address }); },
      lines: () => [
        detailsLine(t, quietGlyph(t, state), words),
        role?.scheduled && detailsLine(t, glyph("mods/t3-inbox/icons/clock.svg"), [formatSchedule(role.schedule), next && `next ${next}`].filter(Boolean).join(" · ")),
        role?.lastAt > 0 && detailsLine(t, glyph("mods/t3-inbox/icons/circle-check.svg"), `Last run ${elapsed(role.lastAt, now)} ago${role.result ? `: ${role.result}` : ""}`),
        detailsLine(t, glyph("mods/t3-inbox/icons/terminal.svg"), [job.k.address, face.started].filter(Boolean).join(" · ")),
      ],
      tray: (id, busy) => !role?.scheduled ? [] : [
        role.paused ? action(`${id}-pause`, "play", "Resume schedule", busy, (cx) => view.roster.act(cx, role, "resume")) : action(`${id}-pause`, "pause", "Pause schedule", busy, (cx) => view.roster.act(cx, role, "pause")),
      ] };
  };

  const reminderItem = (r) => {
    const armed = view.reminderArmed === r.key;
    const send = (verb) => (cx) => { view.reminderArmed = null; view.reminders.act(cx, r, verb); };
    return { kind: "reminder", id: `reminder-${r.key}`, state: "live", name: r.message, time: "", error: view.reminders?.error(r.key), busy: Boolean(view.reminders?.busy(r.key)),
      open: r.alive ? openReminder(view, r, ps, go) : null, wrap: true,
      left: () => { if (view.reminderArmed === r.key) view.reminderArmed = null; },
      lines: () => [
        detailsLine(t, quietGlyph(t, "live"), [AUTOMATION_WORDS.live, r.kind === "routine" && r.schedule].filter(Boolean).join(" · ")),
        detailsLine(t, glyph("mods/t3-inbox/icons/terminal.svg"), [r.address, !r.alive && "closed"].filter(Boolean).join(" · ")),
      ],
      tray: (id, busy) => [
        action(`${id}-pause`, "pause", "Pause reminder", busy, send("pause")),
        // A cancelled reminder can't come back, so it takes a second press.
        action(`${id}-cancel`, "x", armed ? "Press again to cancel" : "Cancel reminder", busy, (cx) => pressCancel(view, cx, r), armed ? t.ansi1 : undefined),
      ] };
  };

  const action = (id, icon, label, busy, act, color) => tip(view, t, id, label, stop(view, t, id,
    button(t, id, { size: "micro", surface: "row", icon: `mods/t3-inbox/icons/${icon}.svg`, label, color, disabled: busy, hot: view.hot === id }).on_hover(glow(view, id))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); if (!busy) act(cx); }), radiusOf("micro")), { delay });
  const TRAY = ["pause", "cancel"];

  const row = (item, { ground, meta, ghost }) => {
    const { id, state } = item, over = !ghost && (view.hovered === id || within(view, [id, ...TRAY.map((k) => `${id}-${k}`)]));
    if (!ghost) drawn.add(id);
    return quietRow(view, t, id, { state, name: item.name, meta, ground, over, ghost, on: item.on,
      label: `${item.name}, ${AUTOMATION_WORDS[state]}`,
      time: item.error ? div().text_color(t.ansi1).child(item.error) : item.time,
      tray: over ? item.tray(id, item.busy) : [],
      details: () => Popup.new(`details-${id}`, div()).absolute().top(-1).right(-1).size(1).when(view.details === id || view.detailsOut === id, (pop) =>
        pop.content(detailsCard(view, t, id, item.name, item.lines(), { wrap: item.wrap, hide: Boolean(view.hot) }).ml(4))),
      hover: (on, cx) => {
        if (on) { view.hovered = id; detailsFor(view, id, cx); }
        else { item.left?.(); if (view.hovered === id) { view.hovered = null; detailsFor(view, null, cx); } }
        cx.notify();
      },
      move: (e) => detailsAt(view, id, e),
      open: item.open && ((cx) => { if (justDropped()) return; detailsFor(view, null, cx); item.open(cx); }) });
  };

  return {
    /** What a card's band holds, crew first; empty with nothing at work. */
    items: (roles, runs, reminders, hide) => [...crewItems(roles, runs, { hide }).map(crewItem), ...reminders.map(reminderItem)],
    band(address, items, { ground, meta, ghost = false }) {
      const id = foldId(address), open = !view.foldedAutomation?.[address], hot = !ghost && (view.hot === id || within(view, [id])), ink = hot ? t.foreground : t.muted;
      const mark = open ? null : rollupMark(view, t, `automation-says-${address}`, items, { meta, ghost, delay });
      const head = h_flex().h(ROW.sm).px(6).gap(8).flex_none().items_center().rounded(RADIUS.sm).text_size(TEXT.body)
        .child(gutter(svg("mods/t3-inbox/icons/zap.svg").size(13).flex_none().text_color(ink)))
        .child(div().flex_1().min_w(0).truncate().text_color(ink).child("Automation"))
        .when(Boolean(mark), (el) => el.child(mark))
        .child(foldArrow("t3-inbox", ghost ? null : `${id}-arrow`, open, 12, hot ? t.foreground : t.dim));
      const crew = items.filter((x) => x.kind === "crew"), reminders = items.filter((x) => x.kind === "reminder");
      const rows = !open ? [] : [...crew.map((x) => row(x, { ground, meta, ghost })),
        ...(crew.length && reminders.length ? [div().h(1).flex_none().ml(30).mr(6).my(3).bg(alpha(t.foreground, "14"))] : []), ...reminders.map((x) => row(x, { ground, meta, ghost }))];
      return v_flex().when(!ghost, (el) => el.id(`automation-${address}`)).mx(-8).p(2).border_t(1).border_color(alpha(t.foreground, "14"))
        .child(ghost ? head : stop(view, t, id, head.id(id).role("button").accessibility_label(`${open ? "Hide" : "Show"} automation`).cursor_pointer()
          .hover((st) => st.bg(t.hover)).on_hover(glow(view, id))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => { cx.stop_propagation(); if (justDropped()) return; toggleAutomation(view, address, !open); cx.notify(); }), RADIUS.sm))
        .children(rows);
    },
    /** What the sidebar's keys walk under a card: its Automation line, and each row while unfolded. */
    nav(address, items, scrollIndex) {
      if (!items.length) return [];
      const id = foldId(address), expanded = !view.foldedAutomation?.[address];
      return [{ id, parentId: `card-${address}`, expanded, toggle: (open) => toggleAutomation(view, address, open), scrollIndex },
        ...(expanded ? items.map((x) => ({ id: x.id, parentId: id, activate: x.open ?? undefined, scrollIndex })) : [])];
    },
  };
}
