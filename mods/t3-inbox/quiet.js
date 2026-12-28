// The quiet rows of a card (its workers, crew and reminders) and what stands for them folded: nothing at rest, a glyph only for
// what runs, retries, needs the person or failed. The words are for the hover.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { stop } from "./focus.js";
import { tipMark } from "./tip.js";
import { alpha } from "./color.js";
import { RADIUS, ROW, TEXT } from "./tokens.js";

/** Each item is in exactly one, in the order a rollup lists them. `quiet`: draws no glyph. */
const QUIET_GROUPS = [
  { state: "live", one: "running" }, { state: "blocked", one: "needs you", many: "need you" }, { state: "failed", one: "failed" }, { state: "retrying", one: "retrying" },
  { state: "scheduled", one: "scheduled", quiet: true }, { state: "paused", one: "paused", quiet: true }, { state: "rest", one: "finished or idle", quiet: true },
];
/** A sub-agent's word (tree.js kidStatus) as a quiet state. */
export const quietState = (st) => ({ working: "live", blocked: "blocked", error: "failed" })[st] ?? "rest";

/**
 * What a folded card or band shows: a glyph per active state, its count from 2 up; with nothing active, the bare `total` from 2 up.
 * @param {{ name: string, state: string, when?: string }[]} items
 */
export function rollup(items) {
  const groups = QUIET_GROUPS.map((g) => ({ ...g, items: items.filter((x) => x.state === g.state) })).filter((g) => g.items.length);
  const active = groups.filter((g) => !g.quiet).map((g) => ({ state: g.state, count: g.items.length > 1 ? String(g.items.length) : "" }));
  const named = (g) => `${g.one[0].toUpperCase()}${g.one.slice(1)}: ${g.items.map((x) => [x.name, g.state === "scheduled" && x.when].filter(Boolean).join(" ")).join(", ")}`;
  return { active, total: !active.length && items.length > 1 ? String(items.length) : "",
    says: groups.map((g) => `${g.items.length} ${g.items.length > 1 ? g.many ?? g.one : g.one}`).join(", "), names: groups.map(named).join(" · ") };
}

/** How long something has run, by the minute: `<1m`, `6m`, `1h 5m`, `2d`; "" when unknown. */
export function elapsed(at, now) {
  if (!(at > 0) || at === Infinity) return "";
  const m = Math.max(0, Math.floor((now - at) / 60000));
  return m < 1 ? "<1m" : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${Math.floor(m / 1440)}d`;
}

/** `fg` (`#rrggbbaa`) laid over opaque `bg` as one opaque `#rrggbb`; anything else comes back as `fg`. */
export function opaqueOver(fg, bg) {
  const f = /^#([0-9a-f]{6})([0-9a-f]{2})$/i.exec(fg ?? ""), b = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(bg ?? "");
  if (!f || !b) return fg;
  const share = parseInt(f[2], 16) / 255, ch = (hex, i) => parseInt(hex.slice(i, i + 2), 16);
  return "#" + [0, 2, 4].map((i) => Math.round(ch(f[1], i) * share + ch(b[1], i) * (1 - share)).toString(16).padStart(2, "0")).join("");
}

const luminance = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .reduce((sum, c, i) => sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), 0);
/** The WCAG contrast of two opaque colors. */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
/** A time's color on `ground`: the theme's `dim`, moved toward `foreground` as far as small text needs to read (4.5:1). */
export function metaColor(t, ground) {
  const solid = /^#[0-9a-f]{6}$/i, base = opaqueOver(t.dim, ground), ink = opaqueOver(t.foreground, ground);
  if (![base, ink, ground].every((c) => solid.test(c))) return t.muted;
  for (let share = 0; share < 255; share += 25) {
    const c = opaqueOver(`${ink}${share.toString(16).padStart(2, "0")}`, base);
    if (contrast(c, ground) >= 4.5) return c;
  }
  return ink;
}

/** A Project card's own fill at rest: its hover and selection are the theme's. */
export const cardFill = (t) => alpha(t.foreground, "0d");

