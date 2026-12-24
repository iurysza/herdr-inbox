// An agent with the sub-agents it started, one reading for Inbox cards, the agents list, tabs and pane headers:
// one stuck anywhere in it needs the person; then its own unread reply; an agent waiting on working sub-agents
// is still at work.

// A turn that failed needs the person as a question does. Programs report it as `error`; agents() has no such
// word, so it's read from the terminal's own (terminals()).
export const ownStatus = (word, address, all) => (byParent(all).at.get(address)?.status === "error" ? "blocked" : word);

// What `proj crew` labels a terminal with. Background crew (scheduled, or quiet) stays folded away; quiet crew is also hushed:
// only needing the person passes it.
export function crewLabels(term) {
  const labels = term?.labels ?? {}, text = (key) => (typeof labels[key] === "string" ? labels[key].trim() : "");
  const isCrew = labels["project.role"] === "crew";
  const crewTrigger = isCrew ? text("project.crew.trigger") : "", crewQuiet = isCrew && text("project.crew.quiet") === "true";
  return {
    isCrew, crewId: isCrew ? text("project.crew") : "", crewTarget: isCrew ? text("project.crew.target") : "", crewTrigger, crewQuiet,
    crewRun: isCrew ? text("project.crew.run") : "", parentTask: isCrew ? text("parent.task") : "",
    crewBackground: crewQuiet || crewTrigger === "schedule",
  };
}

const machineAt = (address) => (address.includes("/") ? address.split("/")[0] : "");

// Crew hangs from its project, whoever started it: a specialist from the live worker it follows (its task, else its card), the
// rest from the project's live Lead. With neither, or where that would make a loop, it stays where Herdr has it.
function crewParents(all) {
  const crew = all.filter((k) => k.state === "live" && crewLabels(k).isCrew);
  const up = new Map();
  if (!crew.length) return up;
  const mates = all.filter((k) => k.state === "live" && k.labels?.project && ["lead", "worker"].includes(k.labels["project.role"]));
  const raw = new Map(all.map((k) => [k.address, k.parent]));
  const parent = (address) => up.get(address) ?? raw.get(address);
  const under = (address, top) => {
    for (const seen = new Set(); address && !seen.has(address); address = parent(address)) {
      if (address === top) return true;
      seen.add(address);
    }
    return false;
  };
  for (const k of crew) {
    const slug = k.labels.project, { parentTask, crewBackground } = crewLabels(k), here = machineAt(k.address);
    // A slug can be live on two machines, and an old Lead beside the one replacing it.
    const near = mates.filter((m) => m.labels.project === slug && !under(m.address, k.address))
      .sort((x, y) => Number(machineAt(y.address) === here) - Number(machineAt(x.address) === here) || (y.created_ms ?? 0) - (x.created_ms ?? 0));
    const workers = crewBackground ? [] : near.filter((m) => m.labels["project.role"] === "worker");
    const to = (parentTask && workers.find((m) => m.labels["task.id"] === parentTask))
      || (k.labels.card && workers.find((m) => m.labels.card === k.labels.card))
      || near.find((m) => m.labels["project.role"] === "lead");
    if (to) up.set(k.address, to.address);
  }
  return up;
}

// Each list terminals() gave, indexed once, as a render asks about many agents: its live terminals by parent, and every one
// by address.
const indexes = new WeakMap();
function byParent(all) {
  let ix = indexes.get(all);
  if (!ix) {
    ix = { kids: new Map(), at: new Map(), up: crewParents(all) };
    for (const k of all) {
      if (!ix.at.has(k.address)) ix.at.set(k.address, k);
      if (k.state !== "live") continue;
      const parent = ix.up.get(k.address) ?? k.parent, list = ix.kids.get(parent);
      if (list) list.push(k); else ix.kids.set(parent, [k]);
    }
    indexes.set(all, ix);
  }
  return ix;
}

export const terminalByAddress = (all) => byParent(all).at;

// What a terminal hangs from in the tree: Herdr's parent, but for crew (crewParents).
export const parentOf = (all, address) => byParent(all).up.get(address) ?? byParent(all).at.get(address)?.parent ?? null;

// A sub-agent's own word, error kept apart from blocked (subAgents puts them together). agents()'s done is unread
// only; a sub-agent without a pane isn't in it, and Herdr's seen label says whether its last turn was read.
export const kidStatus = (k, listed) => {
  if (k.status === "error") return "error";
  const s = listed.get(k.address) ?? k.status;
  return s === "done" && !listed.has(k.address) && Number(k.labels?.["herdr.seen"]) >= k.turn ? "idle" : s;
};

// An agent, as agents() has them: its program reports a status, or the program table says it's one (before its first
// report). A shell an agent started to run a command (`hc run --bg`) is a child terminal, not a sub-agent.
const isAgent = (k) => k.status != null || Boolean(k.program?.agent);

