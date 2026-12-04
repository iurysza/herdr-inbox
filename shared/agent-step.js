import { sidebarParts } from "./sidebar.js";
import { KEY } from "./store.js";

// Query the chosen sidebar, not its visibility. Home can arrive before the sidebar's view catches up.
// wrap: past either end go around (Ctrl+Tab cycling); without it, stop there.
export function agentStep(root, read, spaces, by, wrap = false) {
  const inbox = sidebarParts(root).stack?.active === "inbox";
  const { order = [], view = null } = read(inbox ? KEY.inboxRows : KEY.agentsRows) ?? {};
  const home = read(KEY.home);
  const at = view === null || spaces.some(s => s.active && s.machine === null && s.id === home) ? -1 : order.indexOf(view);
  if (at < 0) return (by > 0 ? order[0] : order.at(-1)) ?? null;
  if (wrap && order.length) return order[(at + by + order.length) % order.length];
  return order[at + by] ?? null;
}

// Ctrl+Tab: in Inbox mode the next visible agent, going around; in Lists mode the tab bar's next tab ({ tabs: by }).
export function cycleStep(root, read, spaces, by) {
  if (sidebarParts(root).stack?.active !== "inbox") return { tabs: by };
  return { to: agentStep(root, read, spaces, by, true) };
}

// Find Idle Villager (Cmd+.): cycle through visible idle/done agents in the active sidebar, wrapping around.
export function idleStep(root, read, spaces) {
  const inbox = sidebarParts(root).stack?.active === "inbox";
  const { idle = [], view = null } = read(inbox ? KEY.inboxRows : KEY.agentsRows) ?? {};
  if (!idle.length) return null;
  const home = read(KEY.home);
  const at = view === null || spaces.some(s => s.active && s.machine === null && s.id === home) ? -1 : idle.indexOf(view);
  return at < 0 ? idle[0] : idle[(at + 1) % idle.length];
}
