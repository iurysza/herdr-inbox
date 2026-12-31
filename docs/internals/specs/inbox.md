# Inbox

Geometry, constants and edge rules of the Inbox sidebar (`t3-inbox`) and its Snooze menus. The [RECIPE](../../../RECIPE.md) says what the Inbox is and how it behaves; shared sizes are in [t3-tokens](../t3-tokens.md); the hover details card and space marks are in [sidebar](sidebar.md).

## Top row and filter

- 32px row, 8 in: Search, then the space filter, New space and New tab in… (touching 28px buttons, 16px icons). Search and the button group are 4 apart, as T3 (t3-tokens「有意不同」). 8 below the row, the cards start.
- The Search input stays in the top row. A query matches a card's displayed title and, when available, its own pane's branch, without regard to case. Rank by text relevance, favoring exact names and word matches over partial matches. The query is plain text, with no field prefixes or cross-field AND filtering. No conversation or terminal contents are read. Go to is still a separate global shortcut.
- Search scoped cards, including folded shelves and Settled cards beyond the first page, but not terminals without Inbox cards. Results replace the normal list with compact, single-line rows: 36px high, 1 apart, rounded 6, with a 16px space mark beside the title and an age at the right. No card actions, shelf headers, pagination, dragging, or sweeps. The normal folds, page and terminal order are unchanged.
- A new query highlights the first result. Pointer movement and Up/Down move the same highlight with the normal selected row background; arrows wrap and reveal the highlighted result. If that result disappears, the first result is highlighted instead. Enter or a click opens the result and clears the query. Esc with a query and the clear button clear only the query and keep the input. Navigation from elsewhere does not clear search; the route reveal waits for the normal list to return. The query is not saved.
- In the full layout (`t3-chrome`'s brand bar present), the **Filter** trigger and popover live in `t3-chrome`'s brand row (left of the mode switch) and share `shared("t3.listsFilter")` across Inbox, Spaces and Agents; `t3-inbox` hides its inline filter button and forwards `t3-inbox.filter` via `t3.filterToggle`. Docked standalone (`herdr-t3-inbox`), `t3-inbox` renders the matching filter trigger in `inbox-top`.
- The filter is a 288px popover under its button's left edge (opened by button or `cmd-k` -> `t3-tabs.filter`, which focuses the panel's `FocusHandle` with row 0 highlighted): radius 8, shadow, a non-scrolling top display section with **Grouping** (`Space`, `Updated` using day buckets `Today`/`Yesterday`/`Last 3 days`/`Last 7 days`/`Older`, `Status`, and `Machine` when more than one machine is known; toggling the active option clears grouping to `None`) and **Ordering** (`Updated`, `Status`; default `Status`) opening cascading 196px submenus via `submenu.js` safe-triangle hover, click (keeps open), or `→`/`l`/`Enter`, followed by a scrollable **Filters** body (`max_h` 408, no `pt`/`pb` on the scroll container) and a sticky bottom footer (`Clear filters`, which resets filters while keeping Grouping and Ordering). Arrow keys (`↑`/`↓`/`←`/`→`) and Vim keys (`j`/`k`/`h`/`l`, when no text input is focused) navigate rows and submenus; `Enter` activates or toggles the highlighted row; `/` focuses `Title...`; `Escape` exits an input, closes a submenu, or closes the popover. Its filter sections, separated by 1px rules, are: a `Title...` search box, **Not seen**, **Leads only** (`project.role=lead`), **Projects only** (any `project=<slug>`; unlike Leads only it keeps a card's sub-agent rows; both on: the Leads alone), each with count, and **Hide Chief** (when a live Chief exists or it is on; hides the Chief slot and its divider; default off; counted in the badge and cleared by **Clear filters**), **Updated** (`Today`, `Last 3 days`, `Last 7 days`, `Last 30 days`, `Custom range...` with inline `YYYY-MM-DD` From/To inputs; defaults to all time with no cutoff), **Agent** (installed `knownAgents()` merged with live programs, alphabetically), **Machine** (additive toggles listing all known machines when more than one is known, no All row; `monitor` for This computer, `server` for remote), and **Project** (`Find a project` search over open non-Home spaces and remembered projects from `t3.projects`, sorted alphabetically with counts; a space also matches every agent carrying a `project=<slug>` label found among that space's agents, in any space; drawn with the main list's 16px project mark and medium 14px typography). Counts are faceted: each section ignores its own filter while reflecting the other active filters. Options with a count of 0 are omitted unless currently selected (except connected machines), and sections with no visible options are omitted. Picking any filter row toggles it and keeps the popover open. Trigger appearance (icon-only / count-badge, no words): plain `list-filter` icon when clear, space avatar(s) when only spaces are selected, `monitor`/`server` icon in `accent` when only one machine is selected, or `list-filter` with the active filter count in `accent` otherwise (Grouping and Ordering do not increment the filter count). An unlisted machine reads as all and stays stored; a route reveal outside active filters widens whichever filter(s) hid it.
- If active filters leave no cards, the empty state offers **Show all spaces** (when only space or machine is filtered) or **Clear filters** (when other facets are active). Clicking it resets all active filters and the Settled page without switching terminals. An empty inline Search query is not itself a reason to clear filters, and a shelf with cards does not count as empty.

## Shelves

- Pinned and Active cards occupy the top. Working, Snoozed and Settled are bottom-anchored folded shelves, in that order, when they have entries; when space runs out they follow the cards in the same scrolling list.
- Header: 32px, 2px further out than the rows, padding 8, a dim 12px label, a normal-weight count and a 12px chevron. Shelf chevrons switch direction directly (no cross-fade).
- A folded shelf still shows the row in view, and leaves it out of the hidden count. The row in view also stays visible beyond the Settled page.
- Settled pages with Show more. A Settle can appear on the shelf immediately; ending settled processes belongs to [Clean up](dialogs.md#clean-up).

## Reminders

- `reminders.js` reads `nexus remind list --all --json` on this computer and each ready machine every 15s while Inbox shows, and again right after an action. Any failure reads as none, with no notice; only a refused action says so, on its row. An answer from a machine no longer ready, or asked for again meanwhile, is dropped. `proj--*` ids are crew's and are left out.
- A reminder belongs to the project that set it (`remindersByCard`): it stands on that slug's Lead's card on its own machine, matched by project and machine and never by terminal, as ids repeat across machines and one project may name another's terminal. One of no project, or whose Lead has no card drawn (filtered out, settled, snoozed, in a folded shelf or group), shows nowhere in Inbox and isn't counted; `nexus remind list` has it.
- Only one whose `status` is `running` is drawn, in the card's Automation under its crew (Cards, below): one due, or held for a busy terminal, isn't running. `nexus` has no such status yet and says `active` throughout, so none shows until it does. Cancel arms for 4s, while its row is drawn, and needs a second press.
- Order: running, then next due, then waiting on a terminal, then paused.
- A plain or slim card's terminal has a 12px `clock` before its other marks while its own project has a reminder running for it, with a count from two up. A Project card has none, its Automation says it; a worker's is in its details.

## Cards

- Radius 6, padding 8. Lines 20/20/16 with gaps 4/2: 78px with all three. Cards 5 apart.
- At rest every card, a Project's too, has no fill or outline: it stands on the sidebar's `chrome`. Hovered it takes `hover`, in view `selected`.
- Line 1: space mark and name; at the right the state or time: Working with its duration, Failed, Approval, Input, Needs you, Done, otherwise age. Line 2: the agent's title. Optional line 3: branch, truncated in the middle, preceded by a 14px `FolderGit2` icon for a verified linked worktree.
- The program icon (60%) and the remote-machine mark end the metadata line, else the title line.
- Titles of the viewed, needs-you and done agents are medium `foreground`; others normal `muted`, brightened on hover. Hover never moves anything.
- Working cards, but for a Project's, are 70% until hovered or viewed.
- A pinned card shows a pin after its space mark.
- The Chief slot (`chief-view.js`, `row-view.js` `chiefCard`, `row-model.js` `splitChief`): the first live agent whose terminal has `project.role=chief` and no `project` label (`lists-filter.js` `chiefLabels`) is taken out of the entries before filtering, so it is never pinned, snoozed, dragged or counted by row filters, and drawn above the scrolling list (inside `inbox-nav-wrap` as its first keyboard stop, and first in `agentOrder` / `inboxRows`). In normal view it uses the Project card anatomy (48 high single-line `py` 14, or `py` 10 with a non-trunk branch): its 16px badge (`t3.settings.chiefIcon`: `shepherd` monochrome `svg`, `hal` full-color `image`, unknown falls back to `shepherd`), its display name (`t3.settings.chiefAlias` trimmed, else `project.title`, else `Chief`), its sub-agent fold chip and nested sub-agent rows above the 1px `border` rule (exempt from **Leads only** so Chief's sub-agents remain visible), Plannotator mail and Board card marks, hover details card, and the right corner with state/time and hover **Settle** / **Un-settle** (no pin or snooze in the corner or right-click menu). In search it renders as a compact `SLIM` row. When **Hide Chief** (`hideChief`) is on (or no Chief is live), neither the card nor the divider draws; an external jump to Chief clears `hideChief`.
- A Project card (a `nexus` Lead: `project=<slug>` and `project.role=lead`; `row-model.js` `inboxCardFace`) has `py` 10. Its line, 20 high: the space mark ringed (a 20px `rounded` 6 `border_1` at `foreground` 29, laid over 2 out) with nothing on it, the name in medium 14px (it alone truncates), the running Lead's arc, the envelope, the Lead's own time (never its workers') and a 12px chevron. From the envelope on every card's columns are the same, so envelopes and times line up down the list: a 16px envelope, 2, a 26px time slot (`AGE_W`, the widest time, `44m`, draws 24.5 in Geist) with its text at the right, 2, the chevron's 14px slot, 1 past the card's inset so its glyph keeps the sidebar's chevron column, and kept when there is nothing to fold. The time is one part (`2h`, not `2h 5m`; the tooltip has it whole); a Lead with none, one that needs you or failed, has its glyph in the slot. What has a width of its own (rollup, arc, Woke, a drag's or sweep's badge) goes before the envelope. Hovered, Pin, Snooze and Settle open over the name's end on the card's ground, so the envelope, time and chevron never move. Line 2 (20, 24 in) shows only for a branch or detail. Its title is dropped when, without a leading crown and a trailing "Lead", it matches or extends the space name; a title named for the project's slug leads and the space becomes the detail. The branch shown is one other than `main`/`master`/`trunk`, else the detail. Grouped by Space, the header names the space and the card says its title, or "Lead", with no mark.
- The chevron, or the keys, folds a Project card to its one line (`localStorage` `cards.folded`, by card address, open by default). The line then has a rollup (`quiet.js` `rollup`): a glyph for each active state, in the order running, needs you, failed, retrying, its count only from 2 up, never a word; the words are its tooltip.

### Attention

- The blocked corner says Failed for the card's own terminal error, or Approval / Input for its own current `blocked` report with kind `permission` / `question`. Otherwise it says Needs you. The corner is display only; the existing tree rules still govern attention, Settle and Snooze.
- Hover details say Error occurred if the card's own current error report has a message, as in T3's generic error notice. They do not show report text.

### Checkout context

- Full cards with a branch look up their own terminal pane's live working directory. Show the icon only for a verified linked checkout. Its tooltip alone says `Worktree: <checkout directory name> (<branch>)`, matching T3's path formatting. A branchless checkout has no Worktree row or tooltip; slim rows retain ordinary details.
- Run read-only Git off the draw path, at most one lookup stream per machine, with a 4s timeout per command. Cache directory identity by machine and cwd, and checkout membership by machine and Git common directory, for 60s in memory. Re-read only on demand; compact Search results request no lookups. Disconnect invalidates that machine, and results from a no-longer-requested directory must not decorate its replacement.

## Slim rows (Settled, Snoozed)

- 36px, radius 6, 1 apart: a 16px space mark (40% until lit), the title, then elapsed or remaining time.
- Hover replaces the time with Un-settle or Wake. Snoozed rows show an `accent` alarm clock; `Woke` is `blocked` text and stays beside the hover controls.
- Hovered, the controls take the corner and the state leaves at once (no fade, so a wide state never shows over the name). The corner is as wide as what it shows and holds no empty width at rest; it shares its line only with what truncates (a Project's name, a Space card's space name), and the marks sit on another line, so hover moves no mark. Settle is an icon-only `check`; its tooltip names it.
- One right rail: the corner's time, Settle's check, the clock (when last), the last mark and a sub-agent row's time all end their glyph on the card's right content edge. Each button's own inset hangs past it (Settle 4, clock 6, mail 1, Board card 2); a sub-agent row is `pr` 6 inside its `mx` -6.
- The Plannotator mark is secondary: no fill, `dim`, the open-question dot `muted`. Cards show no chats count.
- A Project's envelope is `plannotatorButton` with `tint`: `accent` while threads wait, `dim` when clear, with no dot. Clicks, popover and keys are the mail mark's.
- The Plannotator mail mark is Clean Triage (`shared/plannotator.js` `inboxInfoFor`, `plannotatorButton`). A session's thread is actionable when it isn't archived and has open questions, sits in a section that holds up work (`stopped`, `holding`, `waiting`) or is unread; every other thread counts toward `doneCount`. Its project is the actionable threads' most common `project_id`, else the terminal's own (`project=<slug>` label → a `/api/inbox/projects` root ending `/.projects/<slug>`, else the deepest root or combined root holding its `cwd`), else any thread's; the portal is `<base>/#project=<prj_id>`, or `<base>/` with none. With 0 actionable the mark has no dot and a click opens the portal (tooltip `Open <name> Inbox`, `(<N> done)` when any). With 1+ the dot shows and the popover lists only actionable threads (accent dot and `N open` / `open` in accent, else a muted dot and the age or `unread`), a `menuRule`, then a muted footer row: mail icon, `Open <name> Inbox`, dim `(<N> done)`, dim `arrow-up-right`; keys reach the footer as the last row. A `project.role` `lead` or `chief` terminal with no threads still gets the quiet mark when its project is in `/api/inbox/projects`; any other terminal needs a thread.
- Crew (`project.role=crew`; `tree.js` `crewLabels`, `crewParents`): its place in the tree comes from its labels, not Herdr's parent, on every surface that reads `tree.js`: the live worker whose `task.id` is its `parent.task`, else one on its `card`, else the project's Lead, its own machine's first. Background crew (`quiet`, or trigger `schedule`) goes straight to the Lead. Only `quiet` crew is hushed: it and all under it count as idle unless blocked or failed.
- Quiet rows (`quiet.js` `quietRow`): a card's workers, crew and reminders are `ROW.sm` high, `px` 6, a 16px gutter under the card's mark, then the name on the card's name edge, then a time in `TEXT.label`. At rest the gutter is empty but keeps its width. Its glyphs are 13px: running a turning arc in `accent`, needs you `!` in `ansi3` (some themes' `blocked` is failed's red), failed a cross in `ansi1`. No row says its state in words; its details card does. Times take `metaColor`: `dim`, moved toward `foreground` until it has 4.5:1 on the hovered ground. Actions lie over the time on the row's own ground, so nothing moves.
- Workers stand right under the Lead with no header or fold, 12 further in for each level under one. Only a running one has a time.
- Automation (`automation.js`), under a 1px `foreground` 8% rule on the card's own ground, holds the crew at work, then the running reminders, a hairline between; with neither there is no rule, head or row, and nothing in the folded card's rollup. Its head has a 13px `zap` in the gutter and folds it (`localStorage` `automation.folded`, by card address, open by default). Folded, it shows the rollup; open, not.
- Its crew (`crew-roster.js`) is each live run whose terminal is working or blocked, those that need the person first. Only the terminal says so: the roster's own `running` count is as old as its last read. The roster, `nexus crew list <slug> --json` on the Lead's machine, gives a row its title, schedule and last run; it is read every 60s while Inbox shows (15s while one runs or is due) and after an action, and a failed read keeps what was known. The time is how long it has run. Its one action is Pause or Resume schedule, for a role that has one.
- Crew under a listed agent is never a card, nor is background crew without a Lead until it's blocked or failed (`crewTucked`); the **Crew** filter lists both.
- The fold chip, on cards other than a Project's: `micro` 20 high, `px` 6, gap 2, the count then the chevron (right folded, down open), `border_1` at `foreground` 14, hovered `input` with a `foreground` 0a fill; tooltip `Show N agent(s)` / `Hide N agent(s)`.
- A sub-agent row's program icon (`t3.settings.workerHarnessIcon`) is off by default; on, a 16px slot before the name. Crew has none either way.
- A sub-agent row has its own details card (name, program, state with `took` while working, else `ago` + " ago"); while the pointer is on it the card's details stay down.
- A Board card mark (`shared/plannotator.js` `boardCardButton`) shows only for a terminal whose `card` label is a `crd_<alnum>` id, once its machine's Plannotator base URL is known: a tiny 16px `columns-3` button, `dim`, `foreground` on hover, tooltip `Open card on the board`; a click opens `<base>/#board&project=<prj_id>&card=<id>` when the machine's `/api/inbox/cards` names the card's project, else `<base>/#board&card=<id>` (the router finds it across projects). The project in the URL lets a tab deduper keep one Board tab per project. On a card it sits in the marks after the Plannotator mail; on a settled row before the corner; on a sub-agent row only while it is hovered or on the keyboard, over the time.

## Ordering

- Active: blocked first whatever their age, then by when the work returned to the person, ties by address.
- Working: by run start. Settled: by Settle time. Snoozed: soonest wake first.
- A finished run stays in Working for 2s, so quick continuations don't flicker. Blocked leaves at once; pinned and settled agents skip the grace.
- Looking at a card never reorders it.

## Settle details

- The standalone `t3-inbox.settle` command reads the current Inbox model when it arrives, even before the first draw. It targets the card in view then: Un-settle if settled, Settle if finished, no Settle while busy. Button and drag actions still target their own rows. The layout's key stays with `t3-tabs` so it also works with the sidebar hidden.
- Settle is offered on hover of any finished card, pinned ones too. It removes the pin, writes the terminal label (`settled=<ms>:<turn>`, see [storage](../storage.md)) and moves the agent into Settled.
- A Settle waiting for the core's echo can't be lifted or settled again.
- Explicit returns go to the top of Active: the Settle key on a settled viewed agent, the Un-settle arrow, dragging it out. Clearing the label any other way keeps its place.
- Undo restores the old position, labels and original pin position, keeping pins added since. A refused Settle also puts its pin back.

## Pins

- One hand-made order, shared with Agents (`shared/pins.js`). Button and menu pins go to the top; dragging picks the place. Pinning ends Snooze.
- Pinned agents stay at the top whatever their state, among the agents the active filters keep; a pin the filters drop hides with the rest.
- Unpin returns the agent to its time slot and offers Undo; that Undo restores just the pin in its place and writes no terminal label.
- The card's pin is a 16px button holding a 12px icon. Hover or keyboard focus changes it to `pin-off`; click or Enter unpins without opening or lifting the card.
- An unpinned card (Working ones too, not a mod pane's) shows a `pin` button, `tiny` row size, leftmost in its corner on hover, hidden the way Settle is (opacity 0, absolute); click pins like the menu's Pin and offers no Undo (unpin is one click on the glyph).

## Undo notice

- `Settled, ⇧⌘Z to undo`, `Snoozed, …`, `Unpinned, …`, with a count for a batch, in the footer's free space for 5s, fading over 200ms. With the sidebar hidden it shows in the tab bar.
- When short of room in the footer, the key goes first (`Settled, Undo`). Still short, the summary is hidden whole and Undo stays (never truncated to `…`). Repeats of the same action combine into one notice.
- Undo restores state; it doesn't count as new work. While still on the Home that action reached, Undo also returns to an agent that was in view when it was put away; one put away in the background stays where it is, and after going elsewhere Undo doesn't navigate.
- Undo's key is `cmd-shift-z` (`t3-tabs.undo`), written in the button as T3's `threadUndoLabel` does (`undoLabel` in `shared/tip.js`, read from the bindings; plain `Undo` with none bound, as standalone Inbox), and the button has no tooltip; `cmd-z` belongs to terminals. At Home the Settle key does nothing: Undo has only its own key, as T3's.

## Dragging and sweeps

- Moving 6px lifts an eligible card or slim row. Working cards and a Settle awaiting the core's echo can't lift.
- The lifted copy is `selected` with a shadow, moves only vertically, and keeps the pressed point under the pointer. Its badge previews the drop: Pin, Unpin, Settle, Un-settle or Wake.
- Only while dragging: Pinned and Active headers expand to 24px over 150ms, Settled appears even when empty, target headers and gaps use `accent`.
- Gaps match the destination: a card plus 5px, or a 36px slim row. Empty or folded destinations show a dashed 36px placeholder.
- In Pinned, the drop goes before or after a card by its upper or lower half. Active and Settled keep their own ordering; no manual positions there. Settled's page length stays fixed as entries enter and leave.
- Release inside the sidebar commits the target and never opens the row. Leaving past the top or bottom commits the last target. Leaving by a side, Esc, the row disappearing or the window deactivating cancels. Deactivation cancels sweeps too, even with a valid target at a top or bottom edge.
- The list holds keyboard focus only while dragging, then gives it back to the pane.
- Sweep: press Settle or Un-settle, cross rows of the same section, release to act on the whole run. Wake sweeps the same way.
- Snoozed takes no drops: a drop can't choose a time.

## Motion

- Reordering and section changes animate over 150ms ease-out: moved rows slide from their old place, new ones fade in from 40px above, departing ones fade where they are. Shelf headers, Show more and the empty marker take part.
- No animation while dragging, or for more than 40 simultaneous changes. A drop slides from where it was released.
- Pressed rows use `selected`.

## Snooze menu

- Any card not needing the person offers a clock before Settle: working and pinned included, failed turns excluded. Hover controls stay put while its menu is open.
- Presets: In 1 hour, In 3 hours, This evening (18:00, listed until it has passed), Tomorrow (09:00), Next week (Monday 09:00; on Sunday it reads Tomorrow). Sorted by time, duplicate wake minutes merged. Not configurable.
- Durations start on click. A fixed time that passed since the menu opened is refused.
- At least 160px wide. Right-aligned below the clock if it fits to the clock's left with 5px clearance from the window, otherwise it extends right from the clock.
- The agent menu's Snooze is a submenu with the same presets and Custom, wake time at the right (submenu behaviour in [menus](menus.md#submenus)).

## Custom snooze

- A 384px dialog in the confirmations' shell (t3-tokens「对话框」) with a ruled footer.
- Date and time: 36px calendar cells, past days disabled, arrows move by day and across months, Enter or Space selects; time as `HH:MM`.
- Duration: a nonnegative number with − and + steppers, and a Minutes / Hours / Days select.
- Nonexistent or past times and nonpositive durations are refused inline, keeping the dialog open. Applying rechecks that the agent may still be snoozed.

## Snooze lifecycle

- At confirmation, recheck the agent and its descendants. A blocked tree stays in view. Snooze writes a wake timestamp (`snoozed=<wake-ms>`) and puts a viewed agent away.
- The agent wakes where it was; if a run finished while snoozed, it returns to the top of Active. It carries `Woke` until viewed or clicked with Inbox selected in an active window; a background window can't consume it. A working agent can show `Working` and `Woke` together.
- A blocked report shows it with its attention label for a while without removing the label; answering hides it again.
- Failure in its tree, a new turn given in view, Wake, pin or Settle clears the label. A pinned snooze keeps the pin underneath and returns to it on wake. Undo of Settle restores a snooze only if it hasn't expired.

## Mod cards

- Opt-in only: `shared("<mod>.program") = { icon, tint, name, inbox: true }`. An icon alone doesn't opt in. Title from `<mod>.titles`, state from `<mod>.status`.
- First seen, done and blocked go to the top of Active; working goes to Working.
- The card belongs to the space, not an agent: it lights only when its own pane has focus. Other mod panes light their nearby agent. Nothing in Home gets a card.
- Opting in promises the pane can be closed safely: Settle and close (button or Settle key) closes the pane, with no Settled shelf or Undo, and lands on the preceding tab or the adjacent agent, never Home. A space's last tab asks first.
- No pin, drag or sweep; the space filter applies.

## Reveal the row in view

- An external jump to a space-filtered agent or mod card widens the filter to all spaces and saves it. The first draw and choosing a filter while already viewing an agent leave the filter alone. Lists mode never widens Inbox's filter.
- While the Inbox is visible in the active window, bringing a different agent or mod card into view reveals its row with the smallest scroll needed. A row already under the pointer stays put. This also reaches the row in a folded shelf or past the Settled page without changing the shelf or page.
- Use the same viewport for cards and shelves. Resolve the latest address on the next draw against the viewport's actual direct children, not the agent order. Wheel input, hiding Inbox, switching to Lists, or deactivating or closing the window cancels a queued request before it is sent to the viewport. A sent request is one-shot: redraws and reordering do not pull the view back, and scrolling never takes terminal focus.
