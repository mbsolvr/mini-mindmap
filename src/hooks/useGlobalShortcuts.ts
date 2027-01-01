import { useEffect, useEffectEvent, type RefObject } from "react";
import {
  handleEditorShortcut,
  isComposingKey,
  workspaceShortcut,
  type ShortcutCommands,
} from "../keyboard.ts";
import { editorSelector } from "./useOutlinePaste.ts";

interface Options {
  active: number;
  count: number;
  modal: boolean;
  composingRef: RefObject<boolean>;
  blocked: () => boolean;
  onEscape: (event: KeyboardEvent) => void;
  onWorkspace: (command: number | string, target: EventTarget | null) => void;
  editor: ShortcutCommands;
  onPasteAsTab: () => void;
  onPaste: (event: ClipboardEvent) => void;
  onCanvas: (event: KeyboardEvent) => void;
}

export function useGlobalShortcuts(options: Options) {
  const key = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || options.modal || isComposingKey(event) || options.composingRef.current)
      return;
    if (event.key === "Escape") return options.onEscape(event);
    if (
      (event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey &&
      event.key.toLowerCase() === "v" &&
      !(event.target instanceof Element && event.target.closest(editorSelector))
    ) {
      event.preventDefault();
      if (!event.repeat && !options.blocked()) options.onPasteAsTab();
      return;
    }
    const command = workspaceShortcut(event, options.active, options.count);
    if (command !== undefined) {
      event.preventDefault();
      if (options.blocked() || (event.repeat && typeof command === "string")) return;
      options.onWorkspace(command, event.target);
      return;
    }
    if (!handleEditorShortcut(event, options.editor)) options.onCanvas(event);
  });
  const paste = useEffectEvent((event: ClipboardEvent) => {
    if (!options.modal && !options.blocked()) options.onPaste(event);
  });

  useEffect(() => {
    window.addEventListener("keydown", key);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("paste", paste);
    };
  }, []);
}
