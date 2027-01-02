// A crew role made or rescheduled from the Crew tab: the choices offered, what they turn into, and why one is refused.
// Pure, with room-model.js its only import, so check-crew-schedule.cjs loads the two standalone.
import { crewId, safeId } from "./room-model.js";

export const CREW_PRESETS = [
  { key: "none", label: "On demand", expr: "" },
  { key: "daily", label: "Daily 09:00", expr: "0 9 * * *" },
  { key: "6h", label: "Every 6h", expr: "every 6h" },
  { key: "weekly", label: "Weekly Sun 10:00", expr: "0 10 * * SUN" },
  { key: "custom", label: "Custom", expr: null },
];
const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];

/** The preset a schedule is, else Custom. */
export const presetOf = (expr) => CREW_PRESETS.find((x) => x.expr === String(expr ?? "").trim())?.key ?? "custom";
/** Weekdays by name: Clockwork counts them from Sunday as 1, so cron's own 0 fails there and its 1 would run a day early. */
function nameDays(field) {
  return field.split(",").map((part) => {
    const [range, step] = part.split("/"), named = range.split("-").map((d) => (/^[0-7]$/.test(d) ? DAYS[Number(d)] : d.toUpperCase())).join("-");
    return step === undefined ? named : `${named}/${step}`;
  }).join(",");
}
/** What to save for a pick: `{ expr }`, "" on demand, or `{ error }`. */
export function scheduleOf(preset, custom) {
  const known = CREW_PRESETS.find((x) => x.key === preset);
  if (known?.expr != null) return { expr: known.expr };
  const raw = String(custom ?? "").trim().replace(/\s+/g, " "), fields = raw.split(" ");
  if (!raw) return { error: "Write a schedule, such as every 6h or 0 9 * * *." };
  if (/^every [1-9]\d*[mhd]$/i.test(raw)) return { expr: raw.toLowerCase() };
  if (fields.length !== 5 || !fields.every((f) => /^[\w*/,?#-]+$/.test(f))) return { error: "Use every 6h, or a cron with five fields such as 0 9 * * MON-FRI." };
  return { expr: [...fields.slice(0, 4), nameDays(fields[4])].join(" ") };
}

/** A role's id from its title: "Docs gardener" is docs-gardener. */
export const crewIdFrom = (title) => String(title ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48).replace(/-+$/, "");

/** `nexus crew add` for a role of one's own: `{ argv, id, expr }` or `{ error }`. */
export function crewNewArgs(slug, { title, id, preset, custom, writes }, taken = []) {
  const s = safeId(slug), name = String(title ?? "").trim(), c = String(id ?? "").trim(), when = scheduleOf(preset, custom);
  if (!s) return { error: "Missing project slug." };
  if (!name) return { error: "Give it a title." };
  // nexus names a job proj--<slug>--<id>, so an id with -- in it gets none.
  if (!crewId(c) || !/^[a-z0-9][a-z0-9-]{0,47}$/.test(c) || c.includes("--")) return { error: "The ID takes lowercase letters, numbers and single dashes, 48 at most." };
  if (taken.includes(c)) return { error: `This project already has a role called ${c}.` };
  if (when.error) return { error: when.error };
  return { id: c, expr: when.expr, argv: ["crew", "add", s, c, `--title=${name}`, "--writes", writes === "branch" ? "branch" : "none", ...(when.expr ? ["--schedule", when.expr] : []), "--json"] };
}
/** ROLE.md for a role made with instructions. */
export const roleText = (title, instructions) => `# ${String(title).trim()}\n\n${String(instructions).trim()}\n`;

export function crewShowArgs(slug, id) {
  const s = safeId(slug), c = crewId(id);
  return s && c ? { argv: ["crew", "show", s, c, "--json"] } : { error: "Missing project slug or crew ID." };
}

/**
 * role.json with its schedule changed. `resolved` is `nexus crew show`'s role: a role may take its triggers from a template, and
 * one of its own replaces them all, so the rest (its quiet hours, `lead`) are written out with it.
 */
export function withSchedule(text, resolved, expr) {
  let role;
  try { role = JSON.parse(text); } catch { return { error: "role.json isn't valid JSON. Edit it below." }; }
  if (!role || typeof role !== "object" || Array.isArray(role)) return { error: "role.json isn't a role. Edit it below." };
  const triggers = (Array.isArray(role.triggers) && role.triggers.length ? role.triggers : Array.isArray(resolved?.triggers) ? resolved.triggers : [])
    .map((x) => (typeof x === "string" ? { kind: x } : x)); // `crew show` may give the kinds alone
  const was = triggers.find((x) => x?.kind === "schedule"), rest = triggers.filter((x) => x?.kind !== "schedule");
  // Never none: nexus reads an empty list as the template's.
  const others = rest.length ? rest : [{ kind: "lead" }];
  const next = { ...role, triggers: expr ? [{ ...was, kind: "schedule", expr }, ...others] : others };
  // As `nexus crew add` does: a scheduled run works in the background.
  if (expr && !was && role.quiet === undefined) next.quiet = true;
  return { text: `${JSON.stringify(next, null, 2)}\n` };
}

const minutes = (hhmm) => { const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? ""); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
/** The hours a role never starts in, and whether a schedule's one time of day falls in them: it would then never run. */
export function quietNote(resolved, expr) {
  const quiet = (Array.isArray(resolved?.triggers) ? resolved.triggers : []).find((x) => x?.kind === "schedule")?.quiet ?? "";
  const [from, to] = quiet.split("-").map(minutes), cron = /^(\d{1,2}) (\d{1,2}) /.exec(expr ?? "");
  if (from == null || to == null) return null;
  const at = cron ? Number(cron[2]) * 60 + Number(cron[1]) : null, inside = at !== null && (from < to ? at >= from && at < to : at >= from || at < to);
  return { text: inside ? `It would never run: this role skips ${quiet.replace("-", " to ")}. Change quiet in role.json first.` : `Skips runs from ${quiet.replace("-", " to ")}.`, never: inside };
}

/** Why the sync left this role's own job as it was; "" when only another role's failed. */
export function syncProblem(res, id, message) {
  if (res.code === 0) return "";
  let mine = null;
  try { mine = JSON.parse(res.stdout).actions.find((a) => a.crewId === id); } catch { /* it never got as far as the jobs */ }
  return mine && !mine.error ? "" : message;
}
