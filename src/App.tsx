import { fitContextMenu } from "./contextMenu.ts";
import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useContextMenus } from "./hooks/useContextMenus.ts";
import { useTopicFocus } from "./hooks/useTopicFocus.ts";
import { useTopicActions } from "./hooks/useTopicActions.ts";
import Canvas from "./components/Canvas.tsx";
import { MenuLabel, ToolButton } from "./components/AppMenu.tsx";
import FindBar from "./components/FindBar.tsx";
import {
  FilePanel,
  TabSwitcher,
  fileName,
} from "./components/WorkspacePanels.tsx";
import { LayoutMenu } from "./components/WorkspaceMenu.tsx";
import TabBar from "./components/TabBar.tsx";
import StatusBar from "./components/StatusBar.tsx";
import TopicContextMenus from "./components/TopicContextMenus.tsx";
import TopicMetadataInspector, {
  type MetadataTab,
} from "./components/TopicMetadataInspector.tsx";
import { collectMapLabels } from "./topicMetadata.ts";
import RelationGuide from "./components/RelationGuide.tsx";
import RelationEditor from "./components/RelationEditor.tsx";
import CloseTabDialog from "./components/CloseTabDialog.tsx";
import ConfirmDialog from "./components/ConfirmDialog.tsx";
import SettingsDialog from "./components/SettingsDialog.tsx";
import PrintDocument from "./components/PrintDocument.tsx";
import StructurePanel from "./components/StructurePanel.tsx";
import type { NodeHandlers } from "./components/MindNode.tsx";
import { resolveLayout } from "./layouts.ts";
import { resolveTemplate } from "./templates.ts";
import { aiMindmapPrompt } from "./aiPrompt.ts";
import {
  copyTextToClipboard,
  readTextFromClipboard,
  validateClipboardText,
} from "./clipboard.ts";
import { validateTabCount } from "./limits.ts";
import {
  isBlankMap,
  outlineToMap,
  parseMarkdownOutline,
  parseOutlinePaste,
} from "./markdownImport.ts";
import {
  adjacentNode,
  handleEditorShortcut,
  workspaceShortcut,
} from "./keyboard.ts";
import {
  findNode,
  findParent,
  makeKey,
  tabViewKey,
  treeForKey,
} from "./model.ts";
import type {
  Workspace,
  FloatingTopic,
  MindNode as NodeData,
} from "./types.ts";
import { useCanvas } from "./hooks/useCanvas.ts";
import { useWorkspace } from "./hooks/useWorkspace.ts";
import { useDocumentFile } from "./hooks/useDocumentFile.ts";
import { useRelations } from "./hooks/useRelations.ts";
import { useNodeDrag } from "./hooks/useNodeDrag.ts";
import { invoke } from "./tauri.ts";
import { LanguageProvider } from "./i18n.ts";
import { usePreferences } from "./hooks/usePreferences.ts";
import { useConfirmation } from "./hooks/useConfirmation.ts";
import { useExports } from "./hooks/useExports.ts";
import { removeMapTopics } from "./mapOperations.ts";
import { useTabs } from "./hooks/useTabs.ts";
import { createSummary, prepareSummaryTopics } from "./summaries.ts";
import { revealTopic } from "./search.ts";

const noFloatingTopics: FloatingTopic[] = [];
const editorSelector = "input,textarea,select,[contenteditable]";

