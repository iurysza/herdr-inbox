import { exec, home } from "herdr";
import { zenOpeners, zenTarget } from "./link-match.js";

/** Cmd-click on an .html/.htm file, or a Tailscale or localhost URL, opens in Zen Browser; the rest pass to Herdr. */
export async function handleLink(click) {
  const target = zenTarget(click, home());
  if (!target) return "pass";
  for (const [cmd, args] of zenOpeners(target)) {
    if ((await exec(cmd, args).catch(() => null))?.code === 0) break;
  }
  return "handled";
}
