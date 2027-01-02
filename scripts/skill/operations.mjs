import { parseMarkdownOutline, outlineToMap } from "../../src/markdownImport.ts";
import { findNode, makeKey, treeForKey, updateNode } from "../../src/model.ts";
import { treeOwners } from "../../src/topicIndex.ts";
import { removeMapTopic } from "../../src/mapOperations.ts";
import { createSummary, hasSummaryConflict, settleSummaries } from "../../src/summaries.ts";
import { addRelation } from "../../src/relations.ts";
import { resolveLayout } from "../../src/layouts.ts";
import { resolveTemplate } from "../../src/templates.ts";
import {
  MAX_LABEL_LENGTH,
  MAX_LABELS_PER_TOPIC,
  normalizeLabel,
  normalizeTopicNote,
  webUrl,
} from "../../src/topicMetadata.ts";
import { validateMapLimits, validateTabCount } from "../../src/limits.ts";
import { checkWorkspaceBudget } from "../../src/parseBudget.ts";

const setFields = ["text", "notes", "labels", "url", "linkLabel", "collapsed", "image", "side"];
const setTabFields = ["title", "layout", "template", "active"];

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

function normalizeLabels(raw) {
  if (!Array.isArray(raw) || raw.length > MAX_LABELS_PER_TOPIC)
    throw new Error("Invalid topic labels");
  const seen = new Set();
  const labels = [];
  for (const item of raw) {
    const value = text(item);
    if (Array.from(value.trim()).length > MAX_LABEL_LENGTH)
      throw new Error("Invalid topic labels");
    const clean = normalizeLabel(value);
    if (!clean) throw new Error("Invalid topic labels");
    if (!seen.has(clean)) {
      seen.add(clean);
      labels.push(clean);
    }
  }
  return labels.length ? labels : undefined;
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
    if ("caption" in op && typeof op.caption !== "string")
      throw new Error("Expected caption as a string");
    const caption = typeof op.caption === "string" && op.caption.trim() ? op.caption : undefined;
    return { ...topic, image: caption ? { src, caption } : { src } };
  }
  fields(op, ["op", "tab", "target", ...setFields]);
  if (!setFields.some(field => field in op)) throw new Error("Specify at least one change");
  const next = { ...topic };
  if ("text" in op) next.text = text(op.text);
  if ("notes" in op) {
    if (typeof op.notes !== "string") throw new Error("Expected notes as a string");
    next.notes = normalizeTopicNote(op.notes);
  }
  if ("labels" in op) {
    next.labels = normalizeLabels(op.labels);
  }
  if ("url" in op) {
    if (typeof op.url !== "string") throw new Error("Expected url as a string");
    if (!op.url.trim()) {
      next.link = undefined;
    } else {
      const url = webUrl(op.url);
      if (!url) throw new Error("Expected an HTTP or HTTPS link");
      next.link = next.link?.label ? { url, label: next.link.label } : { url };
    }
  }
  if ("linkLabel" in op) {
    if (typeof op.linkLabel !== "string") throw new Error("Expected linkLabel as a string");
    const label = op.linkLabel.trim();
    if (label && !next.link) throw new Error("Set a link URL before setting linkLabel");
    if (next.link) next.link = label ? { url: next.link.url, label } : { url: next.link.url };
  }
  if ("collapsed" in op) {
    if (typeof op.collapsed !== "boolean") throw new Error("Expected collapsed as a boolean");
    next.collapsed = op.collapsed ? true : undefined;
  }
  if ("image" in op) {
    if (op.image !== null)
      throw new Error("Use the image operation to attach an image, or image: null to remove it");
    next.image = undefined;
  }
  if ("side" in op) {
    if (op.side !== "left" && op.side !== "right")
      throw new Error("Expected side as left or right");
    next.side = op.side;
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
    case "unrelate": {
      const existing = map.tree.relations || [];
      let remaining;
      if ("relKey" in op) {
        fields(op, ["op", "tab", "relKey"]);
        const id = text(op.relKey);
        remaining = existing.filter(item => item.relKey !== id);
      } else {
        fields(op, ["op", "tab", "from", "to"]);
        const from = key(op.from);
        const to = key(op.to);
        remaining = existing.filter(item =>
          !((item.from === from && item.to === to) || (item.from === to && item.to === from)),
        );
        if (existing.length - remaining.length > 1)
          throw new Error("Ambiguous relation endpoints. Specify relKey instead.");
      }
      if (remaining.length === existing.length) throw new Error("Relation not found");
      return {
        ...map,
        tree: { ...map.tree, relations: remaining.length ? remaining : undefined },
      };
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
      if (op.op === "set" && "side" in op) {
        const isMainBranch = map.tree.children.some(child => child.key === target) &&
          !(map.tree.summaries || []).some(summary => summary.key === target);
        if (!isMainBranch) throw new Error("Only main branches can set side");
      }
      const change = root => updateNode(root, target, node => edit(node, op, image));
      const tree = change(map.tree);
      return tree !== map.tree
        ? { ...map, tree }
        : {
            ...map,
            floatingTopics: map.floatingTopics.map(item => ({
              ...item, tree: change(item.tree),
            })),
          };
    }
    default:
      throw new Error("Unknown operation " + op.op);
  }
}