export default function App() {
  const {
    languagePreference,
    setLanguagePreference,
    language,
    display,
    setDisplay,
    settingsOpen,
    setSettingsOpen,
    t,
  } = usePreferences();
  const openingRef = useRef(false);
  const pathRef = useRef("");
  const [status, setStatus] = useState(
    "Choose a save location after making changes",
  );
  const [error, setError] = useState("");
  const {
    workspace,
    setWorkspace,
    workspaceRef,
    savedRef,
    historyRef,
    redoRef,
    dirtyRef,
    savedVersion,
    markTabsSaved,
    isTabDirty,
    updateDirty,
    recordHistory,
    commit,
    changeTree,
    changeMap,
    travel: travelWorkspace,
  } = useWorkspace(
    openingRef,
    () => {
      if (!pathRef.current) setStatus("Unsaved changes · Save the file first");
    },
    t("Central Topic"),
    (message) => setError(message),
  );
  const [selected, setSelected] = useState<string | null>(
    workspace.tabs[0].tree.key,
  );
  const [multiKeys, setMultiKeys] = useState(() => new Set<string>());
  const [focusTarget, setFocusTarget] = useState<string | null>(null);
  const inputs = useRef(new Map<string, HTMLTextAreaElement>());
  const panelRef = useRef<HTMLElement>(null);
  const commitLinkRef = useRef<(() => boolean) | null>(null);
  const pendingOutlinePaste = useRef<{ cancelled: boolean } | null>(null);
  function commitLink() {
    return commitLinkRef.current?.() ?? true;
  }
  const toolbarRef = useRef<HTMLElement>(null);
  const layoutBefore = useRef<Map<
    string | undefined,
    { left: number; top: number }
  > | null>(null);
  const animationsRef = useRef<Animation[]>([]);
  const viewKey = tabViewKey(workspace.tabs[workspace.active]);
  const {
    mapRef,
    canvasRef,
    zoom,
    setZoom,
    pan,
    setPan,
    adjustZoom,
    fitCanvas,
    centerNode,
    panRef,
    panning,
    setPanning,
    marquee,
    setMarquee,
    panStart,
    panMove,
    panEnd,
  } = useCanvas({
    viewKey,
    inputs,
    finishMotion,
    isDragging: () => !!dragRef.current,
    getRootKey: () =>
      workspaceRef.current.tabs[workspaceRef.current.active].tree.key,
    getDocument: () => workspaceRef.current.tabs[workspaceRef.current.active],
    onSelectMany: (keys) => {
      setMultiKeys(new Set(keys));
      setSelected(keys[0] || null);
      setSelectedRelation(null);
    },
    onBlank: () => {
      selectOne(null);
    },
  });
  const {
    context,
    setContext,
    noteContext,
    setNoteContext,
    canvasContext,
    setCanvasContext,
    openNodeMenu,
    openNoteMenu,
    contextMenu,
    canvasContextMenu,
  } = useContextMenus({
    mapRef,
    zoom,
    selectOne,
    isMultiSelected: (key) => multiKeys.has(key),
    closeRelationMenu: () => setRelationContext(null),
  });
  const [noteFocus, setNoteFocus] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ src: string; text: string } | null>(
    null,
  );
  const { confirmation, confirm, chooseConfirmation } = useConfirmation();
  const [pane, setPane] = useState("");
  const [linkDraft, setLinkDraft] = useState(false);
  const [metadataEditor, setMetadataEditor] = useState<{
    key: string;
    tab: MetadataTab;
  } | null>(null);
  const {
    relationSource,
    setRelationSource,
    selectedRelation,
    setSelectedRelation,
    relationContext,
    setRelationContext,
    relationEdit,
    setRelationEdit,
    cancelRelationEdit,
    startRelation,
    relationPick,
    updateRelation,
    adjustRelation,
    relationIndex,
    editRelation,
    saveRelationLabel,
  } = useRelations({
    workspace,
    workspaceRef,
    changeTree,
    selected,
    multiKeys,
    selectOne,
    setPane,
    setContext,
    setStatus,
  });
  const {
    autoSave,
    path,
    busy,
    busyRef,
    pausedRef,
    composingRef,
    setComposing,
    working,
    setEpoch,
    toggleAutoSave,
    save: saveFile,
    openCopy,
    importMaps,
    newWorkspace,
    importXmind,
  } = useDocumentFile({
    commitLink,
    linkDraft,
    workspace,
    setWorkspace,
    workspaceRef,
    savedRef,
    historyRef,
    redoRef,
    dirtyRef,
    updateDirty,
    openingRef,
    pathRef,
    setStatus,
    setError,
    confirm,
    markTabsSaved,
    recordHistory,
    onOpened: (key) => {
      setPane("");
      closeMenus();
      setRelationSource(null);
      setSelectedRelation(null);
      selectOne(key);
    },
  });
  const dirtyTabs = useMemo(
    () => workspace.tabs.map((tab, index) =>
      (linkDraft && index === workspace.active) || isTabDirty(tab),
    ),
    [workspace.tabs, workspace.active, savedVersion, linkDraft],
  );
  const doc = workspace.tabs[workspace.active];
  const summaryTopics = useMemo(
    () =>
      multiKeys.size >= 2
        ? prepareSummaryTopics(doc, Array.from(multiKeys))
        : null,
    [doc, multiKeys],
  );
  const layout = resolveLayout(doc.tree.layout);
  const theme = resolveTemplate(doc.tree.template);
  const {
    dragRef,
    ghostRef,
    dropTarget,
    canDetach,
    dragGhost,
    dragStart,
    dragMove,
    dragEnd,
    dragCancel,
  } = useNodeDrag({
    workspace,
    workspaceRef,
    changeMap: (next) => changeMap(() => next),
    multiKeys,
    setMultiKeys,
    setSelected,
    setSelectedRelation,
    busyRef,
    composingRef,
    mapRef,
    layout,
    zoom,
    finishMotion,
    layoutBefore,
    animationsRef,
    setStatus,
    setError,
  });

  const {
    setAllTreesCollapsed,
    addFloating,
    changeText,
    changeNoteText,
    addChild,
    removeNode,
    handleKey,
    handlePaste,
  } = useTopicActions({
    workspaceRef,
    changeTree,
    changeMap,
    multiKeys,
    canvasRef,
    mapRef,
    zoom,
    openingRef,
    composingRef,
    selectOne,
    setFocusTarget,
    setNoteFocus,
    cancelRelation: () => {
      setRelationSource(null);
      setSelectedRelation(null);
    },
    closeCanvasMenu: () => setCanvasContext(null),
    setStatus,
    setError,
    t,
  });

  function selectOne(key: string | null) {
    setMultiKeys(new Set());
    setSelected(key);
    setSelectedRelation(null);
  }
  const [summaryFocus, setSummaryFocus] = useState<string | null>(null);
  function addSummary() {
    const ws = workspaceRef.current,
      map = ws.tabs[ws.active];
    const topics = Array.from(multiKeys).filter(
      (key) => key !== map.tree.key && treeForKey(map, key),
    );
    if (topics.length < 2) {
      setStatus("Select at least two topics to add a summary");
      return;
    }
    const key = makeKey();
    if (
      changeMap((current) => createSummary(current, topics, key, t("Summary")))
    ) {
      setSummaryFocus(key);
      setContext(null);
      selectOne(key);
    }
  }
  function removeSummary(key: string) {
    if (changeMap((map) => removeMapTopics(map, new Set([key]))))
      selectOne(null);
  }
  function travel(from: Workspace[], to: Workspace[]) {
    if (busyRef.current || composingRef.current || !from.length || !commitLink())
      return;
    finishMotion();
    setRelationSource(null);
    setSelectedRelation(null);
    const editingNote =
      document.activeElement instanceof Element &&
      document.activeElement.matches(".floating-note textarea");
    const next = travelWorkspace(from, to);
    if (!next) return;
    selectOne(
      editingNote
        ? null
        : selected && treeForKey(next.tabs[next.active], selected)
          ? selected
          : next.tabs[next.active].tree.key,
    );
  }
  const {
    switchTab,
    addTab,
    duplicateTab,
    reorderTab,
    closeTab,
    confirmCloseTab,
    renameTab,
    closeTarget,
    cancelCloseTab,
  } = useTabs({
    workspace,
    workspaceRef,
    commit,
    selectOne,
    setFocusTarget,
    cancelRelation: () => {
      setRelationSource(null);
      setSelectedRelation(null);
    },
    t,
  });
  function finishMotion() {
    animationsRef.current.forEach((animation) => animation.finish());
    animationsRef.current = [];
  }
  const {
    printDocument,
    exportImage,
    exportMarkdown,
    exportPdf,
    exportXmind,
    exportTab,
  } = useExports({
    workspaceRef,
    mapRef,
    canvasRef,
    zoom,
    busyRef,
    composingRef,
    finishMotion,
    working,
    setEpoch,
    setError,
    setStatus,
    t,
  });
  function selectResult(key: string, center = false) {
    if (center) {
      finishMotion();
      changeMap((map) => revealTopic(map, key, inputs.current));
      requestAnimationFrame(() => {
        const ws = workspaceRef.current;
        if (tabViewKey(ws.tabs[ws.active]) === viewKey) centerNode(key);
      });
    }
    selectOne(key);
  }
  function closeMenus() {
    setContext(null);
    setNoteContext(null);
    setCanvasContext(null);
    setRelationContext(null);
  }
  function openPanel(name: string) {
    if (preview || dragRef.current || panRef.current || !commitLink()) return;
    closeMenus();
    if (relationSource) cancelConnection();
    setPane(name);
    if (pane === name) panelRef.current?.querySelector("input")?.select();
  }
  function cancelConnection() {
    setRelationSource(null);
    setStatus("Connection creation cancelled");
  }
  function closePane() {
    setPane("");
    if (selected)
      inputs.current
        .get(selected)
        ?.closest<HTMLElement>(".node")
        ?.focus({ preventScroll: true });
  }
  function togglePanel(name: string) {
    if (pane === name) closePane();
    else openPanel(name);
  }
  function openSettings() {
    if (!commitLink()) return;
    closeMenus();
    setPane("");
    setSettingsOpen(true);
  }
  function startWorkspace() {
    return newWorkspace(t("Central Topic"));
  }
  async function copyAiPrompt() {
    try {
      await copyTextToClipboard(aiMindmapPrompt(language));
      setStatus("AI prompt copied");
    } catch (cause) {
      setError(String(cause));
    }
  }
  function pasteOutlineIntoMap(roots: NodeData[]): boolean {
    if (!roots.length) return false;
    const ws = workspaceRef.current,
      map = ws.tabs[ws.active];
    const targetKey =
      selected && treeForKey(map, selected) ? selected : map.tree.key;
    const ok =
      targetKey === map.tree.key && isBlankMap(map) && roots.length === 1
        ? changeMap(() => ({
            tree: {
              ...roots[0],
              layout: map.tree.layout,
              template: map.tree.template,
            },
          }))
        : changeTree(targetKey, (node) => ({
            ...node,
            collapsed: false,
            children: [...node.children, ...roots],
          }));
    if (ok) {
      selectOne(roots[0].key);
      setStatus("Outline pasted");
    }
    return !!ok;
  }
  async function pasteOutlineAsTab() {
    if (
      pendingOutlinePaste.current ||
      busyRef.current ||
      composingRef.current ||
      !commitLink()
    )
      return;
    const request = { cancelled: false };
    pendingOutlinePaste.current = request;
    try {
      const ws = workspaceRef.current;
      const raw = await readTextFromClipboard();
      if (
        request.cancelled ||
        ws !== workspaceRef.current ||
        busyRef.current ||
        composingRef.current
      ) {
        setError("The workspace changed. Please paste the outline again.");
        return;
      }
      const roots = parseMarkdownOutline(raw);
      if (!roots.length) {
        setStatus("Copy a Markdown outline first");
        return;
      }
      const nextMap = outlineToMap(
        roots,
        t("Imported map"),
        resolveTemplate(ws.tabs[ws.active].tree.template),
      );
      const replaceBlank = ws.tabs.length === 1 && isBlankMap(ws.tabs[0]);
      if (!replaceBlank) validateTabCount(ws.tabs.length + 1);
      const nextWorkspace = replaceBlank
        ? { ...ws, active: 0, tabs: [nextMap] }
        : {
            ...ws,
            active: ws.tabs.length,
            tabs: [...ws.tabs, nextMap],
          };
      if (commit(nextWorkspace)) {
        closeMenus();
        setPane("");
        selectOne(nextMap.tree.key);
        setStatus("Outline pasted");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      pendingOutlinePaste.current = null;
    }
  }
  function openMetadata(key: string, tab: MetadataTab) {
    if (preview || dragRef.current || panRef.current || !commitLink()) return;
    closeMenus();
    if (relationSource) cancelConnection();
    selectOne(key);
    setMetadataEditor({ key, tab });
    setPane("metadata");
  }
  async function save(choose: boolean, close = false) {
    if (!commitLink()) return;
    if (close) setPane("");
    await saveFile(choose);
  }
  function applyStyle(patch: Partial<NonNullable<NodeData["textStyle"]>>) {
    if (context)
      changeTree(context.key, (node) => ({
        ...node,
        textStyle: { ...node.textStyle, ...patch },
      }));
    setContext(null);
  }
  const handlers = {
    focus: selectOne,
    toggle: (key: string) => {
      const root =
        workspaceRef.current.tabs[workspaceRef.current.active].tree.key;
      const next = new Set(multiKeys);
      if (
        !next.size &&
        selected &&
        selected !== root &&
        inputs.current.has(selected)
      )
        next.add(selected);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      setMultiKeys(next);
      setSelected(next.values().next().value || null);
      setSelectedRelation(null);
    },
    text: changeText,
    edit: setFocusTarget,
    key: handleKey,
    paste: handlePaste,
    composition: (value: boolean) => {
      composingRef.current = value;
      setComposing(value);
    },
    context: contextMenu,
    dragStart,
    dragMove,
    dragEnd,
    dragCancel,
    relationPick,
    collapse: (key: string) =>
      changeTree(key, (node) => ({ ...node, collapsed: !node.collapsed })),
    preview: (src: string, text: string) => setPreview({ src, text }),
    link: (url: string) => {
      void confirm({
        title: "Open link?",
        message: "Open this link in the browser?",
        action: "Open link",
        detail: url,
      }).then((accepted) => {
        if (accepted)
          void invoke("open_link", { url }).catch((cause: unknown) =>
            setError(String(cause)),
          );
      });
    },
    openMenu: openNodeMenu,
    openMetadata,
  };
  const handlerRef = useRef<NodeHandlers>(handlers);
  handlerRef.current = handlers;
  const stableHandlers = useMemo<NodeHandlers>(
    () => ({
      focus: (...args) => handlerRef.current.focus(...args),
      toggle: (...args) => handlerRef.current.toggle(...args),
      text: (...args) => handlerRef.current.text(...args),
      edit: (...args) => handlerRef.current.edit(...args),
      key: (...args) => handlerRef.current.key(...args),
      paste: (...args) => handlerRef.current.paste(...args),
      composition: (...args) => handlerRef.current.composition(...args),
      context: (...args) => handlerRef.current.context(...args),
      dragStart: (...args) => handlerRef.current.dragStart(...args),
      dragMove: (...args) => handlerRef.current.dragMove(...args),
      dragEnd: (...args) => handlerRef.current.dragEnd(...args),
      dragCancel: (...args) => handlerRef.current.dragCancel(...args),
      relationPick: (...args) => handlerRef.current.relationPick(...args),
      collapse: (...args) => handlerRef.current.collapse(...args),
      preview: (...args) => handlerRef.current.preview(...args),
      link: (...args) => handlerRef.current.link(...args),
      openMenu: (...args) => handlerRef.current.openMenu(...args),
      openMetadata: (...args) => handlerRef.current.openMetadata?.(...args),
    }),
    [],
  );

  useTopicFocus({
    selected,
    viewKey,
    multiKeys,
    focusTarget,
    setFocusTarget,
    inputs,
    canvasRef,
    setPan,
    workspace,
  });
  const actions = useRef<{
    save: typeof save;
    undo: () => void;
    redo: () => void;
    key: typeof handleGlobalKey;
    paste: (event: ClipboardEvent) => void;
  }>(null);
  actions.current = {
    save,
    undo: () => travel(historyRef.current, redoRef.current),
    redo: () => travel(redoRef.current, historyRef.current),
    key: handleGlobalKey,
    paste: (event: ClipboardEvent) => {
      if (
        event.defaultPrevented ||
        busyRef.current ||
        composingRef.current ||
        openingRef.current ||
        closeTarget ||
        confirmation ||
        settingsOpen ||
        preview ||
        pane ||
        context ||
        noteContext ||
        canvasContext ||
        relationContext ||
        dragRef.current ||
        panRef.current ||
        relationSource
      )
        return;
      const target = event.target;
      const active = document.activeElement;
      if (
        (target instanceof Element && target.closest(editorSelector)) ||
        active?.closest(editorSelector)
      )
        return;
      const text = event.clipboardData?.getData("text/plain") || "";
      let roots: NodeData[];
      try {
        roots = parseOutlinePaste(validateClipboardText(text));
      } catch (cause) {
        event.preventDefault();
        setError(cause instanceof Error ? cause.message : String(cause));
        return;
      }
      if (roots.length) {
        event.preventDefault();
        pasteOutlineIntoMap(roots);
      }
    },
  };
  function handleGlobalKey(event: KeyboardEvent) {
    if (event.defaultPrevented || closeTarget || confirmation || settingsOpen)
      return;
    if (event.isComposing || event.keyCode === 229 || composingRef.current)
      return;
    const modifier = event.ctrlKey || event.metaKey;
    const target = event.target;
    if (event.key === "Escape") {
      if (relationSource) {
        cancelConnection();
        event.preventDefault();
      } else if (dragRef.current) {
        dragCancel();
        event.preventDefault();
      } else if (panRef.current?.selecting) {
        panRef.current = null;
        setMarquee(null);
        setPanning(false);
        event.preventDefault();
      } else if (preview) {
        setPreview(null);
        event.preventDefault();
      } else if (relationContext || context || noteContext || canvasContext) {
        closeMenus();
        event.preventDefault();
      } else if (pane) {
        closePane();
        event.preventDefault();
      } else if (
        target instanceof Element &&
        target.matches(".node-text textarea")
      ) {
        event.preventDefault();
        (target as HTMLElement).blur();
      } else if (multiKeys.size) {
        selectOne(selected);
        event.preventDefault();
      }
      return;
    }
    if (
      modifier &&
      event.shiftKey &&
      !event.altKey &&
      event.key.toLowerCase() === "v" &&
      !(target instanceof Element && target.closest(editorSelector))
    ) {
      event.preventDefault();
      if (
        !event.repeat &&
        !preview &&
        !dragRef.current &&
        !panRef.current &&
        !openingRef.current &&
        !relationSource
      )
        void pasteOutlineAsTab();
      return;
    }
    const command = workspaceShortcut(
      event,
      workspace.active,
      workspace.tabs.length,
    );
    if (command !== undefined) {
      event.preventDefault();
      if (
        preview ||
        dragRef.current ||
        panRef.current ||
        openingRef.current ||
        (event.repeat && typeof command === "string")
      )
        return;
      if (command === "k") {
        openPanel("tabs");
        return;
      }
      if (!commitLink()) return;
      if (target instanceof HTMLElement) target.blur();
      closeMenus();
      setPane("");
      if (typeof command === "number") switchTab(command);
      else if (command === "t") addTab();
      else if (command === "w") closeTab(workspace.active);
      else if (command === "n") void startWorkspace();
      else if (command === "o") void openCopy();
      return;
    }
    if (
      handleEditorShortcut(event, {
        zoom: adjustZoom,
        find: () => openPanel("find"),
        save: (as) => {
          void actions.current?.save(as);
        },
        undo: () => actions.current?.undo(),
        redo: () => actions.current?.redo(),
        openMenu: (name) => {
          if (name === "File") openPanel("files");
          else if (name === "Structure" || name === "View") openPanel("layout");
          else if (name === "Settings") openSettings();
          else if (commitLink()) {
            closeMenus();
            setPane("");
            requestAnimationFrame(() =>
              document
                .querySelector<HTMLButtonElement>(".map-tools button:enabled")
                ?.focus(),
            );
          }
        },
      })
    )
      return;
    if (
      modifier ||
      event.altKey ||
      busyRef.current ||
      !(target instanceof Element) ||
      target.closest("input,textarea,select,button,[contenteditable]")
    )
      return;
    if (event.key.toLowerCase() === "f" && !event.shiftKey) {
      event.preventDefault();
      fitCanvas();
      return;
    }
    if (
      !event.shiftKey &&
      selectedRelation !== null &&
      (event.key === "Delete" || event.key === "Backspace")
    ) {
      event.preventDefault();
      if (!event.repeat) updateRelation(selectedRelation, null);
      return;
    }
    if (
      !selected ||
      preview ||
      context ||
      noteContext ||
      canvasContext ||
      pane ||
      dragRef.current ||
      relationSource
    )
      return;
    const tree = treeForKey(
      workspaceRef.current.tabs[workspaceRef.current.active],
      selected,
    );
    if (!tree) return;
    const node = findNode(tree, selected);
    if (!node) return;
    if (event.key === "Tab") {
      event.preventDefault();
      if (event.shiftKey) {
        const parent = findParent(tree, selected);
        if (parent) {
          selectOne(parent);
          setFocusTarget(parent);
        }
      } else addChild(selected);
    } else if (!event.shiftKey && event.key === "F2") {
      event.preventDefault();
      setFocusTarget(selected);
    } else if (!event.shiftKey && event.key === "Enter") {
      event.preventDefault();
      if (!event.repeat) {
        if (selected === tree.key) setFocusTarget(selected);
        else addChild(selected, true);
      }
    } else if (
      !event.shiftKey &&
      (event.key === "Delete" || event.key === "Backspace")
    ) {
      event.preventDefault();
      if (!event.repeat) {
        if (multiKeys.size > 1) {
          if (changeMap((map) => removeMapTopics(map, multiKeys)))
            selectOne(null);
        } else removeNode(selected, false);
      }
    } else if (!event.shiftKey && event.key.startsWith("Arrow")) {
      event.preventDefault();
      if (event.key === "ArrowRight" && node.collapsed && node.children.length)
        changeTree(selected, (n) => ({ ...n, collapsed: false }));
      else {
        const next = adjacentNode(tree, selected, event.key, inputs.current);
        if (next) selectOne(next);
      }
    }
  }
  useEffect(() => {
    function key(event: KeyboardEvent) {
      actions.current?.key(event);
    }
    function paste(event: ClipboardEvent) {
      actions.current?.paste(event);
    }
    window.addEventListener("keydown", key);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("paste", paste);
    };
  }, []);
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
  function guardLinkDraft(event: React.SyntheticEvent) {
    if (
      linkDraft &&
      event.target instanceof Element &&
      !panelRef.current?.contains(event.target) &&
      !event.target.closest("dialog") &&
      !commitLink()
    ) {
      // Cancelling pointerdown alone still lets the subsequent click switch tabs.
      event.preventDefault();
      event.stopPropagation();
    }
  }
  const dirty = dirtyRef.current || linkDraft;
  const saved = !!path && !dirty && !pausedRef.current;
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
  }, [language, display.systemFontSize, path, saved]);
  const visibleStatus =
    dirtyRef.current && !busy && !pausedRef.current
      ? !path
        ? "Unsaved changes · Save the file first"
        : autoSave
          ? "Waiting to auto-save"
          : "Unsaved changes · Auto-save is off"
      : status;
  const singleTopic =
    !!selected &&
    multiKeys.size < 2 &&
    selectedRelation === null &&
    !doc.floatingNotes?.some((note) => note.key === selected);
  const canAddSibling =
    singleTopic &&
    selected !== doc.tree.key &&
    !doc.floatingTopics?.some((topic) => topic.tree.key === selected) &&
    !doc.tree.summaries?.some((summary) => summary.key === selected);
  const inspectorNode =
    pane === "metadata" && metadataEditor
      ? findNode(
          treeForKey(doc, metadataEditor.key) || doc.tree,
          metadataEditor.key,
        )
      : null;
  const mapLabels = useMemo(
    () =>
      pane === "metadata" && metadataEditor?.tab === "labels"
        ? collectMapLabels(doc)
        : [],
    [doc, pane, metadataEditor?.tab],
  );
  return (
    <LanguageProvider value={language}>
      <main
        data-theme={theme}
        onFocusCapture={(event) => {
          // A new draft can exist before the workspace snapshot changes.
          const paste = pendingOutlinePaste.current;
          if (paste && event.target.closest(editorSelector)) paste.cancelled = true;
        }}
        onPointerDownCapture={guardLinkDraft}
        onClickCapture={guardLinkDraft}
        onContextMenuCapture={guardLinkDraft}
        style={
          {
            "--default-font-size": `${display.systemFontSize}px`,
            "--content-font-size": `${display.contentFontSize}px`,
            "--font-adjust": `${display.systemFontSize - 14}px`,
            "--tab-height": `${display.tabHeight}px`,
            "--status-height": `${display.statusHeight}px`,
          } as React.CSSProperties
        }
        onClick={() => {
          if (context) setContext(null);
          if (noteContext) setNoteContext(null);
          if (relationContext) setRelationContext(null);
          if (canvasContext) setCanvasContext(null);
        }}
      >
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
              disabled={busy || !historyRef.current.length}
              onClick={() => actions.current?.undo()}
            />
            <ToolButton
              name="Redo"
              shortcut="Ctrl+Y"
              disabled={busy || !redoRef.current.length}
              onClick={() => actions.current?.redo()}
            />
            <span className="tool-divider" />
            <ToolButton
              name="Add Child Topic"
              shortcut="Tab"
              disabled={busy || !singleTopic || !!relationSource}
              onClick={() => addChild(selected)}
            >
              {t("Child topic")}
            </ToolButton>
            <ToolButton
              name="Add Sibling Topic"
              shortcut="Enter"
              disabled={busy || !canAddSibling || !!relationSource}
              onClick={() => addChild(selected, true)}
            >
              {t("Sibling topic")}
            </ToolButton>
            <ToolButton
              name="Add independent topic"
              disabled={busy || !!relationSource}
              onClick={() => addFloating("topic")}
            >
              {t("Independent topic")}
            </ToolButton>
            <span className="tool-divider" />
            <ToolButton
              name="Create connection"
              aria-pressed={!!relationSource}
              disabled={busy || !singleTopic}
              onClick={() =>
                relationSource ? cancelConnection() : startRelation()
              }
            >
              {t("Connection")}
            </ToolButton>
            <ToolButton
              name="Add summary"
              disabled={busy || !summaryTopics || !!relationSource}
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
            {pane === "layout" && (
              <LayoutMenu
                panelRef={panelRef}
                busy={busy}
                onClose={closePane}
                layout={layout}
                onLayout={(value) =>
                  changeTree(doc.tree.key, (node) =>
                    node.layout === value ? node : { ...node, layout: value },
                  )
                }
                theme={theme}
                onTheme={(value) =>
                  changeTree(doc.tree.key, (node) =>
                    node.template === value
                      ? node
                      : { ...node, template: value },
                  )
                }
                onCollapseAll={setAllTreesCollapsed}
                onReset={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
              />
            )}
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
              onClick={() => void save(false, true)}
            >
              {t(saved ? "Saved" : "Save")}
            </ToolButton>
          </div>
        </header>
        {pane === "files" && (
          <FilePanel
            panelRef={panelRef}
            onClose={closePane}
            path={path}
            busy={busy}
            onNew={startWorkspace}
            onOpen={openCopy}
            onSave={save}
            onImport={importMaps}
            onImportXmind={importXmind}
            onCopyPrompt={() => void copyAiPrompt()}
            onPasteOutline={() => void pasteOutlineAsTab()}
            onImage={exportImage}
            onMarkdown={exportMarkdown}
            onPdf={exportPdf}
            onExportTab={() => exportTab(workspace.active)}
            onExportXmind={exportXmind}
          />
        )}
        {pane === "tabs" && (
          <TabSwitcher
            panelRef={panelRef}
            onClose={closePane}
            workspace={workspace}
            dirtyTabs={dirtyTabs}
            onSelect={switchTab}
            onAdd={addTab}
          />
        )}
        {pane === "find" && (
          <FindBar
            panelRef={panelRef}
            map={doc}
            onLocate={(key) => selectResult(key, true)}
            onClose={closePane}
          />
        )}
        {pane === "metadata" && metadataEditor && inspectorNode && (
          <TopicMetadataInspector
            key={inspectorNode.key}
            panelRef={panelRef}
            commitLinkRef={commitLinkRef}
            onLinkDraft={setLinkDraft}
            node={inspectorNode}
            tab={metadataEditor.tab}
            existingLabels={mapLabels}
            onTabChange={(tab) =>
              setMetadataEditor((current) =>
                current ? { ...current, tab } : null,
              )
            }
            onSaveNote={(notes, record) =>
              changeTree(inspectorNode.key, (node) => {
                if (node.notes === notes) return node;
                if (notes === undefined) {
                  const { notes: _removed, ...rest } = node;
                  return rest;
                }
                return { ...node, notes };
              }, record)
            }
            onChangeLabels={(labels) =>
              changeTree(inspectorNode.key, (node) => {
                if (node.labels === labels) return node;
                if (!labels?.length) {
                  const { labels: _removed, ...rest } = node;
                  return rest;
                }
                return { ...node, labels };
              })
            }
            onSaveLink={(link) =>
              changeTree(inspectorNode.key, (node) => {
                if (node.link?.url === link?.url && node.link?.label === link?.label)
                  return node;
                if (!link) {
                  const { link: _removed, ...rest } = node;
                  return rest;
                }
                return { ...node, link };
              })
            }
            onOpenLink={(url) => handlers.link(url)}
            onComposition={(value) => {
              composingRef.current = value;
              setComposing(value);
            }}
            onClose={closePane}
          />
        )}
        <Canvas
          canvasRef={canvasRef}
          mapRef={mapRef}
          theme={theme}
          layout={layout}
          zoom={zoom}
          pan={pan}
          panning={panning}
          onPointerDown={panStart}
          onPointerMove={panMove}
          onPointerEnd={panEnd}
          onContextMenu={canvasContextMenu}
          floating={{
            getDocument: () =>
              workspaceRef.current.tabs[workspaceRef.current.active],
            topics: doc.floatingTopics || noFloatingTopics,
            notes: doc.floatingNotes || [],
            noteFocus,
            fontSize: display.contentFontSize,
            onNoteFocus: () => {
              setNoteFocus(null);
              selectOne(null);
            },
            onNoteText: changeNoteText,
            onNoteMenu: openNoteMenu,
            onMove: (kind, key, x, y) =>
              changeMap((map) =>
                kind === "topic"
                  ? {
                      floatingTopics: (map.floatingTopics || []).map((topic) =>
                        topic.tree.key === key ? { ...topic, x, y } : topic,
                      ),
                    }
                  : {
                      floatingNotes: (map.floatingNotes || []).map((note) =>
                        note.key === key ? { ...note, x, y } : note,
                      ),
                    },
              ),
          }}
          node={{
            node: doc.tree,
            selected,
            inputs,
            handlers: stableHandlers,
            opening: busy,
            dropTarget,
            dragKeys: dragGhost?.keys,
            multiKeys,
            relationSource,
            layout,
          }}
          relation={{
            selected: selectedRelation,
            edit: relationEdit,
            setEdit: setRelationEdit,
            cancelEdit: cancelRelationEdit,
            onSave: saveRelationLabel,
            onAdjust: adjustRelation,
            onSelect: (index) => {
              setSelectedRelation(index);
              setMultiKeys(new Set());
            },
            onEdit: editRelation,
            onContext: (index, x, y) => {
              const key = doc.tree.relations?.[index]?.relKey;
              if (!key) return;
              setContext(null);
              setSelectedRelation(index);
              setRelationContext({
                key,
                tab: workspaceRef.current.active,
                viewKey,
                x: x,
                y: y,
              });
            },
          }}
          summary={{
            focus: summaryFocus,
            setFocus: setSummaryFocus,
            onRemove: removeSummary,
          }}
        />

        {error ? (
          <div className="error" role="alert">
            {t(error)}{" "}
            <button aria-label={t("Close")} onClick={() => setError("")}>
              ×
            </button>
          </div>
        ) : (
          !doc.tree.children.length &&
          !doc.floatingTopics?.length &&
          !doc.floatingNotes?.length && (
            <div className="canvas-hints">
              <span>
                <kbd>F2</kbd>
                {t("Edit")}
              </span>
              <span>
                <kbd>Tab</kbd>
                {t("Add Child Topic")}
              </span>
              <span>
                <kbd>Space</kbd>
                {t("Drag to pan")}
              </span>
            </div>
          )
        )}
        <StatusBar
          status={linkDraft ? "Unsaved link" : relationSource ? status : visibleStatus}
          urgentStatus={!!relationSource}
          path={path}
          dirty={dirty}
          paused={pausedRef.current}
          zoom={zoom}
          onFit={fitCanvas}
          onZoom={adjustZoom}
          onEmptyDoubleClick={addTab}
        >
          <TabBar
            tabs={workspace.tabs}
            dirtyTabs={dirtyTabs}
            active={workspace.active}
            onSelect={switchTab}
            onClose={closeTab}
            onAdd={addTab}
            onReorder={reorderTab}
            onRename={renameTab}
            onDuplicate={duplicateTab}
            onExport={exportTab}
            busy={busy}
          />
          <ToolButton
            name="All tabs"
            className="panel-toggle tab-trigger"
            shortcut="Ctrl+K"
            aria-expanded={pane === "tabs"}
            onClick={() => togglePanel("tabs")}
          >
            {workspace.tabs.length}
          </ToolButton>
        </StatusBar>
        {pane === "outline" && (
          <StructurePanel
            panelRef={panelRef}
            tree={doc.tree}
            floatingTopics={doc.floatingTopics}
            floatingNotes={doc.floatingNotes}
            selected={selected}
            onClose={closePane}
            onSelect={selectResult}
            onToggle={(key) =>
              changeTree(key, (node) => ({
                ...node,
                collapsed: !node.collapsed,
              }))
            }
            onText={changeText}
            onNoteText={changeNoteText}
            onNoteSelect={selectResult}
            onComposition={(value) => {
              composingRef.current = value;
              setComposing(value);
            }}
          />
        )}
        <RelationGuide mapRef={mapRef} source={relationSource} />
        <RelationEditor
          context={relationContext}
          setContext={setRelationContext}
          findIndex={relationIndex}
          onEdit={editRelation}
          onDelete={(index) => updateRelation(index, null)}
        />
        {marquee && (
          <div
            className="selection-box"
            style={{
              left: marquee.left,
              top: marquee.top,
              width: marquee.right - marquee.left,
              height: marquee.bottom - marquee.top,
            }}
            aria-hidden="true"
          />
        )}
        {dragGhost && (
          <div
            ref={ghostRef}
            className="drag-ghost"
            style={{ left: dragGhost.x + 16, top: dragGhost.y + 16 }}
            aria-hidden="true"
          >
            <strong>
              {dragGhost.keys.length > 1
                ? `${dragGhost.keys.length} ${t("topics")}`
                : dragGhost.text || t("Image topic")}
            </strong>
            <span>
              {dropTarget
                ? `${t(dropTarget.position === "inside" ? (dropTarget.side === "left" ? "As a left-side child topic" : dropTarget.side === "right" ? "As a right-side child topic" : "As a child topic") : dropTarget.position === "before" ? "Insert above" : "Insert below")} · ${findNode(treeForKey(doc, dropTarget.key) || doc.tree, dropTarget.key)?.text || t("Image topic")}`
                : t(
                    canDetach
                      ? "Release to place as independent topics"
                      : "Drag onto a target topic",
                  )}
            </span>
          </div>
        )}
        <TopicContextMenus
          map={doc}
          topic={context}
          note={noteContext}
          onTopicStyle={applyStyle}
          onTopicMetadata={openMetadata}
          onTopicRelation={(key) => {
            setContext(null);
            startRelation(key);
          }}
          multipleTopics={
            !!context && multiKeys.has(context.key) && multiKeys.size >= 2
          }
          onTopicSummary={addSummary}
          canAddSummary={
            !!context && multiKeys.has(context.key) && !!summaryTopics
          }
          onTopicRemove={(key) => {
            if (multiKeys.has(key) && multiKeys.size > 1) {
              if (changeMap((map) => removeMapTopics(map, multiKeys)))
                selectOne(null);
            } else removeNode(key);
            setContext(null);
          }}
          onNoteStyle={(key, patch) => {
            changeMap((map) => ({
              floatingNotes: (map.floatingNotes || []).map((item) =>
                item.key === key
                  ? { ...item, textStyle: { ...item.textStyle, ...patch } }
                  : item,
              ),
            }));
            setNoteContext(null);
          }}
          onNoteRemove={(key) => {
            changeMap((map) => ({
              floatingNotes: (map.floatingNotes || []).filter(
                (item) => item.key !== key,
              ),
            }));
            setNoteContext(null);
          }}
        />
        {canvasContext && (
          <div
            ref={(menu) => fitContextMenu(menu)}
            className="context canvas-context"
            style={{ left: canvasContext.x, top: canvasContext.y }}
          >
            <div className="context-actions">
              <button
                type="button"
                onClick={() =>
                  addFloating("topic", {
                    x: canvasContext.mapX,
                    y: canvasContext.mapY,
                  })
                }
              >
                <MenuLabel label="Add independent topic" />
              </button>
              <button
                type="button"
                onClick={() =>
                  addFloating("note", {
                    x: canvasContext.mapX,
                    y: canvasContext.mapY,
                  })
                }
              >
                <MenuLabel label="Add floating note" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCanvasContext(null);
                  void exportImage("png", true);
                }}
              >
                <MenuLabel label="Copy PNG to clipboard" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCanvasContext(null);
                  setPane("outline");
                }}
              >
                <MenuLabel label="View outline" />
              </button>
            </div>
          </div>
        )}
        {preview && (
          <div className="overlay" onClick={() => setPreview(null)}>
            <div className="preview">
              <img src={preview.src} alt={preview.text || t("Topic image")} />
              {preview.text && <p>{preview.text}</p>}
            </div>
          </div>
        )}
        {closeTarget && (
          <CloseTabDialog
            title={closeTarget.tree.tabTitle || closeTarget.tree.text}
            onCancel={cancelCloseTab}
            onConfirm={confirmCloseTab}
          />
        )}
        {confirmation && (
          <ConfirmDialog prompt={confirmation} onChoose={chooseConfirmation} />
        )}
        {settingsOpen && (
          <SettingsDialog
            autoSave={autoSave}
            hasPath={!!path}
            autoSavePaused={pausedRef.current}
            onAutoSave={toggleAutoSave}
            language={languagePreference}
            theme={theme}
            display={display}
            onLanguage={setLanguagePreference}
            onTheme={(value) =>
              changeTree(doc.tree.key, (node) =>
                node.template === value ? node : { ...node, template: value },
              )
            }
            onDisplay={setDisplay}
            onClose={() => setSettingsOpen(false)}
          />
        )}
      </main>
      {printDocument && <PrintDocument {...printDocument} />}
    </LanguageProvider>
  );
}
