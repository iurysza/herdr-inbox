// What the Keyboard shortcuts dialog (shortcuts.js) lists: keys.json's bindings as named, grouped rows, and the search over them.

const SHORTCUT_GROUPS = [["panel", "Right panel"], ["nav", "Navigation & spaces"], ["panes", "Panes & splits"], ["tools", "Tools & overlays"],
  ["terminal", "Terminal"], ["app", "Window & app"]];

// Command: [group, label, more words to find it by]. In the order the dialog lists them. `open:<mod>` is `mod.open`'s: check.sh takes
// that command written out for a mod this one opens.
const SHORTCUT_NAMES = {
  "nexus-tabs.panel": ["panel", "Show or hide panel"],
  "nexus-tabs.panel-wide": ["panel", "Expand or restore panel", "maximize"],
  "nexus-tabs.project": ["panel", "Nexus", "project"],
  "nexus-tabs.surface:project": ["panel", "Nexus", "project"],
  "nexus-tabs.mentions": ["panel", "Artifacts", "mentions"],
  "nexus-tabs.surface:mentions": ["panel", "Artifacts", "mentions"],
  "nexus-tabs.chats": ["panel", "Chats"],
  "nexus-tabs.surface:chats": ["panel", "Chats"],
  "nexus-tabs.routes": ["panel", "Ports", "routes"],
  "nexus-tabs.surface:routes": ["panel", "Ports", "routes"],
  "nexus-tabs.files": ["panel", "Files"],
  "nexus-tabs.surface:files": ["panel", "Files"],
  "nexus-tabs.review": ["panel", "Review"],
  "nexus-tabs.surface:review": ["panel", "Review"],
  "nexus-tabs.surface-menu": ["panel", "Open a surface", "add panel tab"],
  "nexus-chrome.surface-menu": ["panel", "Open a surface", "add panel tab"],
  "nexus-tabs.panel-next": ["panel", "Next panel tab"],
  "nexus-tabs.panel-prev": ["panel", "Previous panel tab"],
  "nexus-tabs.panel-close-surface": ["panel", "Close panel tab"],
  "nexus-files.close": ["panel", "Close panel tab"],
  "review.close": ["panel", "Close panel tab"],
  "nexus-project.close": ["panel", "Close panel tab"],
  "nexus-files.close:menu": ["panel", "Close the open menu"],
  "review.close:menu": ["panel", "Close the open menu"],

  "nexus-tabs.toggle-sidebar": ["nav", "Show or hide sidebar"],
  "layout.toggle:sidebar": ["nav", "Show or hide sidebar"],
  "nexus-tabs.sidebar": ["nav", "Switch between Inbox and Lists"],
  "nexus-tabs.focus-chat": ["nav", "Focus the terminal, hiding both sidebars", "zen"],
  "nexus-tabs.home": ["nav", "Home"],
  "open:nexus-picker": ["nav", "Go to", "picker switcher"],
  "open:picker": ["nav", "Go to", "picker switcher"],
  "nexus-tabs.next": ["nav", "Next agent"],
  "agent.next": ["nav", "Next agent"],
  "nexus-tabs.prev": ["nav", "Previous agent"],
  "agent.prev": ["nav", "Previous agent"],
  "nexus-tabs.idle-next": ["nav", "Next idle agent"],
  "nexus-tabs.cycle-next": ["nav", "Next agent in Inbox, tab in Lists"],
  "nexus-tabs.cycle-prev": ["nav", "Previous agent in Inbox, tab in Lists"],
  "nexus-tabs.settle": ["nav", "Settle or un-settle agent"],
  "nexus-tabs.undo": ["nav", "Undo Settle, Snooze or Unpin"],
  "nexus-tabs.new": ["nav", "New tab"],
  "tab.new": ["nav", "New tab"],
  "nexus-tabs.tab-next": ["nav", "Next tab"],
  "tab.next": ["nav", "Next tab"],
  "nexus-tabs.tab-prev": ["nav", "Previous tab"],
  "tab.prev": ["nav", "Previous tab"],
  "nexus-tabs.close-tab": ["nav", "Close tab"],
  "tab.close": ["nav", "Close tab"],
  "space.new": ["nav", "New space"],
  "nexus-tabs.space-next": ["nav", "Next space"],
  "space.next": ["nav", "Next space"],
  "nexus-tabs.space-prev": ["nav", "Previous space"],
  "space.prev": ["nav", "Previous space"],
  "nexus-tabs.sidebar-resize:+": ["nav", "Widen sidebar", "resize"],
  "nexus-tabs.sidebar-resize:-": ["nav", "Narrow sidebar", "resize"],
  "nexus-tabs.panel-resize:+": ["panel", "Widen panel", "resize"],
  "nexus-tabs.panel-resize:-": ["panel", "Narrow panel", "resize"],

  "pane.split:right": ["panes", "Split right"],
  "pane.split:down": ["panes", "Split down"],
  "pane.zoom": ["panes", "Zoom pane"],
  "open:mosaic": ["panes", "Mosaic: tile this tab's panes", "grid"],
  "nexus-tabs.close-pane": ["panes", "Close pane"],
  "pane.close": ["panes", "Close pane"],

  "app.palette": ["tools", "Command palette"],
  "open:nexus-pilot": ["tools", "Pilot"],
  "nexus-pilot.back": ["tools", "Back"],
  "nexus-pilot.tab-next": ["tools", "Next Pilot tab"],
  "nexus-pilot.tab-prev": ["tools", "Previous Pilot tab"],
  "open:herdr-nvim": ["tools", "Neovim", "nvim editor"],
  "herdr-nvim.pick": ["tools", "Pick a file for Neovim", "nvim open"],
  "herdr-nvim.reveal": ["tools", "Reveal file in Neovim's tree", "nvim"],
  "open:ci-dash": ["tools", "CI Dash", "github actions runs"],
  "open:smart-rename": ["tools", "Smart rename"],
  "open:termscope": ["tools", "Termscope"],
  "open:termscope-links": ["tools", "Termscope links"],
  "nexus-tabs.details": ["tools", "Details"],
  "nexus-tabs.cleanup": ["tools", "Clean up"],
  "nexus-tabs.filter": ["tools", "Filter the sidebar"],
  "nexus-chrome.filter-mode": ["tools", "Switch between All and Projects"],
  "nexus-chrome.filter-mode:back": ["tools", "Switch between All and Projects"],
  "nexus-tabs.shortcuts": ["tools", "Keyboard shortcuts"],
  "nexus-tabs.settings": ["tools", "Herdr Inbox settings"],
  "app.settings": ["tools", "Settings"],
  "overlay.close": ["tools", "Close the open dialog or menu"],

  "terminal.copy": ["terminal", "Copy"],
  "terminal.paste": ["terminal", "Paste"],
  "terminal.paste_image": ["terminal", "Paste image"],
  "terminal.search": ["terminal", "Find"],
  "terminal.select_all": ["terminal", "Select all"],
  "send:\u0001": ["terminal", "Line start"],
  "send:\u0005": ["terminal", "Line end"],
  "send:\u001bb": ["terminal", "Word left", "jump"],
  "send:\u001bf": ["terminal", "Word right", "jump"],
  "send:\u0017": ["terminal", "Delete word"],
  "send:\u0015": ["terminal", "Delete to line start"],
  "terminal": ["terminal", "Sent to the program in the terminal"],

  "app.zoom_in": ["app", "Zoom in"],
  "app.zoom_out": ["app", "Zoom out"],
  "app.zoom_reset": ["app", "Reset zoom"],
  "tab.rename": ["app", "Rename tab"],
  "space.rename": ["app", "Rename space"],
  "layout.switch": ["app", "Switch layout"],
  "app.help": ["app", "Help", "keybinds"],
  "app.hide": ["app", "Hide Herdr"],
  "app.hide_others": ["app", "Hide other apps"],
  "app.quit": ["app", "Quit Herdr"],
};
const NAME_ORDER = Object.keys(SHORTCUT_NAMES);

