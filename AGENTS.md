# Mini Mindmap maintenance

## Working agreement

- Inspect the working tree and affected callers before editing. Preserve unrelated user changes. Use a separate local commit for each independent adjustment, including its tests and relevant documentation.
- For a bug, reproduce the failure with a focused check first. Run that check after the change. For a refactor, preserve the existing assertions and compare behavior. Fix failures before starting dependent work.
- Use the existing React, TypeScript, Rust and Tauri boundaries described in [architecture](docs/architecture.md). Keep workspace mutations in `useWorkspace` and validate before updating history, dirty state or the save target.
- Keep performance runs local. Keep benchmark reports, build outputs and personal documents out of Git.

## Branches and pull requests

- Keep `main` releasable. Documentation, comments, copy and small visual changes that preserve behavior may go directly to `main`.
- For bug fixes, features and refactors, use a short-lived branch from `main` and one pull request per fix, feature or coherent refactoring stage. Keep independent adjustments in separate commits.
- Always use a pull request and review for changes to file formats, saving or recovery, regardless of size.
- Before merging, review the full diff, resolve findings and verify that [CI](.github/workflows/ci.yml) passes on the latest revision. The maintainer may self-review and merge without a second approver.

## Compatibility and interfaces

- The beta supports numeric native format **4 only**. `NATIVE_VERSION` in `src/types.ts` governs document JSON, recovery drafts and archive manifests. The app version and XMind extensions have separate lifecycles.
- Preserve unsupported files and unreadable recovery data. Only explicit discard may clear a protected draft. Never regenerate the checked-in v4 reference workspace as part of the tests.
- Starting with the first stable release, support every previously released stable format. Keep an immutable sample and expected document per format. Before changing the writer, demonstrate that old files open, save and reopen without data loss, using an older reader or tested migration as needed.
- Keep desktop commands aligned across `src-tauri/src/commands.rs`, registration in `main.rs`, `src/env.d.ts`, `tests/tauri.types.ts` and the simulated bridge in `tests/ui/browser.py`. Branch on stable error codes for recoverable cases. Keep validation in Rust and at document boundaries.
- Keep edit, import and file limits distinct in `src/limits.ts`. Check shared byte limits against `tests/fixtures/limits.json` from both TypeScript and Rust.
- Reuse `src/commands.ts` for shared names, shortcuts and file groups. Keep editor, IME, busy and focus guards when adding an entry point. Follow the [UI conventions](docs/ui-design.md).

## Documentation to update with each change

| When changing | Update and check |
| --- | --- |
| User-visible behavior, menus or shortcuts | [English README](README.md), [Chinese README](README.zh-CN.md), locale catalogs and [Unreleased](CHANGELOG.md#unreleased) |
| Data, limits, recovery or exchange | [File formats](docs/file-formats.md), compatibility fixtures and boundary tests |
| Module ownership or native interfaces | [Architecture](docs/architecture.md), type checks and the bridge |
| Controls, themes or focus rules | [UI conventions](docs/ui-design.md) and a browser scenario |
| Test commands, dependencies or benchmarks | [Testing](docs/testing.md) or [performance](docs/performance.md), plus affected README commands |

## Checks and release

- Run `npm run typecheck` and focused `node --test tests/<file>.test.js` checks for TypeScript changes. Use `tests/helpers/hooks.mjs` for controlled hooks and the real browser for focus, IME and layout.
- Run `python tests/ui_smoke.py --scenario workspace` for menus and files. Use `metadata`, `launch`, `clipboard` or `zoom` for focused workflows. See [testing](docs/testing.md) for browser setup.
- Before release run `npm run build`, `npm run test:all` and a native build on the target system. For performance-sensitive changes, compare production builds on the same machine using `npm run test:perf-ui` and `npm run test:benchmark`.
- When a version change is requested, run `npm run version:bump -- X.Y.Z` with a higher numeric version. It checks local tags and queries `origin` when configured. Verify the five changed files and move the relevant changelog entries to a dated section.
- Tag releases only on `main`. After merging, verify that CI passes on the exact `main` commit to tag and that its version matches `vX.Y.Z`. Pushing the tag starts the [release workflow](.github/workflows/release.yml) and creates a draft GitHub Release.
- Push, open or merge pull requests, tag and publish only as requested.
