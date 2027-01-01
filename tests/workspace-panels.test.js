import { test } from "node:test";
import assert from "node:assert/strict";
import { hookRuntime, loadHook } from "./helpers/hooks.mjs";

test("panels protect drafts and gestures and return focus only on explicit close", async () => {
  const runtime = hookRuntime();
  const calls = [];
  let blocked = true, valid = false;
  const { useWorkspacePanels } = await loadHook(
    new URL("../src/hooks/useWorkspacePanels.ts", import.meta.url), runtime.hooks, {
      "./useTopicMetadata.ts": {
        useTopicMetadata: () => ({
          commitLink: () => valid,
          setMetadataEditor: ({ tab }) => calls.push(tab),
        }),
      },
    },
  );
  const input = { closest: () => ({ focus: () => calls.push("focus") }) };
  const render = () => runtime.render(() => useWorkspacePanels({
    selected: "a", inputs: { current: new Map([["a", input]]) },
    blocked: () => blocked, selectOne: key => calls.push(key),
    closeMenus: () => calls.push("close"), cancelConnection: () => calls.push("cancel"),
    showSettings: () => calls.push("settings"),
  }), false);
  render().openPanel("files");
  blocked = false;
  render().openMetadata("b", "labels");
  render().openSettings();
  assert.equal(render().pane, "");
  assert.deepEqual(calls, []);
  valid = true;
  render().openMetadata("b", "labels");
  assert.equal(render().pane, "metadata");
  assert.deepEqual(calls, ["close", "cancel", "b", "labels"]);
  render().togglePanel("find");
  assert.equal(render().pane, "find");
  render().togglePanel("find");
  assert.equal(render().pane, "");
  assert.equal(calls.at(-1), "focus");
});
