# Changelog

## Unreleased

- Make the central topic’s notes and links available from the overview.
- Let large maps zoom out from the fitted view and keep keyboard navigation available after clicking Reset view.
- Scroll the presentation outline to keep keyboard selections visible.
- Keep the current presentation view when closing shortcut help.
- Keep laser clicks from changing topics, displaying notes or activating links and images.
- Restore the original fullscreen state even when exiting during a fullscreen transition.
- Present summaries of independent topics once and omit them when all members are hidden or collapsed.

- Choose **Present** or press `F5` (`Shift+F5` from the selected topic) to present the current map in a read-only view with visual depth-first navigation, sibling/parent/child traversal, step-by-step child reveal, breadcrumbs, progress indicator, quick-jump outline search, topic notes, image lightbox preview, validated external links, manual zoom/pan, fullscreen toggle, laser pointer, black/white screen curtain, and shortcut reference (`?`).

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
