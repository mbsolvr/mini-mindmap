import { test } from "node:test";
import assert from "node:assert/strict";
import { commands, fileItems, fileMenu, shortcut } from "../src/commands.ts";
import { adjacentNode, isPlainEnter, deletesImage, workspaceShortcut } from "../src/keyboard.ts";
const tree = { key: "r", children: [{ key: "a", collapsed: true, children: [{ key: "hidden", children: [] }] }, { key: "b", children: [] }] };

test("workspace shortcuts wrap and never interrupt IME or AltGr", () => {
  const command = (key, options = {}) => workspaceShortcut({ key, ctrlKey: true, ...options }, 0, 4);
  assert.equal(command("Tab", { shiftKey: true }), 3);
  assert.equal(command("PageUp"), 3);
  assert.equal(command("PageDown"), 1);
  assert.equal(command("9"), 3);
  assert.equal(command("1"), 0);
  assert.equal(command("K", { ctrlKey: false, metaKey: true }), "allTabs");
  for (const options of [{ altKey: true }, { isComposing: true }, { keyCode: 229 }, { ctrlKey: false }, { shiftKey: true }])
    assert.equal(command("w", options), undefined);
});

test("plain Enter excludes modifiers and IME composition", () => {
  assert.equal(isPlainEnter({ key: "Enter" }), true);
  assert.equal(isPlainEnter({ key: "Enter", shiftKey: true }), false);
  assert.equal(isPlainEnter({ key: "Enter", nativeEvent: { isComposing: true } }), false);
  assert.equal(isPlainEnter({ key: "Enter", ctrlKey: true }), false);
  assert.equal(isPlainEnter({ key: "Enter", keyCode: 229 }), false);
  assert.equal(isPlainEnter({ key: "Enter", nativeEvent: { keyCode: 229 } }), false);
});

test("keyboard navigation respects hierarchy and collapsed branches", () => {
  assert.equal(adjacentNode(tree, "r", "ArrowRight"), "a");
  assert.equal(adjacentNode(tree, "a", "ArrowLeft"), "r");
  assert.equal(adjacentNode(tree, "a", "ArrowDown"), "b");
  assert.equal(adjacentNode(tree, "b", "ArrowUp"), "a");
  assert.equal(adjacentNode(tree, "a", "ArrowRight"), null);
  assert.equal(adjacentNode(tree, "missing", "ArrowDown"), null);
});

test("backspace removes an image only at the start of the text with no selection or modifiers", () => {
  const node = { image: { src: "data" } };
  const event = { key: "Backspace", currentTarget: { value: "文字", selectionStart: 0, selectionEnd: 0 } };
  assert.equal(deletesImage(node, event), true);
  assert.equal(deletesImage(node, { ...event, ctrlKey: true }), false);
  assert.equal(deletesImage(node, { ...event, currentTarget: { ...event.currentTarget, selectionEnd: 1 } }), false);
  assert.equal(deletesImage(node, { ...event, currentTarget: { ...event.currentTarget, selectionStart: 1, selectionEnd: 1 } }), false);
  assert.equal(deletesImage(node, { ...event, key: "Delete" }), false);
  assert.equal(deletesImage(node, { ...event, key: "Delete", currentTarget: { value: "", selectionStart: 0, selectionEnd: 0 } }), true);
});

test("manual commands validate links before releasing the active editor", async (t) => {
  const { commitEditor } = await import("../src/editor.ts");
  const previous = { document: globalThis.document, HTMLElement: globalThis.HTMLElement };
  const events = [];
  class Editor {
    matches(selector) { return selector.includes(this.kind); }
    blur() { events.push("blur"); }
  }
  const target = new Editor();
  globalThis.HTMLElement = Editor;
  globalThis.document = { activeElement: target };
  t.after(() => Object.assign(globalThis, previous));
  target.kind = ".tab-rename";
  assert.equal(commitEditor(() => false), false);
  assert.deepEqual(events, []);
  assert.equal(commitEditor(() => { events.push("link"); return true; }), true);
  assert.deepEqual(events, ["link", "blur"]);
  target.kind = ".find-bar input";
  assert.equal(commitEditor(), true);
  assert.equal(events.length, 2);
  assert.equal(commitEditor(() => true, target), true);
  assert.equal(events.length, 3);
});

test("global shortcuts commit editing before save and preserve local rename undo", async () => {
  const { handleEditorShortcut } = await import('../src/keyboard.ts');
  const previous = { Element: globalThis.Element, HTMLElement: globalThis.HTMLElement };
  const calls = [];
  class Editor {
    matches(selector) { return selector.includes(this.kind); }
    blur() { calls.push('blur'); }
  }
  globalThis.Element = globalThis.HTMLElement = Editor;
  const commands = { save: as => calls.push(['save', as]), undo: () => calls.push('undo'), redo: () => calls.push('redo'), openMenu: name => calls.push(name) };
  const editor = new Editor(); editor.kind = '.node-text textarea';
  const event = { key: 's', ctrlKey: true, shiftKey: false, target: editor, preventDefault() { calls.push('prevent'); } };
  try {
    assert.equal(handleEditorShortcut(event, commands), true);
    assert.deepEqual(calls, ['prevent', 'blur']);
    await Promise.resolve();
    assert.deepEqual(calls, ['prevent', 'blur', ['save', false]]);
    calls.length = 0; editor.kind = '.tab-rename';
    assert.equal(handleEditorShortcut({ ...event, key: 'z' }, commands), true);
    assert.deepEqual(calls, []);
    editor.kind = '.node-text textarea';
    handleEditorShortcut({ ...event, key: 'z' }, commands);
    handleEditorShortcut({ ...event, key: 'z', shiftKey: true }, commands);
    assert.deepEqual(calls, ['prevent', 'undo', 'prevent', 'redo']);
  } finally { Object.assign(globalThis, previous); }
});

