import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Popup } from "gpui-base";
import { settings, props, run } from "herdr";
import { namer, subAgentName } from "./name.js";
import { projectMark } from "./project.js";
import { glow, tip, tipMark, keyOf } from "./tip.js";
import { MOTION, foldArrow } from "./motion.js";
import { detailsLive, detailsFor, detailsLine, detailsCard, detailsAt } from "./details.js";
import { programIcon } from "./program.js";
import { statusMark, took } from "./status-mark.js";
import { focusStop, onStop, stop, within } from "./focus.js";
import { leaveSidebar } from "./sidebar-nav.js";
import { snoozeButton } from "./snooze.js";
import { SLIM } from "./list-view.js";
import { TRUNK, ago, inboxCardFace, inboxSubRows, overSubRow } from "./row-model.js";
import { projectLabels } from "./lists-filter.js";
import { ownStatus } from "./tree.js";
import { machineOf } from "./machine.js";
import { openMenu } from "./menu.js";
import { button, radiusOf } from "./button.js";
import { worktreeLabel } from "./worktree.js";
import { boardCardButton, plannotatorButton } from "./plannotator.js";
import { pin as pinAgent } from "./pins.js";
import { reminderMark } from "./reminders.js";
import { automationBands } from "./automation.js";
import { elapsed, metaColor, opaqueOver, quietGlyph, quietRow, quietState, rollupMark } from "./quiet.js";
import { RADIUS } from "./tokens.js";
import { chiefBadge } from "./chief-view.js";
import { t3Settings } from "./layout-settings.js";

// The settle key: the layout's tab bar holds it; a standalone Inbox, its own command.
const settleKey = () => keyOf("nexus-tabs.settle") ? "nexus-tabs.settle" : "nexus-inbox.settle";

