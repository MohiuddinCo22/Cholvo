/**
 * CHOLVO rider wallet ledger primitives.
 *
 * Sign convention:
 *   positive amountMinor => company owes rider
 *   negative amountMinor => rider owes company
 *   zero => settled
 *
 * This module deliberately accepts a server-calculated netDeltaMinor. It does
 * not guess how COD, merchant cash, delivery earnings, discounts or fees combine.
 */
export function toAmountMinor(value, field = "amount") {
  if (typeof value !== "number" || !Number.isFinite(value) || !Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${field} must be a non-negative safe integer in minor currency units.`);
  }
  return value;
}

export function normalizeWalletDelta(value) {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new TypeError("netDeltaMinor must be a safe integer in minor currency units.");
  }
  return value;
}

export function calculateWalletBalance(entries = []) {
  if (!Array.isArray(entries)) throw new TypeError("Ledger entries must be an array.");
  let balanceMinor = 0;
  for (const entry of entries) {
    if (!entry || entry.status !== "posted") continue;
    balanceMinor += normalizeWalletDelta(entry.amountMinor);
    if (!Number.isSafeInteger(balanceMinor)) throw new RangeError("Wallet balance exceeds the safe integer range.");
  }
  return balanceMinor;
}

export function buildWalletLedgerEntry({
  riderUid,
  amountMinor,
  currencyCode = "BDT",
  entryType,
  referenceType,
  referenceId,
  idempotencyKey,
  actorUid,
  metadata = {},
  createdAt = new Date().toISOString()
}) {
  if (typeof riderUid !== "string" || !riderUid.trim()) throw new TypeError("riderUid is required.");
  if (typeof actorUid !== "string" || !actorUid.trim()) throw new TypeError("actorUid is required.");
  if (typeof entryType !== "string" || !entryType.trim()) throw new TypeError("entryType is required.");
  if (typeof referenceType !== "string" || !referenceType.trim()) throw new TypeError("referenceType is required.");
  if (typeof referenceId !== "string" || !referenceId.trim()) throw new TypeError("referenceId is required.");
  if (typeof idempotencyKey !== "string" || idempotencyKey.length < 8 || idempotencyKey.length > 200) {
    throw new TypeError("A valid idempotencyKey is required.");
  }
  if (typeof currencyCode !== "string" || !/^[A-Z]{3}$/.test(currencyCode)) throw new TypeError("currencyCode must be a three-letter uppercase code.");
  if (typeof createdAt !== "string" || !Number.isFinite(Date.parse(createdAt))) throw new TypeError("createdAt must be a valid ISO date string.");
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) throw new TypeError("metadata must be an object.");

  return Object.freeze({
    schemaVersion: 1,
    riderUid,
    amountMinor: normalizeWalletDelta(amountMinor),
    currencyCode,
    entryType,
    referenceType,
    referenceId,
    idempotencyKey,
    actorUid,
    status: "posted",
    metadata: structuredClone(metadata),
    createdAt
  });
}
