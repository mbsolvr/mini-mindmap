# Application structure

`App.tsx` composes the workspace and coordinates selection, menus, and interactions that cross feature boundaries. `useWorkspace` owns document data and exposes operations to the UI.

- `useWorkspace` validates edits, records undo snapshots and tracks saved state. Its file actions replace a workspace, append imported tabs or mark the saved snapshot. Recovery clears history but leaves the workspace unsaved. Imports keep the save target and create one undo entry.
- `useDocumentFile` owns file operations, automatic saving, recovery and queued file launches. Rust performs filesystem writes. `useExports` coordinates the busy state, draft validation and cleanup shared by all export formats.
- `useOutlinePaste` handles canvas and new-tab paste. It discards a late clipboard response when the workspace changes or a new editor gains focus. `markdownImport.ts` parses outline structure, `markdownInline.ts` handles topic text and metadata, and `markdown.ts` writes Markdown.
- `useWorkspacePanels` owns the active panel, focus return and outside clicks. It checks pending links before replacing an editor.
- `useTopicMetadata` connects inspector drafts to workspace edits. `TopicMetadataInspector` owns the input fields.
- `xmind.ts` converts XMind sheets to/from the existing map model; `xmindXml.ts` normalizes legacy XML. `zip.ts` validates archive directories for both native and XMind files. See [file formats](file-formats.md) for storage and exchange boundaries.
- `useTopicActions` owns topic and note edits, canvas topic keys, hierarchy changes and image paste. Every edit uses the existing workspace transactions; focus changes only after a successful edit.
- `useTopicFocus` owns editor focus and keeping the selected topic visible. It preserves each tab's viewport when switching tabs.
- `useGlobalShortcuts` routes keyboard and paste events. `commands.ts` defines shared names, shortcuts and file groups. `keyboard.ts` resolves shortcuts while protecting native editing and composition. `App` supplies Escape priority and selection-specific actions. `editor.ts` validates drafts and releases editor focus before manual operations. Automatic saving uses the committed snapshot.
- `useContextMenus` owns topic, note, and canvas context-menu state and screen positioning.
- `WorkspaceToolbar` renders the top controls and adjusts their labels to the available width. `AppMenu` provides shared controls. `WorkspacePanels` renders file and tab navigation, `WorkspaceMenu` implements layout options and nested file menus. `TopicContextMenus` and `CanvasContextMenu` present the actions for the current target.
- `useCanvas`, `useNodeDrag`, and `useRelations` own their respective interaction state.
- `Presentation` (`src/components/Presentation.tsx` + `src/presentation.ts`) takes a read-only copy of the rendered map in a modal dialog. It indexes topic and floating note elements by key while copying the map. Navigation, framing and focus reuse this index until the dialog closes. It owns camera framing, manual pan/zoom, visual depth-first and hierarchy traversal, step-by-step child reveal, breadcrumbs, quick-jump outline, speaker notes, image lightbox, screen curtain, fullscreen state, and shortcut help, sharing canvas bounds with `useCanvas` and connector geometry with `BranchLayer`. `PresentationLaser` captures pointer input in a separate SVG layer. The tip, trail and pulses use screen coordinates. Completed strokes follow the stage transform until the laser is switched off. The editor keeps its selection and viewport. Presentation state stays outside `useWorkspace`, history and storage.
- `useRelationDrag` keeps curve previews outside the document and commits once on release. Changing the document or zoom cancels a gesture. Connection controls are map-space offsets from each endpoint's topic center, so moving a topic preserves its handle offset. File parsing validates both controls; export and canvas fitting include curved connections in their bounds.

## Data and desktop boundaries

`types.ts` defines the native format version. `document.ts` validates input and
`archive.ts` reads and writes native containers. `limits.ts` defines document,
editing, import, clipboard and archive caps. `parseBudget.ts` tracks the cost of
nested structures and entire workspaces. See [file formats](file-formats.md).

`TauriCommands` in `src/env.d.ts` maps each registered command to its payload
and resolved value. `src/tauri.ts` and direct calls through the window bridge
share this type. Rust validates incoming values independently. The clipboard
commands read outline text (`read_text`) and copy images (`copy_png`).
Read failures use `CLIPBOARD_READ_FAILED` for browser fallback and
`CLIPBOARD_TOO_LARGE` for a terminal size rejection.

## Offline agent skill

`skills/mini-mindmap/SKILL.md` guides an agent through knowledge design, research, conversation synthesis, visual explanations and revisions. The helper source lives in `scripts/skill/` and reuses the Markdown parser, search, topic operations, summaries, relations and native archive code. It has no connection to the live editor, Tauri, recovery data, history or save target.

`scripts/build-skill.mjs` bundles `scripts/skill/minimap.mjs` and its dependencies with esbuild directly into the self-contained `skills/mini-mindmap/scripts/minimap.mjs` alongside its license notices, and packages `build/mini-mindmap-skill.zip`. Both `skills/mini-mindmap/` (for direct Git/folder installs) and the ZIP archive are portable outside the repository with Node.js 20+.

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

See [UI conventions](ui-design.md) for dimensions, colors, focus behavior and browser checks. The theme rules override structural defaults. Keep this order when adding styles. Add geometry and interaction rules to the owning module and palette changes to `themes.css`.

## Verification

Run `npm run test:all` and `npm run build` after changes to editing or workspace coordination. The browser tests cover focus, image paste, drag and group operations, undo, file workflows, menus, themes, and export. They use a simulated Tauri bridge; native clipboard and platform dialogs still require desktop validation. See [performance measurements](performance.md) for browser performance tests.

See [testing](testing.md) for the stability scenarios and their limits. English strings remain the source messages; `locales/zh.ts`, `locales/ja.ts`, and `locales/ko.ts` contain translations. Catalog tests require the same keys in every translation, and language preferences are validated before use.
