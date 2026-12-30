// What check-ui.cjs and check-control-room-integration.cjs share: the real t3-project page in a fake kit and `herdr`, its
// FileBrowser, panel focus and panel stubbed. Not a check itself, so its name doesn't start with check.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { elements, find, fire, strings } = require("../../shared/check-kit.js");

const dir = __dirname;

// Minimal ESM-to-CJS module loader so each mod file runs in its own scope with fake `herdr`/`gpui-*`.
function loadMod(env, file = "") {
  const cache = new Map();
  const el = elements();
  const makeInput = (opts = {}) => {
    let val = opts.value ?? "";
    const handlers = {};
    return {
      value: () => val,
      set_value: (v) => { val = String(v ?? ""); },
      on: (ev, fn) => { handlers[ev] = fn; },
      emit: (ev, cx) => handlers[ev]?.({}, cx),
      focus: () => {},
      release: () => {},
    };
  };
  const builtins = {
    "gpui-kit": {
      View: class View {},
      div: () => el("div"),
      svg: (src) => el("svg", src),
      image: (src) => el("image", src),
    },
    "gpui-base": {
      v_flex: () => el("v_flex"),
      h_flex: () => el("h_flex"),
      Popover: { new: (id) => el("Popover").id(id) },
      Popup: { new: (id, child) => el("Popup").id(id).child(child) },
      InputState: { new: makeInput },
      Input: { new: (state) => el("Input", state) },
      TextareaState: { new: makeInput },
      Textarea: { new: (state) => el("Textarea", state) },
      EditorState: { new: makeInput },
      Editor: { new: (state) => el("Editor", state) },
      TextView: { markdown: (id, text) => el("markdown", text).id(id) },
    },
    net: { default: { connect: async (host, port) => { if (!env.connect) throw new Error("no browserd in a check"); return env.connect(host, port); } } },
    herdr: { appHome: () => "/app", keys: () => [], shared: () => null, setShared: () => {}, window: () => ({ platform: "macos", active: true }), ...env.herdr },
  };

  function resolve(file) {
    if (file in builtins) return builtins[file];
    const abs = path.resolve(dir, file);
    if (cache.has(abs)) return cache.get(abs);
    if (file === "./fb/fb-view.js") {
      const stub = {
        FileBrowser: class FileBrowser {
          constructor(opts = {}) {
            this.adapter = opts.adapter ?? {};
            this.listFocus = { focus() {}, is_focused: () => true };
            this.roots = [];
            this.rows = [];
            this.state = { preview: null, sel: null, query: "" };
          }
          _find(id, list = this.roots) {
            for (const n of list ?? []) {
              if (n.id === id) return n;
              if (n.children?.length) {
                const hit = this._find(id, n.children);
                if (hit) return hit;
              }
            }
            return null;
          }
          rebuildRows() {
            const flat = [];
            const walk = (xs) => { for (const n of xs ?? []) { flat.push({ id: n.id, isFolder: n.kind === "folder", node: n }); walk(n.children); } };
            walk(this.roots);
            this.rows = flat;
            if (this.state.preview && !this._find(this.state.preview.id)) {
              this.state = { ...this.state, preview: null };
            }
          }
          setRoots(roots) {
            this.roots = roots ?? [];
            const prevId = this.state.preview?.id ?? null;
            this.rebuildRows();
            if (prevId && !this.state.preview) this.adapter.onClosePreview?.();
          }
          isExpanded() { return Boolean(this.state.preview?.expanded); }
          isPreviewOpen() { return Boolean(this.state.preview); }
          previewNode() { return this.state.preview ? this._find(this.state.preview.id) : null; }
          selectedNode() { return this.state.sel ? this._find(this.state.sel) : null; }
          setExpanded(v) { if (this.state.preview) this.state.preview = { ...this.state.preview, expanded: Boolean(v) }; }
          setPreviewMode(m) { if (this.state.preview) this.state.preview = { ...this.state.preview, mode: m }; }
          setPreviewText() {}
          closePreview(cx) { this.state.preview = null; this.adapter.onClosePreview?.(cx); }
          openPreview(nodeOrId, _cx, opts = {}) {
            const id = typeof nodeOrId === "string" ? nodeOrId : nodeOrId?.id;
            if (!id) return;
            env.openedPreviews?.push(id);
            this.state.sel = id;
            this.state.preview = { id, expanded: Boolean(opts.expanded), mode: opts.mode ?? "preview" };
          }
          canAct(id, node) { return this.adapter.canAct?.(id, node) ?? resolve("./fb/fb-actions.js").defaultCanAct(id, node, { machine: this.adapter.machine?.() ?? null }); }
          runAction(id, node) { if (this.canAct(id, node)) (env.actions ??= []).push([id, node.path]); }
          focusList() {}
          release() {}
          key() { return false; }
          renderFilterBar() { return el("div").id("t3-fb-filter-stub"); }
          renderTree() { return el("div").id("t3-fb-tree-stub"); }
          renderRow(_t, row, i) { return el("div").id(`t3-fb-row-stub-${i}`).child(row?.node?.name ?? ""); }
          renderEmpty() { return el("div").id("t3-fb-empty-stub"); }
          renderActionBar() { return el("div").id("t3-fb-actions-stub"); }
          renderPreviewPane(_t, node, preview, cx) {
            const custom = this.adapter.renderPreview?.(node, { preview }, THEME, cx);
            if (custom) return custom;
            return el("div").id("t3-fb-preview-stub").child(node?.name ?? "");
          }
          render() { return el("FileBrowser"); }
        },
      };
      cache.set(abs, stub);
      return stub;
    }
    if (file === "./panel-focus.js") {
      const stub = { watchPanelFocus() {} };
      cache.set(abs, stub);
      return stub;
    }
    if (file === "./panel.js") {
      const stub = { closeSurface: () => env.runs.push(["closeSurface", {}]) };
      cache.set(abs, stub);
      return stub;
    }

    let code = fs.readFileSync(abs, "utf8");
    // Transform ES module imports & exports into CommonJS inside isolated function wrapper.
    const exportedFns = [];
    code = code
      .replace(/import\s+default\s+(\w+)\s+from\s+["']([^"']+)["'];?/g, 'const $1 = __req("$2").default;')
      .replace(/import\s+\{([\s\S]*?)\}\s+from\s+["']([^"']+)["'];?/g, (_, names, mod) => {
        const mapped = names
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
          .map((s) => s.replace(/\s+as\s+/, ": "))
          .join(", ");
        return `const { ${mapped} } = __req("${mod}");`;
      })
      .replace(/export\s+default\s+class\s+(\w+)/g, "class $1")
      .replace(/import\s+(\w+)\s+from\s+["']([^"']+)["'];?/g, 'const $1 = __req("$2").default;')
      .replace(/export\s+class\s+(\w+)/g, (_, name) => { exportedFns.push(name); return `class ${name}`; })
      .replace(/export\s+(async\s+)?function\s+(\w+)/g, (_, a, name) => { exportedFns.push(name); return `${a || ""}function ${name}`; })
      .replace(/export\s+const\s+(\w+)/g, "const $1 = exports.$1")
      .replace(/export\s+\{([^}]+)\};?/g, (_, names) =>
        names
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
          .map((n) => `exports.${n} = ${n};`)
          .join("\n"),
      );
    if (exportedFns.length) code += "\n" + exportedFns.map((n) => `exports.${n} = ${n};`).join("\n");
    if (/class Project extends View/.test(code)) code += "\nexports.default = Project;";

    const exports = {};
    cache.set(abs, exports);
    const fn = vm.runInNewContext(`(function(exports, __req) {\n${code}\n})`, {
      console, Date, Math, Number, String, Array, Object, JSON, RegExp, Boolean, Set, Map, Promise, encodeURIComponent,
      setTimeout, clearTimeout, window: { mouse_position: () => ({ x: 0, y: 0 }), viewport_size: () => ({ width: 1000, height: 800 }) },
    }, { filename: abs });
    fn(exports, (req) => {
      if (req in builtins) return builtins[req];
      const next = path.relative(dir, path.resolve(path.dirname(abs), req));
      return resolve("./" + next);
    });
    return exports;
  }

  return file ? resolve(file) : resolve("./main.js").default;
}

