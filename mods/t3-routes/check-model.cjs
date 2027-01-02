// The Routes page's seam with local-web-gateway (model.js): what it reads from `routes --json`, what each filter keeps, the argv
// each action runs and its Undo, where Annotate's notes go; and the QR code (qr.js) against qrencode's for the same link.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const load = (file, names) => {
  const context = vm.createContext({ Number, String, Array, Object, Math, JSON, RegExp, Boolean, Set, Map, Date, encodeURIComponent, unescape, Uint8Array });
  const src = fs.readFileSync(path.join(__dirname, file), "utf8").replace(/^export /gm, "");
  vm.runInContext(src + `\nglobalThis.m = { ${names.join(", ")} };`, context);
  return context.m;
};
const m = load("model.js", ["agentName", "normalizeRoute", "normalizeRoutes", "normalizeMeta", "filterRoutes", "counts", "shareUrl", "viewUrl", "listArgs",
  "actionArgs", "switchAction", "undoRoute", "doneLabel", "parseJson", "cliError", "urlOpeners", "bareUrl", "spaceFolders", "sections", "about", "feedbackTarget", "agentAt", "frontTerminal", "canOpen", "undoAction"]);
const q = load("qr.js", ["qrVersion", "qrMatrix", "qrRuns"]);
const plain = (x) => JSON.parse(JSON.stringify(x));
const eq = (a, b, ...msg) => assert.deepEqual(plain(a), plain(b), ...msg);

// A `local-web-gateway routes --json` document as routes-cli.mjs prints it (trimmed).
const row = (o) => ({ key: `port:${o.port}`, port: o.port, upstreamPort: o.port, status: "local", title: "", localUrl: `http://127.0.0.1:${o.port}`, tailnetUrl: null,
  owner: "local", canExpose: true, canStop: false, canKill: true, canAnnotate: true, pid: 4000 + o.port % 1000, process: "node", inSpace: false, hidden: false, pinned: false, ...o });
const doc = {
  ok: true, machine: "laptop-home-mac", tailnetDns: "laptop-home-mac.taila5dafe.ts.net", dashboardUrl: "https://laptop-home-mac.taila5dafe.ts.net/apps",
  routes: [
    row({ port: 4317, title: "feed-pt review", agentAlias: "Feed PT · Lead", agentAddress: "t29a", inSpace: true }),
    row({ port: 8855, title: "Camera Studio", status: "exposed", slug: "73-camera-studio", tailnetUrl: "https://laptop-home-mac.taila5dafe.ts.net:8855/", canStop: true, agentAlias: "t28c", spaceName: "Content Studio", inSpace: true }),
    row({ port: 9998, title: "Visual Artifacts", status: "down", canExpose: false, canKill: false, pid: null }),
    row({ port: 8384, title: "Syncthing", hidden: true }),
    row({ port: 5600, title: "ActivityWatch", pinned: true }),
    { key: "tailnet:61726", status: "external", title: "Plannotator Inbox", tailnetUrl: "https://laptop-home-mac.taila5dafe.ts.net:61726/", upstreamPort: 51336 },
    { key: "", localUrl: "http://127.0.0.1:1" },
    { key: "port:4317", localUrl: "http://127.0.0.1:4317", title: "duplicate" },
  ],
};

// Cards: bad and repeated rows drop; pinned first, then exposed, local, down, external, then by port.
const routes = m.normalizeRoutes(doc);
eq(routes.map((r) => r.key), ["port:5600", "port:8855", "port:4317", "port:8384", "port:9998", "tailnet:61726"]);
eq(m.normalizeRoutes(doc.routes).length, 6, "a bare array reads the same");
eq(m.normalizeRoutes({ ok: false }), []);
eq(m.normalizeMeta(doc), { machine: "laptop-home-mac", dashboardUrl: doc.dashboardUrl, tailnetDns: doc.tailnetDns });
const cam = routes.find((r) => r.port === 8855), feed = routes.find((r) => r.port === 4317), ext = routes.find((r) => r.status === "external");
const down = routes.find((r) => r.status === "down"), sync = routes.find((r) => r.hidden);
eq(ext.port, 51336, "an external mapping's port is its upstream");
eq(m.normalizeRoute({ key: "port:1", localUrl: "http://x", status: "weird" }).status, "local");
eq(m.normalizeRoute({ key: "port:1", localUrl: "http://x", port: 70000 }).port, null);

// Names: a raw hc address never shows; it gives way to the space, then to nothing.
eq(feed.agent, "Feed PT · Lead");
eq(cam.agent, "Content Studio");
eq(m.agentName({ agentAlias: "t29q" }), null);
eq(m.agentName({ agentAlias: "  " , spaceName: "Agent Infra" }), "Agent Infra");

