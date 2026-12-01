// Phase 11 — PURE rider migration planner. No I/O, no Firebase, no network: it takes an already-exported snapshot and returns a plan.
// It never mutates its input. There is intentionally no "apply" counterpart in this package.
import { canonicalRiderUpgradePatch, legacyApprovalEvidence, legacyRiderMirror, normalizeRider } from "./legacy-schema.js";

const SENSITIVE = new Set(["photo", "docNumber", "nomineeNid", "nomineePhone", "nomineeName", "dob", "presentAddress", "permanentAddress", "licenseNo", "email", "phone", "name", "firstName", "lastName"]);

export function planRiderMigration(snapshot, { strict = false, now = new Date(0) } = {}) {
  const riders = snapshot?.collections?.riders ?? snapshot?.riders;
  if (!riders || typeof riders !== "object" || Array.isArray(riders)) throw new TypeError("Snapshot must contain a riders map keyed by document id.");
  const docs = snapshot?.collections?.["riders/docs"] ?? snapshot?.riderDocs ?? {};
  const entries = Object.entries(riders).sort(([a], [b]) => a.localeCompare(b));
  const items = []; const phones = new Map();
  const summary = { total: entries.length, upgradeInPlace: 0, alreadyCanonical: 0, skippedNoLogin: 0, grandfatheredUnverified: 0, demotedByStrict: 0, drift: 0, duplicatePhones: 0, invalid: 0 };
  const byStatus = {}; const byEvidence = {};

  for (const [id, doc] of entries) {
    if (!doc || typeof doc !== "object") { summary.invalid++; items.push({ id, action: "skip", reason: "not_an_object" }); continue; }
    if (typeof doc.phone === "string" && doc.phone) phones.set(doc.phone, [...(phones.get(doc.phone) || []), id]);
    const view = normalizeRider(doc, id);
    if (view.source === "canonical") {
      summary.alreadyCanonical++;
      if (view.drift) { summary.drift++; items.push({ id, action: "reconcile_required", reason: view.drift, effectiveStatus: view.status }); } else items.push({ id, action: "none", reason: "already_canonical" });
      continue;
    }
    if (!view.hasLogin) { summary.skippedNoLogin++; items.push({ id, action: "skip", reason: "no_app_login (document id is not a Firebase uid; cannot be dispatched through the API)" }); continue; }
    const evidence = legacyApprovalEvidence(doc);
    byEvidence[evidence] = (byEvidence[evidence] || 0) + 1;
    const hasNidDoc = Array.isArray(docs[id]) ? docs[id].includes("nidFront") : null; // null = unknown (subcollection not exported)
    let targetStatus = view.status; const flags = [];
    if (view.status === "active" && evidence !== "legacy_self_signup") {
      flags.push("approved_without_kyc_evidence");
      summary.grandfatheredUnverified++;
      if (strict) { targetStatus = "pending_verification"; summary.demotedByStrict++; flags.push("demoted_by_strict_mode"); }
    }
    if (view.status === "pending_verification" && evidence === "legacy_self_signup" && hasNidDoc === false) flags.push("pending_but_nidFront_missing");
    const patch = canonicalRiderUpgradePatch(doc, id, now);
    patch.status = targetStatus; patch.online = targetStatus === "active" ? patch.online : false;
    if (targetStatus !== view.status) patch.verification = { ...patch.verification, status: "not_submitted", reviewedAt: null };
    const mirror = legacyRiderMirror({ status: targetStatus, online: patch.online });
    const changesLegacy = ["approvalStatus", "active", "isOnline"].filter(k => doc[k] !== mirror[k] && !(doc[k] === undefined && k === "active" && mirror[k] === true));
    summary.upgradeInPlace++; byStatus[targetStatus] = (byStatus[targetStatus] || 0) + 1;
    items.push({
      id, action: "upgrade_in_place", fromLegacyApproval: doc.approvalStatus || "PENDING", toStatus: targetStatus, evidence, flags,
      addFields: Object.keys(patch).filter(k => !(k in doc)).sort(),
      // legacy fields that would CHANGE value (only ever non-empty in strict mode); originals are kept for rollback
      modifyLegacyFields: Object.fromEntries(changesLegacy.map(k => [k, { from: doc[k] ?? null, to: mirror[k] }]))
    });
  }
  for (const [phone, ids] of phones) if (ids.length > 1) { summary.duplicatePhones++; for (const row of items.filter(i => ids.includes(i.id))) (row.flags ||= []).push("duplicate_phone"); }

  const rollback = {
    description: "Migration only ADDS fields (and, in strict mode, changes the three legacy mirror fields listed). To roll back: delete the listed added fields and restore the listed originals. No document, collection or subcollection is deleted.",
    perDocument: items.filter(i => i.action === "upgrade_in_place").map(i => ({ id: i.id, removeFields: i.addFields, restoreFields: Object.fromEntries(Object.entries(i.modifyLegacyFields).map(([k, v]) => [k, v.from])) }))
  };
  const plan = { mode: "dry-run", writes: 0, strict, generatedAt: now.toISOString(), summary, byTargetStatus: byStatus, byEvidence, items, rollback,
    ownerDecisionsRequired: [
      summary.grandfatheredUnverified ? `${summary.grandfatheredUnverified} approved rider(s) have no self-sign-up KYC evidence (created by the old create-rider.js or by hand). Default: keep them active and flagged "legacy_unverified". Re-run with --strict to demote them to pending_verification instead.` : null,
      summary.drift ? `${summary.drift} canonical rider(s) have a legacy mirror that disagrees with status; fail-closed state is in force until reconciled.` : null,
      summary.duplicatePhones ? `${summary.duplicatePhones} phone number(s) appear on more than one rider document.` : null
    ].filter(Boolean) };
  assertNoSensitiveValues(plan);
  return plan;
}

/** Defence in depth: the plan may name FIELDS but must never contain rider PII values (photo, NID, phone, address ...). */
function assertNoSensitiveValues(plan) {
  const walk = (value, path) => {
    if (Array.isArray(value)) return value.forEach((v, i) => walk(v, `${path}[${i}]`));
    if (value && typeof value === "object") return Object.entries(value).forEach(([k, v]) => { if (SENSITIVE.has(k) && typeof v === "string" && v.length > 0 && !path.includes("addFields")) throw new Error(`Plan would leak sensitive field ${path}.${k}`); walk(v, `${path}.${k}`); });
  };
  walk(plan, "plan");
}
