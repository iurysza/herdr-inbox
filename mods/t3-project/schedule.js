// A crew schedule in plain words, for Inbox and Project. No imports: a check loads it as it is.

const SCHEDULE_UNITS = { m: "minute", h: "hour", d: "day", w: "week" };
const SCHEDULE_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const everyText = (n, unit) => (n === 1 ? `Every ${unit}` : `Every ${n} ${unit}s`);
const ordinal = (n) => `${n}${(n % 100 > 10 && n % 100 < 14 ? "" : ["", "st", "nd", "rd"][n % 10]) || "th"}`;
const cronNumber = (s, max) => (/^\d{1,2}$/.test(s) && Number(s) <= max ? Number(s) : null);
/** A cron weekday field as days 0-6, Sunday 0; null for one it can't read. */
function weekdays(field) {
  const day = (s) => cronNumber(s, 7) ?? [SCHEDULE_DAYS.findIndex((d) => d.slice(0, 3).toUpperCase() === s.toUpperCase())].find((i) => i >= 0) ?? null;
  const days = new Set();
  for (const part of field.split(",")) {
    const ends = part.split("-").map(day), from = ends[0], to = ends.at(-1);
    if (ends.length > 2 || from == null || to == null || from > to) return null;
    for (let d = from; d <= to; d++) days.add(d % 7);
  }
  return [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
}
/** A schedule in plain words: `every 6h` or a common 5-field cron. One it can't say exactly comes back as written. */
export function formatSchedule(expr) {
  const raw = (typeof expr === "string" ? expr : "").trim(), every = /^every\s+(\d+)\s*([mhdw])$/i.exec(raw);
  if (every) return Number(every[1]) ? everyText(Number(every[1]), SCHEDULE_UNITS[every[2].toLowerCase()]) : raw;
  const fields = raw.split(/\s+/);
  if (fields.length !== 5 || fields[3] !== "*") return raw;
  const [min, hour, dom, , dow] = fields, daily = dom === "*" && dow === "*";
  // A step that doesn't divide its hour or day starts over, so it isn't "every N".
  const step = (s, of) => { const n = s === "*" ? 1 : Number(/^\*\/(\d+)$/.exec(s)?.[1]); return n && of % n === 0 && n < of ? n : null; };
  const m = cronNumber(min, 59), h = cronNumber(hour, 23);
  if (daily && hour === "*" && step(min, 60)) return everyText(step(min, 60), "minute");
  if (daily && m === 0 && step(hour, 24)) return everyText(step(hour, 24), "hour");
  if (m == null) return raw;
  if (daily && hour === "*") return `Hourly at :${String(m).padStart(2, "0")}`;
  if (h == null) return raw;
  const at = `at ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  if (daily) return `Daily ${at}`;
  if (dow === "*") return cronNumber(dom, 31) ? `Monthly on the ${ordinal(Number(dom))} ${at}` : raw;
  const days = dom === "*" && weekdays(dow);
  if (!days) return raw;
  if (days.length === 7) return `Daily ${at}`;
  if (days.join() === "1,2,3,4,5") return `Weekdays ${at}`;
  if (days.join() === "6,0") return `Weekends ${at}`;
  return `${days.length === 1 ? `${SCHEDULE_DAYS[days[0]]}s` : days.map((d) => SCHEDULE_DAYS[d].slice(0, 3)).join(", ")} ${at}`;
}
