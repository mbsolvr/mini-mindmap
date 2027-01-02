import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { createArchive, readArchive } from "../src/archive.ts";
import { MAX_DOCUMENT_CHARS, MAX_IMAGE_BYTES } from "../src/limits.ts";
import { parseDocument, serializeWorkspace, workspaceFromDocument } from "../src/model.ts";
import { checkStandaloneSkill, SKILL_DIR } from "../scripts/build-skill.mjs";

const sourceScript = fileURLToPath(new URL("../scripts/skill/minimap.mjs", import.meta.url));
const buildScript = fileURLToPath(new URL("../scripts/build-skill.mjs", import.meta.url));
const fixture = name => readFileSync(new URL("./fixtures/reference." + name, import.meta.url));

function session(t, helperPath = sourceScript) {
  const cwd = mkdtempSync(join(tmpdir(), "mini mindmap "));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const file = name => join(cwd, name);
  function exec(...args) {
    const result = spawnSync(process.execPath, [helperPath, ...args], { cwd, encoding: "utf8" });
    if (result.error) throw result.error;
    return result;
  }
  function run(...args) {
    const result = exec(...args);
    if (result.status !== 0) throw new Error(result.stderr);
    return JSON.parse(result.stdout);
  }
  function plan(operations, revision) {
    writeFileSync(file("plan.json"), JSON.stringify(revision ? { revision, operations } : { operations }));
    return "plan.json";
  }
  return { cwd, file, exec, run, plan };
}

