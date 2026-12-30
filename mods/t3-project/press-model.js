// Press seam: its editions on disk, its two Clockwork jobs and a run started here. Pure, with schedule.js its only import, so
// check-press.cjs loads the two standalone.
import { formatSchedule } from "./schedule.js";

// The jobs `press-schedule` previews, flag for flag: a change there is a change here.
export const PRESS_JOBS = [
  { id: "daily", name: "press-daily", title: "Daily Press", schedule: "45 6 * * *", jobArgs: "--catch-up", extra: [], runArgs: ["--catch-up"] },
  { id: "weekly", name: "press-weekly", title: "Weekly Press", schedule: "0 7 * * MON", jobArgs: "--wait", extra: ["--stale-after", "12h"], runArgs: [] },
];
export const PRESS_SCOPES = [["front", "Front Page"], ["project", "This project"], ["weekly", "Weekly"]];

const str = (v) => (typeof v === "string" ? v : "");
const arr = (v) => (Array.isArray(v) ? v : []);
const at = (iso) => Date.parse(str(iso)) || 0;
const DAY = 86400000;

// ---- Reading ----

// `sh -c PRESS_READ press <projects root> <project dir>`: every edition, its headline, and what runs, in one process.
// GNU stat first: BSD's refuses -c, while GNU takes -f to mean something else.
export const PRESS_READ = `PATH="$PATH:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin"
for s in "front:$1/_journal/front-page" "project:$2/journal" "weekly:$1/_journal/weekly"; do
  scope=\${s%%:*}; cd "\${s#*:}" 2>/dev/null || continue
  { stat -c '%Y %n' * 2>/dev/null || stat -f '%m %N' * 2>/dev/null; } | while read -r m f; do printf 'F\\t%s\\t%s\\t%s\\n' "$scope" "$m" "$f"; done
  set -- "$1" "$2" *.md
  [ -f "$3" ] && { a=$1; b=$2; shift 2; awk -v s="$scope" 'FNR == 1 { got = 0 } !got && /^\\*\\*.*\\*\\*$/ { got = 1; printf "H\\t%s\\t%s\\t%s\\n", s, FILENAME, substr($0, 3, length($0) - 4) }' "$@"; set -- "$a" "$b"; }
done
lock=$(cat "$1/_journal/.press.lock" 2>/dev/null) && [ -n "$lock" ] && kill -0 "$lock" 2>/dev/null && printf 'L\\t%s\\n' "$lock"
d="\${XDG_STATE_HOME:-$HOME/.local/state}/herdr-press"
for n in press-daily press-weekly; do
  bin=$(command -v "$n") && printf 'B\\t%s\\t%s\\n' "$n" "$bin"
  if [ -f "$d/$n.exit" ]; then
    m=$(stat -c %Y "$d/$n.exit" 2>/dev/null || stat -f %m "$d/$n.exit")
    printf 'R\\t%s\\t%s\\t%s\\t%s\\n' "$n" "$(cat "$d/$n.exit")" "$m" "$(grep -v '^Left out:' "$d/$n.log" 2>/dev/null | tail -n 1 | tr '\\t' ' ' | cut -c1-400)"
  elif [ -f "$d/$n.pid" ]; then
    m=$(stat -c %Y "$d/$n.pid" 2>/dev/null || stat -f %m "$d/$n.pid")
    if ps -o command= -p "$(cat "$d/$n.pid")" 2>/dev/null | grep -q "$n"; then printf 'R\\t%s\\trunning\\t%s\\t\\n' "$n" "$m"; else printf 'R\\t%s\\tlost\\t%s\\t\\n' "$n" "$m"; fi
  fi
done
exit 0`;

// `sh -c PRESS_START press PRESS_RUNNER <name> <args…>`: detached, as a catch-up can outlast the 10 minutes Herdr gives a command.
export const PRESS_RUNNER = `log=$1; end=$2; shift 2; "$@" >"$log" 2>&1; echo $? >"$end.part"; mv "$end.part" "$end"`;
export const PRESS_START = `PATH="$PATH:$HOME/.local/bin:$HOME/.local/share/mise/shims:/opt/homebrew/bin:/usr/local/bin"; export PATH
runner=$1; n=$2; shift 2
bin=$(command -v "$n") || { echo "$n isn't installed here" >&2; exit 127; }
d="\${XDG_STATE_HOME:-$HOME/.local/state}/herdr-press"; mkdir -p "$d" || exit 1
rm -f "$d/$n.exit"
nohup sh -c "$runner" press-run "$d/$n.log" "$d/$n.exit" "$bin" "$@" >/dev/null 2>&1 </dev/null &
echo $! >"$d/$n.pid"`;

