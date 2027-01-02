# Changelog

## Unreleased

## 0.5.0 — 2027-01-02

If you are upgrading from 0.3.0 or earlier, read the [v4 compatibility notice](#breaking-change-for-beta-users) before opening your files.

- Choose **Present** or press `F5` to present the current map in a read-only view. Use `Shift+F5` to start from the selected topic. Navigate by branch or hierarchy, reveal children one by one, search the outline and use the progress indicator and breadcrumbs to track your place.
- Read notes, preview images and confirm external links in the presentation. Each visible summary appears once.
- With the laser pointer on, click to point or drag to draw. Strokes stay on the map until you turn off the pointer with a right-click, the toolbar button or `L`.
- Pan and zoom, toggle fullscreen or blank the screen. Press `?` for shortcuts. `Esc` closes overlays one at a time, including notes, before returning to the original editor view and fullscreen state.

## 0.4.0 — 2027-01-01

### Breaking change for beta users

- Mini Mindmap 0.4.0 reads and writes native format v4 only, including single maps and recovery drafts. Earlier betas could write v2 for maps without summaries. Keep the previous app and your files. Choose **Keep** if offered an unreadable draft. See [compatibility](docs/file-formats.md#compatibility).

### Changes

- An empty recovery file now prompts you to keep or discard it before writing a new draft.
- Save now shares the toolbar's transparent button background. Unsaved changes retain the accent color.
- File actions and shortcuts share definitions across the menu, toolbar and keyboard. Current-tab exports and all-tab exports have separate groups.
- Added checks for v4 compatibility, desktop commands and file limits, plus a version bump command for maintainers.

## 0.3.0 — 2027-01-01

- Added topic notes, labels, web links, Markdown outline paste, a copyable AI prompt and the Slate theme.
- Grouped import and export under File. Improved suggested save names and keyboard navigation.
- Protected unsaved work during file launches and delayed clipboard operations.
