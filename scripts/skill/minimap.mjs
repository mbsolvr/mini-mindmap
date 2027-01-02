import { createHash } from "node:crypto";
import { closeSync, fstatSync, openSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, extname } from "node:path";
import { parseArgs } from "node:util";
import { createArchive, readArchive } from "../../src/archive.ts";
import { MAX_ARCHIVE_BYTES, MAX_CLIPBOARD_BYTES, MAX_DOCUMENT_CHARS, MAX_IMAGE_BYTES, MAX_MAP_DEPTH,
  validateTabCount } from "../../src/limits.ts";
import { checkParseBudget } from "../../src/parseBudget.ts";
import { parseDocument, sameSnapshot, serializeWorkspace, workspaceFromDocument } from "../../src/model.ts";
import { NATIVE_VERSION } from "../../src/types.ts";
import { findMatches } from "../../src/search.ts";
import { toMarkdown } from "../../src/markdown.ts";
import { applyPlan, getTab, getTopic } from "./operations.mjs";

const usage = `node minimap.mjs create outline.md [...] -o new.minimap
node minimap.mjs create plan.json -o new.minimap [--image PATH ...]
node minimap.mjs inspect FILE
node minimap.mjs validate FILE
node minimap.mjs read FILE --tab N [--topic KEY] [--depth N]
node minimap.mjs search FILE QUERY
node minimap.mjs export FILE --tab N [--topic IMAGE_KEY] -o NEW_FILE
node minimap.mjs update FILE plan.json -o new.minimap [--image PATH ...]`;

const IMAGE_DATA_URI_RE = /^data:(image\/(png|jpeg|gif|webp));base64,([A-Za-z0-9+/]*={0,2})$/i;

function parseImageDataUri(src) {
  if (typeof src !== "string") return null;
  const match = IMAGE_DATA_URI_RE.exec(src);
  if (!match) return null;
  return {
    type: match[1].toLowerCase(),
    subtype: match[2].toLowerCase(),
    data: match[3],
  };
}

function bytes(file, limit) {
  const fd = openSync(file, "r");
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > limit) throw new Error("Invalid or oversized file " + file);
    const data = readFileSync(fd);
    if (data.length > limit) throw new Error("Oversized file " + file);
    return data;
  } finally {
    closeSync(fd);
  }
}

function save(path, data) {
  const fd = openSync(path, "wx");
  try {
    writeFileSync(fd, data);
  } catch (error) {
    closeSync(fd);
    try {
      unlinkSync(path);
    } catch {
      // Preserve the original write failure if cleanup also fails.
    }
    throw error;
  }
  closeSync(fd);
}

function readPlan(files) {
  const decode = file => new TextDecoder("utf-8", { fatal: true })
    .decode(bytes(file, MAX_CLIPBOARD_BYTES));
  if (files.length === 1 && extname(files[0]).toLowerCase() === ".json") {
    const raw = decode(files[0]);
    checkParseBudget(raw);
    return JSON.parse(raw);
  }
  validateTabCount(files.length);
  let total = 0;
  return { operations: files.map(file => {
    if (extname(file).toLowerCase() !== ".md") throw new Error("Use .md files or one .json plan");
    const content = decode(file);
    total += content.length;
    if (total > MAX_DOCUMENT_CHARS) throw new Error("Outlines exceed document size limit");
    return { op: "add_tab", content };
  }) };
}

function attachments(paths) {
  const files = new Map(paths.map(path => [basename(path), path]));
  if (files.size !== paths.length) throw new Error("Use distinct image filenames");
  const used = new Set();
  const cache = new Map();
  let total = 0;
  function get(name) {
    const path = files.get(name);
    if (!path) throw new Error("Supply the attachment explicitly with --image " + name);
    used.add(name);
    if (cache.has(name)) return cache.get(name);
    const data = bytes(path, MAX_IMAGE_BYTES);
    const header = data.toString("latin1", 0, 12);
    const type = header.startsWith("\x89PNG\r\n\x1a\n") ? "png"
      : header.startsWith("\xff\xd8\xff") ? "jpeg"
      : /^GIF8[79]a/.test(header) ? "gif"
      : /^RIFF[\s\S]{4}WEBP/.test(header) ? "webp" : null;
    if (!type) throw new Error("Expected a PNG, JPEG, GIF or WebP image");
    total += Math.ceil(data.length / 3) * 4;
    if (total > MAX_DOCUMENT_CHARS) throw new Error("Images exceed document size limit");
    const uri = `data:image/${type};base64,${data.toString("base64")}`;
    cache.set(name, uri);
    return uri;
  }
  function assertAllUsed() {
    for (const name of files.keys()) {
      if (!used.has(name)) throw new Error("Unused --image attachment " + name);
    }
  }
  return { get, assertAllUsed };
}

const revisionOf = data => createHash("sha256").update(data).digest("hex");
const decodeArchive = async data =>
  workspaceFromDocument(parseDocument(await readArchive(data.toString("base64"))));

async function writeMap(output, workspace, source, revision) {
  if (extname(output).toLowerCase() !== ".minimap") throw new Error("Use a new .minimap output path");
  // JSON expands every retained reference, even when the archive shares one asset.
  let imageChars = 0;
  function countImages(node) {
    imageChars += node.image?.src.length ?? 0;
    if (imageChars > MAX_DOCUMENT_CHARS) throw new Error("Images exceed document size limit");
    node.children.forEach(countImages);
  }
  for (const map of workspace.tabs) {
    countImages(map.tree);
    map.floatingTopics?.forEach(topic => countImages(topic.tree));
  }
  const data = Buffer.from(await createArchive(serializeWorkspace(workspace)), "base64");
  if (!sameSnapshot(await decodeArchive(data), workspace)) throw new Error("Round-trip mismatch");
  if (revision && revisionOf(bytes(source, MAX_ARCHIVE_BYTES)) !== revision)
    throw new Error("Source changed during the update");
  save(output, data);
  return { output, revision: revisionOf(data), tabs: workspace.tabs.length };
}