// Families of one command: a full set under the same modifiers is one row (⌃1–9, ⌃⌥HJKL), named `all`; what's left, a row each.
const NUMBERED = { "nexus-tabs.tab": ["nav", "Go to tab by number", "Go to tab"], "tab.select": ["nav", "Go to tab by number", "Go to tab"],
  "nexus-tabs.space": ["nav", "Go to space by number", "Go to space"], "space.select": ["nav", "Go to space by number", "Go to space"],
  "agent.select": ["nav", "Go to agent by number", "Go to agent"] };
const AIMED = { "pane.go": ["panes", "Focus pane left, down, up or right", "Focus pane"], "pane.swap": ["panes", "Swap pane left, down, up or right", "Swap pane"],
  "pane.resize": ["panes", "Resize pane left, down, up or right", "Resize pane"] };
const AIMS = ["left", "down", "up", "right"];

// Commands this layout no longer has: a keys.json that still binds one presses into nothing.
const GONE = new Set(["nexus-tabs.view"]);
const PANEL_MODS = new Set(["nexus-artifacts", "nexus-chats", "nexus-project", "nexus-ports", "nexus-files", "review"]);
const SIDEBAR_MODS = new Set(["nexus-inbox", "nexus-agents", "nexus-spaces"]);

// Keys the mods answer themselves, so keys.json has none of them. Each is read off the mod's own key handler; `mod` must be installed.
export const BUILT_IN = [
  { id: "sidebar-keys", title: "In the sidebar", mod: "nexus-inbox", rows: [["j k", "Move down or up"], ["h l", "Fold or unfold"], ["g shift-g", "First or last"], ["enter", "Open"], ["/", "Search"], ["escape", "Back to the terminal"]] },
  { id: "artifacts-keys", title: "In Artifacts", mod: "nexus-artifacts", rows: [["i", "Switch between For me and All"], ["v", "Next view: cards, list, calendar"], ["c", "Calendar"], ["/", "Search"], ["j k", "Move down or up"],
    ["enter", "Open preview"], ["[ ]", "Previous or next preview"], ["a", "Annotate"], ["e", "Open in Neovim"], ["o", "Open in the default app"], ["y", "Copy path or link"], ["p", "Pin or unpin"], ["x", "Remove"]] },
  { id: "chats-keys", title: "In Chats", mod: "nexus-chats", rows: [["j k", "Move down or up"], ["enter", "Open chat"], ["f", "Next filter"], ["s", "Switch scope"], ["i", "Inspect chat"], ["cmd-enter", "Go to its terminal"], ["escape", "Back"]] },
  { id: "ports-keys", title: "In Ports", mod: "nexus-ports", rows: [["j k", "Move down or up"], ["right left", "Show or hide link and actions"], ["enter", "Open preview"], ["1 2 3", "This space, All or Hidden"], ["a", "Annotate"], ["o", "Open in the browser"], ["y", "Copy link"], ["q", "QR code"],
    ["e", "Expose or stop sharing"], ["h", "Hide or show"], ["p", "Pin or unpin"], ["x", "Kill the process"], ["r", "Refresh"]] },
];

