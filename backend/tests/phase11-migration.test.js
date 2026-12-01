import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { planRiderMigration } from "../functions/_shared/compat/migration-plan.js";

const deepFreeze = o => { Object.values(o).forEach(v => v && typeof v === "object" && deepFreeze(v)); return Object.freeze(o); };
const legacy = (extra = {}) => ({ name: "Secret Name", phone: "01700000001", approvalStatus: "APPROVED", active: true, isOnline: false, authUid: null, privacyAccepted: true, photo: "data:image/jpeg;base64,SECRETPHOTO", docNumber: "NID-SECRET-123", vehicleType: "Bike", ...extra });
const snapshot = () => ({ collections: { riders: {
  "uid-selfsignup-approved": legacy({ authUid: "uid-selfsignup-approved", phone: "01700000001" }),
  "uid-admin-created": legacy({ authUid: "uid-admin-created", privacyAccepted: undefined, photo: undefined, docNumber: undefined, phone: "01700000002" }),
  "uid-pending-nonid": legacy({ authUid: "uid-pending-nonid", approvalStatus: "PENDING", phone: "01700000003" }),
  "uid-blocked": legacy({ authUid: "uid-blocked", approvalStatus: "BLOCKED", phone: "01700000004" }),
  "random-nologin-doc": { name: "Phone rider", phone: "01700000005", active: true },
  "uid-canonical": { schemaVersion: 1, status: "active", online: false, approvalStatus: "APPROVED", phone: "01700000006" },
  "uid-drift": { schemaVersion: 1, status: "active", approvalStatus: "BLOCKED", phone: "01700000007" },
  "uid-dup-phone": legacy({ authUid: "uid-dup-phone", phone: "01700000001" })
} }, riderDocs: { "uid-pending-nonid": ["utility"], "uid-selfsignup-approved": ["nidFront"] } });
const NOW = new Date("2026-11-23T00:00:00Z");
const item = (plan, id) => plan.items.find(i => i.id === id);

test("planner: classifies every legacy rider shape and never reports writes", () => {
  const plan = planRiderMigration(deepFreeze(snapshot()), { now: NOW });
  assert.equal(plan.mode, "dry-run"); assert.equal(plan.writes, 0);
  assert.equal(plan.summary.total, 8); assert.equal(plan.summary.upgradeInPlace, 5); assert.equal(plan.summary.alreadyCanonical, 2); assert.equal(plan.summary.skippedNoLogin, 1); assert.equal(plan.summary.drift, 1);
  assert.equal(item(plan, "uid-selfsignup-approved").toStatus, "active");
  assert.equal(item(plan, "uid-blocked").toStatus, "suspended");
  assert.equal(item(plan, "uid-pending-nonid").toStatus, "pending_verification"); assert.ok(item(plan, "uid-pending-nonid").flags.includes("pending_but_nidFront_missing"));
  assert.equal(item(plan, "random-nologin-doc").action, "skip");
  assert.equal(item(plan, "uid-drift").action, "reconcile_required"); assert.equal(item(plan, "uid-drift").effectiveStatus, "suspended");
  assert.equal(item(plan, "uid-canonical").action, "none");
});

test("planner: default keeps unverified legacy approvals active but flags them; strict mode demotes and records originals for rollback", () => {
  const dflt = planRiderMigration(snapshot(), { now: NOW });
  assert.equal(item(dflt, "uid-admin-created").toStatus, "active"); assert.ok(item(dflt, "uid-admin-created").flags.includes("approved_without_kyc_evidence")); assert.equal(dflt.summary.grandfatheredUnverified, 1);
  assert.ok(dflt.ownerDecisionsRequired.some(t => t.includes("--strict")));
  assert.deepEqual(item(dflt, "uid-admin-created").modifyLegacyFields, {}, "default mode changes no legacy field");
  const strict = planRiderMigration(snapshot(), { strict: true, now: NOW });
  const it = item(strict, "uid-admin-created");
  assert.equal(it.toStatus, "pending_verification"); assert.equal(strict.summary.demotedByStrict, 1);
  assert.deepEqual(it.modifyLegacyFields.approvalStatus, { from: "APPROVED", to: "PENDING" });
  const rb = strict.rollback.perDocument.find(r => r.id === "uid-admin-created"); assert.equal(rb.restoreFields.approvalStatus, "APPROVED");
  assert.ok(rb.removeFields.includes("schemaVersion")); assert.ok(strict.rollback.description.includes("No document"));
});

