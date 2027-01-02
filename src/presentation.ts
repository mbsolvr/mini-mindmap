import type { MapContent, MindNode, Relation, Summary } from "./types.ts";
import { topicLinkUrl } from "./topicMetadata.ts";

export type PresentationItemKind =
  | "topic"
  | "summary"
  | "floating-topic"
  | "floating-note";

export interface BreadcrumbCrumb {
  key: string;
  text: string;
}

export interface PresentationItem {
  key: string;
  kind: PresentationItemKind;
  text: string;
  depth: number;
  parentKey: string | null;
  path: BreadcrumbCrumb[];
  childKeys: string[];
  siblingKeys: string[];
  notes?: string;
  link?: { url: string; label?: string };
  image?: { src: string; caption?: string };
  summaryTopics?: string[];
}

export interface PresentationModel {
  rootKey: string;
  rootText: string;
  rootNotes?: string;
  rootLink?: PresentationItem["link"];
  items: PresentationItem[];
  topBranchKeys: string[];
  byKey: Map<string, PresentationItem>;
  indexByKey: Map<string, number>;
  relations: Relation[];
}

export interface PresentationPosition {
  key: string | null;
  revealed: number;
}

export interface PresentationCamera {
  x: number;
  y: number;
  scale: number;
}

export const MIN_PRESENTATION_ZOOM = 0.2;
export const MAX_PRESENTATION_ZOOM = 4;

export function orderedChildren(
  node: MindNode,
  depth: number,
  layout: string,
  summaryKeys: ReadonlySet<string>,
): MindNode[] {
  const visible = node.children.filter((child) => !summaryKeys.has(child.key));
  if (depth === 0 && layout === "mindmap") {
    const right = visible.filter((child) => child.side !== "left");
    const left = visible.filter((child) => child.side === "left");
    return [...right, ...left];
  }
  return visible;
}

function safeNodeImage(node: MindNode): { src: string; caption?: string } | undefined {
  const src = node.image?.src;
  if (
    typeof src === "string" &&
    /^data:image\/(png|jpeg|webp|gif);base64,/i.test(src)
  ) {
    return node.image;
  }
  return undefined;
}

function safeNodeLink(node: MindNode): { url: string; label?: string } | undefined {
  const url = topicLinkUrl(node);
  if (!url) return undefined;
  return { url, label: node.link?.label };
}

function findNodeInTrees(doc: MapContent, key: string): MindNode | null {
  function search(node: MindNode): MindNode | null {
    if (node.key === key) return node;
    for (const child of node.children) {
      const hit = search(child);
      if (hit) return hit;
    }
    return null;
  }
  const main = search(doc.tree);
  if (main) return main;
  for (const floating of doc.floatingTopics || []) {
    const hit = search(floating.tree);
    if (hit) return hit;
  }
  return null;
}

