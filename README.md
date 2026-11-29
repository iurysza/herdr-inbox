# Herdr Inbox

![Herdr Inbox](./assets/herdr-t3-wordmark.png)

English · [中文](README.zh-CN.md)

An inbox-first layout for [Herdr App](https://herdr.dev) inspired by both [T3 Code](https://github.com/pingdotgg/t3code) and [Plannotator Inbox](https://plannotator.ai), letting you run many agents at once and keep only the ones that need you in view.

Working agents stay quiet until they finish, fail, or ask for input. Put finished work away with Settle or Snooze, filter and group across both sidebars from one menu, and jump straight to files, mentions, or diffs without leaving your window.

- **Inbox and Lists sidebars**: switch with the brand bar button or `cmd-shift-l`. Inbox prioritizes agents that need attention with Settle, Snooze, Pin, and Mark unread; Lists shows spaces, worktrees, and agents across local and remote machines.
- **Unified brand-bar Filter (`cmd-k`)**: one shared popover controls **Grouping** (`Space`, `Updated`, `Status`, `Machine`), **Ordering** (`Updated`, `Status`), and faceted **Filters** (**Title...**, **Not seen**, **Updated** ranges, **Agent**, **Machine**, **Project**) across Inbox, Spaces, and Agents, with arrow and Vim (`j`/`k`/`h`/`l`, `Enter`, `/`) keyboard navigation.
- **Quiet Home and Clean up**: settling the viewed agent lands on Home instead of hijacking focus. Reclaim settled agents, idle shells, and leftover programs in one dialog (`cmd-shift-r`).
- **Right-panel surfaces**: browse read-only **Files** (including absolute paths outside the space), **Mentions** (`cmd-2`), and optional **Review** diffs (`cmd-shift-g`) in one collapsible tab strip.

![Herdr T3 workspace](./preview.png)

> It's so nice to have 14 threads running and zero visible. Why let working threads get in the way of things that need your attention?
>
> — [Theo](https://x.com/theo/status/2114131018575962496)

## Install

Requires Herdr App 0.1.16 or newer.

Ask your Herdr agent to install `https://github.com/iurysza/herdr-inbox`, or clone and run the updater:

```sh
git clone --depth 1 https://github.com/iurysza/herdr-inbox
herdr-inbox/scripts/update.sh
```

The updater validates your config and mod entrypoints before copying `layouts/herdr-t3.json`, `layouts/herdr-t3.svg`, and `mods/t3-*` into `~/.config/herdr-app/`, merging `keys.json` while keeping your theme, pins, settled agents, and installed extras (`mentions`, `pulls-review`, `t3-theme-export`).

This repository is a personal fork of [JinJieBeWater/herdr-t3](https://github.com/JinJieBeWater/herdr-t3). Only want the standalone Inbox sidebar? See [herdr-t3-inbox](https://github.com/JinJieBeWater/herdr-t3-inbox).

## Quick start

1. Press `cmd-shift-l` to switch between **Inbox** and **Lists**; press `cmd-k` to open the shared **Filter**, **Grouping**, and **Ordering** menu.
2. In **Inbox**, hover a finished card and click **Settle** (or press `cmd-shift-s`) to put it away and land on **Home**. New work brings it back automatically.
3. From **Home**, press `cmd-]` to open the top card and work through agents one by one.
4. Hover any card to **Pin** or **Snooze** it until a chosen time, or press `cmd-shift-b` for **Details** (editor launch, folder, actions, and Review).

## How it works

```mermaid
flowchart LR
    Working["Working agents<br/>Quiet in Working shelf"] -->|"Done / Blocked / Error"| Active["Active inbox<br/>Needs attention"]
    Active -->|"Settle (cmd-shift-s)"| Home["Home<br/>Quiet landing"]
    Active -->|"Snooze"| Snoozed["Snoozed<br/>Wakes on schedule"]
    Snoozed -->|"Wake or new work"| Active
    Filter["Brand-bar Filter (cmd-k)<br/>Grouping, Ordering, Facets"] -.->|"Shared state"| Active
```

Both sidebars read the same live Herdr spaces, tabs, and agents. `t3-tabs`, `t3-pane`, `t3-inbox`, and `t3-agents` share one naming and status-mark system, and every action that can be reversed (**Settle**, **Snooze**, **Unpin**) happens immediately with `cmd-shift-z` Undo.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `cmd-k` | Open shared Filter, Grouping, and Ordering menu |
| `cmd-shift-l` | Switch between Inbox and Lists |
| `cmd-shift-s` | Settle the viewed agent and go Home, or un-settle it |
| `cmd-]` / `cmd-[` or `ctrl-shift-]` / `ctrl-shift-[` | Next or previous visible agent in sidebar order |
| `cmd-p` | Go to any pane, agent, or program |
| `cmd-shift-b` | Toggle Details (folder, Open in, Actions, Review) |
| `cmd-shift-r` / `ctrl-alt-r` | Open Clean up (settled agents, idle shells, leftover programs) |
| `cmd-shift-h` | Go Home |
| `cmd-alt-b` | Show or hide the right panel |
| `cmd-shift-e` | Open Files in the right panel |
| `cmd-shift-g` | Open Review in the right panel (Review extra) |
| `cmd-shift-z` | Undo last Settle, Snooze, or Unpin |
| `cmd-shift-,` | Open layout settings |
| `cmd-t` | New tab here (at Home, pick a space first) |

Full reference: [Keys](docs/user/guide.md#keys).

## Update

```sh
git clone --depth 1 https://github.com/iurysza/herdr-inbox && herdr-inbox/scripts/update.sh
```

`scripts/update.sh` validates JSON and required mod entry files before modifying anything, preserves your pins, settled agents, theme, focus ring, and installed extras (`mentions`, `pulls-review`, `t3-theme-export`), and removes blocks for uninstalled extras. See [Update](docs/user/guide.md#update).

## Documentation

- [User guide](./docs/user/guide.md) ([中文](./docs/user/guide.zh-CN.md)): everyday use, Inbox, Lists, filters, Clean up, Files, and keys.
- [Optional extras](./docs/user/extras.md) ([中文](./docs/user/extras.zh-CN.md)): `pulls.review`, Pi theme export, `asciicn` wallpaper, and themes.
- [Architecture and specs](./ai-artifacts/_index.md): system map, mod boundaries, and feature specs.
- [Architecture decision records](./docs/adr/) and [glossary](./GLOSSARY.md): durable design trade-offs and domain terms.
- [Internal specs](./docs/internals/): per-surface geometry, tokens, storage keys, and layout implementation notes.
- [Changelog](./CHANGELOG.md) ([中文](./CHANGELOG.zh-CN.md)): release history and recent changes.

## What it runs

The layout sends no telemetry (the optional Review extra uses its configured analysis service). Local and remote commands used by mods:

- **Herdr Core (`hc`)**: `hc label` for `settled`, `snoozed`, and `herdr.seen` (`t3-inbox`, `t3-tabs`, `t3-agents`); `hc get` to check running processes and idle shells before closing or cleaning up (`t3-tabs`); `hc machine ls --json` and user-confirmed reconnect commands (`t3-spaces`).
- **Read-only Git**: `git status`, `git rev-parse`, `git worktree list`, `git check-ignore`, and `git ls-files --no-optional-locks` to show branch/worktree context, repository icons, Files tree, and Review availability (`t3-spaces`, `t3-inbox`, `t3-files`, `t3-menu`, `t3-chrome`, `t3-tabs`, `t3-actions`).
- **System and editors**: `open -Ra` / `open` for editor detection and launching (`t3-actions`, `t3-files`), `sh`/`find`/`base64` for directory listing and remote icon/image previews cached under `cache/`, and layout updates to macOS `traffic_lights` and `sidebar.min` on zoom changes (`t3-chrome`).

## Development

Run the full check suite (shared-module parity, `herdr-app check`, `tsc --noUnusedLocals`, SVG rules, unit suites, updater checks, and demo checks):

```sh
scripts/check.sh
```

Shared modules live in `shared/` and are copied into mods by `scripts/sync.sh`. Mods live under `mods/t3-*`, optional extras under `extras/mods/`, and layout definitions under `layouts/`. See [AGENTS.md](./AGENTS.md) and [ai-artifacts/architecture.md](./ai-artifacts/architecture.md) for contributor rules and isolated demo-window instructions.

## Credits and license

Built on [JinJieBeWater/herdr-t3](https://github.com/JinJieBeWater/herdr-t3) and [Herdr App](https://herdr.dev)'s shipped mods. Settle and UI styling draw from [T3 Code](https://github.com/pingdotgg/t3code) (MIT). Themes use [Catppuccin](https://github.com/catppuccin/catppuccin) (MIT) and T3 Code palettes. Icons use [Lucide](https://lucide.dev) (ISC) and [Pierre](https://github.com/pierrecomputer/trees) (Apache-2.0); character width uses [get-east-asian-width](https://github.com/sindresorhus/get-east-asian-width) (MIT).

Licensed under [Apache-2.0](./LICENSE).
