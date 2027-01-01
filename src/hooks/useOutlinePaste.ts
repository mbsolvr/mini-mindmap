import { useRef, type FocusEvent, type RefObject } from "react";
import { readTextFromClipboard, validateClipboardText } from "../clipboard.ts";
import { validateTabCount } from "../limits.ts";
import {
  isBlankMap,
  outlineToMap,
  parseMarkdownOutline,
  parseOutlinePaste,
} from "../markdownImport.ts";
import { treeForKey } from "../model.ts";
import { resolveTemplate } from "../templates.ts";
import type { MindNode as NodeData } from "../types.ts";
import type { useWorkspace } from "./useWorkspace.ts";

export const editorSelector = "input,textarea,select,[contenteditable]";

type Options = Pick<ReturnType<typeof useWorkspace>,
  "workspaceRef" | "commit" | "changeMap" | "changeTree"
> & {
  busyRef: RefObject<boolean>;
  composingRef: RefObject<boolean>;
  selected: string | null;
  selectOne: (key: string) => void;
  commitLink: () => boolean;
  closePanels: () => void;
  setStatus: (message: string) => void;
  setError: (message: string) => void;
  t: (message: string) => string;
};

export function useOutlinePaste({
  workspaceRef, commit, changeMap, changeTree, busyRef, composingRef,
  selected, selectOne, commitLink, closePanels, setStatus, setError, t,
}: Options) {
  const pending = useRef<{ cancelled: boolean } | null>(null);

  function cancelPasteOnFocus(event: FocusEvent) {
    // A new draft can exist before the workspace snapshot changes.
    if (pending.current && event.target.closest(editorSelector))
      pending.current.cancelled = true;
  }

  function pasteOnCanvas(event: ClipboardEvent) {
    if (event.defaultPrevented || busyRef.current || composingRef.current) return;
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
      pending.current ||
      busyRef.current ||
      composingRef.current ||
      !commitLink()
    )
      return;
    const request = { cancelled: false };
    pending.current = request;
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
        closePanels();
        selectOne(nextMap.tree.key);
        setStatus("Outline pasted");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      pending.current = null;
    }
  }

  return { pasteOnCanvas, pasteOutlineAsTab, cancelPasteOnFocus };
}
