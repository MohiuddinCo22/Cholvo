import { readFileSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import process from "node:process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const jsonFiles = [
  "package.json",
  "rules-tests/package.json",
  "rules-tests/firebase.json",
  "firestore/firestore.indexes.phase10.json"
];

let failed = false;
for (const relativePath of jsonFiles) {
  const file = join(root, relativePath);
  try {
    JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    failed = true;
    console.error(`JSON FAIL: ${relativePath} — ${error.message}`);
  }
}
if (!failed) console.log("JSON files: PASS");

const adminScript = join(root, "scripts/set-admin-role.mjs");
const syntax = spawnSync(process.execPath, ["--check", adminScript], { encoding: "utf8" });
if (syntax.status !== 0) {
  failed = true;
  console.error("JavaScript syntax FAIL: scripts/set-admin-role.mjs");
  if (syntax.stdout) process.stderr.write(syntax.stdout);
  if (syntax.stderr) process.stderr.write(syntax.stderr);
} else {
  console.log("Admin role script syntax: PASS");
}

if (failed) process.exit(1);
console.log("Backend static checks: PASS");
