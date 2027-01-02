# Workspace UI conventions

## Reuse existing controls

Use `ToolButton` for toolbar controls and `MenuActions` for menu rows. Define
shared names and shortcuts in `src/commands.ts`. Labels double as translation
and icon keys. Give icon-only controls a translated accessible name and title.
Keep the action name stable when its visible state changes.

## Dimensions and colors

The shared properties on `main` in `src/styles/workspace.css` set the dimensions
below. Keep the import order in `src/style.css`. Theme palettes belong in
`src/styles/themes.css`. Changing a palette must preserve node geometry.

| Element | Rule |
| --- | --- |
| Toolbar and Find | 40 px minimum container height, 4 px padding, 2 px gap |
| Toolbar button | `--control-size` 30 px high and at least as wide, `--control-radius` 8 px |
| Bottom tabs | Use 6 px corners to match the adjacent controls. Keep the 2 px accent along the top of the active tab. |
| Icons | `--control-icon` 16 px on controls and headings, 14 px in menu rows |
| Text | `--control-font` follows the system font adjustment with a 12 px floor. Content uses its own font setting. |
| Panels | `--panel-radius` 12 px, `--panel-gap` 8 px below the trigger row. File rows use 8 px vertical and 10 px horizontal padding. |
| Layers | Toolbar at 10, Find and workspace panels at `--panel-layer` 12, submenus inside the panel stacking context. Use native dialogs for modal interaction. |

Use `--ui-base` for the workspace and `--ui-surface` for panels. Use
`--ui-text`, `--ui-muted`, `--ui-border`, `--ui-hover` and `--ui-accent` for
content and state. Use `--island-shadow` for the floating toolbar and Find.

## Interaction and review

- Save shares the transparent background and borderless treatment of its neighbors. Use accent text for unsaved changes, the saved icon and label for completion, and the common hover and focus styles.
- Keep a visible 2 px focus ring. Use native disabled buttons, `aria-expanded`
  for toggles and `aria-pressed` for active choices. Keep disabled items out of keyboard navigation.
- Show one workspace panel at a time. A submenu previews on hover, closes when the pointer moves to another row, and accepts Right to enter. Left or Escape returns to its trigger. Closing the main panel returns focus to the topic when available.
- **File → Import** lists Mini Mindmap and XMind files, followed by **Paste outline as tab** with its `Ctrl+Shift+V` shortcut.
- Commit drafts before changing context. An invalid link keeps its editor open. Preserve IME composition and text field undo.
- Keep controls usable when translated labels grow. The toolbar measures available width, wraps at 880 px and hides the Save text at 720 px. Keep the accessible name and icon.
- Respect reduced motion for canvas animation. Check positions in SVG and PDF after changing topic geometry.
- Present opens a window-filling modal after draft validation. Leave collapsed content hidden. Block editor shortcuts, paste and dragging.
- Keep focus on the current topic or overview after resetting the view or confirming a link. Allow zooming out even when the fitted view starts below 20%.
- Show the breadcrumbs and bottom controls on pointer movement, keyboard navigation and touch. Laser clicks on the map must not navigate or activate notes, images or links. After 5 px of movement, draw a stroke instead of a pulse. Keep strokes anchored to the map across view changes. With reduced motion, skip the trail and pulse. Right-click, `L` or the laser button clears all strokes, turns off the laser and restores focus to the current topic or overview.
- Keep the highlighted result visible during outline searches. Clicking outside shortcut help closes it without moving the camera.
- Escape closes one overlay at a time before exiting, including the topic note. Finish pending fullscreen changes before restoring the original window state.
- Run `python tests/ui_smoke.py --scenario workspace` with Chrome and ChromeDriver. It checks the computed toolbar geometry, theme switches, translated menus, large fonts and recovery. Run `metadata` for draft handling and `zoom` for viewport changes.
