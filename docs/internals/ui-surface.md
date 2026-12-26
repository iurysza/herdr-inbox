# What `herdr-ctl` can see and switch

`herdr-ctl` (pi-extensions, `packages/herdr-ui`) reads the Inbox and the panel, and flips their switches, without the keyboard or the screen. Each mod answers for itself through `shared/ui-surface.js`; the CLI knows no label.

- **Request**: `herdr-app do '<mod>.ui:<encoded JSON>'`, heard in the mod's `nextCommand()` loop. `v` 1; `op` `snap` or `act`; `dir`, a folder `herdr-ctl-<uid>/<request>` made 0700 by the caller. The mod writes nowhere else.
- **snap**: every live mount writes `<mount>.json`: `{ v, mod, mount, born, elements, info?, pending?, needs?, error? }`. A hidden copy hears no command and doesn't answer.
- **act**: names `mount`, `born`, `key`, `rev` and `exp`. The mount creates `claim`, and only the creator of that file may act; a caller that gives up creates it first, so a request is done once or never. `reply.json` says `ok` only once the new value reads back.
- **Refused**: `stale_ref` (another mount, reopened, or the element changed), `pending` (the person is using it), `unsupported`, `outcome_unknown`.

| Surface | Mod | Elements |
| --- | --- | --- |
| Inbox | `t3-inbox`, and `t3-chrome` where the brand bar holds the filter | title search, every filter row, the cards (read only) |
| Project | `t3-project` | the tabs, the rows of the tab in front, the session search |
| Panel | `t3-tabs` | the pages, through `showPage`, never `enterPanel` |

`Not seen`, `Leads only` and `Projects only` are listed even when they would match nothing and the menu leaves them out: count 0, and they can be turned on.

A filter row added to `filter.js` or renamed there appears by itself (`filterElements`). Anything else is added in its mod's read, only if it can be done without `focus()` and undone. Closing, killing, typing in a terminal and submitting stay out.
