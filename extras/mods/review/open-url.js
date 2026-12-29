// Opening a page outside Herdr: on macOS in Zen Browser, else (or without Zen) in the default browser.
import { exec, notify, window as appWindow } from "herdr";

/** @param {string} url @param {boolean} zen @returns {[string, string[]][]} */
function launchers(url, zen) {
  const platform = appWindow()?.platform ?? "macos";
  if (platform === "windows") return [["rundll32", ["url.dll,FileProtocolHandler", url]]];
  if (platform === "linux") return [["xdg-open", [url]]];
  return zen ? [["open", ["-b", "app.zen-browser.zen", url]], ["open", [url]]] : [["open", [url]]];
}

/** Whether something opened it. @param {string} url */
export async function openUrl(url, { zen = true } = {}) {
  for (const [command, args] of launchers(url, zen)) if ((await exec(command, args).catch(() => null))?.code === 0) return true;
  return false;
}

/** A link pressed in rendered Markdown. Its text isn't ours, so only web pages, HTML files and mail addresses reach `open`. @param {string} url */
export async function openLink(url) {
  const page = /^https?:\/\/[^/]/i.test(url) || /^file:\/\/[^?#]*\.html?(?:[?#]|$)/i.test(url);
  if ((page || /^mailto:/i.test(url)) && await openUrl(url, { zen: page })) return;
  notify({ title: "Couldn't open the link", body: url, level: "warning" });
}
