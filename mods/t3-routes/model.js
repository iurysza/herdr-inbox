// The Routes page's pure parts: `local-web-gateway routes --json` read into cards, what a filter keeps, the CLI's argv per
// action, and the openers. No herdr import, so check-model.cjs runs it in plain Node.

export const GATEWAY = "local-web-gateway";
export const STATUSES = ["exposed", "local", "down", "external"];
export const FILTERS = [["space", "This space"], ["all", "All"], ["hidden", "Hidden"]];

const str = (v) => typeof v === "string" ? v.trim() : "";
const port = (v) => Number.isInteger(v) && v > 0 && v < 65536 ? v : null;
const ADDRESS = /^t[0-9a-z]{1,6}$/i;

// A raw hc address (`t28c`) is never a name: an alias that is one, or is empty, gives way to the space, then to nothing.
export function agentName(row) {
  const alias = str(row?.agentAlias);
  if (alias && !ADDRESS.test(alias)) return alias;
  return str(row?.spaceName) || null;
}

/**
 * A terminal a gateway named, as this computer's hc addresses it: a gateway on `machine` (null: here) prints its own bare ids, so
 * its `t1` is `machine/t1`, never this computer's `t1`. Null for none; "" for one that can't be placed, such as a third machine's.
 */
export function agentAt(address, machine = null) {
  const a = str(address), i = a.indexOf("/"), on = i < 0 ? null : a.slice(0, i), id = a.slice(i + 1);
  if (!a) return null;
  if (on === "" || !/^t[0-9a-z]+$/i.test(id)) return "";
  if (!machine) return a;
  return on === null || on === machine ? `${machine}/${id}` : "";
}

/** One card from one CLI row, read on `machine` (null: here); null for a row without a key or a link. */
export function normalizeRoute(row, machine = null) {
  const key = str(row?.key);
  const local = str(row?.localUrl), tailnet = str(row?.tailnetUrl);
  if (!key || (!local && !tailnet)) return null;
  const status = STATUSES.includes(row.status) ? row.status : "local";
  const p = port(row.port) ?? port(row.upstreamPort);
  return {
    key, machine, status, port: p, upstreamPort: port(row.upstreamPort) ?? p,
    title: str(row.title) || (p ? `Port ${p}` : key),
    localUrl: local || null, tailnetUrl: tailnet || null,
    owner: str(row.owner) || "local", slug: str(row.slug) || null,
    pid: Number.isInteger(row.pid) && row.pid > 1 ? row.pid : null, process: str(row.process) || null,
    cwd: str(row.cwd) || null, branch: str(row.git?.branch) || null, dirty: Boolean(row.git?.dirty),
    agentAddress: agentAt(row.agentAddress, machine), agent: agentName(row),
    inSpace: Boolean(row.inSpace), spaceName: str(row.spaceName) || null,
    hidden: Boolean(row.hidden), pinned: Boolean(row.pinned),
    canExpose: Boolean(row.canExpose), canStop: Boolean(row.canStop), canKill: Boolean(row.canKill),
    canAnnotate: Boolean(row.canAnnotate) && Boolean(local || tailnet),
  };
}

const RANK = { exposed: 0, local: 1, down: 2, external: 3 };

/** The document `{ ok, machine, routes: [] }`, or a bare array, as cards: pinned first, then live before down, then port. */
export function normalizeRoutes(raw, machine = null) {
  const rows = Array.isArray(raw) ? raw : Array.isArray(raw?.routes) ? raw.routes : [];
  const seen = new Map();
  const out = [];
  for (const r of rows) {
    const n = normalizeRoute(r, machine);
    if (!n) continue;
    const kept = seen.get(n.key);
    if (!kept) { seen.set(n.key, n); out.push(n); }
    // Two processes under one key: which one a Kill would mean can't be told.
    else if (n.pid && n.pid !== kept.pid) kept.canKill = false;
  }
  return out.sort((a, b) => Number(b.pinned) - Number(a.pinned) || RANK[a.status] - RANK[b.status] || (a.port ?? 0) - (b.port ?? 0) || a.key.localeCompare(b.key));
}

/** Header facts from the same document. */
export function normalizeMeta(raw) {
  return { machine: str(raw?.machine) || null, dashboardUrl: str(raw?.dashboardUrl) || null, tailnetDns: str(raw?.tailnetDns) || null };
}

