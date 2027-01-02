import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { contentBounds, elementBounds } from "../hooks/useCanvas.ts";
import { useT } from "../i18n.ts";
import { isComposingKey } from "../keyboard.ts";
import {
  buildPresentationModel,
  canStepNext,
  canStepPrev,
  filterPresentationItems,
  stepFirstChild,
  stepLast,
  stepNext,
  stepParent,
  stepPrev,
  stepSibling,
  zoomCameraAt,
  type PresentationCamera,
  type PresentationItem,
  type PresentationPosition,
} from "../presentation.ts";
import type { MapContent } from "../types.ts";
import { ToolButton } from "./AppMenu.tsx";
import { branchPath } from "./BranchLayer.tsx";

interface Props {
  mapRef: RefObject<HTMLElement | null>;
  doc: MapContent;
  layout: string;
  theme: string;
  initialKey?: string | null;
  onOpenLink?: (url: string) => void;
  onExit: () => void;
}

const topics = ".node,.floating-note";

function cardKey(card: HTMLElement | null): string | null {
  if (!card) return null;
  return card.dataset.dropKey || card.dataset.noteKey || null;
}

function findCard(root: ParentNode | null, key: string | null): HTMLElement | null {
  if (!root || !key) return null;
  const escaped = CSS.escape(key);
  return root.querySelector<HTMLElement>(
    `[data-drop-key="${escaped}"], [data-note-key="${escaped}"]`,
  );
}

function stageCenter(stage: HTMLElement) {
  const { clientWidth: width, clientHeight: height } = stage.parentElement!;
  return { width, height, cx: width / 2, cy: height / 2 - 24 };
}

function cameraTransform(
  camera: PresentationCamera,
  cx: number,
  cy: number,
) {
  return `translate(${cx - camera.x * camera.scale}px, ${cy - camera.y * camera.scale}px) scale(${camera.scale})`;
}

// A DOM copy retains the measured layout and curves without any editor listeners.
function snapshot(source: HTMLElement) {
  const map = source.cloneNode(true) as HTMLElement;
  map.style.marginLeft = "0";
  map.style.transform = "none";
  map.querySelectorAll(".selected,.relation-selected").forEach((el) =>
    el.classList.remove("selected", "relation-selected"),
  );
  map
    .querySelectorAll(".summary-delete,.relation-controls,.relation-hit")
    .forEach((el) => el.remove());
  map
    .querySelectorAll<HTMLElement>("textarea,.node-labels,.collapse")
    .forEach((el) => {
      el.inert = true;
    });
  map
    .querySelectorAll<HTMLElement>(".topic-note-badge,.open-link")
    .forEach((el) => {
      el.tabIndex = -1;
    });
  map.querySelectorAll("[title]").forEach((el) => el.removeAttribute("title"));
  for (const card of map.querySelectorAll<HTMLElement>(topics)) {
    const input = card.querySelector("textarea");
    card.setAttribute("role", "button");
    card.setAttribute(
      "aria-label",
      input?.value || input?.placeholder || card.querySelector("img")?.alt || "",
    );
  }
  const arrow = map.querySelector("marker");
  if (arrow) {
    arrow.id = "presentation-arrow";
    map
      .querySelectorAll(".relation-line")
      .forEach((el) => el.setAttribute("marker-end", "url(#presentation-arrow)"));
  }
  return map;
}

interface FrameResult {
  camera: PresentationCamera;
  parent: HTMLElement | null;
  group: HTMLElement[];
  contextCards: HTMLElement[];
  summaryBracket: HTMLElement | null;
  relationGroups: Element[];
}

