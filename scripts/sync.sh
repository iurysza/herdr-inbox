#!/bin/sh
# After editing this repo: copy nexus-inbox, nexus-actions and the Review extra to their standalone repos, then update the local Herdr App (update.sh).
# Real copies, not symlinks: Herdr App doesn't load a mod's own SVGs through a symlink.
set -eu
src=$(cd "$(dirname "$0")/.." && pwd)
inbox=${HERDR_T3_INBOX:-$src/../herdr-t3-inbox}
actions=${HERDR_T3_ACTIONS:-$src/../herdr-t3-actions}
review=${HERDR_PULLS_REVIEW:-$src/../herdr-pulls-review}
gen="--exclude gpui-kit.d.ts --exclude jsconfig.json"

# shared/ holds one source for what several mods use; a mod can't import outside its folder, so each gets a copy.
share() { f=$1; shift; for d; do cp "$src/shared/$f.js" "$src/$d/"; done; }
share name mods/nexus-inbox mods/nexus-agents mods/nexus-tabs mods/nexus-pane mods/nexus-picker mods/nexus-menu mods/nexus-spaces mods/nexus-chrome
share program mods/nexus-inbox mods/nexus-agents mods/nexus-tabs mods/nexus-pane mods/nexus-picker mods/nexus-menu mods/nexus-actions mods/nexus-spaces mods/nexus-chrome
share tree mods/nexus-inbox mods/nexus-agents mods/nexus-tabs mods/nexus-pane mods/nexus-picker mods/nexus-menu mods/nexus-actions mods/nexus-spaces mods/nexus-chrome
share status-mark mods/nexus-pane mods/nexus-agents mods/nexus-tabs mods/nexus-picker mods/nexus-chrome mods/nexus-inbox mods/nexus-menu extras/mods/pulls-review
share project mods/nexus-inbox mods/nexus-agents mods/nexus-picker mods/nexus-spaces mods/nexus-new-menu mods/nexus-tabs mods/nexus-actions mods/nexus-chrome
share projects mods/nexus-tabs mods/nexus-new-menu mods/nexus-inbox mods/nexus-chrome
share new-space mods/nexus-inbox mods/nexus-spaces mods/nexus-new-menu
share tip mods/nexus-menu mods/nexus-inbox mods/nexus-agents mods/nexus-tabs mods/nexus-pane mods/nexus-chrome mods/nexus-spaces mods/nexus-actions mods/nexus-home mods/nexus-new-menu mods/nexus-files extras/mods/pulls-review extras/mods/review extras/mods/asciicn-wallpaper mods/nexus-project mods/nexus-ports
share tipped mods/nexus-project mods/nexus-ports
share details mods/nexus-inbox mods/nexus-agents mods/nexus-tabs extras/mods/pulls-review
share measured-text mods/nexus-actions mods/nexus-chrome mods/nexus-tabs mods/nexus-ports
share tab mods/nexus-tabs mods/nexus-chrome
share agent-step mods/nexus-home mods/nexus-tabs
share motion mods/nexus-inbox mods/nexus-agents mods/nexus-spaces
share focus extras/mods/review mods/nexus-inbox mods/nexus-agents mods/nexus-tabs mods/nexus-pane mods/nexus-chrome mods/nexus-spaces mods/nexus-actions mods/nexus-home mods/nexus-new-menu mods/nexus-picker mods/nexus-files mods/nexus-project extras/mods/pulls-review extras/mods/asciicn-wallpaper
share list mods/nexus-chrome mods/nexus-tabs mods/nexus-inbox mods/nexus-agents mods/nexus-pane mods/nexus-actions mods/nexus-menu mods/nexus-new-menu mods/nexus-picker mods/nexus-files mods/nexus-spaces extras/mods/pulls-review extras/mods/review extras/mods/asciicn-wallpaper
share zoom mods/nexus-inbox mods/nexus-agents mods/nexus-tabs mods/nexus-picker mods/nexus-menu
share space-arrival mods/nexus-inbox mods/nexus-agents mods/nexus-tabs mods/nexus-picker mods/nexus-menu mods/nexus-spaces mods/nexus-new-menu mods/nexus-actions mods/nexus-chrome
share sidebar mods/nexus-chrome mods/nexus-home mods/nexus-tabs mods/nexus-spaces mods/nexus-agents mods/nexus-inbox mods/nexus-pane mods/nexus-menu
share sidebar-nav mods/nexus-tabs mods/nexus-inbox mods/nexus-agents mods/nexus-spaces
share layout-settings mods/nexus-chrome mods/nexus-tabs mods/nexus-inbox mods/nexus-agents mods/nexus-project
share snooze-presets mods/nexus-inbox mods/nexus-menu
share store mods/nexus-inbox mods/nexus-agents mods/nexus-tabs mods/nexus-pane mods/nexus-chrome mods/nexus-spaces mods/nexus-actions mods/nexus-home mods/nexus-new-menu mods/nexus-picker mods/nexus-menu mods/nexus-files extras/mods/pulls-review extras/mods/review extras/mods/asciicn-wallpaper mods/nexus-project mods/nexus-ports
share labels mods/nexus-inbox mods/nexus-agents mods/nexus-tabs mods/nexus-menu
share pins mods/nexus-inbox mods/nexus-agents mods/nexus-tabs mods/nexus-menu
share notice mods/nexus-tabs mods/nexus-inbox
share menu mods/nexus-inbox mods/nexus-agents mods/nexus-spaces mods/nexus-tabs mods/nexus-pane mods/nexus-chrome
share panel mods/nexus-chrome mods/nexus-tabs mods/nexus-actions mods/nexus-files mods/nexus-ports extras/mods/pulls-review extras/mods/review mods/nexus-project
share panel-focus mods/nexus-files extras/mods/review mods/nexus-project mods/nexus-ports
share terminal-context mods/nexus-tabs mods/nexus-actions mods/nexus-files mods/nexus-chrome extras/mods/pulls-review extras/mods/review mods/nexus-project mods/nexus-ports
share surfaces mods/nexus-chrome mods/nexus-tabs mods/nexus-actions mods/nexus-files extras/mods/pulls-review extras/mods/review mods/nexus-project mods/nexus-ports
share ui-surface mods/nexus-inbox mods/nexus-project mods/nexus-tabs mods/nexus-chrome mods/nexus-ports
share scroll-strip mods/nexus-tabs mods/nexus-chrome
share surface-launcher mods/nexus-chrome mods/nexus-tabs
share submenu mods/nexus-menu mods/nexus-files mods/nexus-actions mods/nexus-inbox mods/nexus-chrome extras/mods/review
share review-git mods/nexus-actions extras/mods/pulls-review extras/mods/review
share review-menu mods/nexus-actions extras/mods/review
share review-scope mods/nexus-actions extras/mods/review
share pierre-icons mods/nexus-files mods/nexus-chrome extras/mods/review
share pierre-icons-data mods/nexus-files mods/nexus-chrome extras/mods/review
share file-tree mods/nexus-files extras/mods/review
share file-listing mods/nexus-files extras/mods/review
share menus mods/nexus-files extras/mods/review
share nav-column mods/nexus-files extras/mods/review
share menu-row mods/nexus-pane mods/nexus-files mods/nexus-actions mods/nexus-chrome mods/nexus-menu mods/nexus-inbox mods/nexus-agents extras/mods/review extras/mods/asciicn-wallpaper extras/mods/pulls-review
share open-in mods/nexus-files mods/nexus-actions extras/mods/review
share open-url mods/nexus-files extras/mods/review extras/mods/pulls-review
share panel-states mods/nexus-files extras/mods/review
share color mods/nexus-menu mods/nexus-actions mods/nexus-agents mods/nexus-spaces mods/nexus-inbox mods/nexus-tabs mods/nexus-pane mods/nexus-chrome mods/nexus-files mods/nexus-home mods/nexus-new-menu mods/nexus-picker extras/mods/pulls-review extras/mods/review extras/mods/asciicn-wallpaper mods/nexus-project mods/nexus-ports
share button mods/nexus-menu mods/nexus-actions mods/nexus-agents mods/nexus-spaces mods/nexus-inbox mods/nexus-tabs mods/nexus-pane mods/nexus-chrome mods/nexus-files mods/nexus-new-menu extras/mods/pulls-review extras/mods/review extras/mods/asciicn-wallpaper mods/nexus-project mods/nexus-ports
share tokens mods/nexus-project mods/nexus-inbox mods/nexus-ports
share parts mods/nexus-project mods/nexus-inbox mods/nexus-ports
share settings-card mods/nexus-project mods/nexus-ports
share trigger mods/nexus-actions mods/nexus-chrome mods/nexus-pane mods/nexus-tabs mods/nexus-inbox mods/nexus-spaces mods/nexus-files extras/mods/review extras/mods/asciicn-wallpaper extras/mods/pulls-review
share popup-menu mods/nexus-menu mods/nexus-files mods/nexus-actions extras/mods/review
share titlebar mods/nexus-chrome mods/nexus-actions
share machine mods/nexus-agents mods/nexus-inbox mods/nexus-spaces mods/nexus-chrome
share view-order mods/nexus-inbox mods/nexus-spaces mods/nexus-agents mods/nexus-chrome mods/nexus-project
share lists-filter mods/nexus-inbox mods/nexus-spaces mods/nexus-agents mods/nexus-chrome mods/nexus-project
share palette mods/nexus-home mods/nexus-chrome mods/nexus-new-menu mods/nexus-picker
share plannotator mods/nexus-inbox mods/nexus-agents
share session-titles mods/nexus-inbox mods/nexus-agents
share schedule mods/nexus-inbox mods/nexus-project
share browser-view mods/nexus-ports
# The checks' fake elements and loader, beside each mod's checks: a standalone repo has no shared/.
share check-kit mods/nexus-actions mods/nexus-chrome mods/nexus-files mods/nexus-inbox mods/nexus-new-menu mods/nexus-pane mods/nexus-picker mods/nexus-spaces mods/nexus-tabs extras/mods/pulls-review extras/mods/review
# The file tree's icons (pierre-icons.js's, scripts/vendor-files-icons.ts makes them; a folder's two): each mod draws only its own.
for d in mods/nexus-files mods/nexus-chrome extras/mods/review; do rsync -a --delete "$src/shared/icons/pierre/" "$src/$d/icons/pierre/"; done
for d in mods/nexus-files extras/mods/review; do rsync -a --delete "$src/shared/icons/tree/" "$src/$d/icons/tree/"; done
# What shared modules draw from the mod's own icons/ (they name `${mod}/icons/…`), for the mods that pass them: menu-row.js's
# submenu chevron, project.js's plain folder, status-mark.js's working circle, panel-states.js's loader. The last two also go
# to the mods that draw them themselves. Herdr's own are drawn at 2, not the layout's 1.75 (check.sh).
for d in mods/nexus-menu mods/nexus-files mods/nexus-actions extras/mods/review; do mkdir -p "$src/$d/icons"; cp "$src/shared/icons/ui/chevron-right.svg" "$src/$d/icons/"; done
for d in mods/nexus-inbox mods/nexus-agents mods/nexus-picker mods/nexus-spaces mods/nexus-new-menu mods/nexus-tabs mods/nexus-menu mods/nexus-chrome; do mkdir -p "$src/$d/icons"; cp "$src/shared/icons/ui/folder.svg" "$src/$d/icons/"; done
for d in mods/nexus-pane mods/nexus-agents mods/nexus-tabs mods/nexus-picker mods/nexus-chrome mods/nexus-inbox mods/nexus-menu mods/nexus-spaces extras/mods/pulls-review extras/mods/review; do mkdir -p "$src/$d/icons"; cp "$src/shared/icons/ui/circle-dashed.svg" "$src/$d/icons/"; done
for d in mods/nexus-files extras/mods/review extras/mods/asciicn-wallpaper; do mkdir -p "$src/$d/icons"; cp "$src/shared/icons/ui/loader-circle.svg" "$src/$d/icons/"; done
for d in mods/nexus-inbox mods/nexus-agents; do mkdir -p "$src/$d/icons"; cp "$src/shared/icons/ui/mail.svg" "$src/$d/icons/"; done
for d in mods/nexus-inbox mods/nexus-spaces; do mkdir -p "$src/$d/icons"; cp "$src/shared/icons/ui/idle-villager.svg" "$src/$d/icons/"; done
# Open in's app artwork, the ones Details uses, copied into Files' own folder.
for icon in finder vscode vscodium cursor zed app-window; do cp "$src/mods/nexus-actions/icons/$icon.svg" "$src/mods/nexus-files/icons/$icon.svg"; done
# Review's shared path menu draws the same artwork from its own folder, including the standalone extra.
for icon in finder vscode vscodium cursor zed app-window external-link folder-open copy at-sign check arrow-left refresh-cw; do cp "$src/mods/nexus-files/icons/$icon.svg" "$src/extras/mods/review/icons/$icon.svg"; done

