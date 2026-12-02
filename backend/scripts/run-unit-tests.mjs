import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const testsDir = resolve("tests");
const files = readdirSync(testsDir, { withFileTypes: true })
  .filter(entry => entry.isFile() && /\.test\.js$/i.test(entry.name))
  .map(entry => resolve(testsDir, entry.name))
  .sort();

if (files.length === 0) {
  console.error("No backend unit test files were found.");
  process.exit(1);
}

console.log(`Running ${files.length} backend unit test file(s).`);
const result = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit" });
if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