test("checked-in skills/mini-mindmap folder is up to date and runs standalone when copied outside the repo", async t => {
  assert.deepEqual(await checkStandaloneSkill(), []);
  const checkRun = spawnSync(process.execPath, [buildScript, "--check"], { encoding: "utf8" });
  assert.equal(checkRun.status, 0, checkRun.stderr);

  const installRoot = mkdtempSync(join(tmpdir(), "agent-skill-install-"));
  t.after(() => rmSync(installRoot, { recursive: true, force: true }));
  const installedSkill = join(installRoot, "mini-mindmap");
  cpSync(SKILL_DIR, installedSkill, { recursive: true });
  const installedHelper = join(installedSkill, "scripts", "minimap.mjs");

  const { file, exec, run, plan } = session(t, installedHelper);
  for (const flag of ["--help", "-h", "help"]) {
    const help = exec(flag);
    assert.equal(help.status, 0, help.stderr);
    assert.match(help.stdout, /node minimap\.mjs create/);
  }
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

test("packaged ZIP archive includes all guides, licenses and runs outside the source tree", async t => {
  const tmp = mkdtempSync(join(tmpdir(), "skill-zip-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const zipPath = join(tmp, "mini-mindmap-skill.zip");
  const result = spawnSync(process.execPath, [buildScript, "--output", zipPath], { cwd: tmp, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const zip = await JSZip.loadAsync(readFileSync(zipPath));
  const folder = zip.folder("mini-mindmap");
  const skill = await folder.file("SKILL.md").async("string");
  for (const [, path] of skill.matchAll(/\]\((references\/[^)]+)\)/g))
    assert.ok(folder.file(path), path);
  assert.ok(folder.file("LICENSE"));
  assert.ok(folder.file("licenses/jszip/LICENSE.markdown"));
  const extracted = join(tmp, "minimap.mjs");
  writeFileSync(extracted, await folder.file("scripts/minimap.mjs").async("nodebuffer"));
  const { file, run } = session(t, extracted);
  writeFileSync(file("quick.md"), "# Quick\n- Item A");
  const created = run("create", "quick.md", "-o", "quick.minimap");
  assert.equal(run("validate", "quick.minimap").revision, created.revision);
});

test("skill creates independent tabs, reads branches, reports accurate counts and exports attached media", async t => {
  const { file, run, plan } = session(t);
  const gif = Buffer.from("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==", "base64");
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  writeFileSync(file("unit.gif"), gif);
  writeFileSync(file("extra.png"), png);
  const from = { text: "Stretch" }, to = { text: "Flip" };
  const input = plan([
    { op: "add_tab", title: "01 · Intuition", content: "# Area\n- Stretch\n  > Watch the grid\n- Flip" },
    { op: "add_tab", content: "# Questions\n- Flip", layout: "logic", template: "slate" },
    { op: "relate", tab: 1, from, to, label: "compare" },
    { op: "summarize", tab: 1, topics: [from, to], text: "Changes" },
    { op: "image", tab: 1, target: from, file: "unit.gif", caption: "One cell" },
    { op: "image", tab: 2, target: { text: "Questions" }, file: "extra.png" },
  ]);
  const out = "guide.minimap";
  assert.throws(() => run("create", input, "-o", out), /--image/);
  assert.throws(() => run("create", input, "-o", out, "--image", "unit.gif"), /extra\.png/);
  // Unused --image attachment is rejected cleanly.
  writeFileSync(file("simple.md"), "# Simple\n- One");
  assert.throws(() => run("create", "simple.md", "-o", out, "--image", "unit.gif"), /Unused --image/);
  assert.ok(!existsSync(file(out)));

  const result = run("create", input, "-o", out, "--image", "unit.gif", "--image", "extra.png");
  assert.equal(result.tabs, 2);
  assert.equal(run("validate", out).revision, result.revision);
  const inspected = run("inspect", out);
  assert.deepEqual(inspected.tabs[0], {
    tab: 1,
    title: "01 · Intuition",
    root: inspected.tabs[0].root,
    layout: "mindmap",
    branches: 2,
    summaries: 1,
    relations: 1,
  });
  assert.equal(inspected.tabs[1].layout, "logic");

  const doc = parseDocument(await readArchive(readFileSync(file(out), "base64")));
  const { tree } = doc.tabs[0];
  const [a, b, group] = tree.children;
  assert.equal(doc.tabs[1].tree.layout, "logic");
  assert.equal(doc.tabs[1].tree.template, "slate");
  assert.equal(doc.tabs[1].tree.image.caption, undefined);
  assert.deepEqual(tree.summaries, [{ key: group.key, topics: [a.key, b.key] }]);
  assert.equal(tree.relations[0].label, "compare");
  assert.deepEqual(run("search", out, "GRID"), [
    { tab: 1, key: a.key, text: "Stretch", matchedIn: ["notes"] },
  ]);
  const view = run("read", out, "--tab", "1", "--depth", "1");
  assert.deepEqual(view.tree.children[0].image, { type: "image/gif", caption: "One cell" });
  assert.equal(view.tree.children[0].childCount, 0);
  run("export", out, "--tab", "1", "--topic", a.key, "-o", "copy.gif");
  assert.deepEqual(readFileSync(file("copy.gif")), gif);
  run("export", out, "--tab", "1", "-o", "copy.md");
  assert.match(readFileSync(file("copy.md"), "utf8"), /Watch the grid/);

  // Case-insensitive data:image/PNG export works cleanly.
  const upperDoc = structuredClone(doc);
  upperDoc.tabs[1].tree.image.src = upperDoc.tabs[1].tree.image.src.replace("data:image/png;", "data:image/PNG;");
  const upperArchive = Buffer.from(await createArchive(serializeWorkspace(upperDoc)), "base64");
  writeFileSync(file("upper.minimap"), upperArchive);
  run("export", "upper.minimap", "--tab", "2", "--topic", upperDoc.tabs[1].tree.key, "-o", "upper.png");
  assert.deepEqual(readFileSync(file("upper.png")), png);
});

test("skill checks expanded image references before serialization, counting only retained attachments", t => {
  const { file, run, plan } = session(t);
  const image = Buffer.alloc(MAX_IMAGE_BYTES);
  image.write("GIF89a");
  writeFileSync(file("shared.gif"), image);
  const count = Math.floor(MAX_DOCUMENT_CHARS / (Math.ceil(image.length / 3) * 4)) + 1;
  const targets = Array.from({ length: count }, (_, i) => ({ text: "Frame " + i }));
  const operations = [
    { op: "add_tab", content: "# Frames\n" + targets.map(({ text }) => "- " + text).join("\n") },
    ...targets.map(target => ({ op: "image", tab: 1, target, file: "shared.gif" })),
  ];
  const create = () => run("create", plan(operations), "--image", "shared.gif", "-o", "frames.minimap");
  assert.throws(create, /Images exceed document size limit/);
  assert.ok(!existsSync(file("frames.minimap")));
  for (const target of targets) operations.push({ op: "set", tab: 1, target, image: null });
  assert.equal(create().tabs, 1);
});

test("skill supports tab management, balancing, unrelate, collapsed, side, and field clearing", async t => {
  const { file, run, plan } = session(t);
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  writeFileSync(file("pic.png"), png);
  const init = plan([
    {
      op: "add_tab",
      title: "Overview",
      balance: true,
      content: "# System\n- Input\n- Parse\n- Store\n- Render",
    },
    {
      op: "add_tab",
      title: "Temp",
      content: "# Scratch\n- Note",
    },
    { op: "relate", tab: 1, from: { text: "Input" }, to: { text: "Render" }, label: "flow" },
    { op: "image", tab: 1, target: { text: "Input" }, file: "pic.png" },
    {
      op: "set",
      tab: 1,
      target: { text: "Parse" },
      url: "https://example.com/parse",
      linkLabel: "Spec",
      labels: ["Core\nPath", "Core Path", "V1"],
      collapsed: true,
    },
  ]);
  const created = run("create", init, "-o", "base.minimap", "--image", "pic.png");
  const baseDoc = parseDocument(await readArchive(readFileSync(file("base.minimap"), "base64")));
  assert.deepEqual(
    baseDoc.tabs[0].tree.children.map(child => child.side),
    ["right", "right", "left", "left"],
  );
  const [inputNode, parseNode, storeNode, renderNode] = baseDoc.tabs[0].tree.children;
  assert.deepEqual(parseNode.labels, ["Core Path", "V1"]);
  assert.deepEqual(parseNode.link, { url: "https://example.com/parse", label: "Spec" });
  assert.equal(parseNode.collapsed, true);
  assert.ok(inputNode.image);

  const patch = plan([
    { op: "set_tab", tab: 1, title: "00 · System", layout: "logic", template: "midnight", active: true },
    { op: "remove_tab", tab: 2 },
    { op: "unrelate", tab: 1, from: renderNode.key, to: inputNode.key },
    { op: "set", tab: 1, target: inputNode.key, image: null, side: "left" },
    { op: "set", tab: 1, target: parseNode.key, notes: "   ", url: "", collapsed: false },
    { op: "set", tab: 1, target: storeNode.key, url: "https://example.com/store", linkLabel: "Docs" },
  ], created.revision);
  run("update", "base.minimap", patch, "-o", "revised.minimap");
  const revised = workspaceFromDocument(parseDocument(await readArchive(readFileSync(file("revised.minimap"), "base64"))));
  assert.equal(revised.tabs.length, 1);
  assert.equal(revised.active, 0);
  assert.equal(revised.tabs[0].tree.tabTitle, "00 · System");
  assert.equal(revised.tabs[0].tree.layout, "logic");
  assert.equal(revised.tabs[0].tree.template, "midnight");
  assert.equal(revised.tabs[0].tree.relations, undefined);
  assert.equal(revised.tabs[0].tree.children[0].image, undefined);
  assert.equal(revised.tabs[0].tree.children[0].side, "left");
  assert.equal(revised.tabs[0].tree.children[1].notes, undefined);
  assert.equal(revised.tabs[0].tree.children[1].link, undefined);
  assert.equal(revised.tabs[0].tree.children[1].collapsed, undefined);
  assert.deepEqual(revised.tabs[0].tree.children[2].link, { url: "https://example.com/store", label: "Docs" });

  // Cannot remove the last remaining tab or unrelate a missing connection.
  const rev2 = run("inspect", "revised.minimap").revision;
  assert.throws(
    () => run("update", "revised.minimap", plan([{ op: "remove_tab", tab: 1 }], rev2), "-o", "fail1.minimap"),
    /last tab/,
  );
  assert.throws(
    () => run("update", "revised.minimap", plan([{ op: "unrelate", tab: 1, from: inputNode.key, to: renderNode.key }], rev2), "-o", "fail2.minimap"),
    /Relation not found/,
  );
});

for (const change of [
  { op: "set_tab", tab: 1, layout: "logic" },
  { op: "set", tab: 1, target: { text: "B" }, side: "right" },
]) {
  test(`skill settles summary membership immediately after changing ${change.layout ? "layout" : "side"}`, t => {
    const { run, plan } = session(t);
    const operations = [
      { op: "add_tab", content: "# Root\n- A\n- B\n- C" },
      { op: "set", tab: 1, target: { text: "B" }, side: "left" },
      { op: "summarize", tab: 1, topics: [{ text: "A" }, { text: "C" }], text: "Group" },
      change,
    ];
    const { revision } = run("create", plan(operations), "-o", "group.minimap");
    const { tree } = run("read", "group.minimap", "--tab", "1");
    assert.deepEqual(tree.summaries[0].topics, tree.children.slice(0, 3).map(child => child.key));
    const append = { op: "append_children", tab: 1, target: tree.key, content: "- D" };
    run("update", "group.minimap", plan([append], revision), "-o", "more.minimap");
    assert.deepEqual(run("read", "more.minimap", "--tab", "1").tree.summaries, tree.summaries);
  });
}

test("skill rejects summary conflicts at the operation that introduces them", t => {
  const { run, file, plan } = session(t);
  const start = [
    { op: "add_tab", content: "# Root\n- A\n- B" },
    { op: "summarize", tab: 1, topics: [{ text: "A" }, { text: "B" }], text: "Both" },
  ];
  const split = { op: "set", tab: 1, target: { text: "A" }, side: "left" };
  const create = operations => run("create", plan(operations), "-o", "bad.minimap");
  assert.throws(() => create([...start, split]), /Operation 3: .*summar/i);
  const logic = { op: "set_tab", tab: 1, layout: "logic" };
  assert.throws(() => create([...start, logic, split, { ...logic, layout: "mindmap" }]), /Operation 5: .*summar/i);
  assert.ok(!existsSync(file("bad.minimap")));
});

test("unrelate requires a relation key for ambiguous endpoints and removes only that edge", async t => {
  const { file, run, plan } = session(t);
  const workspace = JSON.parse(fixture("json"));
  const relations = workspace.tabs[0].tree.relations;
  const { from, to } = relations[0];
  relations.push({ relKey: "reply", from: to, to: from, label: "Response" });
  writeFileSync(file("pair.minimap"), await createArchive(serializeWorkspace(workspace)), "base64");
  const { revision } = run("inspect", "pair.minimap");
  const remove = selector => run("update", "pair.minimap",
    plan([{ op: "unrelate", tab: 1, ...selector }], revision), "-o", "result.minimap");
  assert.throws(() => remove({ from, to }), /ambiguous.*relKey/i);
  assert.throws(() => remove({ relKey: "missing" }), /Relation not found/);
  assert.throws(() => remove({ relKey: "reply", from, to }), /Unexpected field/);
  assert.ok(!existsSync(file("result.minimap")));
  remove({ relKey: "reply" });
  const result = parseDocument(await readArchive(readFileSync(file("result.minimap"), "base64")));
  assert.deepEqual(result, JSON.parse(fixture("json")));
});

test("skill clears a link and its label together or just the label", t => {
  const { file, run, plan } = session(t);
  writeFileSync(file("before.minimap"), fixture("minimap"));
  const { revision } = run("inspect", "before.minimap");
  const edit = (fields, output) => run("update", "before.minimap",
    plan([{ op: "set", tab: 1, target: "child-b", ...fields }], revision), "-o", output);
  const link = name => run("read", name, "--tab", "1", "--topic", "child-b").link;
  edit({ url: "", linkLabel: "" }, "cleared.minimap");
  assert.equal(link("cleared.minimap"), undefined);
  edit({ linkLabel: "  " }, "url-only.minimap");
  assert.deepEqual(link("url-only.minimap"), { url: "https://example.org/path" });
  assert.throws(() => edit({ url: "", linkLabel: "Specs" }, "bad.minimap"), /link URL/);
  assert.ok(!existsSync(file("bad.minimap")));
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
  assert.throws(() => create({ op: "set", tab: 1, target: { text: "Root" }, linkLabel: "Orphan" }), /link URL/);
  assert.throws(() => create({ op: "set", tab: 1, target: { text: "Root" }, side: "left" }), /main branches/);
  writeFileSync(file("huge.md"), "# Root\n" + "- Child\n".repeat(5000));
  assert.throws(() => run("create", "huge.md", "-o", output), /5000/);
  assert.throws(() => run("validate", "huge.md"), /unsupported/);
  assert.ok(!existsSync(file(output)));
});
