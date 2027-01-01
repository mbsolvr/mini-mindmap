// Labels are translation and icon keys. Ctrl also accepts Command on macOS.
export const commands = {
  newWorkspace: { name: "New workspace", shortcut: "Ctrl+N" },
  open: { name: "Open…", shortcut: "Ctrl+O" },
  save: { name: "Save", shortcut: "Ctrl+S" },
  saveAs: { name: "Save As…", shortcut: "Ctrl+Shift+S" },
  pasteOutline: { name: "Paste outline as tab", shortcut: "Ctrl+Shift+V" },
  newTab: { name: "New tab", shortcut: "Ctrl+T" },
  closeTab: { name: "Close tab", shortcut: "Ctrl+W" },
  allTabs: { name: "All tabs", shortcut: "Ctrl+K" },
  undo: { name: "Undo", shortcut: "Ctrl+Z" },
  redo: { name: "Redo", shortcut: "Ctrl+Y" },
  find: { name: "Find in map", shortcut: "Ctrl+F" },
  files: { name: "Workspace files", shortcut: "Alt+F" },
  layout: { name: "Layout", shortcut: "Alt+S" },
  settings: { name: "Settings", shortcut: "Alt+O" },
} as const;

export function shortcut(event: KeyboardEvent) {
  const ctrl = event.ctrlKey || event.metaKey;
  if ((!ctrl && !event.altKey) || (ctrl && event.altKey)) return "";
  const modifier = ctrl ? "Ctrl+" : "Alt+";
  return modifier + (event.shiftKey ? "Shift+" : "") + event.key.toUpperCase();
}
