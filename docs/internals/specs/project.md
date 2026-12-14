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

- Card (name, slug, Lead, worker count; Inbox, Board, open folder, Refresh), then the budget bar, then the Files / Config toggle and its body.
- Inbox opens `<base>/#project=<prj_id>` and Board `<base>/#board&project=<prj_id>` when Plannotator knows the project's root, else `<base>/` and `<base>/#board`. Both run `open -b app.zen-browser.zen <url>`, then plain `open <url>` if that fails; a folder or other link uses plain `open`.
- Budget: one 6px bar, segments in `SECTIONS` order; the total turns amber over 90% and red over the limit or when `proj` reports `truncated`.
- Files uses the shared file browser (`shared/file-browser/`, copied into `mods/t3-project/fb/` by `scripts/share-file-browser.sh`): **Core** (flat), **links/** (flat, `inline` badge), and **artifacts/** (nested collapsible folders from `relPath`), with `/` filter, Vim keys (`j`/`k` move, `h`/`l` fold/expand, `Enter` preview/toggle, `esc` returns to the terminal), bottom action bar (`Preview ↵`, `Annotate a`, `Neovim e`, `Default app o`, `Copy path y`, `Edit E`), and split or expanded preview (`f` toggles full-panel preview, `s` toggles source, `[`/`]` step between files).
- Edit (`E`) expands inline under the budget bar so the budget stays in view and moves as a save changes it. Escape or the back chevron leaves Edit; `cmd-s` saves.
- Config: a choice or switch row (`herdr.workerMode`, `herdr.defaultWorktree`) never writes on a click. The click opens an inline picker on the row with every value and a `×`; only picking a value other than the current one runs `proj config set`, then a one-line `Updated <label> → <value>` note sits under the row. The current value, `×` or Escape closes it with no write. Text and list rows open an input (Enter saves, Escape cancels). Link pills are separate `inline` / `reference` targets; the active one does nothing.
- Annotate (`a`) runs the detached `fb/plannotator-session.mjs` runner (`--browser none`, 15 s start timeout) so Plannotator never blocks the mod, opens its loopback URL in the browser, and delivers submitted annotations back to the focused terminal via `hc send`.

## Writing files

- `project.json` and anything under generated agent config (`~/.agents/`, `~/.pi/agent/`, `~/.codex/`, `~/.claude/`, `~/.config/opencode/`, `~/.gemini/config/`) open read-only: they are changed at their source.
- Saves go through `writeTextFile` with the text read when Edit began as `expected`, so a file changed underneath fails the save instead of overwriting it.
