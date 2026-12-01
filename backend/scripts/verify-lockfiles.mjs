#!/usr/bin/env node
// Checks that reproducible installs are possible: package-lock.json exists next to each package.json and agrees with it.
//   node scripts/verify-lockfiles.mjs            (root + rules-tests)
// It does NOT create a lockfile (that needs the npm registry): on a networked machine run `npm install --package-lock-only`
// in the root and in rules-tests, commit both files, then run this check. Exit 1 on any problem.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function checkLockfile(dir) {
  const problems = []; const pkgPath = join(dir, "package.json"); const lockPath = join(dir, "package-lock.json");
  if (!existsSync(pkgPath)) return [`${dir}: package.json missing`];
  if (!existsSync(lockPath)) return [`${dir}: package-lock.json is missing — installs are not reproducible (run \`npm install --package-lock-only\` on a networked machine and commit it)`];
  let pkg, lock; try { pkg = JSON.parse(readFileSync(pkgPath, "utf8")); lock = JSON.parse(readFileSync(lockPath, "utf8")); } catch (e) { return [`${dir}: unreadable JSON (${e.message})`]; }
  if (!(lock.lockfileVersion >= 2)) problems.push(`${dir}: lockfileVersion ${lock.lockfileVersion} is too old (need >= 2)`);
  const root = lock.packages?.[""];
  if (!root) problems.push(`${dir}: lockfile has no root package entry`);
  else for (const field of ["dependencies", "devDependencies"]) {
    const want = pkg[field] || {}, have = root[field] || {};
    for (const [name, range] of Object.entries(want)) { if (have[name] !== range) problems.push(`${dir}: ${field}.${name} is "${range}" in package.json but "${have[name] ?? "absent"}" in the lockfile (lockfile out of date)`); if (!lock.packages?.[`node_modules/${name}`]) problems.push(`${dir}: ${name} has no resolved entry in the lockfile`); }
    for (const name of Object.keys(have)) if (!(name in want)) problems.push(`${dir}: ${field}.${name} is in the lockfile but not in package.json`);
  }
  for (const [path, entry] of Object.entries(lock.packages || {})) { if (path === "" || entry.link) continue; if (!entry.resolved || !entry.integrity) problems.push(`${dir}: ${path} lacks resolved/integrity (a lockfile without integrity hashes is not trustworthy)`); }
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const problems = [root, join(root, "rules-tests")].flatMap(checkLockfile);
  if (problems.length) { for (const p of problems) console.error(`FAIL ${p}`); console.error("\nLOCKFILE CHECK FAILED"); process.exit(1); }
  console.log("Lockfiles present and consistent with package.json.");
}