const THEME = {
  background: "#17191d", popover: "#1d2026", chrome: "#111315", foreground: "#eeeeee",
  muted: "#aaaaaa", dim: "#777777", border: "#2a2e38", input: "#232730",
  accent: "#5e9eff", working: "#5e9eff", solid: "#eeeeee", solid_foreground: "#111111", raised: "#252932",
};

/** A view's cx; `settled` waits for what the page started outside this process. */
function makeCx(settled = async () => {}) {
  const cx = {
    focus_handle: () => ({ focus() {}, is_focused: () => true }),
    timer: { every: () => {}, after: () => {} },
    spawn: (fn) => { Promise.resolve().then(() => fn(cx)); },
    notify: () => {},
    stop_propagation: () => {},
    write_to_clipboard: (text) => { cx.copied = text; },
    copied: "",
    flush: async () => {
      for (let i = 0; i < 16; i++) { await settled(); await new Promise((r) => setImmediate(r)); }
    },
  };
  return cx;
}

/** The hover label of control `id`, its card as drawn while the pointer rests on it; null when it has none. */
function labelCard(view, id, cx) {
  const later = [], hover = { ...cx, timer: { every: () => ({ cancel() {} }), after: (_ms, fn) => { const w = { fn, cancel() { w.gone = true; } }; later.push(w); return w; } } };
  const over = (on) => {
    const tree = view.render(cx), wrap = find(tree, `tip-over-${id}`);
    if (!wrap) return false;
    fire(find(tree, id), "on_hover", on, hover);
    fire(wrap, "on_hover", on, hover);
    later.splice(0).forEach((w) => w.gone || w.fn(hover));
    return true;
  };
  if (!over(true)) return null;
  const card = find(view.render(cx), `tip-${id}`).items[1] ?? null;
  over(false);
  return card;
}
const labelOf = (view, id, cx) => { const card = labelCard(view, id, cx); return card && strings(card).join(""); };

module.exports = { loadMod, makeCx, labelCard, labelOf, THEME };
