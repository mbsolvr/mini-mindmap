import { useMemo, useRef, useState, type ComponentProps, type RefObject, type SyntheticEvent } from "react";
import type TopicMetadataInspector from "../components/TopicMetadataInspector.tsx";
import type { MetadataTab } from "../components/TopicMetadataInspector.tsx";
import { findNode, treeForKey } from "../model.ts";
import { collectMapLabels } from "../topicMetadata.ts";
import type { MapContent } from "../types.ts";
import type { useWorkspace } from "./useWorkspace.ts";

type Inspector = Omit<ComponentProps<typeof TopicMetadataInspector>,
  "panelRef" | "onClose" | "onOpenLink" | "onComposition"
>;

export function useTopicMetadata(
  doc: MapContent,
  visible: boolean,
  panelRef: RefObject<HTMLElement | null>,
  changeTree: ReturnType<typeof useWorkspace>["changeTree"],
) {
  const [linkDraft, setLinkDraft] = useState(false);
  const [metadataEditor, setMetadataEditor] = useState<{
    key: string;
    tab: MetadataTab;
  } | null>(null);
  const commitLinkRef = useRef<(() => boolean) | null>(null);
  function commitLink() {
    return commitLinkRef.current?.() ?? true;
  }
  function guardLinkDraft(event: SyntheticEvent) {
    if (
      linkDraft &&
      event.target instanceof Element &&
      !panelRef.current?.contains(event.target) &&
      !event.target.closest("dialog") &&
      !commitLink()
    ) {
      // Cancelling pointerdown alone still lets the subsequent click switch tabs.
      event.preventDefault();
      event.stopPropagation();
    }
  }

  const inspectorNode =
    visible && metadataEditor
      ? findNode(
          treeForKey(doc, metadataEditor.key) || doc.tree,
          metadataEditor.key,
        )
      : null;
  const mapLabels = useMemo(
    () =>
      visible && metadataEditor?.tab === "labels"
        ? collectMapLabels(doc)
        : [],
    [doc, visible, metadataEditor?.tab],
  );

  function inspectorProps(): Inspector | null {
    if (!inspectorNode || !metadataEditor) return null;
    const nodeKey = inspectorNode.key;
    return {
      node: inspectorNode,
      tab: metadataEditor.tab,
      existingLabels: mapLabels,
      commitLinkRef,
      onLinkDraft: setLinkDraft,
      onTabChange: (tab) => setMetadataEditor((current) => current ? { ...current, tab } : null),
      onSaveNote: (notes, record) =>
        changeTree(nodeKey, (node) => {
          if (node.notes === notes) return node;
          if (notes === undefined) {
            const { notes: _removed, ...rest } = node;
            return rest;
          }
          return { ...node, notes };
        }, record),
      onChangeLabels: (labels) =>
        changeTree(nodeKey, (node) => {
          if (node.labels === labels) return node;
          if (!labels?.length) {
            const { labels: _removed, ...rest } = node;
            return rest;
          }
          return { ...node, labels };
        }),
      onSaveLink: (link) =>
        changeTree(nodeKey, (node) => {
          if (node.link?.url === link?.url && node.link?.label === link?.label)
            return node;
          if (!link) {
            const { link: _removed, ...rest } = node;
            return rest;
          }
          return { ...node, link };
        }),
    };
  }

  return { inspector: inspectorProps(), setMetadataEditor, linkDraft, commitLink, guardLinkDraft };
}