/** The cards a filter keeps: `space` the space's and pinned, `all` every one not hidden, `hidden` only hidden; `q` across title, port, agent and link. */
export function filterRoutes(routes, filter = "space", q = "") {
  const needle = str(q).toLowerCase();
  return routes.filter((r) => {
    if (filter === "hidden" ? !r.hidden : r.hidden) return false;
    if (filter === "space" && !r.inSpace && !r.pinned) return false;
    if (!needle) return true;
    return [r.title, String(r.port ?? ""), r.agent, r.localUrl, r.tailnetUrl, r.process].some((v) => v && v.toLowerCase().includes(needle));
  });
}

/** @type {[string, string, (r: any) => boolean][]} */
const SECTIONS = [["pinned", "Pinned", (r) => r.pinned], ["exposed", "Exposed", (r) => r.status === "exposed" || r.status === "external"],
  ["local", "Local", (r) => r.status === "local"], ["down", "Down", () => true]];
/** The list's sections as drawn, each card in the first that takes it, the empty ones left out. */
export function sections(routes) {
  const left = new Set(routes);
  return SECTIONS.map(([key, title, takes]) => ({ key, title, routes: routes.filter((r) => left.has(r) && takes(r) && left.delete(r)) })).filter((s) => s.routes.length);
}

/** The line under a card's name: `state`, what neither its section nor its switch says, then its port and whose it is. */
export function about(r) {
  const state = r.status === "external" ? "Exposed by another tool" : r.pinned && r.status === "down" ? "Down" : "";
  return { state, text: [r.port ? `:${r.port}` : "", r.agent || r.process || ""].filter(Boolean).join(" · ") || (state ? "" : bareUrl(shareUrl(r))) };
}

export const counts = (routes) => ({
  space: routes.filter((r) => !r.hidden && (r.inSpace || r.pinned)).length,
  all: routes.filter((r) => !r.hidden).length,
  hidden: routes.filter((r) => r.hidden).length,
});

/** The link a card opens and shares: its Tailnet link when it has one, else the local one. */
export const shareUrl = (r) => r?.tailnetUrl || r?.localUrl || "";
/** The link Preview and Annotate load: the local one is faster and needs no Tailnet, but another machine's isn't this Mac's. */
export const viewUrl = (r) => (r?.machine ? "" : r?.localUrl) || r?.tailnetUrl || "";
/** Whether a card's page can be opened here: it's up, and has a link this Mac reaches. */
export const canOpen = (r) => Boolean(r) && r.status !== "down" && Boolean(viewUrl(r));

/** `local-web-gateway routes` for the space: its name and folders decide which routes are "in" it. */
export function listArgs({ spaceName = "", folders = [] } = {}) {
  const args = ["routes", "--json"];
  if (str(spaceName)) args.push("--space", str(spaceName));
  const fs = folders.map(str).filter(Boolean);
  if (fs.length) args.push("--space-folders", [...new Set(fs)].join(","));
  return args;
}

/** argv for a card action, or null when the card can't take it. */
export function actionArgs(action, r, { spaceName = "", title = "" } = {}) {
  if (!r) return null;
  switch (action) {
    case "expose": return r.port ? ["route", "expose", "--port", String(r.upstreamPort ?? r.port), "--name", str(title) || r.title, "--json"] : null;
    case "stop": return r.canStop && r.port ? ["route", "stop", "--port", String(r.port), "--json"] : null;
    case "restore": return r.slug ? ["route", "restore", "--slug", r.slug, "--json"] : null;
    case "kill": return r.canKill && r.pid ? ["route", "kill", "--port", String(r.upstreamPort ?? r.port), "--pid", String(r.pid), "--json"] : null;
    case "hide": case "unhide": return ["route", action, "--key", r.key, "--json"];
    case "pin": case "unpin": return str(spaceName) ? ["route", action, "--key", r.key, "--space", str(spaceName), "--json"] : null;
    default: return null;
  }
}

/** Whether `now` is still the process a Kill was asked about: the same card, machine, port and pid, and still one that may be killed. */
export const sameProcess = (asked, now) => Boolean(asked?.pid && now?.canKill)
  && ["machine", "key", "upstreamPort", "pid", "process"].every((k) => asked[k] === now[k]);

// Each action's way back, for Undo: hide/unhide and pin/unpin turn round; stop comes back with restore.
const UNDO = { hide: "unhide", unhide: "hide", pin: "unpin", unpin: "pin", stop: "restore", expose: "stop" };

/** The action that takes a finished one back, from what the gateway answered; null when nothing does: a temporary route is released
 *  rather than archived, and an Expose that found it shared already changed nothing. */
export function undoAction(action, doc) {
  if (action === "stop" && doc?.archived === false) return null;
  if (action === "expose" && doc?.already) return null;
  return UNDO[action] ?? null;
}

