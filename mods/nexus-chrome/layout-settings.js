// The layout's own settings (docs/adr/0009): one key in shared.json, written by nexus-chrome's dialog and read where each acts,
// every time, so a change holds at once and an update never touches it.
import { shared } from "herdr";
import { KEY } from "./store.js";

export const SETTINGS = KEY.settings;
// The open center filter's overlay id (nexus-tabs opens it, nexus-chrome clears it on close): ⌘K closes it, Tab knows it holds the keyboard.
export const FILTER_CENTER = "nexus.filterCenter";
// afterAway: where putting away the agent in view lands, "home" or "next" (card). homeMod: the mod Home is, by its folder's name; null, a terminal.
// groupIndent: logical px to indent rows under group headers in Inbox and Agents (0 = off). compactGroups: hide repeated space/machine labels on grouped cards.
// workerHarnessIcon: show a sub-agent row's program icon (Pi, Claude…) in Inbox and Agents.
// workingPosition: where Inbox shows the Working section, "top" (below Pinned) or "bottom".
// chiefAlias: the name the Inbox's Chief row shows ("" keeps `project.title`, else Chief). chiefIcon: its badge, "shepherd" or "hal".
// filterPlacement: where ⌘K and the brand bar's filter open it, "center" (a popup over the work area) or "sidebar" (under the button).
const DEFAULTS = { afterAway: "home", homeMod: "nexus-home", groupIndent: 14, compactGroups: true, workerHarnessIcon: false, workingPosition: "bottom", filterPlacement: "center", chiefAlias: "", chiefIcon: "shepherd" };
export const t3Settings = () => ({ ...DEFAULTS, ...shared(SETTINGS) });
