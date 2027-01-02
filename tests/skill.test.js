import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { readArchive } from "../src/archive.ts";
import { parseDocument } from "../src/model.ts";

const script = fileURLToPath(new URL("../skills/mini-mindmap/scripts/minimap.mjs", import.meta.url));
const fixture = name => readFileSync(new URL("./fixtures/reference." + name, import.meta.url));

function session(t, bundled = false) {
  const cwd = mkdtempSync(join(tmpdir(), "mini mindmap "));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const file = name => join(cwd, name);
  const helper = bundled ? file("minimap.mjs") : script;
  function run(...args) {
    const result = spawnSync(process.execPath, [helper, ...args], { cwd, encoding: "utf8" });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(result.stderr);
    return JSON.parse(result.stdout);
  }
  function plan(operations, revision) {
    writeFileSync(file("plan.json"), JSON.stringify({ revision, operations }));
    return "plan.json";
  }
  return { cwd, file, helper, run, plan };
}

test("packaged skill creates and revises an outline outside the source tree", async t => {
  const { cwd, file, helper, run, plan } = session(t, true);
  const build = fileURLToPath(new URL("../scripts/build-skill.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [build], { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const zip = await JSZip.loadAsync(readFileSync(file("build/mini-mindmap-skill.zip")));
  const folder = zip.folder("mini-mindmap");
  const skill = await folder.file("SKILL.md").async("string");
  for (const [, path] of skill.matchAll(/\]\((references\/[^)]+)\)/g))
    assert.ok(folder.file(path), path);
  writeFileSync(helper, await folder.file("scripts/minimap.mjs").async("nodebuffer"));
  writeFileSync(file("lesson.md"), "# 观察\n- 按需导入\n  > 离线运行\n- 重复");
  const { revision } = run("create", "lesson.md", "-o", "one.minimap");
  const view = run("read", "one.minimap", "--tab", "1");
  const patch = plan([
    { op: "remove", tab: 1, target: view.tree.children[1].key },
    { op: "add_tab", content: "# Follow-up\n- Measure time" },
  ], revision);
  run("update", "one.minimap", patch, "-o", "two.minimap");
  const { tabs } = parseDocument(await readArchive(readFileSync(file("two.minimap"), "base64")));
  assert.equal(tabs.length, 2);
  assert.equal(tabs[0].tree.text, "观察");
  assert.deepEqual(tabs[0].tree.children, [view.tree.children[0]]);
  assert.equal(tabs[0].tree.children[0].notes, "离线运行");
});

test("skill creates independent tabs, reads branches and exports attached media", async t => {
  const { file, run, plan } = session(t);
  const gif = Buffer.from("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==", "base64");
  writeFileSync(file("unit.gif"), gif);
  const from = { text: "Stretch" }, to = { text: "Flip" };
  const input = plan([
    { op: "add_tab", title: "01 · Intuition", content: "# Area\n- Stretch\n  > Watch the grid\n- Flip" },
    { op: "add_tab", content: "# Questions\n- Flip", layout: "logic" },
    { op: "relate", tab: 1, from, to, label: "compare" },
    { op: "summarize", tab: 1, topics: [from, to], text: "Changes" },
    { op: "image", tab: 1, target: from, file: "unit.gif", caption: "One cell" },
  ]);
  const out = "guide.minimap";
  assert.throws(() => run("create", input, "-o", out), /--image/);
  assert.ok(!existsSync(file(out)));
  const result = run("create", input, "-o", out, "--image", "unit.gif");
  assert.equal(result.tabs, 2);
  assert.equal(run("validate", out).revision, result.revision);
  const doc = parseDocument(await readArchive(readFileSync(file(out), "base64")));
  const { tree } = doc.tabs[0];
  const [a, b, group] = tree.children;
  assert.equal(doc.tabs[1].tree.layout, "logic");
  assert.deepEqual(tree.summaries, [{ key: group.key, topics: [a.key, b.key] }]);
  assert.equal(tree.relations[0].label, "compare");
  assert.deepEqual(run("search", out, "GRID"), [{ tab: 1, key: a.key, text: "Stretch" }]);
  const view = run("read", out, "--tab", "1", "--depth", "1");
  assert.deepEqual(view.tree.children[0].image, { type: "image/gif", caption: "One cell" });
  assert.equal(view.tree.children[0].childCount, 0);
  run("export", out, "--tab", "1", "--topic", a.key, "-o", "copy.gif");
  assert.deepEqual(readFileSync(file("copy.gif")), gif);
  run("export", out, "--tab", "1", "-o", "copy.md");
  assert.match(readFileSync(file("copy.md"), "utf8"), /Watch the grid/);
});

test("skill updates the frozen v4 workspace in a new file and preserves unrelated data", async t => {
  const { file, run, plan } = session(t);
  const source = "before.minimap", output = "after.minimap";
  writeFileSync(file(source), fixture("minimap"));
  const { revision, active } = run("inspect", source);
  assert.equal(active, 2);
  const operations = [
    { op: "set", tab: 1, target: "child-b", notes: "Agreed" },
    { op: "append_children", tab: 2, target: "root-b", content: "- Next step `Decision`" },
  ];
  const update = patch => run("update", source, patch, "-o", output);
  assert.throws(() => update(plan(operations, "old")), /revision/);
  assert.throws(() => update(plan([...operations, { op: "remove", tab: 1, target: "root-b" }], revision)), /Unknown topic/);
  assert.ok(!existsSync(file(output)));
  update(plan(operations, revision));
  const expected = JSON.parse(fixture("json"));
  expected.tabs[0].tree.children[1].notes = "Agreed";
  const after = parseDocument(await readArchive(readFileSync(file(output), "base64")));
  const [child] = after.tabs[1].tree.children;
  assert.deepEqual(child, { key: child.key, text: "Next step", labels: ["Decision"], children: [] });
  expected.tabs[1].tree.children.push(child);
  assert.deepEqual(after, expected);
  assert.throws(() => run("update", source, "plan.json", "-o", source), /EEXIST/);
  assert.deepEqual(readFileSync(file(source)), fixture("minimap"));
});

test("skill rejects ambiguous titles, malformed patches, unreadable files and oversized maps", t => {
  const { file, run, plan } = session(t);
  const output = "new.minimap";
  const tab = { op: "add_tab", content: "# Root\n- Same\n- Same" };
  const create = op => run("create", plan([tab, op]), "-o", output);
  assert.throws(() => create({ op: "remove", tab: 1, target: { text: "Same" } }), /Expected one/);
  assert.throws(() => create({ op: "set", tab: 1, target: { text: "Root" }, key: "replace" }), /Unexpected/);
  assert.throws(() => create({ op: "set", tab: 1, target: { text: "Root" }, url: "file:///data" }), /HTTP/);
  writeFileSync(file("huge.md"), "# Root\n" + "- Child\n".repeat(5000));
  assert.throws(() => run("create", "huge.md", "-o", output), /5000/);
  assert.throws(() => run("validate", "huge.md"), /unsupported/);
  assert.ok(!existsSync(file(output)));
});
