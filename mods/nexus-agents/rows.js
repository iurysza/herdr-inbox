// The agents list's rows and group headers, including their leaving ghosts.
import { div, svg } from "gpui-kit";
import { h_flex, Popup } from "gpui-base";
import { run } from "herdr";
import { namer, subAgentName } from "./name.js";
import { focusAgent } from "./zoom.js";
import { crewLabels, kidStatus, kidTree } from "./tree.js";
import { statusMark, STATUS_WORD } from "./status-mark.js";
import { projectMark } from "./project.js";
import { glow, hoverKept, tip, tipMark } from "./tip.js";
import { detailsFor, detailsAt, detailsLine, detailsCard } from "./details.js";
import { programIcon } from "./program.js";
import { stop, within } from "./focus.js";
import { MOTION, foldArrow } from "./motion.js";
import { pin } from "./pins.js";
import { openMenu } from "./menu.js";
import { button, radiusOf } from "./button.js";
import { plannotatorButton } from "./plannotator.js";
import { t3Settings } from "./layout-settings.js";
import { leaveSidebar } from "./sidebar-nav.js";
import { alpha } from "./color.js";

// T3's one-line row and shelf or folder header, and its list's 1px between items (gap-px).
const ROW = 36, HEAD = 32, HEAD_GAP = 8;
export const STACK = 1;
export const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
export const SECTION = { 4: "Needs you", 3: "Done", 2: "Working", 1: "Idle" };

// How long it's been in its state, as the shipped agents list says it.
function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

// Crew listed on its own may have no pane: that one opens as a sub-agent does.
const open = (a) => (a.peek ? run("terminal.peek", { terminal: a.address }) : focusAgent(a.address));

// A row's right-click: the agent's menu (nexus-menu), its details card taken down first.
const agentMenu = (view, address) => (_e, cx) => { detailsFor(view, null, cx); openMenu(view, "agent", { address }, cx); };

// `ghost`: drawn for its leaving, without handlers or ids the list uses.
function agentSubRow(view, t, s, st, shown, card, ghost, plannotator, now) {
  const k = s.k;
  const slot = Boolean(t3Settings().workerHarnessIcon), pic = slot ? programIcon(k.program, 14, t.foreground) : null;
  const on = k.address === shown;
  const name = subAgentName(k);
  const rowId = `sub-${k.address}`;
  const inboxInfo = plannotator?.forAddress(k.address, !ghost);
  const inboxMark = plannotatorButton(view, t, { mod: "mods/nexus-agents", address: k.address, info: inboxInfo, now, ghost, keyContext: "AgentsPlannotatorMenu", actionName: "nexus_agents_plannotator_pick" });
  const pMenu = !ghost && view.plannotatorMenu === k.address;
  const over = !ghost && (pMenu || view.hovered === rowId || within(view, [rowId, `plannotator-${k.address}`]));
  const base = h_flex()
    .relative()
    .pl((slot ? 28 : 30) + s.depth * 20)
    .pr(8)
    .rounded(6)
    .h(ROW)
    .flex_none()
    .items_center()
    .gap(10)
    .text_size(14)
    .when(on, (el) => el.bg(t.selected))
    .when(!on && pMenu, (el) => el.bg(t.hover))
    // Upstream's 9px turn, hung from each ancestor's icon center (16px, then every 20px), ending 4px short of this icon, or 5px short of the name without one.
    .children(s.lines.flatMap((l, j) => [
      l === "│" || l === "├" ? div().absolute().left(15.25 + 20 * j).top(0).bottom(-STACK).w(1.5).bg(t.input) : null,
      l === "├" || l === "└" ? div().absolute().left(15.25 + 20 * j).top(-4).h(22).w(9.75).border_l(1.5).border_b(1.5).rounded_bl(6).border_color(t.input) : null,
    ].filter(Boolean)))
    .when(slot, (el) => el.child(h_flex().size(16).flex_none().items_center().justify_center()
      .when(Boolean(pic), (i) => i.child(pic))))
    .child(h_flex().flex_1().min_w(0).overflow_hidden()
      .child(div().min_w(0).truncate().when(on, (el) => el.font_medium()).text_color(on || over ? t.foreground : t.muted).child(name)))
    .when(Boolean(inboxMark), (el) => el.child(inboxMark))
    .child(agentStatus(view, t, { status: st }, "", ghost ? undefined : `sub-status-${k.address}`));
  if (ghost) return base;
  return stop(view, t, rowId, base
    .id(rowId)
    .role("button").accessibility_label(name)
    .when(!on, el => el.hover(s => s.bg(t.hover)).active(s => s.bg(t.selected)))
    .on_hover((over, cx) => {
      if (over) { view.hovered = rowId; detailsFor(view, rowId, cx); }
      else if (view.hovered === rowId) { view.hovered = null; detailsFor(view, null, cx); }
      cx.notify();
    })
    .on_mouse_move((e) => detailsAt(view, rowId, e))
    .on_mouse_down("right", agentMenu(view, k.address))
    .on_click((_e, cx) => {
      // The peek opens where the card stands: no fade, or the two overlap.
      detailsFor(view, null, cx);
      view.detailsOut = null;
      cx.notify();
      run("terminal.peek", { terminal: k.address });
    })
    .when([view.hovered, view.details, view.detailsOut].includes(rowId), (el) => el.child(card(name, rowId))), 6);
}

