# Changelog

## Unreleased

- Choose **Present** or press `F5` to show the current map in a read-only view. Click to focus a topic, use the arrow keys to step through main branches and press `Esc` to return to the editor.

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
