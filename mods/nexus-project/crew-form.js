// The Crew tab's two forms: a new agent, and a role's schedule. Their fields' state lives on the view (main.js).
import { div } from "gpui-kit";
import { v_flex, h_flex, Input, Textarea } from "gpui-base";
import { settings } from "herdr";
import { button } from "./button.js";
import { kbdBtn, kbdSegWrap } from "./kbd.js";
import { alpha } from "./color.js";
import { field, sectionLabel, segmented } from "./parts.js";
import { TONE } from "./settings-card.js";
import { CREW_PRESETS, quietNote, scheduleOf } from "./crew-schedule.js";
import { formatSchedule } from "./schedule.js";

const MOD = "mods/nexus-project";
const mono = () => /** @type {string} */ (settings().font_family);
const labelled = (t, name, control, hint = "") => v_flex().min_w(0).gap(4).child(sectionLabel(t, name)).child(control)
  .when(Boolean(hint), (el) => el.child(div().text_size(11).text_color(t.dim).child(hint)));
const input = (t, id, state, code = false, focused = false) => field(t, id, { focused }).when(!focused, (el) => el.border_color(t.input)).child(Input.new(state).flex_1().h_full().text_size(12).text_color(t.foreground).when(code, (el) => el.font_family(mono())));

/** The presets, wrapping where they don't fit, and the field Custom opens. */
function schedulePicker(view, t, id, form) {
  const custom = form.preset === "custom", when = scheduleOf(form.preset, form.custom.value()), said = custom && when.expr ? formatSchedule(when.expr) : "";
  return v_flex().min_w(0).gap(6)
    .child(h_flex().id(`${id}-presets`).gap(4).flex_wrap()
      .children(CREW_PRESETS.map((x) => view.pill(t, `${id}-preset-${x.key}`, x.label, null, form.preset === x.key, () => { form.preset = x.key; form.error = ""; if (x.key === "custom") form.custom.focus(); })).map((el) => el.border(1).border_color(alpha(t.foreground, "14")))))
    .when(custom, (el) => el.child(input(t, `${id}-custom`, form.custom, true, form.focused === "custom"))
      .child(div().id(`${id}-said`).text_size(11).text_color(t.dim).child(said && said !== when.expr ? said : "every 6h, or a cron such as 0 9 * * MON-FRI")));
}

const actions = (view, t, id, form, save, saving, act, cancel) => h_flex().gap(6).items_center()
  .child(kbdBtn(view, t, `${id}-save`, button(t, `${id}-save`, { text: form.saving ? saving : save, icon: form.saving ? `${MOD}/icons/loader-circle.svg` : undefined, size: "xs", variant: "primary", surface: "card", disabled: form.saving, act }).min_w(save.length > 6 ? 96 : 74), { disabled: form.saving }))
  .child(kbdBtn(view, t, `${id}-cancel`, button(t, `${id}-cancel`, { text: "Cancel", size: "xs", variant: "outline", surface: "card", disabled: form.saving, act: cancel }), { disabled: form.saving }));
const problem = (id, form) => div().id(`${id}-err`).text_size(12).text_color(TONE.bad).child(form.error);

export function newCrewForm(view, t, back) {
  const form = view.crewForm, id = "nexus-crew-new", scheduled = form.preset !== "none";
  return v_flex().id(id).w_full().min_w(0).max_w(560).mx_auto().px(back ? 16 : 24).pt(20).pb(28).gap(16)
    .child(div().id(`${id}-title`).text_size(18).line_height("24px").font_semibold().child("New agent"))
    .child(h_flex().gap(12).items_start().when(back, (el) => el.flex_col())
      .child(labelled(t, "Title", input(t, `${id}-name`, form.title, false, form.focused === "title")).when(!back, (el) => el.flex_1()).when(back, (el) => el.w_full()))
      .child(labelled(t, "ID", input(t, `${id}-id`, form.id, true, form.focused === "id")).when(!back, (el) => el.flex_1()).when(back, (el) => el.w_full())))
    .child(labelled(t, "Schedule", schedulePicker(view, t, id, form)))
    .child(labelled(t, "File changes", h_flex().child(segmented(t, `${id}-writes`, { items: [{ key: "none", label: "Read-only" }, { key: "branch", label: "Own branch" }], value: form.writes,
      cellId: (key) => `${id}-writes-${key}`, pick: (key, cx) => { form.writes = key; cx.notify(); }, wrap: kbdSegWrap(view, t, (key) => `${id}-writes-${key}`) })), form.writes === "branch" ? "It commits on a branch of its own and never pushes." : "Reads the project and writes only its report."))
    // Written into ROLE.md, which Herdr can do only on this computer.
    .when(!view.machine, (el) => el.child(labelled(t, "Instructions (optional)", div().id(`${id}-instructions`).h(120).w_full().px(8).py(6).rounded(6).border(1).border_color(form.focused === "instructions" ? t.accent : t.input)
      .child(Textarea.new(form.instructions).size_full().text_size(12).text_color(t.foreground)))))
    .when(Boolean(form.error), (el) => el.child(problem(id, form)))
    .child(v_flex().gap(8)
      .child(actions(view, t, id, form, "Add agent", "Adding…", (cx) => view.addCrewRole(cx), (cx) => view.closeCrewForm(cx)))
      .when(scheduled, (el) => el.child(div().id(`${id}-off`).text_size(11).text_color(t.dim).child("Its schedule starts off. Turn it on in Crew."))));
}

export function scheduleForm(view, t, c) {
  const form = view.crewSchedule, id = "nexus-crew-sched", quiet = quietNote(form.role, scheduleOf(form.preset, form.custom.value()).expr);
  return v_flex().id(id).min_w(0).gap(10).px(10).py(10).rounded(8).bg(alpha(t.foreground, "08"))
    .role("group").accessibility_label(`Schedule of ${c.title}`)
    .child(sectionLabel(t, "Schedule"))
    .child(schedulePicker(view, t, id, form))
    .when(Boolean(quiet) && form.preset !== "none", (el) => el.child(div().id(`${id}-quiet`).text_size(11).text_color(quiet.never ? TONE.warn : t.dim).child(quiet.text)))
    .when(Boolean(form.error), (el) => el.child(problem(id, form)))
    .child(actions(view, t, id, form, "Save", "Saving…", (cx) => view.saveCrewSchedule(cx), (cx) => view.closeCrewForm(cx)));
}
