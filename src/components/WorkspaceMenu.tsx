import { useLayoutEffect, useRef, useState } from "react";
import { fitContextMenu } from "../contextMenu.ts";
import { layouts } from "../layouts.ts";
import { templates } from "../templates.ts";
import { useT } from "../i18n.ts";
import AppMenu, { MenuActions, MenuLabel } from "./AppMenu.tsx";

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
  theme,
  onTheme,
  onCollapseAll,
  onReset,
}: MenuProps & {
  layout: string;
  onLayout: (value: string) => void;
  theme: string;
  onTheme: (value: string) => void;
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
      <h3>{t("Theme")}</h3>
      <MenuActions
        busy={busy}
        onClose={onClose}
        className="theme-options"
        items={templates.map(([id, label]) => [
          label,
          () => onTheme(id),
          id === theme,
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

export function FileSubmenu({
  name,
  busy,
  children,
}: {
  name: "Import" | "Export";
  busy: boolean;
  children: React.ReactNode;
}) {
  const t = useT();
  const [open, setOpen] = useState<"preview" | "enter" | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const submenu = useRef<HTMLDivElement>(null);
  const hover = useRef<number>(undefined);
  const section = name.toLowerCase();
  const id = section + "-panel";

  function closeSubmenu() {
    setOpen(null);
    trigger.current?.focus({ preventScroll: true });
  }

  useLayoutEffect(() => () => clearTimeout(hover.current), []);

  useLayoutEffect(() => {
    const button = trigger.current;
    const menu = submenu.current;
    const panel = button?.closest(".file-panel");
    if (!button || !menu || !panel) return;
    const bar = document.querySelector(".bottom-bar");
    const position = () => {
      menu.style.left = panel.getBoundingClientRect().right + "px";
      menu.style.top = button.getBoundingClientRect().top - 8 + "px";
      fitContextMenu(menu, bar?.getBoundingClientRect().top);
    };
    // A keyboard-opened submenu may never receive a pointerleave event.
    const trackPointer = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      clearTimeout(hover.current);
      if (menu.parentElement?.contains(event.target as Node)) return;
      // Allow time to cross the gap between the row and its submenu.
      hover.current = window.setTimeout(closeSubmenu, 180);
    };
    position();
    if (open === "enter") menu.querySelector("button")?.focus();
    document.addEventListener("pointerover", trackPointer);
    panel.addEventListener("scroll", position);
    window.addEventListener("resize", position);
    return () => {
      clearTimeout(hover.current);
      document.removeEventListener("pointerover", trackPointer);
      panel.removeEventListener("scroll", position);
      window.removeEventListener("resize", position);
    };
  }, [open]);

  return (
    <div
      className="menu-actions"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          clearTimeout(hover.current);
          setOpen(null);
        }
      }}
      onKeyDown={(event) => {
        clearTimeout(hover.current);
        if (open && (event.key === "Escape" || event.key === "ArrowLeft")) {
          event.preventDefault();
          closeSubmenu();
        }
      }}
    >
      <button
        ref={trigger}
        className={section + "-trigger"}
        type="button"
        disabled={busy}
        aria-label={t(name)}
        aria-expanded={!!open}
        aria-controls={open ? id : undefined}
        onPointerEnter={(event) => {
          if (event.pointerType !== "mouse" || busy || open) return;
          hover.current = window.setTimeout(() => {
            trigger.current?.focus({ preventScroll: true });
            setOpen("preview");
          }, 150);
        }}
        onPointerLeave={() => clearTimeout(hover.current)}
        onClick={() => {
          clearTimeout(hover.current);
          if (submenu.current) submenu.current.querySelector("button")?.focus();
          else setOpen("enter");
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") {
            event.preventDefault();
            event.currentTarget.click();
          }
        }}
      >
        <MenuLabel label={name} />
      </button>
      {open && (
        <div
          ref={submenu}
          className={"file-submenu " + id}
          id={id}
          role="group"
          aria-label={t(name)}
        >
          {children}
        </div>
      )}
    </div>
  );
}
