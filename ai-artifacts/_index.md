---
description: Start here to understand Herdr Inbox's domain language, mod architecture, shared-module sync model and specifications.
---

# Herdr Inbox knowledge base

Herdr Inbox organizes multi-agent Herdr App sessions around an Inbox sidebar, a Lists sidebar and a collapsible right panel. Start with the [domain language](./CONTEXT.md) when terms such as *Settle*, *Working shelf*, *Panel surface* or *Companion mod* need exact definitions.

Use the [architecture map](./architecture.md) to see how `layouts/herdr-t3.json` composes the 12 `t3-*` mods, how `shared/` modules sync into each mod directory and where durable state lives across `shared()`, `hc` labels and `localStorage`. Read the [unified sidebar filter spec](./specs/2026-11-29-unified-sidebar-filter.md) before changing `t3.listsFilter` or brand-bar popover navigation.

## Human documentation

- [README.md](../README.md) ([中文](../README.zh-CN.md)): product overview, install and shortcuts.
- [User guide](../docs/user/guide.md) and [optional extras](../docs/user/extras.md): day-to-day workflows and add-ons.
- [Architecture decision records](../docs/adr/) and [glossary](../GLOSSARY.md): upstream decisions and terminology.
- [Internal specs and storage rules](../docs/internals/): storage invariants, focus rules and design tokens.

## Suggested routes

If you are adding or modifying a right-panel surface or companion hook, read [Panel surface](./CONTEXT.md#language), then check [Mod responsibilities](./architecture.md#mod-responsibilities) and `scripts/update.sh`.

If you are editing a shared helper under `shared/`, check [Shared modules](./architecture.md#shared-modules) and run `scripts/sync.sh` before `scripts/check.sh`.

If you are changing sidebar filtering, grouping, sorting or keyboard navigation, start with the [unified sidebar filter spec](./specs/2026-11-29-unified-sidebar-filter.md) and [State and storage boundaries](./architecture.md#state-and-storage-boundaries).
