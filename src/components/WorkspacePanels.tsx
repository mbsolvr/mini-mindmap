import { commands } from "../commands.ts";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useT } from "../i18n.ts";
import { isComposingKey } from "../keyboard.ts";
import { invoke } from "../tauri.ts";
import type { Workspace } from "../types.ts";
import { FileSubmenu } from "./WorkspaceMenu.tsx";
import AppMenu, {
  MenuActions,
  MenuIcon,
  MenuLabel,
  ToolButton,
} from "./AppMenu.tsx";

export function fileName(path: string) {
  return (
    path
      .split(/[\\/]/)
      .pop()
      ?.replace(/\.minimap$/i, "") || ""
  );
}

interface PanelProps {
  panelRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
}

export function FilePanel({
  panelRef,
  onClose,
  path,
  busy,
  onNew,
  onOpen,
  onSave,
  onImport,
  onImportXmind,
  onCopyPrompt,
  onPasteOutline,
  onImage,
  onMarkdown,
  onPdf,
  onExportTab,
  onExportXmind,
}: PanelProps & {
  path: string;
  busy: boolean;
  onNew: () => void;
  onOpen: (recent?: string) => void;
  onSave: (as: boolean) => void;
  onImport: () => void;
  onImportXmind: () => void;
  onCopyPrompt: () => void;
  onPasteOutline: () => void;
  onImage: (format: "svg" | "png") => void;
  onMarkdown: () => void;
  onPdf: () => void;
  onExportTab: () => void;
  onExportXmind: () => void;
}) {
  const t = useT();
  const [files, setFiles] = useState<string[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let stale = false;
    invoke("recent_files")
      .then((paths) => {
        if (!stale) setFiles(paths);
      })
      .catch((cause) => {
        if (!stale) setError(String(cause));
      });
    return () => {
      stale = true;
    };
  }, [path]);
  async function forget(path: string | null) {
    try {
      setFiles(await invoke("forget_recent", { path }));
      setError("");
    } catch (cause) {
      setError(String(cause));
    }
  }
  return (
    <AppMenu className="file-panel" panelRef={panelRef} name={commands.files.name}>
      <div className="panel-heading">
        <MenuIcon name={commands.files.name} />
        <strong>{fileName(path) || t("Untitled workspace")}</strong>
        <ToolButton name="Close" shortcut="Esc" onClick={onClose} />
      </div>
      <div className="file-location" title={path}>
        {path || t("Save all tabs together in one file")}
      </div>
      <div className="file-actions">
        <MenuActions
          busy={busy}
          onClose={onClose}
          items={[
            [commands.newWorkspace.name, onNew, commands.newWorkspace.shortcut],
            [commands.open.name, () => onOpen(), commands.open.shortcut],
            [commands.save.name, () => onSave(false), commands.save.shortcut],
            [commands.saveAs.name, () => onSave(true), commands.saveAs.shortcut],
          ]}
        />
        <FileSubmenu name="Import" busy={busy}>
          <MenuActions
            busy={busy}
            onClose={onClose}
            items={[
              ["Import as tabs…", onImport, ".minimap"],
              ["Import XMind…", onImportXmind, ".xmind"],
              [commands.pasteOutline.name, onPasteOutline, commands.pasteOutline.shortcut],
              ["Copy AI prompt", onCopyPrompt],
            ]}
          />
        </FileSubmenu>
        <FileSubmenu name="Export" busy={busy}>
          <h3>{t("Current tab")}</h3>
          <MenuActions
            busy={busy}
            onClose={onClose}
            items={[
              ["PNG", () => onImage("png"), ".png"],
              ["SVG", () => onImage("svg"), ".svg"],
              ["PDF", onPdf, ".pdf"],
              ["Markdown", onMarkdown, ".md"],
              ["Mini Mindmap", onExportTab, ".minimap"],
            ]}
          />
          <h3>{t(commands.allTabs.name)}</h3>
          <MenuActions
            busy={busy}
            onClose={onClose}
            items={[["XMind", onExportXmind, ".xmind"]]}
          />
        </FileSubmenu>
      </div>
      <div className="panel-heading">
        <MenuIcon name="Recent files" />
        <strong>{t("Recent files")}</strong>
        {!!files.length && (
          <button className="clear-recent" onClick={() => void forget(null)}>
            {t("Clear list")}
          </button>
        )}
      </div>
      {error && <div role="alert">{t(error)}</div>}
      {!error && !files.length && (
        <div className="panel-empty">{t("No recent files")}</div>
      )}
      {files.map((item) => (
        <div className="recent-entry" key={item}>
          <button
            disabled={busy || item === path}
            title={item}
            onClick={() => {
              onClose();
              onOpen(item);
            }}
          >
            <MenuIcon name="File" />
            <span>
              <b>{fileName(item)}</b>
              <small>{item}</small>
            </span>
            {item === path && <small>{t("Current")}</small>}
          </button>
          <ToolButton
            name="Remove from recent files"
            onClick={() => void forget(item)}
          />
        </div>
      ))}
    </AppMenu>
  );
}