function readBranch(node, depth) {
  const { children, ...topic } = node;
  if (topic.image) {
    const parsed = parseImageDataUri(topic.image.src);
    topic.image = {
      type: parsed ? parsed.type : "unknown",
      ...(topic.image.caption ? { caption: topic.image.caption } : {}),
    };
  }
  if (!children) return topic;
  if (!depth) return { ...topic, childCount: children.length };
  return { ...topic, children: children.map(child => readBranch(child, depth - 1)) };
}

function matchedFields(item, term) {
  const fields = [];
  if (item.text?.toLowerCase().includes(term)) fields.push("text");
  if (item.notes?.toLowerCase().includes(term)) fields.push("notes");
  if (item.labels?.some(label => label.toLowerCase().includes(term))) fields.push("labels");
  if (item.link?.url?.toLowerCase().includes(term) || item.link?.label?.toLowerCase().includes(term))
    fields.push("link");
  return fields;
}

async function run(command, args) {
  if (command === "--help" || command === "-h" || command === "help")
    return console.log(usage);
  const writes = command === "create" || command === "update";
  const select = command === "read" || command === "export";
  const { values, positionals: files } = parseArgs({ args, allowPositionals: true, options: {
    ...(writes || command === "export" ? { output: { type: "string", short: "o" } } : {}),
    ...(writes ? { image: { type: "string", multiple: true, default: [] } } : {}),
    ...(select ? { tab: { type: "string" }, topic: { type: "string" } } : {}),
    ...(command === "read" ? { depth: { type: "string" } } : {}),
  } });
  const [file, extra] = files;
  if (!file || ((writes || command === "export") && !values.output) ||
      (command !== "create" && files.length !== (["update", "search"].includes(command) ? 2 : 1)))
    throw new Error(usage);
  if (command === "create") {
    const empty = { format: "mini-mindmap", type: "workspace", version: NATIVE_VERSION, active: 0, tabs: [] };
    const media = attachments(values.image);
    const next = applyPlan(empty, readPlan(files), null, media.get);
    media.assertAllUsed();
    return writeMap(values.output, next);
  }
  const data = bytes(file, MAX_ARCHIVE_BYTES);
  const workspace = await decodeArchive(data);
  const { tabs, active } = workspace;
  const revision = revisionOf(data);
  if (command === "validate") return { valid: true, version: NATIVE_VERSION, revision, tabs: tabs.length };
  if (command === "inspect") return {
    revision,
    active: active + 1,
    tabs: tabs.map(({ tree }, i) => {
      const summaryKeys = new Set(tree.summaries?.map(item => item.key));
      return {
        tab: i + 1,
        title: tree.tabTitle || tree.text,
        root: tree.key,
        layout: tree.layout || "mindmap",
        branches: tree.children.filter(child => !summaryKeys.has(child.key)).length,
        summaries: tree.summaries?.length || 0,
        relations: tree.relations?.length || 0,
      };
    }),
  };
  if (command === "update") {
    const media = attachments(values.image);
    const next = applyPlan(workspace, readPlan([extra]), revision, media.get);
    media.assertAllUsed();
    return writeMap(values.output, next, file, revision);
  }
  if (command === "search") {
    const term = extra.trim().toLowerCase();
    return tabs.flatMap((map, i) => {
      const notes = new Map(map.floatingNotes?.map(note => [note.key, note]));
      return findMatches(map, extra).map(key => {
        const item = notes.get(key) || getTopic(map, key);
        return {
          tab: i + 1,
          key,
          text: item.text,
          matchedIn: matchedFields(item, term),
        };
      });
    });
  }
  if (!select) throw new Error(usage);
  const map = getTab(tabs, Number(values.tab));
  const topic = values.topic === undefined ? null :
    map.floatingNotes?.find(note => note.key === values.topic) || getTopic(map, values.topic);
  if (command === "export") {
    const suffix = extname(values.output).toLowerCase();
    if (!topic) {
      if (suffix !== ".md") throw new Error("Use a .md output for Markdown");
      save(values.output, toMarkdown(map.tree, map.floatingTopics, map.floatingNotes));
    } else {
      if (!topic.image) throw new Error("The topic has no image");
      const parsed = parseImageDataUri(topic.image.src);
      const expected = suffix === ".jpg" ? "jpeg" : suffix.slice(1);
      if (!parsed || parsed.subtype !== expected)
        throw new Error("Use the image extension shown by read");
      save(values.output, Buffer.from(parsed.data, "base64"));
    }
    return { output: values.output };
  }
  const depth = Number(values.depth ?? MAX_MAP_DEPTH);
  if (!Number.isInteger(depth) || depth < 0) throw new Error("Invalid depth");
  if (topic) return readBranch(topic, depth);
  return { ...map, tree: readBranch(map.tree, depth), floatingTopics:
    map.floatingTopics?.map(item => ({ ...item, tree: readBranch(item.tree, depth) })) };
}

try {
  const result = await run(process.argv[2], process.argv.slice(3));
  if (result !== undefined) console.log(JSON.stringify(result));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
