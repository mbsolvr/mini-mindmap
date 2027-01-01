import { useEffect, useRef, useState, type RefObject } from "react";
import type { MetadataTab } from "../components/TopicMetadataInspector.tsx";
import type { MapContent } from "../types.ts";
import { useTopicMetadata } from "./useTopicMetadata.ts";
import type { useWorkspace } from "./useWorkspace.ts";

export type Panel = "files" | "find" | "layout" | "outline" | "tabs";

interface Options {
  doc: MapContent;
  changeTree: ReturnType<typeof useWorkspace>["changeTree"];
  inputs: RefObject<Map<string, HTMLTextAreaElement>>;
  selected: string | null;
  selectOne: (key: string) => void;
  blocked: () => boolean;
  closeMenus: () => void;
  cancelConnection: () => void;
  showSettings: () => void;
}

export function useWorkspacePanels({
  doc, changeTree, inputs, selected, selectOne, blocked, closeMenus,
  cancelConnection, showSettings,
}: Options) {
  const panelRef = useRef<HTMLElement>(null);
  const [pane, setPane] = useState<Panel | "metadata" | "">("");
  const { inspector, setMetadataEditor, linkDraft, commitLink, guardLinkDraft } =
    useTopicMetadata(doc, pane === "metadata", panelRef, changeTree);

  function preparePanel() {
    if (blocked() || !commitLink()) return false;
    closeMenus();
    cancelConnection();
    return true;
  }
  function openPanel(name: Panel) {
    if (!preparePanel()) return;
    setPane(name);
    if (pane === name) panelRef.current?.querySelector("input")?.select();
  }
  function openMetadata(key: string, tab: MetadataTab) {
    if (!preparePanel()) return;
    selectOne(key);
    setMetadataEditor({ key, tab });
    setPane("metadata");
  }
  function closePane() {
    setPane("");
    if (selected)
      inputs.current
        .get(selected)
        ?.closest<HTMLElement>(".node")
        ?.focus({ preventScroll: true });
  }
  function togglePanel(name: Panel) {
    if (pane === name) closePane();
    else openPanel(name);
  }
  function openSettings() {
    if (!commitLink()) return;
    closeMenus();
    setPane("");
    showSettings();
  }

  useEffect(() => {
    if (!pane) return;
    const panel = panelRef.current;
    if (panel?.querySelector(".menu-actions"))
      (
        panel.querySelector<HTMLButtonElement>(
          '[aria-pressed="true"]:enabled',
        ) ??
        panel.querySelector<HTMLButtonElement>(".menu-actions button:enabled")
      )?.focus({ preventScroll: true });
    function outside(event: PointerEvent) {
      if (
        event.target instanceof Element &&
        !panelRef.current?.contains(event.target) &&
        !event.target.closest("dialog, .panel-toggle, .quick-save, .topic-badge, .node-label")
      ) {
        setPane("");
      }
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [pane]);

  return {
    pane, setPane, panelRef, openPanel, closePane, togglePanel, openSettings,
    openMetadata, inspector, linkDraft, commitLink, guardLinkDraft,
  };
}
