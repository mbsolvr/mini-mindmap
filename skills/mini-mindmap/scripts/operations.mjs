import { parseMarkdownOutline, outlineToMap } from "../../../src/markdownImport.ts";
import { findNode, makeKey, treeForKey, updateNode } from "../../../src/model.ts";
import { treeOwners } from "../../../src/topicIndex.ts";
import { removeMapTopic } from "../../../src/mapOperations.ts";
import { createSummary, settleSummaries } from "../../../src/summaries.ts";
import { addRelation } from "../../../src/relations.ts";
import { resolveLayout } from "../../../src/layouts.ts";
import { MAX_LABEL_LENGTH, MAX_LABELS_PER_TOPIC, webUrl } from "../../../src/topicMetadata.ts";
import { validateMapLimits, validateTabCount } from "../../../src/limits.ts";
import { checkWorkspaceBudget } from "../../../src/parseBudget.ts";

function fields(value, allowed) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Expected a JSON object");
  for (const key of Object.keys(value))
    if (!allowed.includes(key)) throw new Error("Unexpected field " + key);
}

function text(value) {
  if (typeof value !== "string" || !value.trim()) throw new Error("Expected nonempty text");
  return value;
}

export function getTab(tabs, number) {
  if (!Number.isInteger(number) || number < 1 || number > tabs.length)
    throw new Error("Specify a valid tab number starting at 1");
  return tabs[number - 1];
}

export function getTopic(map, ref) {
  if (typeof ref === "string") {
    const tree = treeForKey(map, ref);
    if (tree) return findNode(tree, ref);
    throw new Error("Unknown topic key " + ref);
  }
  // Fresh outlines have no keys until parsed. Only accept an unambiguous title.
  fields(ref, ["text"]);
  const title = text(ref.text);
  const matches = [];
  for (const [key, root] of treeOwners(map)) {
    const node = findNode(root, key);
    if (node.text === title) matches.push(node);
  }
  if (matches.length !== 1) throw new Error("Expected one topic named " + title);
  return matches[0];
}

function edit(topic, op, image) {
  if (op.op === "append_children") {
    fields(op, ["op", "tab", "target", "content"]);
    const roots = parseMarkdownOutline(text(op.content));
    if (!roots.length) throw new Error("Empty outline");
    return { ...topic, children: [...topic.children, ...roots] };
  }
  if (op.op === "image") {
    fields(op, ["op", "tab", "target", "file", "caption"]);
    const src = image(text(op.file));
    return { ...topic, image: { src, caption: text(op.caption) } };
  }
  fields(op, ["op", "tab", "target", "text", "notes", "labels", "url"]);
  if (Object.keys(op).length === 3) throw new Error("Specify at least one change");
  const next = { ...topic };
  if ("text" in op) next.text = text(op.text);
  if ("notes" in op) {
    if (typeof op.notes !== "string") throw new Error("Expected notes as a string");
    next.notes = op.notes || undefined;
  }
  if ("labels" in op) {
    if (!Array.isArray(op.labels) || op.labels.length > MAX_LABELS_PER_TOPIC ||
        op.labels.some(label => Array.from(text(label)).length > MAX_LABEL_LENGTH))
      throw new Error("Invalid topic labels");
    next.labels = op.labels.length ? op.labels : undefined;
  }
  if ("url" in op) {
    const url = webUrl(text(op.url));
    if (!url) throw new Error("Expected an HTTP or HTTPS link");
    next.link = { url };
  }
  return next;
}

function changeMap(map, op, image) {
  const key = ref => getTopic(map, ref).key;
  switch (op.op) {
    case "relate": {
      fields(op, ["op", "tab", "from", "to", "label"]);
      const tree = addRelation(map.tree, key(op.from), key(op.to),
        map.floatingTopics?.map(topic => topic.tree));
      if (tree === map.tree) throw new Error("Invalid or duplicate relation");
      if ("label" in op) tree.relations.at(-1).label = text(op.label);
      return { ...map, tree };
    }
    case "summarize": {
      fields(op, ["op", "tab", "topics", "text"]);
      if (!Array.isArray(op.topics)) throw new Error("Expected a list of topics");
      const topics = op.topics.map(key);
      const next = createSummary(map, topics, makeKey(), text(op.text));
      const members = next.tree.summaries?.at(-1)?.topics;
      if (next === map || members.length !== topics.length || members.some(id => !topics.includes(id)))
        throw new Error("Choose a complete, non-overlapping summary range");
      return next;
    }
    case "remove": {
      fields(op, ["op", "tab", "target"]);
      const next = removeMapTopic(map, key(op.target));
      if (next === map) throw new Error("Cannot remove this topic");
      return next;
    }
    case "append_children":
    case "image":
    case "set": {
      const target = key(op.target);
      const change = root => updateNode(root, target, node => edit(node, op, image));
      const tree = change(map.tree);
      if (tree !== map.tree) return { ...map, tree };
      return { ...map, floatingTopics: map.floatingTopics.map(item => ({
        ...item, tree: change(item.tree),
      })) };
    }
    default:
      throw new Error("Unknown operation " + op.op);
  }
}

export function applyPlan(workspace, plan, revision, image) {
  fields(plan, revision ? ["revision", "operations"] : ["operations"]);
  if (revision && plan.revision !== revision)
    throw new Error("Missing or stale revision. Inspect the source again before editing.");
  if (!Array.isArray(plan.operations) || !plan.operations.length)
    throw new Error("Expected a nonempty operations array");
  const tabs = [...workspace.tabs];
  for (const [i, op] of plan.operations.entries()) {
    try {
      if (op.op === "add_tab") {
        fields(op, ["op", "title", "layout", "content"]);
        validateTabCount(tabs.length + 1);
        const roots = parseMarkdownOutline(text(op.content));
        if (roots.length !== 1) throw new Error("Use one root heading per outline");
        const map = outlineToMap(roots, "");
        if ("title" in op) map.tree.tabTitle = text(op.title);
        if ("layout" in op) {
          if (resolveLayout(op.layout) !== op.layout) throw new Error("Unknown layout");
          map.tree.layout = op.layout;
        }
        validateMapLimits(map);
        tabs.push(map);
      } else {
        const map = getTab(tabs, op.tab);
        const next = changeMap(map, op, image);
        validateMapLimits(next);
        const settled = op.op === "append_children" ? settleSummaries(next) : next;
        if (!settled) throw new Error("Invalid summary membership");
        tabs[op.tab - 1] = settled;
      }
    } catch (error) {
      throw new Error(`Operation ${i + 1}: ${error.message}`);
    }
  }
  checkWorkspaceBudget(tabs);
  return { ...workspace, tabs };
}
