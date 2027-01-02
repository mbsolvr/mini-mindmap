export const invoke: TauriInvoke = (command, ...args) =>
  window.__TAURI__?.core?.invoke(command, ...args) ??
  Promise.reject(new Error("Run this from the Tauri window"));