export function buildPresentationModel(
  doc: MapContent,
  layout: string,
): PresentationModel {
  const summaries = doc.tree.summaries || [];
  const summaryKeys = new Set(summaries.map((summary) => summary.key));
  const items: PresentationItem[] = [];
  const visibleNodes = new Map<string, MindNode>();

  function walkSubtree(
    node: MindNode,
    depth: number,
    parentKey: string | null,
    ancestors: BreadcrumbCrumb[],
    siblingKeys: string[],
    kind: PresentationItemKind,
    summaryTopics?: string[],
  ) {
    visibleNodes.set(node.key, node);
    const children = node.collapsed
      ? []
      : orderedChildren(node, depth, layout, summaryKeys);
    const childKeys = children.map((child) => child.key);
    const crumb: BreadcrumbCrumb = { key: node.key, text: node.text };
    const path = [...ancestors, crumb];
    const notes = node.notes?.trim() ? node.notes : undefined;
    items.push({
      key: node.key,
      kind,
      text: node.text,
      depth,
      parentKey,
      path,
      childKeys,
      siblingKeys,
      notes,
      link: safeNodeLink(node),
      image: safeNodeImage(node),
      summaryTopics,
    });
    for (const child of children) {
      walkSubtree(
        child,
        depth + 1,
        node.key,
        path,
        childKeys,
        "topic",
      );
    }
  }

  visibleNodes.set(doc.tree.key, doc.tree);
  const topBranches = doc.tree.collapsed
    ? []
    : orderedChildren(doc.tree, 0, layout, summaryKeys);
  const topBranchKeys = topBranches.map((child) => child.key);

  for (const branch of topBranches) {
    walkSubtree(branch, 1, null, [], topBranchKeys, "topic");
  }

  const floatingTopics = (doc.floatingTopics || []).filter(
    ({ tree }) => !summaryKeys.has(tree.key),
  );
  const floatingNotes = doc.floatingNotes || [];
  const floatingTopKeys = [
    ...floatingTopics.map((topic) => topic.tree.key),
    ...floatingNotes.map((note) => note.key),
  ];

  for (const floating of floatingTopics) {
    walkSubtree(
      floating.tree,
      1,
      null,
      [],
      floatingTopKeys,
      "floating-topic",
    );
  }

  for (const note of floatingNotes) {
    items.push({
      key: note.key,
      kind: "floating-note",
      text: note.text,
      depth: 1,
      parentKey: null,
      path: [{ key: note.key, text: note.text }],
      childKeys: [],
      siblingKeys: floatingTopKeys,
    });
  }

  // Insert visible summaries directly after their last visible member subtree.
  const visibleSummaries: Summary[] = summaries.filter((summary) =>
    summary.topics.some((memberKey) => {
      const node = visibleNodes.get(memberKey);
      return !!node && !node.collapsed;
    }),
  );

  if (visibleSummaries.length) {
    const summaryGroupKeys = visibleSummaries.map((summary) => summary.key);
    for (const summary of visibleSummaries) {
      const summaryNode = findNodeInTrees(doc, summary.key);
      if (!summaryNode) continue;
      const memberSet = new Set(summary.topics);
      let insertAfter = -1;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (
          memberSet.has(item.key) ||
          item.path.some((crumb) => memberSet.has(crumb.key))
        ) {
          insertAfter = i;
        }
      }
      const collected: PresentationItem[] = [];
      const savedLength = items.length;
      walkSubtree(
        summaryNode,
        1,
        null,
        [],
        summaryGroupKeys,
        "summary",
        summary.topics,
      );
      while (items.length > savedLength) {
        collected.unshift(items.pop()!);
      }
      if (insertAfter >= 0) {
        items.splice(insertAfter + 1, 0, ...collected);
      } else {
        items.push(...collected);
      }
    }
  }

  const byKey = new Map<string, PresentationItem>();
  const indexByKey = new Map<string, number>();
  items.forEach((item, index) => {
    byKey.set(item.key, item);
    indexByKey.set(item.key, index);
  });

  return {
    rootKey: doc.tree.key,
    rootText: doc.tree.text,
    rootNotes: doc.tree.notes?.trim() ? doc.tree.notes : undefined,
    rootLink: safeNodeLink(doc.tree),
    items,
    topBranchKeys,
    byKey,
    indexByKey,
    relations: doc.tree.relations || [],
  };
}

export function canStepNext(
  model: PresentationModel,
  pos: PresentationPosition,
  revealMode: boolean,
): boolean {
  if (pos.key === null) return model.items.length > 0;
  const item = model.byKey.get(pos.key);
  if (revealMode && item && pos.revealed < item.childKeys.length) return true;
  const index = model.indexByKey.get(pos.key);
  return index !== undefined && index + 1 < model.items.length;
}

export function canStepPrev(
  model: PresentationModel,
  pos: PresentationPosition,
  revealMode: boolean,
): boolean {
  if (pos.key === null) return false;
  if (revealMode && pos.revealed > 0) return true;
  return model.indexByKey.has(pos.key);
}

export function stepNext(
  model: PresentationModel,
  pos: PresentationPosition,
  revealMode: boolean,
): PresentationPosition {
  if (pos.key === null) {
    return model.items.length
      ? { key: model.items[0].key, revealed: 0 }
      : pos;
  }
  const item = model.byKey.get(pos.key);
  if (revealMode && item && pos.revealed < item.childKeys.length) {
    return { key: pos.key, revealed: pos.revealed + 1 };
  }
  const index = model.indexByKey.get(pos.key);
  if (index !== undefined && index + 1 < model.items.length) {
    return { key: model.items[index + 1].key, revealed: 0 };
  }
  return pos;
}

