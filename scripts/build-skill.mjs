import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { build } from "esbuild";
import JSZip from "jszip";

export const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));
export const SKILL_DIR = resolve(REPO_ROOT, "skills/mini-mindmap");
export const THIRD_PARTY_LICENSES = [
  "jszip/LICENSE.markdown",
  "pako/LICENSE",
  "lie/license.md",
  "immediate/LICENSE.txt",
  "setimmediate/LICENSE.txt",
];

export async function bundleSkillHelper() {
  const { outputFiles } = await build({
    absWorkingDir: REPO_ROOT,
    entryPoints: ["scripts/skill/minimap.mjs"],
    platform: "node",
    format: "esm",
    target: "node20",
    bundle: true,
    write: false,
    // JSZip's standalone build avoids CommonJS stream imports in the ESM helper.
    alias: { jszip: "jszip/dist/jszip.min.js" },
  });
  return Buffer.from(outputFiles[0].contents);
}

export async function collectSkillFiles(bundledHelper) {
  const helper = bundledHelper ?? (await bundleSkillHelper());
  const files = new Map();
  files.set("scripts/minimap.mjs", helper);
  files.set("SKILL.md", await readFile(resolve(SKILL_DIR, "SKILL.md")));
  files.set(
    "agents/openai.yaml",
    await readFile(resolve(SKILL_DIR, "agents/openai.yaml")),
  );
  const guides = (await readdir(resolve(SKILL_DIR, "references")))
    .filter((file) => file.endsWith(".md"))
    .sort();
  for (const file of guides) {
    files.set(
      "references/" + file,
      await readFile(resolve(SKILL_DIR, "references", file)),
    );
  }
  files.set("LICENSE", await readFile(resolve(REPO_ROOT, "LICENSE")));
  for (const name of THIRD_PARTY_LICENSES) {
    files.set(
      "licenses/" + name,
      await readFile(resolve(REPO_ROOT, "node_modules", name)),
    );
  }
  return files;
}

const normalizeNewlines = (buf) => buf.toString("utf8").replaceAll("\r\n", "\n");

export async function checkStandaloneSkill() {
  const files = await collectSkillFiles();
  const generated = [
    "scripts/minimap.mjs",
    "LICENSE",
    ...THIRD_PARTY_LICENSES.map((name) => "licenses/" + name),
  ];
  const mismatches = [];
  for (const rel of generated) {
    const expected = files.get(rel);
    let actual;
    try {
      actual = await readFile(resolve(SKILL_DIR, rel));
    } catch {
      mismatches.push(`${rel} (missing)`);
      continue;
    }
    if (normalizeNewlines(actual) !== normalizeNewlines(expected))
      mismatches.push(`${rel} (out of date)`);
  }
  return mismatches;
}

async function syncStandaloneSkill(files) {
  const generated = [
    "scripts/minimap.mjs",
    "LICENSE",
    ...THIRD_PARTY_LICENSES.map((name) => "licenses/" + name),
  ];
  for (const rel of generated) {
    const target = resolve(SKILL_DIR, rel);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, files.get(rel));
  }
}

async function writeZip(outputPath, files) {
  const zip = new JSZip();
  const folder = zip.folder("mini-mindmap");
  for (const [name, content] of files) {
    folder.file(name, content);
  }
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(
    outputPath,
    await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }),
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      output: { type: "string", short: "o" },
      check: { type: "boolean", default: false },
    },
  });
  if (values.check) {
    const mismatches = await checkStandaloneSkill();
    if (mismatches.length) {
      console.error(
        "Standalone skill files are out of date. Run `npm run build:skill`:\n- " +
          mismatches.join("\n- "),
      );
      process.exitCode = 1;
    } else {
      console.log("Standalone skill files are up to date.");
    }
  } else {
    const files = await collectSkillFiles();
    if (!values.output) await syncStandaloneSkill(files);
    const target = values.output
      ? resolve(values.output)
      : resolve(REPO_ROOT, "build/mini-mindmap-skill.zip");
    await writeZip(target, files);
    console.log(target);
  }
}
