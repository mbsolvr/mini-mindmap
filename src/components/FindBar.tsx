import { useMemo, useRef, useState } from "react";
import type { MapContent } from "../types.ts";
import { useT } from "../i18n.ts";
import { isComposingKey } from "../keyboard.ts";
import { findMatches } from "../search.ts";
import { MenuIcon, ToolButton } from "./AppMenu.tsx";

interface Props {
  panelRef: React.RefObject<HTMLElement | null>;
  map: MapContent;
  onLocate: (key: string) => void;
  onClose: () => void;
}

export default function FindBar({ panelRef, map, onLocate, onClose }: Props) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [current, setCurrent] = useState<string | null>(null);
  const matches = useMemo(() => findMatches(map, query), [map, query]);
  const count = matches.length;
  const index = current === null ? -1 : matches.indexOf(current);

  function move(step: number) {
    if (!count) return;
    const start = index < 0 && step < 0 ? 0 : index;
    const key = matches[(start + step + count) % count];
    setCurrent(key);
    onLocate(key);
    input.current?.focus();
  }

  return (
    <aside
      ref={panelRef}
      className="find-bar"
      role="search"
      aria-label={t("Find in map")}
    >
      <MenuIcon name="Find in map" />
      <input
        ref={input}
        type="search"
        autoFocus
        spellCheck={false}
        aria-label={t("Find in map")}
        placeholder={t("Find topics and notes")}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setCurrent(null);
        }}
        onKeyDown={(event) => {
          if (isComposingKey(event)) return;
          if (
            event.key === "Enter" ||
            event.key === "ArrowDown" ||
            event.key === "ArrowUp"
          ) {
            event.preventDefault();
            move(event.key === "ArrowUp" || event.shiftKey ? -1 : 1);
          }
        }}
      />
      <output aria-live="polite">
        {query.trim() &&
          (!count
            ? t("No matches")
            : index < 0
              ? count
              : `${index + 1} / ${count}`)}
      </output>
      <ToolButton
        name="Previous match"
        shortcut="Shift+Enter"
        disabled={!count}
        onClick={() => move(-1)}
      />
      <ToolButton
        name="Next match"
        shortcut="Enter"
        disabled={!count}
        onClick={() => move(1)}
      />
      <ToolButton name="Close" shortcut="Esc" onClick={onClose} />
    </aside>
  );
}
