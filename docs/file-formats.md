# File formats and XMind exchange

Use **File → Import → Import XMind…** to append every sheet in an `.xmind` workbook as a tab. Import is one undoable operation and does not change the current `.minimap` save destination. Cancellation and failed validation leave the workspace unchanged. Imported tabs remain unsaved until the usual save or auto-save operation.

Use **File → Export → XMind** to export all tabs, including the active tab selection, as a modern JSON-based XMind workbook. Export does not change the save destination or mark the native document saved. The backend uses the same atomic replacement and current-file overwrite protection as other exports.

XMind import and export support up to 100 sheets. Larger legacy workspaces can still be saved in the native `.minimap` format.

## Native `.minimap` container

The existing split format remains the native format. A single map and a multi-tab workspace use the same map representation:

```text
manifest.json          format, archive version, document type, active tab, ordered map paths
maps/1.json            tree, optional floatingTopics and floatingNotes
maps/2.json            another tab, when present
assets/1.png           shared binary image
assets/2.jpg
```

A topic can have editable plain-text notes, labels and a web link. A map stores relations and summary membership on its root using topic IDs. Floating topics and notes use map coordinates. Images are stored once per workspace and referenced by path.

### Compatibility

The current beta reads and writes **version 4 only**. The manifest, in-memory document and recovery JSON use the same numeric version, including single maps without summaries. Native ZIP entries use STORE compression. Application versions and XMind extension versions are independent.

Opening an unsupported file must leave the current workspace and save destination intact. Unreadable recovery drafts are preserved until explicitly discarded.

The fixed reference workspace in `tests/fixtures/reference.minimap` was written by the v0.3.0 writer with summaries, two tabs, a relation, image, labels, notes and a link. Its expected document is stored alongside it. Never regenerate the fixture during a test. From the first stable release, keep fixtures for every released native format and verify read, save and reopen without loss. When the format changes, retain the older readers or add a tested migration before release.

### Agent operations on saved files

The [Mini Mindmap helper](../skills/mini-mindmap/references/document-operations.md) uses the same native reader, writer and document validator. Markdown outlines and JSON operations are temporary inputs. For updates, the helper checks the source file revision, addresses topics within one tab and reopens the generated archive before writing a new file. It cannot see unsaved desktop changes. Markdown export omits native information such as relation geometry and summary membership, so use the original archive for edits.

## Exported `.xmind` container

```text
content.json           ordered array of sheets and their topics
metadata.json          creator, XMind structure version, activeSheetId
manifest.json          file-entries index
resources/1.png        shared binary image, referenced as xap:resources/1.png
resources/2.jpg
```

JSON entries use DEFLATE level 6. Images already have their own compression and use STORE. Shared images are written once across all sheets. No second copy of the native workspace, embedded base64 image strings, placeholder thumbnail, or obsolete XML document is included.

Standard XMind fields carry titles, attached/detached topics, folding, supported layouts, HTTP(S) links, plain notes, labels, images, explicit text styles, relationships and representable summary ranges. Unbalanced mind maps group right-side branches before left-side branches and record XMind's `right-number` extension. The original native child order is retained separately.

A small `mini-mindmap` field holds information without an exact XMind equivalent:

- Sheet: extension version 1 and native summary membership.
- Topic: native layout/theme/side/folding metadata, child order when needed, image caption and link label. Floating notes are standard detached topics marked with `kind: "note"`.
- Relationship: native curve control offsets.

This preserves supported Mini Mindmap data when exported and directly imported again without duplicating topic trees or image data. Other applications may discard these extension fields when resaving. In XMind, floating notes appear as floating topics; custom curves use default XMind control points. A summary spanning different parents or trees retains its title and extension data, but cannot be expressed as XMind's contiguous sibling range. Export reports these summary/curve differences.

## Import and validation

Modern `content.json` is preferred. XMind 8 `content.xml` (including the historical `/content.xml` entry), optional `styles.xml`, and image resources in `resources/` or `attachments/` are also read. XML is normalized to the same intermediate sheet/topic structure; XML export is unnecessary for modern XMind.

The shared ZIP directory validator runs before JSZip. XMind permits STORE and DEFLATE; native files retain their stricter entry whitelist and STORE requirement. Imports reject encrypted/multipart archives, duplicate paths, traversal paths, conflicting Unicode names and inconsistent local/central headers. ZIP64 is not supported. XMind reads only referenced entries, checks actual output sizes and CRC32 while inflating, caches shared resources, and enforces the expanded image-reference budget before creating the workspace. XML DTDs and entity declarations are rejected.

Both formats limit archives and total declared expanded entries to 256 MiB and 10,000 entries, individual images to 10 MiB, and each map to 5,000 objects and 100 levels. XMind additionally bounds inflated data and the expanded document/image representation to prevent compressed inputs or many references to one image from bypassing limits. Invalid connections and conflicting summary data are rejected by the existing document validator.

XMind themes, shapes, markers, boundaries, callouts, unsupported layouts, non-HTTP links and unsupported image formats are not fully represented by the current editor. Import reports detected limitations rather than implying visual fidelity. Rich-text notes are reduced to plain text. Native themes and viewport state are not portable XMind styles. These exchanges are covered by JSON/XML fixtures and browser tests; visual comparison in the proprietary XMind application is still a separate manual check.

## References

The conversion follows XMind's published [topic model](https://github.com/xmindltd/xmind-model/blob/master/schemas/topic.json), [summary schema](https://github.com/xmindltd/xmind-model/blob/master/schemas/summary.json), [relationship schema](https://github.com/xmindltd/xmind-model/blob/master/schemas/relationship.json), and [embedded image model](https://github.com/xmindltd/xmind-model/blob/master/src/models/topic-image.ts). Bounded inflation uses JSZip's documented [entry streaming API](https://stuk.github.io/jszip/documentation/api_zipobject/internal_stream.html).
