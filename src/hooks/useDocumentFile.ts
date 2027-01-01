import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Dispatch, RefObject, SetStateAction } from "react";
import { AUTO_SAVE_KEY, readAutoSave, shouldAutoSave } from "../autosave.ts";
import {
  newDocument,
  parseDocument,
  serializeWorkspace,
  suggestedSaveTitle,
  workspaceFromDocument,
} from "../model.ts";
import type { Workspace } from "../types.ts";
import { invoke } from "../tauri.ts";
import { createArchive, readArchive } from "../archive.ts";
import { readXmind } from "../xmind.ts";
import { validateTabCount } from "../limits.ts";
import { checkWorkspaceBudget } from "../parseBudget.ts";
import type { Confirmation } from "../components/ConfirmDialog.tsx";
import { useRecovery } from "./useRecovery.ts";

interface Options {
  workspace: Workspace;
  setWorkspace: Dispatch<SetStateAction<Workspace>>;
  workspaceRef: RefObject<Workspace>;
  savedRef: RefObject<boolean>;
  historyRef: RefObject<Workspace[]>;
  redoRef: RefObject<Workspace[]>;
  dirtyRef: RefObject<boolean>;
  updateDirty: () => void;
  openingRef: RefObject<boolean>;
  pathRef: RefObject<string>;
  markTabsSaved: (workspace: Workspace) => void;
  recordHistory: (workspace: Workspace) => void;
  commitLink?: () => boolean;
  linkDraft?: boolean;
  confirm: (prompt: Confirmation) => Promise<boolean>;
  setStatus: Dispatch<SetStateAction<string>>;
  setError: Dispatch<SetStateAction<string>>;
  onOpened: (key: string) => void;
}
export function useDocumentFile({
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
  onOpened,
  confirm,
  markTabsSaved,
  recordHistory,
  commitLink,
  linkDraft,
}: Options) {
  const [autoSave, setAutoSave] = useState(() => {
    try {
      return readAutoSave(window.localStorage);
    } catch {
      return true;
    }
  });
  const confirmRef = useRef(confirm);
  confirmRef.current = confirm;
  const autoSaveRef = useRef(autoSave);
  const [path, setPath] = useState("");
  const busyRef = useRef(false),
    pausedRef = useRef(false),
    composingRef = useRef(false);
  const [composing, setComposing] = useState(false),
    [busy, setBusy] = useState(false),
    [epoch, setEpoch] = useState(0),
    [launchSignal, setLaunchSignal] = useState(0);
  const checkedLaunch = useRef(0);
  const resumeLaunch = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (linkDraft || composing || !resumeLaunch.current) return;
    resumeLaunch.current();
    resumeLaunch.current = null;
  }, [linkDraft, composing]);
  function working(value: boolean) {
    busyRef.current = value;
    setBusy(value);
  }
  function commitEditor() {
    if (commitLink?.() === false) return false;
    const editor = globalThis.document?.activeElement;
    if (
      editor &&
      editor instanceof HTMLElement &&
      editor.matches(
        ".tab-rename, .relation-editor, .node-text textarea, .floating-note textarea, .summary-text, .topic-inspector textarea",
      )
    )
      flushSync(() => editor.blur());
    return true;
  }
  const recovery = useRecovery({
    workspace,
    workspaceRef,
    dirtyRef,
    openingRef,
    epoch,
    confirmRef,
    working,
    setError,
    restore: (recovered) => {
      workspaceRef.current = recovered;
      savedRef.current = false;
      historyRef.current = [];
      redoRef.current = [];
      updateDirty();
      setWorkspace(recovered);
      onOpened(recovered.tabs[recovered.active].tree.key);
      setStatus("Recovered draft · Save the file");
    },
  });
  function toggleAutoSave() {
    const enabled = !autoSaveRef.current;
    autoSaveRef.current = enabled;
    setAutoSave(enabled);
    try {
      window.localStorage.setItem(AUTO_SAVE_KEY, String(enabled));
    } catch {
      setError(
        "Could not save the auto-save setting; it remains active for this session",
      );
    }
  }
  async function save(choose: boolean) {
    if (busyRef.current || composingRef.current) return;
    working(true);
    setError("");
    try {
      await writeSnapshot(choose);
    } finally {
      working(false);
      setEpoch((value) => value + 1);
    }
  }
  async function writeSnapshot(choose: boolean) {
    // Save this snapshot; edits made while the file is being written must remain dirty.
    const snapshot = workspaceRef.current;
    try {
      const contents = serializeWorkspace(snapshot);
      const archive = await createArchive(contents);
      const result =
        choose || !pathRef.current
          ? await invoke("save_as", {
              contents: archive,
              title: suggestedSaveTitle(snapshot),
            })
          : await invoke("save_current", { contents: archive });
      if (!result) return false;
      pathRef.current = result.path;
      setPath(result.path);
      if (result.warning) {
        pausedRef.current = true;
        setError(result.warning);
        setStatus("Save durability unconfirmed · Auto-save paused");
        return false;
      }
      savedRef.current = true;
      markTabsSaved(snapshot);
      pausedRef.current = false;
      updateDirty();
      setStatus(
        dirtyRef.current ? "Waiting to save further changes" : "Saved to file",
      );
      return !dirtyRef.current;
    } catch (cause) {
      pausedRef.current = true;
      setError(String(cause));
      setStatus("Auto-save paused");
      return false;
    }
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
  }
  async function openFile(
    mode: "launch" | "open" | "import",
    recent?: string,
  ): Promise<boolean> {
    if (busyRef.current || composingRef.current) return false;
    const launched = mode === "launch";
    working(true);
    if (!launched) setError("");
    let received = false;
    try {
      if (!launched) {
        if (!commitEditor()) return false;
        openingRef.current = true;
      }
      let file: { name: string; contents: string } | null;
      if (launched) {
        const result = await invoke("open_launched");
        if (!result) return false;
        received = true;
        if ("Err" in result) {
          setError(result.Err);
          return true;
        }
        file = result.Ok;
      } else
        file = recent
          ? await invoke("open_recent", { path: recent })
          : await invoke("open_copy");
      if (!file) return false;
      received = true;
      if (launched) {
        // The native queue already advanced. Keep the file and its pending save target together.
        while (composingRef.current || !commitEditor()) {
          await new Promise<void>((resolve) => {
            resumeLaunch.current = resolve;
          });
        }
        openingRef.current = true;
      }
      const data = workspaceFromDocument(
        parseDocument(await readArchive(file.contents)),
      );
      if (mode === "import") {
        appendMaps(data);
      } else {
        if (
          dirtyRef.current &&
          !(await confirm({
            title: "Open workspace?",
            message:
              "The current tabs will close. Save your changes before continuing?",
            action: "Discard and open",
            detail: file.name,
            save: () => writeSnapshot(false),
          }))
        )
          return true;
        const openedPath = await invoke("accept_open");
        pathRef.current = openedPath;
        setPath(openedPath);
        workspaceRef.current = data;
        savedRef.current = true;
        markTabsSaved(data);
        historyRef.current = [];
        redoRef.current = [];
        pausedRef.current = false;
      }
      updateDirty();
      setWorkspace(workspaceRef.current);
      onOpened(workspaceRef.current.tabs[workspaceRef.current.active].tree.key);
      setStatus(mode === "import" ? "Map imported" : "File opened");
    } catch (cause) {
      setError(String(cause));
    } finally {
      openingRef.current = false;
      working(false);
      setEpoch((value) => value + 1);
    }
    return received;
  }
  async function openCopy(recent?: string) {
    await openFile("open", recent);
  }
  async function importMaps() {
    await openFile("import");
  }
  async function newWorkspace(title = "Central Topic") {
    if (busyRef.current || composingRef.current) return;
    working(true);
    setError("");
    try {
      if (!commitEditor()) return;
      openingRef.current = true;
      if (
        dirtyRef.current &&
        !(await confirm({
          title: "New workspace?",
          message:
            "The current tabs will close. Save your changes before continuing?",
          action: "Discard and create",
          save: () => writeSnapshot(false),
        }))
      )
        return;
      const next = workspaceFromDocument(newDocument(title));
      await invoke("clear_target");
      pathRef.current = "";
      setPath("");
      workspaceRef.current = next;
      savedRef.current = true;
      markTabsSaved(next);
      historyRef.current = [];
      redoRef.current = [];
      pausedRef.current = false;
      updateDirty();
      setWorkspace(next);
      onOpened(next.tabs[0].tree.key);
      setStatus("Choose a save location after making changes");
      await recovery
        .flush()
        .catch((cause) =>
          setError("Could not save recovery data: " + String(cause)),
        );
    } catch (cause) {
      setError("Could not create workspace: " + String(cause));
    } finally {
      openingRef.current = false;
      working(false);
      setEpoch((value) => value + 1);
    }
  }
  async function importXmind() {
    if (busyRef.current || composingRef.current) return;
    working(true);
    setError("");
    try {
      if (!commitEditor()) return;
      openingRef.current = true;
      const file = await invoke("import_xmind");
      if (!file) return;
      const { workspace: imported, limited } = await readXmind(file.contents);
      appendMaps(imported);
      const next = workspaceRef.current;
      updateDirty();
      setWorkspace(next);
      onOpened(next.tabs[next.active].tree.key);
      setStatus("XMind imported");
      if (limited)
        setError(
          "Some XMind features could not be represented exactly. Check the imported maps.",
        );
    } catch (cause) {
      setError(`XMind import failed: ${String(cause)}`);
    } finally {
      openingRef.current = false;
      working(false);
      setEpoch((value) => value + 1);
    }
  }
  useEffect(() => {
    const events = window.__TAURI__?.event;
    if (!events) return;
    let disposed = false,
      unlisten: (() => void) | undefined;
    void events
      .listen("launch-file", () => {
        if (!disposed) setLaunchSignal((value) => value + 1);
      })
      .then((stop) => {
        if (disposed) stop();
        else {
          unlisten = stop;
          setLaunchSignal((value) => value + 1);
        }
      })
      .catch((cause: unknown) => {
        if (!disposed)
          setError("Could not receive opened files: " + String(cause));
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);
  useEffect(() => {
    if (
      !launchSignal ||
      launchSignal === checkedLaunch.current ||
      recovery.checking ||
      busy ||
      composing ||
      busyRef.current ||
      composingRef.current
    )
      return;
    // open_launched consumes the request. Keep it queued until the draft is resolved.
    if (linkDraft && commitLink?.() === false) return;
    checkedLaunch.current = launchSignal;
    void (async () => {
      while (await openFile("launch")) {
        // Drain requests received before the listener was ready.
      }
    })();
  }, [launchSignal, recovery.checking, busy, composing, linkDraft]);
  useEffect(() => {
    if (
      !shouldAutoSave({
        enabled: autoSave,
        path,
        composing,
        busy,
        paused: pausedRef.current,
        dirty: dirtyRef.current,
      })
    )
      return;
    const timer = setTimeout(() => {
      if (
        shouldAutoSave({
          enabled: autoSaveRef.current,
          path: pathRef.current,
          composing: composingRef.current,
          busy: busyRef.current,
          paused: pausedRef.current,
          dirty: dirtyRef.current,
        })
      )
        void save(false);
    }, 900);
    return () => clearTimeout(timer);
  }, [workspace, path, composing, busy, epoch, autoSave]);
  useEffect(() => {
    const api = window.__TAURI__?.window?.getCurrentWindow();
    if (api)
      api
        .setTitle(
          `Mini Mindmap${path ? ` · ${(path.split(/[\\/]/).pop() || "").replace(/\.minimap$/i, "")}` : ""}`,
        )
        .catch((cause: unknown) =>
          setError("Could not update the window title: " + String(cause)),
        );
  }, [path]);
  useEffect(() => {
    let unlisten: (() => void) | undefined,
      disposed = false;
    const api = window.__TAURI__?.window?.getCurrentWindow();
    if (!api) return;
    let closing = false;
    api
      .onCloseRequested((event: { preventDefault: () => void }) => {
        event.preventDefault();
        if (closing) return;
        closing = true;
        void (async () => {
          try {
            const committed = commitEditor();
            if (
              (!committed || dirtyRef.current || busyRef.current) &&
              !(await confirmRef.current({
                title: "Quit Mini Mindmap?",
                message:
                  "There are unsaved changes or a save in progress. Exit anyway?",
                action: "Quit",
              }))
            )
              return;
            await recovery.flush();
            if (!disposed) await api.destroy();
          } catch (cause) {
            if (!disposed)
              setError("Could not close the window: " + String(cause));
          } finally {
            closing = false;
          }
        })();
      })
      .then((fn: () => void) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch((cause: unknown) =>
        setError("Could not enable the exit guard: " + String(cause)),
      );
    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, []);
  return {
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
    save,
    openCopy,
    importMaps,
    newWorkspace,
    importXmind,
  };
}
