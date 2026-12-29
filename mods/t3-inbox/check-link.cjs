// link.js: web URLs and HTML files open in Zen; every other link passes to Herdr.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const strip = (f) => fs.readFileSync(`${__dirname}/${f}`, "utf8").replace(/^import .*;\r?\n/gm, "").replace(/^export /gm, "");

(async () => {
  const calls = [];
  let zenCode = 0;
  const context = vm.createContext({
    home: () => "/Users/me",
    exec: async (cmd, args) => { calls.push([cmd, ...args]); return { code: args[0] === "-b" ? zenCode : 0 }; },
  });
  vm.runInContext(strip("link-match.js") + "\n" + strip("link.js"), context);
  const click = (link, source = {}) => JSON.parse(JSON.stringify({ link, source: { terminal: "t1", machine: null, cwd: "/repo", pane: null, tab: null, space: null, ...source } }));
  const url = (u) => click({ kind: "url", raw: u, url: u });
  const file = (p, source) => click({ kind: "file", raw: p, path: p }, source);
  const target = (c) => context.zenTarget(c, "/Users/me");

  const urls = {
    "https://github.com/foo/bar": "https://github.com/foo/bar",
    "https://google.com": "https://google.com",
    "HTTP://100.128.0.1/": "HTTP://100.128.0.1/",
    "https://box.tail1234.ts.net:8443/a?b=1#c": "https://box.tail1234.ts.net:8443/a?b=1#c",
    "http://BOX.Tail1234.TS.NET/": "http://BOX.Tail1234.TS.NET/",
    "http://user@localhost:5173": "http://user@localhost:5173",
    "http://100.64.0.1/": "http://100.64.0.1/",
    "http://100.127.255.254:9000/x": "http://100.127.255.254:9000/x",
    "http://localhost:3000/": "http://localhost:3000/",
    "http://sub.localhost:8080/p": "http://sub.localhost:8080/p",
    "http://127.0.0.1:61726/": "http://127.0.0.1:61726/",
    "http://127.4.5.6/": "http://127.4.5.6/",
    "http://[::1]:4000/": "http://[::1]:4000/",
    "http://0.0.0.0:8000/": "http://0.0.0.0:8000/",
    "file:///tmp/a%20b/report.html#top": "file:///tmp/a%20b/report.html#top",
    "file:///tmp/page.HTM?q=1": "file:///tmp/page.HTM?q=1",
  };
  for (const [u, want] of Object.entries(urls)) assert.equal(target(url(u)), want, u);
  for (const u of ["herdr-chat://a/b", "file:///tmp/notes.md", "ftp://localhost/x", "mailto:a@b.co", "not a url", "https://", "http:///x", "http://localhost:3000/x y"])
    assert.equal(target(url(u)), null, `${u} passes`);

  const files = {
    "/abs/path/report.html": "/abs/path/report.html",
    "studio.html": "/repo/studio.html",
    "./out/page.htm": "/repo/out/page.htm",
    "~/x/page.HTML": "/Users/me/x/page.HTML",
    "/tmp/a.html#anchor": "/tmp/a.html",
    "/tmp/a.html?q=1": "/tmp/a.html",
    "/tmp/a.html:12:3": "/tmp/a.html",
    "-dash.html": "/repo/-dash.html",
  };
  for (const [p, want] of Object.entries(files)) assert.equal(target(file(p)), want, p);
  for (const p of ["/tmp/notes.md", "foo.ts", "/tmp/html", "/tmp/a.html.bak"]) assert.equal(target(file(p)), null, `${p} passes`);
  assert.equal(target(file("/tmp/a.html", { machine: "jetson" })), null, "a remote machine's file passes");
  assert.equal(target(file("rel.html", { cwd: null })), null, "a relative path without a cwd passes");
  assert.equal(target(click({ kind: "file", raw: "/tmp/r.html", path: null })), "/tmp/r.html", "raw stands in for a missing path");
  assert.equal(target(null), null);
  assert.equal(target(click({ kind: "file", raw: "file:///Users/me/studio.html", path: null })), "file:///Users/me/studio.html", "an unverified file: URI opens as a URI");
  assert.equal(target(click({ kind: "file", raw: "file:///Users/me/studio.html", path: "/Users/me/studio.html" })), "/Users/me/studio.html", "a verified file: URI opens its path");
  for (const p of ["/tmp/a.html:5-12", "/tmp/a.html#L5", "/tmp/a.html#L5-L12", "/tmp/a.html:5:2"]) assert.equal(target(file(p)), "/tmp/a.html", p);

  // mod.json rules, read as JS regexes (the patterns use only syntax Rust and JS share; herdr-app check compiles them as Rust).
  const rules = JSON.parse(fs.readFileSync(`${__dirname}/mod.json`, "utf8")).link_handlers ?? [];
  assert.ok(rules.length, "mod.json declares link_handlers, or Herdr never calls link.js");
  const rx = rules.map(r => ({ kind: r.kind, re: new RegExp(r.pattern.replace(/^\(\?i\)/, ""), r.pattern.startsWith("(?i)") ? "i" : "") }));
  const claims = (kind, s) => rx.some(r => r.kind === kind && r.re.test(s));
  for (const p of ["/x/studio.html", "/x/page.HTM", "/x/studio.html#top", "/x/studio.html:12", "/x/studio.html:12:3", "studio.html"]) assert.ok(claims("file", p), `file rule claims ${p}`);
  for (const p of ["/tmp/foo.md", "/x/a.html.bak", "/x/html"]) assert.ok(!claims("file", p), `file rule skips ${p}`);
  for (const u of ["file:///Users/me/studio.html", "https://foo.ts.net:61726/#project=x", "http://100.64.0.1:8080", "http://localhost:3000", "http://127.0.0.1:5173", "http://[::1]:8080", "http://0.0.0.0:8000/", "https://github.com/a/b", "HTTPS://example.com?q=1"])
    assert.ok(claims("url", u), `url rule claims ${u}`);
  for (const u of ["herdr-chat://a/b", "mailto:a@b.co", "https://", "file:///tmp/foo.md"]) assert.ok(!claims("url", u), `url rule skips ${u}`);

  assert.equal(await context.handleLink(url("herdr-chat://a/b")), "pass");
  assert.equal(calls.length, 0, "a passed link runs nothing");
  assert.equal(await context.handleLink(url("http://localhost:3000/")), "handled");
  assert.equal(await context.handleLink(url("https://github.com/x")), "handled");
  assert.deepEqual(calls, ["http://localhost:3000/", "https://github.com/x"].map((u) => ["open", "-b", "app.zen-browser.zen", u]), "Zen opens each alone");
  calls.length = 0;
  zenCode = 1;
  assert.equal(await context.handleLink(file("-dash.html")), "handled");
  assert.deepEqual(calls, [["open", "-b", "app.zen-browser.zen", "--", "/repo/-dash.html"], ["open", "--", "/repo/-dash.html"]], "without Zen the default app opens it; -- guards the path");
  calls.length = 0;
  assert.equal(await context.handleLink(url("https://github.com/x")), "handled");
  assert.deepEqual(calls, [["open", "-b", "app.zen-browser.zen", "https://github.com/x"], ["open", "https://github.com/x"]], "without Zen the default browser opens it");
  context.exec = async () => { throw new Error("no open"); };
  assert.equal(await context.handleLink(url("http://127.0.0.1/")), "handled", "a failed launch still claims the link");

  console.log("ok: Zen link routing for web URLs and HTML files");
})().catch(e => { console.error(e); process.exitCode = 1; });
