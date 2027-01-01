import { useRef, useState } from "react";
import type { RefObject } from "react";
import {
  newDocument,
  sameSnapshot,
  tabViewKey,
  tabWithContent,
  tabWithTree,
  findNode,
  treeForKey,
  updateNode,
  workspaceFromDocument,
} from "../model.ts";
import { validateMapLimits, validateTabCount } from "../limits.ts";
import { checkWorkspaceBudget } from "../parseBudget.ts";
import { hasSummaryConflict, settleSummaries } from "../summaries.ts";
import type { MapContent, MindNode, Workspace } from "../types.ts";

interface FileState {
  workspaceRef: RefObject<Workspace>;
  savedRef: RefObject<boolean>;
  historyRef: RefObject<Workspace[]>;
  redoRef: RefObject<Workspace[]>;
  setWorkspace: (workspace: Workspace) => void;
  markTabsSaved: (snapshot: Workspace) => void;
  updateDirty: () => void;
  recordHistory: (snapshot: Workspace) => void;
}

// Replacing and importing must work even while openingRef blocks ordinary edits.
export function workspaceFileActions({
  workspaceRef, savedRef, historyRef, redoRef, setWorkspace,
  markTabsSaved, updateDirty, recordHistory,
}: FileState) {
  function markSaved(snapshot: Workspace) {
    savedRef.current = true;
    markTabsSaved(snapshot);
    updateDirty();
  }

  function replaceWorkspace(next: Workspace, source: "clean" | "recovery") {
    workspaceRef.current = next;
    historyRef.current = [];
    redoRef.current = [];
    if (source === "clean") markSaved(next);
    else {
      savedRef.current = false;
      updateDirty();
    }
    setWorkspace(next);
  }

  function appendMaps(imported: Workspace) {
    const previous = workspaceRef.current;
    validateTabCount(previous.tabs.length + imported.tabs.length);
    const next = {
      ...previous,
      tabs: [...previous.tabs, ...imported.tabs],
      active: previous.tabs.length + imported.active,
    };
    checkWorkspaceBudget(next.tabs);
    recordHistory(previous);
    workspaceRef.current = next;
    updateDirty();
    setWorkspace(next);
  }

  return { markSaved, replaceWorkspace, appendMaps };
}