const MOD_ALIAS = { control: "ctrl", option: "alt", opt: "alt", super: "cmd", win: "cmd", command: "cmd", secondary: "cmd" };
const MOD_ORDER = ["fn", "ctrl", "alt", "shift", "cmd"];
const MAC_CAPS = { fn: "fn", ctrl: "⌃", alt: "⌥", shift: "⇧", cmd: "⌘" }, PC_CAPS = { fn: "Fn", ctrl: "Ctrl", alt: "Alt", shift: "Shift", cmd: "Super" };
const KEY_CAPS = { enter: "↵", left: "←", right: "→", up: "↑", down: "↓", escape: "Esc", tab: "Tab", space: "Space", backspace: "⌫", delete: "Del", pageup: "PgUp", pagedown: "PgDn", home: "Home", end: "End" };
const KEY_ALIAS = { minus: "-", return: "enter", esc: "escape" };
const modOf = (word) => MOD_ALIAS[word] ?? (MOD_ORDER.includes(word) ? word : null);

/** One stroke as keys.json writes it (`cmd-shift-k`, `ctrl--`): its modifiers in the platform's order, and its key. */
export function parseStroke(stroke) {
  const parts = String(stroke).split("-");
  let key = parts.pop();
  if (key === "") { key = "-"; parts.pop(); }
  const held = new Set(parts.map((p) => modOf(p.toLowerCase())).filter(Boolean));
  if (/^[A-Z]$/.test(key)) held.add("shift");
  key = key.toLowerCase();
  return { mods: MOD_ORDER.filter((m) => held.has(m)), keys: [KEY_ALIAS[key] ?? key] };
}
const comboOf = (keys) => String(keys).trim().split(/\s+/).map(parseStroke);
const comboId = (combo) => combo.map((s) => [...s.mods, s.keys.join(",")].join("-")).join(" ");

const isRun = (keys) => keys.length > 1 && keys.every((k, i) => /^\d$/.test(k) && (!i || Number(k) === Number(keys[i - 1]) + 1));
/** A combo's keycaps, one per key; a run of digits is one (`1–9`). */
export function comboCaps(combo, mac = true) {
  const names = mac ? MAC_CAPS : PC_CAPS;
  return combo.flatMap((s) => [...s.mods.map((m) => names[m]),
    ...(isRun(s.keys) ? [`${s.keys[0]}–${s.keys.at(-1)}`] : s.keys.map((k) => KEY_CAPS[k] ?? (k.length === 1 ? k.toUpperCase() : k[0].toUpperCase() + k.slice(1))))]);
}

