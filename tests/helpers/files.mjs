import { workspaceFileActions } from "../../src/hooks/useWorkspace.ts";
import { loadHook } from "./hooks.mjs";

export async function loadFileHook(hooks, clearRecovery = false) {
  const { useDocumentFile } = await loadHook(
    new URL("../../src/hooks/useDocumentFile.ts", import.meta.url), hooks, {
      'import { useRecovery } from "./useRecovery.ts";': clearRecovery
        ? 'const useRecovery = () => ({ flush: () => window.__TAURI__.core.invoke("clear_recovery") });'
        : 'const useRecovery = () => ({ flush: async () => {} });',
    },
  );
  return (state) => useDocumentFile({
    ...state,
    fileActions: workspaceFileActions(state),
  });
}
