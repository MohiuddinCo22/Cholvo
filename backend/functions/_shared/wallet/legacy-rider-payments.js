import { buildWalletLedgerEntry } from "./ledger.js";

/**
 * Build a SAFE, non-writing migration plan for one approved legacy rider payment.
 *
 * Legacy amount is stored in BDT major units (e.g. 120 = ৳120).
 * Wallet ledger amounts are integer poisha (e.g. 12000).
 * A rider payment is a positive ledger delta only to the extent it settles a
 * reconciled negative rider balance. Unknown balances and overpayments require
 * manual review; this function never guesses an opening balance.
 */
export function planLegacyRiderPaymentMigration({
  paymentId,
  payment,
  riderUid,
  reconciledOutstandingMinor,
  actorUid = "system:legacy-migration"
}) {
  if (typeof paymentId !== "string" || !paymentId.trim()) {
    throw new TypeError("paymentId is required.");
  }
  if (!payment || typeof payment !== "object" || Array.isArray(payment)) {
    throw new TypeError("payment must be an object.");
  }
  if (typeof riderUid !== "string" || !riderUid.trim()) {
    throw new TypeError("riderUid is required.");
  }

  if (String(payment.status || "").toLowerCase() !== "approved") {
    return { outcome: "skip", reason: "payment_not_approved", paymentId };
  }

  const amount = payment.amount;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 ||
      Math.round(amount * 100) !== amount * 100) {
    return { outcome: "review_required", reason: "invalid_legacy_amount", paymentId };
  }
  const paymentMinor = Math.round(amount * 100);
  if (!Number.isSafeInteger(paymentMinor) || paymentMinor <= 0) {
    return { outcome: "review_required", reason: "legacy_amount_out_of_range", paymentId };
  }

  if (!Number.isSafeInteger(reconciledOutstandingMinor) || reconciledOutstandingMinor >= 0) {
    return {
      outcome: "review_required",
      reason: "reconciled_negative_opening_balance_required",
      paymentId,
      paymentMinor
    };
  }

  const outstandingMinor = Math.abs(reconciledOutstandingMinor);
  const appliedMinor = Math.min(paymentMinor, outstandingMinor);
  const unappliedMinor = paymentMinor - appliedMinor;
  const createdAt = payment.createdAt instanceof Date
    ? payment.createdAt.toISOString()
    : typeof payment.createdAt === "string" && Number.isFinite(Date.parse(payment.createdAt))
      ? new Date(payment.createdAt).toISOString()
      : null;

  if (!createdAt) {
    return { outcome: "review_required", reason: "invalid_legacy_created_at", paymentId, paymentMinor };
  }

  const entry = buildWalletLedgerEntry({
    riderUid,
    amountMinor: appliedMinor,
    entryType: "legacy_rider_payment",
    referenceType: "riderpayments",
    referenceId: paymentId,
    idempotencyKey: `legacy-rider-payment:${paymentId}`,
    actorUid,
    createdAt,
    metadata: {
      legacyCollection: "riderpayments",
      legacyPaymentId: paymentId,
      legacyMethod: typeof payment.method === "string" ? payment.method : null,
      legacyReference: typeof payment.ref === "string" ? payment.ref : null,
      legacyStatus: "approved",
      legacyAmountBdt: amount,
      unappliedMinor
    }
  });

  return {
    outcome: unappliedMinor > 0 ? "partial_review" : "ready",
    paymentId,
    paymentMinor,
    appliedMinor,
    unappliedMinor,
    idempotencyKey: entry.idempotencyKey,
    entry
  };
}