function frame(
  stage: HTMLElement,
  card: HTMLElement | null,
  item: PresentationItem | undefined,
  revealMode: boolean,
  revealed: number,
  animate: boolean,
): FrameResult {
  const map = stage.firstElementChild as HTMLElement;
  const { width, height, cx, cy } = stageCenter(stage);
  const from = getComputedStyle(stage).transform;
  stage.getAnimations().forEach((animation) => animation.cancel());
  stage.style.transform = "none";

  const parent =
    card
      ?.closest(".branch")
      ?.parentElement?.closest(".node-row")
      ?.querySelector<HTMLElement>(":scope > .node") || null;

  let childCards: HTMLElement[] = [];
  if (card && item?.childKeys.length) {
    childCards = item.childKeys
      .map((key) => findCard(map, key))
      .filter((el): el is HTMLElement => !!el);
  } else if (card) {
    childCards = Array.from(
      card.parentElement?.querySelectorAll<HTMLElement>(
        ":scope > .children > .branch > .node-row > .node",
      ) || [],
    );
  }
  const visibleChildren = revealMode
    ? childCards.slice(0, revealed)
    : childCards;
  const group = card ? [card, ...visibleChildren] : [];

  const summaryGroup = card?.closest<HTMLElement>(".summary-group") || null;
  const summaryBracket =
    summaryGroup && card && summaryGroup.dataset.summaryKey === cardKey(card)
      ? summaryGroup.querySelector<HTMLElement>(":scope > .summary-bracket")
      : null;

  const contextCards: HTMLElement[] = [];
  if (summaryBracket && item?.summaryTopics?.length) {
    for (const memberKey of item.summaryTopics) {
      const member = findCard(map, memberKey);
      if (member) contextCards.push(member);
    }
  }

  const fit = (box: ReturnType<typeof elementBounds>) =>
    Math.min(
      Math.max(1, width - 80) / box.width,
      Math.max(1, height - 120) / box.height,
    );
  let bounds = card ? elementBounds(group) : contentBounds(map);
  const limit = !card ? 1.5 : group.length > 1 ? 2.3 : 2.8;
  if (parent) {
    // Keep the parent in view unless it would shrink the branch by more than a quarter.
    const context = elementBounds([parent, ...group]);
    if (fit(context) >= Math.min(limit, fit(bounds)) * 0.75) bounds = context;
  } else if (summaryBracket) {
    const context = elementBounds([summaryBracket, ...group, ...contextCards]);
    if (fit(context) >= Math.min(limit, fit(bounds)) * 0.7) bounds = context;
  }

  const zoom = Math.min(limit, fit(bounds));
  const camera: PresentationCamera = {
    x: bounds.left + bounds.width / 2,
    y: bounds.top + bounds.height / 2,
    scale: zoom,
  };

  const lines = map.querySelector(".branch-layer")!;
  lines.querySelector(".presentation-lines")?.remove();
  if (card) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.classList.add("presentation-lines");
    const fishbone = map.matches(".layout-fishbone,.layout-reverse-fishbone");
    const curves = group.map((child) => {
      const source = child === card ? parent : card;
      if (!source || (fishbone && source.parentElement?.parentElement === map))
        return "";
      return branchPath(
        source,
        child,
        source.parentElement!.querySelector(":scope > .collapse"),
        map.classList.contains("layout-org"),
        (element) => element.getBoundingClientRect(),
      );
    });
    path.setAttribute("d", curves.join(""));
    lines.append(path);
  }

  const relationGroups: Element[] = [];
  const activeKey = cardKey(card);
  if (activeKey) {
    map
      .querySelectorAll(".relation-layer > g[data-from][data-to]")
      .forEach((groupEl) => {
        if (
          groupEl.getAttribute("data-from") === activeKey ||
          groupEl.getAttribute("data-to") === activeKey
        ) {
          relationGroups.push(groupEl);
        }
      });
  }

  const targetTransform = cameraTransform(camera, cx, cy);
  stage.style.transform = targetTransform;
  if (
    animate &&
    from !== "none" &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    const start = new DOMMatrix(from);
    const x0 = (cx - start.e) / start.a;
    const y0 = (cy - start.f) / start.a;
    // Pull back on long jumps so both endpoints pass through the frame together.
    const distance = Math.max(
      Math.abs(x0 - camera.x) / width,
      Math.abs(y0 - camera.y) / height,
    );
    const frames = [{ transform: from }];
    if (distance * Math.min(start.a, zoom) > 0.4) {
      frames.push({
        transform: cameraTransform(
          {
            x: (x0 + camera.x) / 2,
            y: (y0 + camera.y) / 2,
            scale: 0.35 / distance,
          },
          cx,
          cy,
        ),
      });
    }
    frames.push({ transform: targetTransform });
    stage.animate(frames, {
      duration: frames.length === 3 ? 560 : 420,
      easing: "cubic-bezier(.38,0,.18,1)",
    });
  }

  return {
    camera,
    parent,
    group,
    contextCards,
    summaryBracket,
    relationGroups,
  };
}

function applyCameraTransform(
  stage: HTMLElement,
  camera: PresentationCamera,
  animate = false,
) {
  const { cx, cy } = stageCenter(stage);
  const from = getComputedStyle(stage).transform;
  stage.getAnimations().forEach((animation) => animation.cancel());
  const next = cameraTransform(camera, cx, cy);
  stage.style.transform = next;
  if (
    animate &&
    from !== "none" &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    stage.animate([{ transform: from }, { transform: next }], {
      duration: 260,
      easing: "cubic-bezier(.38,0,.18,1)",
    });
  }
}

// A new presentation must wait for the last one's window restoration.
let fullscreenQueue = Promise.resolve();

async function queryFullscreen(): Promise<boolean> {
  const win = window.__TAURI__?.window?.getCurrentWindow?.();
  if (win?.isFullscreen) {
    try {
      return await win.isFullscreen();
    } catch {
      return false;
    }
  }
  return !!document.fullscreenElement;
}

