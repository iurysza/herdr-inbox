---
description: Source-backed map of Herdr Inbox's layout topology, mod boundaries, shared-module sync model, state keys and companion integrations.
---

# Herdr Inbox architecture

Herdr Inbox (`layouts/herdr-t3.json`) composes 12 `t3-*` mods into a three-column Herdr App workspace with optional companion hooks. See [CONTEXT.md](./CONTEXT.md) for the domain terms used throughout this document.

## Layout topology

`layouts/herdr-t3.json` arranges three top-level columns (`sidebar`, `work` and a collapsible right `panel`) plus a zero-size floating `t3-tabs` (`part: "keys"`) command hub.

```mermaid
flowchart TB
  Root["root (row)"]

  subgraph Sidebar["sidebar (256px column)"]
    Brand["brand: t3-chrome<br/>toggle, Home, Filter, Inbox/Lists switch"]
    Stack["sidebar-lists (stack)"]
    Inbox["inbox: t3-inbox<br/>Search, cards, shelves, chat & Plannotator badges"]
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
    PanelBody["panel-body (stack)<br/>t3-files, optional mentions, optional chats, optional review"]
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
| `mods/t3-chrome` | Brand bar (sidebar toggle, Home, unified Filter popover, Inbox/Lists switch), sidebar footer (Settings, Clean up, Undo notice), right-panel tab strip and `+` surface menu (`F`, `M`, `C`, `R`). |
| `mods/t3-inbox` | Inbox sidebar: live search, attention cards, Pinned/Active/Working/Snoozed/Settled shelves, Settle, Snooze, drag/sweep gestures, Plannotator thread icon and Chats unread badge. |
| `mods/t3-spaces` | Lists sidebar spaces tree: local and remote machines, git status badges, linked worktrees, drag reorder and New space/tab triggers. |
| `mods/t3-agents` | Lists sidebar agents list: pins, sub-agent trees, Plannotator thread links, hover details and grouping/sorting driven by `t3.listsFilter`. |
| `mods/t3-tabs` | Tab bar, Home routing, breadcrumb space menu and command hub (`cmd-k`, `cmd-shift-s`, `cmd-]`/`cmd-[`, `t3-tabs.mentions`, `t3-tabs.chats-open`, `t3-tabs.panel-close-surface`, panel tab stepping and Undo). |
| `mods/t3-pane` | Framed terminal pane header with unified title, status mark, sub-agent count menu and pane controls. |
| `mods/t3-files` | Read-only file tree and code/Markdown/image viewer in the right panel, including absolute paths outside the current space folder. |
| `mods/t3-actions` | Details popover (`cmd-shift-b`): machine/folder info, Open in editor picker, global actions and Review shortcut. |
| `mods/t3-home` | Quiet Home landing screen after settling an agent. |
| `mods/t3-picker` | Go to (`cmd-p`) fuzzy switcher across panes, agents and programs. |
| `mods/t3-menu` | Shared context menu for agents, spaces, tabs and Snooze presets. |
| `mods/t3-new-menu` | New space and New tab picker across open spaces and remembered projects. |
| `extras/mods/pulls-review` and `review` | Optional Review bar and right-panel diff review surface. |
| `extras/mods/t3-theme-export` | Optional Pi theme sync (`~/.cache/herdr-app-theme.json`). |
| `extras/mods/asciicn-wallpaper` | Optional themed ASCII/Braille wallpaper for Home. |

## Shared modules

Herdr App mods cannot import files outside their own directory. Canonical shared modules live in `shared/` and are copied into each consumer mod by `scripts/sync.sh`. `scripts/check.sh` fails if any copy drifts from `shared/`.

- `shared/store.js`: canonical shared-state key registry (`KEY`) and popup close timestamp helper (`closedKey`).
- `shared/lists-filter.js`: shared filter, grouping and sorting model (`t3.listsFilter`), faceted matching and project/machine normalization.
- `shared/view-order.js`: Grouping (`space`, `updated`, `status`, `machine`, `none`), updated buckets (`Today`, `Yesterday`, `Last 3 days`, `Last 7 days`, `Older`) and Sorting (`status` priority or `updated`).
- `shared/plannotator.js`: local and remote Plannotator Inbox polling, PID-to-session resolution (`lsof` + `ps` + `hc get`), Tailnet URL selection for remote machines and thread-picker Popover.
- `shared/layout-settings.js`: persistent Herdr Inbox settings for Working shelf placement, group nesting indentation and compact grouped cards.
- `shared/panel.js` and `shared/panel-focus.js`: right-panel surface tabs (`files`, `mentions`, `chats`, `review`) and cross-mod keyboard handoff (`t3.panelFocus`).
- `shared/submenu.js`, `shared/focus.js`, `shared/button.js`, `shared/trigger.js`, `shared/tip.js`, `shared/color.js`: shared T3 interaction and visual primitives.

## State and storage boundaries

Full storage rules live in [docs/internals/storage.md](../docs/internals/storage.md). State splits across four boundaries:

1. Herdr shared state (`shared()` / `setShared()`): cross-mod reactive state including `t3.listsFilter`, `t3.filterToggle`, `t3.pins`, `t3.notice`, `t3.panels`, `t3.panelFocus`, `t3.projects`, `t3.settings`, `chats.jump` and `chats.seen`.
2. `hc` terminal labels: durable per-agent state (`settled=<ms>:<turn>`, `snoozed=<ms>`, `herdr.seen`) that survives restarts and syncs across linked machines.
3. Per-mod `localStorage`: local UI state scoped to one mod (folded group/shelf IDs, per-agent state-change timestamps).
4. Layout file (`~/.config/herdr-app/layouts/herdr-t3.json`): `t3-chrome` updates macOS `traffic_lights[1]` and `sidebar.min` on zoom changes.

## Companion integrations and updater invariants

`scripts/update.sh` stages and validates `herdr-t3.json` and `keys.json` before replacing any file. It preserves installed extras and companion slots when present:

- `mentions` in `panel-body` when `$app/mods/mentions/main.js` exists.
- `chats` in `panel-body` and `"chats"` in `link_handlers` when `$app/mods/chats/main.js` exists.
- `pulls-review` / `review`, `t3-theme-export` and `asciicn-wallpaper` when their directories exist.

If any mod referenced in the merged layout lacks a `main.js`, `scripts/update.sh` aborts before writing so Herdr App never falls back to its built-in layout.

## Fork extensions (`iurysza/herdr-inbox`)

Compared to upstream `JinJieBeWater/herdr-t3`, this repository adds:

1. Unified brand-bar Filter, Grouping and Sorting popover (`cmd-k`) with pinned instant search and full arrow/Vim keyboard navigation across Inbox, Spaces and Agents.
2. Working shelf placement (`Top` or `Bottom`), group nesting indentation and compact grouped cards in Herdr Inbox settings.
3. Plannotator Inbox session links on Inbox cards and Lists agent rows, including remote Tailnet URL routing.
4. Right-panel companion surfaces for Mentions (`cmd-2`), Chats (`t3-tabs.chats-open`, Inbox chat badges) and `panel-close-surface` (`cmd-w` in panel).
5. External absolute-path file preview in `t3-files`, hover Pin on Inbox cards and visible-list agent stepping (`cmd-]`/`cmd-[`).

## Verification loop

Run `scripts/sync.sh && scripts/check.sh` to validate `RECIPE*.md` byte limits, `shared/` copy parity, `herdr-app check`, `tsc --noUnusedLocals`, SVG 1.75 stroke rules, `keys.json` overlay bindings, all `check-*.cjs` suites, `scripts/check-update.sh` and `scripts/check-demo.sh`.

For visual checks, run an isolated demo window with a dedicated `DEMO=/private/tmp/herdr-t3-demo-<task>` directory. Never drive or stop the live Herdr App instance during automated tests.
