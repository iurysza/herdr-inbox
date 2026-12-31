// What the Project page shows for nexus's Chief: who it is and where it runs. It has no project, so there is nothing here to press.
import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { home } from "herdr";
import { chiefFace } from "./lists-filter.js";
import { t3Settings } from "./layout-settings.js";
import { STATUS_COLOR } from "./inspector.js";
import { dot } from "./parts.js";
import { TEXT, ROW } from "./tokens.js";

const WORDS = { working: ["Working", STATUS_COLOR.running], blocked: ["Needs you", STATUS_COLOR.blocked], error: ["Failed", STATUS_COLOR.failed], done: ["Done", STATUS_COLOR.done] };

/** @param {any} t @param {{ address: string, title: string, status: string, machine: string | null, folder: string }} chief */
export function renderChief(t, chief) {
  const face = chiefFace(chief.title, t3Settings()), [word, color] = WORDS[chief.status] ?? ["Idle", t.dim], root = home();
  const folder = root && (chief.folder === root || chief.folder.startsWith(`${root}/`)) ? `~${chief.folder.slice(root.length)}` : chief.folder;
  // HAL keeps its own colours, so it's an image, as in the Inbox.
  const badge = face.icon === "hal" ? image("mods/t3-project/icons/chief-hal.svg").w(16).h(16).flex_none()
    : svg("mods/t3-project/icons/chief-shepherd.svg").size(16).flex_none().text_color(t.foreground);
  const row = (label, value) => h_flex().h(ROW.sm).gap(8).items_center().text_size(TEXT.body)
    .child(div().w(72).flex_none().text_color(t.dim).child(label)).child(value);
  const text = (value) => div().flex_1().min_w(0).truncate().child(value);
  return v_flex().id("t3-project-chief").size_full().min_h(0)
    .child(h_flex().h(40).px(12).gap(8).flex_none().items_center().child(badge)
      .child(div().min_w(0).truncate().text_size(TEXT.title).font_semibold().child(face.title)))
    .child(v_flex().px(12).flex_none()
      .child(row("Status", h_flex().gap(6).items_center().child(dot(color)).child(word)))
      .child(row("Terminal", text(chief.address)))
      .when(Boolean(chief.machine), (el) => el.child(row("Machine", text(chief.machine))))
      .when(Boolean(folder), (el) => el.child(row("Folder", text(folder))))
      .child(div().mt(8).text_size(TEXT.body).text_color(t.dim).child("Works across projects, so it has no tasks, sessions, crew or reminders here. Focus a project's terminal to see that project.")));
}
