import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import JSZip from "jszip";

const root = new URL("../", import.meta.url);
const skill = "skills/mini-mindmap/";
const zip = new JSZip();
const folder = zip.folder("mini-mindmap");
const read = name => readFile(new URL(name, root));

const { outputFiles } = await build({
  absWorkingDir: import.meta.dirname,
  entryPoints: ["../" + skill + "scripts/minimap.mjs"],
  platform: "node",
  format: "esm",
  target: "node22",
  bundle: true,
  write: false,
  // JSZip's standalone build avoids CommonJS stream imports in the ESM helper.
  alias: { jszip: "jszip/dist/jszip.min.js" },
});
folder.file("scripts/minimap.mjs", outputFiles[0].contents);
const guides = await readdir(new URL(skill + "references/", root));
for (const name of ["SKILL.md", "agents/openai.yaml",
  ...guides.filter(file => file.endsWith(".md")).map(file => "references/" + file)])
  folder.file(name, await read(skill + name));
folder.file("LICENSE", await read("LICENSE"));
for (const name of ["jszip/LICENSE.markdown", "pako/LICENSE", "lie/license.md",
  "immediate/LICENSE.txt", "setimmediate/LICENSE.txt"])
  folder.file("licenses/" + name, await read("node_modules/" + name));

const path = "build/mini-mindmap-skill.zip";
await mkdir("build", { recursive: true });
await writeFile(path, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
console.log(path);
