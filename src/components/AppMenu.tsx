import { useT } from "../i18n.ts";

const icons: Record<string, string> = {
  "Workspace files": "M3 5h7l2 3h9v11H3z M3 11h18",
  "All tabs": "M5 4h14v11H5z M3 19h18",
  "Duplicate tab": "M9 9h11v11H9z M15 6V4H4v11h2",
  "Move left": "M20 12H4m7-7-7 7 7 7",
  "Move right": "M4 12h16m-7-7 7 7-7 7",
  "Import as tabs…": "M4 3h10l5 5v13H4z M14 3v5h5 M1 13h12m-4-4 4 4-4 4",
  "Recent files": "M3 12a9 9 0 1 0 3-6L3 9m0-5v5h5 M12 7v5l4 2",
  "New workspace": "M3 4h18v16H3z M3 9h18 M8 14h8 M12 10v8",
  "Open…": "M3 6h7l2 2h9l-2 10H3z",
  File: "M5 3h9l5 5v13H5z M14 3v5h5",
  Edit: "M4 20l4-1L20 7l-3-3L5 16z",
  View: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6z",
  Structure: "M12 4v5 M5 20v-6h14v6 M12 9v11 M5 14h14",
  Save: "M4 3h14l2 2v16H4z M7 3v6h9V3 M7 21v-8h10v8",
  Saved: "M4 12l5 5L20 6",
  "Save As…": "M4 3h14l2 2v16H4z M7 3v6h9V3 M8 17h8 M12 13v8",
  Import: "M12 15V3 M8 7l4-4 4 4 M4 17v4h16v-4",
  Export: "M12 3v12 M8 11l4 4 4-4 M4 17v4h16v-4",
  "Import XMind…": "M5 3h9l5 5v13H5z M14 3v5h5 M12 10v8 M9 15l3 3 3-3",
  "Export XMind…": "M5 3h9l5 5v13H5z M14 3v5h5 M12 18v-8 M9 13l3-3 3 3",
  Undo: "M9 7 4 12l5 5 M4 12h10a5 5 0 0 1 5 5",
  Redo: "M15 7l5 5-5 5 M20 12H10a5 5 0 0 0-5 5",
  Rename: "M4 20l4-1L20 7l-3-3L5 16z M14 7l3 3",
  Delete: "M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v5 M14 11v5",
  "Add Child Topic": "M5 4v16 M5 12h8 M17 8v8 M13 12h8",
  "Create connection":
    "M4 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M20 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M6 5h8a3.5 3.5 0 0 1 0 7h-4a3.5 3.5 0 0 0 0 7h8",
  "Find in map": "M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0z M15 15l6 6",
  "Previous match": "M6 15l6-6 6 6",
  "Next match": "M6 9l6 6 6-6",
  Close: "M6 6l12 12 M18 6 6 18",
  "Zoom In": "M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14z M16 16l4 4 M11 8v6 M8 11h6",
  "Zoom Out": "M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14z M16 16l4 4 M8 11h6",
  "Fit Canvas": "M9 4H4v5 M15 4h5v5 M4 15v5h5 M20 15v5h-5",
  "Reset Zoom": "M4 12a8 8 0 1 0 3-6 M4 4v5h5",
  "Expand All": "M4 8h16 M8 13l4 4 4-4",
  "Collapse All": "M4 16h16 M8 11l4-4 4 4",
  Layout: "M3 4h7v7H3z M14 4h7v7h-7z M3 15h7v5H3z M14 15h7v5h-7z",
  Present: "M3 4h18 M5 4v12h14V4 M12 16v3 M8 22l4-3 4 3",
  "Previous branch": "M15 6l-6 6 6 6",
  "Next branch": "M9 6l6 6-6 6",
  "Previous step": "M15 6l-6 6 6 6",
  "Next step": "M9 6l6 6-6 6",
  "Reveal step by step": "M4 6h16 M4 12h11 M4 18h6 M18 14l3 3-3 3 M14 17h7",
  "Laser pointer":
    "M12 12m-2.5 0a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0 M12 3v3 M12 18v3 M3 12h3 M18 12h3 M5.6 5.6l2.1 2.1 M16.3 16.3l2.1 2.1 M18.4 5.6l-2.1 2.1 M7.7 16.3l-2.1 2.1",
  "Blank screen": "M3 5h18v14H3z M3 5l18 14",
  Fullscreen: "M15 3h6v6 M9 21H3v-6 M21 3l-7 7 M3 21l7-7",
  "Exit fullscreen": "M4 14h6v6 M20 10h-6V4 M14 10l7-7 M3 21l7-7",
  "Keyboard shortcuts":
    "M12 22a10 10 0 1 0 0-20a10 10 0 0 0 0 20z M9.5 9a2.5 2.5 0 0 1 5 0c0 2-2.5 2.2-2.5 4 M12 17h.01",
  Outline: "M4 6h2 M9 6h11 M4 12h2 M9 12h11 M4 18h2 M9 18h11",
};
Object.assign(icons, {
  "Exit presentation": icons.Close,
  "Show overview": icons["Fit Canvas"],
  "Reset view": icons["Reset Zoom"],
  PNG: "M3 4h18v16H3z M3 16l5-5 4 4 3-3 6 6 M16 8a1 1 0 1 1-2 0 1 1 0 0 1 2 0",
  SVG: "M12 3 3 12l9 9 9-9z M12 3v8 M10 13a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  PDF: "M6 8V3h12v5 M6 17H3V8h18v9h-3 M6 14h12v7H6z",
  Markdown: "M2 5h20v14H2z M5 15V9l3 3 3-3v6 M16 9v6m-2-2 2 2 2-2",
  XMind: icons["Export XMind…"],
  "New tab": icons["New workspace"],
  "Rename tab": icons.Rename,
  "Close tab": icons.Close,
  "Export tab…": icons.Export,
  "Remove from recent files": icons.Close,
  "Add Sibling Topic": "M5 4v16 M5 8h7 M5 16h7 M17 12v8 M13 16h8",
  "Add independent topic": "M4 5h10v10H4z M18 12v8 M14 16h8",
  "Add floating note": "M5 3h14v18H5z M8 8h8 M8 12h8 M8 16h5",
  "Topic note": "M5 3h14v18H5z M8 8h8 M8 12h8 M8 16h5",
  "Topic labels":
    "M3 11V4h7l10 10-7 7L3 11z M7.5 8.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2z",
  "Topic link":
    "M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1.5 1.5 M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1.5-1.5",
  "Add summary": "M4 4h4v16H4 M8 12h5 M13 8h7v8h-7z",
  "Copy PNG to clipboard":
    "M8 5h8 M9 3h6v4H9z M7 5H5v16h14V5h-2 M8 17l3-3 2 2 2-2 2 3",
  "Copy AI prompt":
    "M8 5h8 M9 3h6v4H9z M7 5H5v16h14V5h-2 M9 11h6 M9 15h4",
  "Paste outline as tab":
    "M8 5h8 M9 3h6v4H9z M7 5H5v16h14V5h-2 M9 12h6 M12 9v6",
  "View outline": "M4 6h2 M9 6h11 M4 12h2 M9 12h11 M4 18h2 M9 18h11",
  "Logic Chart (Right)":
    "M3 10h4v4H3z M7 12h5 M12 5v14 M12 5h8 M12 12h8 M12 19h8",
  "Logic Chart (Left)":
    "M17 10h4v4h-4z M17 12h-5 M12 5v14 M12 5H4 M12 12H4 M12 19H4",
  Settings:
    "M12 2a2 2 0 0 1 2 2v.4a8 8 0 0 1 2 .8l.3-.3a2 2 0 0 1 2.8 2.8l-.3.3a8 8 0 0 1 .8 2h.4a2 2 0 0 1 0 4h-.4a8 8 0 0 1-.8 2l.3.3a2 2 0 0 1-2.8 2.8l-.3-.3a8 8 0 0 1-2 .8v.4a2 2 0 0 1-4 0v-.4a8 8 0 0 1-2-.8l-.3.3a2 2 0 0 1-2.8-2.8l.3-.3a8 8 0 0 1-.8-2H4a2 2 0 0 1 0-4h.4a8 8 0 0 1 .8-2l-.3-.3a2 2 0 0 1 2.8-2.8l.3.3a8 8 0 0 1 2-.8V4a2 2 0 0 1 2-2z M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6z",
  "Mind map":
    "M10 10h4v4h-4z M10 12H6 M6 6v12 M6 6H2 M6 18H2 M14 12h4 M18 6v12 M18 6h4 M18 18h4",
  "Org Chart":
    "M10 3h4v4h-4z M12 7v5 M4 19v-7h16v7 M12 12v7 M2 19h4 M10 19h4 M18 19h4",
  "Fishbone (Right)": "M3 12h17 M7 12l3-5 M12 12l3 5 M16 12l3-5 M20 9v6",
  "Fishbone (Left)": "M4 12h17 M17 12l-3-5 M12 12l-3 5 M8 12 5 7 M4 9v6",
});
icons["Mini Mindmap"] = icons["Mind map"];
export function MenuIcon({ name }: { name: string }) {
  return (
    <svg
      className="menu-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={icons[name]} />
    </svg>
  );
}
export function MenuLabel({ label }: { label: string }) {
  const t = useT(),
    clean = label.replace(/^✓ /, "");
  return (
    <span className="menu-label">
      {icons[clean] && <MenuIcon name={clean} />}
      <span>
        {label.startsWith("✓ ") ? "✓ " : ""}
        {t(clean)}
      </span>
    </span>
  );
}

