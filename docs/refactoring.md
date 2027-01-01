# Workspace refactoring plan

The initial refactor started from `v0.3.0` and preserved its file formats.
The subsequent beta format change is documented in [compatibility](file-formats.md#compatibility).
See [AGENTS.md](../AGENTS.md) for the ongoing maintenance checklist.

| Step | Scope | Checks before continuing |
| --- | --- | --- |
| 1 | Separate the UI test runner, browser helpers and scenarios. | Compare assertions to the baseline, exercise the browser suite and keep the performance harness working. |
| 2 | Move outline paste into a hook. | Test the two paste destinations, native text inputs, size limits, interrupted reads and undo. |
| 3 | Extract the toolbar, keyboard routing and topic details. | Check keyboard, focus, metadata, menu and toolbar behavior. |
| 4 | Share the rules for committing active edits before manual commands. | Check invalid links, IME, local undo, save, export and queued file opens. Automatic saving must leave drafts alone. |
| 5 | Give workspace updates one owner. | Check cancel and failure paths, file identity, history, clean and dirty tabs, imports, and recovery. |
| 6 | Isolate inline Markdown parsing from outline structure and conversion. | Check round trips, escaped content, fences, input limits and performance. |
| 7 | Separate related style rules in cascade order and share export cleanup. | Verify stylesheet order, exports, full browser suite, unit tests, stress tests and Windows build. |

Use one local commit per adjustment, including separate commits for the
toolbar, keyboard routing and topic details. Run targeted tests and type checks
for each application change. Keep the previous passing commit as the rollback point.
If a check fails, fix the current step before moving on. Revert dependent steps
in reverse order if a change needs to be backed out later.
