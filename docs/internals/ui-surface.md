# What `herdr-ctl` can see and switch

`herdr-ctl` (pi-extensions, `packages/herdr-ui`) reads the Inbox and the panel, and flips their switches, without the keyboard or the screen. Each mod answers for itself through `shared/ui-surface.js`; the CLI knows no label.

- **Request**: `herdr-app do '<mod>.ui:<encoded JSON>'`, heard in the mod's `nextCommand()` loop. `v` 1; `op` `snap` or `act`; `dir`, a folder `herdr-ctl-<uid>/<request>` made 0700 by the caller. The mod writes nowhere else.
- **snap**: every live mount writes `<mount>.json`: `{ v, mod, mount, born, elements, info?, pending?, needs?, error? }`. A hidden copy hears no command and doesn't answer.
- **act**: names `mount`, `born`, `key`, `rev` and `exp`. The mount creates `claim`, and only the creator of that file may act; a caller that gives up creates it first, so a request is done once or never. `reply.json` says `ok` only once the new value reads back.
- **Refused**: `stale_ref` (another mount, reopened, or the element changed), `pending` (the person is using it), `unsupported`, `outcome_unknown`.

| Surface | Mod | Elements |
| --- | --- | --- |
| Inbox | `nexus-inbox`, and `nexus-chrome` where the brand bar holds the filter | title search, every filter row, the cards (read only) |
| Project | `nexus-project` | the tabs, the rows of the tab in front, the session search; in Tasks, each card with its id, then its workers with their terminal and status; in Crew, its view, scope and log kind, never a switch, Run now or Cancel; in Context, whose settings show, never a switch; in the Chief's Overview, its items and projects, never Wake or Close request |
| Panel | `nexus-tabs` | the pages, through `showPage`, never `enterPanel`; then what the mod of the page in front says (`front`, read from the layout), if it answers |
| Ports | `nexus-ports`, through the panel | the rows listed (read only) |
| Chats | `nexus-chats` (nexus-chats, a copy of `ui-surface.js`) | the threads drawn, by id, and which one is open (read only) |

Pilot is mounted only while its popup is open, so `herdr-ctl` asks its own script for the picker's skills instead (nexus-pilot, `session-extract.mjs picker`).

`Not seen`, `Leads only` and `Projects only` are listed even when they would match nothing and the menu leaves them out: count 0, and they can be turned on.

`label` is always the whole text. `cut` says its owner measured it as wider than its room (`measured-text.js`); a mod that doesn't measure leaves it out. `selected` is the row its owner draws picked out (a Ports row, a highlighted card), from that mod's state. A colour is never described: a row that is only coloured has nothing to say here.

A filter row added to `filter.js` or renamed there appears by itself (`filterElements`). Anything else is added in its mod's read, only if it can be done without `focus()` and undone. Closing, killing, typing in a terminal and submitting stay out.
