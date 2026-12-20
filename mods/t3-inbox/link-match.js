export const ZEN = "app.zen-browser.zen";

const HTML = /\.html?$/i;

/** True for a Tailscale (`*.ts.net`, 100.64.0.0/10) or loopback host, as URL.hostname gives it. */
export function zenHost(host) {
  const h = String(host ?? "").toLowerCase().replace(/\.$/, "");
  if (!h) return false;
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".ts.net")) return true;
  if (h === "[::1]" || h === "::1") return true;
  const ip = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ip) return false;
  const [a, b, c, d] = ip.slice(1).map(Number);
  if ([a, b, c, d].some(n => n > 255)) return false;
  return a === 127 || (a === 0 && b === 0 && c === 0 && d === 0) || (a === 100 && b >= 64 && b <= 127);
}

/** The URL to give Zen, or null: http(s) to a Tailscale/loopback host, or a file:// .html/.htm. */
export function zenUrl(raw) {
  const s = String(raw ?? "").trim();
  if (/\s/.test(s)) return null;
  const web = s.match(/^https?:\/\/(?:[^@/?#]*@)?(\[[^\]]*\]|[^:/?#]*)(?::\d*)?(?:[/?#]|$)/i);
  if (web) return zenHost(web[1]) ? s : null;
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
