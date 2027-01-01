import { treeForKey } from "./model.ts";
import { treeIndex } from "./topicIndex.ts";
import type { MapContent, MindNode } from "./types.ts";

export function findMatches(map: MapContent, query: string) {
  const term = query.trim().toLowerCase();
  const matches: string[] = [];
  if (!term) return matches;
  function visit(node: MindNode) {
    const matched =
      node.text.toLowerCase().includes(term) ||
      (!!node.notes && node.notes.toLowerCase().includes(term)) ||
      (!!node.labels?.some((label) => label.toLowerCase().includes(term))) ||
      (!!node.link?.url && node.link.url.toLowerCase().includes(term)) ||
      (!!node.link?.label && node.link.label.toLowerCase().includes(term));
    if (matched) matches.push(node.key);
    node.children.forEach(visit);
  }
  visit(map.tree);
  map.floatingTopics?.forEach(({ tree }) => visit(tree));
  for (const note of map.floatingNotes || [])
    if (note.text.toLowerCase().includes(term)) matches.push(note.key);
  return matches;
}

// A hidden summary needs one visible, expanded member to anchor its bracket.
export function revealTopic(
  map: MapContent,
  key: string,
  visible: Pick<ReadonlySet<string>, "has">,
): Partial<MapContent> {
  if (visible.has(key)) return {};
  const root = treeForKey(map, key);
  if (!root) return {};
  const expand = new Set<string>();
  function addPath(tree: MindNode, start: string) {
    const index = treeIndex(tree);
    let current: string | null = start;
    while (current !== null) {
      expand.add(current);
      current = index.get(current)?.parent ?? null;
    }
  }
  addPath(root, key);
  const summary = map.tree.summaries?.find(
    (item) => expand.has(item.key) && !visible.has(item.key),
  );
  expand.delete(key);
  if (summary) {
    const member = summary.topics[0];
    const owner = treeForKey(map, member);
    if (owner) addPath(owner, member);
  }
  function open(node: MindNode): MindNode {
    if (!expand.has(node.key)) return node;
    const children = node.children.map(open);
    if (
      !node.collapsed &&
      children.every((child, i) => child === node.children[i])
    )
      return node;
    return { ...node, collapsed: false, children };
  }
  const patch: Partial<MapContent> = { tree: open(map.tree) };
  if (map.floatingTopics?.some(({ tree }) => expand.has(tree.key)))
    patch.floatingTopics = map.floatingTopics.map((topic) => {
      const tree = open(topic.tree);
      return tree === topic.tree ? topic : { ...topic, tree };
    });
  return patch;
}