async function applyFullscreen(enabled: boolean): Promise<boolean> {
  const win = window.__TAURI__?.window?.getCurrentWindow?.();
  if (win?.setFullscreen) {
    try {
      await win.setFullscreen(enabled);
      return enabled;
    } catch {
      return queryFullscreen();
    }
  }
  if (!document.fullscreenEnabled) return false;
  try {
    if (enabled && !document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
    } else if (!enabled && document.fullscreenElement) {
      await document.exitFullscreen();
    }
  } catch {
    // Ignore browser gesture/permission rejections.
  }
  return !!document.fullscreenElement;
}

const shortcutGroups = [
  {
    heading: "Navigation",
    items: [
      ["→ / Space / PageDown", "Next step"],
      ["← / PageUp", "Previous step"],
      ["↓ / ↑", "Next / previous sibling"],
      ["Enter / Backspace", "Child / parent topic"],
      ["Home / End", "Overview / last topic"],
      ["Shift+F5", "Present from topic"],
    ],
  },
  {
    heading: "View",
    items: [
      ["R", "Reveal step by step"],
      ["+ / - / Ctrl+Wheel", "Zoom in / out"],
      ["Drag / Wheel", "Pan view"],
      ["0", "Reset view"],
      ["F / F11", "Fullscreen"],
    ],
  },
  {
    heading: "Tools",
    items: [
      ["N", "Topic note"],
      ["O / G", "Outline"],
      ["L", "Laser pointer"],
      ["B / W", "Blank screen (black / white)"],
      ["?", "Keyboard shortcuts"],
      ["Esc", "Close overlay / Exit presentation"],
    ],
  },
] as const;

