// open-url.js: a page goes to Zen on macOS, then the default browser; what a Markdown link may open.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const kit = require("./check-kit.js");

const source = kit.strip(fs.readFileSync(`${__dirname}/open-url.js`, "utf8"));
async function run(platform, failing, act) {
  const calls = [], notes = [];
  const context = vm.createContext({ appWindow: () => ({ platform }), notify: (n) => notes.push(n.body),
    exec: async (command, args) => { calls.push([command, ...args]); if (failing === "throws") throw new Error("no program"); return { code: failing && args[0] === "-b" ? 1 : 0 }; } });
  vm.runInContext(source, context);
  return kit.plain({ said: (await act(context)) ?? null, calls, notes });
}

(async () => {
  const url = "https://github.com/x", zen = (u) => ["open", "-b", "app.zen-browser.zen", u], open = (c) => c.openUrl(url), link = (u) => (c) => c.openLink(u);
  assert.deepEqual(await run("macos", false, open), { said: true, calls: [zen(url)], notes: [] });
  assert.deepEqual(await run("macos", true, open), { said: true, calls: [zen(url), ["open", url]], notes: [] }, "without Zen");
  assert.deepEqual(await run("macos", "throws", open), { said: false, calls: [zen(url), ["open", url]], notes: [] });
  assert.deepEqual((await run("linux", false, open)).calls, [["xdg-open", url]]);
  assert.deepEqual((await run("windows", false, open)).calls, [["rundll32", "url.dll,FileProtocolHandler", url]]);
  assert.deepEqual((await run("macos", false, link("file:///a/p.html#x"))).calls, [zen("file:///a/p.html#x")]);
  assert.deepEqual((await run("macos", false, link("mailto:a@b.co"))).calls, [["open", "mailto:a@b.co"]]);
  for (const u of ["file:///Applications/X.app", "-a", "notes.md", "x-app://go"]) assert.deepEqual(await run("macos", false, link(u)), { said: null, calls: [], notes: [u] }, u);
  console.log("ok: pages open in Zen first; a Markdown link opens only pages and mail");
})().catch(e => { console.error(e); process.exitCode = 1; });