# A linked worktree holds unfinished work: it gets the copies above and stops, so it never reaches the installed app
# (whose mods may be this repo's main checkout) or the standalone repos. HERDR_SYNC_INSTALL=1 goes on regardless.
if [ -z "${HERDR_SYNC_INSTALL:-}" ] && [ "$(git -C "$src" rev-parse --git-dir 2>/dev/null)" != "$(git -C "$src" rev-parse --git-common-dir 2>/dev/null)" ]; then
  echo "sync: copies made; a linked worktree doesn't update the installed app or the standalone repos (HERDR_SYNC_INSTALL=1 to do it)"
  exit 0
fi
# Only sync into optional standalone sibling repos when those checkouts exist locally.
if [ -d "$inbox/.git" ]; then
  # mod.json stays per repo: here the layout places it ("none"), alone it docks left.
  rsync -a --delete $gen --exclude mod.json "$src/mods/nexus-inbox/" "$inbox/mods/nexus-inbox/"
  mkdir -p "$inbox/types"
  cp "$src"/types/*.d.ts "$inbox/types/"
fi
if [ -d "$actions/.git" ]; then
  rsync -a --delete $gen "$src/mods/nexus-actions/" "$actions/mods/nexus-actions/"
  mkdir -p "$actions/types"
  cp "$src"/types/*.d.ts "$actions/types/"
fi
if [ -d "$review/.git" ]; then
  mkdir -p "$review/types"
  cp "$src"/types/*.d.ts "$review/types/"
  # The Review extra (pulls-review and review): config.json is the person's own, so it is never shipped or deleted.
  for m in pulls-review review; do rsync -a --delete $gen --exclude config.json "$src/extras/mods/$m/" "$review/mods/$m/"; done
fi
"$src/scripts/update.sh"