test("find uses Ctrl or Command and leaves undo inside the search field", async () => {
  const { handleEditorShortcut } = await import("../src/keyboard.ts");
  const previous = globalThis.Element;
  globalThis.Element = class { matches(selector) { return selector.includes(".find-bar input"); } };
  try {
    let opened = 0;
    const commands = { find() { opened++; } };
    const event = { key: "F", target: new Element(), ctrlKey: true, preventDefault() {} };
    assert.equal(handleEditorShortcut(event, commands), true);
    assert.equal(handleEditorShortcut({ ...event, ctrlKey: false, metaKey: true }, commands), true);
    assert.equal(handleEditorShortcut({ ...event, altKey: true }, commands), false);
    assert.equal(handleEditorShortcut({ ...event, shiftKey: true }, commands), false);
    assert.equal(opened, 2);
    assert.equal(handleEditorShortcut({ ...event, key: "z", preventDefault: assert.fail }, commands), true);
  } finally { globalThis.Element = previous; }
});

test("navigation excludes hidden summary topics and their children in every direction", () => {
  const map = { key: "r", children: [{ key: "s", children: [{ key: "child", children: [] }] }, { key: "b", children: [] }] };
  const visible = new Set(["r", "b"]);
  assert.equal(adjacentNode(map, "r", "ArrowRight", visible), "b");
  assert.equal(adjacentNode(map, "r", "ArrowDown", visible), "b");
  assert.equal(adjacentNode(map, "b", "ArrowUp", visible), "r");
  assert.equal(adjacentNode(map, "s", "ArrowDown", visible), null);
});

test("zoom shortcuts accept plus, equals and keypad keys with Ctrl or Command and reject Alt", async () => {
  const { handleEditorShortcut } = await import('../src/keyboard.ts');
  const previous = { Element: globalThis.Element, HTMLElement: globalThis.HTMLElement };
  globalThis.Element = globalThis.HTMLElement = class {};
  try {
    for (const modifier of ['ctrlKey', 'metaKey']) {
      for (const [key, code, shiftKey, step] of [
        ['+', 'Equal', true, 0.1], ['=', 'Equal', false, 0.1],
        ['+', 'NumpadAdd', false, 0.1], ['-', 'Minus', false, -0.1], ['-', 'NumpadSubtract', false, -0.1],
      ]) {
        let prevented = false, zoom;
        const event = { key, code, shiftKey, [modifier]: true, preventDefault() { prevented = true; } };
        assert.equal(handleEditorShortcut(event, { zoom: step => { zoom = step; } }), true);
        assert.equal(prevented, true);
        assert.equal(zoom, step);
      }
    }
    for (const event of [{ key: '+' }, { key: '-', ctrlKey: true, altKey: true }, { key: '_', ctrlKey: true }]) {
      assert.equal(handleEditorShortcut(event, { zoom() { assert.fail('unexpected zoom'); } }), false);
    }
  } finally { Object.assign(globalThis, previous); }
});

test("displayed shortcuts are unique and dispatch workspace commands by identity", () => {
  const seen = new Set();
  for (const [id, command] of Object.entries(commands)) {
    const parts = command.shortcut.split("+");
    const event = { key: parts.at(-1).toLowerCase(), metaKey: parts.includes("Ctrl"),
      altKey: parts.includes("Alt"), shiftKey: parts.includes("Shift") };
    assert.equal(shortcut(event), command.shortcut);
    assert.ok(!seen.has(command.shortcut), command.shortcut);
    seen.add(command.shortcut);
    if (["newWorkspace", "open", "newTab", "closeTab", "allTabs"].includes(id))
      assert.equal(workspaceShortcut(event, 0, 4), id);
  }
});

test("file menu routes each command once and keeps workspace exports separate", () => {
  const ids = Object.values(fileMenu).flat().map(([id]) => id);
  assert.equal(new Set(ids).size, ids.length);
  const actions = Object.fromEntries(ids.map(id => [id, () => id]));
  const run = group => fileItems(group, actions).map(([, invoke]) => invoke());
  assert.deepEqual(run("workspace"), ["newWorkspace", "open", "save", "saveAs"]);
  assert.deepEqual(run("import"), ["importMaps", "importXmind", "pasteOutline", "copyPrompt"]);
  assert.deepEqual(run("currentTab"), ["png", "svg", "pdf", "markdown", "exportTab"]);
  assert.deepEqual(run("allTabs"), ["exportXmind"]);
});
