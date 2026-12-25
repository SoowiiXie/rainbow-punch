import assert from "node:assert/strict";
import { Script } from "node:vm";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const projectRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const workerPath = resolve(projectRoot, "dist/server/index.js");
const manifestPath = resolve(projectRoot, "dist/.openai/hosting.json");

const [source, manifest] = await Promise.all([
  readFile(workerPath, "utf8"),
  readFile(manifestPath, "utf8"),
]);
JSON.parse(manifest);

// A data URL forces ESM parsing even though the generated output has no package.json.
const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const workerModule = await import(moduleUrl);
assert.equal(
  typeof workerModule.default?.fetch,
  "function",
  `${pathToFileURL(workerPath)} must export default.fetch`,
);

console.log("Artifact is valid ESM and exports default.fetch");

// Check browser bundles as well as the server after changing module boundaries.
const sourceManifest = JSON.parse(await readFile(resolve(projectRoot, "scripts/source-manifest.json"), "utf8"));
for (const [binding, paths] of Object.entries(sourceManifest.assets)) {
  if (["styles", "matchStyles"].includes(binding)) continue;
  const parts = await Promise.all(paths.map(path => readFile(resolve(projectRoot, path), "utf8")));
  new Script(parts.join("\n"), { filename: binding + ".js" });
}
console.log("Browser script bundles parse successfully");
