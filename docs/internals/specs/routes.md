# Ports

The Ports page (`nexus-ports`; its page and command ids stay `routes`): the web servers this Mac serves, from `local-web-gateway`. Tabs and their lifecycle are in [space-panel](space-panel.md); shared sizes in [t3-tokens](../t3-tokens.md).

## The `local-web-gateway` seam

- `model.js` is the only place that knows the CLI's verbs and JSON fields; `main.js` runs what it builds and renders what it normalises. A field change is a `model.js` change and a `check-model.cjs` case.
- Read: `local-web-gateway routes --json [--space NAME --space-folders P1,P2]`, on space change, Refresh, after an action, and every 5 s only while the page is in front (ADR 0003). A remote space runs it on that machine. Each call times out at 15 s; the last good list stays on screen.
- Writes: `route expose|stop|restore|hide|unhide|pin|unpin|kill … --json`, built by `actionArgs`, which returns null for a card that can't take the action. Undo is the `UNDO` pair, aimed with what the answer reported (`undoRoute`: a new slug or port). Undo of a pin or unpin goes to the space it was done in (`notice.spaceName`). Kill has no Undo and asks on the card first, about one process (`sameProcess`: card, machine, port, pid and name): any change of those drops the question, and a button drawn for it does nothing. Two processes under one key can't be told apart, so that card has no Kill. The gateway asks the process to quit and waits briefly, so `ok` alone isn't an end: only `killed: true` for that pid says Killed. `killed: false` says it's still running, and any other answer, or none, that it couldn't be confirmed (`killProblem`). Each reads the list again; nothing is retried, and another Kill is asked anew.
- An installed gateway without the `routes` verb answers `Unknown command`: `cliError` turns that into "Apply agent-workspace". Rows without a key or a link drop; a repeated key keeps its first row.

## List

- Built from `shared/settings-card.js`, as Schedule and Context: a section name over one ruled card of rows, in a column at most 760 wide. Sections (`sections`): Pinned, Exposed, Local, Down; a route stands once, in the first that takes it, and an empty section isn't drawn. Arrows and `uiRead()` follow that order.
- The section and the switch say the state, so a row has no status tag. Its second line names one only where they don't (`about`): a pinned route that is down, and one another tool exposes. Neither has a switch.
- A row at rest is at least 50 high and holds Preview, Copy link and the switch. Clicking its name, or →, unfolds the link, Open in Zen, QR, Annotate, Pin, Hide and Kill under it, one row at a time; ← folds it. The selected fill covers the name's part only, so the controls beside it stay on the card.
- Kill's question takes the place of the row's buttons at the same height. It holds its row open, and folding the row drops it.
- A failed refresh keeps the rows and says `Couldn't refresh` beside the filters, where there is always room for it, with the reason and the time of the last good read on hover. An answer older than the latest read asked for is dropped: it could put back what an action just changed.

## Names

A route's agent shows by its alias, else its space; a raw hc address (`t29q`) never shows (`agentName`). Annotate's notes go to the route's agent, else the focused terminal, else nowhere (`feedbackTarget`); the bar's chip names that target. Each card keeps the machine its list was read on: its actions, their Undo, its busy state and its link use that one, and its agent's bare id is that machine's (`agentAt`: `box/t1`, never this Mac's `t1`). An agent on a third machine, or an address that isn't one, gets no notes, and neither does the focused terminal in its place. The focused terminal is read at the press. A space on another machine empties the list until its own is read.

## Preview and Annotate

- Both replace the whole page, never a drawer in the list; `← Ports`, Esc or the panel's close goes back. The panel's wide toggle sits in the bar.
- `shared/browser-view.js` is the live page; `preview.js` adds the bar and Annotate. The page is drawn by Nexus Artifacts' `browserd.mjs`, vendored byte-identical, using the shared daemon folder (`data/mentions-browser`, engine 9), so one Chromium serves both. Frames are files; two stay stacked so a new one never flashes.
- Annotate runs `fb/plannotator-session.mjs` detached (`plannotator --browser none annotate <url>`), loads its loopback URL in the same view, and polls its state every 600 ms; on Send it runs `hc send <agent>` and says whether the notes went. Closing stops the session.
- Hidden, the view stops drawing (`pause`); shown again, it asks for a fresh frame.
- A remote space's local link isn't this Mac's, so Preview loads its Tailnet link.

## QR

`qr.js`: byte mode, level M, versions 1–40; matches `qrencode -8 -l M` module for module given the same mask (the auto-picked mask may differ; any mask scans). Drawn black on white whatever the theme, with a two-module quiet zone, each dark run an absolute box so rounding can't add up along a row.