// Filters and their counts; hidden routes only under Hidden; search across title, port, agent and link.
eq(m.filterRoutes(routes, "space").map((r) => r.port), [5600, 8855, 4317], "the space's routes and the pinned one");
eq(m.filterRoutes(routes, "all").length, 5);
eq(m.filterRoutes(routes, "hidden").map((r) => r.port), [8384]);
eq(m.filterRoutes(routes, "all", "8855").map((r) => r.title), ["Camera Studio"]);
eq(m.filterRoutes(routes, "all", "feed pt").map((r) => r.port), [4317]);
eq(m.counts(routes), { space: 3, all: 5, hidden: 1 });

// Sections: each route once, in the first that takes it; an empty one isn't drawn.
const grouped = (list) => m.sections(list).map((s) => [s.title, ...s.routes.map((r) => r.port)]);
eq(grouped(m.filterRoutes(routes, "all")), [["Pinned", 5600], ["Exposed", 8855, 51336], ["Local", 4317], ["Down", 9998]]);
eq(grouped([{ ...down, pinned: true }]), [["Pinned", 9998]], "pinned wins over its state");
eq(grouped([]), []);

// The line under a name says a state only where the section and the switch don't.
eq(m.about(cam), { state: "", text: ":8855 · Content Studio" });
eq(m.about(ext), { state: "Exposed by another tool", text: ":51336" });
eq(m.about(down).state, "");
eq(m.about({ ...down, pinned: true }).state, "Down");
eq(m.about(m.normalizeRoute({ key: "k", localUrl: "http://x.test/" })), { state: "", text: "x.test" }, "never an empty line");

// Links: share the Tailnet one, load the local one.
eq(m.shareUrl(cam), cam.tailnetUrl);
eq(m.viewUrl(cam), "http://127.0.0.1:8855");
eq(m.shareUrl(feed), "http://127.0.0.1:4317");
eq(m.viewUrl(ext), ext.tailnetUrl);
eq(m.bareUrl(cam.tailnetUrl), "laptop-home-mac.taila5dafe.ts.net:8855");

// The list's argv: the space's name and its distinct folders.
eq(m.listArgs(), ["routes", "--json"]);
eq(m.listArgs({ spaceName: "Feed PT", folders: ["/a", "", "/b", "/a"] }), ["routes", "--json", "--space", "Feed PT", "--space-folders", "/a,/b"]);
eq(m.spaceFolders({ folder: "/w", tabs: [{ id: 1 }] }, [{ tab: 1, cwd: "/w/x" }, { tab: 2, cwd: "/other" }]), ["/w", "/w/x"]);

// Each action's argv, or null when the card can't take it.
eq(m.actionArgs("expose", feed), ["route", "expose", "--port", "4317", "--name", "feed-pt review", "--json"]);
eq(m.actionArgs("stop", cam), ["route", "stop", "--port", "8855", "--json"]);
eq(m.actionArgs("stop", feed), null, "a local route has nothing to stop");
eq(m.actionArgs("restore", cam), ["route", "restore", "--slug", "73-camera-studio", "--json"]);
eq(m.actionArgs("kill", feed), ["route", "kill", "--port", "4317", "--pid", "4317", "--json"]);
eq(m.actionArgs("kill", down), null);
eq(m.actionArgs("hide", sync), ["route", "hide", "--key", "port:8384", "--json"]);
eq(m.actionArgs("pin", feed, { spaceName: "Feed PT" }), ["route", "pin", "--key", "port:4317", "--space", "Feed PT", "--json"]);
eq(m.actionArgs("pin", feed), null, "pinning needs a space");
eq(m.actionArgs("nope", feed), null);

// The Expose switch: on stops, off exposes; external and down routes are locked.
eq([cam, feed, ext, down].map(m.switchAction), ["stop", "expose", null, null]);
eq(m.switchAction({ ...cam, canStop: false }), null);

// Undo turns each reversible action round, with what the result told us.
eq(["stop", "expose", "hide", "pin", "kill"].map((a) => m.undoAction(a, { ok: true })), ["restore", "stop", "unhide", "unpin", null]);
eq(m.undoAction("stop", { ok: true, archived: true }), "restore");
eq(m.undoAction("stop", { ok: true, slug: "temp-4317", archived: false, released: true }), null, "a temporary route leaves nothing to restore");
eq(m.undoAction("expose", { ok: true, already: true }), null, "it was shared before the press");
eq(m.actionArgs("restore", m.undoRoute("stop", { ...cam, slug: null }, { ok: true, slug: "74-camera" })), ["route", "restore", "--slug", "74-camera", "--json"]);
eq(m.actionArgs("stop", m.undoRoute("expose", feed, { ok: true, port: 4317, slug: "75-feed" })), ["route", "stop", "--port", "4317", "--json"]);
eq(m.doneLabel("stop", cam), "Stopped Camera Studio");

// Annotate's notes: the route's agent, else the terminal in front, else nobody.
eq(m.feedbackTarget(feed, { address: "t30", name: "Other" }), { address: "t29a", name: "Feed PT · Lead" });
eq(m.feedbackTarget(sync, { address: "t30", name: "Agent Infra" }), { address: "t30", name: "Agent Infra" });
eq(m.feedbackTarget(sync, null), null);

