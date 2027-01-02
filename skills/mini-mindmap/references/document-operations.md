# Working with saved Mini Mindmap files

Use Node.js 20 or later. Resolve `scripts/minimap.mjs` from this skill's directory. The examples below use that directory as the working directory for brevity. Keep the user's inputs and outputs in their own workspace and use absolute paths as needed. The bundled helper inside `skills/mini-mindmap/scripts/minimap.mjs` is self-contained and runs offline with no extra packages.

All successful commands print JSON. A nonzero exit means the operation failed. Read the error before retrying. Every output needs a **new path**. Never delete an existing file to free a name. Use UTF-8 for Markdown and plans. The input limit is 16 MiB per outline or plan.

## Create a map or workspace

```sh
node scripts/minimap.mjs create overview.md lesson.md -o squares.minimap
node scripts/minimap.mjs validate squares.minimap
```

Each Markdown file becomes one tab, in order. Use a single root heading, nested lists indented by two spaces per level, blockquotes for the preceding topic's notes and trailing inline code for labels. A topic can carry one HTTP(S) link.

```markdown
# Why do odd numbers make squares?
- Predict the next border `Question`
  > Start with a square of side three. How many tiles take it to four?
- Count without duplication
  - Four across the bottom
  - Three more on the right
```

For visuals, relationships, summaries or custom tab titles, create from one JSON plan instead. Write the plan with a JSON serializer to preserve newlines and quotes.

```json
{
  "operations": [
    {"op":"add_tab","title":"01 · Borders","content":"# Growing squares\n- Bottom row\n- Right edge"},
    {"op":"relate","tab":1,"from":{"text":"Bottom row"},"to":{"text":"Right edge"},"label":"share a corner"},
    {"op":"summarize","tab":1,"topics":[{"text":"Bottom row"},{"text":"Right edge"}],"text":"Count the corner once"},
    {"op":"image","tab":1,"target":{"text":"Growing squares"},"file":"border.gif","caption":"The new row and column share one corner."}
  ]
}
```

```sh
node scripts/minimap.mjs create lesson.json --image border.gif -o illustrated.minimap
```

Supply each approved local image explicitly with `--image PATH`. The JSON `file` is its basename. Use distinct basenames, including the extension. Every `--image` argument must be referenced by an `image` operation. PNG, JPEG, WebP and GIF are supported up to 10 MiB each. The helper checks signatures. Inspect the actual visual separately. Markdown image syntax does not attach files.

You may reuse a supplied image on multiple topics. Each reference in the final workspace counts toward the expanded document limit, even when the archive stores a single copy.

## Read only the context you need

```sh
node scripts/minimap.mjs inspect project.minimap
node scripts/minimap.mjs read project.minimap --tab 1 --depth 1
node scripts/minimap.mjs search project.minimap "release"
node scripts/minimap.mjs read project.minimap --tab 1 --topic child-b
node scripts/minimap.mjs export project.minimap --tab 1 -o reading.md
node scripts/minimap.mjs export project.minimap --tab 1 --topic child-a -o diagram.png
```

- `inspect` returns the revision, active tab and tab index (including each tab's `layout`, main `branches`, `summaries` and `relations` counts). Tab numbers start at 1. Keys are scoped to one tab.
- `read` returns a tab or subtree. Depth 0 returns the root with a child count. Omit depth for all descendants. Images appear as type and caption. Read the full tab to see its relations, summaries and floating elements.
- `search` looks across tabs in titles, notes, labels and links, returning `tab`, `key`, `text` and `matchedIn` fields. Use returned tab numbers and keys for focused reads.
- `export` writes the tab as Markdown including inline image data. With a topic key it extracts the original image instead. Match the extension to the reported media type. Use Markdown for sharing, never for rebuilding an edited native file.

## Patch a saved workspace

Take the exact `revision` from `inspect`. Resolve keys from that same file. The example values below illustrate the shape of an update.

```json
{
  "revision": "replace with the inspected revision",
  "operations": [
    {"op":"set","tab":1,"target":"child-b","notes":"The team chose a staged release."},
    {"op":"append_children","tab":1,"target":"child-b","content":"- Verify the upgrade path\n  > Reopen the archived sample."},
    {"op":"add_tab","title":"Decisions","content":"# Release decisions\n- Stage the rollout"}
  ]
}
```

```sh
node scripts/minimap.mjs update project.minimap changes.json -o project-revised.minimap
node scripts/minimap.mjs validate project-revised.minimap
```

Operations run in order. For existing topics use a key string. For newly created topics use `{"text":"Exact title"}` only when the parsed title is unique in the tab. Omit labels, styling and link markup from the title. If ambiguous, create the outline first, read the generated keys, then patch into a fresh file.

| Operation | Fields and effect |
| --- | --- |
| `add_tab` | `content` holds a single Markdown outline. Optional `title` names the tab, `layout` accepts `mindmap`, `logic`, `reverse`, `org`, `fishbone` or `reverse-fishbone`, `template` accepts `default`, `slate` or `midnight`, and `balance: true` splits depth-1 branches across both sides in `mindmap` layout. |
| `set_tab` | `tab` and any of `title` (`""` clears), `layout`, `template`, or `active: true`. |
| `remove_tab` | `tab`. Removes the tab while keeping at least one tab in the workspace. |
| `append_children` | `tab`, `target`, `content`. Use a list of new children. Repeating the parent heading adds an unwanted level. |
| `set` | `tab`, `target` and any of `text`, `notes` (empty/whitespace clears), `labels` (normalized, deduplicated array, `[]` clears), `url` (HTTP/S, `""` removes the link), `linkLabel` (an empty label can clear separately or with the URL), `collapsed` (boolean), `image: null` (removes image), or `side` (`left` / `right` on main branches without summary conflict). |
| `image` | `tab`, `target`, `file`, optional `caption`. Attaches or replaces one explicitly supplied image. |
| `relate` | `tab`, `from`, `to`, optional `label`. Use different topics without an existing relation. |
| `unrelate` | `tab` and either `relKey` from the tab's `tree.relations` or a unique pair of endpoints (`from`, `to`, in either order). If several relations connect those topics, read the tab and select one by `relKey`. |
| `summarize` | `tab`, `topics`, `text`. Choose at least two non-overlapping members in a complete range on the same side. |
| `remove` | `tab`, `target`. Removes the subtree and affected links and cleans up summaries. Only use for requested removals. The root is protected. |

Changing a layout or branch side can bring other topics into an existing summary range. The helper recalculates membership immediately and rejects conflicts. Read back the affected summaries before delivery.

On stale revisions, inspect the changed file and reconcile the intended edit. Never substitute a new revision blindly. The helper checks the source again before writing. Failed plans produce no map. It supports saved native format 4 only. Desktop selections, unsaved edits, moving branches, editing floating notes and in-place saves are outside this helper's scope.
