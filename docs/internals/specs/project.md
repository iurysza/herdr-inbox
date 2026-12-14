# Project

The Project page (`t3-project`): the `proj` project the focused terminal works in. Tabs and their lifecycle are in [space-panel](space-panel.md); shared sizes in [t3-tokens](../t3-tokens.md).

## The `proj` seam

- `model.js` is the only place that knows `proj`'s commands and JSON fields; `main.js` runs what it builds and renders what it normalises. A `proj` field change is a `model.js` change and a `check-model.cjs` case.
- Reads: `proj list --json` (at most once a minute, per machine) and `proj show <slug> --json` (on project change, Refresh, after a write, and at most every 15 s while shown). Each call times out at 10 s and the last good answer stays on screen.
- Writes: `proj config set <slug> <key> <value> --json` for the six keys in `CONFIG_KEYS` only, and `proj link <slug> <label> --load inline|reference --json`. `bootstrap` is refused before any call: trust is approved in a terminal with `proj trust <slug>`, never from the page. A non-zero exit shows `proj`'s `Error [CODE]: …` line under its row.
- A `proj` without `contextBudget` gets `fallbackBudget`: 16 KB total, links inlined in order while each fits the 8 KB link cap, as `proj` assembles the contract. A write's answer without a budget keeps the one shown (`withBudget`).

## Which project

`detectProject`, first match wins: the focused terminal's `project=<slug>` label; the active space's name in a project's `spaces` (from `proj list`) or equal to its name; the focused `cwd` inside a project's folders or its `~/.projects/<slug>` directory, the longest match. Polled every second; a change drops the sheet, edits and row errors.

## Layout

- Card (name, slug, Lead, worker count; Inbox, Board, open folder, Refresh), then the budget bar, then the Files / Config toggle and its scrolling body.
- Budget: one 6px bar, segments in `SECTIONS` order; the total turns amber over 90% and red over the limit or when `proj` reports `truncated`.
- The Preview / Edit sheet replaces the toggle and body in layout, so it always starts under the budget, whatever the card's height. Escape or the back chevron closes it; `cmd-s` saves in Edit.

## Writing files

- `project.json` and anything under generated agent config (`~/.agents/`, `~/.pi/agent/`, `~/.codex/`, `~/.claude/`, `~/.config/opencode/`, `~/.gemini/config/`) open read-only: they are changed at their source.
- Saves go through `writeTextFile` with the text read when Edit began as `expected`, so a file changed underneath fails the save instead of overwriting it.
