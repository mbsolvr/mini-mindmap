# Mini Mindmap

**English** | [简体中文](README.zh-CN.md)

<img src="src-tauri/icons/tree-icon-128.png" alt="Mini Mindmap icon" width="96" height="96">

A simple, local-first mind map app for Linux, macOS, and Windows.

[Download](https://github.com/mbsolvr/mini-mindmap/releases) · [Report an issue](https://github.com/mbsolvr/mini-mindmap/issues)

![Illustrative preview of a mind map in the Midnight theme](docs/images/midnight-theme-preview.png)

*Illustrative preview of the Midnight theme.*

## Features

- **Local-first** — Create and edit maps without an account or internet connection.
- **Flexible maps** — Add topics, independent topics, floating notes, images, and links.
- **Multiple layouts** — Organize ideas with mind maps, logic charts, organizational charts, and fishbone diagrams.
- **Connections** — Link topics, add labels, and drag two control handles to shape each curve.
- **Summaries** — Group selected topics with a bracket and an editable summary.
- **Workspaces** — Keep several maps in tabs, each with its own canvas position and zoom.
- **Presentations** — Walk through the current map in a read-only view. Click a topic to focus on it or step through the main branches.
- **Your files** — Save maps and workspaces as `.minimap` files, with auto-save and recovery for unsaved changes.
- **Export** — Share maps as Markdown, SVG, PNG, or PDF.
- **XMind exchange** — Import modern or XMind 8 workbooks with **File → Import → Import XMind**. Choose **File → Export → XMind** to export all tabs as a modern `.xmind` workbook. See [file formats and exchange limits](docs/file-formats.md).
- **Personalize** — Choose the Default, Slate, or cyberpunk-inspired Midnight theme, adjust fonts and interface sizes, and use English, Simplified Chinese, Japanese, or Korean. The interface follows your system language unless you choose one in Settings.

## Installation

Download a package for your platform from [Releases](https://github.com/mbsolvr/mini-mindmap/releases):

- **Linux:** `.deb` or `.AppImage` for x86-64.
- **Windows:** `.exe` installer for x86-64.
- **macOS:** `.dmg` for Apple Silicon or Intel.

## Getting started

Click a topic to select it, drag it to rearrange the map, and double-click to edit. Use `Tab` to add a child topic. Press `Enter` to finish editing, then `Enter` again to add a sibling topic. Drag a topic onto empty canvas to make it independent. Right-click the canvas to add independent topics or floating notes.

Use the canvas toolbar to undo, redo, add child, sibling or independent topics, connect them, create summaries and add floating notes. Choose **Layout** to change the map structure, expand or collapse all branches, or reset the view. Click the zoom percentage to return to 100%. Zoom controls, keyboard shortcuts and Ctrl+wheel keep the center of the visible canvas fixed.

Find, Outline, Settings and Save are in the top right. Use `↑` and `↓` to navigate the File and Layout menus and `Enter` to run a command. Hover, click or press `→` to open a submenu in File. Press `←` to return or `Esc` to close one level at a time.

Press `Ctrl+F` (`⌘F` on macOS) to find topics, summaries and floating notes in the current map. Typing only counts matches. Use `Enter` or `Shift+Enter` to cycle forward or backward and `Esc` to close. Locating a hidden match expands the branches needed to show it. Expansion is saved with the map and can be undone in one step after closing Find.

To add a summary, select at least two topics with Ctrl-click (Command-click on macOS) or by dragging a selection box. Choose **Summary** on the canvas toolbar or **Add summary** in the selected topics' context menu. Summary ranges cannot overlap, and a summary or its children cannot be included in another summary. Edit the summary text directly. Its delete button removes the summary, its child topics and their connections.

A summary remains visible when some grouped topics are collapsed or hidden, and its bracket follows the visible member cards and their visible descendants. The summary, its bracket and its children hide only when every member is collapsed or hidden; they return when any member is expanded and visible. Folding a group preserves its summary data.

Moving a grouped topic into its own summary makes it a child and removes it from the bracket; at least one grouped topic must remain outside the summary.

Click **Save** or press `Ctrl+S` to save the entire workspace. Choose a `.minimap` file the first time you save. **File → Save As…** (`Ctrl+Shift+S`) changes the save destination. Turn **Auto-save workspace** on or off in **Settings → General**. Auto-save starts once you choose a file. Manual saves and recovery drafts work independently of auto-save.

### Present a map

Choose **Present** beside **Layout** or press `F5` to start from the overview. Press `Shift+F5` to start from the selected topic. Collapsed branches stay collapsed. Each visible summary appears once, after its members.

- Click a topic, summary, independent topic or floating note to focus on it. Click an image to enlarge it. Opening a link requires confirmation.
- Use `←` / `PageUp` and `→` / `PageDown` / `Space` to visit visible topics in visual depth-first order. Press `R` to reveal children one by one.
- Use `↓` / `↑` to move between siblings, `Enter` for a child and `Backspace` for the parent. `Home` returns to the overview and `End` jumps to the last topic.
- Press `N` or click the note icon to read the current topic’s note. The overview shows the central topic’s note. Press `O` or `G` to search the outline, `↑` / `↓` to choose a result and `Enter` to jump.
- Press `L` to use the laser pointer. Click to pulse or hold the left button and drag to draw. Strokes stay on the map as you zoom or change topics. Right-click or press `L` again to clear all strokes and resume navigation on the current topic.
- Use `B` / `W` for a black or white screen and `F` / `F11` for fullscreen.
- Drag or scroll to pan and press `+` / `-` to zoom. Press `0` or click **Reset view** to restore the framing and focus.

Move the pointer to reveal the breadcrumbs and controls. Press `?` for shortcuts. Each press of `Esc` closes one overlay, including the topic note. Once all overlays are closed, press `Esc` to exit. Your previous selection, zoom, canvas position and fullscreen state return. Presenting adds no undo steps and leaves the file unchanged.

### Files and tabs

Click **File** or the workspace name at the top left to see its path, save a copy with **Save As**, or switch files. The app keeps up to eight recently opened or saved-as workspace paths on this device. Removing an entry or clearing the list leaves the files intact.

- **New workspace** and **Open** replace all tabs, including when opening a single map. You can save, discard changes, or cancel. A cancelled or failed save leaves the current workspace open.
- **File → Import** appends maps from a `.minimap` or XMind file. You can also paste a Markdown outline as a new tab (`Ctrl+Shift+V`). Both actions keep the current save destination and can be undone in one step.
- **File → Export** groups formats by scope. Export the current tab as PNG, SVG, PDF, Markdown or a separate Mini Mindmap file, or export all tabs to an XMind workbook.
- Click **＋** to start typing in a new tab. Double-click a tab to rename it, drag to reorder, or right-click to duplicate, move, close or export a single map as a separate `.minimap` file. Closing removes the map from the workspace. Press `Ctrl+Z` to restore it.
- Click the tab count to search by tab name or central topic. Choose a match with the arrow keys and press `Enter`. Switching tabs alone leaves the document clean. The next save records the active tab.

On Windows, double-click a `.minimap` file to open it in Mini Mindmap. If the app is already running, it opens the file in the existing window.

New tabs and imports are limited to 100 tabs per workspace. Larger existing `.minimap` workspaces can still be opened, edited and saved (up to 9,999 tabs within the file budgets), but cannot grow while above 100 tabs. Each map supports up to 5,000 objects, 100 levels and 5,000 connections, and images up to 10 MiB each. A `.minimap` archive is limited to 256 MiB and 10,000 entries; its expanded document is limited to 268,435,456 UTF-16 code units. JSON parsing is limited to 100,000 objects/arrays and 512 nested containers; XMind XML uses a 100,000 markup delimiter budget, shared with its styles. Oversized files are rejected without truncating data. The editor and imports check the same whole-workspace structure budget before committing changes; an over-budget operation leaves the current workspace and history intact. Recovery uses the same document limits.

## Mini Mindmap agent skill

Use the [English skill](skills/mini-mindmap/SKILL.md) to create an editable workspace from a topic, discussion or source material. For example, ask “Turn this conversation into a Mini Mindmap with an overview, agreed decisions and open questions.” The agent can also read a saved file as context or make a targeted revision in a new file.

The `skills/mini-mindmap/` folder is self-contained and runs offline with Node.js 20 or later—no extra packages or source checkout are required. Install it directly with a Git-based skill installer, copy `skills/mini-mindmap/` into your agent's skills directory, or download and extract `mini-mindmap-skill.zip` from the [releases page](https://github.com/mbsolvr/mini-mindmap/releases). To rebuild the bundle and ZIP locally from source, run `npm ci` and `npm run build:skill` with Node.js 22.18+. The agent provides reasoning, optional research and illustration tools. No model credentials are configured in Mini Mindmap.

The helper works with saved files only. [Document operations](skills/mini-mindmap/references/document-operations.md) covers the commands and examples. Save changes in the desktop editor before asking the agent to use them.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Tab` | Add a child topic |
| `Enter` | Finish editing, or add a sibling to the selected topic |
| `Shift+Tab` | Select and edit the parent topic |
| `Shift+Enter` | Add a line while editing |
| `Esc` | Stop editing |
| `F2` | Edit the selected topic |
| `F5` / `Shift+F5` | Present from overview / from the selected topic |
| `←` / `PageUp` · `→` / `PageDown` / `Space` | Previous / next step during a presentation |
| `↓` / `↑` · `Enter` / `Backspace` | Sibling / child and parent navigation during a presentation |
| `R` / `N` / `O` (`G`) / `L` | Reveal step by step / notes / quick-jump outline / laser pointer |
| `B` / `W` · `F` (`F11`) · `?` | Black or white curtain / fullscreen / presentation shortcuts |
| `Home` / `End` / `0` / `Esc` | Overview / last topic / reset view / exit presentation |
| `Delete` / `Backspace` | Delete the selected topic |
| `Ctrl+Z` | Undo |
| `Ctrl+Shift+Z` / `Ctrl+Y` | Redo |
| `Ctrl+N` / `Ctrl+O` | New / open workspace |
| `Alt+F` / `Alt+E` | Open the file menu / focus the edit toolbar |
| `Alt+S` or `Alt+V` / `Alt+O` | Open layout and view controls / open settings |
| `Ctrl+T` / `Ctrl+W` | New / close tab (keep the last tab) |
| `Ctrl+K` | Search and switch tabs |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Next / previous tab |
| `Ctrl+PageDown` / `Ctrl+PageUp` | Next / previous tab |
| `Ctrl+1` through `Ctrl+8` / `Ctrl+9` | Select a tab by number / jump to the last tab |
| `Ctrl+S` | Save |
| `Ctrl+Shift+S` | Save as |
| `Ctrl+F` | Find in the current map |
| `F` | Fit the map to the canvas |
| `Ctrl++` / `Ctrl+=` | Zoom in |
| `Ctrl+-` | Zoom out |
| Drag on empty canvas | Select topics |
| `Space+drag` | Pan the canvas |
| Mouse wheel / trackpad | Pan the canvas |

## Build from source

Install Node.js 22.18 or newer, npm, Rust, Cargo, and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform.

```sh
git clone https://github.com/mbsolvr/mini-mindmap.git
cd mini-mindmap
npm ci
npm run build
cargo run --locked --manifest-path src-tauri/Cargo.toml
```

To build a desktop executable in `build/`:

```sh
npm run build:app
```

Restart the application to use the new build. On Windows, close it before rebuilding.

To create an application package for your current platform:

```sh
npm exec tauri -- build
```

## Development

```sh
npm test                                      # Frontend tests
npm run typecheck                             # TypeScript checks
cargo test --locked --manifest-path src-tauri/Cargo.toml
npm run test:ui                               # Browser interaction tests
npm run test:stress                           # Large-map stress test
```

The browser tests require Python 3, Chromium, and a matching ChromeDriver. To run all tests in order, use `npm run test:all`; its Rust dependencies must be available in the local Cargo cache. For automated canvas measurements, see the [performance guide](docs/performance.md).

See the [architecture](docs/architecture.md), [UI conventions](docs/ui-design.md), [test guide](docs/testing.md) and [maintenance checklist](AGENTS.md).

To prepare a release, use `npm run version:bump -- 0.4.1` with the intended new version and update the [changelog](CHANGELOG.md). The command checks for conflicting local and origin tags and synchronizes the npm, Cargo and Tauri versions. Commits, tags and pushes are separate steps.

## Built with

[Tauri](https://tauri.app/) · [Rust](https://www.rust-lang.org/) · [React](https://react.dev/) · [TypeScript](https://www.typescriptlang.org/)

## License

[GNU Lesser General Public License v3.0 only](LICENSE) (LGPL-3.0-only).

The bundled `option-ext` component is licensed under [Apache License 2.0](src-tauri/vendor/option-ext/LICENSE).

The app icon is inspired by the cover of *Logisch-philosophische Abhandlung*.
