import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Popup } from "gpui-base";
import { settings, props, run } from "herdr";
import { namer, subAgentName } from "./name.js";
import { isDark, projectMark } from "./project.js";
import { glow, tip, tipMark, keyOf } from "./tip.js";
import { MOTION, foldArrow } from "./motion.js";
import { detailsLive, detailsFor, detailsLine, detailsCard, detailsAt } from "./details.js";
import { programIcon } from "./program.js";
import { statusMark, took } from "./status-mark.js";
import { stop, within } from "./focus.js";
import { snoozeButton } from "./snooze.js";
import { SLIM } from "./list-view.js";
import { ago, crewFace, inboxCardFace, inboxSubRows, overSubRow } from "./row-model.js";
import { projectLabels } from "./lists-filter.js";
import { crewLabels } from "./tree.js";
import { openMenu } from "./menu.js";
import { button, radiusOf } from "./button.js";
import { alpha } from "./color.js";
import { worktreeLabel } from "./worktree.js";
import { boardCardButton, plannotatorButton, plannotatorCornerStamp } from "./plannotator.js";
import { pin as pinAgent } from "./pins.js";
import { REMINDER_ICON, openReminder, reminderMark, reminderRow, reminderWhen, remindersFoldId, toggleCardReminders } from "./reminders.js";
import { TEXT, RADIUS, ROW } from "./tokens.js";
import { chiefBadge } from "./chief-view.js";
import { t3Settings } from "./layout-settings.js";

// The settle key: the layout's tab bar holds it; a standalone Inbox, its own command.
const settleKey = () => keyOf("t3-tabs.settle") ? "t3-tabs.settle" : "t3-inbox.settle";

// The footer for crew and reminders: its corners are the card's, its rows' those less its inset. The kit clips to a box, not to its corners.
const BAND = { radius: RADIUS.md, inset: 2, row: RADIUS.sm };
// Darker than whatever ground the card is on, so it reads as sunk at rest, hovered and in view.
const recessed = (t) => alpha("#000000", isDark(t) ? "30" : "0a");

// Time left on a snooze, rounded up as T3's: 10m, 3h, 2d.
function left(ms, now) {
  const m = Math.max(1, Math.ceil((ms - now) / 60000));
  return m < 60 ? `${m}m` : m < 1440 ? `${Math.ceil(m / 60)}h` : `${Math.ceil(m / 1440)}d`;
}

