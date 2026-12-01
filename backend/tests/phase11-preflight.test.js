import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseJavaMajor, parseNodeMajor, cacheDir, runChecks } from "../rules-tests/preflight.mjs";

const free = async () => true;
const base = { nodeVersion: "v22.20.0", javaText: 'openjdk version "21.0.4" 2024-07-16', portProbe: free };
const byId = (rs, id) => rs.find(r => r.id === id);

test("preflight: version parsers", () => {
  assert.equal(parseJavaMajor('openjdk version "21.0.4"'), 21); assert.equal(parseJavaMajor('java version "1.8.0_392"'), 8); assert.equal(parseJavaMajor('openjdk version "17"'), 17); assert.equal(parseJavaMajor("garbage"), null); assert.equal(parseJavaMajor(null), null);
  assert.equal(parseNodeMajor("v22.20.0"), 22); assert.equal(cacheDir({ XDG_CACHE_HOME: "/x" }, "/h"), "/x/firebase/emulators"); assert.equal(cacheDir({}, "/h"), "/h/.cache/firebase/emulators");
});

test("preflight: no node_modules -> FAIL telling you to run npm ci (and the run is reported as NOT run)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pf-")); const rs = await runChecks({ ...base, dir, env: { XDG_CACHE_HOME: dir } });
  assert.equal(byId(rs, "deps").status, "FAIL"); assert.match(byId(rs, "deps").fix, /npm ci/); assert.equal(byId(rs, "lockfile").status, "WARN");
});

test("preflight: a firebase binary without the executable bit is reported as the 'permission denied' cause", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pf-")); mkdirSync(join(dir, "node_modules/.bin"), { recursive: true }); const bin = join(dir, "node_modules/.bin/firebase");
  writeFileSync(bin, "#!/bin/sh\n"); chmodSync(bin, 0o644);
  const bad = byId(await runChecks({ ...base, dir, env: { XDG_CACHE_HOME: dir } }), "firebase-cli"); assert.equal(bad.status, "FAIL"); assert.match(bad.message, /NOT executable/); assert.match(bad.fix, /npm ci/);
  chmodSync(bin, 0o755); assert.equal(byId(await runChecks({ ...base, dir, env: { XDG_CACHE_HOME: dir } }), "firebase-cli").status, "PASS");
});

test("preflight: java missing -> FAIL, java 17 -> WARN, java 21 -> PASS; busy port -> FAIL; missing rules file -> FAIL", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pf-")); const env = { XDG_CACHE_HOME: dir };
  assert.equal(byId(await runChecks({ ...base, dir, env, javaText: "" }), "java").status, "FAIL");
  assert.equal(byId(await runChecks({ ...base, dir, env, javaText: 'openjdk version "17.0.1"' }), "java").status, "WARN");
  assert.equal(byId(await runChecks({ ...base, dir, env }), "java").status, "PASS");
  const busy = await runChecks({ ...base, dir, env, portProbe: async p => p !== 8080 }); assert.equal(byId(busy, "port:8080").status, "FAIL"); assert.equal(byId(busy, "port:9199").status, "PASS");
  assert.ok(busy.some(r => r.id.startsWith("file:") && r.status === "FAIL"), "files are resolved relative to the given dir, so a temp dir has none of them");
  assert.equal(byId(await runChecks({ ...base, dir, env, nodeVersion: "v18.0.0" }), "node").status, "FAIL");
});

test("preflight: the real package layout has all rules files and a firebase.json that targets the Phase 11 rules", async () => {
  const rs = await runChecks({ ...base, env: { XDG_CACHE_HOME: tmpdir() } });
  for (const id of ["file:../firestore/firestore.rules.phase11", "file:../firestore/firestore.rules.phase11-postcutover", "file:../storage.rules", "firebase.json"]) assert.equal(byId(rs, id).status, "PASS", id);
  assert.match(byId(rs, "firebase.json").message, /firestore\.rules\.phase11/);
});