export function TabSwitcher({
  panelRef,
  onClose,
  workspace,
  dirtyTabs,
  onSelect,
  onAdd,
}: PanelProps & {
  workspace: Workspace;
  dirtyTabs: boolean[];
  onSelect: (index: number) => void;
  onAdd: () => void;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(workspace.active);
  const selected = useRef<HTMLButtonElement>(null);
  const term = query.trim().toLowerCase();
  const matches = workspace.tabs
    .map(({ tree }, index) => ({
      index,
      title: tree.tabTitle || tree.text || t("Untitled"),
      root: tree.text,
    }))
    .filter(
      ({ title, root }) =>
        !term ||
        title.toLowerCase().includes(term) ||
        root.toLowerCase().includes(term),
    );
  const current = Math.min(cursor, matches.length - 1);
  useLayoutEffect(() => {
    selected.current?.scrollIntoView({ block: "nearest" });
  }, [current, query]);
  function choose(index: number) {
    onClose();
    onSelect(index);
  }
  return (
    <aside
      className="workspace-panel tab-switcher"
      ref={panelRef}
      aria-label={t(commands.allTabs.name)}
    >
      <div className="panel-heading">
        <MenuIcon name={commands.find.name} />
        <input
          autoFocus
          type="search"
          aria-label={t("Search tabs")}
          placeholder={t("Search tabs")}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setCursor(0);
          }}
          onKeyDown={(event) => {
            if (isComposingKey(event) || !matches.length) return;
            if (event.key === "Enter") {
              event.preventDefault();
              choose(matches[current].index);
            } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              setCursor(
                (current +
                  (event.key === "ArrowUp" ? -1 : 1) +
                  matches.length) %
                  matches.length,
              );
            }
          }}
        />
        <output aria-live="polite">
          {matches.length} / {workspace.tabs.length}
        </output>
        <ToolButton name="Close" shortcut="Esc" onClick={onClose} />
      </div>
      <div className="tab-results">
        {!matches.length && (
          <div className="panel-empty">{t("No matches")}</div>
        )}
        {matches.map(({ index, title, root }, i) => (
          <button
            key={index}
            ref={i === current ? selected : undefined}
            className={i === current ? "highlight" : ""}
            aria-current={index === workspace.active}
            onClick={() => choose(index)}
            title={title}
          >
            <small>{index + 1}</small>
            <span>
              {title}
              {root && root !== title && <small>{root}</small>}
            </span>
            {dirtyTabs[index] && (
              <i
                aria-label={t("Unsaved changes")}
                title={t("Unsaved changes")}
              />
            )}
            {index === workspace.active && <span aria-hidden="true">✓</span>}
          </button>
        ))}
      </div>
      <button
        className="add-from-list"
        onClick={() => {
          onClose();
          onAdd();
        }}
      >
        <MenuLabel label={commands.newTab.name} />
        <small>{commands.newTab.shortcut}</small>
      </button>
    </aside>
  );
}
