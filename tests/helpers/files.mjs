import { workspaceFileActions } from "../../src/hooks/useWorkspace.ts";
import { loadHook } from "./hooks.mjs";

export async function loadFileHook(hooks, clearRecovery = false) {
  const { useDocumentFile } = await loadHook(
    new URL("../../src/hooks/useDocumentFile.ts", import.meta.url), hooks, {
      "./useRecovery.ts": {
        useRecovery: () => ({
          flush: clearRecovery
            ? () => window.__TAURI__.core.invoke("clear_recovery")
            : async () => {},
        }),
      },
    },
  );
  return (state) => useDocumentFile({
    ...state,
    fileActions: workspaceFileActions(state),
  });
}