export function agentStatus(view, t, a, note = "", id) {
  // Idle: a ring. Every mark is 12 wide, as T3's one-line row, flush right, so the column ends where Spaces' git info does.
  const mark = statusMark("mods/nexus-agents", t, a.status) ?? div().size(6).flex_none().rounded_full()
    .when(a.status === "idle", (el) => el.border(1.5).border_color(t.idle ?? t.dim));
  const label = (STATUS_WORD[a.status] ?? "Unknown") + note;
  const el = h_flex().size(20).flex_none().items_center().justify_end()
    .role("status").accessibility_label(label).child(h_flex().w(12).flex_none().justify_center().child(mark));
  return id ? tipMark(view, t, `${id}-mark`, label, el.id(id)) : el;
}

export function agentEntries(view, t, { list, every, all, shown, ps, sp, now, byPriority, facts, listed, groups, plannotator, filters }) {
  // Leads only shows the Leads themselves: no sub-agent rows and nothing to fold.
  const leadsOnly = Boolean(filters?.leadsOnly);
  const viewing = (a) => facts.get(a.address).viewed;
  const groupIndent = Math.max(0, Number(t3Settings().groupIndent) || 0);
  const withKids = (a, indent = 0, parentGroupId = undefined) => {
    const subs = leadsOnly ? [] : kidTree(all, a.address, { skip: (k) => filters?.crew === "hide" && crewLabels(k).isCrew && !["blocked", "error"].includes(kidStatus(k, listed)) });
    const r = {
      key: a.address, h: ROW + STACK, indent,
      el: () => row(a, subs), ghost: () => row(a, subs, true),
      nav: {
        id: `ag-${a.address}`,
        parentId: parentGroupId,
        expanded: subs.length ? !view.isFolded(a.address) : undefined,
        toggle: subs.length ? (to, cx) => { if (to !== !view.isFolded(a.address)) view.toggleFold(a.address, cx); } : undefined,
        activate: (cx) => { leaveSidebar(view, cx); open(a); },
      },
    };
    // A sub-agent with no pane of its own isn't in agents(): it's placed by the agent it hangs from, and has no branch to name, as its folder may be another worktree.
    const sub = (s) => {
      const st = kidStatus(s.k, listed);
      return {
        key: `sub-${s.k.address}`, h: ROW + STACK, indent,
        el: () => agentSubRow(view, t, s, st, shown, (name, key) => details(list.find((x) => x.address === s.k.address) ?? { ...s.k, space: a.space, space_name: a.space_name }, name, key), false, plannotator, now),
        ghost: () => agentSubRow(view, t, s, st, shown, null, true, plannotator, now),
        nav: {
          id: `sub-${s.k.address}`,
          parentId: `ag-${a.address}`,
          activate: (cx) => { leaveSidebar(view, cx); run("terminal.peek", { terminal: s.k.address }); },
        },
      };
    };
    if (!view.isFolded(a.address)) return [r, ...subs.map(sub)];
    // Folded, a sub-agent that needs the person still shows, hung straight from its parent.
    const stuck = subs.filter((s) => ["blocked", "error"].includes(kidStatus(s.k, listed)));
    return [r, ...stuck.map((s, j) => sub({ k: s.k, depth: 0, lines: [j === stuck.length - 1 ? "└" : "├"] }))];
  };

  // A fold's animated svg and its count brighten together.
  const lit = (id) => (view.hot === id ? t.foreground : t.dim);
  // As the shipped agents list: a parent's fold arrow, and folded, the count. Dim: the row's status
  // carries any hidden child's urgency.
  const fold = (a, subs, ghost) => {
    const open = !view.isFolded(a.address), id = `fold-${a.address}`, color = ghost ? t.dim : lit(id);
    const label = open ? "Collapse sub-agents" : "Expand sub-agents";
    const base = button(t, ghost ? undefined : id, { size: "micro", wide: true, surface: "row", label, hot: !ghost && view.hot === id }).min_w(20)
      .when(!open, (el) => el.child(String(subs.length)))
      .child(foldArrow("nexus-agents", ghost ? null : `${id}-arrow`, open, 12, color));
    if (ghost) return base;
    return tip(view, t, id, label, stop(view, t, id, base
      .on_hover(glow(view, id))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        view.toggleFold(a.address, cx);
      }), radiusOf("micro")));
  };

  // A row's detail is what the agent is on, as the inbox, tabs and pane headers name it.
  const label = namer({ terminals: all, spaces: sp, agents: every, panes: ps });
  const partsOf = new Map(list.map((a) => [a.address, label.parts(a)]));
  const detail = new Map(list.map((a) => {
    const p = partsOf.get(a.address);
    return [a.address, /^\d+$/.test(p.full) ? null : p.title];
  }));
  const seen = {};
  for (const a of list) { const k = `${a.space_name}\u0000${detail.get(a.address) ?? ""}`; seen[k] = (seen[k] ?? 0) + 1; }
  for (const a of list) {
    if (detail.get(a.address) == null && seen[`${a.space_name}\u0000`] > 1) detail.set(a.address, partsOf.get(a.address).title);
  }

  // A row's details, as nexus-inbox's and T3's thread card: on the row's right from its top. A control lit in the row speaks for itself instead.
  // `key`: a sub-agent with a pane is also listed on its own, and each of its rows goes by itself.
  const details = (a, name, key = a.address) => {
    const machine = a.address.includes("/") ? a.address.split("/")[0] : null;
    const branch = ps.find((p) => p.pane === a.pane)?.branch, pic = programIcon(a.program, 12, t.muted);
    const up = view.details === key || view.detailsOut === key;
    return Popup.new(`details-${key}`, div()).absolute().top(-1).right(-1).size(1)
      .when(up && !view.plannotatorMenu, (pop) => pop.content(detailsCard(view, t, key, name, [
        a.space_name && detailsLine(t, projectMark("mods/nexus-agents", sp.find((s) => s.id === a.space) ?? { name: a.space_name }, 12, t, ps, true), a.space_name),
        machine && detailsLine(t, svg("mods/nexus-agents/icons/server.svg").size(12).flex_none().text_color(t.muted), machine),
        branch && detailsLine(t, svg("mods/nexus-agents/icons/git-branch.svg").size(12).flex_none().text_color(t.muted), branch),
        pic && detailsLine(t, div().flex_none().opacity(0.6).child(pic), a.program.name),
      ], { hide: Boolean(view.hot) }).ml(4)));
  };

  const row = (a, subs = [], ghost) => {
    const pic = programIcon(a.program, 16, t.foreground);
    const more = detail.get(a.address);
    const { status: st, own, viewed: on, pinned: isPinned, since } = facts.get(a.address);
    const pinId = `pin-${a.address}`, rowId = `ag-${a.address}`, iconId = `agent-fold-${a.address}`;
    const inboxInfo = plannotator?.forAddress(a.address, !ghost);
    const inboxMark = plannotatorButton(view, t, { mod: "mods/nexus-agents", address: a.address, info: inboxInfo, now, ghost, keyContext: "AgentsPlannotatorMenu", actionName: "nexus_agents_plannotator_pick" });
    const pMenu = !ghost && view.plannotatorMenu === a.address;
    // Hovered, or with the keyboard on the row or inside it.
    const offer = !ghost && (pMenu || view.hovered === a.address || within(view, [rowId, pinId, `fold-${a.address}`, `plannotator-${a.address}`]));
    // As T3's rows: what you're on or what wants you leads; the rest recede until hovered, a working one fainter still.
    const leads = on || offer || st === "blocked" || st === "done";
    // Over the time's slot on hover, as in the shipped list; the two cross-fade, as T3's corner. Faded out it's no button.
    const pinButton = () => button(t, pinId, { icon: `mods/nexus-agents/icons/${isPinned ? "pin-off" : "pin"}.svg`, label: isPinned ? "Unpin" : "Pin", surface: "row", hot: view.hot === pinId })
      .opacity(offer ? 1 : 0).transition("opacity", MOTION)
      .when(offer, (el) => stop(view, t, pinId, el
        .on_hover(glow(view, pinId))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          // The row's about to move from under the pointer.
          view.hovered = view.hot = null;
          detailsFor(view, null, cx);
          // A pin ends a snooze, in pins.js: here the Inbox may not have started yet.
          if (isPinned) run(`nexus-tabs.unpin:${a.address}`);
          else pin(a.address);
          cx.notify();
        }), radiusOf()));
    // A row leads with what the agent is on; an automatic tab number says nothing.
    // Without a space header above (priority, pinned) the space follows, dim: whole, or not at all.
    const full = byPriority || isPinned;
    const part = partsOf.get(a.address) ?? label.parts(a);
    const name = full ? more ?? (a.space_name || part.title) : more ?? (/^\d+$/.test(part.full) ? a.program?.name || part.title : part.title);
    const tag = more != null ? part.tag : null;
    const where = full && more && a.space_name && a.space_name !== part.full ? a.space_name : null;
    // Its sub-agents' word, when it isn't its own, is marked as theirs.
    const fromKid = st !== "idle" && st !== own;
    const lead = (subs.length ? button(t, ghost ? undefined : iconId, { size: "tiny", surface: "row", label: view.isFolded(a.address) ? "Expand sub-agents" : "Collapse sub-agents", hot: !ghost && view.hot === iconId })
      : h_flex().size(16).flex_none().items_center().justify_center()).when(Boolean(pic), el => el.child(pic));
    const time = div().flex_none().text_size(12).text_color(t.dim).opacity(offer ? 0 : 1).transition("opacity", MOTION).when(Boolean(since), el => el.child(duration(now - since)));
    const base = h_flex()
      .relative()
      .w_full().min_w(0)
      .px(8)
      .h(ROW)
      .flex_none()
      .rounded(6)
      .items_center()
      .gap(10)
      .opacity(st === "working" && !on && !offer ? 0.7 : 1)
      .when(on, (el) => el.bg(t.selected))
      .when(!on && pMenu, (el) => el.bg(t.hover))
      .child(ghost ? lead : lead.id(iconId)
        .when(subs.length > 0, el => el.on_click((_e, cx) => {
          cx.stop_propagation();
          view.toggleFold(a.address, cx);
        })))
      // Short of room the space wraps under the name, where the row's one line clips it, and the name has the width: never a stub.
      // The name's line is as tall as the row, so a wrapped line starts outside it.
      .child(h_flex().flex_1().min_w(0).h(ROW).flex_wrap().overflow_hidden().gap(10).items_center()
        .child(h_flex().min_w(0).h(ROW).gap(6).items_center()
          .child(div().min_w(0).truncate().line_height(`${ROW}px`).when(on || st === "blocked" || st === "done", (el) => el.font_medium()).text_color(leads ? t.foreground : t.muted).child(name))
          .when(Boolean(tag), el => el.child(div().flex_none().whitespace_nowrap().text_size(12).text_color(t.dim).child(tag))))
        .when(Boolean(where), el => el.child(div().flex_none().whitespace_nowrap().text_size(12).text_color(t.dim).child(where))))
      .child(h_flex().when(!ghost, el => el.id(`controls-${a.address}`)).flex_none().items_center().gap(4)
        .when(subs.length > 0, el => el.child(fold(a, subs, ghost)))
        .when(Boolean(inboxMark), el => el.child(inboxMark))
        // The time and the pin share one slot, T3's corner, so hovering moves nothing else.
        .child(ghost ? h_flex().h(24).min_w(32).flex_none().items_center().justify_end().child(time)
          : h_flex().id(`when-${a.address}`).relative().h(24).min_w(32).flex_none().items_center().justify_end()
            .child(time)
            .child(div().absolute().top(0).right(0).child(tip(view, t, pinId, isPinned ? "Unpin" : "Pin", pinButton()))))
        .child(agentStatus(view, t, { status: st }, fromKid ? " (sub-agent)" : "", ghost ? undefined : `status-${a.address}`)));
    if (ghost) return base;
    return stop(view, t, rowId, base
      .id(rowId)
      .transition("opacity", MOTION)
      .role("button").accessibility_label(part.full || a.program?.name || a.address)
      .when(!on, el => el.hover(s => s.bg(t.hover)).active(s => s.bg(t.selected)))
      .when([view.hovered, view.details, view.detailsOut].includes(a.address), (el) => el.child(details(a, part.full)))
      .on_hover((over, cx) => {
        if (over) { view.hovered = a.address; detailsFor(view, a.address, cx); }
        else if (view.hovered === a.address) { view.hovered = null; detailsFor(view, null, cx); }
        cx.notify();
      })
      .on_mouse_move((e) => detailsAt(view, a.address, e))
      .on_mouse_down("right", agentMenu(view, a.address))
      .on_click((_e, cx) => {
        // As a T3 tooltip, a click takes its card down until the pointer comes back.
        detailsFor(view, null, cx);
        open(a);
      }), 6);
  };

  // Groups in list order: spaces (grouped) or priority sections. Agents of a
  // space are next to each other in agents(), so neighbours make a group.
  // A group no longer drawn never reports the pointer leaving it, so it would come back lit.
  if (!groups.some((g) => g.id === view.overGroup)) view.overGroup = null;
  const chevron = (g, open, ghost) => {
    const color = !ghost && view.overGroup === g.id ? t.foreground : t.dim;
    // As T3's section chevron; -2: its middle 22px from the sidebar's edge, under the headings' last button.
    return div().flex_none().mr(-2).text_color(color).child(foldArrow("nexus-agents", ghost ? null : `chevron-${g.id}`, open, 12, color));
  };
  // Drawn as Inbox's shelves, T3's: a dim label, then at the far edge the count and the chevron, an indicator that lights with its row.
  const shelf = (g, open, ghost) => {
    const machineIcon = g.machine != null
      ? svg(g.machine === "" ? "mods/nexus-agents/icons/monitor.svg" : "mods/nexus-agents/icons/server.svg").size(12).flex_none().text_color(t.dim)
      : null;
    const base = h_flex()
      .mx(2).px(8)
      .h(HEAD)
      .flex_none()
      .gap(8)
      .items_center()
      .text_size(12)
      .font_medium()
      .text_color(t.dim)
      .when(Boolean(machineIcon), (el) => el.child(machineIcon))
      .child(div().flex_1().min_w(0).truncate().child(g.label))
      .child(div().flex_none().font_normal().child(String(g.members.length)))
      .child(chevron(g, open, ghost));
    if (ghost) return base;
    return stop(view, t, g.id, hoverKept(view, "overGroup", g.id, base
      .id(g.id)
      .role("button").accessibility_label(`${open ? "Collapse" : "Expand"} ${g.label}`)
      .on_click((_e, cx) => view.toggleFold(g.id, cx, g.id === "sec-1"))));
  };
  // A space's group, as T3's project folder: its mark and name; closed, how many it hides and a dot if one of them wants you.
  // Right-click: the space's menu, as in Spaces.
  const folder = (g, open, ghost) => {
    const hiding = open ? [] : g.members.filter((a) => !viewing(a));
    const top = hiding.map(a => facts.get(a.address).status).reduce((m, s) => ((RANK[s] ?? 0) > (RANK[m] ?? 0) ? s : m), null);
    const dot = top && top !== "idle";
    const space = sp.find((s) => s.id === g.space) ?? { name: g.label };
    const base = h_flex()
      .px(8)
      .h(HEAD)
      .flex_none()
      .gap(10)
      .items_center()
      .rounded(8)
      .child(projectMark("mods/nexus-agents", space, 16, t, ps, true))
      .child(div().flex_1().min_w(0).truncate().font_medium().text_color(alpha(t.foreground, "e6")).child(g.label))
      .when(Boolean(dot), (el) => el.child(div().size(6).flex_none().rounded_full().bg(t[top]).role("status").accessibility_label(SECTION[RANK[top]])))
      .when(hiding.length > 0, (el) => el.child(div().flex_none().text_size(12).text_color(t.dim).child(String(hiding.length))))
      .child(chevron(g, open, ghost));
    if (ghost) return base;
    return stop(view, t, g.id, hoverKept(view, "overGroup", g.id, base
      .id(g.id)
      .hover((s) => s.bg(t.hover))
      .active((s) => s.bg(t.selected))
      .role("button").accessibility_label(`${open ? "Collapse" : "Expand"} ${g.label}`)
      .on_click((_e, cx) => view.toggleFold(g.id, cx, false))
      .on_mouse_down("right", (_e, cx) => openMenu(view, "space", { id: g.space }, cx))), 8);
  };
  // A closed group still shows the row you're on, as T3's route row, and hints at the rest.
  const entries = groups.flatMap((g, i) => {
    if (g.headless) return g.members.flatMap((a) => withKids(a, 0));
    const initial = g.id === "sec-1";
    const open = !view.isFolded(g.id, initial);
    const head = (ghost) => g.space ? div().flex_none().when(i > 0, (el) => el.pt(HEAD_GAP)).child(folder(g, open, ghost)) : shelf(g, open, ghost);
    return [{
      key: `m:${g.id}`, h: HEAD + STACK + (g.space && i ? HEAD_GAP : 0), indent: 0,
      el: () => head(false), ghost: () => head(true),
      nav: {
        id: g.id,
        expanded: open,
        toggle: (to, cx) => { if (to !== !view.isFolded(g.id, initial)) view.toggleFold(g.id, cx, initial); },
      },
    },
    ...(open ? g.members : g.members.filter(viewing)).flatMap((a) => withKids(a, groupIndent, g.id))];
  });

  return entries;
}