export default function Presentation({
  mapRef,
  doc,
  layout,
  theme,
  initialKey = null,
  onOpenLink,
  onExit,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const outlineInput = useRef<HTMLInputElement>(null);
  const highlightedRow = useRef<HTMLButtonElement>(null);
  const laserDot = useRef<SVGCircleElement>(null);
  const laserHalo = useRef<SVGCircleElement>(null);
  const laserTrail = useRef<SVGPolylineElement>(null);
  const laserSamples = useRef<{ x: number; y: number; t: number }[]>([]);
  const timer = useRef<number>(0);
  const mountedRef = useRef(false);
  const cameraRef = useRef<PresentationCamera>({ x: 0, y: 0, scale: 1 });
  const autoCameraRef = useRef<PresentationCamera>({ x: 0, y: 0, scale: 1 });
  const panRef = useRef<{
    id: number;
    startX: number;
    startY: number;
    camX: number;
    camY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const requestToggle = useRef<() => void>(() => {});

  const t = useT();
  const model = useMemo(
    () => buildPresentationModel(doc, layout),
    [doc, layout],
  );

  const [position, setPosition] = useState<PresentationPosition>(() => ({
    key: initialKey && model.byKey.has(initialKey) ? initialKey : null,
    revealed: 0,
  }));
  const [revealMode, setRevealMode] = useState(false);
  const [manualView, setManualView] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [outlineQuery, setOutlineQuery] = useState("");
  const [outlineCursor, setOutlineCursor] = useState(0);
  const [laser, setLaser] = useState(false);
  const [pulses, setPulses] = useState<{ id: number; x: number; y: number }[]>(
    [],
  );
  const [curtain, setCurtain] = useState<"black" | "white" | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [lightbox, setLightbox] = useState<{ src: string; text: string } | null>(
    null,
  );

  const currentItem = position.key ? model.byKey.get(position.key) : undefined;
  const currentIndex = position.key
    ? (model.indexByKey.get(position.key) ?? -1)
    : -1;
  const hasPrev = canStepPrev(model, position, revealMode);
  const hasNext = canStepNext(model, position, revealMode);

  const filteredItems = useMemo(
    () => filterPresentationItems(model, outlineQuery),
    [model, outlineQuery],
  );

  const wake = useCallback(() => {
    const root = dialog.current;
    if (!root) return;
    root.classList.remove("idle");
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => root.classList.add("idle"), 2800);
  }, []);

  const restoreFocus = useCallback(() => {
    const card = findCard(stage.current, position.key);
    (card ?? dialog.current)?.focus({ preventScroll: true });
  }, [position.key]);

  useLayoutEffect(() => {
    const root = dialog.current!;
    const map = snapshot(mapRef.current!);
    stage.current!.append(map);
    root.showModal();
    wake();
    let active = true;
    let initial = false;
    let current = false;
    function syncFullscreen(value: boolean) {
      current = value;
      if (active) setFullscreen(value);
    }
    fullscreenQueue = fullscreenQueue.then(async () => {
      if (!active) return;
      initial = await queryFullscreen();
      syncFullscreen(initial);
    });
    requestToggle.current = () => {
      fullscreenQueue = fullscreenQueue.then(async () => {
        if (active) syncFullscreen(await applyFullscreen(!current));
      });
      wake();
    };
    function onFullscreenChange() {
      syncFullscreen(!!document.fullscreenElement);
    }
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => {
      active = false;
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      clearTimeout(timer.current);
      fullscreenQueue = fullscreenQueue.then(async () => {
        if (initial !== current) await applyFullscreen(initial);
      });
      root.close();
      map.remove();
    };
  }, [mapRef, wake]);

  useLayoutEffect(() => {
    const view = stage.current!;
    const card = findCard(view, position.key);
    const animate = mountedRef.current;
    mountedRef.current = true;
    const result = frame(
      view,
      card,
      currentItem,
      revealMode,
      position.revealed,
      animate,
    );
    cameraRef.current = result.camera;
    autoCameraRef.current = result.camera;
    setManualView(false);

    card?.classList.add("selected");
    result.parent?.classList.add("presentation-parent");
    result.contextCards.forEach((el) => el.classList.add("presentation-parent"));
    result.group.forEach((el) => el.classList.add("presentation-topic"));
    result.summaryBracket?.classList.add("presentation-highlight");
    result.relationGroups.forEach((el) =>
      el.classList.add("presentation-relation"),
    );

    if (!outlineOpen && !helpOpen && !lightbox) {
      (card ?? dialog.current!).focus({ preventScroll: true });
    }

    function resize() {
      const resized = frame(
        view,
        card,
        currentItem,
        revealMode,
        position.revealed,
        false,
      );
      cameraRef.current = resized.camera;
      autoCameraRef.current = resized.camera;
      setManualView(false);
    }
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      card?.classList.remove("selected");
      result.parent?.classList.remove("presentation-parent");
      result.contextCards.forEach((el) =>
        el.classList.remove("presentation-parent"),
      );
      result.group.forEach((el) => el.classList.remove("presentation-topic"));
      result.summaryBracket?.classList.remove("presentation-highlight");
      result.relationGroups.forEach((el) =>
        el.classList.remove("presentation-relation"),
      );
    };
  }, [position, currentItem, revealMode]);

  useEffect(() => {
    if (!outlineOpen) return;
    setOutlineCursor(0);
    requestAnimationFrame(() => outlineInput.current?.focus());
  }, [outlineOpen]);

  useEffect(() => {
    setOutlineCursor((cursor) =>
      filteredItems.length
        ? Math.min(cursor, filteredItems.length - 1)
        : 0,
    );
  }, [filteredItems.length]);

  useLayoutEffect(() => {
    highlightedRow.current?.scrollIntoView({ block: "nearest" });
  }, [outlineOpen, outlineCursor, filteredItems]);

  useEffect(() => {
    if (!laser) {
      laserSamples.current = [];
      return;
    }
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    function tick() {
      const now = performance.now();
      const samples = laserSamples.current.filter(
        (point) => now - point.t < 180,
      );
      laserSamples.current = samples;
      if (laserTrail.current) {
        laserTrail.current.setAttribute(
          "points",
          reduced
            ? ""
            : samples.map((point) => `${point.x},${point.y}`).join(" "),
        );
      }
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [laser]);

  function navigateTo(next: PresentationPosition) {
    setPosition(next);
    wake();
  }

  function showKey(key: string | null) {
    if (key === model.rootKey) {
      navigateTo({ key: null, revealed: 0 });
      return;
    }
    navigateTo({ key, revealed: 0 });
  }

  function toggleReveal() {
    setRevealMode((prev) => {
      const next = !prev;
      setPosition((pos) => ({ key: pos.key, revealed: 0 }));
      return next;
    });
    wake();
  }

  function resetView() {
    const view = stage.current;
    if (!view) return;
    cameraRef.current = autoCameraRef.current;
    applyCameraTransform(view, autoCameraRef.current, true);
    restoreFocus();
    setManualView(false);
    wake();
  }

  function zoomBy(factor: number, pointer?: { x: number; y: number }) {
    const view = stage.current;
    const root = dialog.current;
    if (!view || !root) return;
    const rect = root.getBoundingClientRect();
    const { cx, cy } = stageCenter(view);
    const anchor = pointer ?? { x: cx, y: cy };
    const next = zoomCameraAt(
      cameraRef.current,
      { cx, cy },
      { x: anchor.x - rect.left, y: anchor.y - rect.top },
      factor,
      autoCameraRef.current.scale,
    );
    cameraRef.current = next;
    applyCameraTransform(view, next, false);
    setManualView(true);
    wake();
  }

  function spawnPulse(x: number, y: number) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = Date.now() + Math.random();
    setPulses((list) => [...list, { id, x, y }]);
    window.setTimeout(() => {
      setPulses((list) => list.filter((item) => item.id !== id));
    }, 520);
  }

  function handleDismiss() {
    if (lightbox) {
      setLightbox(null);
      requestAnimationFrame(restoreFocus);
      return;
    }
    if (curtain) {
      setCurtain(null);
      requestAnimationFrame(restoreFocus);
      return;
    }
    if (helpOpen) {
      setHelpOpen(false);
      requestAnimationFrame(restoreFocus);
      return;
    }
    if (outlineOpen) {
      setOutlineOpen(false);
      requestAnimationFrame(restoreFocus);
      return;
    }
    onExit();
  }

  const revealHint =
    revealMode && currentItem && currentItem.childKeys.length > 0
      ? ` · ${position.revealed}/${currentItem.childKeys.length}`
      : "";
  const progressText =
    model.items.length > 0
      ? `${currentIndex >= 0 ? currentIndex + 1 : 0} / ${model.items.length}${revealHint}`
      : "0 / 0";

  const currentNotes = position.key === null ? model.rootNotes : currentItem?.notes;

  return (
    <dialog
      className={
        "canvas presentation" +
        (position.key ? " focused" : "") +
        (laser ? " laser-active" : "") +
        (manualView ? " manual-view" : "")
      }
      ref={dialog}
      data-template={theme}
      aria-label={t("Present")}
      onPointerMove={(event) => {
        wake();
        if (laser && dialog.current) {
          const rect = dialog.current.getBoundingClientRect();
          const x = event.clientX - rect.left;
          const y = event.clientY - rect.top;
          const overChrome = !!(event.target as Element).closest(
            ".presentation-controls,.presentation-breadcrumbs,.presentation-note,.presentation-outline,.presentation-help",
          );
          const visible = !overChrome && !curtain && !lightbox;
          if (laserDot.current) {
            laserDot.current.setAttribute("cx", String(x));
            laserDot.current.setAttribute("cy", String(y));
            laserDot.current.style.opacity = visible ? "1" : "0";
          }
          if (laserHalo.current) {
            laserHalo.current.setAttribute("cx", String(x));
            laserHalo.current.setAttribute("cy", String(y));
            laserHalo.current.style.opacity = visible ? "0.38" : "0";
          }
          if (visible) {
            laserSamples.current.push({ x, y, t: performance.now() });
            if (laserSamples.current.length > 18) laserSamples.current.shift();
          }
        }
        const pan = panRef.current;
        if (pan && pan.id === event.pointerId && stage.current) {
          const dx = event.clientX - pan.startX;
          const dy = event.clientY - pan.startY;
          if (!pan.moved && Math.hypot(dx, dy) >= 5) {
            pan.moved = true;
          }
          if (pan.moved) {
            const scale = cameraRef.current.scale;
            const next: PresentationCamera = {
              x: pan.camX - dx / scale,
              y: pan.camY - dy / scale,
              scale,
            };
            cameraRef.current = next;
            applyCameraTransform(stage.current, next, false);
            setManualView(true);
          }
        }
      }}
      onPointerDown={(event) => {
        if (
          event.button !== 0 ||
          laser ||
          curtain ||
          lightbox ||
          helpOpen
        )
          return;
        const target = event.target as Element;
        if (
          target.closest(
            ".presentation-controls,.presentation-breadcrumbs,.presentation-note,.presentation-outline,.presentation-help,.presentation-lightbox,.presentation-curtain",
          )
        )
          return;
        panRef.current = {
          id: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          camX: cameraRef.current.x,
          camY: cameraRef.current.y,
          moved: false,
        };
      }}
      onPointerUp={(event) => {
        if (panRef.current?.id === event.pointerId) {
          if (panRef.current.moved) {
            suppressClickRef.current = true;
          }
          panRef.current = null;
        }
      }}
      onPointerCancel={() => {
        panRef.current = null;
      }}
      onWheel={(event) => {
        if (curtain || lightbox || helpOpen) return;
        const target = event.target as Element;
        if (
          target.closest(
            ".presentation-outline,.presentation-note,.presentation-help",
          )
        )
          return;
        event.preventDefault();
        const view = stage.current;
        if (!view) return;
        if (event.ctrlKey || event.metaKey) {
          const factor = Math.pow(1.0018, -event.deltaY);
          zoomBy(factor, { x: event.clientX, y: event.clientY });
          return;
        }
        const scale = cameraRef.current.scale;
        const next: PresentationCamera = {
          x: cameraRef.current.x + event.deltaX / scale,
          y: cameraRef.current.y + event.deltaY / scale,
          scale,
        };
        cameraRef.current = next;
        applyCameraTransform(view, next, false);
        setManualView(true);
        wake();
      }}
      onFocus={wake}
      onContextMenu={(event) => event.preventDefault()}
      onCancel={(event) => {
        event.preventDefault();
        handleDismiss();
      }}
      onClick={(event) => {
        if (suppressClickRef.current) {
          suppressClickRef.current = false;
          return;
        }
        const target = event.target as Element;
        if (
          target.closest(
            ".presentation-controls,.presentation-breadcrumbs,.presentation-note,.presentation-outline,.presentation-help,.presentation-lightbox,.presentation-curtain",
          )
        )
          return;
        if (laser && dialog.current) {
          const rect = dialog.current.getBoundingClientRect();
          spawnPulse(event.clientX - rect.left, event.clientY - rect.top);
          restoreFocus();
          return;
        }

        const card = target.closest<HTMLElement>(topics);
        const key = cardKey(card);

        const img = target.closest<HTMLImageElement>(".node img");
        if (img && card) {
          if (key && key !== position.key) showKey(key);
          const item = key ? model.byKey.get(key) : undefined;
          setLightbox({
            src: img.src,
            text: item?.text || img.alt || "",
          });
          return;
        }

        const noteBadge = target.closest(".topic-note-badge");
        if (noteBadge && card) {
          if (key && key !== position.key) showKey(key);
          setNoteOpen(true);
          return;
        }

        const linkButton = target.closest(".open-link");
        if (linkButton && key) {
          const link = key === model.rootKey ? model.rootLink : model.byKey.get(key)?.link;
          if (link && onOpenLink) {
            if (key !== position.key) showKey(key);
            onOpenLink(link.url);
            return;
          }
        }

        if (key && key === position.key && manualView) {
          resetView();
          return;
        }
        showKey(key);
      }}
      onKeyDown={(event) => {
        if (isComposingKey(event)) return;

        if (lightbox) {
          if (event.key === "Escape") {
            event.preventDefault();
            handleDismiss();
          } else {
            event.preventDefault();
          }
          return;
        }

        if (curtain) {
          if (!["Shift", "Control", "Alt", "Meta"].includes(event.key)) {
            event.preventDefault();
            setCurtain(null);
            requestAnimationFrame(restoreFocus);
          }
          return;
        }

        if (helpOpen) {
          if (event.key === "Escape" || event.key === "?") {
            event.preventDefault();
            setHelpOpen(false);
            requestAnimationFrame(restoreFocus);
          }
          return;
        }

        const target = event.target as Element;
        if (target.closest(".presentation-outline input")) {
          if (event.key === "Escape") {
            event.preventDefault();
            setOutlineOpen(false);
            requestAnimationFrame(restoreFocus);
          } else if (event.key === "ArrowDown") {
            event.preventDefault();
            setOutlineCursor((cursor) =>
              filteredItems.length
                ? (cursor + 1) % filteredItems.length
                : 0,
            );
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setOutlineCursor((cursor) =>
              filteredItems.length
                ? (cursor - 1 + filteredItems.length) % filteredItems.length
                : 0,
            );
          } else if (event.key === "Enter" && filteredItems[outlineCursor]) {
            event.preventDefault();
            showKey(filteredItems[outlineCursor].key);
            setOutlineOpen(false);
          }
          return;
        }

        if (event.ctrlKey || event.metaKey) {
          event.preventDefault();
          if (!event.altKey) {
            if (event.key === "+" || event.key === "=") zoomBy(1.2);
            else if (event.key === "-") zoomBy(1 / 1.2);
            else if (event.key === "0") resetView();
          }
          return;
        }

        if (event.altKey) return;

        if (event.key === "?") {
          event.preventDefault();
          setHelpOpen((open) => !open);
          wake();
          return;
        }

        if (event.key === "+" || event.key === "=") {
          event.preventDefault();
          zoomBy(1.2);
          return;
        }

        if (event.shiftKey) return;

        const lower = event.key.toLowerCase();
        if (event.key === "Escape") handleDismiss();
        else if (event.key === "Home") navigateTo({ key: null, revealed: 0 });
        else if (event.key === "End")
          navigateTo(stepLast(model, revealMode));
        else if (event.key === "ArrowLeft" || event.key === "PageUp")
          navigateTo(stepPrev(model, position, revealMode));
        else if (
          event.key === "ArrowRight" ||
          event.key === "PageDown" ||
          (event.key === " " && !target.closest("button, input"))
        )
          navigateTo(stepNext(model, position, revealMode));
        else if (event.key === "ArrowDown")
          navigateTo(stepSibling(model, position, 1));
        else if (event.key === "ArrowUp")
          navigateTo(stepSibling(model, position, -1));
        else if (event.key === "Backspace")
          navigateTo(stepParent(model, position));
        else if (event.key === "Enter" && target.matches(topics)) {
          const key = cardKey(target as HTMLElement);
          if (key && key === position.key) {
            navigateTo(stepFirstChild(model, position));
          } else {
            showKey(key);
          }
        } else if (event.key === "-") zoomBy(1 / 1.2);
        else if (event.key === "0") resetView();
        else if (lower === "r") toggleReveal();
        else if (lower === "n") {
          setNoteOpen((open) => !open);
          wake();
        } else if (lower === "o" || lower === "g") {
          setOutlineOpen((open) => !open);
          wake();
        } else if (lower === "l") {
          setLaser((active) => !active);
          wake();
        } else if (lower === "b") {
          setCurtain("black");
          wake();
        } else if (lower === "w") {
          setCurtain("white");
          wake();
        } else if (lower === "f" || event.key === "F11") {
          if (!event.repeat) requestToggle.current();
        } else return;
        event.preventDefault();
      }}
    >
      <div className="presentation-stage" ref={stage} />

      {currentItem && (
        <nav
          className="chrome-island presentation-breadcrumbs"
          aria-label={t("Breadcrumb")}
        >
          <button
            type="button"
            className="breadcrumb-item"
            onClick={() => showKey(null)}
          >
            {model.rootText || t("Show overview")}
          </button>
          {currentItem.path.map((crumb, index) => {
            const isCurrent = index === currentItem.path.length - 1;
            return (
              <span key={crumb.key} className="breadcrumb-segment">
                <span className="breadcrumb-sep" aria-hidden="true">
                  ›
                </span>
                <button
                  type="button"
                  className={
                    "breadcrumb-item" + (isCurrent ? " current" : "")
                  }
                  aria-current={isCurrent ? "location" : undefined}
                  onClick={() =>
                    isCurrent && manualView ? resetView() : showKey(crumb.key)
                  }
                >
                  {crumb.text || t("Empty topic")}
                </button>
              </span>
            );
          })}
        </nav>
      )}

      {noteOpen && (
        <aside
          className="presentation-note"
          aria-label={t("Topic note")}
        >
          <div className="presentation-panel-header">
            <h3>{currentItem?.text || model.rootText || t("Topic note")}</h3>
            <ToolButton
              name="Close"
              onClick={() => {
                setNoteOpen(false);
                requestAnimationFrame(restoreFocus);
              }}
            />
          </div>
          <div className="presentation-note-body">
            {currentNotes ? (
              <p>{currentNotes}</p>
            ) : (
              <p className="presentation-muted">
                {t("No note for this topic")}
              </p>
            )}
          </div>
        </aside>
      )}

      {outlineOpen && (
        <aside
          className="presentation-outline"
          aria-label={t("Outline")}
        >
          <div className="presentation-panel-header">
            <h3>{t("Outline")}</h3>
            <ToolButton
              name="Close"
              onClick={() => {
                setOutlineOpen(false);
                requestAnimationFrame(restoreFocus);
              }}
            />
          </div>
          <div className="presentation-outline-search">
            <input
              ref={outlineInput}
              type="search"
              value={outlineQuery}
              placeholder={t("Jump to topic…")}
              aria-label={t("Jump to topic…")}
              onChange={(event) => setOutlineQuery(event.target.value)}
            />
          </div>
          <ul className="presentation-outline-list" role="listbox">
            <li>
              <button
                type="button"
                className={
                  "presentation-outline-row" + (!position.key ? " active" : "")
                }
                onClick={() => {
                  showKey(null);
                  setOutlineOpen(false);
                }}
              >
                <span className="outline-item-text">
                  {model.rootText || t("Show overview")}
                </span>
                <small>{t("Overview")}</small>
              </button>
            </li>
            {filteredItems.map((item, idx) => (
              <li key={item.key}>
                <button
                  ref={idx === outlineCursor ? highlightedRow : undefined}
                  type="button"
                  className={
                    "presentation-outline-row" +
                    (item.key === position.key ? " active" : "") +
                    (idx === outlineCursor ? " highlighted" : "")
                  }
                  style={{
                    paddingLeft: `${10 + Math.min(item.depth - 1, 6) * 14}px`,
                  }}
                  onClick={() => {
                    showKey(item.key);
                    setOutlineOpen(false);
                  }}
                >
                  <span className="outline-item-text">
                    {item.text || t("Empty topic")}
                  </span>
                  {item.kind === "summary" && <small>{t("Summary")}</small>}
                  {item.kind === "floating-topic" && (
                    <small>{t("Independent topic")}</small>
                  )}
                  {item.kind === "floating-note" && (
                    <small>{t("Floating note")}</small>
                  )}
                </button>
              </li>
            ))}
            {!filteredItems.length && (
              <li className="presentation-outline-empty">{t("No matches")}</li>
            )}
          </ul>
        </aside>
      )}

      {laser && (
        <svg className="presentation-laser" aria-hidden="true">
          <polyline ref={laserTrail} className="presentation-laser-trail" />
          <circle
            ref={laserHalo}
            className="presentation-laser-halo"
            r="14"
            style={{ opacity: 0 }}
          />
          <circle
            ref={laserDot}
            className="presentation-laser-dot"
            r="5"
            style={{ opacity: 0 }}
          />
        </svg>
      )}

      {pulses.map((pulse) => (
        <span
          key={pulse.id}
          className="presentation-pulse"
          style={{ left: pulse.x, top: pulse.y }}
          aria-hidden="true"
        />
      ))}

      {lightbox && (
        <div
          className="overlay presentation-lightbox"
          onClick={() => {
            setLightbox(null);
            requestAnimationFrame(restoreFocus);
          }}
        >
          <div className="preview">
            <img
              src={lightbox.src}
              alt={lightbox.text || t("Topic image")}
            />
            {lightbox.text && <p>{lightbox.text}</p>}
          </div>
        </div>
      )}

      {helpOpen && (
        <div
          className="overlay presentation-help-backdrop"
          onClick={(event) => {
            event.stopPropagation();
            handleDismiss();
          }}
        >
          <div
            className="presentation-help"
            role="region"
            aria-label={t("Keyboard shortcuts")}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="presentation-panel-header">
              <h3>{t("Keyboard shortcuts")}</h3>
              <ToolButton
                name="Close"
                onClick={() => {
                  setHelpOpen(false);
                  requestAnimationFrame(restoreFocus);
                }}
              />
            </div>
            <div className="presentation-help-grid">
              {shortcutGroups.map((group) => (
                <section key={group.heading}>
                  <h4>{t(group.heading)}</h4>
                  <dl>
                    {group.items.map(([keys, label]) => (
                      <div key={keys} className="shortcut-row">
                        <dt>
                          <kbd>{keys}</kbd>
                        </dt>
                        <dd>{t(label)}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
            </div>
          </div>
        </div>
      )}

      {curtain && (
        <div
          className={`presentation-curtain ${curtain}`}
          role="button"
          tabIndex={0}
          aria-label={t("Resume presentation")}
          onClick={() => {
            setCurtain(null);
            requestAnimationFrame(restoreFocus);
          }}
        >
          <span>{t("Press any key or click to resume")}</span>
        </div>
      )}

      <div className="chrome-island presentation-controls">
        <ToolButton
          name="Previous step"
          shortcut="←"
          disabled={!hasPrev}
          onClick={() => navigateTo(stepPrev(model, position, revealMode))}
        />
        <output
          className="presentation-progress"
          aria-label={t("Presentation progress")}
        >
          {progressText}
        </output>
        <ToolButton
          name="Next step"
          shortcut="→"
          disabled={!hasNext}
          onClick={() => navigateTo(stepNext(model, position, revealMode))}
        />
        <ToolButton
          name="Show overview"
          shortcut="Home"
          onClick={() => showKey(null)}
        />
        <span className="tool-divider" />
        <ToolButton
          name="Reveal step by step"
          shortcut="R"
          aria-pressed={revealMode}
          onClick={toggleReveal}
        />
        <ToolButton
          name="Topic note"
          shortcut="N"
          className={currentNotes ? "has-note" : undefined}
          aria-pressed={noteOpen}
          onClick={() => {
            setNoteOpen((open) => !open);
            wake();
          }}
        />
        <ToolButton
          name="Outline"
          shortcut="O"
          aria-expanded={outlineOpen}
          onClick={() => {
            setOutlineOpen((open) => !open);
            wake();
          }}
        />
        <ToolButton
          name="Laser pointer"
          shortcut="L"
          aria-pressed={laser}
          onClick={() => {
            setLaser((active) => !active);
            wake();
          }}
        />
        <ToolButton
          name="Blank screen"
          shortcut="B"
          aria-pressed={curtain !== null}
          onClick={() => {
            setCurtain((value) => (value ? null : "black"));
            wake();
          }}
        />
        <ToolButton
          name="Reset view"
          shortcut="0"
          disabled={!manualView}
          onClick={resetView}
        />
        <span className="tool-divider" />
        <ToolButton
          name="Fullscreen"
          shortcut="F"
          aria-pressed={fullscreen}
          onClick={() => requestToggle.current()}
        />
        <ToolButton
          name="Keyboard shortcuts"
          shortcut="?"
          aria-expanded={helpOpen}
          onClick={() => {
            setHelpOpen((open) => !open);
            wake();
          }}
        />
        <ToolButton
          name="Exit presentation"
          shortcut="Esc"
          onClick={onExit}
        />
      </div>
    </dialog>
  );
}
