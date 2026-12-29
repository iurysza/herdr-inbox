// Markdown prose (briefs, reports, notes) drawn by Herdr's TextView, the renderer the file preview uses.
import { div } from "gpui-kit";
import { TextView } from "gpui-base";
import { openLink } from "./fb/fb-actions.js";

const MAX = 64;
const sources = new Map();
let misses = 0;

/** `text` ready for TextView, kept per text so hover and tick renders reuse it; the oldest of `MAX` drops first. */
export function markdownSource(text) {
  const key = String(text ?? "");
  const hit = sources.get(key);
  if (hit !== undefined) {
    sources.delete(key);
    sources.set(key, hit);
    return hit;
  }
  misses += 1;
  const src = key.replace(/\r\n?/g, "\n").trim();
  sources.set(key, src);
  if (sources.size > MAX) sources.delete(sources.keys().next().value);
  return src;
}

export const markdownSourceStats = () => ({ size: sources.size, misses });

/**
 * `text` as formatted Markdown inside a `div` with `id`. Raw HTML stays literal: briefs quote tags like `<hc from="…">`.
 * The TextView's id is stable per `id` so Herdr keeps its parsed state while the text holds.
 * @param {string} id
 * @param {string} text
 * @param {{ size?: number, lineHeight?: `${number}px`, color?: any }} [o]
 */
export function markdownProse(id, text, { size = 13, lineHeight = "21px", color } = {}) {
  return div().id(id).w_full().min_w(0).text_size(size).line_height(lineHeight)
    .when(color != null, (el) => el.text_color(color))
    .child(TextView.markdown(`${id}-md`, markdownSource(text)).selectable(true).scrollable(false).raw_html(false).text_size(size)
      .on_link_click((url) => { openLink(url); }));
}

/** `text` as it is in the file, in a code block; its fence is longer than any inside, so Markdown's own can't end it. @param {string} font */
export function codeSource(id, text, lang, font) {
  const fence = "`".repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map((m) => m[0].length + 1)));
  return div().id(id).w_full().min_w(0).text_size(12).font_family(font)
    .child(TextView.markdown(`${id}-md`, `${fence}${lang}\n${text.trimEnd()}\n${fence}`).selectable(true).scrollable(false));
}
