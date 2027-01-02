export const ZEN = "app.zen-browser.zen";

const HTML = /\.html?$/i;

/** The URL to give Zen, or null: any http(s) page, or a file:// .html/.htm. */
export function zenUrl(raw) {
  const s = String(raw ?? "").trim();
  if (/\s/.test(s)) return null;
  if (/^https?:\/\/[^/?#]/i.test(s)) return s;
  const file = s.match(/^file:\/\/[^?#]*/i);
  return file && HTML.test(file[0]) ? s : null;
}

/** The absolute local path of an .html/.htm file link, or null. `home` expands `~`, `cwd` resolves relative paths.
 *  @param {string | null | undefined} path @param {{ home?: string | null, cwd?: string | null }} [where] */
export function zenFile(path, { home, cwd } = {}) {
  let p = String(path ?? "").trim().replace(/[?#].*$/, "").replace(/:\d+(?:[:-]\d+)?$/, "");
  if (!HTML.test(p)) return null;
  if (p === "~" || p.startsWith("~/")) {
    if (!home) return null;
    p = home.replace(/\/+$/, "") + p.slice(1);
  } else if (!p.startsWith("/")) {
    if (!cwd || !cwd.startsWith("/")) return null;
    p = cwd.replace(/\/+$/, "") + "/" + p.replace(/^\.\//, "");
  }
  return p;
}

/** What to open for a Herdr LinkClick, or null to pass. Remote-machine files pass: `open` runs here. */
export function zenTarget(click, home) {
  const link = click?.link;
  if (link?.kind === "url") return zenUrl(link.url || link.raw);
  if (link?.kind === "file") {
    if (click?.source?.machine) return null;
    const raw = String(link.raw ?? "").trim();
    if (!link.path && /^file:\/\//i.test(raw)) return zenUrl(raw);
    return zenFile(link.path || link.raw, { home, cwd: click?.source?.cwd });
  }
  return null;
}

/** `open` attempts for a target: Zen first, then the default app.
 *  @param {string} target @returns {[string, string[]][]} */
export const zenOpeners = (target) => target.includes("://")
  ? [["open", ["-b", ZEN, target]], ["open", [target]]]
  : [["open", ["-b", ZEN, "--", target]], ["open", ["--", target]]];
