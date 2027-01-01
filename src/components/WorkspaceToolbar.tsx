import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useT, type Language } from "../i18n.ts";
import { ToolButton } from "./AppMenu.tsx";
import type { Panel } from "../hooks/useWorkspacePanels.ts";
import { fileName } from "./WorkspacePanels.tsx";

interface Props {
  language: Language;
  fontSize: number;
  path: string;
  pane: Panel | "metadata" | "";
  busy: boolean;
  saved: boolean;
  dirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  singleTopic: boolean;
  canAddSibling: boolean;
  canSummarize: boolean;
  connecting: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => void;
  togglePanel: (name: Panel) => void;
  openSettings: () => void;
  addChild: (sibling?: boolean) => void;
  addFloating: (kind: "topic" | "note") => void;
  toggleConnection: () => void;
  addSummary: () => void;
  children: ReactNode;
}

export default function WorkspaceToolbar({
  language, fontSize, path, pane, busy, saved, dirty,
  canUndo, canRedo, singleTopic, canAddSibling, canSummarize, connecting,
  onUndo, onRedo, onSave, togglePanel, openSettings,
  addChild, addFloating, toggleConnection, addSummary, children,
}: Props) {
  const t = useT();
  const toolbarRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const toolbar = toolbarRef.current!;
    function fitTools() {
      // Measure the translated labels at their full width before collapsing them.
      toolbar.removeAttribute("data-compact");
      toolbar.toggleAttribute(
        "data-compact",
        toolbar.scrollWidth > toolbar.clientWidth,
      );
    }
    fitTools();
    const observer = new ResizeObserver(fitTools);
    observer.observe(toolbar);
    return () => observer.disconnect();
  }, [language, fontSize, path, saved]);

  return (
    <header className="top-chrome" ref={toolbarRef}>
      <div className="chrome-island file-island">
        <ToolButton
          name="Workspace files"
          className="panel-toggle file-trigger dropdown-trigger"
          aria-expanded={pane === "files"}
          title={path || t("Workspace files") + " (Alt+F)"}
          onClick={() => togglePanel("files")}
        >
          {fileName(path) || t("File")}
        </ToolButton>
      </div>
      <div
        className="chrome-island map-tools"
        role="group"
        aria-label={t("Edit")}
      >
        <ToolButton
          name="Undo"
          shortcut="Ctrl+Z"
          disabled={busy || !canUndo}
          onClick={onUndo}
        />
        <ToolButton
          name="Redo"
          shortcut="Ctrl+Y"
          disabled={busy || !canRedo}
          onClick={onRedo}
        />
        <span className="tool-divider" />
        <ToolButton
          name="Add Child Topic"
          shortcut="Tab"
          disabled={busy || !singleTopic || connecting}
          onClick={() => addChild()}
        >
          {t("Child topic")}
        </ToolButton>
        <ToolButton
          name="Add Sibling Topic"
          shortcut="Enter"
          disabled={busy || !canAddSibling || connecting}
          onClick={() => addChild(true)}
        >
          {t("Sibling topic")}
        </ToolButton>
        <ToolButton
          name="Add independent topic"
          disabled={busy || connecting}
          onClick={() => addFloating("topic")}
        >
          {t("Independent topic")}
        </ToolButton>
        <span className="tool-divider" />
        <ToolButton
          name="Create connection"
          aria-pressed={connecting}
          disabled={busy || !singleTopic}
          onClick={toggleConnection}
        >
          {t("Connection")}
        </ToolButton>
        <ToolButton
          name="Add summary"
          disabled={busy || !canSummarize || connecting}
          onClick={addSummary}
        >
          {t("Summary")}
        </ToolButton>
        <ToolButton
          name="Add floating note"
          disabled={busy}
          onClick={() => addFloating("note")}
        >
          {t("Note")}
        </ToolButton>
        <span className="tool-divider" />
        <ToolButton
          name="Layout"
          className="panel-toggle layout-trigger dropdown-trigger"
          shortcut="Alt+S"
          aria-expanded={pane === "layout"}
          onClick={() => togglePanel("layout")}
        >
          {t("Layout")}
        </ToolButton>
        {children}
      </div>
      <div className="chrome-island workspace-actions">
        <ToolButton
          name="Find in map"
          shortcut="Ctrl+F"
          className="panel-toggle"
          aria-expanded={pane === "find"}
          onClick={() => togglePanel("find")}
        />
        <ToolButton
          name="Outline"
          className="panel-toggle"
          aria-expanded={pane === "outline"}
          onClick={() => togglePanel("outline")}
        />
        <ToolButton
          name="Settings"
          className="settings-trigger"
          shortcut="Alt+O"
          onClick={openSettings}
        />
        <span className="tool-divider" />
        <ToolButton
          name={saved ? "Saved" : "Save"}
          aria-label={t("Save")}
          title={t("Save") + " (Ctrl+S)"}
          className={
            "quick-save" +
            (dirty && !busy ? " unsaved" : saved ? " saved" : "")
          }
          disabled={busy}
          onClick={onSave}
        >
          {t(saved ? "Saved" : "Save")}
        </ToolButton>
      </div>
    </header>
  );
}
