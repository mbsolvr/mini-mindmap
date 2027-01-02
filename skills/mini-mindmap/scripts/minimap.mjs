import { createHash } from "node:crypto";
import { closeSync, fstatSync, openSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, extname } from "node:path";
import { parseArgs } from "node:util";
import { createArchive, readArchive } from "../../../src/archive.ts";
import { MAX_ARCHIVE_BYTES, MAX_CLIPBOARD_BYTES, MAX_DOCUMENT_CHARS, MAX_IMAGE_BYTES, MAX_MAP_DEPTH,
  validateTabCount } from "../../../src/limits.ts";
import { checkParseBudget } from "../../../src/parseBudget.ts";
import { parseDocument, sameSnapshot, serializeWorkspace, workspaceFromDocument } from "../../../src/model.ts";
import { NATIVE_VERSION } from "../../../src/types.ts";
import { findMatches } from "../../../src/search.ts";
import { toMarkdown } from "../../../src/markdown.ts";
import { applyPlan, getTab, getTopic } from "./operations.mjs";

const usage = `node minimap.mjs create outline.md [...] -o new.minimap
node minimap.mjs create plan.json -o new.minimap [--image PATH ...]
node minimap.mjs inspect FILE
node minimap.mjs validate FILE
node minimap.mjs read FILE --tab N [--topic KEY] [--depth N]
node minimap.mjs search FILE QUERY
node minimap.mjs export FILE --tab N [--topic IMAGE_KEY] -o NEW_FILE
node minimap.mjs update FILE plan.json -o new.minimap [--image PATH ...]`;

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
    unlinkSync(path);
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
  let total = 0;
  return name => {
    const path = files.get(name);
    if (!path) throw new Error("Supply the attachment explicitly with --image " + name);
    const data = bytes(path, MAX_IMAGE_BYTES);
    const header = data.toString("latin1", 0, 12);
    const type = header.startsWith("\x89PNG\r\n\x1a\n") ? "png"
      : header.startsWith("\xff\xd8\xff") ? "jpeg"
      : /^GIF8[79]a/.test(header) ? "gif"
      : /^RIFF[\s\S]{4}WEBP/.test(header) ? "webp" : null;
    if (!type) throw new Error("Expected a PNG, JPEG, GIF or WebP image");
    total += Math.ceil(data.length / 3) * 4;
    if (total > MAX_DOCUMENT_CHARS) throw new Error("Images exceed document size limit");
    return `data:image/${type};base64,${data.toString("base64")}`;
  };
}

const revisionOf = data => createHash("sha256").update(data).digest("hex");
const decodeArchive = async data =>
  workspaceFromDocument(parseDocument(await readArchive(data.toString("base64"))));

async function writeMap(output, workspace, source, revision) {
  if (extname(output).toLowerCase() !== ".minimap") throw new Error("Use a new .minimap output path");
  const data = Buffer.from(await createArchive(serializeWorkspace(workspace)), "base64");
  if (!sameSnapshot(await decodeArchive(data), workspace)) throw new Error("Round-trip mismatch");
  if (revision && revisionOf(bytes(source, MAX_ARCHIVE_BYTES)) !== revision)
    throw new Error("Source changed during the update");
  save(output, data);
  return { output, revision: revisionOf(data), tabs: workspace.tabs.length };
}

function readBranch(node, depth) {
  const { children, ...topic } = node;
  if (topic.image) topic.image = {
    type: topic.image.src.slice(5, topic.image.src.indexOf(";")), caption: topic.image.caption,
  };
  if (!children) return topic;
  if (!depth) return { ...topic, childCount: children.length };
  return { ...topic, children: children.map(child => readBranch(child, depth - 1)) };
}

async function run(command, args) {
  if (command === "--help") return console.log(usage);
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
    return writeMap(values.output, applyPlan(empty, readPlan(files), null, attachments(values.image)));
  }
  const data = bytes(file, MAX_ARCHIVE_BYTES);
  const workspace = await decodeArchive(data);
  const { tabs, active } = workspace;
  const revision = revisionOf(data);
  if (command === "validate") return { valid: true, version: NATIVE_VERSION, revision, tabs: tabs.length };
  if (command === "inspect") return {
    revision, active: active + 1,
    tabs: tabs.map(({tree}, i) => ({ tab: i + 1, title: tree.tabTitle || tree.text,
      root: tree.key, branches: tree.children.length })),
  };
  if (command === "update") {
    const next = applyPlan(workspace, readPlan([extra]), revision, attachments(values.image));
    return writeMap(values.output, next, file, revision);
  }
  if (command === "search") return tabs.flatMap((map, i) => {
    const notes = new Map(map.floatingNotes?.map(note => [note.key, note]));
    return findMatches(map, extra).map(key => ({
      tab: i + 1, key, text: (notes.get(key) || getTopic(map, key)).text,
    }));
  });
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
      if (!topic.image.src.startsWith("data:image/" + (suffix === ".jpg" ? "jpeg" : suffix.slice(1)) + ";"))
        throw new Error("Use the image extension shown by read");
      save(values.output, Buffer.from(topic.image.src.split(",")[1], "base64"));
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