/** A binding's command as `name` or `name:value`, from either form keys.json takes; null for what isn't one. */
function commandOf(action) {
  if (typeof action === "string") return action || null;
  if (!action || typeof action.command !== "string") return null;
  const args = action.args ?? {}, first = args.direction ?? args.index ?? args.name ?? args.id;
  return first === undefined ? action.command : `${action.command}:${first}`;
}

const sentence = (text) => { const s = text.replace(/[-_.]+/g, " ").trim(); return s ? s[0].toUpperCase() + s.slice(1) : text; };
/** A command nobody named here: its own words, never the raw id. */
function fallbackName(command) {
  if (command.startsWith("send:")) return ["terminal", `Type ${JSON.stringify(command.slice(5))}`];
  const cut = command.indexOf(":"), name = cut < 0 ? command : command.slice(0, cut), value = cut < 0 ? "" : command.slice(cut + 1);
  if (name === "mod.open" && value) return ["tools", `Open ${sentence(value.replace(/^nexus-/, ""))}`];
  const group = { pane: "panes", tab: "nav", space: "nav", agent: "nav", terminal: "terminal", app: "app", window: "app", layout: "app" }[name.split(".")[0]] ?? "tools";
  return [group, sentence(name.replace(/^nexus-(tabs\.)?/, "")) + (value ? `: ${value}` : "")];
}

function nameOf(command) {
  const signed = command.replace(/^(nexus-tabs\.(?:sidebar|panel)-resize:)(-?).*$/, (_all, name, minus) => name + (minus || "+")).replace(/^mod\.open:/, "open:");
  const known = SHORTCUT_NAMES[signed];
  const [group, label, words = ""] = known ?? fallbackName(command);
  return { group, label, words, order: known ? NAME_ORDER.indexOf(signed) : NAME_ORDER.length };
}

// Where a `mod:` section's keys work.
function placeName(mod, command) {
  if (command === "overlay.close") return "";
  if (command.endsWith(".close:menu")) return "in Files and Review";
  if (PANEL_MODS.has(mod)) return "in the panel";
  if (SIDEBAR_MODS.has(mod)) return "in the sidebar";
  return mod === "nexus-chrome" ? "in Filter" : `in ${sentence(mod.replace(/^nexus-/, ""))}`;
}

/** Every binding that can fire in `layout`, as { combo, command, where }: the layout's section over `global`, as Herdr resolves them. */
export function liveBindings(config, layout) {
  const read = (section) => Object.entries(config?.[section] ?? {}).map(([keys, action]) => ({ combo: comboOf(keys), command: commandOf(action), where: "" }));
  const base = new Map([...read("global"), ...read(`layout:${layout}`)].map((b) => [comboId(b.combo), b]));
  const mods = Object.keys(config ?? {}).filter((s) => s.startsWith("mod:")).flatMap((s) => read(s)
    // The same key doing the same thing there as everywhere is no news.
    .filter((b) => b.command && base.get(comboId(b.combo))?.command !== b.command)
    .map((b) => ({ ...b, where: placeName(s.slice(4), b.command) })));
  return [...base.values(), ...read("terminal"), ...mods].filter((b) => b.command && !GONE.has(b.command));
}

// The families' bindings folded, the rest as they came: each { combo, command, where, name }.
function foldFamilies(bindings) {
  const out = [], sets = new Map();
  for (const b of bindings) {
    const cut = b.command.indexOf(":"), family = b.command.slice(0, cut), value = b.command.slice(cut + 1);
    const at = cut < 0 ? -1 : NUMBERED[family] ? Number(value) : AIMED[family] ? AIMS.indexOf(value) : -1;
    if (at < 0 || !Number.isInteger(at) || b.combo.length > 1) { out.push({ ...b, name: nameOf(b.command) }); continue; }
    const id = [family, b.where, ...b.combo[0].mods, AIMED[family] && b.combo[0].keys[0].length > 1 ? "arrows" : ""].join("|");
    if (!sets.has(id)) sets.set(id, { family, items: [] });
    sets.get(id).items.push({ ...b, at, value, key: b.combo[0].keys[0] });
  }
  for (const { family, items } of sets.values()) {
    const [group, all, one] = NUMBERED[family] ?? AIMED[family], order = NAME_ORDER.length - 0.5;
    items.sort((a, b) => a.at - b.at);
    const fold = (run) => out.push({ ...run[0], command: family, combo: [{ mods: run[0].combo[0].mods, keys: run.map((b) => b.key) }], name: { group, label: all, words: run.map((b) => b.value).join(" "), order } });
    const single = (b) => out.push({ ...b, name: { group, label: `${one} ${b.value}`, words: "", order } });
    if (AIMED[family]) {
      if (items.length === 4 && new Set(items.map((b) => b.at)).size === 4) fold(items); else items.forEach(single);
      continue;
    }
    for (let i = 0; i < items.length;) {
      let end = i;
      const own = (b) => b && b.key === String(b.at);
      while (own(items[i]) && own(items[end + 1]) && items[end + 1].at === items[end].at + 1) end++;
      if (end > i) fold(items.slice(i, end + 1)); else single(items[i]);
      i = end + 1;
    }
  }
  return out;
}

