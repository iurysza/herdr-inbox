# Unified sidebar filter, grouping, and ordering

## Status

Implemented in `shared/lists-filter.js`, `shared/view-order.js`, `mods/t3-chrome/filter.js`, `mods/t3-inbox/`, `mods/t3-spaces/`, `mods/t3-agents/`, and `mods/t3-tabs/`.

## Summary

One **Filter** button in the top brand bar (`mods/t3-chrome`) controls filtering, grouping, and ordering for both **Inbox** and **Lists** (Spaces and Agents). Switching between Inbox and Lists keeps the same state, and the Agents heading in Lists no longer carries separate filter or sort menus.

## Problem

Previously, Inbox had its own space filter inside `inbox-top`, Lists had separate filter and sort controls split across Spaces and Agents headings, and neither view supported unified day-based grouping, status/updated ordering, or full keyboard navigation. Switching sidebar modes lost context and duplicated UI controls.

## Goals

- Share one filter, grouping, and ordering state (`shared("t3.listsFilter")`) across Inbox, Spaces, and Agents.
- Place one compact, word-free trigger in `t3-chrome`'s top brand bar beside the Inbox/Lists mode switch.
- Support cascading **Grouping** and **Ordering** submenus with safe-triangle hover (`shared/submenu.js`) and click stability.
- Support keyboard-first operation via `cmd-k`, arrow keys, Vim keys (`j`/`k`/`h`/`l`), `Enter`, `/`, and `Escape`.
- Keep standalone `herdr-t3-inbox` working with its own inline trigger when docked outside `herdr-t3`.

## Non-goals

- Reading terminal scrollback or conversation transcripts for filtering.
- Replacing Inbox's quick inline Search box or global Go to (`cmd-p`).
- Letting Grouping or Ordering increment the active filter count badge or reset on **Clear filters**.

## State contract

Stored in `shared("t3.listsFilter")` via `shared/lists-filter.js`:

```js
{
  titleQuery: "",        // case-insensitive title/branch match
  notSeenOnly: false,    // blocked or unseen done agents
  updatedRange: null,    // "today" | "3d" | "7d" | "30d" | "custom" | null
  updatedFrom: "",       // YYYY-MM-DD when updatedRange === "custom"
  updatedTo: "",         // YYYY-MM-DD when updatedRange === "custom"
  agent: [],             // program keys (multi-select)
  machine: [],           // "" for local, machine name for remote (additive)
  project: [],           // open space ids or "proj:<machine>:<path>"
  grouping: null,        // "space" | "updated" | "status" | "machine" | "none" | null
  ordering: null,        // "status" | "updated" | null
}
```

### Cross-mod command handoff

`t3-chrome` runs two mounted instances (`brand` and `panel`). To avoid competing `nextCommand()` listeners, `t3-tabs.filter` (`cmd-k`), `t3-inbox.filter`, and `t3-spaces.filter` reveal the sidebar if hidden and stamp `shared("t3.filterToggle")` with a monotonic timestamp. The `brand` instance observes the change and toggles its popover with row 0 highlighted.

## Grouping and ordering semantics

- **Grouping options**: `Space`, `Updated`, `Status`, and `Machine` (when multiple machines are known). There is no `None` row: clicking or pressing `Enter` on the currently checked grouping option clears grouping to `"none"`.
- **Updated day buckets** (`shared/view-order.js`): `Today`, `Yesterday`, `Last 3 days`, `Last 7 days`, `Older`, computed in local calendar days.
- **Ordering options**: `Status` (default) and `Updated` (most recent activity first).
- **Clear filters**: sticky bottom footer resets filter facets (`titleQuery`, `notSeenOnly`, `updatedRange`, `agent`, `machine`, `project`) while preserving `grouping` and `ordering`.

## Popover and keyboard interaction

```mermaid
flowchart LR
    Key["cmd-k or click trigger"] --> Open["Open 288px popover<br/>focus filterFocus"]
    Open --> Nav["↑/↓ or j/k moves row highlight"]
    Nav --> Sub["→/l/Enter or hover opens submenu<br/>safe-triangle guard"]
    Sub --> Pick["Enter or click applies option<br/>active Grouping toggles off to None"]
    Nav --> Search["/ focuses Title... input"]
    Nav --> Facet["Enter or click toggles filter<br/>popover stays open"]
    Open --> Esc["Esc: exit input -> close submenu -> close popover"]
```

- Popover width is 288px; cascading submenus are 196px and stay inside the Popover subtree so clicks never trigger outside-click dismissal.
- Faceted counts ignore their own section while reflecting all other active filters. Zero-count options are hidden unless selected (connected machines remain listed).

## Trigger visual states

The brand-bar trigger stays compact with no text words:

1. **No active filters**: plain `list-filter` icon (Grouping and Ordering do not change this).
2. **Only space/project filters active**: 16px space avatar (or overlapping 14px avatars for multiple spaces).
3. **Only one machine filter active**: `monitor` (local) or `server` (remote) icon tinted in `accent`.
4. **Any other active filter combination**: `list-filter` icon plus numeric count badge in `accent`.

## Invariants

- `t3-agents` runs `observe()` on every agent before applying `t3.listsFilter`, so pin pruning and fold cleanup never drop state for filtered-out agents.
- `t3-inbox` checks `hasBrand(parts.rail)` to hide its inline filter trigger without adding an extra `layout()` call to its one-second tick.
- `fs.hold` holds sidebar keyboard mode only while focus is inside the filter popover (`filterFocus`, text inputs, or date fields), never merely because the popover is open.
- Unlisted machines stay stored and read as all until reconnected.

## Verification

- Unit checks: `mods/t3-spaces/check-sidebar.cjs`, `mods/t3-inbox/check-inbox.cjs`, `mods/t3-tabs/check-buttons.cjs`, `shared/check-store.cjs`.
- Full suite: `scripts/check.sh`.
- Visual proof: isolated demo window screenshots at default sidebar width across Inbox, Lists, submenus, and badge states.
