// Every text size and corner a surface writes is a step of shared/tokens.js (docs/internals/t3-tokens.md「尺度」).
// Reads the sources, as a size off the scale draws without an error.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const { TEXT, RADIUS, PAGE_TEXT, INNER } = new Function(`${fs.readFileSync(path.join(__dirname, "tokens.js"), "utf8").replace(/^export /gm, "")}; return { TEXT, RADIUS, PAGE_TEXT, INNER };`)();
const text = new Set([...Object.values(TEXT), ...Object.values(PAGE_TEXT)]), radius = new Set([0, ...Object.values(RADIUS), ...INNER]);

/** The off-scale literals in a source, as `line: call`. Comments don't count. */
function offScale(src) {
  return src.split("\n").flatMap((line, i) => [...line.replace(/(^|\s)\/\/.*$/, "").matchAll(/\.(text_size|rounded(?:_[a-z]+)?)\(([\d.]+)\)/g)]
    .filter(([, call, n]) => !(call === "text_size" ? text : radius).has(Number(n))).map(([hit]) => `${i + 1}: ${hit}`));
}
assert.deepEqual(offScale("a.text_size(12).rounded(5)\n// b.rounded(7)\nc.text_size(12.5).rounded_l(6)"), ["1: .rounded(5)", "2: .text_size(12.5)"].map((s, i) => i ? s.replace("2:", "3:") : s));

// Corners drawn inside a border or round a shape, and one letter in a 12px disc: each follows what it sits in, not the scale.
const FITTED = { "shared/palette.js": [".rounded_b(15)"], "shared/plannotator.js": [".rounded(3.5)"], "mods/t3-inbox/snooze.js": [".rounded_l(7)", ".rounded_r(7)"],
  "extras/mods/pulls-review/bar.js": [".text_size(8)"] };
const skip = new Set(["vendor", "fb", "node_modules"]);
const sources = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (skip.has(e.name) ? [] : sources(path.join(dir, e.name)))
  : e.name.endsWith(".js") ? [path.join(dir, e.name)] : []);
const shared = new Set(fs.readdirSync(__dirname));
const found = ["shared", "mods", "extras/mods"].flatMap((d) => sources(path.join(root, d)))
  .filter((f) => path.dirname(f) === __dirname || !shared.has(path.basename(f)))
  .flatMap((f) => {
    const name = path.relative(root, f);
    return offScale(fs.readFileSync(f, "utf8")).filter((hit) => !FITTED[name]?.includes(hit.slice(hit.indexOf(".")))).map((hit) => `${name}:${hit}`);
  });
assert.deepEqual(found, [], `off the scale; take a step of shared/tokens.js:\n${found.join("\n")}`);
console.log("ok: every text size and corner is on the shared scale");
