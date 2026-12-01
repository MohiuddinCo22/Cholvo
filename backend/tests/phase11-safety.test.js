import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assessTarget, resolveProject, DEFAULT_PRODUCTION_IDS } from "../scripts/assert-safe-firebase-target.mjs";

test("guard: production id is refused even if 'verified'", () => {
  assert.equal(assessTarget({ projectId: "chovo-35252", verified: "chovo-35252" }).code, "PRODUCTION_PROJECT");
  assert.ok(DEFAULT_PRODUCTION_IDS.includes("chovo-35252"));
});
test("guard: cholvo-staging is NOT assumed safe; only an explicit matching declaration passes", () => {
  assert.equal(assessTarget({ projectId: "cholvo-staging" }).code, "NOT_VERIFIED");
  assert.equal(assessTarget({ projectId: "cholvo-staging", verified: "other-project" }).code, "NOT_VERIFIED");
  assert.equal(assessTarget({ projectId: "cholvo-staging", verified: "cholvo-staging" }).ok, true);
  assert.equal(assessTarget({ projectId: "" }).code, "NO_PROJECT");
  assert.equal(assessTarget({ projectId: "x-prod", productionIds: ["x-prod"], verified: "x-prod" }).code, "PRODUCTION_PROJECT");
});
test("guard: project resolution order is --project, FIREBASE_PROJECT_ID, then .firebaserc alias", () => {
  const rc = JSON.stringify({ projects: { default: "rc-default", staging: "rc-staging" } });
  assert.equal(resolveProject({ args: ["--project", "a"], rcText: rc, env: { FIREBASE_PROJECT_ID: "b" } }), "a");
  assert.equal(resolveProject({ rcText: rc, env: { FIREBASE_PROJECT_ID: "b" } }), "b");
  assert.equal(resolveProject({ rcText: rc }), "rc-default"); assert.equal(resolveProject({ rcText: rc, args: ["--alias", "staging"] }), "rc-staging");
  assert.equal(resolveProject({ rcText: "not json" }), undefined);
});
test("guard CLI: exit codes, and it never needs network or the firebase CLI", () => {
  const cli = new URL("../scripts/assert-safe-firebase-target.mjs", import.meta.url).pathname; const dir = mkdtempSync(join(tmpdir(), "p11-")); const rc = join(dir, ".firebaserc");
  writeFileSync(rc, JSON.stringify({ projects: { default: "cholvo-staging" } }));
  const run = env => spawnSync("node", [cli, "--rc", rc], { encoding: "utf8", env: { PATH: process.env.PATH, ...env } });
  assert.equal(run({}).status, 2); assert.match(run({}).stderr, /not been verified/);
  assert.equal(run({ CHOLVO_VERIFIED_NON_PRODUCTION_PROJECT: "cholvo-staging" }).status, 0);
  assert.equal(run({ FIREBASE_PROJECT_ID: "chovo-35252", CHOLVO_VERIFIED_NON_PRODUCTION_PROJECT: "chovo-35252" }).status, 2);
  assert.equal(run({ CHOLVO_PRODUCTION_PROJECT_IDS: "cholvo-staging", CHOLVO_VERIFIED_NON_PRODUCTION_PROJECT: "cholvo-staging" }).status, 2);
});