const SPIN = 1800;
// Waiting is amber: some themes' `blocked` is the red that failed has.
const amber = (t) => t.ansi3 ?? t.blocked;
/** A state's glyph, 13px; null for one that has none. */
export function quietGlyph(t, state) {
  if (state === "live") return svg("mods/t3-inbox/icons/running-arc.svg").size(13).flex_none().text_color(t.accent).spin(SPIN);
  if (state === "blocked") return h_flex().size(13).flex_none().items_center().justify_center().rounded(RADIUS.sm).bg(alpha(amber(t), "2e"))
    .text_size(TEXT.micro).font_bold().text_color(amber(t)).child("!");
  if (state === "failed") return h_flex().size(13).flex_none().items_center().justify_center().rounded(RADIUS.sm).bg(alpha(t.ansi1, "2e"))
    .child(svg("mods/t3-inbox/icons/x.svg").size(10).flex_none().text_color(t.ansi1));
  if (state === "retrying") return svg("mods/t3-inbox/icons/repeat.svg").size(12).flex_none().text_color(amber(t));
  return null;
}

/** rollup() drawn, its words on hover; null with nothing to show. `count`: also the bare total, as a folded band's. */
export function rollupMark(view, t, id, items, { meta, count = false, ghost = false, delay = 150 }) {
  const r = rollup(items);
  if (!r.active.length && !(count && r.total)) return null;
  const text = (s) => div().flex_none().child(s);
  const el = h_flex().h(20).gap(5).flex_none().items_center().text_size(TEXT.label).text_color(meta)
    .children(r.active.map((g) => h_flex().gap(3).flex_none().items_center().child(quietGlyph(t, g.state)).when(Boolean(g.count), (x) => x.child(text(g.count)))))
    .when(!r.active.length, (x) => x.child(text(r.total)));
  return ghost ? el : tipMark(view, t, id, r.says, el.role("image").accessibility_label(r.says), { delay, hint: r.names });
}

/** What stands in the 16px column under the card's mark. */
export const gutter = (child = null) => h_flex().size(16).flex_none().items_center().justify_center().when(Boolean(child), (el) => el.child(child));

/**
 * One row: its glyph under the card's mark, its name on the card's name edge, its time at the right. `tray`: the actions of one
 * hovered or on the keyboard, laid over the time on the row's own ground, so nothing moves. `ghost`: inert, for a lifted card.
 * @param {any} view @param {any} t @param {string} id
 * @param {{ state: string, name: string, label: string, time?: any, icon?: any, tray?: any[], over?: boolean, on?: boolean, faint?: boolean, ghost?: boolean, gap?: number,
 *   meta: string, ground: string, details?: () => any, hover?: (on: boolean, cx: any) => void, move?: (e: any) => void, open?: ((cx: any) => void) | null, also?: (el: any) => any }} o
 */
export function quietRow(view, t, id, { state, name, label, time = null, icon = null, tray = [], over = false, on = false, faint = false, ghost = false, gap = 8, meta, ground, details, hover, move, open, also = (el) => el }) {
  const acting = over && tray.length > 0, fill = on ? t.selected : t.hover;
  const line = h_flex().relative().h(ROW.sm).px(6).gap(gap).flex_none().items_center().rounded(RADIUS.sm).text_size(TEXT.title)
    .child(gutter(quietGlyph(t, state)))
    .when(Boolean(icon), (el) => el.child(icon))
    .child(div().flex_1().min_w(0).truncate().text_color(on || over ? t.foreground : faint ? meta : t.muted).child(name))
    .when(Boolean(time), (el) => el.child(h_flex().h(16).flex_none().items_center().whitespace_nowrap().text_size(TEXT.label).text_color(meta).opacity(acting ? 0 : 1).child(time)));
  if (ghost) return line;
  return stop(view, t, id, also(line.id(id).role("button").accessibility_label(label)
    .when(on || over, (el) => el.bg(fill)).when(!on, (el) => el.hover((s) => s.bg(t.hover)))
    .when(Boolean(open), (el) => el.cursor_pointer())
    .when([view.hovered, view.details, view.detailsOut].includes(id), (el) => el.child(details()))
    .when(acting, (el) => el.child(h_flex().id(`${id}-tray`).absolute().right(2).top(2).h(20).flex_none().items_center().rounded(RADIUS.sm).bg(opaqueOver(fill, ground)).children(tray)))
    .on_hover(hover).on_mouse_move(move)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => { cx.stop_propagation(); open?.(cx); })), RADIUS.sm);
}
