#!/bin/sh
# Shoot every surface that shares the size tokens, from a demo `control-room.sh up` brought up: DEMO=… shoot-surfaces.sh <out folder>
# The same names each run, so a before and an after folder compare file by file.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
: "${DEMO:?set DEMO to your own demo folder}"
out=${1:?usage: shoot-surfaces.sh <out folder>}
mkdir -p "$out"
app() { "$here/control-room.sh" do herdr-app "$@"; }
go() { app do "$1" >/dev/null || echo "WARN $1 failed" >&2; sleep "${2:-1}"; }
shot() { app shot "$out/$1.png" >/dev/null && echo "$1"; }

go nexus-tabs.surface:project 2
for tab in cards agents crew context changelog; do
  go "nexus-project.tab:$tab" 2
  shot "project-$tab"
done
# Wide enough for Context to open its file preview beside the list; 540 is the panel's default.
"$here/control-room.sh" width 800
go nexus-project.tab:context 3
shot project-context-wide
"$here/control-room.sh" width 540
go nexus-project.tab:cards

if [ -n "${TASK:-}" ]; then
  go "nexus-project.inspect:$TASK" 2
  shot project-inspector
  go nexus-project.close
fi

go nexus-tabs.surface:files 2
shot panel-files
go nexus-tabs.surface:routes 2
shot panel-routes
go nexus-tabs.surface-menu
shot panel-launcher
go overlay.close
go nexus-tabs.settings 2
shot settings
go overlay.close
go nexus-inbox.filter
shot inbox-filter
go nexus-inbox.filter
go nexus-tabs.sidebar 2
shot sidebar-lists
go nexus-tabs.sidebar 2
go nexus-tabs.surface:project
shot sidebar-inbox