export function inboxRowView(view, t, model, actions, drag) {
  const { now, ps, sp, facts, state, viewing, running, woke, busy, pins, started, since, wake, hidden, napUntil, settledAt } = model;
  const { settle, unsettle, away, pick, unpinRow } = actions;
  const { dragging, plan, verb, badge, swept, row, open, sweepFrom, justDropped } = drag;
  const zoom = Number(settings()?.zoom) || 1;
  const named = model.nameOf ?? namer({ terminals: model.all, spaces: sp, agents: model.every, panes: ps });
  // The Chief goes by its own name (lists-filter.js chiefFace), wherever a row names it.
  const isChief = (a) => Boolean(model.chief) && a.address === model.chief.address;
  const title = Object.assign((a) => isChief(a) ? model.chiefFace.title : named(a), { parts: (a) => isChief(a) ? { title: model.chiefFace.title } : named.parts(a) });
  const titleEl = (a, color, medium) => {
    const p = title.parts(a);
    if (!p.tag) return div().flex_1().min_w(0).truncate().text_size(14).when(medium, (el) => el.font_medium()).text_color(color).child(p.title);
    return h_flex().flex_1().min_w(0).gap(6).items_center()
      .child(div().min_w(0).truncate().text_size(14).when(medium, (el) => el.font_medium()).text_color(color).child(p.title))
      .child(div().flex_none().whitespace_nowrap().text_size(12).text_color(t.dim).child(p.tag));
  };
  // A Project's card or a Space's (row-model.js inboxCardFace).
  const faceOf = (a, branch) => a.mod ? { project: false, name: a.space_name ?? "", detail: "", branch }
    : inboxCardFace({ title: title(a), spaceName: a.space_name ?? "", branch, ...projectLabels(model.term?.get(a.address)) });
  const checkouts = view.worktrees.frame();
  const plannotator = view.plannotator?.frame(model.all);
  const hover = (a) => (on, cx) => {
    if (on) { view.hovered = a.address; detailsFor(view, a.address, cx); }
    else if (view.hovered === a.address) { view.hovered = null; detailsFor(view, null, cx); }
    cx.notify();
  };
  // A button's icon and text brighten together: a hover style reaches the text but not the svg, so it's state.
  const lit = (id, color) => (view.hot === id ? t.foreground : color);
  // A space's mark, as t3-spaces draws it.
  const avatar = (id, name, size) => projectMark("mods/t3-inbox", sp.find((s) => s.id === id) ?? { name: name ?? "" }, size, t, ps);
  // A Project's mark, ringed 2 out: laid over, so it takes no room and lines up with a Space's.
  const projectFrame = (mark) => div().relative().size(16).flex_none().child(mark)
    .child(div().absolute().top(-2).left(-2).size(20).rounded(6).border_1().border_color(alpha(t.foreground, "29")));
  // A control's label in a row belongs to the same group as the row's card, so it too opens at once.
  const delay = detailsLive(view) ? 0 : 150;
  const pin = (a, ghost) => {
    if (ghost) return h_flex().size(16).flex_none().items_center().justify_center()
      .child(svg("mods/t3-inbox/icons/pin.svg").size(12).text_color(t.dim));
    const id = `unpin-${a.address}`, label = "Unpin agent", hot = view.hot === id || within(view, [id]);
    const el = button(t, id, { size: "tiny", surface: "row", label, hot,
      icon: hot ? "mods/t3-inbox/icons/pin-off.svg" : "mods/t3-inbox/icons/pin.svg" })
      .on_hover(glow(view, id)).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        cx.stop_propagation();
        if (justDropped()) return;
        view.hot = null;
        away(a, cx);
        unpinRow(a.address, cx);
        cx.notify();
      });
    return tip(view, t, id, label, stop(view, t, id, el, radiusOf("tiny")), { delay });
  };
  // A right-click: the agent's menu, as an Agents row's and the tab bar title's; a page's card (Review) is its pane's. The
  // layout names the menu (props.menu); the Inbox on its own has none.
  const menuMod = props()?.menu;
  const context = (a) => (el) => el.on_mouse_down("right", (_e, cx) => {
    detailsFor(view, null, cx);
    openMenu(view, a.mod ? "pane" : "agent", a.mod ? { pane: a.pane } : { address: a.address }, cx, menuMod);
  });
  const gitMark = () => svg("mods/t3-inbox/icons/git-branch.svg").size(12).flex_none().text_color(t.muted);
  // A row's details, as T3's thread card: on the row's right from its top. A 1px anchor just outside its top right corner, as
  // a Popup hangs from its trigger's bottom left; clamped at the window's bottom the card slides up and still clears the row.
  // A control lit in the row speaks for itself instead, as T3's group lets one tooltip up at a time: the card fades, up clear until the pointer goes.
  // The whole corner holds it, so the gap between two controls doesn't flash it.
  const details = (a) => {
    const { machine, branch, hasError } = facts(a), pic = programIcon(a.program, 12, t.muted);
    const up = view.details === a.address || view.detailsOut === a.address;
    return Popup.new(`details-${a.address}`, div()).absolute().top(-1).right(-1).size(1)
      .when(up && !view.napMenu && !view.plannotatorMenu && !view.scopeOpen && !dragging && !view.sweep?.moved, (pop) => pop.content(detailsCard(view, t, a.address, title(a), [
        a.space_name && detailsLine(t, avatar(a.space, a.space_name, 12), a.space_name),
        machine && detailsLine(t, svg("mods/t3-inbox/icons/server.svg").size(12).flex_none().text_color(t.muted), machine),
        branch && detailsLine(t, gitMark(), branch),
        pic && detailsLine(t, div().flex_none().opacity(0.6).child(pic), a.program.name),
        hasError && h_flex().gap(8).items_center().text_color(t.ansi1).child(statusMark("mods/t3-inbox", t, "error")).child("Error occurred"),
      ], { hide: Boolean(view.hot) || view.detailsHold === a.address }).ml(4)));
  };
  const worktreeMark = (a, root, branch, ghost) => {
    const icon = svg("mods/t3-inbox/icons/folder-git-2.svg").size(14).flex_none().text_color(t.muted);
    if (ghost) return icon;
    const label = worktreeLabel(root, branch);
    return tipMark(view, t, `worktree-${a.address}`, label, div().role("image").accessibility_label(label).child(icon), { delay });
  };

  // A card's sub-agents, as the Agents list's rows: under the card, a tree guide, its program, name and state. A click peeks.
  const listed = new Map(model.every.map((x) => [x.address, x.status]));
  const drawnSubs = new Set();
  // The one the person is in: its own row lights too, where it has one under the card in view.
  const shown = model.f?.pane ? model.f.terminal : null;
  const subsOf = (a) => a.mod ? { count: 0, rows: [], crew: null }
    : inboxSubRows(model.all, a.address, { leadsOnly: !isChief(a) && Boolean(model.filters?.leadsOnly), folded: Boolean(view.foldedSubs?.[a.address]), listed,
      hideCrew: model.filters?.crew === "hide", crewOpen: Boolean(view.openCrew?.[a.address]), shown });
  const toggleCrewRow = (a, cx) => {
    view.openCrew = { ...(view.openCrew ?? {}), [a.address]: !view.openCrew?.[a.address] };
    if (!view.openCrew[a.address]) delete view.openCrew[a.address];
    localStorage.setItem("crew.open", JSON.stringify(view.openCrew));
    cx.notify();
  };
  const toggleSubs = (a, cx) => {
    view.foldedSubs = { ...(view.foldedSubs ?? {}), [a.address]: !view.foldedSubs?.[a.address] };
    if (!view.foldedSubs[a.address]) delete view.foldedSubs[a.address];
    localStorage.setItem("subs.folded", JSON.stringify(view.foldedSubs));
    cx.notify();
  };
  // A chip, ruled and lit on hover, so it reads as something to open; a Project's sits right after its name.
  const fold = (a, count, ghost) => {
    const open = !view.foldedSubs?.[a.address], id = `subs-fold-${a.address}`, hot = !ghost && view.hot === id, color = hot ? t.foreground : t.dim;
    const label = `${open ? "Hide" : "Show"} ${count} ${count === 1 ? "agent" : "agents"}`;
    const base = button(t, ghost ? undefined : id, { size: "micro", wide: true, surface: "row", label, hot }).gap(2)
      .border_1().border_color(hot ? t.input : alpha(t.foreground, "14")).when(hot, (b) => b.bg(alpha(t.foreground, "0a")))
      .child(String(count))
      .child(foldArrow("t3-inbox", ghost ? null : `${id}-arrow`, open, 12, color));
    if (ghost) return base;
    return tip(view, t, id, label, stop(view, t, id, base.on_hover(glow(view, id))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); if (justDropped()) return; view.hot = null; toggleSubs(a, cx); }), radiusOf("micro")), { delay });
  };
  // Its Board card (a `card=` label), a dim 16 square before its state: there at rest too, so hover moves nothing.
  const cardMark = (address, ghost) => boardCardButton(view, t, { mod: "mods/t3-inbox", address, card: plannotator?.cardFor(address, !ghost), delay, ghost, justDropped });
  const remindMark = (address, ghost) => reminderMark(view, t, address, { slug: projectLabels(model.term?.get(address)).projectSlug, now, delay, ghost });
  // A sub-agent's own details, as a card's: its name, its program and its state with how long.
  const subWords = { working: "Working", blocked: "Needs you", error: "Error occurred", done: "Done", idle: "Idle" };
  const subDetails = (s, rowId) => {
    const k = s.k, pic = programIcon(k.program, 12, t.muted), started = crewLabels(k).isCrew && crewFace(k).started, at = Number(k.status_ms) || 0;
    const when = !at ? "" : s.st === "working" ? took(at, now) : ago(at, now) === "just now" ? "just now" : `${ago(at, now)} ago`;
    const mark = s.st === "working" || s.st === "blocked" || s.st === "error" || s.st === "done" ? statusMark("mods/t3-inbox", t, s.st)
      : div().size(8).mx(2).flex_none().rounded_full().border(1.5).border_color(t.idle ?? t.dim);
    return Popup.new(`details-${rowId}`, div()).absolute().top(-1).right(-1).size(1)
      .when(view.details === rowId || view.detailsOut === rowId, (pop) => pop.content(detailsCard(view, t, rowId, subAgentName(k), [
        pic && detailsLine(t, div().flex_none().opacity(0.6).child(pic), k.program?.name ?? ""),
        detailsLine(t, mark, [subWords[s.st] ?? "Idle", when].filter(Boolean).join(" · ")),
        started && detailsLine(t, svg("mods/t3-inbox/icons/refresh-cw.svg").size(12).flex_none().text_color(t.muted), started),
      ], { hide: Boolean(view.hot) }).ml(4)));
  };
  const guides = (lines) => lines.flatMap((l, j) => [
    l === "│" || l === "├" ? div().absolute().left(7.25 + 20 * j).top(0).bottom(0).w(1.5).bg(t.input) : null,
    l === "├" || l === "└" ? div().absolute().left(7.25 + 20 * j).top(-2).h(14).w(9.75).border_l(1.5).border_b(1.5).rounded_bl(6).border_color(t.input) : null,
  ].filter(Boolean));
  const harnessIcon = Boolean(t3Settings().workerHarnessIcon);
  const subRow = (s, ghost) => {
    const k = s.k, rowId = `inbox-sub-${k.address}`, { isCrew } = crewLabels(k), face = isCrew ? crewFace(k) : null, name = subAgentName(k);
    const pane = isCrew && model.every.some((x) => x.address === k.address && !x.peek);
    const on = !ghost && (model.inView === k.address || (isCrew && shown === k.address)), over = !ghost && (view.hovered === rowId || within(view, [rowId, `board-card-${k.address}`]));
    const boardMark = cardMark(k.address, ghost), remindEl = remindMark(k.address, ghost);
    const slot = harnessIcon && !isCrew, pic = slot ? programIcon(k.program, 14, t.muted) : null;
    const mark = s.st === "working" || s.st === "blocked" || s.st === "error" || s.st === "done" ? statusMark("mods/t3-inbox", t, s.st)
      : div().size(8).flex_none().rounded_full().border(1.5).border_color(t.idle ?? t.dim);
    // The guides hang from the card's 16px program column, 20px a level, as the Agents list's.
    // Without the icon slot a name starts 5 past its guide's turn; crew, which has none, under the word "Crew".
    const base = h_flex().relative().h(24).pl((isCrew ? 30 : slot ? 20 : 22) + s.depth * 20).pr(6).gap(8).flex_none().items_center().rounded(isCrew ? BAND.row : 6).text_size(13)
      .children(guides(s.lines))
      .when(slot, (el) => el.child(h_flex().size(16).flex_none().items_center().justify_center().opacity(0.8).when(Boolean(pic), (i) => i.child(pic))))
      .when(!face, (el) => el.child(div().flex_1().min_w(0).truncate().text_color(on || over ? t.foreground : t.muted).child(name)))
      .when(Boolean(face), (el) => el.child(h_flex().flex_1().min_w(0).gap(6).items_center()
        .child(div().flex_none().max_w_full().truncate().text_color(on || over ? t.foreground : t.muted).child(face.role || name))
        .when(Boolean(face.target), (n) => n.child(div().min_w(0).truncate().text_size(12).text_color(t.dim).child(face.target)))))
      .when(Boolean(face?.hint), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(face.hint)))
      .when(Boolean(remindEl), (el) => el.child(remindEl))
      .when(Boolean(boardMark), (el) => el.child(boardMark))
      .child(h_flex().w(12).flex_none().justify_center().child(mark));
    if (ghost) return base;
    drawnSubs.add(rowId);
    return stop(view, t, rowId, base.id(rowId).role("button").accessibility_label(name)
      .when(on, (el) => el.bg(t.selected))
      .when(!on, (el) => el.hover((st) => st.bg(t.hover)))
      .relative().when([view.hovered, view.details, view.detailsOut].includes(rowId), (el) => el.child(subDetails(s, rowId)))
      // Its own details, not its card's: the card's go while the pointer is on it.
      .on_hover((o, cx) => {
        if (o) { view.hovered = rowId; detailsFor(view, rowId, cx); }
        else if (view.hovered === rowId) { view.hovered = null; detailsFor(view, null, cx); }
        cx.notify();
      })
      .on_mouse_move((e) => detailsAt(view, rowId, e))
      .when(Boolean(menuMod), context({ address: k.address }))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        cx.stop_propagation();
        if (justDropped()) return;
        detailsFor(view, null, cx);
        if (pane) actions.go({ address: k.address });
        else run("terminal.peek", { terminal: k.address });
      }), isCrew ? BAND.row : 6);
  };
  // A footer part's own row, always there to fold and unfold it.
  const bandHead = (id, { icon, label, says, strong, open, toggle }, ghost) => {
    const hot = !ghost && (view.hot === id || within(view, [id])), color = hot ? t.foreground : t.dim;
    const base = h_flex().h(ROW.sm).pl(6).pr(6).gap(8).flex_none().items_center().rounded(BAND.row).text_size(TEXT.body)
      .child(h_flex().size(16).flex_none().items_center().justify_center().child(svg(icon).size(12).text_color(color)))
      .child(div().flex_1().min_w(0).truncate().text_color(hot ? t.foreground : t.muted).child(label))
      .child(div().flex_none().whitespace_nowrap().text_color(strong ? t.muted : t.dim).child(says))
      .child(h_flex().w(12).flex_none().justify_center().child(foldArrow("t3-inbox", ghost ? null : `${id}-arrow`, open, 12, color)));
    if (ghost) return base;
    return stop(view, t, id, base.id(id).role("button").accessibility_label(`${open ? "Hide" : "Show"} ${label.toLowerCase()}, ${says}`).cursor_pointer()
      .hover((st) => st.bg(t.hover)).on_hover(glow(view, id))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); if (justDropped()) return; toggle(cx); }), BAND.row);
  };
  // How many are at work, else how many there are.
  const crewHead = (a, crew, ghost) => bandHead(`crew-fold-${a.address}`, { icon: "mods/t3-inbox/icons/refresh-cw.svg", label: "Crew",
    says: crew.running ? `${crew.running} live` : String(crew.count), strong: Boolean(crew.running), open: crew.open, toggle: (cx) => toggleCrewRow(a, cx) }, ghost);
  // Its project's reminders (reminders.js remindersByCard): how many and when the next is due, then a line each.
  const remindRows = (a, ghost) => {
    const list = model.reminders?.get(a.address) ?? [];
    if (!list.length) return [];
    const open = Boolean(view.openReminders?.[a.address]), next = list[0];
    const head = bandHead(remindersFoldId(a.address), { icon: "mods/t3-inbox/icons/clock.svg", label: "Reminders", says: `${list.length} · ${reminderWhen(next, now)}`,
      strong: next.status === "active", open, toggle: (cx) => { toggleCardReminders(view, a.address, !open); cx.notify(); } }, ghost);
    return [head, ...(open ? list : []).map((r) => {
      const rowId = `reminder-${r.key}`, go = openReminder(view, r, ps, actions.go);
      if (!ghost) drawnSubs.add(rowId);
      return reminderRow(view, t, r, { now, ghost, delay, open: (cx) => { if (justDropped()) return; detailsFor(view, null, cx); go(cx); },
        radius: BAND.row, details: () => reminderDetails(r, rowId), move: (e) => detailsAt(view, rowId, e), hover: hover({ address: rowId }) });
    })];
  };
  // The whole message, as its row cuts it, with where it goes and how often.
  const reminderDetails = (r, rowId) => {
    const k = model.term?.get(r.address), icon = (path) => svg(path).size(12).flex_none().text_color(t.muted);
    const where = [r.address, !r.alive ? "closed" : k && subAgentName(k)].filter(Boolean).join(" · ");
    return Popup.new(`details-${rowId}`, div()).absolute().top(-1).right(-1).size(1)
      .when(view.details === rowId || view.detailsOut === rowId, (pop) => pop.content(detailsCard(view, t, rowId, r.message, [
        where && detailsLine(t, icon("mods/t3-inbox/icons/terminal.svg"), where),
        detailsLine(t, icon(REMINDER_ICON[r.kind]), [reminderWhen(r, now), r.kind === "routine" && r.schedule].filter(Boolean).join(" · ")),
      ], { wrap: true, hide: Boolean(view.hot) }).ml(4)));
  };
  // How many of its project's crew are at work, for a card with no footer to say it.
  const crewBadge = (a, ghost) => {
    const { lead, projectSlug } = projectLabels(model.term?.get(a.address)), n = lead ? model.crewRunning?.get(projectSlug) ?? 0 : 0;
    if (!n) return null;
    const label = `${n} crew running`;
    const el = h_flex().h(20).gap(2).flex_none().items_center().text_size(12).text_color(t.dim)
      .child(svg("mods/t3-inbox/icons/refresh-cw.svg").size(12).flex_none().text_color(t.dim)).child(String(n));
    return ghost ? el : tipMark(view, t, `crew-${a.address}`, label, el.role("image").accessibility_label(label), { delay });
  };
  // `pad`: the card's own padding below its words. The footer takes it over, to end on the card's edge.
  const withSubs = (a, ghost, el, pad) => {
    const { rows, crew } = subsOf(a);
    const band = [...(crew ? [crewHead(a, crew, ghost), ...crew.rows.map((s) => subRow(s, ghost))] : []), ...remindRows(a, ghost)];
    return el
      .when(rows.length > 0, (c) => c.child(v_flex().mt(4).mx(-6).children(rows.map((s) => subRow(s, ghost)))))
      .when(band.length > 0, (c) => c.pb(0).child(v_flex().when(!ghost, (b) => b.id(`card-band-${a.address}`)).mt(rows.length ? 6 : pad).mx(-8).p(BAND.inset)
        .border_t(1).border_color(alpha(t.foreground, "14")).bg(recessed(t)).rounded_bl(BAND.radius).rounded_br(BAND.radius)
        .children(band)));
  };

  // `ghost`: the copy that follows the pointer, drawn without handlers or ids the list already uses.
  const card = (a, ghost, { groupedSpace = false, groupedMachine = false } = {}) => {
    if (isChief(a)) return chiefCard(a);
    const st = state(a), on = viewing(a);
    const fact = facts(a), { machine, attention, failed } = fact;
    const face = faceOf(a, fact.branch), branch = face.branch;
    const linked = checkouts.get(fact, !ghost);
    const inboxInfo = plannotator?.forAddress(a.address, !ghost);
    // A Project's own card wears its Inbox as a Corner Stamp on its mark (below), not in its marks.
    const stamped = face.project && !groupedSpace;
    const inboxMark = stamped ? null : plannotatorButton(view, t, { mod: "mods/t3-inbox", address: a.address, info: inboxInfo, now, delay, ghost, justDropped, keyContext: "InboxPlannotatorMenu", actionName: "t3_inbox_plannotator_pick" });
    const boardMark = a.mod ? null : cardMark(a.address, ghost), remindEl = a.mod ? null : remindMark(a.address, ghost);
    // A Project's program shows in its details: its card says the project, its state and its sub-agents.
    const pic = face.project ? null : programIcon(a.program, 14, t.muted);
    // Snooze is offered for anything not needing the person, working too, as T3's. A failed turn counts as needing them
    // here, and a mod pane has no terminal to hold the label.
    const canNap = !ghost && !a.mod && st !== "blocked", menu = canNap && view.napMenu === a.address;
    const pMenu = !ghost && view.plannotatorMenu === a.address;
    // The pointer or keys going into its menu leave the card, but it stays as it was: the menu hangs from the clock, and
    // Settle going would pull the clock, and the menu with it, out from under the pointer.
    const over = !dragging && !view.sweep?.moved && (menu || pMenu || view.hovered === a.address || within(view, [`card-${a.address}`, `unpin-${a.address}`, `pin-${a.address}`, `settle-${a.address}`, `snooze-${a.address}`, `woke-${a.address}`, `plannotator-${a.address}`, `board-card-${a.address}`]));
    // As T3's rows: what you're on or what wants you leads; the rest recede until hovered, in color only so nothing reflows.
    const leads = on || ghost || st === "blocked" || st === "done" || woke(a);
    const showMachine = Boolean(machine) && !groupedMachine;
    // The last mark's glyph ends on the card's right edge, where the corner's time and Settle's check do: each mark's own inset, overhung.
    const tail = pic || showMachine ? 0 : boardMark ? 2 : inboxMark ? 1 : 0;
    const marks = remindEl || inboxMark || boardMark || showMachine || pic ? h_flex().gap(4).mr(-tail).flex_none().items_center()
      .when(Boolean(remindEl), (el) => el.child(remindEl))
      .when(Boolean(inboxMark), (el) => el.child(inboxMark))
      .when(Boolean(boardMark), (el) => el.child(boardMark))
      .when(showMachine, (el) => el.child(div().when(!ghost, (m) => m.id(`machine-${a.address}`).accessibility_label(`On ${machine}`))
        .flex_none().child(svg("mods/t3-inbox/icons/server.svg").size(14).text_color(t.dim))))
      .when(Boolean(pic), (el) => el.child(div().flex_none().opacity(0.6).child(pic))) : null;
    // Hovered, the corner offers Settle, but only for what's finished: a working or stuck tree stays in sight.
    const offer = over && !busy(a);
    const id = `settle-${a.address}`;
    const napOffer = canNap && over;
    // Pin sits leftmost in the corner, where an unpinned card has no pin glyph to click; a pinned card unpins by its glyph.
    const pinId = `pin-${a.address}`, pinOffer = !ghost && !a.mod && !pins.includes(a.address) && over;
    // As in T3, the corner says the state worth saying (Working, Needs you, Done: finished and not yet seen), else how long ago it
    // changed. The time is monospace children, one per part, so a monospace space doesn't open "1h 5m" wider than the gaps.
    const pill = (color, mark, label, time) => h_flex().id(`state-${a.address}`).h(20).gap(4).flex_none().items_center().font_medium().text_color(color)
      .child(mark).child(div().child(label))
      .when(Boolean(time), (el) => el.children(time.split(" ").map((part) => div().font_family(settings().font_family ?? "JetBrains Mono").child(part))));
    // It wakes where it was, so this carries the weight, as T3's; a click dismisses it, and it stays on hover.
    const wokeMark = woke(a) && tip(view, t, `woke-${a.address}`, "Clear Woke mark", stop(view, t, `woke-${a.address}`, h_flex().id(`woke-${a.address}`).h(20).gap(4).flex_none().items_center().font_medium().text_color(t.blocked)
      .hover((s) => s.underline()).on_hover(glow(view, `woke-${a.address}`)).role("button").accessibility_label("Clear Woke mark")
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        cx.stop_propagation();
        view.hot = null; // It goes, before the pointer can report leaving it.
        wake(a, cx);
        cx.notify();
      })
      .child(svg("mods/t3-inbox/icons/alarm-clock.svg").size(16).flex_none().text_color(t.blocked)).child("Woke"), 4), { delay });
    const acting = offer || napOffer || pinOffer, quiet = acting && (menu || !woke(a));
    // Lifted, or marked by a sweep, the corner says what letting go will do instead.
    // The state or the time, faded out on hover where Settle fades in over it, as T3's corner.
    const word = running(a)
        ? pill(t.working, svg("mods/t3-inbox/icons/circle-dashed.svg").size(16).flex_none().text_color(t.working),
          "Working", started(a) > 0 && started(a) < Infinity ? took(started(a), now) : null)
        : st === "blocked"
          ? pill(failed ? t.ansi1 : t.blocked, statusMark("mods/t3-inbox", t, failed ? "error" : "blocked", 16), attention ?? "Needs you", null)
          : wokeMark
            || (st === "done"
              ? pill(t.ansi2, svg("mods/t3-inbox/icons/circle-check.svg").size(16).flex_none().text_color(t.ansi2), "Done")
              : div().id(`state-${a.address}`).flex_none().child(since(a) > 0 ? ago(since(a), now) : ""));
    // Still at work when it wakes, it says both, as T3's row; hovered, Woke stays and Working makes way.
    const status = running(a) && wokeMark ? h_flex().gap(4).flex_none().items_center().when(!acting, (el) => el.child(word)).child(wokeMark) : word;
    // T3's align="end" with its flip, here since Popover only clamps: right edges together if the menu fits left of the clock, else out over the sidebar.
    const clock = canNap && snoozeButton(view, t, a, { now, offer: napOffer, delay }, pick);
    // The corner is as wide as what it shows: the state at rest, the controls hovered, the other laid over it. Nothing else
    // shares its line but the name, which only truncates, so no width is held empty.
    const pinnable = !ghost && !a.mod && !pins.includes(a.address);
    const corner = ghost ? (verb ? badge(verb) : div())
      : swept(a) ? badge("settle")
      // As T3's corner: hovered, the controls take the slot and the state fades out from under them, but for Woke.
      : h_flex().id(`corner-${a.address}`).relative().h(20).gap(4).flex_none().items_center().justify_end()
        .when(acting, (el) => el.on_hover((on, cx) => { view.detailsHold = on ? a.address : null; cx.notify(); }))
        // Hovered, the controls take the state's place; it goes at once, so a wide one never fades over the name.
        .child(div().flex_none().when(quiet, (s) => s.absolute().top(0).right(0).opacity(0)).when(!quiet, (s) => s.opacity(1).transition("opacity", MOTION)).child(status))
        // Only Woke, which stays, keeps its place beside them.
        .child(h_flex().id(`controls-${a.address}`).h(20).flex_none().items_center().when(!acting, (el) => el.absolute().top(0).right(0))
        .when(pinnable, (el) => el.child(div().when(!pinOffer, (p) => p.absolute().top(0).right(0)).child(tip(view, t, pinId, "Pin agent",
          button(t, pinId, { size: "tiny", surface: "row", label: "Pin agent", icon: "mods/t3-inbox/icons/pin.svg", hot: view.hot === pinId })
            .opacity(pinOffer ? 1 : 0).transition("opacity", MOTION)
            // Faded out it's no button: a click there is the card's.
            .when(pinOffer, (b) => stop(view, t, pinId, b.on_hover(glow(view, pinId)).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .on_click((_e, cx) => {
                cx.stop_propagation();
                if (justDropped()) return;
                view.hot = null; // The card is about to move from under the pointer.
                away(a, cx);
                pinAgent(a.address);
                cx.notify();
              }), radiusOf("tiny"))), { delay }))))
        // Last, the clock's glyph ends on the edge, as Settle's check does.
        .when(Boolean(clock), (el) => el.child(div().flex_none().when(!offer, (c) => c.mr(-6)).child(clock)))
        .child(div().when(!offer, (el) => el.absolute().top(0).right(0)).child(tip(view, t, id, a.mod ? "Settle and close" : "Settle agent", h_flex().id(id).h(20).w(22).mr(-4).flex_none().items_center().justify_center().rounded(6)
        .text_color(lit(id, t.muted)).opacity(offer ? 1 : 0).transition("opacity", MOTION)
        // Faded out it's no button: a click there is the card's. As T3's row controls, hover only lights it: no ground.
        .when(offer, (el) => el.on_hover(glow(view, id)).role("button").accessibility_label(a.mod ? "Settle and close" : "Settle").when(!a.mod, (b) => b.on_mouse_down("left", sweepFrom("settle", a))).on_click((_e, cx) => {
          cx.stop_propagation();
          if (justDropped()) return;
          // A click is no sweep. Its release stops here, so the sidebar's mouse-up won't end the one the press began.
          view.sweep = null;
          settle([a], cx);
          cx.notify();
        }))
        .child(svg("mods/t3-inbox/icons/check.svg").size(14).flex_none().text_color(lit(id, t.muted)))
        .when(offer, (el) => stop(view, t, id, el, 6)), { action: on ? settleKey() : undefined, delay }))));
    // T3's card row, 8 in, not T3's 10, so its words and icons end where the buttons' icons above do (t3-tokens「规则」R3).
    const base = v_flex().id(`${ghost ? "ghost-" : ""}card-${a.address}`).px(8).py(groupedSpace ? 6 : 8).flex_none().rounded(6)
      // A working row recedes until it's hovered or in view, as T3's.
      .when(!ghost, (el) => el.opacity(running(a) && !woke(a) && !on && !over ? 0.7 : 1).transition("opacity", MOTION));
    const shell = (ghost ? base : row(base, a, details).role("button").accessibility_label(title(a)).on_hover(hover(a)).when(Boolean(menuMod), context(a))
      .on_click(open(a)).on_size_change((size) => { view.cardH = size.height / zoom; }))
      .when(on, (el) => el.bg(t.selected))
      .when(!on && !ghost && !dragging && !view.sweep?.moved, (el) => el.when(menu || pMenu, (m) => m.bg(t.hover)).hover((s) => s.bg(t.hover)).active((s) => s.bg(t.selected)));
    const { count: subCount, crew: footer } = subsOf(a);
    const foldEl = subCount ? fold(a, subCount, ghost) : null, crewEl = footer ? null : crewBadge(a, ghost);
    if (groupedSpace) {
      const color = leads || over || swept(a) ? t.foreground : t.muted;
      // The group's header names the space: a Project's card doesn't say it again.
      const own = face.name !== a.space_name ? face.name : face.detail || "Lead";
      return withSubs(a, ghost, shell
        .child(h_flex().h(20).gap(6).items_center()
          .when(face.project, (el) => el.child(div().flex_1().min_w(0).truncate().text_size(14).when(leads, (n) => n.font_medium()).text_color(color).child(own)))
          .when(!face.project, (el) => el.child(titleEl(a, color, leads)))
          .when(Boolean(foldEl), (el) => el.child(foldEl))
          .when(Boolean(crewEl), (el) => el.child(crewEl))
          .child(div().flex_none().text_size(12).text_color(t.dim).child(corner)))
        .when(Boolean(branch) || Boolean(marks), (el) => el.child(h_flex().h(16).mt(2).gap(6).items_center().text_size(12).text_color(t.dim)
          .when(Boolean(branch) && Boolean(linked), (m) => m.child(worktreeMark(a, linked, branch, ghost)))
          .child(div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().text_ellipsis_middle().child(branch ?? ""))
          .when(Boolean(marks), (m) => m.child(marks)))), 6)
        .when(!ghost, (el) => stop(view, t, `card-${a.address}`, el));
    }
    if (face.project) {
      // A Project: one line, its ringed mark, its name with the fold and marks right after it, and the corner, so hover
      // changes only the corner and nothing is held empty. A branch or detail, when it has one, goes under the name.
      const color = leads || over || swept(a) ? t.foreground : t.muted;
      const under = branch || face.detail;
      // The stamp's ring is the row's own fill, as the shell below draws it; the lifted copy's is the ghost's.
      const ground = ghost || on ? t.selected : !dragging && !view.sweep?.moved && (menu || pMenu || view.hovered === a.address) ? t.hover : t.chrome;
      const stamp = plannotatorCornerStamp(view, t, { mod: "mods/t3-inbox", address: a.address, info: inboxInfo, now, ground, delay, ghost, justDropped, keyContext: "InboxPlannotatorMenu", actionName: "t3_inbox_plannotator_pick" });
      // One line stands 48 high, so it doesn't read thinner than a two-line card; two, 10.
      return withSubs(a, ghost, shell.py(under ? 10 : 14)
        .child(h_flex().h(20).gap(stamp ? 8 : 6).items_center()
          .child(projectFrame(avatar(a.space, a.space_name, 16)).when(Boolean(stamp), (f) => f.child(stamp)))
          .when(pins.includes(a.address) && (!ghost || plan?.section === "pinned" || !plan), (el) => el.child(pin(a, ghost)))
          .child(h_flex().flex_1().min_w(0).gap(6).items_center()
            .child(div().min_w(0).truncate().text_size(14).font_medium().text_color(color).child(face.name))
            .when(Boolean(foldEl), (el) => el.child(foldEl))
            .when(Boolean(crewEl), (el) => el.child(crewEl))
            .when(Boolean(marks), (el) => el.child(marks.mr(0))))
          .child(div().flex_none().text_size(12).text_color(t.dim).child(corner)))
        .when(Boolean(under), (el) => el.child(h_flex().h(20).mt(2).pl(stamp ? 24 : 22).gap(6).items_center().text_size(12).text_color(t.dim)
          .when(Boolean(branch) && Boolean(linked), (m) => m.child(worktreeMark(a, linked, branch, ghost)))
          .child(div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().text_ellipsis_middle().child(under)))), under ? 10 : 14)
        .when(!ghost, (el) => stop(view, t, `card-${a.address}`, el));
    }
    return withSubs(a, ghost, shell
      .child(h_flex().h(20).gap(6).items_center().text_size(12).text_color(t.dim)
        .child(avatar(a.space, a.space_name, 16))
        // Lifted, a pin keeps its glyph only while it stays among the pins.
        .when(pins.includes(a.address) && (!ghost || plan?.section === "pinned" || !plan), (el) => el.child(pin(a, ghost)))
        .child(div().flex_1().min_w(0).truncate().child(a.space_name ?? ""))
        .child(corner))
      .child(h_flex().h(20).mt(4).gap(6).items_center()
        .child(titleEl(a, leads || over || swept(a) ? t.foreground : t.muted, leads))
        .when(Boolean(foldEl), (el) => el.child(foldEl))
        // Marks go on the third line when there is one, as in T3, so the title keeps its whole line.
        .when(Boolean(marks) && !branch, (el) => el.child(marks)))
      .when(Boolean(branch), (el) => el.child(h_flex().h(16).mt(2).gap(6).items_center().text_size(12).text_color(t.dim)
        .when(Boolean(linked), (m) => m.child(worktreeMark(a, linked, branch, ghost)))
        // T3's MiddleTruncate: a branch's start and end tell it apart.
        .child(div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().text_ellipsis_middle().child(branch))
        .when(Boolean(marks), (m) => m.child(marks)))), 8)
      .when(!ghost, (el) => stop(view, t, `card-${a.address}`, el));
  };

  // The Chief's card: a Project card's anatomy (48 high, the state in the corner, its marks and sub-agents), its badge in
  // place of the ringed mark. Fixed in its slot above the list, so it has no pin, no snooze and isn't lifted, but keeps
  // hover Settle / Un-settle when idle or done.
  const chiefCard = (a) => {
    const face = model.chiefFace, st = state(a), on = viewing(a), fact = facts(a), { machine, attention, failed } = fact;
    const settled = Boolean(settledAt(a));
    const showDone = st === "done" && !settled;
    const branch = fact.branch && !["main", "master", "trunk"].includes(fact.branch) ? fact.branch : null;
    const linked = checkouts.get(fact, true);
    const inboxMark = plannotatorButton(view, t, { mod: "mods/t3-inbox", address: a.address, info: plannotator?.forAddress(a.address, true), now, delay, ghost: false, justDropped, keyContext: "InboxPlannotatorMenu", actionName: "t3_inbox_plannotator_pick" });
    const boardMark = cardMark(a.address, false), remindEl = remindMark(a.address, false);
    const pMenu = view.plannotatorMenu === a.address;
    const actId = settled ? `unsettle-${a.address}` : `settle-${a.address}`;
    const actLabel = settled ? "Un-settle" : "Settle agent";
    const actIcon = settled ? "mods/t3-inbox/icons/undo.svg" : "mods/t3-inbox/icons/check.svg";
    const over = !dragging && !view.sweep?.moved && (pMenu || view.hovered === a.address || within(view, [`card-${a.address}`, actId, `plannotator-${a.address}`, `board-card-${a.address}`]));
    const offer = over && !busy(a);
    const leads = on || st === "blocked" || showDone;
    const color = leads || over ? t.foreground : t.muted;
    const marks = remindEl || inboxMark || boardMark || machine ? h_flex().gap(4).flex_none().items_center()
      .when(Boolean(remindEl), (el) => el.child(remindEl))
      .when(Boolean(inboxMark), (el) => el.child(inboxMark))
      .when(Boolean(boardMark), (el) => el.child(boardMark))
      .when(Boolean(machine), (el) => el.child(div().id(`machine-${a.address}`).accessibility_label(`On ${machine}`).flex_none()
        .child(svg("mods/t3-inbox/icons/server.svg").size(14).text_color(t.dim)))) : null;
    const pill = (c, mark, label, time) => h_flex().id(`state-${a.address}`).h(20).gap(4).flex_none().items_center().font_medium().text_color(c)
      .child(mark).child(div().child(label))
      .when(Boolean(time), (el) => el.children(time.split(" ").map((part) => div().font_family(settings().font_family ?? "JetBrains Mono").child(part))));
    const word = running(a)
      ? pill(t.working, svg("mods/t3-inbox/icons/circle-dashed.svg").size(16).flex_none().text_color(t.working), "Working", started(a) > 0 && started(a) < Infinity ? took(started(a), now) : null)
      : st === "blocked" ? pill(failed ? t.ansi1 : t.blocked, statusMark("mods/t3-inbox", t, failed ? "error" : "blocked", 16), attention ?? "Needs you", null)
      : showDone ? pill(t.ansi2, svg("mods/t3-inbox/icons/circle-check.svg").size(16).flex_none().text_color(t.ansi2), "Done")
      : div().id(`state-${a.address}`).flex_none().child(since(a) > 0 ? ago(since(a), now) : "");
    const corner = h_flex().id(`corner-${a.address}`).relative().h(20).gap(4).flex_none().items_center().justify_end()
      .when(offer, (el) => el.on_hover((h, cx) => { view.detailsHold = h ? a.address : null; cx.notify(); }))
      .child(div().flex_none().when(offer, (s) => s.absolute().top(0).right(0).opacity(0)).when(!offer, (s) => s.opacity(1).transition("opacity", MOTION)).child(word))
      .child(div().when(!offer, (el) => el.absolute().top(0).right(0)).child(tip(view, t, actId, actLabel, h_flex().id(actId).h(20).w(22).mr(-4).flex_none().items_center().justify_center().rounded(6)
        .text_color(lit(actId, t.muted)).opacity(offer ? 1 : 0).transition("opacity", MOTION)
        .when(offer, (el) => el.on_hover(glow(view, actId)).role("button").accessibility_label(settled ? "Un-settle" : "Settle")
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => {
            cx.stop_propagation();
            if (justDropped()) return;
            view.hot = null;
            if (settled) unsettle(a, cx);
            else settle([a], cx);
            cx.notify();
          }))
        .child(svg(actIcon).size(14).flex_none().text_color(lit(actId, t.muted)))
        .when(offer, (el) => stop(view, t, actId, el, 6)), { action: on ? settleKey() : undefined, delay })));
    const { count } = subsOf(a);
    const foldEl = count ? fold(a, count, false) : null;
    const shell = v_flex().id(`card-${a.address}`).relative().px(8).py(branch ? 10 : 14).flex_none().rounded(6)
      .opacity(running(a) && !on && !over ? 0.7 : 1).transition("opacity", MOTION)
      .when([view.hovered, view.details, view.detailsOut].includes(a.address), (r) => r.child(details(a)))
      .on_mouse_move((e) => { if (!overSubRow(view)) detailsAt(view, a.address, e); })
      .role("button").accessibility_label(title(a)).aria_selected(on).on_hover(hover(a)).when(Boolean(menuMod), context(a))
      .on_click(open(a))
      .when(on, (el) => el.bg(t.selected))
      .when(!on && !dragging && !view.sweep?.moved, (el) => el.when(pMenu, (m) => m.bg(t.hover)).hover((s) => s.bg(t.hover)).active((s) => s.bg(t.selected)))
      .child(h_flex().h(20).gap(6).items_center()
        .child(h_flex().size(16).flex_none().items_center().justify_center().child(chiefBadge(face, 16, color)))
        .child(h_flex().flex_1().min_w(0).gap(6).items_center()
          .child(div().min_w(0).truncate().text_size(14).font_medium().text_color(color).child(face.title))
          .when(Boolean(foldEl), (el) => el.child(foldEl))
          .when(Boolean(marks), (el) => el.child(marks)))
        .child(div().flex_none().text_size(12).text_color(t.dim).child(corner)))
      .when(Boolean(branch), (el) => el.child(h_flex().h(20).mt(2).pl(22).gap(6).items_center().text_size(12).text_color(t.dim)
        .when(Boolean(linked), (m) => m.child(worktreeMark(a, linked, branch, false)))
        .child(div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().text_ellipsis_middle().child(branch))));
    return stop(view, t, `card-${a.address}`, withSubs(a, false, shell, branch ? 10 : 14));
  };

  // A settled or snoozed row: one dim line; viewing it leaves it so. Hovered it brightens and its time becomes a
  // bare undo arrow, or for a snoozed one, which shows when it comes back, Wake's crossed-out alarm clock, as in T3.
  const slim = (a, ghost) => {
    const inboxInfo = plannotator?.forAddress(a.address, !ghost);
    const inboxMark = plannotatorButton(view, t, { mod: "mods/t3-inbox", address: a.address, info: inboxInfo, now, delay, ghost, justDropped, keyContext: "InboxPlannotatorMenu", actionName: "t3_inbox_plannotator_pick" });
    const boardMark = a.mod ? null : cardMark(a.address, ghost), remindEl = a.mod ? null : remindMark(a.address, ghost);
    const pMenu = !ghost && view.plannotatorMenu === a.address;
    const on = viewing(a), over = !dragging && !view.sweep?.moved && (pMenu || view.hovered === a.address || within(view, [`slim-${a.address}`, `wake-${a.address}`, `unsettle-${a.address}`, `plannotator-${a.address}`, `board-card-${a.address}`])), bright = on || over || ghost || swept(a);
    const napping = hidden(a), undoId = `${napping ? "wake" : "unsettle"}-${a.address}`, undoLabel = napping ? "Wake agent" : "Un-settle";
    // As T3's settled rows: its project's mark, not its program's.
    const mark = avatar(a.space, a.space_name, 16);
    const undo = h_flex().id(undoId).h(24).px(6).flex_none().items_center().justify_center().rounded(6)
      .opacity(over ? 1 : 0).transition("opacity", MOTION)
      // Faded out it's no button: a click there is the row's.
      .when(over, (el) => el.on_hover(glow(view, undoId)).role("button").accessibility_label(undoLabel)
        .on_mouse_down("left", sweepFrom(napping ? "unsnooze" : "unsettle", a)).on_click((_e, cx) => {
        cx.stop_propagation();
        if (justDropped()) return;
        view.sweep = null;
        away(a, cx);
        if (napping) wake(a, cx); else unsettle(a, cx);
        cx.notify();
      }))
      .child(svg(`mods/t3-inbox/icons/${napping ? "alarm-clock-off" : "undo"}.svg`).size(napping ? 12 : 14).mb(1).flex_none().text_color(lit(undoId, t.muted)))
      .when(over, (el) => stop(view, t, undoId, el, 6));
    const time = napping
      ? h_flex().gap(4).items_center().text_color(t.accent).child(svg("mods/t3-inbox/icons/alarm-clock.svg").size(12).flex_none().text_color(t.accent)).child(left(napUntil(a), now))
      : !ghost && ago(settledAt(a)[0], now);
    const base = h_flex().id(`${ghost ? "ghost-" : ""}slim-${a.address}`).h(SLIM).px(8).gap(10).flex_none().items_center().rounded(6);
    return (ghost ? base : row(base, a, details).role("button").accessibility_label(title(a)).on_hover(hover(a)).when(Boolean(menuMod), context(a)).on_click(open(a)))
      .when(on, (el) => el.bg(t.selected))
      .when(!on && !ghost && !dragging && !view.sweep?.moved, (el) => el.when(pMenu, (m) => m.bg(t.hover)).hover((s) => s.bg(t.hover)).active((s) => s.bg(t.selected)))
      .child(h_flex().id(`slim-mark-${a.address}`).size(16).flex_none().items_center().justify_center().opacity(bright ? 1 : 0.4).transition("opacity", MOTION).child(ghost ? mark : tipMark(view, t, `slim-space-${a.address}`, a.space_name, mark, { delay })))
      .child(titleEl(a, bright ? t.foreground : t.muted, on))
      .when(Boolean(remindEl), (el) => el.child(remindEl))
      .when(Boolean(inboxMark), (el) => el.child(inboxMark))
      .when(Boolean(boardMark), (el) => el.child(boardMark))
      .child(ghost ? (verb ? badge(verb) : div()) : swept(a) ? badge(view.sweep.action === "unsnooze" ? "wake" : "unsettle")
        // T3's corner: the time fades out on hover as the undo arrow fades in over it.
        : h_flex().id(`slim-corner-${a.address}`).relative().h(24).min_w(32).flex_none().items_center().justify_end()
          .child(div().flex_none().text_size(12).text_color(t.dim).opacity(over ? 0 : 1).transition("opacity", MOTION).child(time))
          .child(div().absolute().top(0).right(-4).child(tip(view, t, undoId, undoLabel, undo, { action: on && !napping ? settleKey() : undefined, delay }))))
      .when(!ghost, (el) => stop(view, t, `slim-${a.address}`, el));
  };


  return { card, slim, go: actions.go, hasSub: (id) => drawnSubs.has(id), flushCheckouts: checkouts.flush, flushPlannotator: (cx) => plannotator?.flush(cx) };
}