/**
 * The dialog's groups: { id, title, rows: [{ id, label, where, combos, find }] }, aliases of one action on one row.
 * `installed`: the mods whose own keys to add.
 */
export function shortcutGroups(config, { layout = "nexus", installed = [] } = {}) {
  const rows = new Map();
  for (const { combo, command, where, name } of foldFamilies(liveBindings(config, layout))) {
    const id = `${name.group}|${name.label}|${where}`;
    if (!rows.has(id)) rows.set(id, { id, group: name.group, label: name.label, where, order: name.order, combos: [], words: new Set() });
    const row = rows.get(id);
    row.order = Math.min(row.order, name.order);
    row.words.add(command).add(name.words);
    if (!row.combos.some((c) => comboId(c) === comboId(combo))) row.combos.push(combo);
  }
  const finish = (title) => ({ id, label, where, combos, words }) => ({ id, label, where, combos, find: [label, where, title, ...words].join(" ").toLowerCase() });
  const bound = SHORTCUT_GROUPS.map(([id, title]) => ({ id, title, rows: [...rows.values()].filter((r) => r.group === id)
    .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label) || a.where.localeCompare(b.where)).map(finish(title)) }));
  const own = BUILT_IN.filter((g) => installed.includes(g.mod)).map((g) => ({ id: g.id, title: g.title,
    rows: g.rows.map(([keys, label]) => finish(g.title)({ id: `${g.id}|${label}`, label, where: "", combos: keys.split(" ").map((k) => comboOf(k)), words: [] })) }));
  return [...bound, ...own].filter((g) => g.rows.length);
}

/** `keys()` of the herdr module in keys.json's shape, for when the file can't be read. */
export function configOfKeys(list) {
  const config = {};
  for (const { section, keys, action } of list ?? []) (config[section] ??= {})[keys] = action;
  return config;
}

const KEY_NAMES = new Set([...Object.keys(KEY_CAPS), ...Object.keys(KEY_ALIAS)]);
const GLYPHS = { "⌘": "cmd", "⇧": "shift", "⌥": "alt", "⌃": "ctrl", "↵": "enter", "←": "left", "→": "right", "↑": "up", "↓": "down", "⌫": "backspace" };

/** The rows that match `query`: words in a row's name, group or command, or, as `cmd enter`, `cmd-shift-k` or `⇧⌘K`, one of its keys. */
export function filterShortcuts(groups, query) {
  const q = String(query ?? "").toLowerCase().replace(/[⌘⇧⌥⌃↵←→↑↓⌫]/g, (c) => ` ${GLYPHS[c]} `).trim();
  if (!q) return groups;
  const words = q.split(/\s+/);
  const parts = words.flatMap((w) => modOf(w.split(/[-+]/)[0]) ? w.split(/[-+]/).map((p, i, all) => p || (i === all.length - 1 ? w.at(-1) : "")).filter(Boolean) : [w])
    .map((p) => modOf(p) ?? KEY_ALIAS[p] ?? p);
  const keyed = parts.every((p) => MOD_ORDER.includes(p) || p.length === 1 || KEY_NAMES.has(p) || /^f\d+$/.test(p)) && parts.some((p) => p.length > 1);
  const pressed = (combo) => parts.every((p) => combo.some((s) => s.mods.includes(p) || s.keys.includes(p)));
  const hit = (row) => (keyed && row.combos.some(pressed)) || words.every((w) => row.find.includes(w));
  return groups.map((g) => ({ ...g, rows: g.rows.filter(hit) })).filter((g) => g.rows.length);
}

/** The child to bring into view for a step `by` px down (or up, negative) a list of `heights` scrolled to `top` in `view` px. */
export function scrollStep(heights, top, view, by) {
  const edge = by > 0 ? top + view + by : top + by;
  let y = 0;
  for (let i = 0; i < heights.length; i++) { y += heights[i]; if (y >= edge) return i; }
  return heights.length - 1;
}
