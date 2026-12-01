import { readdirSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import process from "node:process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const functionsDir = join(root, "functions");

function collectJavaScript(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...collectJavaScript(fullPath));
    else if (entry.isFile() && entry.name.endsWith(".js")) files.push(fullPath);
  }
  return files;
}

let files;
try {
  files = collectJavaScript(functionsDir);
} catch (error) {
  console.error(`Unable to scan backend/functions: ${error.message}`);
  process.exit(1);
}

if (files.length === 0) {
  console.error("No backend function JavaScript files were found.");
  process.exit(1);
}

let failed = false;
for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) {
    failed = true;
    console.error(`\nSYNTAX FAIL: ${file}`);
    if (result.stdout) process.stderr.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
  }
}

if (failed) {
  console.error(`\nJavaScript syntax check failed for one or more files (${files.length} scanned).`);
  process.exit(1);
}
console.log(`JavaScript syntax: PASS (${files.length} files checked).`);