// The machine a list came from is part of its agents' addresses: a bare id is that machine's own.
eq([["t1", null], ["box/t1", null], ["t1", "box"], ["box/t1", "box"], ["", "box"], [undefined, null]].map((a) => m.agentAt(...a)), ["t1", "box/t1", "box/t1", "box/t1", null, null]);
eq([["mini/t1", "box"], ["/t1", null], ["a/b/t1", null], ["box/", "box"], ["--force", null], ["t1 t2", null]].map((a) => m.agentAt(...a)), ["", "", "", "", "", ""], "can't be placed");
eq(m.feedbackTarget(m.normalizeRoute({ key: "k", localUrl: "http://x", agentAddress: "mini/t1" }, "box"), { address: "t30" }), null, "never the terminal in front instead");
eq(m.frontTerminal("t1", [{ address: "box/t1", id: "t1" }, { address: "t1", id: "t1" }]).address, "t1", "by address first");
eq(m.frontTerminal("x", [{ address: "box/t1", id: "x" }, { address: "t2", id: "x" }]), null, "an id two have is neither's");
eq(m.frontTerminal("x", [{ address: "box/t1", id: "x" }]).address, "box/t1");
eq(m.frontTerminal(null, [{ address: "t1" }]), null);

// CLI errors in one line; the missing verb names the fix.
eq(m.parseJson({ stdout: "nope" }), null);
eq(m.cliError({ code: 1, stdout: '{"ok":false,"error":"port 4317 is not listening"}' }), "port 4317 is not listening");
eq(m.cliError({ code: 1, stderr: "Unknown command: routes\nUsage: ..." }), "This local-web-gateway has no routes command yet. Apply agents2 to update it.");
eq(m.cliError({ code: -1, stderr: "Error: spawn local-web-gateway ENOENT" }), "local-web-gateway isn't installed.");
eq(m.cliError({ code: 3, stderr: "" }), "local-web-gateway exited with 3.");
eq(m.urlOpeners("https://x"), [["open", ["-b", "app.zen-browser.zen", "https://x"]], ["open", ["https://x"]]]);

// QR: byte mode, level M, module for module `qrencode -8 -l M -m 0` given its mask (2); the auto pick may differ, and any mask scans.
const GOLDEN = ["111111100011010011111001101111111", "100000100001011101001010001000001", "101110101111110111101001101011101", "101110101110001010001110101011101", "101110101110110100100000101011101", "100000101011011110001110001000001", "111111101010101010101010101111111", "000000001000000100100111000000000", "101111100110111101001011001111100", "100000010101000010111101001101101", "000101110000000110100100000010110", "111010000000001100001110111011110", "100101100100100000100101100011011", "010101000011111111001011101000111", "100010110100110000110110111101110", "011111001000010010011110011001100", "000000101111100001011010010110001", "010000000011011011111001001101101", "000000101110001111001010111110100", "001001001001011101110001101111100", "000011101001110110001110010011010", "111001000111100101100101001000101", "101001111011100111001100001110010", "100011000111101100000110010011100", "101000110000010101101010111110011", "000000001011111010111101100010111", "111111100011101100101101101010110", "100000101101001110001111100011110", "101110101000101100110100111111010", "101110101111000111001111110010101", "101110101101001001010001111101000", "100000100101110010111110011010100", "111111101111001011010001101100010"];
const url = "https://iurys-mac-studio.tailnet-abc.ts.net/";
eq(q.qrVersion(url), 4);
eq(q.qrMatrix(url, { mask: 2 }).map((r) => r.map((c) => (c ? "1" : "0")).join("")), GOLDEN);
const auto = q.qrMatrix(url);
eq([0, 1, 2, 3, 4, 5, 6].map((i) => [auto[0][i], auto[6][i], auto[i][0], auto[32][i]]), GOLDEN.slice(0, 7).map((_, i) => [true, true, true, true]), "finder edges stay put whatever the mask");
eq(q.qrVersion("x".repeat(2331)), 40);
eq(q.qrMatrix("x".repeat(2332)), null, "too long for any version");
const big = q.qrMatrix("https://laptop-home-mac.taila5dafe.ts.net:8855/" + "a".repeat(200));
eq(big.length, 17 + 4 * q.qrVersion("https://laptop-home-mac.taila5dafe.ts.net:8855/" + "a".repeat(200)));
eq(q.qrRuns([[true, true, false, true]]), [[[true, 2], [false, 1], [true, 1]]]);
eq(q.qrRuns(q.qrMatrix(url)).every((row) => row.reduce((a, [, n]) => a + n, 0) === 33), true);
// What opens here: a live server this Mac can reach. Another machine's 127.0.0.1 would be this Mac's own port.
eq(m.viewUrl({ ...cam, machine: "box" }), cam.tailnetUrl);
eq([feed, { ...feed, machine: "box" }, { ...cam, machine: "box" }, down].map(m.canOpen), [true, false, true, false]);
console.log("routes model ok");