test("planner: migration is additive — added fields never include legacy fields", () => {
  const plan = planRiderMigration(snapshot(), { now: NOW });
  for (const i of plan.items.filter(x => x.action === "upgrade_in_place")) for (const f of ["approvalStatus", "active", "isOnline", "photo", "authUid", "name", "phone"]) assert.equal(i.addFields.includes(f), false, `${i.id}:${f}`);
});

test("planner: flags duplicate phones; is deterministic; does not mutate (deep-frozen) input", () => {
  const a = planRiderMigration(deepFreeze(snapshot()), { now: NOW }); const b = planRiderMigration(snapshot(), { now: NOW });
  assert.deepEqual(a, b); assert.equal(a.summary.duplicatePhones, 1);
  assert.ok(item(a, "uid-dup-phone").flags.includes("duplicate_phone")); assert.ok(item(a, "uid-selfsignup-approved").flags.includes("duplicate_phone"));
});

test("planner: output never contains rider PII values", () => {
  const text = JSON.stringify(planRiderMigration(snapshot(), { now: NOW }));
  for (const secret of ["SECRETPHOTO", "NID-SECRET-123", "Secret Name", "01700000001", "01700000003"]) assert.equal(text.includes(secret), false, secret);
});

test("planner: rejects malformed snapshots and accepts the admin-panel backup shape", () => {
  assert.throws(() => planRiderMigration({}), /riders map/); assert.throws(() => planRiderMigration({ riders: [] }), /riders map/);
  assert.equal(planRiderMigration({ riders: { a: null } }, { now: NOW }).summary.invalid, 1);
  assert.equal(planRiderMigration({ collections: { riders: {} } }, { now: NOW }).summary.total, 0);
});

// ---------------------------------------------------------------- CLI
const CLI = new URL("../scripts/phase11-plan-rider-migration.mjs", import.meta.url).pathname;
const sha = p => createHash("sha256").update(readFileSync(p)).digest("hex");
const run = (...a) => spawnSync("node", [CLI, ...a], { encoding: "utf8" });

test("CLI: produces a plan file, leaves the input byte-identical, prints DRY RUN", () => {
  const dir = mkdtempSync(join(tmpdir(), "p11-")); const input = join(dir, "export.json"); const out = join(dir, "plan.json");
  writeFileSync(input, JSON.stringify(snapshot())); const before = sha(input);
  const r = run("--input", input, "--out", out);
  assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /DRY RUN/); assert.match(r.stdout, /DECISION NEEDED/);
  assert.equal(sha(input), before); const plan = JSON.parse(readFileSync(out, "utf8")); assert.equal(plan.writes, 0); assert.equal(plan.summary.total, 8);
});

test("CLI: refuses --apply/--execute/--commit, same in/out path, missing args and credential-bearing input", () => {
  const dir = mkdtempSync(join(tmpdir(), "p11-")); const input = join(dir, "export.json"); const out = join(dir, "plan.json");
  writeFileSync(input, JSON.stringify(snapshot()));
  for (const f of ["--apply", "--execute", "--commit"]) { const r = run("--input", input, "--out", out, f); assert.equal(r.status, 2, f); assert.match(r.stderr, /dry-run only/); }
  assert.equal(existsSync(out), false, "a refused run writes nothing");
  assert.equal(run("--input", input, "--out", input).status, 1); assert.equal(run().status, 1);
  const bad = join(dir, "creds.json"); writeFileSync(bad, JSON.stringify({ riders: {}, private_key: "-----BEGIN PRIVATE KEY-----" }));
  assert.equal(run("--input", bad, "--out", out).status, 3); assert.equal(existsSync(out), false);
});

test("static: planner and CLI import no Firebase SDK, network, process-spawn or fetch capability", () => {
  for (const p of [CLI, new URL("../functions/_shared/compat/migration-plan.js", import.meta.url).pathname]) {
    const src = readFileSync(p, "utf8").replace(/\/\/.*$/gm, "");
    const specifiers = [...src.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map(m => m[1]);
    for (const spec of specifiers) assert.equal(/firebase|googleapis|google-auth|^node:(https?|net|tls|dgram|child_process|dns)$|^(https?|net|child_process)$/.test(spec), false, `${p} imports ${spec}`);
    for (const banned of [/\bfetch\s*\(/, /\bXMLHttpRequest\b/, /\brequire\s*\(/, /\bspawn(Sync)?\s*\(/, /\bexec(Sync)?\s*\(/]) assert.equal(banned.test(src), false, `${p} matches ${banned}`);
    assert.ok(specifiers.every(s => s.startsWith("node:fs") || s.startsWith("./") || s.startsWith("../")), `${p} imports: ${specifiers}`);
  }
});
