// Filter "Updated today" (lists-filter.js): the start of day it remembers is the one for the `now` asked, across midnight too.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { strip } = require("./check-kit.js");

const context = vm.createContext({ Date, Set, Array, Math, Number, String, RegExp, Boolean });
vm.runInContext(strip(fs.readFileSync(path.join(__dirname, "lists-filter.js"), "utf8")) + "\nglobalThis.f = { startOfLocalDay, matchesUpdated };", context);
const { startOfLocalDay, matchesUpdated } = context.f;
const at = (day, h, m = 0) => new Date(2026, 11, day, h, m).getTime();

assert.equal(startOfLocalDay(at(10, 14)), at(10, 0));
assert.equal(startOfLocalDay(at(10, 14)), at(10, 0), "asked again, same answer");
assert.equal(startOfLocalDay(at(11, 0, 5)), at(11, 0), "past midnight it's the new day");
assert.equal(startOfLocalDay(at(10, 23)), at(10, 0), "and back again");
assert.equal(matchesUpdated(at(10, 23, 50), "today", null, at(10, 23, 55)), true);
assert.equal(matchesUpdated(at(10, 23, 50), "today", null, at(11, 0, 1)), false, "yesterday's activity leaves Today at midnight");

console.log("ok: Updated today follows the clock it is asked at.");