export function stepPrev(
  model: PresentationModel,
  pos: PresentationPosition,
  revealMode: boolean,
): PresentationPosition {
  if (pos.key === null) return pos;
  if (revealMode && pos.revealed > 0) {
    return { key: pos.key, revealed: pos.revealed - 1 };
  }
  const index = model.indexByKey.get(pos.key);
  if (index === undefined || index <= 0) {
    return { key: null, revealed: 0 };
  }
  const prev = model.items[index - 1];
  return {
    key: prev.key,
    revealed: revealMode ? prev.childKeys.length : 0,
  };
}

export function stepSibling(
  model: PresentationModel,
  pos: PresentationPosition,
  direction: -1 | 1,
): PresentationPosition {
  if (pos.key === null) {
    if (direction > 0 && model.topBranchKeys.length) {
      return { key: model.topBranchKeys[0], revealed: 0 };
    }
    if (direction > 0 && model.items.length) {
      return { key: model.items[0].key, revealed: 0 };
    }
    return pos;
  }
  const item = model.byKey.get(pos.key);
  if (!item || !item.siblingKeys.length) return pos;
  const index = item.siblingKeys.indexOf(item.key);
  if (index < 0) return pos;
  const target = item.siblingKeys[index + direction];
  if (target) return { key: target, revealed: 0 };
  if (direction < 0 && item.parentKey === null) {
    return { key: null, revealed: 0 };
  }
  return pos;
}

export function stepParent(
  model: PresentationModel,
  pos: PresentationPosition,
): PresentationPosition {
  if (pos.key === null) return pos;
  const item = model.byKey.get(pos.key);
  if (!item || !item.parentKey) return { key: null, revealed: 0 };
  return { key: item.parentKey, revealed: 0 };
}

export function stepFirstChild(
  model: PresentationModel,
  pos: PresentationPosition,
): PresentationPosition {
  if (pos.key === null) {
    return model.items.length
      ? { key: model.items[0].key, revealed: 0 }
      : pos;
  }
  const item = model.byKey.get(pos.key);
  if (!item || !item.childKeys.length) return pos;
  return { key: item.childKeys[0], revealed: 0 };
}

export function stepLast(
  model: PresentationModel,
  revealMode: boolean,
): PresentationPosition {
  if (!model.items.length) return { key: null, revealed: 0 };
  const last = model.items[model.items.length - 1];
  return {
    key: last.key,
    revealed: revealMode ? last.childKeys.length : 0,
  };
}

export function filterPresentationItems(
  model: PresentationModel,
  query: string,
): PresentationItem[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return model.items;
  return model.items.filter(
    (item) =>
      item.text.toLowerCase().includes(needle) ||
      (item.notes?.toLowerCase().includes(needle) ?? false),
  );
}

export function clampPresentationZoom(scale: number, fitScale = 1): number {
  const minimum = MIN_PRESENTATION_ZOOM * Math.min(1, fitScale);
  return Math.max(minimum, Math.min(MAX_PRESENTATION_ZOOM, scale));
}

export function zoomCameraAt(
  camera: PresentationCamera,
  viewport: { cx: number; cy: number },
  pointer: { x: number; y: number },
  factor: number,
  fitScale = camera.scale,
): PresentationCamera {
  const nextScale = clampPresentationZoom(camera.scale * factor, fitScale);
  if (nextScale === camera.scale) return camera;
  // Preserve the map coordinate currently beneath `pointer`.
  const mapX = camera.x + (pointer.x - viewport.cx) / camera.scale;
  const mapY = camera.y + (pointer.y - viewport.cy) / camera.scale;
  return {
    x: mapX - (pointer.x - viewport.cx) / nextScale,
    y: mapY - (pointer.y - viewport.cy) / nextScale,
    scale: nextScale,
  };
}
