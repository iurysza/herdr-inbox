<p align="center">
  <img src="./assets/banner.png" alt="Herdr Inbox dark header banner with inbox tray icon" width="100%">
</p>

<h1 align="center">Herdr Inbox</h1>

<p align="center">Inbox-first workspace layout for coding agents in Herdr App. Running agents stay quiet until they finish, fail or ask for input.</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-3b82f6" alt="Apache 2.0 licence"></a>
  <a href="https://herdr.dev"><img src="https://img.shields.io/badge/Herdr%20App-0.1.16%2B-60a5fa" alt="Herdr App 0.1.16 or newer"></a>
  <img src="https://img.shields.io/badge/platform-macOS-2563eb" alt="macOS">
</p>

Herdr Inbox is a layout and mod suite for [Herdr App](https://herdr.dev). It turns a window full of coding agent tabs into a calm inbox where you triage finished work with Settle or Snooze, filter both sidebars from one menu and open files, diffs or companion panels beside the active terminal.

<p align="center">
  <img src="./preview.png" alt="Herdr Inbox workspace showing the Inbox sidebar, active agent terminal and collapsible right panel" width="100%">
</p>

## Why this exists

Running five coding agents in parallel creates noise when every terminal competes for attention. Herdr Inbox hides running work on a quiet Working shelf and surfaces an agent only when it finishes, blocks or asks a question. Settling a thread returns you to a calm Home screen instead of pulling focus into another terminal.

## How it works

```mermaid
flowchart LR
  Agents["Running agents"] -->|"finish, fail or ask"| Inbox["Inbox sidebar<br/>Needs you, Done, Working"]
  Inbox -->|"Settle or Snooze"| Home["Quiet Home"]
  Inbox -->|"Enter or click"| Terminal["Active terminal pane"]
  Terminal -->|"cmd-alt-b"| Panel["Right panel<br/>Nexus, Artifacts, Chats, Ports, Files, Review"]
```

Switch between **Inbox** and **Lists** from the brand bar or with `cmd-shift-l`. **Inbox** orders agents by attention and supports **Settle** (`cmd-shift-s`), **Snooze**, **Pin** and **Mark unread** with 5-second **Undo** (`cmd-shift-z`). **Lists** shows spaces, linked worktrees and agents across local and remote machines.

Press `cmd-k` to open the unified **Filter** popover. A pinned search input focuses on open so typing filters Inbox, Spaces and Agents immediately. Pick **Grouping** (`Space`, `Updated`, `Status` or `Machine`), **Sorting** (`Priority` or `Updated`) and facets (`Not seen`, `Leads only`, `Projects only`, `Updated`, `Agent`, `Machine` and `Project`) without closing the popover on each toggle.

Open **Settings** (`cmd-shift-,`) to place the **Working** shelf at the top or bottom of Inbox, set group nesting indentation (`Off` to `28px`), toggle compact grouped cards and pick what **Home** displays.

## Companion plugins

Herdr Inbox ships hooks for four optional companions. Install only the ones you use:

- [Herdr Mentions](https://github.com/iurysza/herdr-mentions) docks a live file, image and URL rail in the right panel's **Artifacts** tab (`cmd-2`).
- [Herdr Chats](https://github.com/iurysza/herdr-chats) docks 1:1 agent-to-agent message threads in the right panel.
- [Herdr Pilot](https://github.com/iurysza/herdr-pilot) runs alongside Herdr Inbox as a global chord palette (`cmd-shift-k`) for skills, cross-harness session search and Plannotator.
- [Plannotator Inbox](https://plannotator.ai) links appear directly on Inbox cards and Lists agent rows for Pi and Antigravity sessions, routing remote agents to their Tailnet URL when available.

## Install

Requires Herdr App 0.1.16 or newer, `jq` and `rsync`.

Clone this repository and run the updater:

```sh
git clone --depth 1 https://github.com/iurysza/herdr-inbox
herdr-inbox/scripts/update.sh
```

`scripts/update.sh` validates your JSON configs and required mod files before copying `layouts/herdr-inbox.json`, `layouts/herdr-inbox.svg` and `mods/t3-*` into `~/.config/herdr-app/`. It merges `keys.json` while keeping your theme, focus ring color, pins, settled agents, layout settings and installed extras (`mentions`, `chats`, `pulls-review`, `t3-theme-export` and `asciicn-wallpaper`). Re-run `scripts/update.sh` after pulling updates. Herdr reloads mods automatically.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `cmd-k` | Open unified Filter, Grouping and Sorting popover |
| `cmd-b` | Show or hide the sidebar |
| `cmd-shift-l` | Switch between Inbox and Lists |
| `cmd-shift-s` | Settle or un-settle the viewed agent |
| `cmd-shift-z` | Undo the last Settle, Snooze or Unpin |
| `cmd-]` / `cmd-[` | Step to next or previous visible agent in sidebar order |
| `cmd-p` | Open Go to switcher across panes, agents and programs |
| `cmd-shift-b` | Toggle Details popover (folder, Open in, Actions, Review) |
| `cmd-shift-r` | Open Clean up for settled agents and idle shells |
| `cmd-shift-h` | Go to Home |
| `cmd-alt-b` | Show or hide the right panel |
| `cmd-enter` | Expand the right panel over the work area, or restore it |
| `cmd-shift-e` | Toggle Files in the right panel |
| `cmd-shift-j` | Toggle Project in the right panel |
| `cmd-shift-o` | Toggle Ports in the right panel |
| `cmd-shift-g` | Toggle Review in the right panel (Review extra) |
| `alt-t` | Open the right-panel surface menu, even with the panel hidden (`1` Nexus, `2` Artifacts, `3` Chats, `4` Ports) |
| `alt-1` … `alt-4` | Open Artifacts (`1`), Nexus (`2`), Chats (`3`) or Ports (`4`) in the right panel; not the menu's numbers |
| `alt-tab` | Hide both sidebars and Details for the terminal; again, bring them back |
| `cmd-shift-,` | Open Herdr Inbox settings |
| `cmd-t` (in panel) | Open right-panel surface menu (`1`-`4`, `F`, `R`) |
| `ctrl-tab` / `ctrl-shift-tab` (in panel) | Step between open right-panel tabs |
| `cmd-w` (in panel) | Close the active right-panel surface tab |

The keyboard button in the sidebar's footer lists the keys you have, with a filter. Full shortcut reference: [docs/user/guide.md#keys](./docs/user/guide.md#keys).

## Architecture

Start with the [Herdr Inbox knowledge base](./ai-artifacts/_index.md). It routes you from the [domain language](./ai-artifacts/CONTEXT.md) to the [layout and mod architecture](./ai-artifacts/architecture.md), [user guide](./docs/user/guide.md), [optional extras](./docs/user/extras.md) and [changelog](./CHANGELOG.md).

## Development

Run the full check suite before committing changes:

```sh
scripts/sync.sh
scripts/check.sh
```

`scripts/check.sh` verifies `RECIPE*.md` byte limits, `shared/` copy parity, `herdr-app check`, `tsc --noUnusedLocals`, SVG stroke rules, `keys.json` overlay bindings, all `check-*.cjs` suites, `scripts/check-update.sh` and `scripts/check-demo.sh`.

## Credits and licence

Herdr Inbox builds on [JinJieBeWater/herdr-t3](https://github.com/JinJieBeWater/herdr-t3) and [Herdr App](https://herdr.dev). Its Settle workflow and proportions take inspiration from [T3 Code](https://github.com/pingdotgg/t3code) (MIT) and [Plannotator Inbox](https://plannotator.ai). Themes use [Catppuccin](https://github.com/catppuccin/catppuccin) (MIT) and T3 Code palettes. Icons come from [Lucide](https://lucide.dev) (ISC) and [Pierre](https://github.com/pierrecomputer/trees) (Apache-2.0).

Licensed under [Apache-2.0](./LICENSE).