/** What the Expose switch does to a card: stop an exposed one it may stop, expose a local one; null when it's locked. */
export function switchAction(r) {
  if (!r || r.status === "external" || r.status === "down") return null;
  if (r.status === "exposed") return r.canStop ? "stop" : null;
  return r.canExpose && r.port ? "expose" : null;
}

/** The card Undo acts on: a stop's result names the slug restore needs, an expose's the port stop needs. */
export function undoRoute(action, r, doc) {
  if (action === "stop") return { ...r, slug: str(doc?.slug) || r.slug };
  if (action === "expose") return { ...r, canStop: true, port: port(doc?.port) ?? r.port };
  return r;
}

const DONE = { expose: "Exposed", stop: "Stopped", restore: "Restored", hide: "Hidden", unhide: "Shown", pin: "Pinned", unpin: "Unpinned", kill: "Killed" };
/** The Undo notice's words for a finished action. */
export const doneLabel = (action, r) => `${DONE[action] ?? "Done"} ${r?.title ?? ""}`.trim();

/** The focused terminal's record: by address, else by an id only one has (another machine's may have the same). */
export function frontTerminal(id, list) {
  if (!id) return null;
  const same = list.filter((k) => k.id === id);
  return list.find((k) => k.address === id) ?? (same.length === 1 ? same[0] : null);
}

/** Where Annotate's feedback goes: the route's agent, else the terminal in front; null when neither, or when the route's can't be placed. */
export function feedbackTarget(r, front) {
  if (r?.agentAddress === "") return null;
  if (r?.agentAddress) return { address: r.agentAddress, name: r.agent || "its agent" };
  if (front?.address) return { address: front.address, name: front.name || "the focused agent" };
  return null;
}

/** An exec result's JSON document, or null. */
export function parseJson(res) {
  const out = String(res?.stdout ?? "").trim();
  if (!out) return null;
  try { return JSON.parse(out); } catch { return null; }
}

/** What went wrong, in one line: the CLI's own error, else stderr's last line, else its exit. */
export function cliError(res) {
  const doc = parseJson(res);
  if (doc && doc.ok === false && str(doc.error)) return str(doc.error);
  const err = String(res?.stderr ?? "").trim().split("\n").filter(Boolean).pop();
  if (/Unknown command: routes|unknown command: routes/i.test(String(res?.stderr ?? "") + String(res?.stdout ?? ""))) return "This local-web-gateway has no routes command yet. Apply agents2 to update it.";
  if (/ENOENT|not found/i.test(err ?? "")) return "local-web-gateway isn't installed.";
  return err || `local-web-gateway exited with ${res?.code ?? "an error"}.`;
}

/**
 * What to say of a Kill that isn't known to have worked, or null when the gateway says that very process ended. It asks the process to
 * quit and waits a little, so `ok` alone isn't an end; and with no clear answer (a timeout, a lost link) it may have been asked or not.
 * @returns {{ title: string, body: string, level: "error" | "warning" } | null}
 */
export function killProblem(r, res) {
  const doc = parseJson(res);
  if (doc?.ok === false) return { title: `Couldn't kill ${r.title}`, body: cliError(res), level: "error" };
  const answered = res?.code === 0 && doc?.ok === true && doc.pid === r.pid;
  if (answered && doc.killed === true) return null;
  if (answered && doc.killed === false) return { title: `${r.title} is still running`, body: `Process ${r.pid} was asked to quit but hasn't yet. Check the list before you kill it again.`, level: "warning" };
  return { title: `Couldn't confirm that ${r.title} was killed`, body: `${res?.code === 0 ? "" : `${cliError(res)} `}Process ${r.pid} may still be running. Check the list before you try again.`, level: "warning" };
}

/** Openers tried in turn for a link: Zen, then the default browser. */
/** @returns {[string, string[]][]} */
export const urlOpeners = (url) => [["open", ["-b", "app.zen-browser.zen", url]], ["open", [url]]];

/** "3m", "2h", "5d" since `ms`. */
export function ago(ms, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

/** A link without its scheme and trailing slash, as cards print it. */
export const bareUrl = (url) => str(url).replace(/^https?:\/\//, "").replace(/\/$/, "");

/** Folders the space's terminals work in, for `--space-folders`. */
export function spaceFolders(space, panes = []) {
  if (!space) return [];
  const tabs = new Set((space.tabs ?? []).map((t) => t.id));
  return [space.folder, ...panes.filter((p) => tabs.has(p.tab)).map((p) => p.cwd)].map(str).filter(Boolean);
}