// A Project card's time slot: the widest time there is, `44m`, draws 24.5 wide at 12px in Geist.
const AGE_W = 26;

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
  const mono = settings()?.font_family ?? "JetBrains Mono";
  const named = model.nameOf ?? namer({ terminals: model.all, spaces: sp, agents: model.every, panes: ps });
  // The Chief goes by its own name (lists-filter.js chiefFace), wherever a row names it.
  const isChief = (a) => Boolean(model.chief) && a.address === model.chief.address;
  const title = Object.assign((a) => isChief(a) ? model.chiefFace.title : named(a), { parts: (a) => isChief(a) ? { title: model.chiefFace.title } : named.parts(a) });
  const titleEl = (a, color, medium, flex = true) => {
    const p = title.parts(a);
    if (!p.tag) return div().when(flex, (el) => el.flex_1()).min_w(0).truncate().text_size(14).when(medium, (el) => el.font_medium()).text_color(color).child(p.title);
    return h_flex().when(flex, (el) => el.flex_1()).min_w(0).gap(6).items_center()
      .child(div().min_w(0).truncate().text_size(14).when(medium, (el) => el.font_medium()).text_color(color).child(p.title))
      .child(div().flex_none().whitespace_nowrap().text_size(12).text_color(t.dim).child(p.tag));
  };
  // A Project's card or a Space's (row-model.js inboxCardFace).
  // The trunk says nothing on a card; its details still name it.
  const faceOf = (a, on, branch = TRUNK.has(on) ? null : on) => a.mod ? { project: false, name: a.space_name ?? "", detail: "", branch }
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
  // A space's mark, as nexus-spaces draws it.
  const avatar = (id, name, size) => projectMark("mods/nexus-inbox", sp.find((s) => s.id === id) ?? { name: name ?? "" }, size, t, ps);
  // A control's label in a row belongs to the same group as the row's card, so it too opens at once.
  const delay = detailsLive(view) ? 0 : 150;
  // When a keyboard-focused card leaves Active/Pinned (Settle), land on its neighbor card instead of an unmounted handle.
  const nextCardStop = (a) => {
    const cards = [...(model.chief ? [model.chief] : []), ...(model.pinned ?? []), ...(model.visibleOut ?? model.out ?? []), ...(model.busyRows ?? [])];
    const i = cards.findIndex((x) => x.address === a.address);
    const neighbor = cards[i + 1] ?? cards[i - 1];
    return neighbor ? `card-${neighbor.address}` : "settled-header";
  };
  const pin = (a, ghost) => {
    if (ghost) return h_flex().size(16).flex_none().items_center().justify_center()
      .child(svg("mods/nexus-inbox/icons/pin.svg").size(12).text_color(t.dim));
    const id = `unpin-${a.address}`, label = "Unpin agent", hot = view.hot === id || within(view, [id]);
    const el = button(t, id, { size: "tiny", surface: "row", label, hot,
      icon: hot ? "mods/nexus-inbox/icons/pin-off.svg" : "mods/nexus-inbox/icons/pin.svg" })
      .on_hover(glow(view, id)).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        cx.stop_propagation();
        if (justDropped()) return;
        const kb = onStop(view) === id;
        view.hot = null;
        away(a, cx);
        unpinRow(a.address, cx);
        if (kb) focusStop(view, `card-${a.address}`);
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
  const gitMark = () => svg("mods/nexus-inbox/icons/git-branch.svg").size(12).flex_none().text_color(t.muted);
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
        machine && detailsLine(t, svg("mods/nexus-inbox/icons/server.svg").size(12).flex_none().text_color(t.muted), machine),
        branch && detailsLine(t, gitMark(), branch),
        pic && detailsLine(t, div().flex_none().opacity(0.6).child(pic), a.program.name),
        hasError && h_flex().gap(8).items_center().text_color(t.ansi1).child(statusMark("mods/nexus-inbox", t, "error")).child("Error occurred"),
      ], { hide: Boolean(view.hot) || view.detailsHold === a.address }).ml(4)));
  };
  const worktreeMark = (a, root, branch, ghost) => {
    const icon = svg("mods/nexus-inbox/icons/folder-git-2.svg").size(14).flex_none().text_color(t.muted);
    if (ghost) return icon;
    const label = worktreeLabel(root, branch);
    return tipMark(view, t, `worktree-${a.address}`, label, div().role("image").accessibility_label(label).child(icon), { delay });
  };

  // A card's sub-agents, as the Agents list's rows: under the card, a tree guide, its program, name and state. A click peeks.
  const listed = new Map(model.every.map((x) => [x.address, x.status]));
  const drawnSubs = new Set();
  // The one the person is in: its own row lights too, where it has one under the card in view.
  const shown = model.f?.pane ? model.f.terminal : null;
  const isProject = (a) => { const { lead, projectSlug } = projectLabels(model.term?.get(a.address)); return !a.mod && lead && Boolean(projectSlug); };
  // A Project folds whole, any other card only its sub-agents.
  const foldsOf = (a) => isProject(a) ? ["foldedCards", "cards.folded"] : ["foldedSubs", "subs.folded"];
  const isFolded = (a) => Boolean(view[foldsOf(a)[0]]?.[a.address]);
  const roster = view.roster?.frame();
  const sinceOf = model.sinceOf ?? (() => 0);
  const bands = automationBands(view, t, { now, delay, ps, shown, sinceOf, go: actions.go, justDropped, drawn: drawnSubs, hasPane: (address) => model.every.some((x) => x.address === address && !x.peek) });
  // What stands under a card: its workers, and its Automation's items. A folded Project shows neither, only what its rollup says.
  const contents = new Map();
  const subsOf = (a) => {
    if (contents.has(a.address)) return contents.get(a.address);
    const project = isProject(a), leadsOnly = !isChief(a) && Boolean(model.filters?.leadsOnly);
    const { count, rows, crew } = a.mod ? { count: 0, rows: [], crew: [] } : inboxSubRows(model.all, a.address, { leadsOnly, folded: !project && isFolded(a), listed });
    const roles = project && !leadsOnly ? roster?.roles(machineOf(a.address), projectLabels(model.term?.get(a.address)).projectSlug) ?? [] : [];
    const found = { count, rows, items: a.mod ? [] : bands.items(roles, crew, model.reminders?.get(a.address) ?? [], model.filters?.crew === "hide") };
    contents.set(a.address, found);
    return found;
  };
  const foldCard = (a, folded) => {
    const [key, stored] = foldsOf(a);
    view[key] = { ...(view[key] ?? {}), [a.address]: folded };
    if (!folded) delete view[key][a.address];
    localStorage.setItem(stored, JSON.stringify(view[key]));
  };
  const toggleSubs = (a, cx) => { foldCard(a, !isFolded(a)); cx.notify(); };
  // The card's ground, solid: what lies over its words stands on it. The pointer on a row inside is on the card too.
  const groundOf = (a, ghost) => {
    const { rows, items } = subsOf(a);
    const inside = [a.address, ...rows.map((s) => `inbox-sub-${s.k.address}`), ...items.map((x) => x.id)].includes(view.hovered) || view.napMenu === a.address || view.plannotatorMenu === a.address;
    const wash = ghost || viewing(a) ? t.selected : inside && !dragging && !view.sweep?.moved ? t.hover : t.chrome;
    return opaqueOver(wash, t.chrome);
  };
  // Read against the hovered ground, so a time keeps its color as the pointer comes and goes.
  const metaOf = (a, ghost) => metaColor(t, opaqueOver(ghost || viewing(a) ? t.selected : t.hover, t.chrome));
  // A Project's card folds by its own chevron (cardFold).
  const fold = (a, count, ghost) => {
    const open = !view.foldedSubs?.[a.address], id = `subs-fold-${a.address}`, hot = !ghost && view.hot === id, color = hot ? t.foreground : t.dim;
    const label = `${open ? "Hide" : "Show"} ${count} ${count === 1 ? "agent" : "agents"}`;
    const base = button(t, ghost ? undefined : id, { size: "micro", wide: true, surface: "row", label, hot }).gap(2)
      .child(div().font_family(mono).child(String(count)))
      .child(foldArrow("nexus-inbox", ghost ? null : `${id}-arrow`, open, 12, color));
    if (ghost) return base;
    return tip(view, t, id, label, stop(view, t, id, base.on_hover(glow(view, id))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); if (justDropped()) return; view.hot = null; toggleSubs(a, cx); }), radiusOf("micro")), { delay });
  };
  // Its Board card (a `card=` label).
  const cardMark = (address, ghost) => boardCardButton(view, t, { mod: "mods/nexus-inbox", address, card: plannotator?.cardFor(address, !ghost), delay, ghost, justDropped });
  const remindMark = (address, ghost) => reminderMark(view, t, address, { slug: projectLabels(model.term?.get(address)).projectSlug, delay, ghost });
  // A sub-agent's own details, as a card's: its name, its program and its state with how long.
  const subWords = { working: "Working", blocked: "Needs you", error: "Error occurred", done: "Done", idle: "Idle" };
  const subDetails = (s, rowId) => {
    const k = s.k, pic = programIcon(k.program, 12, t.muted), at = sinceOf(k.address), slug = projectLabels(k).projectSlug;
    const reminder = view.reminders?.forAddress(k.address, slug)[0];
    const when = !at ? "" : s.st === "working" ? took(at, now) : ago(at, now) === "just now" ? "just now" : `${ago(at, now)} ago`;
    const mark = s.st === "working" || s.st === "blocked" || s.st === "error" || s.st === "done" ? statusMark("mods/nexus-inbox", t, s.st)
      : div().size(8).mx(2).flex_none().rounded_full().border(1.5).border_color(t.idle ?? t.dim);
    return Popup.new(`details-${rowId}`, div()).absolute().top(-1).right(-1).size(1)
      .when(view.details === rowId || view.detailsOut === rowId, (pop) => pop.content(detailsCard(view, t, rowId, subAgentName(k), [
        pic && detailsLine(t, div().flex_none().opacity(0.6).child(pic), k.program?.name ?? ""),
        detailsLine(t, mark, [subWords[s.st] ?? "Idle", when].filter(Boolean).join(" · ")),
        reminder && detailsLine(t, svg("mods/nexus-inbox/icons/clock.svg").size(12).flex_none().text_color(t.muted), `Reminder running: ${reminder.message}`),
      ], { hide: Boolean(view.hot) }).ml(4)));
  };
  const harnessIcon = Boolean(t3Settings().workerHarnessIcon);
  // A worker's name starts on the card's name edge, 12 further in for each level under it. Its Board card shows only hovered.
  const subRow = (s, { ghost, ground, meta }) => {
    const k = s.k, rowId = `inbox-sub-${k.address}`, name = subAgentName(k), state = quietState(s.st);
    const over = !ghost && (view.hovered === rowId || within(view, [rowId, `board-card-${k.address}`]));
    const boardMark = ghost ? null : cardMark(k.address, false), pic = harnessIcon ? programIcon(k.program, 14, t.muted) : null;
    const lead = harnessIcon || s.depth > 0 ? h_flex().pl(s.depth * 12).flex_none().items_center()
      .when(harnessIcon, (el) => el.child(h_flex().size(16).flex_none().items_center().justify_center().opacity(0.8).when(Boolean(pic), (i) => i.child(pic)))) : null;
    if (!ghost) drawnSubs.add(rowId);
    return quietRow(view, t, rowId, { state, name, ghost, ground, meta, over, on: !ghost && model.inView === k.address, icon: lead, gap: 8,
      label: `${name}, ${subWords[s.st] ?? "Idle"}`, time: state === "live" ? elapsed(sinceOf(k.address), now) : null,
      tray: boardMark ? [h_flex().h(20).px(2).items_center().child(boardMark)] : [],
      details: () => subDetails(s, rowId),
      // Its own details, not its card's: the card's go while the pointer is on it.
      hover: (o, cx) => {
        if (o) { view.hovered = rowId; detailsFor(view, rowId, cx); }
        else if (view.hovered === rowId) { view.hovered = null; detailsFor(view, null, cx); }
        cx.notify();
      },
      move: (e) => detailsAt(view, rowId, e),
      also: (el) => el.when(Boolean(menuMod), context({ address: k.address })),
      open: (cx) => {
        if (justDropped()) return;
        detailsFor(view, null, cx);
        run("terminal.peek", { terminal: k.address });
      } });
  };
  // `pad`: the card's own padding below its words, which the rows and the band take over, to end on the card's edge.
  const withSubs = (a, ghost, el, pad) => {
    const { rows, items } = subsOf(a), project = isProject(a);
    if (project && isFolded(a)) return el;
    const o = { ghost, ground: groundOf(a, ghost), meta: metaOf(a, ghost) };
    return el
      .when(rows.length > 0, (c) => c.pb(items.length ? 0 : 6).child(v_flex().when(!ghost, (w) => w.id(`card-workers-${a.address}`)).mt(project ? pad : 4).mx(-6).children(rows.map((s) => subRow(s, o)))))
      .when(items.length > 0, (c) => c.pb(0).child(bands.band(a.address, items, o).mt(rows.length ? 6 : pad)));
  };
  const foldable = (a) => { const { rows, items } = subsOf(a); return rows.length + items.length > 0; };
  // A Project card's chevron, in a slot of its own so the times line up on cards with nothing to fold.
  const cardFold = (a, ghost, can) => {
    // 14 wide, 1 over the card's inset, so its 12px glyph stays in the sidebar's chevron column.
    const slot = h_flex().h(20).w(14).mr(-1).flex_none().items_center().justify_center();
    if (!can) return slot;
    const id = `card-fold-${a.address}`, open = !isFolded(a), label = open ? "Collapse card" : "Expand card", hot = !ghost && (view.hot === id || within(view, [id]));
    const arrow = foldArrow("nexus-inbox", ghost ? null : `${id}-arrow`, open, 12, hot ? t.foreground : t.dim);
    if (ghost) return slot.child(arrow);
    return tip(view, t, id, label, stop(view, t, id, slot.id(id).rounded(RADIUS.sm).cursor_pointer()
      .role("button").accessibility_label(label).on_hover(glow(view, id))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); if (justDropped()) return; toggleSubs(a, cx); })
      .child(arrow), RADIUS.sm), { delay });
  };
  // The Lead's own state, not its workers', the words on hover. `slot` is always AGE_W wide, so every card's envelope, just before
  // it, is in one column: the time, or the glyph of a state that has none. `mark`: a running Lead's arc, for before the envelope.
  const leadState = (a, fact, meta, ghost) => {
    const own = ownStatus(a.status, a.address, model.all), state = fact.failed ? "failed" : quietState(own), at = sinceOf(a.address) || since(a);
    const time = state === "live" ? elapsed(at, now) : state === "rest" && at > 0 ? ago(at, now).replace("just now", "now") : "";
    const says = state === "live" ? `Lead working${time && ` for ${time}`}` : state === "rest" ? [own === "done" ? "Lead done, not seen yet" : "Lead idle", time].filter(Boolean).join(" · ") : `Lead: ${fact.attention ?? "Needs you"}`;
    const glyph = quietGlyph(t, state), short = time.split(" ")[0];
    const slot = h_flex().w(AGE_W).h(20).flex_none().items_center().justify_end().whitespace_nowrap().text_size(12).text_color(meta)
      .when(Boolean(short), (el) => el.font_family(mono)).child(short || glyph || "");
    const mark = short && glyph ? h_flex().h(20).flex_none().items_center().child(glyph) : null;
    if (ghost) return { mark, slot };
    return { mark: mark && tipMark(view, t, `state-mark-${a.address}`, says, mark, { delay }),
      slot: tipMark(view, t, `state-${a.address}`, says, slot.role("image").accessibility_label(says), { delay }) };
  };

  // `ghost`: the copy that follows the pointer, drawn without handlers or ids the list already uses.
  const card = (a, ghost, { groupedSpace = false, groupedMachine = false } = {}) => {
    if (isChief(a)) return chiefCard(a);
    const st = state(a), on = viewing(a);
    const fact = facts(a), { machine, attention, failed } = fact;
    const face = faceOf(a, fact.branch), branch = face.branch;
    const linked = checkouts.get(fact, !ghost);
    const inboxInfo = plannotator?.forAddress(a.address, !ghost);
    // A Project's envelope stands before its Lead's time (projectLine), colored while threads wait; any other card's is among its marks.
    const inboxMark = plannotatorButton(view, t, { mod: "mods/nexus-inbox", address: a.address, info: inboxInfo, now, delay, ghost, tint: face.project, justDropped, keyContext: "InboxPlannotatorMenu", actionName: "nexus_inbox_plannotator_pick" });
    const boardMark = a.mod ? null : cardMark(a.address, ghost), remindEl = a.mod || face.project ? null : remindMark(a.address, ghost);
    // Snooze is offered for anything not needing the person, working too, as T3's. A failed turn counts as needing them
    // here, and a mod pane has no terminal to hold the label.
    const canNap = !ghost && !a.mod && st !== "blocked", menu = canNap && view.napMenu === a.address;
    const pMenu = !ghost && view.plannotatorMenu === a.address;
    // The pointer or keys going into its menu leave the card, but it stays as it was: the menu hangs from the clock, and
    // Settle going would pull the clock, and the menu with it, out from under the pointer.
    const over = !dragging && !view.sweep?.moved && (menu || pMenu || view.hovered === a.address || within(view, [`card-${a.address}`, `unpin-${a.address}`, `pin-${a.address}`, `settle-${a.address}`, `snooze-${a.address}`, `woke-${a.address}`, `plannotator-${a.address}`, `board-card-${a.address}`, `card-fold-${a.address}`]));
    // As T3's rows: what you're on or what wants you leads; the rest recede until hovered, in color only so nothing reflows.
    const leads = on || ghost || st === "blocked" || st === "done" || woke(a);
    const showMachine = Boolean(machine) && !groupedMachine;
    // The last mark's glyph ends on the card's right edge, where the corner's time and Settle's check do: each mark's own inset, overhung.
    const own = face.project ? null : inboxMark;
    const tail = showMachine ? 0 : boardMark ? 2 : own ? 1 : 0;
    const marks = remindEl || own || boardMark || showMachine ? h_flex().gap(4).mr(-tail).flex_none().items_center()
      .when(Boolean(remindEl), (el) => el.child(remindEl))
      .when(Boolean(own), (el) => el.child(own))
      .when(Boolean(boardMark), (el) => el.child(boardMark))
      .when(showMachine, (el) => el.child(div().when(!ghost, (m) => m.id(`machine-${a.address}`).accessibility_label(`On ${machine}`))
        .flex_none().child(svg("mods/nexus-inbox/icons/server.svg").size(14).text_color(t.dim)))) : null;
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
    const makeWokeMark = (interactive = true) => woke(a) && (interactive
      ? tip(view, t, `woke-${a.address}`, "Clear Woke mark", stop(view, t, `woke-${a.address}`, h_flex().id(`woke-${a.address}`).h(20).gap(4).flex_none().items_center().font_medium().text_color(t.blocked)
        .hover((s) => s.underline()).on_hover(glow(view, `woke-${a.address}`)).role("button").accessibility_label("Clear Woke mark")
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => {
          cx.stop_propagation();
          const kb = onStop(view) === `woke-${a.address}`;
          view.hot = null; // It goes, before the pointer can report leaving it.
          wake(a, cx);
          if (kb) focusStop(view, `card-${a.address}`);
          cx.notify();
        })
        .child(svg("mods/nexus-inbox/icons/alarm-clock.svg").size(16).flex_none().text_color(t.blocked)).child("Woke"), 4), { delay })
      : h_flex().h(20).gap(4).flex_none().items_center().font_medium().text_color(t.blocked)
        .child(svg("mods/nexus-inbox/icons/alarm-clock.svg").size(16).flex_none().text_color(t.blocked)).child("Woke"));
    const acting = offer || napOffer || pinOffer;
    const keepWoke = !face.project && acting && !menu && woke(a);
    // Lifted, or marked by a sweep, the corner says what letting go will do instead.
    // The state or the time, faded out on hover where Settle fades in over it, as T3's corner.
    const word = running(a)
        ? pill(t.working, svg("mods/nexus-inbox/icons/circle-dashed.svg").size(16).flex_none().text_color(t.working),
          "Working", started(a) > 0 && started(a) < Infinity ? took(started(a), now) : null)
        : st === "blocked"
          ? pill(failed ? t.ansi1 : t.blocked, statusMark("mods/nexus-inbox", t, failed ? "error" : "blocked", 16), attention ?? "Needs you", null)
          : makeWokeMark(!acting)
            || (st === "done"
              ? pill(t.ansi2, svg("mods/nexus-inbox/icons/circle-check.svg").size(16).flex_none().text_color(t.ansi2), "Done")
              : div().id(`state-${a.address}`).flex_none().font_family(mono).min_w(24).text_right().child(since(a) > 0 ? ago(since(a), now) : ""));
    // Still at work when it wakes, it says both, as T3's row; hovered, Woke stays and Working makes way.
    const status = !face.project && running(a) && woke(a) ? h_flex().gap(4).flex_none().items_center().child(word).child(makeWokeMark(!acting)) : word;
    // T3's align="end" with its flip, here since Popover only clamps: right edges together if the menu fits left of the clock, else out over the sidebar.
    const clock = canNap && snoozeButton(view, t, a, { now, offer: napOffer, delay }, pick);
    // Keep controls in an absolute overlay over the right edge so hovering/focusing never reflows the line or shifts sibling buttons.
    const pinnable = !ghost && !a.mod && !pins.includes(a.address);
    const controls = h_flex().id(`controls-${a.address}`).h(20).flex_none().items_center().when(!acting, (el) => el.absolute().top(0).right(0))
        .when(pinnable, (el) => el.child(div().when(!pinOffer, (p) => p.absolute().top(0).right(0)).child(tip(view, t, pinId, "Pin agent",
          button(t, pinId, { size: "tiny", surface: "row", label: "Pin agent", icon: "mods/nexus-inbox/icons/pin.svg", hot: view.hot === pinId })
            .opacity(pinOffer ? 1 : 0).transition("opacity", MOTION)
            // Faded out it's no button: a click there is the card's.
            .when(pinOffer, (b) => stop(view, t, pinId, b.on_hover(glow(view, pinId)).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .on_click((_e, cx) => {
                cx.stop_propagation();
                if (justDropped()) return;
                const kb = onStop(view) === pinId;
                view.hot = null; // The card is about to move from under the pointer.
                away(a, cx);
                pinAgent(a.address);
                if (kb) focusStop(view, `unpin-${a.address}`);
                cx.notify();
              }), radiusOf("tiny"))), { delay }))))
        // Last, the clock's glyph ends on the edge, as Settle's check does.
        .when(Boolean(clock), (el) => el.child(div().flex_none().when(!offer, (c) => c.mr(-6)).child(clock)))
        .child(div().when(!offer, (el) => el.absolute().top(0).right(0)).child(tip(view, t, id, a.mod ? "Settle and close" : "Settle agent", h_flex().id(id).h(20).w(22).mr(-4).flex_none().items_center().justify_center().rounded(6)
        .text_color(lit(id, t.muted)).opacity(offer ? 1 : 0).transition("opacity", MOTION)
        // Faded out it's no button: a click there is the card's. As T3's row controls, hover only lights it: no ground.
        .when(offer, (el) => el.on_hover(glow(view, id)).role("button").accessibility_label(a.mod ? "Settle and close" : "Settle agent").when(!a.mod, (b) => b.on_mouse_down("left", sweepFrom("settle", a))).on_click((_e, cx) => {
          cx.stop_propagation();
          if (justDropped()) return;
          const kb = onStop(view) === id;
          // A click is no sweep. Its release stops here, so the sidebar's mouse-up won't end the one the press began.
          view.sweep = null;
          const moved = settle([a], cx);
          if (kb && !moved) focusStop(view, nextCardStop(a));
          cx.notify();
        }))
        .child(svg("mods/nexus-inbox/icons/check.svg").size(14).flex_none().text_color(lit(id, t.muted)))
        .when(offer, (el) => stop(view, t, id, el, 6)), { action: on ? settleKey() : undefined, delay })));
    // A Project's line places the controls and Woke itself (projectLine), and an element goes in one place only.
    const corner = face.project ? null : ghost ? (verb ? badge(verb) : div())
      : swept(a) ? badge("settle")
      // Keep status in flow at its rest width and overlay controls on the card ground so hover/focus never shifts the row.
      : h_flex().id(`corner-${a.address}`).relative().h(20).gap(4).flex_none().items_center().justify_end()
        .child(div().flex_none().opacity(acting ? 0 : 1).when(!acting, (s) => s.transition("opacity", MOTION)).child(status))
        .child(h_flex().absolute().top(0).right(0).h(20).gap(4).items_center().rounded(RADIUS.sm)
          .when(acting, (c) => c.pl(4).bg(groundOf(a, ghost)).on_hover((on, cx) => { view.detailsHold = on ? a.address : null; cx.notify(); }))
          .when(keepWoke, (c) => c.child(makeWokeMark(true)))
          .child(controls));
    const { count: subCount, rows: workers, items } = subsOf(a);
    const plainCard = !face.project && workers.length === 0 && items.length === 0;
    // T3's card row, 8 in, not T3's 10, so its words and icons end where the buttons' icons above do (t3-tokens「规则」R3).
    const base = v_flex().id(`${ghost ? "ghost-" : ""}card-${a.address}`).px(8).py(groupedSpace ? 6 : 8).flex_none().rounded(6)
      // A working row recedes until it's hovered or in view, as T3's.
      .when(!ghost, (el) => el.opacity(!face.project && running(a) && !woke(a) && !on && !over ? 0.7 : 1).transition("opacity", MOTION));
    const shell = (ghost ? base : row(base, a, details).role("button").accessibility_label(title(a)).on_hover(hover(a)).when(Boolean(menuMod), context(a))
      .on_click(open(a)).on_size_change((size) => { if (plainCard) view.cardH = size.height / zoom; }))
      .when(on, (el) => el.bg(t.selected))
      .when(!on && !ghost && !dragging && !view.sweep?.moved, (el) => el.when(menu || pMenu, (m) => m.bg(t.hover)).hover((s) => s.bg(t.hover)).active((s) => s.bg(t.selected)));
    const foldEl = subCount && !face.project ? fold(a, subCount, ghost) : null;
    // A Project's line: its name, then what a folded one holds, its Lead's arc, its envelope, time and chevron, which all stay put:
    // hovered, the controls open over the name's end, on the card's own ground.
    const projectLine = (name, color, can, lead = null) => {
      const meta = metaOf(a, ghost), moving = ghost ? verb && badge(verb) : swept(a) && badge("settle");
      const says = isFolded(a) ? rollupMark(view, t, `card-says-${a.address}`, [...workers.map((s) => ({ name: subAgentName(s.k), state: quietState(s.st) })), ...items], { meta, ghost, delay }) : null;
      const own = leadState(a, fact, meta, ghost), before = moving || (woke(a) ? div().flex_none().text_size(12).child(makeWokeMark(true)) : own.mark);
      return h_flex().h(20).gap(8).items_center().when(Boolean(lead), (el) => el.child(lead))
        .when(pins.includes(a.address) && (!ghost || plan?.section === "pinned" || !plan), (el) => el.child(pin(a, ghost)))
        .child(h_flex().relative().h(20).flex_1().min_w(0).gap(6).items_center()
          .child(div().min_w(0).truncate().text_size(14).font_medium().text_color(color).child(name))
          .when(Boolean(marks), (el) => el.child(marks.mr(0)))
          .when(!ghost && !swept(a), (el) => el.child(div().id(`corner-${a.address}`).absolute().top(0).right(0).h(20).rounded(RADIUS.sm)
            .when(acting, (c) => c.pl(4).bg(groundOf(a, ghost)).on_hover((on, cx) => { view.detailsHold = on ? a.address : null; cx.notify(); })).child(controls))))
        .when(Boolean(says), (el) => el.child(says))
        // Whatever has a width of its own goes before the envelope: from there on, every card's columns are the same.
        .when(Boolean(before), (el) => el.child(before))
        // Always reserve the 16px envelope column so async Plannotator data arrival never shifts the arc, rollup or title.
        .child(h_flex().gap(2).flex_none().items_center().child(inboxMark ?? div().size(16).flex_none()).child(own.slot).child(cardFold(a, ghost, can)));
    };
    if (groupedSpace) {
      const color = leads || over || swept(a) ? t.foreground : t.muted;
      // The group's header names the space: a Project's card doesn't say it again.
      const own = face.name !== a.space_name ? face.name : face.detail || "Lead";
      if (face.project) return withSubs(a, ghost, shell.child(projectLine(own, color, foldable(a)))
        .when(Boolean(branch) && !isFolded(a), (el) => el.child(h_flex().h(16).mt(2).gap(6).items_center().text_size(12).text_color(t.dim)
          .when(Boolean(linked), (m) => m.child(worktreeMark(a, linked, branch, ghost)))
          .child(div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().text_ellipsis_middle().child(branch)))), 6)
        .when(!ghost, (el) => stop(view, t, `card-${a.address}`, el));
      return withSubs(a, ghost, shell
        .child(h_flex().h(20).gap(6).items_center()
          .child(h_flex().flex_1().min_w(0).gap(6).items_center()
            .child(titleEl(a, color, leads, false))
            .when(Boolean(foldEl), (el) => el.child(foldEl)))
          .child(div().flex_none().text_size(12).text_color(t.dim).child(corner)))
        .when(Boolean(branch) || Boolean(marks), (el) => el.child(h_flex().h(16).mt(2).gap(6).items_center().text_size(12).text_color(t.dim)
          .when(Boolean(branch) && Boolean(linked), (m) => m.child(worktreeMark(a, linked, branch, ghost)))
          .child(div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().text_ellipsis_middle().child(branch ?? ""))
          .when(Boolean(marks), (m) => m.child(marks)))), 6)
        .when(!ghost, (el) => stop(view, t, `card-${a.address}`, el));
    }
    if (face.project) {
      // A Project: its mark and one line, 40 high; a branch or detail, when it has one, under the name. Folded, the line alone.
      const color = leads || over || swept(a) ? t.foreground : t.muted;
      const under = branch || face.detail;
      return withSubs(a, ghost, shell.py(10)
        .child(projectLine(face.name, color, foldable(a) || Boolean(under), avatar(a.space, a.space_name, 16)))
        .when(Boolean(under) && !isFolded(a), (el) => el.child(h_flex().h(20).mt(2).pl(24).gap(6).items_center().text_size(12).text_color(t.dim)
          .when(Boolean(branch) && Boolean(linked), (m) => m.child(worktreeMark(a, linked, branch, ghost)))
          .child(div().flex_1().min_w(0).overflow_hidden().whitespace_nowrap().text_ellipsis_middle().child(under)))), 10)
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
  // place of the mark. Fixed in its slot above the list, so it has no pin, no snooze and isn't lifted, but keeps
  // hover Settle / Un-settle when idle or done.
  const chiefCard = (a) => {
    const face = model.chiefFace, st = state(a), on = viewing(a), fact = facts(a), { machine, attention, failed } = fact;
    const settled = Boolean(settledAt(a));
    const showDone = st === "done" && !settled;
    const branch = fact.branch && !TRUNK.has(fact.branch) ? fact.branch : null;
    const linked = checkouts.get(fact, true);
    const inboxMark = plannotatorButton(view, t, { mod: "mods/nexus-inbox", address: a.address, info: plannotator?.forAddress(a.address, true), now, delay, ghost: false, justDropped, keyContext: "InboxPlannotatorMenu", actionName: "nexus_inbox_plannotator_pick" });
    const boardMark = cardMark(a.address, false), remindEl = remindMark(a.address, false);
    const pMenu = view.plannotatorMenu === a.address;
    const actId = settled ? `unsettle-${a.address}` : `settle-${a.address}`;
    const actLabel = settled ? "Un-settle" : "Settle agent";
    const actIcon = settled ? "mods/nexus-inbox/icons/undo.svg" : "mods/nexus-inbox/icons/check.svg";
    const over = !dragging && !view.sweep?.moved && (pMenu || view.hovered === a.address || within(view, [`card-${a.address}`, actId, `plannotator-${a.address}`, `board-card-${a.address}`]));
    const offer = over && !busy(a);
    const leads = on || st === "blocked" || showDone;
    const color = leads || over ? t.foreground : t.muted;
    const marks = remindEl || inboxMark || boardMark || machine ? h_flex().gap(4).flex_none().items_center()
      .when(Boolean(remindEl), (el) => el.child(remindEl))
      .when(Boolean(inboxMark), (el) => el.child(inboxMark))
      .when(Boolean(boardMark), (el) => el.child(boardMark))
      .when(Boolean(machine), (el) => el.child(div().id(`machine-${a.address}`).accessibility_label(`On ${machine}`).flex_none()
        .child(svg("mods/nexus-inbox/icons/server.svg").size(14).text_color(t.dim)))) : null;
    const pill = (c, mark, label, time) => h_flex().id(`state-${a.address}`).h(20).gap(4).flex_none().items_center().font_medium().text_color(c)
      .child(mark).child(div().child(label))
      .when(Boolean(time), (el) => el.children(time.split(" ").map((part) => div().font_family(settings().font_family ?? "JetBrains Mono").child(part))));
    const word = running(a)
      ? pill(t.working, svg("mods/nexus-inbox/icons/circle-dashed.svg").size(16).flex_none().text_color(t.working), "Working", started(a) > 0 && started(a) < Infinity ? took(started(a), now) : null)
      : st === "blocked" ? pill(failed ? t.ansi1 : t.blocked, statusMark("mods/nexus-inbox", t, failed ? "error" : "blocked", 16), attention ?? "Needs you", null)
      : showDone ? pill(t.ansi2, svg("mods/nexus-inbox/icons/circle-check.svg").size(16).flex_none().text_color(t.ansi2), "Done")
      : div().id(`state-${a.address}`).flex_none().font_family(mono).min_w(24).text_right().child(since(a) > 0 ? ago(since(a), now) : "");
    // Keep status in flow and overlay Settle/Un-settle on the card ground so hover/focus never shifts marks or fold chip.
    const corner = h_flex().id(`corner-${a.address}`).relative().h(20).gap(4).flex_none().items_center().justify_end()
      .child(div().flex_none().opacity(offer ? 0 : 1).when(!offer, (s) => s.transition("opacity", MOTION)).child(word))
      .child(div().absolute().top(0).right(0).h(20).rounded(RADIUS.sm)
        .when(offer, (el) => el.pl(4).bg(groundOf(a, false)).on_hover((h, cx) => { view.detailsHold = h ? a.address : null; cx.notify(); }))
        .child(tip(view, t, actId, actLabel, h_flex().id(actId).h(20).w(22).mr(-4).flex_none().items_center().justify_center().rounded(6)
        .text_color(lit(actId, t.muted)).opacity(offer ? 1 : 0).transition("opacity", MOTION)
        .when(offer, (el) => el.on_hover(glow(view, actId)).role("button").accessibility_label(actLabel)
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => {
            cx.stop_propagation();
            if (justDropped()) return;
            const kb = onStop(view) === actId;
            view.hot = null;
            if (settled) unsettle(a, cx);
            else settle([a], cx);
            if (kb) focusStop(view, settled ? `settle-${a.address}` : `unsettle-${a.address}`);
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
    const inboxMark = plannotatorButton(view, t, { mod: "mods/nexus-inbox", address: a.address, info: inboxInfo, now, delay, ghost, justDropped, keyContext: "InboxPlannotatorMenu", actionName: "nexus_inbox_plannotator_pick" });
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
        const kb = onStop(view) === undoId;
        view.sweep = null;
        away(a, cx);
        if (napping) wake(a, cx); else unsettle(a, cx);
        if (kb) focusStop(view, `card-${a.address}`);
        cx.notify();
      }))
      .child(svg(`mods/nexus-inbox/icons/${napping ? "alarm-clock-off" : "undo"}.svg`).size(napping ? 12 : 14).mb(1).flex_none().text_color(lit(undoId, t.muted)))
      .when(over, (el) => stop(view, t, undoId, el, 6));
    const time = napping
      ? left(napUntil(a), now)
      : !ghost && ago(settledAt(a)[0], now);
    const base = h_flex().id(`${ghost ? "ghost-" : ""}slim-${a.address}`).h(SLIM).px(8).gap(10).flex_none().items_center().rounded(6);
    return (ghost ? base : row(base, a, details).role("button").accessibility_label(title(a)).on_hover(hover(a)).when(Boolean(menuMod), context(a)).on_click(open(a)))
      .when(on, (el) => el.bg(t.selected))
      .when(!on && !ghost && !dragging && !view.sweep?.moved, (el) => el.when(pMenu, (m) => m.bg(t.hover)).hover((s) => s.bg(t.hover)).active((s) => s.bg(t.selected)))
      .child(h_flex().id(`slim-mark-${a.address}`).size(16).flex_none().items_center().justify_center().opacity(bright ? 1 : 0.4).transition("opacity", MOTION).child(mark))
      .child(titleEl(a, bright ? t.foreground : t.muted, on))
      .when(Boolean(remindEl), (el) => el.child(remindEl))
      .when(Boolean(inboxMark), (el) => el.child(inboxMark))
      .when(Boolean(boardMark), (el) => el.child(boardMark))
      .child(ghost ? (verb ? badge(verb) : div()) : swept(a) ? badge(view.sweep.action === "unsnooze" ? "wake" : "unsettle")
        // T3's corner: the time fades out on hover as the undo arrow fades in over it.
        : h_flex().id(`slim-corner-${a.address}`).relative().h(24).min_w(napping ? 40 : 32).flex_none().items_center().justify_end()
          .child(div().flex_none().font_family(mono).text_size(12).text_color(t.dim).opacity(over ? 0 : 1).transition("opacity", MOTION).child(time))
          .child(div().absolute().top(0).right(-4).child(tip(view, t, undoId, undoLabel, undo, { action: on && !napping ? settleKey() : undefined, delay }))))
      .when(!ghost, (el) => stop(view, t, `slim-${a.address}`, el));
  };


  return { card, slim, go: actions.go, hasSub: (id) => drawnSubs.has(id), flushRoster: (cx) => roster?.flush(cx),
    /** The keys' part of a card: a Project or a card with sub-agents folds with them, and its workers + Automation sit under it. */
    navCard: (a) => (isProject(a) ? foldable(a) : subsOf(a).count > 0) ? { expanded: !isFolded(a), toggle: (open) => foldCard(a, !open) } : {},
    navRows: (a, scrollIndex) => isProject(a) && isFolded(a) ? [] : [
      ...subsOf(a).rows.map((s) => ({
        id: `inbox-sub-${s.k.address}`,
        parentId: `card-${a.address}`,
        activate: (cx) => { leaveSidebar(view, cx); run("terminal.peek", { terminal: s.k.address }); },
        scrollIndex,
      })),
      ...bands.nav(a.address, subsOf(a).items, scrollIndex),
    ],
    flushCheckouts: checkouts.flush, flushPlannotator: (cx) => plannotator?.flush(cx) };
}
