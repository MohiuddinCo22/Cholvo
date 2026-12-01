// STATIC structural checks on the candidate Firestore rules. These do NOT execute rules (no emulator in this sandbox);
// they pin exactly what changed between legacy -> Phase 10 -> Phase 11 -> post-cutover so a loosening cannot slip in unreviewed.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { compareRules, parseRules } from "../scripts/compare-rules.mjs";

const rd = n => readFileSync(new URL(`../firestore/firestore.rules.${n}`, import.meta.url), "utf8");
const legacy = rd("legacy-reference"), p10 = rd("phase10"), p11 = rd("phase11"), post = rd("phase11-postcutover");
const key = r => `${r.change} ${r.path} ${r.op}`;
const SERVER_ONLY = ["adminAuditLogs/{logId}", "deliveries/{deliveryId}", "dispatchJobs/{deliveryId}", "idempotencyRecords/{recordId}", "orderDeliveryLocks/{orderKey}", "orderEvents/{eventId}", "riderActiveAssignments/{riderUid}", "riderPresence/{riderUid}"];

// (1) ALWAYS runs: the comparison baseline is pinned by checksum, so it cannot silently change.
test("baseline: firestore.rules.legacy-reference matches the recorded checksum of the website's firestore.rules", () => {
  const recorded = readFileSync(new URL("../firestore/LEGACY_REFERENCE.sha256", import.meta.url), "utf8").split(/\s+/)[0];
  assert.equal(createHash("sha256").update(legacy).digest("hex"), recorded);
});
// (2) OPTIONAL: compares against the real website file. It is SKIPPED when the website source tree is not next to this package
// (for example when only this ZIP is checked out). Set CHOLVO_WEBSITE_RULES=/path/to/Cholvo-main/firestore.rules to run it.
const WEBSITE_RULES = process.env.CHOLVO_WEBSITE_RULES || "/home/claude/src/website/Cholvo-main/firestore.rules";
test("baseline: legacy reference is byte-identical to the website source firestore.rules", { skip: !existsSync(WEBSITE_RULES) && `website source not found at ${WEBSITE_RULES}; set CHOLVO_WEBSITE_RULES to run this check` }, () => {
  assert.equal(readFileSync(WEBSITE_RULES, "utf8"), legacy);
});

test("legacy -> phase11 transitional: ONLY deny-all server-only collections are added and admin() moves from e-mail to role claims", () => {
  const d = compareRules(legacy, p11);
  assert.deepEqual(d.rows.map(r => r.change), d.rows.map(() => "ADDED"));
  assert.deepEqual([...new Set(d.rows.map(r => r.path.slice(1)))].sort(), SERVER_ONLY);
  for (const r of d.rows) assert.equal(r.new, "false", key(r));
  assert.deepEqual(d.functions.map(f => `${f.change} ${f.name}`).sort(), ["ADDED role", "ADDED signedIn", "ADDED superAdmin", "CHANGED admin"]);
  const admin = d.functions.find(f => f.name === "admin"); assert.match(admin.old, /admin@cholvo\.com/); assert.match(admin.new, /role\(\) in \['super_admin', 'admin'\]/);
});

test("phase10 -> phase11 transitional: nothing but explicit deny-all additions", () => {
  const d = compareRules(p10, p11);
  assert.ok(d.rows.length > 0); assert.equal(d.functions.length, 0);
  for (const r of d.rows) { assert.equal(r.change, "ADDED"); assert.equal(r.new, "false"); }
});

test("phase11 -> post-cutover: exactly the seven reviewed restrictions, no additions, no removed deny rules", () => {
  const d = compareRules(p11, post);
  assert.deepEqual(d.rows.map(key).sort(), [
    "CHANGED /foodOrders/{id} update", "CHANGED /orders/{tn} create", "CHANGED /orders/{tn} update", "CHANGED /orders/{tn}/statusHistory/{hid} create",
    "CHANGED /riders/{id} create", "CHANGED /riders/{id} update", "CHANGED /tracking/{tn} update"]);
  assert.equal(d.functions.length, 0);
  const by = (path, op) => d.rows.find(r => r.path === path && r.op === op);
  const o = by("/orders/{tn}", "create"); assert.match(o.new, /merchantUid == null/); assert.doesNotMatch(o.new, /approvedMerchant\(\)/); assert.match(o.old, /approvedMerchant\(\)/);
  const ou = by("/orders/{tn}", "update"); assert.doesNotMatch(ou.new, /riderMayAdvance/); assert.match(ou.old, /riderMayAdvance/); assert.match(ou.new, /merchantMayCancel/); assert.match(ou.new, /admin\(\) && riderOk/);
  const t = by("/tracking/{tn}", "update"); assert.doesNotMatch(t.new, /riderOwns/); assert.match(t.old, /riderOwns/); assert.match(t.new, /merchantMayCancel/);
  assert.equal(by("/orders/{tn}/statusHistory/{hid}", "create").new, "admin()");
  const rc = by("/riders/{id}", "create"); assert.doesNotMatch(rc.new, /admin\(\)/); assert.match(rc.new, /riderSignup/);
  const ru = by("/riders/{id}", "update");
  assert.match(ru.new, /hasOnly\(\['fcmToken'\]\)/); assert.doesNotMatch(ru.new, /'lat'|'lng'|hasOnly\(\['isOnline'/);
  for (const f of ["approvalStatus", "status", "verification", "riderCode", "schemaVersion"]) assert.match(ru.new, new RegExp(`hasAny\\(\\[[^\\]]*'${f}'`), `admin client write of ${f} must be blocked`);
  const fo = by("/foodOrders/{id}", "update"); assert.doesNotMatch(fo.new, /approvedMerchant\(\)/); assert.match(fo.old, /approvedMerchant\(\)/); assert.match(fo.new, /resource\.data\.customerUid == request\.auth\.uid/); assert.match(fo.new, /^admin\(\)/);
});

test("no candidate rules file adds a single `if true` or loosens public reads relative to legacy", () => {
  const trues = t => (t.replace(/\/\/.*$/gm, "").match(/allow[^;]*:\s*if\s+true\s*;/g) || []).length;
  assert.equal(trues(p11), trues(legacy)); assert.equal(trues(post), trues(legacy));
  for (const [n, t] of [["phase11", p11], ["postcutover", post]]) { const open = parseRules(t); const old = parseRules(legacy); for (const [path, ops] of Object.entries(open.matches)) for (const [op, cond] of Object.entries(ops)) if (cond === "true") assert.equal(old.matches[path]?.[op], "true", `${n}: ${path} ${op} became public`); }
});

test("rules files are brace-balanced and keep the version/service header", () => {
  for (const t of [p11, post]) { const c = t.replace(/\/\/.*$/gm, ""); assert.equal((c.match(/\{/g) || []).length, (c.match(/\}/g) || []).length); assert.match(c, /rules_version = '2';/); assert.match(c, /service cloud\.firestore/); }
});
