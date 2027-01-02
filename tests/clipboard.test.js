import { test } from "node:test";
import assert from "node:assert/strict";
import { readTextFromClipboard } from "../src/clipboard.ts";

test("a native clipboard size rejection cannot fall back to browser text", async (t) => {
  const failure = { code: "CLIPBOARD_TOO_LARGE", message: "changed native wording" };
  const readText = t.mock.fn(async () => "smaller fallback");
  globalThis.window = { __TAURI__: { core: { invoke: async () => { throw failure; } } } };
  navigator.clipboard = { readText };
  t.after(() => { delete globalThis.window; delete navigator.clipboard; });
  await assert.rejects(readTextFromClipboard(), /Clipboard text exceeds 16 MB/);
  assert.equal(readText.mock.callCount(), 0);
  failure.code = "CLIPBOARD_READ_FAILED";
  assert.equal(await readTextFromClipboard(), "smaller fallback");
  assert.equal(readText.mock.callCount(), 1);
});

test("browser clipboard enforces the native UTF-8 byte limit before trimming", async (t) => {
  let text = "界".repeat(Math.floor(16 * 1024 * 1024 / 3)) + "a";
  globalThis.window = {};
  navigator.clipboard = { readText: async () => text };
  t.after(() => { delete globalThis.window; delete navigator.clipboard; });
  assert.equal(await readTextFromClipboard(), text);
  text += " ";
  await assert.rejects(readTextFromClipboard(), /Clipboard text exceeds 16 MB/);
});
