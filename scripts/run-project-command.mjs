import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import process from "node:process";

const command = process.argv[2];
const plans = {
  install: ["backend", "customer-app", "merchant-app", "rider-app"],
  test: ["backend", "merchant-app", "rider-app"],
  check: ["backend"],
  build: ["backend", "customer-app", "merchant-app", "rider-app"],
  "test:emulator": ["backend"]
};

if (!Object.hasOwn(plans, command)) {
  console.error("Usage: node scripts/run-project-command.mjs <install|test|check|build|test:emulator>");
  process.exit(2);
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
let ran = 0;
let failed = false;

for (const project of plans[command]) {
  const projectDir = resolve(root, project);
  const manifestPath = resolve(projectDir, "package.json");
  if (!existsSync(manifestPath)) {
    console.error(`FAIL ${project}: package.json is missing`);
    failed = true;
    continue;
  }

  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    console.error(`FAIL ${project}: invalid package.json — ${error.message}`);
    failed = true;
    continue;
  }

  if (command !== "install" && !manifest.scripts?.[command]) {
    console.log(`SKIP ${project}: no "${command}" script is defined`);
    continue;
  }

  console.log(`\n=== ${project}: ${command === "install" ? "npm install" : `npm run ${command}`} ===`);
  ran++;
  const args = command === "install" ? ["install"] : ["run", command];
  const result = spawnSync(npmCommand, args, {
    cwd: projectDir,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: process.env
  });

  if (result.error) {
    console.error(`FAIL ${project}: ${result.error.message}`);
    failed = true;
  } else if (result.status !== 0) {
    console.error(`FAIL ${project}: command exited with code ${result.status ?? "unknown"}`);
    failed = true;
  } else {
    console.log(`PASS ${project}`);
  }
}

console.log(`\nCHOLVO ${command.toUpperCase()} SUMMARY: ${ran} project(s) executed; ${failed ? "FAIL" : "no command failures"}.`);
if (failed) process.exit(1);
