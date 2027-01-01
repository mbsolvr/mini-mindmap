import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../scripts/version-bump.mjs", import.meta.url));
const files = ["package.json", "package-lock.json", "src-tauri/tauri.conf.json", "src-tauri/Cargo.toml", "src-tauri/Cargo.lock"];

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "mini-mindmap-version-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, "src-tauri"));
  for (const file of files)
    copyFileSync(new URL("../" + file, import.meta.url), join(cwd, file));
  const git = (...args) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git("init", "-q");
  const read = file => readFileSync(join(cwd, file), "utf8");
  const current = JSON.parse(read("package.json")).version;
  const [major, minor, patch] = current.split(".").map(Number);
  const next = [major, minor, patch + 1].join(".");
  const bump = (version, ...options) => spawnSync(process.execPath, [...options, cli, version], { cwd, encoding: "utf8" });
  const snapshot = () => files.map(read);
  return { cwd, current, next, git, bump, snapshot };
}

test("version bump changes only the six application version fields", t => {
  const { current, next, bump, snapshot } = fixture(t);
  const before = snapshot();
  const result = bump(next);
  assert.equal(result.status, 0, result.stderr);
  const after = snapshot();
  for (const [i, value] of after.entries()) {
    const expected = i === 1 ? 2 : 1;
    const oldLines = before[i].split("\n");
    const changed = value.split("\n").flatMap((line, j) => line === oldLines[j] ? [] : [[oldLines[j], line]]);
    assert.equal(changed.length, expected, files[i]);
    for (const [old, line] of changed) {
      assert.ok(old.includes(current));
      assert.equal(line, old.replace(current, next));
    }
  }
  assert.equal(JSON.parse(after[1]).packages[""].version, next);
  assert.ok(after[4].replaceAll("\r\n", "\n").includes('name = "mini-mindmap"\nversion = "' + next + '"'));
});

test("bad versions, existing tags and drift leave every file untouched", t => {
  const { cwd, current, next, git, bump, snapshot } = fixture(t);
  function reject(version, message) {
    const before = snapshot();
    const result = bump(version);
    assert.equal(result.status, 1);
    assert.match(result.stderr, message);
    assert.deepEqual(snapshot(), before);
  }
  reject("v1.0.0", /numeric/);
  reject(current, /higher/);
  git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false",
    "commit", "--allow-empty", "-qm", "local test fixture");
  git("tag", "v" + next);
  reject(next, /Tag already exists/);
  git("init", "--bare", "origin.git");
  git("remote", "add", "origin", "./origin.git");
  git("push", "origin", "refs/tags/v" + next);
  git("tag", "-d", "v" + next);
  reject(next, /Tag already exists/);
  writeFileSync(join(cwd, files[4]), snapshot()[4].replace(/(name = "mini-mindmap"\r?\nversion = ")[^"]+"/, '$1drift"'));
  reject(next, /Version mismatch/);
});

test("a persistent write failure cannot block rollback of earlier version files", t => {
  const { cwd, next, snapshot, bump } = fixture(t);
  const before = snapshot();
  // Simulate a read-only final file even on runners with elevated permissions.
  writeFileSync(join(cwd, "readonly.cjs"), `
    const fs = require("node:fs");
    const write = fs.writeFileSync;
    fs.writeFileSync = (file, ...args) => {
      if (file.endsWith("Cargo.lock")) throw new Error("Read-only Cargo.lock");
      return write(file, ...args);
    };
    require("node:module").syncBuiltinESMExports();
  `);
  const result = bump(next, "--require", "./readonly.cjs");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Read-only Cargo.lock/);
  const after = snapshot();
  for (const [i, original] of before.entries()) assert.ok(after[i] === original, files[i]);
});