export function useWorkspace(
  openingRef: RefObject<boolean>,
  onUnsaved: () => void,
  initialTitle = "Central Topic",
  onInvalid: (message: string) => void = () => {},
) {
  const [workspace, setWorkspace] = useState(() =>
    workspaceFromDocument(newDocument(initialTitle)),
  );
  const workspaceRef = useRef(workspace);
  const savedRef = useRef(true);
  const savedWorkspace = useRef(workspace);
  const historyRef = useRef<Workspace[]>([]);
  const redoRef = useRef<Workspace[]>([]);
  const dirtyRef = useRef(false);
  const savedTabsRef = useRef<WeakMap<
    object,
    Workspace["tabs"][number]
  > | null>(null);
  if (!savedTabsRef.current) {
    savedTabsRef.current = new WeakMap();
    workspace.tabs.forEach((tab) =>
      savedTabsRef.current!.set(tabViewKey(tab), tab),
    );
  }
  const [savedVersion, setSavedVersion] = useState(0);

  function markTabsSaved(snapshot: Workspace) {
    savedWorkspace.current = snapshot;
    snapshot.tabs.forEach((tab) =>
      savedTabsRef.current!.set(tabViewKey(tab), tab),
    );
    setSavedVersion((value) => value + 1);
  }
  function isTabDirty(tab: Workspace["tabs"][number]) {
    const saved = savedTabsRef.current!.get(tabViewKey(tab));
    return !saved || !sameSnapshot(saved, tab);
  }

  function updateDirty() {
    const current = workspaceRef.current,
      saved = savedWorkspace.current;
    dirtyRef.current =
      !savedRef.current || !sameSnapshot(current.tabs, saved.tabs);
  }
  // Immutable workspace snapshots share unchanged data while bounding undo history.
  function pushSnapshot(stack: Workspace[], snapshot: Workspace) {
    stack.push(snapshot);
    if (stack.length > 100) stack.splice(0, stack.length - 100);
  }
  function recordHistory(snapshot: Workspace) {
    pushSnapshot(historyRef.current, snapshot);
    redoRef.current = [];
  }
  function commit(next: Workspace, record = true) {
    if (openingRef.current || next === workspaceRef.current) return false;
    // Switching views alone never edits the document or needs to revalidate its maps.
    if (!record && next.tabs === workspaceRef.current.tabs) {
      workspaceRef.current = next;
      setWorkspace(next);
      return true;
    }
    try {
      validateTabCount(next.tabs.length, workspaceRef.current.tabs.length);
      next.tabs.forEach((tab) => {
        if (!workspaceRef.current.tabs.includes(tab)) validateMapLimits(tab);
      });
      checkWorkspaceBudget(next.tabs);
    } catch (error) {
      onInvalid(error instanceof Error ? error.message : String(error));
      return false;
    }
    if (record) recordHistory(workspaceRef.current);
    workspaceRef.current = next;
    updateDirty();
    setWorkspace(next);
    if (dirtyRef.current) onUnsaved();
    return true;
  }
  function changeTree(
    key: string,
    transform: (node: MindNode) => MindNode,
    record = true,
  ) {
    const ws = workspaceRef.current,
      tab = ws.tabs[ws.active];
    const previousTree = tab.tree.summaries?.length
      ? treeForKey(tab, key)
      : null;
    const previousNode = previousTree && findNode(previousTree, key);
    const tree = updateNode(tab.tree, key, transform);
    let next = tree === tab.tree ? tab : tabWithTree(tab, tree);
    if (tree === tab.tree && tab.floatingTopics) {
      const floatingTopics = tab.floatingTopics.map((topic) => {
        const updated = updateNode(topic.tree, key, transform);
        return updated === topic.tree ? topic : { ...topic, tree: updated };
      });
      if (floatingTopics.some((topic, i) => topic !== tab.floatingTopics![i]))
        next = tabWithContent(tab, { floatingTopics });
    }
    if (next === tab) return;
    if (previousNode) {
      const currentTree = treeForKey(next, key);
      const currentNode = currentTree && findNode(currentTree, key);
      if (
        currentNode &&
        (currentNode.children !== previousNode.children ||
          currentNode.side !== previousNode.side ||
          currentNode.layout !== previousNode.layout)
      ) {
        const settled = settleSummaries(next);
        if (!settled || hasSummaryConflict(settled)) {
          onInvalid("This change would create conflicting summaries");
          return false;
        }
        if (settled !== next) next = tabWithContent(next, settled);
      }
    }
    const tabs = ws.tabs.slice();
    tabs[ws.active] = next;
    return commit({ ...ws, tabs }, record);
  }
  function changeMap(update: (map: MapContent) => Partial<MapContent>) {
    const ws = workspaceRef.current,
      tab = ws.tabs[ws.active],
      patch = update(tab);
    if (
      Object.entries(patch).every(([key, value]) =>
        Object.is(tab[key as keyof MapContent], value),
      )
    )
      return false;
    const tabs = ws.tabs.slice();
    tabs[ws.active] = tabWithContent(tab, patch);
    return commit({ ...ws, tabs });
  }
  function travel(from: Workspace[], to: Workspace[]): Workspace | null {
    const next = from.pop();
    if (!next) return null;
    pushSnapshot(to, workspaceRef.current);
    workspaceRef.current = next;
    updateDirty();
    setWorkspace(next);
    return next;
  }
  return {
    workspace,
    workspaceRef,
    fileActions: workspaceFileActions({
      workspaceRef, savedRef, historyRef, redoRef, setWorkspace,
      markTabsSaved, updateDirty, recordHistory,
    }),
    historyRef,
    redoRef,
    dirtyRef,
    savedVersion,
    isTabDirty,
    updateDirty,
    recordHistory,
    commit,
    changeTree,
    changeMap,
    travel,
  };
}