export const pressReadArgs = (root, dir) => ["-c", PRESS_READ, "press", root, dir];
export const pressRunArgs = (spec) => ["-c", PRESS_START, "press", PRESS_RUNNER, spec.name, ...spec.runArgs];

/** The folder that holds every project, `_journal` with them. */
export const pressRoot = (projectDir) => str(projectDir).replace(/\/+$/, "").replace(/\/[^/]*$/, "");
export const pressDir = (scope, projectDir) => scope === "project" ? `${str(projectDir).replace(/\/+$/, "")}/journal` : `${pressRoot(projectDir)}/_journal/${scope === "weekly" ? "weekly" : "front-page"}`;

const NAME = { front: /^(\d{4}-\d{2}-\d{2})\.(html|md)$/, project: /^(\d{4}-\d{2}-\d{2})\.(html|md)$/, weekly: /^(\d{4}-W\d{2})\.(html|md)$/ };

/** PRESS_READ's answer: editions by scope, newest first; the binaries; the runs started here; whether any Press run holds the lock. */
export function parsePress(text, projectDir) {
  const found = { front: new Map(), project: new Map(), weekly: new Map() }, bins = {}, runs = {};
  let locked = false;
  const edition = (scope, file) => {
    const m = NAME[scope]?.exec(file);
    if (!m) return null;
    if (!found[scope].has(m[1])) found[scope].set(m[1], { id: `${scope}:${m[1]}`, scope, key: m[1], html: "", md: "", stamp: 0, headline: "" });
    return { e: found[scope].get(m[1]), ext: m[2], path: `${pressDir(scope, projectDir)}/${file}` };
  };
  for (const line of str(text).split("\n")) {
    const [kind, a, b, c, d] = line.split("\t");
    if (kind === "F") {
      const hit = edition(a, c);
      if (hit) { hit.e[hit.ext] = hit.path; hit.e.stamp = Math.max(hit.e.stamp, Number(b) || 0); }
    } else if (kind === "H") {
      const hit = edition(a, b);
      if (hit) hit.e.headline = str(c).trim();
    } else if (kind === "L") locked = true;
    else if (kind === "B") bins[a] = b;
    else if (kind === "R") runs[a] = { state: b === "running" || b === "lost" ? b : "ended", code: Number(b), at: (Number(c) || 0) * 1000, line: str(d).trim() };
  }
  const list = (m) => [...m.values()].sort((x, y) => (x.key < y.key ? 1 : -1));
  return { editions: { front: list(found.front), project: list(found.project), weekly: list(found.weekly) }, bins, runs, locked };
}

// ---- Clockwork ----

export const pressListArgs = () => ["job", "list", "--json"];
export const pressHistoryArgs = (spec) => ["job", "history", spec.name, "--limit", "1", "--json"];
/** A write without its confirmation: Clockwork takes one only with the revision its own dry run gave (previewArgs, then applyArgs). */
export const pressCreateArgs = (spec, bin) => ["job", "create", spec.name, "--schedule", spec.schedule, "--command", `${bin} ${spec.jobArgs}`,
  "--timeout", "3600", ...spec.extra, "--lifecycle-exit-codes", "--tag", "press", "--enable"];
export const pressEnableArgs = (spec) => ["job", "enable", spec.name];
export const pressDisableArgs = (spec) => ["job", "disable", spec.name];
export const previewArgs = (args) => [...args, "--dry-run", "--json"];
export const applyArgs = (args, revision) => [...args, "--yes", "--if-revision", revision, "--json"];

function json(res) { try { return JSON.parse(str(res?.stdout)); } catch { return null; } }
/** The dry run's revision, or "" when it was refused. */
export const revisionOf = (res) => (res?.code === 0 ? str(json(res)?.revision) : "");
/** Clockwork's own words, its first line. */
export const clockworkError = (res) => (str(json(res)?.error?.message) || str(res?.stderr)).trim().split("\n")[0].replace(/^Error:\s*/, "") || "Clockwork didn't answer.";

