// The space panel's + menu (nexus-chrome), also opened by ⌥T (nexus-tabs). A row's number picks it in the menu only: ⌥1…⌥4 are
// keys.json's own bindings, by page id, and don't follow this order.
// A number stays with its surface when an earlier one is missing from the layout. Files is always offered.
export const LAUNCHER = [
  { id: "project", label: "Nexus", key: "1", alias: "p" },
  { id: "mentions", label: "Artifacts", key: "2", alias: "m" },
  { id: "chats", label: "Chats", key: "3", alias: "c" },
  { id: "routes", label: "Ports", key: "4", alias: "o" },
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

/** The popup's size for `rows` rows: nexus-menu's width, menu-row.js's 28 a row and its 4 in. */
export const launcherSize = (rows) => ({ width: 220, height: rows * 28 + 8 });

/** A surface's name, for a row or a notice. */
export const launcherLabel = (id) => LAUNCHER.find((it) => it.id === id)?.label ?? id;
