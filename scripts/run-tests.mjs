import { readdirSync } from "node:fs";
import { resolve, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const projectRoots = ["backend", "customer-app", "merchant-app", "rider-app"];
const ignored = new Set(["node_modules", "dist", "build", "coverage", ".git", "rules-tests"]);
const testFile = /(?:\.test|\.spec)\.(?:js|mjs|cjs)$/i;
const files = [];

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!ignored.has(entry.name)) walk(resolve(dir, entry.name));
    } else if (entry.isFile() && testFile.test(entry.name)) {
      files.push(relative(root, resolve(dir, entry.name)).split(sep).join("/"));
    }
  }
}

for (const project of projectRoots) {
  const dir = resolve(root, project);
  try { walk(dir); } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

files.sort();
if (files.length === 0) {
  console.log("SKIP: No *.test.js, *.test.mjs, *.test.cjs, *.spec.js, *.spec.mjs or *.spec.cjs files exist in the project.");
  console.log("This is NOT a unit-test pass. Unit-test coverage must be added before release.");
  process.exit(0);
}

console.log(`Running ${files.length} discovered test file(s):`);
for (const file of files) console.log(` - ${file}`);
const result = spawnSync(process.execPath, ["--test", ...files.map(file => resolve(root, file))], {
  cwd: root,
  stdio: "inherit",
  env: process.env
});
if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
