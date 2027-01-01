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
  if (["t", "w", "n", "o", "k"].includes(key)) return key;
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
  if (
    modifier &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "f"
  ) {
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
      f: "File",
      e: "Edit",
      v: "View",
      s: "Structure",
      o: "Settings",
    }[event.key.toLowerCase()];
    if (name) {
      event.preventDefault();
      commands.openMenu(name);
      return true;
    }
  }
  if (modifier && !event.altKey && event.key.toLowerCase() === "s") {
    event.preventDefault();
    if (
      target instanceof HTMLElement &&
      target.matches(
        ".tab-rename, .relation-editor, .node-text textarea, .floating-note textarea, .summary-text, .topic-inspector textarea, .topic-inspector input",
      )
    ) {
      target.blur();
      queueMicrotask(() => void commands.save(event.shiftKey));
    } else void commands.save(event.shiftKey);
    return true;
  }
  if (
    modifier &&
    !event.altKey &&
    target instanceof Element &&
    target.matches(
      ".tab-rename, .relation-editor, .find-bar input, .tab-switcher input, .topic-inspector input, .topic-inspector textarea",
    ) &&
    (event.key.toLowerCase() === "z" ||
      (!event.shiftKey && event.key.toLowerCase() === "y"))
  )
    return true;
  if (modifier && !event.altKey && event.key.toLowerCase() === "z") {
    event.preventDefault();
    event.shiftKey ? commands.redo() : commands.undo();
    return true;
  }
  if (
    modifier &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "y"
  ) {
    event.preventDefault();
    commands.redo();
    return true;
  }
  return false;
}
