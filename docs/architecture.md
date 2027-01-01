# Application structure

`App.tsx` composes the workspace and coordinates selection, menus, and interactions that cross feature boundaries. Workspace data has one owner: `useWorkspace`. UI components call commands rather than keeping their own copies of document data.

- `useWorkspace` validates edits, records undo snapshots and tracks saved state. Its file actions replace a workspace, append imported tabs or mark the saved snapshot. Recovery clears history but leaves the workspace unsaved. Imports keep the save target and create one undo entry.
- `useDocumentFile` owns file operations, automatic saving, recovery and queued file launches. Rust performs filesystem writes. `useExports` coordinates the busy state, draft validation and cleanup shared by all export formats.
- `useOutlinePaste` handles canvas and new-tab paste. It discards a late clipboard response when the workspace changes or a new editor gains focus. `markdownImport.ts` parses outline structure, `markdownInline.ts` handles topic text and metadata, and `markdown.ts` writes Markdown.
- `useTopicMetadata` connects inspector drafts to workspace edits. `TopicMetadataInspector` owns the input fields.
- `xmind.ts` converts XMind sheets to/from the existing map model; `xmindXml.ts` normalizes legacy XML. `zip.ts` validates archive directories for both native and XMind files. See [file formats](file-formats.md) for storage and exchange boundaries.
- `useTopicActions` owns topic and note edits, hierarchy changes, and image paste. Every edit uses the existing workspace transactions; focus changes only after a successful edit.
- `useTopicFocus` owns editor focus and keeping the selected topic visible. It preserves each tab's viewport when switching tabs.
- `useGlobalShortcuts` routes keyboard and paste events. `keyboard.ts` maps the shortcuts. `App` supplies Escape priority and selection-specific actions. `editor.ts` validates drafts and releases editor focus before manual operations. Automatic saving uses the committed snapshot.
- `useContextMenus` owns topic, note, and canvas context-menu state and screen positioning.
- `WorkspaceToolbar` renders the top controls and adjusts their labels to the available width. `AppMenu` provides shared controls. `WorkspacePanels` renders file and tab navigation, `WorkspaceMenu` groups layout and export actions, and `TopicContextMenus` handles topic-specific actions.
- `useCanvas`, `useNodeDrag`, and `useRelations` own their respective interaction state.
- `useRelationDrag` keeps curve previews outside the document and commits once on release. Changing the document or zoom cancels a gesture. Connection controls are map-space offsets from each endpoint's topic center, so moving a topic preserves its handle offset. File parsing validates both controls; export and canvas fitting include curved connections in their bounds.

## Styles

`style.css` is the stylesheet entry point. Its imports are ordered:

1. `base.css`: document defaults and basic controls.
2. `canvas.css`: nodes, connectors, layouts, movement, and preview.
3. `workspace.css` defines the workspace frame, toolbar and outline.
4. `menus.css` styles the menus, file panel and tab switcher.
5. `tab-bar.css` styles the bottom tabs, status and zoom controls.
6. `topic-panels.css` styles the context menu, inspector and panel overrides.
7. `themes.css` applies workspace and canvas palettes and themed controls.
8. `dialogs.css` styles settings and confirmation dialogs.
9. `print.css` defines the printable document and print media rules.

The theme rules override structural defaults. Keep this order when adding styles. Add geometry and interaction rules to the owning module and palette changes to `themes.css`.

## Verification

Run `npm run test:all` and `npm run build` after changes to editing or workspace coordination. The browser tests cover focus, image paste, drag and group operations, undo, file workflows, menus, themes, and export. They use a simulated Tauri bridge; native clipboard and platform dialogs still require desktop validation. See [performance measurements](performance.md) for browser performance tests.

See [testing](testing.md) for the stability scenarios and their limits. English strings remain the source messages; `locales/zh.ts`, `locales/ja.ts`, and `locales/ko.ts` contain translations. Catalog tests require the same keys in every translation, and language preferences are validated before use.
