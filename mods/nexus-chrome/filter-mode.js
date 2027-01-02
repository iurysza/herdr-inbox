// The filter's two modes (filter.js): All filters the sidebar's rows by title and facets; Projects gives the list to projects,
// searched by name, to pick which show. Tab switches them with the keyboard kept in the search box.
export const otherMode = (mode) => mode === "projects" ? "all" : "projects";

export function matchProjects(projects, query) {
  const q = (query ?? "").trim().toLowerCase();
  return q ? projects.filter((p) => p.name.toLowerCase().includes(q)) : projects;
}

// The rows ↑/↓ walk, in the order drawn: in the center form All's two columns read left then right, so the order is one.
export function filterNavOrder(mode, { quick, updated, agentRows, machineRows, projects }) {
  if (mode === "projects") return [...projects];
  return [
    { id: "grouping", kind: "submenu", value: "grouping", label: "Grouping" },
    { id: "ordering", kind: "submenu", value: "ordering", label: "Sorting" },
    ...quick, ...updated, ...agentRows, ...machineRows, ...projects,
  ];
}

// Which copy of nexus-chrome answers Tab (keys.json binds it in mod:nexus-chrome, so Herdr's own Tab walk stops there): an open
// filter switches its mode; else the brand bar's copy, the one always there, walks the focus as Tab would, unless the center
// filter holds the keyboard. A hidden sidebar's brand copy hears no command, so a dialog's own copy (Settings, Keyboard shortcuts) walks then. "none": another
// copy answers.
export function tabAction({ view, part, footer, filterOpen, centerOpen, sidebarHidden }) {
  if (view) return sidebarHidden ? "walk" : "none";
  if (part === "filter") return "mode";
  if (part || footer) return "none";
  if (filterOpen) return "mode";
  return centerOpen || sidebarHidden ? "none" : "walk";
}

// GPUI's Input keymap answers Tab and Escape before any mod: binding, moving the keyboard out of the search box; bound in
// the filter's own context, these win while it or its inputs have the keyboard (as pilot's PilotSearch > Input).
export const FILTER_KEYS = ["NexusFilter > Input", "NexusFilter"].flatMap((context) => [
  { keystroke: "tab", action: "nexus_filter_mode", context },
  { keystroke: "shift-tab", action: "nexus_filter_mode_back", context },
  { keystroke: "escape", action: "nexus_filter_escape", context },
  { keystroke: "cmd-k", action: "nexus_filter_close", context },
  { keystroke: "cmd-shift-backspace", action: "nexus_filter_clear", context },
]).concat(["enter", "space"].map((keystroke) => ({ keystroke, action: "nexus_filter_press", context: "NexusFilterButton" })));

// While the custom range is open Tab walks it and the search box, round the ends, and doesn't switch the mode: that would close it.
const RANGE_STOPS = ["search", "from", "to", "cancel", "apply"];
export const rangeStep = (at, back) => RANGE_STOPS[(Math.max(RANGE_STOPS.indexOf(at), 0) + (back ? RANGE_STOPS.length - 1 : 1)) % RANGE_STOPS.length];

// Escape pops one thing at a time: a submenu, the date range, the search text, then the filter itself.
export function escapeAction({ subMenu, customOpen, query }) {
  if (subMenu) return "submenu";
  if (customOpen) return "custom";
  if ((query ?? "") !== "") return "clear";
  return "close";
}

// The character a key would type into the search box, or null: navigation, chords and whitespace-only keys type nothing.
export function typedChar(e) {
  const m = e?.modifiers ?? {};
  if (m.control || m.alt || m.platform || m.function) return null;
  const c = e?.key_char;
  return typeof c === "string" && c.length === 1 && c.trim() ? c : null;
}

// Center-mode Grouping/Sorting submenus float over the right-hand projects list without GPUI occlude(), so sibling
// project rows still receive pointer events. These guards isolate hover, move and click (including the same-click
// window right after a submenu option closes the submenu).
export const SUB_CLICK_GUARD = 100;

export function pointInBox(pos, box) {
  if (!pos || !box) return false;
  return pos.x >= box.x && pos.x <= box.x + box.width && pos.y >= box.y && pos.y <= box.y + box.height;
}

export function submenuBlocksHover({ center, inProjects, subMenu, subOver }) {
  return Boolean(center && inProjects && (subMenu || subOver));
}

export function submenuBlocksMove({ center, inProjects, subMenu, subOver, pos, subBox }) {
  return Boolean(center && inProjects && subMenu && (subOver || pointInBox(pos, subBox)));
}

export function submenuBlocksClick({ center, inProjects, subMenu, subOver, subClickAt, now, pos, subBox }) {
  if (!center || !inProjects) return false;
  if (subOver) return true;
  if (subClickAt && now - subClickAt < SUB_CLICK_GUARD) return true;
  return Boolean(subMenu && pointInBox(pos, subBox));
}

// Popover layout stability: keep trigger width deterministic, compensate top_left popover anchor when the right-aligned
// trigger widens, and reserve identical total height across All (display header + facets) and Projects modes.
export const FILTER_TRIGGER_BASE_W = 28;
export const FILTER_TRIGGER_BADGE_W = 46;
export const POPOVER_ALL_BODY_H = 330;
export const POPOVER_DISPLAY_H = 73;

export function filterTriggerWidth({ hasCountBadge = false, multiSpaces = false, shownSpacesCount = 0, extraSpaces = 0 } = {}) {
  if (hasCountBadge) return FILTER_TRIGGER_BADGE_W;
  if (multiSpaces) return 10 + shownSpacesCount * 14 + Math.max(0, shownSpacesCount - 1) * 2 + (extraSpaces > 0 ? 20 : 0);
  return FILTER_TRIGGER_BASE_W;
}

export const popoverAnchorShift = (triggerW) => Math.max(0, (triggerW ?? FILTER_TRIGGER_BASE_W) - FILTER_TRIGGER_BASE_W);

export const popoverBodyHeight = (projectsMode) => projectsMode ? POPOVER_ALL_BODY_H + POPOVER_DISPLAY_H : POPOVER_ALL_BODY_H;