// The live sub-agents a level under `addr`: a shell between isn't one, and what it started stands where it would have.
// `seen` stops a loop in the parents.
export function agentKids(all, addr, seen = new Set()) {
  return (byParent(all).kids.get(addr) ?? []).filter((k) => !seen.has(k.address))
    .flatMap((k) => isAgent(k) ? [k] : (seen.add(k.address), agentKids(all, k.address, seen)));
}

// Live sub-agents of `addr`, all the way down, depth first: each with its depth (0 a level under) and the tree's
// guides in front of it (├ └ for itself, │ or "" for each level above). `quiet`: it is, or is under, quiet crew. `skip` leaves
// one out with all under it; `more`: something else follows the last.
/**
 * @param {any[]} all
 * @param {string} addr
 * @param {{ lead?: string[], skip?: (k: any) => boolean, more?: boolean }} [o]
 */
export function kidTree(all, addr, { lead = [], skip = () => false, more = false } = {}) {
  const seen = new Set();
  const walk = (at, guides, hushed, follows) => {
    if (seen.has(at)) return [];
    seen.add(at);
    const kids = agentKids(all, at, seen).filter((k) => !skip(k));
    return kids.flatMap((k, i) => {
      const last = i === kids.length - 1 && !follows, quiet = hushed || crewLabels(k).crewQuiet;
      return [{ k, depth: guides.length, lines: [...guides, last ? "└" : "├"], quiet }, ...walk(k.address, [...guides, last ? "" : "│"], quiet, false)];
    });
  };
  return walk(addr, lead, false, more);
}

export const descendants = (all, addr) => kidTree(all, addr).map((r) => r.k);

// Its own word with what's under it: needing the person first, then its own done, then busy or waiting on
// sub-agents it will hear back from, else its own. No word of its own: no agent, whatever it started.
export function treeStatus(own, kids) {
  if (own == null) return own;
  if (own === "blocked" || kids.includes("blocked")) return "blocked";
  return own !== "done" && kids.includes("working") ? "working" : own;
}

// A settled agent stays settled until new work: busy now, or a turn ended since. Label removal can still be in flight,
// or the Inbox not started, so the label alone isn't enough. `k` is its terminal.
export function stillSettled(k, word, kids) {
  const label = k?.labels?.settled;
  if (!label) return false;
  const busy = (s) => s === "working" || s === "blocked";
  return !busy(word) && !kids.some(busy) && (k.turn ?? 0) <= Number(label.split(":")[1]);
}

// Settled or snoozed (until it wakes) isn't news in either sidebar.
export function notNews(k, word, kids) {
  return stillSettled(k, word, kids) || Number(k?.labels?.snoozed) > Date.now();
}

// Snapshot once per render, like namer(): what's under each address, as words to put together (treeStatus).
export function subAgents(agentList, all) {
  const listed = new Map(agentList.map((a) => [a.address, a.status]));
  // A failed turn needs the person as a question does. Quiet crew says nothing else, whatever it's doing.
  return (addr) => kidTree(all, addr).map(({ k, quiet }) => {
    const s = kidStatus(k, listed);
    return s === "error" || s === "blocked" ? "blocked" : quiet ? "idle" : s;
  });
}

// Every live crew terminal with whether it's at work, itself or through what it started.
export function crewRuns(runs, all) {
  const listed = new Map(runs.map((a) => [a.address, a.status])), under = subAgents(runs, all);
  return all.filter((k) => k.state === "live" && crewLabels(k).isCrew)
    .map((k) => ({ k, ...crewLabels(k), running: treeStatus(kidStatus(k, listed) ?? "idle", under(k.address)) === "working" }));
}

// Every live crew terminal as agents() has its agents. One with no pane isn't in agents(): it stands in the space of the agent
// it hangs from, else in one of its project's own; `peek` says it only opens as a peek.
export function crewAgents(runs, all) {
  const byAgent = new Map(runs.map((a) => [a.address, a])), listed = new Map(runs.map((a) => [a.address, a.status]));
  return crewRuns(runs, all).map(({ k }) => {
    if (byAgent.has(k.address)) return byAgent.get(k.address);
    const seen = new Set();
    let up = parentOf(all, k.address);
    while (up && !byAgent.has(up) && !seen.has(up)) { seen.add(up); up = parentOf(all, up); }
    const near = byAgent.get(up);
    return { address: k.address, status: kidStatus(k, listed) ?? "idle", title: k.title ?? "", program: k.program ?? null, cwd: k.cwd ?? null,
      space: near?.space ?? `crew:${k.labels?.project ?? ""}`, space_name: near?.space_name ?? String(k.labels?.project ?? ""), tab: null, pane: null, focused: false, seq: 0, peek: true };
  });
}
