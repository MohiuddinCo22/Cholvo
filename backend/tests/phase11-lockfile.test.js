import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { checkLockfile } from "../scripts/verify-lockfiles.mjs";

// NOTE: the lockfiles below are SYNTHETIC fixtures that exist only inside temp directories to test the checker. They are not shipped.
const mk = (pkg, lock) => { const d = mkdtempSync(join(tmpdir(), "lf-")); writeFileSync(join(d, "package.json"), JSON.stringify(pkg)); if (lock) writeFileSync(join(d, "package-lock.json"), JSON.stringify(lock)); return d; };
const pkg = { name: "x", dependencies: { jose: "^6.1.0" }, devDependencies: { vitest: "^1.0.0" } };
const entry = { version: "1.0.0", resolved: "https://registry.npmjs.org/x/-/x-1.0.0.tgz", integrity: "sha512-AAAA" };
const lock = { lockfileVersion: 3, packages: { "": { dependencies: { jose: "^6.1.0" }, devDependencies: { vitest: "^1.0.0" } }, "node_modules/jose": entry, "node_modules/vitest": entry } };

test("lockfile check: consistent lockfile passes", () => assert.deepEqual(checkLockfile(mk(pkg, lock)), []));
test("lockfile check: missing lockfile fails with instructions", () => assert.match(checkLockfile(mk(pkg, null))[0], /package-lock\.json is missing/));
test("lockfile check: out-of-date range, extra dep, missing integrity, old version are all reported", () => {
  const stale = structuredClone(lock); stale.packages[""].dependencies.jose = "^5.0.0"; stale.packages[""].dependencies.extra = "1"; delete stale.packages["node_modules/vitest"].integrity; stale.lockfileVersion = 1;
  const text = checkLockfile(mk(pkg, stale)).join("\n");
  for (const re of [/jose is "\^6\.1\.0" in package\.json but "\^5\.0\.0"/, /extra is in the lockfile but not in package\.json/, /lacks resolved\/integrity/, /too old/]) assert.match(text, re);
});
test("lockfile check: garbage JSON is reported, not thrown", () => { const d = mk(pkg, lock); writeFileSync(join(d, "package-lock.json"), "{nope"); assert.match(checkLockfile(d)[0], /unreadable JSON/); });
test("lockfile check CLI: in this package it currently FAILS because no lockfile could be generated offline (documented blocker)", () => {
  const r = spawnSync("node", [new URL("../scripts/verify-lockfiles.mjs", import.meta.url).pathname], { encoding: "utf8" });
  const hasRealLock = r.status === 0;
  if (hasRealLock) assert.match(r.stdout, /consistent/); else { assert.equal(r.status, 1); assert.match(r.stderr, /LOCKFILE CHECK FAILED/); }
});
