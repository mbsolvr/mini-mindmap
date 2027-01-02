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
- Commit drafts before changing context. An invalid link keeps its editor open. Preserve IME composition and text field undo.
- Keep controls usable when translated labels grow. The toolbar measures available width, wraps at 880 px and hides the Save text at 720 px. Keep the accessible name and icon.
- Respect reduced motion for canvas animation. Check positions in SVG and PDF after changing topic geometry.
- Present opens a window-filling modal (with optional system fullscreen via `F`/`F11`) after draft validation. Leave collapsed content hidden and keep editor shortcuts, paste and dragging out of this view. Focus follows the topic. Allow zooming out from the fitted view even when a large map starts below 20%. Reset view returns focus to the current topic or the overview before its button becomes disabled. Images, note badges and external links remain accessible in read-only overlays. Laser clicks on the map must leave focus, notes, images and links alone. Return focus to the presentation after a link confirmation. Pointer movement reveals the breadcrumbs and bottom controls. Keep them available during keyboard navigation and on touch screens. Finish any pending fullscreen transition before restoring the original window state on exit. Keep the highlighted result in view when navigating the outline from the search field. Dismissing the shortcut help by clicking its backdrop preserves the current view. Escape dismisses active overlays (lightbox, screen curtain, shortcut help, quick-jump outline) before returning to the editor.
- Run `python tests/ui_smoke.py --scenario workspace` with Chrome and ChromeDriver. It checks the computed toolbar geometry, theme switches, translated menus, large fonts and recovery. Run `metadata` for draft handling and `zoom` for viewport changes.
