---
description: Defines the canonical domain language for Nexus UI's triage workflow, sidebars and right-panel surfaces.
---

# Nexus UI context

Nexus UI separates active attention from background execution across multiple coding agents. These terms carry one consistent meaning across the [architecture map](./architecture.md), `shared/` modules and tests.

## Model

```mermaid
flowchart LR
  Agent["Agent terminal"] -->|"state changes"| Inbox["Inbox"]
  Inbox -->|"Settle / Snooze"| Shelf["Settled / Snoozed shelf"]
  Inbox -->|"open"| Pane["Active pane"]
  Pane -->|"docked beside"| Surface["Panel surface"]
  Companion["Companion mod"] -->|"plugs into"| Surface
```

## Language

**Inbox**:
The attention-ordered sidebar view (`mods/nexus-inbox`) that groups agents into Pinned, active cards, Working, Snoozed and Settled shelves.
_Avoid_: feed, notifications tab

**Lists**:
The structural sidebar view (`mods/nexus-spaces` and `mods/nexus-agents`) that shows spaces, linked worktrees and agents by machine and project.
_Avoid_: tree view, explorer

**Settle**:
The user action (`cmd-shift-s`) that marks an agent's current turn handled (`settled=<ms>:<turn>` label on `hc`), moves it off the active list and routes focus to Home or the next card. A newer turn automatically re-opens the card.
_Avoid_: archive, dismiss, close

**Snooze**:
The timed deferral action (`snoozed=<ms>` label on `hc`) that hides an agent card until a chosen time or until the agent needs input again.
_Avoid_: mute, hide

**Working shelf**:
The Inbox section that holds agents currently running a turn. Users can place it at the top below Pinned or at the bottom through Nexus UI settings.
_Avoid_: running list, active queue

**Panel surface**:
A tab inside the collapsible right panel (`panel-body` stack in `layouts/nexus.json`), such as Files (`nexus-files`), Project (`nexus-project`), Ports (`nexus-ports`), Review (`review`), Artifacts (`nexus-artifacts`, slot `mentions`) or Chats (`nexus-chats`, slot `chats`). Each space remembers its own open surfaces and active tab.
_Avoid_: drawer, inspector widget

**Companion mod**:
An independently distributed Herdr App mod (`nexus-artifacts`, `nexus-chats`, `nexus-pilot`) that integrates with Nexus UI through `panel-body`, shared keys (`nexus.panelFocus`, `nexus.panels`, `chats.jump`, `chats.seen`) or `nexus-files.open`, without being required for Nexus UI to run.
_Avoid_: built-in extra, hard dependency

**Shared module**:
A JavaScript source file in `shared/` copied into each consuming mod by `scripts/sync.sh` because Herdr App mods cannot import paths outside their own folder.
_Avoid_: package, library