/** The two jobs as Clockwork has them; null when it didn't answer. */
export function parseJobs(res) {
  const doc = res?.code === 0 ? json(res) : null;
  if (!doc) return null;
  return Object.fromEntries(PRESS_JOBS.map((spec) => {
    const j = arr(doc.jobs).find((x) => x?.job === spec.name);
    return [spec.id, j ? { on: j.activation === "enabled", running: j.state?.type === "running", schedule: str(j.schedule) || spec.schedule, next: at(j.state?.next_run) } : null];
  }));
}
export function parseHistory(res) {
  const r = arr(json(res)?.runs)[0];
  return r ? { at: at(r.finished_at) || at(r.started_at), status: str(r.status) } : null;
}

const STATUS = { success: ["succeeded", "good"], failed: ["failed", "bad"], timeout: ["timed out", "bad"], internal_error: ["failed", "bad"], deferred: ["waiting to retry", "warn"],
  skipped_overlap: ["skipped, one was running", "warn"], skipped_stale: ["skipped, too late", "warn"], retired: ["ended", "dim"] };

/** The newest run, by the schedule or by hand: when, how it ended and in what tone; null with none. */
export function lastRun(history, manual) {
  const mine = manual && manual.state !== "running" ? manual : null;
  if (mine && mine.at >= (history?.at ?? 0)) {
    const [word, tone] = mine.state === "lost" ? ["stopped early", "bad"] : mine.code === 0 ? STATUS.success : mine.code === 75 ? ["another run was active", "warn"] : STATUS.failed;
    return { at: mine.at, word, tone };
  }
  if (!history) return null;
  const [word, tone] = STATUS[history.status] ?? [history.status.replace(/_/g, " "), "dim"];
  return { at: history.at, word, tone };
}
/** Why a run started here failed, or what it says when it had nothing to write; "" otherwise. */
export function runNote(manual) {
  if (manual?.state !== "ended") return "";
  if (manual.code === 0) return /^Every day already/.test(manual.line) ? "Every day already has a Front Page." : "";
  return manual.line.replace(/^press-(daily|weekly):\s*/, "") || `Exited with code ${manual.code}.`;
}

/** "Daily at 06:45 · next in 9h", "Off · Daily at 06:45". `until` words a time ahead. */
export function scheduleLine(spec, job, until) {
  const said = formatSchedule(job?.schedule || spec.schedule);
  if (!job?.on) return `Off · ${said}`;
  const next = job.next ? until(job.next) : "";
  return next ? `${said} · next ${next}` : said;
}

// ---- Editions ----

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (ms) => { const d = new Date(ms); return `${d.getUTCDate()} ${MONTH[d.getUTCMonth()]}`; };
/** "Mon 28 Dec", "Week 52 · 21 Dec to 27 Dec"; with its year when that isn't `year`. */
export function editionLabel(key, year = new Date().getFullYear()) {
  const week = /^(\d{4})-W(\d{2})$/.exec(key), other = Number(key.slice(0, 4)) !== year ? ` ${key.slice(0, 4)}` : "";
  if (week) {
    // ISO: week 1 is the one with 4 January in it, and weeks start on Monday.
    const jan4 = Date.UTC(Number(week[1]), 0, 4), monday = jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * DAY + (Number(week[2]) - 1) * 7 * DAY;
    return `Week ${Number(week[2])}${other} · ${day(monday)} to ${day(monday + 6 * DAY)}`;
  }
  const ms = Date.parse(`${key}T00:00:00Z`);
  return Number.isFinite(ms) ? `${WEEKDAY[new Date(ms).getUTCDay()]} ${day(ms)}${other}` : key;
}

export const fileUrl = (path) => `file://${str(path).split("/").map(encodeURIComponent).join("/")}`;
/** The edition a page's address is, whatever its scope; null for any other page. */
export function editionAt(editions, url) {
  const clean = str(url).replace(/[?#].*$/, "");
  return Object.values(editions).flat().find((e) => e.html && fileUrl(e.html) === clean) ?? null;
}
/** Markdown without its front matter. */
export const pressText = (text) => str(text).replace(/^---\n[\s\S]*?\n---\n/, "");