function checkedMap(map, structureChanged) {
  validateMapLimits(map);
  if (!structureChanged || !map.tree.summaries?.length) return map;
  const settled = settleSummaries(map);
  if (!settled || hasSummaryConflict(settled))
    throw new Error("This change would create conflicting summaries");
  return settled;
}

export function applyPlan(workspace, plan, revision, image) {
  fields(plan, revision ? ["revision", "operations"] : ["operations"]);
  if (revision && plan.revision !== revision)
    throw new Error("Missing or stale revision. Inspect the source again before editing.");
  if (!Array.isArray(plan.operations) || !plan.operations.length)
    throw new Error("Expected a nonempty operations array");
  const tabs = [...workspace.tabs];
  let active = workspace.active;
  for (const [i, op] of plan.operations.entries()) {
    try {
      if (op.op === "add_tab") {
        fields(op, ["op", "title", "layout", "template", "content", "balance"]);
        validateTabCount(tabs.length + 1);
        const roots = parseMarkdownOutline(text(op.content));
        if (roots.length !== 1) throw new Error("Use one root heading per outline");
        const map = outlineToMap(roots, "");
        if ("title" in op) map.tree.tabTitle = text(op.title);
        if ("layout" in op) {
          if (resolveLayout(op.layout) !== op.layout) throw new Error("Unknown layout");
          map.tree.layout = op.layout;
        }
        if ("template" in op) {
          if (resolveTemplate(op.template) !== op.template) throw new Error("Unknown template");
          map.tree.template = op.template;
        }
        if ("balance" in op) {
          if (typeof op.balance !== "boolean") throw new Error("Expected balance as a boolean");
          if (op.balance && (map.tree.layout || "mindmap") === "mindmap" && map.tree.children.length >= 2) {
            const split = Math.ceil(map.tree.children.length / 2);
            map.tree = {
              ...map.tree,
              children: map.tree.children.map((child, idx) =>
                idx >= split ? { ...child, side: "left" } : { ...child, side: "right" },
              ),
            };
          }
        }
        validateMapLimits(map);
        tabs.push(map);
      } else if (op.op === "set_tab") {
        fields(op, ["op", "tab", ...setTabFields]);
        if (!setTabFields.some(field => field in op)) throw new Error("Specify at least one change");
        const map = getTab(tabs, op.tab);
        const tree = { ...map.tree };
        if ("title" in op) {
          if (typeof op.title !== "string") throw new Error("Expected title as a string");
          tree.tabTitle = op.title.trim() ? op.title : undefined;
        }
        if ("layout" in op) {
          if (resolveLayout(op.layout) !== op.layout) throw new Error("Unknown layout");
          tree.layout = op.layout;
        }
        if ("template" in op) {
          if (resolveTemplate(op.template) !== op.template) throw new Error("Unknown template");
          tree.template = op.template;
        }
        if ("active" in op) {
          if (typeof op.active !== "boolean") throw new Error("Expected active as a boolean");
          if (op.active) active = op.tab - 1;
        }
        tabs[op.tab - 1] = checkedMap({ ...map, tree }, tree.layout !== map.tree.layout);
      } else if (op.op === "remove_tab") {
        fields(op, ["op", "tab"]);
        getTab(tabs, op.tab);
        if (tabs.length <= 1) throw new Error("Cannot remove the last tab");
        const index = op.tab - 1;
        tabs.splice(index, 1);
        if (index < active) active -= 1;
        else if (active >= tabs.length) active = tabs.length - 1;
      } else {
        const map = getTab(tabs, op.tab);
        const next = changeMap(map, op, image);
        const structureChanged = op.op === "append_children" || (op.op === "set" && "side" in op);
        tabs[op.tab - 1] = checkedMap(next, structureChanged);
      }
    } catch (error) {
      throw new Error(`Operation ${i + 1}: ${error.message}`);
    }
  }
  checkWorkspaceBudget(tabs);
  return { ...workspace, active: Math.max(0, Math.min(active, tabs.length - 1)), tabs };
}
