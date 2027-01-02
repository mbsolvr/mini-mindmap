import { invoke } from "./tauri.ts";
import { MAX_CLIPBOARD_BYTES } from "./limits.ts";

const CLIPBOARD_TOO_LARGE = "Clipboard text exceeds 16 MB";

export function validateClipboardText(text: string): string {
  // One UTF-16 code unit needs at most three UTF-8 bytes.
  if (
    text.length > MAX_CLIPBOARD_BYTES ||
    (text.length > MAX_CLIPBOARD_BYTES / 3 &&
      new TextEncoder().encode(text).byteLength > MAX_CLIPBOARD_BYTES)
  )
    throw new Error(CLIPBOARD_TOO_LARGE);
  return text;
}

export async function copyTextToClipboard(text: string): Promise<void> {
  if (window.__TAURI__?.core) {
    try {
      await invoke("copy_text", { text });
      return;
    } catch {
      // Fall back to web clipboard if the bridge doesn't implement copy_text.
    }
  }
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand("copy");
  area.remove();
  if (!ok) throw new Error("Could not copy text to clipboard");
}

export async function readTextFromClipboard(): Promise<string> {
  if (window.__TAURI__?.core) {
    try {
      return validateClipboardText(await invoke("read_text"));
    } catch (cause) {
      // Only an unavailable clipboard can fall back. Size failures are final.
      if (!cause || typeof cause !== "object" || !("code" in cause)) throw cause;
      if (cause.code === "CLIPBOARD_TOO_LARGE") throw new Error(CLIPBOARD_TOO_LARGE);
      if (cause.code !== "CLIPBOARD_READ_FAILED") throw cause;
      if (!navigator.clipboard?.readText && "message" in cause)
        throw new Error(String(cause.message));
    }
  }
  if (navigator.clipboard?.readText)
    return validateClipboardText(await navigator.clipboard.readText());
  throw new Error("Could not read text from clipboard");
}
