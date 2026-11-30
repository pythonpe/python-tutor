import { mkdir, copyFile } from "node:fs/promises";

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
