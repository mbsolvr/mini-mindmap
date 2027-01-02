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
  present: { name: "Present", shortcut: "F5" },
  presentFromSelection: { name: "Present from topic", shortcut: "Shift+F5" },
  settings: { name: "Settings", shortcut: "Alt+O" },
} as const;

export function shortcut(event: KeyboardEvent) {
  const ctrl = event.ctrlKey || event.metaKey;
  if (!ctrl && !event.altKey)
    return (event.shiftKey ? "Shift+" : "") + event.key.toUpperCase();
  if (ctrl && event.altKey) return "";
  const modifier = ctrl ? "Ctrl+" : "Alt+";
  return modifier + (event.shiftKey ? "Shift+" : "") + event.key.toUpperCase();
}

export const fileMenu = {
  workspace: [
    ["newWorkspace", commands.newWorkspace],
    ["open", commands.open],
    ["save", commands.save],
    ["saveAs", commands.saveAs],
  ],
  import: [
    ["importMaps", { name: "Import as tabs…", detail: ".minimap" }],
    ["importXmind", { name: "Import XMind…", detail: ".xmind" }],
    ["pasteOutline", commands.pasteOutline],
    ["copyPrompt", { name: "Copy AI prompt" }],
  ],
  currentTab: [
    ["png", { name: "PNG", detail: ".png" }],
    ["svg", { name: "SVG", detail: ".svg" }],
    ["pdf", { name: "PDF", detail: ".pdf" }],
    ["markdown", { name: "Markdown", detail: ".md" }],
    ["exportTab", { name: "Mini Mindmap", detail: ".minimap" }],
  ],
  allTabs: [["exportXmind", { name: "XMind", detail: ".xmind" }]],
} as const;

type FileGroup = keyof typeof fileMenu;
type FileCommand = (typeof fileMenu)[FileGroup][number][0];
export type FileActions = Record<FileCommand, () => void>;

export function fileItems(group: FileGroup, actions: FileActions) {
  return fileMenu[group].map(([id, command]): [string, () => void, string?] => [
    command.name,
    actions[id],
    "shortcut" in command ? command.shortcut : "detail" in command ? command.detail : undefined,
  ]);
}
