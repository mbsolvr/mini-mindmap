import { commands } from "../commands.ts";
import { isComposingKey } from "../keyboard.ts";
import { tabViewKey } from "../model.ts";
import { fitContextMenu } from "../contextMenu.ts";
import { MenuLabel } from "./AppMenu.tsx";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import type { MindNode } from "../types.ts";
import { useT } from "../i18n.ts";

interface Props {
  tabs: { tree: MindNode }[];
  dirtyTabs?: boolean[];
  active: number;
  onSelect: (index: number) => void;
  onClose: (index: number) => void;
  onAdd: () => void;
  onRename: (index: number, title: string) => void;
  onReorder: (from: number, to: number) => void;
  onDuplicate: (index: number) => void;
  onExport: (index: number) => void;
  busy: boolean;
}

export default function TabBar({
  tabs,
  dirtyTabs = [],
  active,
  onSelect,
  onClose,
  onAdd,
  onRename,
  onReorder,
  onDuplicate,
  onExport,
  busy,
}: Props) {
  const t = useT();
  const tabsRef = useRef<HTMLDivElement>(null),
    stripRef = useRef<HTMLDivElement>(null),
    scrollbarRef = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState({
    width: 0,
    viewport: 0,
    visible: false,
  });
  const [editing, setEditing] = useState<number | null>(null),
    [title, setTitle] = useState("");
  const [editingWidth, setEditingWidth] = useState<number>();
  const [menu, setMenu] = useState<{
    id: number;
    x: number;
    y: number;
    above?: boolean;
  } | null>(null);
  const target = menu
    ? tabs.findIndex((tab) => tabViewKey(tab).id === menu.id)
    : -1;
  function rename(index: number) {
    const element = stripRef.current?.children[index];
    const tree = tabs[index].tree;
    setEditingWidth(element?.getBoundingClientRect().width);
    setTitle(tree.tabTitle || tree.text);
    setEditing(tabViewKey(tabs[index]).id);
  }
  const items: [string, () => void, boolean?][] = [
    ["Rename tab", () => rename(target)],
    ["Duplicate tab", () => onDuplicate(target)],
    ["Export tab…", () => onExport(target), busy],
    ["Move left", () => onReorder(target, target - 1), target === 0],
    [
      "Move right",
      () => onReorder(target, target + 2),
      target === tabs.length - 1,
    ],
    [commands.closeTab.name, () => onClose(target), tabs.length === 1],
  ];
  const dragged = useRef<{ index: number; tab: Props["tabs"][number] } | null>(
    null,
  );
  const [insertion, setInsertion] = useState<number | null>(null);
  useEffect(() => {
    const currentContainer = tabsRef.current,
      currentStrip = stripRef.current;
    if (!currentContainer || !currentStrip) return;
    const container: HTMLDivElement = currentContainer,
      strip: HTMLDivElement = currentStrip;
    function update() {
      const width = strip.scrollWidth,
        viewport = container.clientWidth,
        visible = width > viewport + 1;
      setOverflow((previous) =>
        previous.width === width &&
        previous.viewport === viewport &&
        previous.visible === visible
          ? previous
          : { width, viewport, visible },
      );
    }
    update();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(container);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [tabs.length]);
  useLayoutEffect(() => {
    if (scrollbarRef.current && tabsRef.current)
      scrollbarRef.current.scrollLeft = tabsRef.current.scrollLeft;
  }, [overflow.visible, overflow.width]);
  useLayoutEffect(() => {
    const container = tabsRef.current,
      tab = container?.querySelector(".tab.active");
    if (!tab || !container) return;
    const viewport = container.getBoundingClientRect(),
      bounds = tab.getBoundingClientRect();
    if (bounds.left < viewport.left)
      container.scrollLeft += bounds.left - viewport.left;
    else if (bounds.right > viewport.right)
      container.scrollLeft += bounds.right - viewport.right;
  }, [active, tabs.length, overflow.viewport]);
  return (
    <>
      <div className="tabs-viewport">
        {overflow.visible && (
          <div
            ref={scrollbarRef}
            className="tabs-scrollbar"
            tabIndex={0}
            aria-label={t("Tab scrollbar")}
            onScroll={(event) => {
              if (tabsRef.current)
                tabsRef.current.scrollLeft = event.currentTarget.scrollLeft;
            }}
          >
            <div style={{ width: overflow.width }} />
          </div>
        )}
        <div
          ref={tabsRef}
          className="tabs"
          aria-label={t("Map tabs")}
          onWheel={(event) => {
            if (
              overflow.visible &&
              !event.deltaX &&
              !event.ctrlKey &&
              !event.metaKey
            )
              event.currentTarget.scrollLeft += event.deltaY;
          }}
          onScroll={(event) => {
            if (scrollbarRef.current)
              scrollbarRef.current.scrollLeft = event.currentTarget.scrollLeft;
          }}
        >
          <div
            ref={stripRef}
            className="tab-strip"
            onDoubleClick={(event) => {
              if (event.target === event.currentTarget) onAdd();
            }}
            onDragOver={(event) => {
              if (!dragged.current) return;
              event.preventDefault();
              const container = tabsRef.current;
              if (container) {
                const bounds = container.getBoundingClientRect();
                if (event.clientX < bounds.left + 24)
                  container.scrollLeft -= 12;
                else if (event.clientX > bounds.right - 24)
                  container.scrollLeft += 12;
              }
              if (event.target === event.currentTarget)
                setInsertion(tabs.length);
            }}
            onDrop={(event) => {
              const source = dragged.current;
              if (!source) return;
              event.preventDefault();
              if (insertion !== null && tabs[source.index] === source.tab)
                onReorder(source.index, insertion);
              dragged.current = null;
              setInsertion(null);
            }}
          >
            {tabs.map((tab, index) => (
              <div
                key={tabViewKey(tab).id}
                className={
                  "tab" +
                  (index === active ? " active" : "") +
                  (insertion === index ? " tab-drop-before" : "") +
                  (index === tabs.length - 1 && insertion === tabs.length
                    ? " tab-drop-after"
                    : "")
                }
                style={
                  editing === tabViewKey(tab).id
                    ? { width: editingWidth }
                    : undefined
                }
                onContextMenu={(event) => {
                  if (editing === tabViewKey(tab).id) return;
                  event.preventDefault();
                  const rect = event.currentTarget.getBoundingClientRect();
                  const above = rect.top > window.innerHeight / 2;
                  setMenu({
                    id: tabViewKey(tab).id,
                    x: event.clientX || rect.left,
                    y: above ? rect.top - 6 : rect.bottom + 4,
                    above,
                  });
                }}
                onAuxClick={(event) => {
                  if (event.button === 1 && editing === null) onClose(index);
                }}
                onDragOver={(event) => {
                  if (!dragged.current) return;
                  const bounds = event.currentTarget.getBoundingClientRect();
                  setInsertion(
                    index +
                      (event.clientX >= bounds.left + bounds.width / 2 ? 1 : 0),
                  );
                }}
              >
                {editing === tabViewKey(tab).id ? (
                  <input
                    className="tab-rename"
                    aria-label={t("Rename tab")}
                    autoFocus
                    onFocus={(event) => event.currentTarget.select()}
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    onBlur={() => {
                      if (title !== (tab.tree.tabTitle || tab.tree.text))
                        onRename(index, title.trim());
                      setEditing(null);
                    }}
                    onKeyDown={(event) => {
                      if (isComposingKey(event)) {
                        event.stopPropagation();
                        return;
                      }
                      if (
                        (event.ctrlKey || event.metaKey) &&
                        !event.altKey &&
                        !["z", "y"].includes(event.key.toLowerCase())
                      )
                        return;
                      if (event.key === "Enter") event.currentTarget.blur();
                      if (event.key === "Escape") {
                        setEditing(null);
                      }
                      event.stopPropagation();
                    }}
                  />
                ) : (
                  <button
                    className="tab-open"
                    draggable={tabs.length > 1}
                    onDragStart={(event) => {
                      dragged.current = { index, tab };
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", "");
                    }}
                    onDragEnd={() => {
                      dragged.current = null;
                      setInsertion(null);
                    }}
                    aria-label={
                      (tab.tree.tabTitle || tab.tree.text || t("Untitled")) +
                      (dirtyTabs[index] ? ` · ${t("Unsaved changes")}` : "")
                    }
                    aria-current={index === active}
                    title={tab.tree.tabTitle || tab.tree.text || t("Untitled")}
                    onClick={(event) => {
                      onSelect(index);
                      if (event.detail) event.currentTarget.blur();
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "F2") {
                        event.preventDefault();
                        rename(index);
                      } else if (
                        !event.altKey &&
                        !event.ctrlKey &&
                        !event.metaKey &&
                        ["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                          event.key,
                        )
                      ) {
                        event.preventDefault();
                        const next =
                          event.key === "Home"
                            ? 0
                            : event.key === "End"
                              ? tabs.length - 1
                              : (index +
                                  (event.key === "ArrowRight" ? 1 : -1) +
                                  tabs.length) %
                                tabs.length;
                        onSelect(next);
                        stripRef.current?.children[next]
                          ?.querySelector<HTMLElement>(".tab-open")
                          ?.focus();
                      }
                    }}
                    onDoubleClick={() => rename(index)}
                  >
                    <span>
                      {tab.tree.tabTitle || tab.tree.text || t("Untitled")}
                    </span>
                  </button>
                )}
                {dirtyTabs[index] && (
                  <span
                    className="tab-dirty"
                    aria-hidden="true"
                    title={t("Unsaved changes")}
                  >
                    *
                  </span>
                )}
                {tabs.length > 1 && (
                  <button
                    className="tab-close"
                    aria-label={t(commands.closeTab.name)}
                    onClick={() => onClose(index)}
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      <button
        className="new-tab"
        aria-label={t(commands.newTab.name)}
        title={t(commands.newTab.name) + " (" + commands.newTab.shortcut + ")"}
        onClick={onAdd}
      >
        ＋
      </button>
      {menu && target >= 0 && (
        <div
          className="context tab-menu"
          ref={(element) => {
            if (!element) return;
            if (menu.above) {
              const height = element.getBoundingClientRect().height;
              element.style.top = `${menu.y - height}px`;
            }
            fitContextMenu(element);
          }}
          style={{ left: menu.x, top: menu.y }}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget))
              setMenu(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              setMenu(null);
              stripRef.current?.children[target]
                ?.querySelector<HTMLElement>(".tab-open")
                ?.focus();
            }
          }}
        >
          <div className="context-actions">
            {items.map(([name, action, disabled], i) => (
              <button
                key={name}
                autoFocus={i === 0}
                disabled={disabled}
                onClick={() => {
                  setMenu(null);
                  action();
                }}
              >
                <MenuLabel label={name} />
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
