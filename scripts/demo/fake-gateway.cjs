// A stand-in `local-web-gateway` for control-room.sh: made-up ports for the Ports page, whose actions change only its state file.
// GATEWAY_MODE's file holds: full | offline (every read fails) | empty | slow | stuck (a kill answers that it's still running).
const fs = require("node:fs");

const { GATEWAY_STATE: file, GATEWAY_MODE: modeFile } = process.env;
const mode = (() => { try { return fs.readFileSync(modeFile, "utf8").trim(); } catch { return "full"; } })();
const args = process.argv.slice(2), flag = (name) => { const i = args.indexOf(`--${name}`); return i < 0 ? "" : args[i + 1]; };
const HOST = "demo-mac.tail1234.ts.net";
const row = (port, title, status, o = {}) => ({ key: `port:${port}`, port, upstreamPort: port, title, status, process: "node", pid: 40000 + port, agentAlias: null, spaceName: null,
  slug: `${port}-demo`, localUrl: `http://127.0.0.1:${port}/`, tailnetUrl: ["exposed", "external", "down"].includes(status) ? `https://${HOST}:${port}/` : null,
  inSpace: false, hidden: false, pinned: false, canExpose: status === "local", canStop: status === "exposed" || status === "down", canKill: status === "local" || status === "exposed", canAnnotate: status !== "down", ...o });
const SEED = [
  row(4317, "Beacon web preview", "exposed", { agentAlias: "Beacon Lead", inSpace: true }),
  row(5173, "Sync queue inspector", "local", { agentAlias: "Offline sync queue", inSpace: true, process: "vite" }),
  row(6006, "Component storybook with every screen in both themes and three text sizes", "local", { spaceName: "Beacon Mobile", inSpace: true }),
  row(9090, "Load test dashboard", "down", { inSpace: true, pid: null, process: null }),
  row(3000, "Design tokens", "local", { pinned: true, spaceName: "Design system" }),
  row(8080, "API docs", "exposed", { process: "Python" }),
  row(61726, "Inbox", "external", { key: "tailnet:61726", pid: null, process: null, localUrl: null }),
  row(8384, "HTTP :8384", "local", { process: "syncthing" }),
  row(5600, "ActivityWatch", "local", { process: "aw-server" }),
  row(4188, "Old homepage", "down", { pid: null, process: null }),
  row(9101, "HTTP :9101", "local", { hidden: true }),
];
const rows = (() => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return SEED; } })();
const say = (doc, code = 0) => { process.stdout.write(`${JSON.stringify(doc)}\n`); process.exitCode = code; };

function main() {
  if (mode === "offline") return say({ ok: false, error: "the gateway didn't answer" }, 1);
  if (args[0] === "routes") return say({ ok: true, machine: "demo-mac", tailnetDns: HOST, dashboardUrl: `https://${HOST}/apps`, routes: mode === "empty" ? [] : rows });
  if (args[0] !== "route") return say({ ok: false, error: `Unknown command: ${args[0]}` }, 1);
  const verb = args[1], r = rows.find((x) => x.key === flag("key") || (flag("port") && String(x.port) === flag("port")) || (flag("slug") && x.slug === flag("slug")));
  if (!r) return say({ ok: false, error: "no such route" }, 1);
  const set = (o) => Object.assign(r, o);
  if (verb === "expose" || verb === "restore") set({ status: "exposed", canStop: true, canExpose: false, tailnetUrl: `https://${HOST}:${r.port}/` });
  else if (verb === "stop") set({ status: "local", canStop: false, canExpose: true, tailnetUrl: null });
  else if (verb === "hide" || verb === "unhide") set({ hidden: verb === "hide" });
  else if (verb === "pin" || verb === "unpin") set({ pinned: verb === "pin" });
  else if (verb === "kill" && mode !== "stuck") rows.splice(rows.indexOf(r), 1);
  fs.writeFileSync(file, JSON.stringify(rows));
  say({ ok: true, port: r.port, slug: r.slug, pid: r.pid, ...(verb === "kill" ? { killed: mode !== "stuck" } : {}) });
}
setTimeout(main, mode === "slow" ? 4000 : 0);
