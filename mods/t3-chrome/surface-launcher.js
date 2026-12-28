// The space panel's + menu (t3-chrome) and its keys (t3-tabs ⌥T, ⌥1…⌥4): one order, so a row's number is the key that opens it.
// A number stays with its surface when an earlier one is missing from the layout. Files is always offered.
export const LAUNCHER = [
  { id: "mentions", label: "Artifacts", key: "1", alias: "m" },
  { id: "project", label: "Project", key: "2", alias: "p" },
  { id: "chats", label: "Agent Chat", key: "3", alias: "c" },
  { id: "routes", label: "Routes", key: "4", alias: "o" },
  { id: "files", label: "Files", key: null, alias: "f" },
  { id: "review", label: "Review", key: null, alias: "r" },
];

/** The launcher's rows for a panel whose stack has `pages` (panel.js panelState().pages). */
export const launcherItems = (pages) => LAUNCHER.filter((it) => it.id === "files" || (pages ?? []).includes(it.id));

/** The row a bare key picks (its number or its letter), else -1. A chord picks nothing. */
export const launcherPick = (items, e) => {
  const m = e?.modifiers ?? {};
  if (m.control || m.alt || m.platform || m.shift || m.function) return -1;
  return items.findIndex((it) => it.key === e.key || it.alias === e.key);
};

/** The popup's size for `rows` rows: t3-menu's width, menu-row.js's 28 a row and its 4 in. */
export const launcherSize = (rows) => ({ width: 220, height: rows * 28 + 8 });

/** A surface's name, for a row or a notice. */
export const launcherLabel = (id) => LAUNCHER.find((it) => it.id === id)?.label ?? id;
