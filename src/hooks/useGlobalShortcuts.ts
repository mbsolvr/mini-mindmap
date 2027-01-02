import { commands, shortcut } from "../commands.ts";
import { editorSelector } from "../editor.ts";
import { useEffect, useEffectEvent, type RefObject } from "react";
import {
  handleEditorShortcut,
  isComposingKey,
  workspaceShortcut,
  type ShortcutCommands,
} from "../keyboard.ts";

interface Options {
  active: number;
  count: number;
  modal: boolean;
  composingRef: RefObject<boolean>;
  blocked: () => boolean;
  onEscape: (event: KeyboardEvent) => void;
  onPresent: (fromSelection?: boolean) => void;
  onWorkspace: (command: NonNullable<ReturnType<typeof workspaceShortcut>>, target: EventTarget | null) => void;
  editor: ShortcutCommands;
  onPasteAsTab: () => void;
  onPaste: (event: ClipboardEvent) => void;
  onCanvas: (event: KeyboardEvent) => void;
}

export function useGlobalShortcuts(options: Options) {
  const key = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || isComposingKey(event) || options.composingRef.current)
      return;
    const pressed = shortcut(event);
    if (
      pressed === commands.present.shortcut ||
      pressed === commands.presentFromSelection.shortcut
    ) {
      event.preventDefault();
      if (!options.modal && !event.repeat) {
        options.onPresent(pressed === commands.presentFromSelection.shortcut);
      }
      return;
    }
    if (options.modal) return;
    if (event.key === "Escape") return options.onEscape(event);
    if (
      pressed === commands.pasteOutline.shortcut &&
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
