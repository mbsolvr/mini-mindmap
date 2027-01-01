import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");
const git = (...args) => execFileSync("git", args, {
  encoding: "utf8", timeout: 30000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
}).trim();

function parts(version) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version))
    throw new Error("Use a numeric version such as 0.4.0");
  const numbers = version.split(".").map(Number);
  if (!numbers.every(Number.isSafeInteger)) throw new Error("Version component too large");
  return numbers;
}

function bump(target) {
  const current = JSON.parse(read("package.json")).version;
  const from = parts(current);
  const next = parts(target);
  const difference = next.findIndex((n, i) => n !== from[i]);
  if (difference < 0 || next[difference] <= from[difference])
    throw new Error("Version must be higher than " + current);

  const updates = [];
  for (const file of ["package.json", "package-lock.json", "src-tauri/tauri.conf.json"]) {
    const before = read(file);
    const data = JSON.parse(before);
    for (const item of file === "package-lock.json" ? [data, data.packages[""]] : [data]) {
      if (item.version !== current) throw new Error("Version mismatch in " + file);
      item.version = target;
    }
    const field = '"version": "' + target + '"';
    let result = before.replace(/^  "version": "[^"]+"/m, "  " + field);
    if (file === "package-lock.json")
      result = result.replace(/^      "version": "[^"]+"/m, "      " + field);
    if (JSON.stringify(JSON.parse(result)) !== JSON.stringify(data))
      throw new Error("Unexpected version field in " + file);
    updates.push({ file, before, after: result });
  }
  for (const file of ["src-tauri/Cargo.toml", "src-tauri/Cargo.lock"]) {
    const before = read(file);
    const pattern = /^(name = "mini-mindmap"\r?\nversion = ")([^"]+)"/gm;
    const matches = [...before.matchAll(pattern)];
    if (matches.length !== 1 || matches[0][2] !== current)
      throw new Error("Version mismatch in " + file);
    updates.push({ file, before, after: before.replace(pattern, (_, prefix) => prefix + target + '"') });
  }

  const tag = "v" + target;
  if (git("tag", "--list", tag) ||
      (git("remote").split(/\s+/).includes("origin") &&
       git("ls-remote", "--tags", "origin", "refs/tags/" + tag)))
    throw new Error("Tag already exists: " + tag);

  const written = [];
  try {
    for (const update of updates) {
      if (read(update.file) !== update.before) throw new Error("File changed: " + update.file);
      written.push(update);
      writeFileSync(update.file, update.after);
    }
  } catch (error) {
    for (const { file, before } of written.reverse()) {
      try {
        if (read(file) !== before) writeFileSync(file, before);
      } catch (rollbackError) {
        console.error("Could not restore " + file + ": " + rollbackError.message);
      }
    }
    throw error;
  }
  console.log(current + " -> " + target + ". Review the diff and update CHANGELOG.md before tagging.");
}

try {
  if (process.argv.length !== 3) throw new Error("Usage: npm run version:bump -- 0.4.0");
  bump(process.argv[2]);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
