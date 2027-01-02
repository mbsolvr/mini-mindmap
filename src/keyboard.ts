import { commands as keys, shortcut } from "./commands.ts";
import { draftEditors } from "./editor.ts";
import type { MindNode } from "./types.ts";
import type React from "react";
import { findNode, findParent } from "./model.ts";

export function isComposingKey(event: {
  isComposing?: boolean;
  keyCode?: number;
  nativeEvent?: KeyboardEvent;
}): boolean {
  return !!(
    event.isComposing ||
    event.keyCode === 229 ||
    event.nativeEvent?.isComposing ||
    event.nativeEvent?.keyCode === 229
  );
}

export function isPlainEnter(event: React.KeyboardEvent<HTMLTextAreaElement>) {
  return (
    event.key === "Enter" &&
    !event.shiftKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.metaKey &&
    !isComposingKey(event)
  );
}

export function adjacentNode(
  tree: MindNode,
  key: string,
  direction: string,
  visibleKeys?: Pick<ReadonlySet<string>, "has">,
) {
  const node = findNode(tree, key);
  if (!node || (visibleKeys && !visibleKeys.has(key))) return null;
  if (direction === "ArrowLeft") {
    const parent = findParent(tree, key);
    return parent && (!visibleKeys || visibleKeys.has(parent)) ? parent : null;
  }
  if (direction === "ArrowRight")
    return node.collapsed
      ? null
      : node.children.find(
          (child) => !visibleKeys || visibleKeys.has(child.key),
        )?.key || null;
  if (direction !== "ArrowUp" && direction !== "ArrowDown") return null;
  const visible: string[] = [];
  function visit(current: MindNode) {
    if (!visibleKeys || visibleKeys.has(current.key)) visible.push(current.key);
    if (!current.collapsed) current.children.forEach(visit);
  }
  visit(tree);
  const index = visible.indexOf(key);
  if (index < 0) return null;
  return visible[index + (direction === "ArrowUp" ? -1 : 1)] || null;
}

export function deletesImage(
  node: MindNode | null,
  event: React.KeyboardEvent<HTMLTextAreaElement>,
) {
  if (
    !node?.image ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.shiftKey
  )
    return false;
  const input = event.currentTarget;
  if (input.selectionStart !== 0 || input.selectionEnd !== 0) return false;
  return event.key === "Backspace" || (event.key === "Delete" && !input.value);
}

export function workspaceShortcut(
  event: KeyboardEvent,
  active: number,
  count: number,
) {
  if (
    !(event.ctrlKey || event.metaKey) ||
    event.altKey ||
    isComposingKey(event)
  )
    return;
  const key = event.key.toLowerCase();
  if (key === "tab")
    return (active + (event.shiftKey ? -1 : 1) + count) % count;
  if (event.shiftKey) return;
  if (key === "pageup") return (active + count - 1) % count;
  if (key === "pagedown") return (active + 1) % count;
  if (/^[1-9]$/.test(key)) return key === "9" ? count - 1 : Number(key) - 1;
  const pressed = shortcut(event);
  return (["newTab", "closeTab", "newWorkspace", "open", "allTabs"] as const)
    .find((id) => keys[id].shortcut === pressed);
}

export interface ShortcutCommands {
  save: (as: boolean) => void;
  undo: () => void;
  redo: () => void;
  find: () => void;
  openMenu: (name: string) => void;
  zoom: (step: number) => void;
}

// Return true for local editor undo too: it must not reach canvas shortcuts.
export function handleEditorShortcut(
  event: KeyboardEvent,
  commands: ShortcutCommands,
): boolean {
  const modifier = event.ctrlKey || event.metaKey;
  const target = event.target;
  const pressed = shortcut(event);
  if (pressed === keys.find.shortcut) {
    event.preventDefault();
    commands.find();
    return true;
  }
  if (modifier && !event.altKey && ["+", "=", "-"].includes(event.key)) {
    event.preventDefault();
    commands.zoom(event.key === "-" ? -0.1 : 0.1);
    return true;
  }
  if (event.altKey && !modifier && !event.shiftKey) {
    const name = {
      [keys.files.shortcut]: "File",
      "Alt+E": "Edit",
      "Alt+V": "View",
      [keys.layout.shortcut]: "Structure",
      [keys.settings.shortcut]: "Settings",
    }[pressed];
    if (name) {
      event.preventDefault();
      commands.openMenu(name);
      return true;
    }
  }
  const saveAs = pressed === keys.saveAs.shortcut;
  if (saveAs || pressed === keys.save.shortcut) {
    event.preventDefault();
    if (
      target instanceof HTMLElement &&
      target.matches(
        draftEditors + ", .topic-inspector input",
      )
    ) {
      target.blur();
      queueMicrotask(() => void commands.save(saveAs));
    } else void commands.save(saveAs);
    return true;
  }
  const redo = pressed === keys.redo.shortcut || pressed === "Ctrl+Shift+Z";
  if (!redo && pressed !== keys.undo.shortcut) return false;
  if (
    target instanceof Element &&
    target.matches(
      ".tab-rename, .relation-editor, .find-bar input, .tab-switcher input, .topic-inspector input, .topic-inspector textarea",
    )
  )
    return true;
  event.preventDefault();
  if (redo) commands.redo();
  else commands.undo();
  return true;
}
