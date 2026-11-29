# Herdr T3 architecture

Source-backed map of the `herdr-t3` layout mods, shared modules, state boundaries, and fork extensions.

## Layout topology

`layouts/herdr-t3.json` composes three top-level columns inside Herdr App: `sidebar`, `work`, and a collapsible right `panel`, plus a zero-size floating `t3-tabs` (`part: "keys"`) command hub.

```mermaid
flowchart TB
    Root["root (row)"]

    subgraph Sidebar["sidebar (256px column)"]
        Brand["brand: t3-chrome<br/>toggle, Home, Filter, mode switch"]
        Stack["sidebar-lists (stack)"]
        Inbox["inbox: t3-inbox<br/>Search, cards, shelves"]
        Lists["lists (column)<br/>t3-spaces + t3-agents"]
        Footer["sidebar-footer: t3-chrome<br/>Settings, Layout settings, Clean up, Undo"]
    end

    subgraph Work["work (column)"]
        TabsRow["tabs-row: t3-tabs + t3-actions"]
        WorkMain["work-main: active pane + t3-pane header"]
        Home["work-home: t3-home / custom Home"]
    end

    subgraph Panel["panel (collapsible right column)"]
        PanelHead["panel-head: t3-chrome (part: panel)"]
        PanelBody["panel-body (stack)<br/>t3-files, optional mentions, optional review"]
    end

    Overlays["Overlays: t3-picker, t3-menu, t3-new-menu, t3-actions"]

    Root --> Sidebar
    Root --> Work
    Root --> Panel
    Stack --> Inbox
    Stack --> Lists
    Work --> Overlays
```

## Mod responsibilities

| Mod | Role |
| --- | --- |
| `mods/t3-chrome` | Brand bar (sidebar toggle, Home, shared Filter popover, Inbox/Lists switch), sidebar footer (Settings, Layout settings, Clean up, Undo notice), right-panel tab strip and empty surface. |
| `mods/t3-inbox` | Inbox sidebar: live search, attention cards, Pinned/Active/Working/Snoozed/Settled shelves, Settle, Snooze, drag/sweep gestures, and standalone inline filter when docked outside `herdr-t3`. |
| `mods/t3-spaces` | Lists sidebar spaces tree: local and remote machines, git status badges, linked worktrees, drag reorder, and New space/tab triggers. |
| `mods/t3-agents` | Lists sidebar agents list: pins, sub-agent trees, hover details, and grouping/ordering driven by the shared filter state. |
| `mods/t3-tabs` | Tab bar, Home routing, breadcrumb space menu, command hub (`keys` float: `cmd-k`, `cmd-shift-s`, `cmd-]`/`cmd-[`, panel tab stepping, Undo owner). |
| `mods/t3-pane` | Framed terminal pane header with unified title, status mark, sub-agent count menu, and pane controls. |
| `mods/t3-files` | Read-only file tree and preview/code viewer in the right panel, including absolute-path preview outside a space's folder. |
| `mods/t3-actions` | Details popover (`cmd-shift-b`): machine/folder info, Open in editor picker, global actions, and Review shortcut. |
| `mods/t3-home` | Quiet Home landing screen after settling an agent. |
| `mods/t3-picker` | Go to (`cmd-p`) fuzzy switcher across panes, agents, and programs. |
| `mods/t3-menu` | Shared context menu for agents, spaces, tabs, and Snooze presets. |
| `mods/t3-new-menu` | New space and New tab picker across open spaces and remembered projects. |
| `extras/mods/pulls-review` & `review` | Optional Review bar and right-panel diff review surface. |
| `extras/mods/t3-theme-export` | Optional Pi theme sync (`~/.cache/herdr-app-theme.json`). |
| `extras/mods/asciicn-wallpaper` | Optional themed ASCII/Braille wallpaper for Home. |

## Shared modules

Herdr mods cannot import files outside their own directory. Common modules live once in `shared/` and are copied into each consumer mod by `scripts/sync.sh`. `scripts/check.sh` fails if any copy drifts from `shared/`.

Key shared modules:

- `shared/store.js`: canonical shared-state key registry (`KEY`) and popup close timestamp helper (`closedKey`).
- `shared/lists-filter.js`: shared filter/grouping/ordering model (`t3.listsFilter`), faceted matching, and project/machine normalization.
- `shared/view-order.js`: Grouping (`space`, `updated`, `status`, `machine`, `none`), day-based updated buckets (`Today`, `Yesterday`, `Last 3 days`, `Last 7 days`, `Older`), and Ordering (`status`, `updated`).
- `shared/submenu.js`: safe-triangle hover delay and submenu positioning for cascading menus.
- `shared/panel.js` & `shared/panel-focus.js`: right-panel surface tabs (`files`, `mentions`, `review`) and cross-mod keyboard handoff.
- `shared/focus.js`, `shared/button.js`, `shared/trigger.js`, `shared/tip.js`, `shared/color.js`: shared T3 focus rings, button chrome, tooltips, and theme color helpers.

## State and storage boundaries

Full rules live in [docs/internals/storage.md](../docs/internals/storage.md). High-level split:

- **Herdr shared state (`shared()` / `setShared()`)**: cross-mod reactive state such as `t3.listsFilter`, `t3.filterToggle`, `t3.pins`, `t3.notice`, `t3.panels`, `t3.panelFocus`, `t3.projects`, and `t3.settings`.
- **`hc` terminal labels**: durable per-agent state (`settled=<ms>:<turn>`, `snoozed=<ms>`, `herdr.seen`) that survives app restarts and syncs across machines.
- **Per-mod `localStorage`**: local UI state scoped to a single mod (folded group/shelf ids, per-agent state-change timestamps).
- **Layout file (`layouts/herdr-t3.json`)**: `t3-chrome` adjusts macOS `traffic_lights[1]` and `sidebar.min` on zoom changes.

## Fork extensions (`iurysza/herdr-t3`)

Compared to upstream `JinJieBeWater/herdr-t3`, this fork adds:

1. **Brand-bar mode toggle and unified Filter** (`cmd-k`): one shared Filter, Grouping, and Ordering popover in `t3-chrome` driving Inbox, Spaces, and Agents with arrow and Vim navigation and compact icon/count trigger badges.
2. **Inbox hover Pin**: hovering an unpinned Inbox card reveals a Pin control directly on the card.
3. **Mentions right-panel surface**: optional `mentions` slot in `panel-body` with `cmd-2` toggle, `ctrl-tab`/`ctrl-shift-tab` panel stepping, and preservation in `scripts/update.sh`.
4. **External absolute-path file preview**: `t3-files` previews absolute file paths outside the current space's folder.
5. **Visible-list agent navigation**: `t3-tabs.next` / `t3-tabs.prev` (`cmd-]`/`cmd-[` and `ctrl-shift-]`/`ctrl-shift-[`) walk only currently visible sidebar rows (respecting active filters, folded groups/shelves, and the Settled page).

## Verification loop

- Run `scripts/check.sh` to validate `RECIPE*.md` size limits, `shared/` parity, `herdr-app check`, `tsc --noUnusedLocals`, SVG path and 1.75 stroke rules, `keys.json` overlay bindings, all `check-*.cjs` suites, `scripts/check-update.sh`, and `scripts/check-demo.sh`.
- For visual verification, run an isolated demo window with a dedicated `DEMO=/private/tmp/herdr-t3-demo-<task>` directory (never drive or kill the person's live Herdr App).
