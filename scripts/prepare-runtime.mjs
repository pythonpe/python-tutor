import { createHash } from "node:crypto";
import { mkdir, copyFile, readFile, writeFile } from "node:fs/promises";

// Bundle both runtimes with the static site. The worker loads only the one it uses.
const commonFiles = ["pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"];
for (const [dependency, directory, extension] of [
  ["pyodide", "runtime", "js"],
  ["pyodide-ios", "runtime-ios", "mjs"],
]) {
  await mkdir(`public/${directory}`, { recursive: true });
  for (const file of [...commonFiles, `pyodide.${extension}`, `pyodide.asm.${extension}`]) {
    await copyFile(`node_modules/${dependency}/${file}`, `public/${directory}/${file}`);
  }
}

// Pin completion packages to the installed runtime's catalog and verify downloads.
const lock = JSON.parse(await readFile("node_modules/pyodide/pyodide-lock.json", "utf8"));
const { version } = JSON.parse(await readFile("node_modules/pyodide/package.json", "utf8"));
for (const name of ["parso", "jedi"]) {
  const { file_name: file, sha256 } = lock.packages[name];
  const target = `public/runtime/${file}`;
  let bytes = await readFile(target).catch(() => null);
  const valid = (data) => data && createHash("sha256").update(data).digest("hex") === sha256;
  if (!valid(bytes)) {
    const response = await fetch(`https://cdn.jsdelivr.net/pyodide/v${version}/full/${file}`);
    if (!response.ok) throw new Error(`Cannot download ${name}: ${response.status}`);
    bytes = Buffer.from(await response.arrayBuffer());
    if (!valid(bytes)) throw new Error(`Invalid checksum for ${name}`);
    await writeFile(target, bytes);
  }
}