export function ToolButton({
  name,
  shortcut,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  name: string;
  shortcut?: string;
}) {
  const t = useT();
  return (
    <button
      type="button"
      aria-label={t(name)}
      title={shortcut ? `${t(name)} (${shortcut})` : t(name)}
      {...props}
    >
      <MenuIcon name={name} />
      {children && <span>{children}</span>}
    </button>
  );
}

export function AutoSaveSwitch({
  enabled,
  onToggle,
}: {
  enabled: boolean;
  onToggle: () => void;
}) {
  const t = useT();
  return (
    <button
      type="button"
      className="autosave-control"
      role="switch"
      aria-checked={enabled}
      aria-label={t("Auto-save workspace")}
      onClick={onToggle}
    >
      {t("Auto-save workspace")}
      <span className={"autosave-switch" + (enabled ? " on" : "")}>
        <span />
      </span>
    </button>
  );
}

type Action = () => void | Promise<void>;
export function MenuActions({
  items,
  busy,
  onClose,
  className = "",
}: {
  items: [string, Action, (string | boolean)?][];
  busy: boolean;
  onClose: () => void;
  className?: string;
}) {
  const t = useT();
  return (
    <div className={"menu-actions " + className}>
      {items.map(([label, run, detail]) => (
        <button
          key={label}
          type="button"
          aria-label={t(label)}
          disabled={busy}
          aria-pressed={typeof detail === "boolean" ? detail : undefined}
          onClick={() => {
            onClose();
            void run();
          }}
        >
          <MenuLabel label={label} />
          {typeof detail === "string" && <small>{detail}</small>}
          {detail === true && (
            <span className="menu-check" aria-hidden="true">
              ✓
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

export default function AppMenu({
  name,
  className,
  panelRef,
  children,
}: {
  name: string;
  className: string;
  panelRef: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}) {
  const t = useT();
  return (
    <aside
      ref={panelRef}
      className={"workspace-panel " + className}
      aria-label={t(name)}
      onKeyDown={(event) => {
        const key = event.key;
        if (
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          !["ArrowDown", "ArrowUp", "Home", "End"].includes(key)
        )
          return;
        const level = ".workspace-panel, .file-submenu";
        const menu = (event.target as HTMLElement).closest(level)!;
        const buttons = Array.from(
          menu.querySelectorAll<HTMLButtonElement>("button:enabled"),
        ).filter((button) => button.closest(level) === menu);
        if (!buttons.length) return;
        event.preventDefault();
        const index = buttons.indexOf(event.target as HTMLButtonElement);
        const next =
          key === "Home"
            ? 0
            : key === "End"
              ? buttons.length - 1
              : (index + (key === "ArrowUp" ? -1 : 1) + buttons.length) %
                buttons.length;
        buttons[next].focus();
      }}
    >
      {children}
    </aside>
  );
}
