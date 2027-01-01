import { layouts } from "../layouts.ts";
import { useT } from "../i18n.ts";
import AppMenu, { MenuActions } from "./AppMenu.tsx";

interface MenuProps {
  panelRef: React.RefObject<HTMLElement | null>;
  busy: boolean;
  onClose: () => void;
}

export function LayoutMenu({
  panelRef,
  busy,
  onClose,
  layout,
  onLayout,
  onCollapseAll,
  onReset,
}: MenuProps & {
  layout: string;
  onLayout: (value: string) => void;
  onCollapseAll: (collapsed: boolean) => void;
  onReset: () => void;
}) {
  const t = useT();
  return (
    <AppMenu panelRef={panelRef} name="Layout" className="layout-panel">
      <h3>{t("Layout")}</h3>
      <MenuActions
        busy={busy}
        onClose={onClose}
        className="layout-options"
        items={layouts.map(([id, label]) => [
          label,
          () => onLayout(id),
          id === layout,
        ])}
      />
      <h3>{t("View")}</h3>
      <MenuActions
        busy={busy}
        onClose={onClose}
        items={[
          ["Expand All", () => onCollapseAll(false)],
          ["Collapse All", () => onCollapseAll(true)],
          ["Reset view", onReset, "100%"],
        ]}
      />
    </AppMenu>
  );
}

export function ExportMenu({
  panelRef,
  busy,
  onClose,
  onImage,
  onMarkdown,
  onPdf,
  onTab,
  onXmind,
}: MenuProps & {
  onImage: (format: "svg" | "png") => void;
  onMarkdown: () => void;
  onPdf: () => void;
  onTab: () => void;
  onXmind: () => void;
}) {
  const t = useT();
  return (
    <AppMenu panelRef={panelRef} name="Export" className="export-panel">
      <h3>{t("Current tab")}</h3>
      <MenuActions
        busy={busy}
        onClose={onClose}
        items={[
          ["PNG", () => onImage("png"), ".png"],
          ["SVG", () => onImage("svg"), ".svg"],
          ["PDF", onPdf, ".pdf"],
          ["Markdown", onMarkdown, ".md"],
          ["Mini Mindmap", onTab, ".minimap"],
        ]}
      />
      <h3>{t("All tabs")}</h3>
      <MenuActions
        busy={busy}
        onClose={onClose}
        items={[["XMind", onXmind, ".xmind"]]}
      />
    </AppMenu>
  );
}
