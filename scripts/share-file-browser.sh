#!/bin/sh
# Copy-only sync for shared/file-browser into in-repo consumer mods (currently mods/nexus-project).
# Never touches the live ~/.config/herdr-app install, layouts, or keys.json.
set -eu
src=$(cd "$(dirname "$0")/.." && pwd)
fb="$src/shared/file-browser"

targets=${*:-mods/nexus-project}
for rel in $targets; do
  case "$rel" in
    /*) mod="$rel" ;;
    *) mod="$src/$rel" ;;
  esac
  [ -d "$mod" ] || { echo "FAIL no such mod directory: $mod" >&2; exit 1; }
  mkdir -p "$mod/fb" "$mod/icons"
  cp "$fb/fb-model.js" "$fb/fb-actions.js" "$fb/fb-view.js" "$fb/plannotator-session.mjs" "$mod/fb/"
  cp "$src/shared/color.js" "$src/shared/list.js" "$src/shared/tip.js" "$src/shared/tipped.js" \
    "$src/shared/tokens.js" "$src/shared/parts.js" "$src/shared/button.js" "$mod/fb/"
  chmod +x "$mod/fb/plannotator-session.mjs"
  cp "$fb/icons/"*.svg "$mod/icons/"
done
