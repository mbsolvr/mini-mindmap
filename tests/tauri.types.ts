import { invoke } from "../src/tauri.ts";

// Compiled by tsc only. An unused directive indicates a weakened contract.
async function checkCommands() {
  const saved = await invoke("save_as", { contents: "archive", title: "Plan" });
  if (saved) saved.path.toLowerCase();
  await invoke("forget_recent", { path: null });
  // @ts-expect-error A cancelled save has no path.
  saved.path;
  // @ts-expect-error A path is mandatory.
  invoke("open_recent");
  // @ts-expect-error Misspelled payload field.
  invoke("save_current", { content: "archive" });
  // @ts-expect-error No payload for clipboard reads.
  invoke("read_text", {});
  // @ts-expect-error PDF uses printing, not export_file.
  invoke("export_file", { format: "pdf", data: "" });
  // @ts-expect-error No such native command.
  invoke("open_unknown");
}
