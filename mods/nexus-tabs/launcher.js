// ⌥T, ⌥1…⌥4 and ⌥Tab (keys.json layout:nexus). nexus-tabs answers them: nexus-chrome's panel head is hidden with the panel, and a
// hidden copy hears no command.
import { run, layout, openOverlay, notify } from "herdr";
import { panelState, enterPanel, leavePanel, togglePanel, focusTerminal, dismissDetails } from "./panel.js";
import { sidebarParts } from "./sidebar.js";
import { launcherItems, launcherLabel, launcherSize } from "./surface-launcher.js";

/** + 's menu, opened whether the panel shows or not, at the window's top right under the tab row; its first row lit. */
export function openLauncher(viewport, zoom = 1) {
  const { width, height } = launcherSize(launcherItems(panelState().pages).length);
  const at = viewport?.width ? { x: viewport.width - (width + 8) * zoom, y: 44 * zoom } : undefined;
  return openOverlay({ mod: "nexus-chrome", kind: "popup", width, height, ...(at ? { at } : {}), props: { part: "surface-menu", lit: 0 } });
}

/** `page` shown in the panel, opening it if closed; never put away, unlike the toggles (⌘⇧J). */
export function openSurface(page) {
  if (enterPanel(page)) return true;
  notify({ title: `${launcherLabel(page)} unavailable`, body: `This layout has no ${launcherLabel(page)} page.`, level: "warning" });
  return false;
}

/** ⌥Tab's next step. `shown`: which sidebars show. `saved`: what the last press put away, or null. */
export function zenStep(shown, saved) {
  if (shown.left || shown.right) return { hide: { ...shown }, show: null, saved: { ...shown } };
  return { hide: null, show: saved ?? null, saved: null };
}

/** ⌥Tab: both sidebars away, Details too, and the keyboard on the terminal; pressed again with both away, what it put away
 *  comes back. `fit(hidden)` sizes the tab row as the left sidebar goes or comes (nexus-tabs fitRow). Returns the next `saved`. */
export function focusChat(saved, fit) {
  const shown = { left: !sidebarParts(layout()).rail?.hidden, right: panelState().open };
  const step = zenStep(shown, saved);
  if (step.hide) {
    if (step.hide.left) { run("layout.hide", { id: "sidebar" }); fit(true); }
    if (step.hide.right) leavePanel();
    dismissDetails();
    // leavePanel gives the keyboard back itself; with only the left one going, it may have been in the sidebar.
    if (!step.hide.right) focusTerminal();
  } else if (step.show) {
    if (step.show.left) { run("layout.show", { id: "sidebar" }); fit(false); }
    if (step.show.right) togglePanel();
  }
  return step.saved;
}
