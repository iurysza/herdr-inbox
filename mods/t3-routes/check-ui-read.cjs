// What Routes tells herdr-ctl: the cards listed, the picked one, and a name whole but marked when it measured wider than its room.
const assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm");
const kit = require("../../shared/check-kit.js"), { find } = kit, el = kit.elements();
const read = (f) => kit.strip(fs.readFileSync(`${__dirname}/${f}`, "utf8"));
const cx = { notify() {} };
const c = vm.createContext({ View: class {}, div: el, v_flex: el, h_flex: el, svg: el, Popup: {}, tip: null, tipCard: null, FADE: {}, settings: () => ({ zoom: 1, font_family: "m" }), alpha: (x) => x, button: () => el(), tint: (x) => x, tipped: (_v, _t, _id, _label, x) => x, toggleSwitch: () => el(), TONE: {}, TEXT: {}, console });
vm.runInContext(`${read("model.js")};${read("measured-text.js")}`, c);
const src = read("main.js").replace("export default class Routes", "class Routes").replace("class Routes extends View", "globalThis.Routes = class Routes extends View");
vm.runInContext(`{${src}}`, c);
const page = Object.assign(new c.Routes(), { routes: [{ key: "port:1", title: "A name far too long", status: "local" }, { key: "port:2", title: "Short", status: "down" }], filter: "all", sel: "port:2", loadedOnce: true,
  problem: "", busy: new Set(), confirmKill: null, preview: { isOpen: () => false } });
const said = () => JSON.parse(JSON.stringify(page.uiRead().elements.map((e) => [e.label, e.value, Boolean(e.selected), Boolean(e.cut)])));
assert.deepEqual(said(), [["A name far too long", "local", false, false], ["Short", "down", true, false]], "unmeasured reads as whole");
const theme = new Proxy({}, { get: () => "#000000" });
for (const [i, room, whole] of [[0, 90, 160], [1, 90, 40]]) {
  const card = page.row(theme, page.routes[i])((x) => x), id = `route-port-${i + 1}`;
  find(card, `text-name-${id}`).handlers.on_size_change({ width: room }, cx);
  find(card, `text-measure-${id}`).handlers.on_size_change({ width: whole }, cx);
}
assert.deepEqual(said(), [["A name far too long", "local", false, true], ["Short", "down", true, false]]);
assert.ok(page.uiRead().elements.every((e) => !e.act && !e.fill), "read only");
page.preview.isOpen = () => true;
assert.equal(page.uiRead().elements.length, 0, "a preview covers the list");
page.preview.isOpen = () => false; page.loadedOnce = false;
assert.equal(page.uiRead().pending, true);
console.log("ok: Routes says its cards, the picked one and the names drawn short");
