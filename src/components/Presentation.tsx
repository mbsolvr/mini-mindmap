import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { contentBounds, elementBounds } from "../hooks/useCanvas.ts";
import { useT } from "../i18n.ts";
import { isComposingKey } from "../keyboard.ts";
import type { MindNode } from "../types.ts";
import { ToolButton } from "./AppMenu.tsx";
import { branchPath } from "./BranchLayer.tsx";

interface Props {
  mapRef: RefObject<HTMLElement | null>;
  tree: MindNode;
  theme: string;
  onExit: () => void;
}

const topics = ".node,.floating-note";

// A DOM copy retains the measured layout and curves without any editor listeners.
function snapshot(source: HTMLElement) {
  const map = source.cloneNode(true) as HTMLElement;
  map.style.marginLeft = "0";
  map.style.transform = "none";
  map.querySelectorAll(".selected,.relation-selected").forEach((el) =>
    el.classList.remove("selected", "relation-selected"),
  );
  map.querySelectorAll(".summary-delete,.relation-controls,.relation-hit")
    .forEach((el) => el.remove());
  map.querySelectorAll<HTMLElement>(".node-main,.node-labels,.floating-note textarea,.collapse")
    .forEach((el) => { el.inert = true; });
  map.querySelectorAll("[title]").forEach((el) => el.removeAttribute("title"));
  for (const card of map.querySelectorAll<HTMLElement>(topics)) {
    const input = card.querySelector("textarea")!;
    card.setAttribute("role", "button");
    card.setAttribute("aria-label",
      input.value || input.placeholder || card.querySelector("img")?.alt || "",
    );
  }
  const arrow = map.querySelector("marker");
  if (arrow) {
    arrow.id = "presentation-arrow";
    map.querySelectorAll(".relation-line").forEach((el) =>
      el.setAttribute("marker-end", "url(#presentation-arrow)"),
    );
  }
  return map;
}

function frame(stage: HTMLElement, card: HTMLElement | null, animate: boolean) {
  const map = stage.firstElementChild as HTMLElement;
  const { clientWidth: width, clientHeight: height } = stage.parentElement!;
  const from = getComputedStyle(stage).transform;
  stage.getAnimations().forEach((animation) => animation.cancel());
  stage.style.transform = "none";
  const parent = card?.closest(".branch")?.parentElement?.closest(".node-row")
    ?.querySelector<HTMLElement>(":scope > .node");
  const children = card?.parentElement?.querySelectorAll<HTMLElement>(
    ":scope > .children > .branch > .node-row > .node",
  );
  const group = card ? [card, ...(children || [])] : [];
  const fit = (box: ReturnType<typeof elementBounds>) =>
    Math.min(Math.max(1, width - 80) / box.width, Math.max(1, height - 120) / box.height);
  let bounds = card ? elementBounds(group) : contentBounds(map);
  const limit = !card ? 1.5 : group.length > 1 ? 2.3 : 2.8;
  if (parent) {
    // Keep the parent in view unless it would shrink the branch by more than a quarter.
    const context = elementBounds([parent, ...group]);
    if (fit(context) >= Math.min(limit, fit(bounds)) * .75) bounds = context;
  }
  const zoom = Math.min(limit, fit(bounds));
  const cx = width / 2, cy = height / 2 - 24;
  const x = bounds.left + bounds.width / 2, y = bounds.top + bounds.height / 2;
  const transform = (left: number, top: number, scale: number) =>
    `translate(${cx - left * scale}px, ${cy - top * scale}px) scale(${scale})`;
  const lines = map.querySelector(".branch-layer")!;
  lines.querySelector(".presentation-lines")?.remove();
  if (card) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.classList.add("presentation-lines");
    const fishbone = map.matches(".layout-fishbone,.layout-reverse-fishbone");
    const curves = group.map((child) => {
      const source = child === card ? parent : card;
      if (!source || (fishbone && source.parentElement?.parentElement === map)) return "";
      return branchPath(
        source, child, source.parentElement!.querySelector(":scope > .collapse"),
        map.classList.contains("layout-org"), (element) => element.getBoundingClientRect(),
      );
    });
    path.setAttribute("d", curves.join(""));
    lines.append(path);
  }
  stage.style.transform = transform(x, y, zoom);
  if (animate && from !== "none" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const start = new DOMMatrix(from);
    const x0 = (cx - start.e) / start.a, y0 = (cy - start.f) / start.a;
    // Pull back on long jumps so both endpoints pass through the frame together.
    const distance = Math.max(Math.abs(x0 - x) / width, Math.abs(y0 - y) / height);
    const frames = [{ transform: from }];
    if (distance * Math.min(start.a, zoom) > .4) {
      frames.push({ transform: transform((x0 + x) / 2, (y0 + y) / 2, .35 / distance) });
    }
    frames.push({ transform: stage.style.transform });
    stage.animate(frames, {
      duration: frames.length === 3 ? 560 : 420,
      easing: "cubic-bezier(.38,0,.18,1)",
    });
  }
  return { parent, group };
}

