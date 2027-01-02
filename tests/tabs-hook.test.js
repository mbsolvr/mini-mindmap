import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadHook } from "./helpers/hooks.mjs";
import { tabWithTree } from '../src/model.ts';

test('closing a tab uses its stable identity after edits and keeps the active document when reordered', async () => {
  let closeKey = null, selection = null;
  const original = { frame: globalThis.requestAnimationFrame, document: globalThis.document, element: globalThis.HTMLElement };
  const hooks = { useState: () => [closeKey, value => { closeKey = value; }] };
  globalThis.requestAnimationFrame = fn => fn();
  globalThis.document = { activeElement: null };
  globalThis.HTMLElement = class {};
  try {
    const { useTabs } = await loadHook(new URL("../src/hooks/useTabs.ts", import.meta.url), hooks);
    const tab = text => ({ tree: { key: text, text, children: [] } });
    const first = tab('first'), second = tab('second'), third = tab('third');
    const workspaceRef = { current: { active: 1, tabs: [first, second, third] } };
    const render = () => useTabs({ workspace: workspaceRef.current, workspaceRef, commit: next => { workspaceRef.current = next; return true; }, selectOne: key => { selection = key; }, setFocusTarget() {}, cancelRelation() {}, t: text => text });
    render().reorderTab(0, 3);
    assert.deepEqual(workspaceRef.current.tabs, [second, third, first]);
    assert.equal(workspaceRef.current.active, 0);
    render().closeTab(0);
    workspaceRef.current.tabs[0] = tabWithTree(second, { ...second.tree, text: 'edited while confirming' });
    const hook = render();
    assert.equal(hook.closeTarget.tree.text, 'edited while confirming');
    hook.confirmCloseTab();
    assert.deepEqual(workspaceRef.current.tabs, [third, first]);
    assert.equal(selection, 'third');
  } finally {
    globalThis.requestAnimationFrame = original.frame;
    globalThis.document = original.document;
    globalThis.HTMLElement = original.element;
  }
});
