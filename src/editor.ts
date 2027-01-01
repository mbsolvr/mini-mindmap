import { flushSync } from "react-dom";

export const editorSelector = "input,textarea,select,[contenteditable]";
export const draftEditors =
  ".tab-rename, .relation-editor, .node-text textarea, .floating-note textarea, .summary-text, .topic-inspector textarea";

// A tab switch or archive export also releases focus from its triggering control.
export function commitEditor(
  commitLink?: () => boolean,
  releaseFocus?: EventTarget | null,
): boolean {
  if (commitLink?.() === false) return false;
  const editor = releaseFocus === undefined ? globalThis.document?.activeElement : releaseFocus;
  if (
    editor && editor instanceof HTMLElement &&
    (releaseFocus !== undefined || editor.matches(draftEditors))
  )
    flushSync(() => editor.blur());
  return true;
}