export default function Presentation({ mapRef, tree, theme, onExit }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const timer = useRef<number>(0);
  const [current, setCurrent] = useState<HTMLElement | null>(null);
  const t = useT();
  const branches = useMemo(() => {
    const summaries = new Set(tree.summaries?.map(({ key }) => key));
    return tree.collapsed ? [] : tree.children.filter(({ key }) => !summaries.has(key));
  }, [tree]);
  const branch = current?.closest<HTMLElement>(".depth-1")?.dataset.nodeKey;
  const index = branches.findIndex(({ key }) => key === branch);

  function wake() {
    const root = dialog.current!;
    root.classList.remove("idle");
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => root.classList.add("idle"), 2800);
  }

  useLayoutEffect(() => {
    const root = dialog.current!;
    const map = snapshot(mapRef.current!);
    stage.current!.append(map);
    root.showModal();
    wake();
    return () => {
      clearTimeout(timer.current);
      root.close();
      map.remove();
    };
  }, [mapRef]);

  useLayoutEffect(() => {
    const view = stage.current!;
    const { parent, group } = frame(view, current, true);
    current?.classList.add("selected");
    parent?.classList.add("presentation-parent");
    group.forEach((card) => card.classList.add("presentation-topic"));
    (current ?? dialog.current!).focus({ preventScroll: true });
    function resize() { frame(view, current, false); }
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      current?.classList.remove("selected");
      parent?.classList.remove("presentation-parent");
      group.forEach((card) => card.classList.remove("presentation-topic"));
    };
  }, [current]);

  function show(card: HTMLElement | null) {
    setCurrent(card?.dataset.dropKey === tree.key ? null : card);
    wake();
  }
  function step(direction: number) {
    const next = branches[index + direction];
    if (next) show(stage.current!.querySelector(`[data-drop-key="${CSS.escape(next.key)}"]`));
    else if (direction < 0) show(null);
  }

  return (
    <dialog
      className={"canvas presentation" + (current ? " focused" : "")}
      ref={dialog}
      data-template={theme}
      aria-label={t("Present")}
      onPointerMove={wake}
      onFocus={wake}
      onContextMenu={(event) => event.preventDefault()}
      onCancel={(event) => { event.preventDefault(); onExit(); }}
      onClick={(event) => {
        const target = event.target as Element;
        if (!target.closest(".presentation-controls")) show(target.closest(topics));
      }}
      onKeyDown={(event) => {
        if (isComposingKey(event)) return;
        if (event.ctrlKey || event.metaKey) event.preventDefault();
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        const target = event.target as Element;
        if (event.key === "Escape") onExit();
        else if (event.key === "Home") show(null);
        else if (event.key === "ArrowLeft" || event.key === "PageUp") step(-1);
        else if (event.key === "ArrowRight" || event.key === "PageDown" ||
                 (event.key === " " && !target.closest("button"))) step(1);
        else if (event.key === "Enter" && target.matches(topics)) show(target as HTMLElement);
        else return;
        event.preventDefault();
      }}
    >
      <div className="presentation-stage" ref={stage} />
      <div className="chrome-island presentation-controls">
        <ToolButton name="Previous branch" shortcut="←" disabled={!current} onClick={() => step(-1)} />
        <ToolButton name="Show overview" shortcut="Home" onClick={() => show(null)} />
        <ToolButton name="Next branch" shortcut="→" disabled={index + 1 >= branches.length} onClick={() => step(1)} />
        <span className="tool-divider" />
        <ToolButton name="Exit presentation" shortcut="Esc" onClick={onExit} />
      </div>
    </dialog>
  );
}
