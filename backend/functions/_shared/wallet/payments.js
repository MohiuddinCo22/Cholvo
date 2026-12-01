import { FirestoreRestClient } from "../firestore/client.js";
import { runTransaction } from "../firestore/transaction.js";
import { httpError, requireObject, requireString } from "../phase7/validation.js";

const ADMIN_ROLES = new Set(["admin", "super_admin"]);
const MAX_AMOUNT_MINOR = 100000000; // ৳1,000,000 per manual receipt

function requireAdmin(user) {
  if (!user?.uid) throw httpError(401, "UNAUTHENTICATED", "Authentication required.");
  if (!ADMIN_ROLES.has(user.role)) throw httpError(403, "ADMIN_ONLY", "Admin permission is required.");
}

function parseAmountMinor(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || Math.round(value * 100) !== value * 100) {
    throw httpError(400, "INVALID_AMOUNT", "amountBdt must be a positive amount with at most two decimal places.");
  }
  const minor = Math.round(value * 100);
  if (!Number.isSafeInteger(minor) || minor > MAX_AMOUNT_MINOR) throw httpError(400, "INVALID_AMOUNT", "The payment amount is outside the allowed range.");
  return minor;
}

async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function clientFor(env, options) {
  return options.client || new FirestoreRestClient(env, options);
}

/** Rider submits a manual bKash receipt. This creates a pending request only; it never changes the wallet. */
export async function submitRiderWalletPayment(env, user, body, options = {}) {
  if (!user?.uid) throw httpError(401, "UNAUTHENTICATED", "Authentication required.");
  requireObject(body);
  for (const key of Object.keys(body)) if (!["amountBdt", "transactionId", "senderNumber"].includes(key)) {
    throw httpError(400, "FIELD_NOT_ALLOWED", `${key} cannot be supplied.`);
  }
  const amountMinor = parseAmountMinor(body.amountBdt);
  const transactionId = requireString(body.transactionId, "transactionId", { min: 5, max: 80, pattern: /^[A-Za-z0-9_-]+$/ });
  const senderNumber = body.senderNumber == null ? null : requireString(body.senderNumber, "senderNumber", { min: 8, max: 20, pattern: /^[+0-9 -]+$/ });
  const client = clientFor(env, options);
  const paymentId = crypto.randomUUID();
  const referenceHash = await sha256(`bkash:${transactionId.toUpperCase()}`);
  const now = new Date().toISOString();
  const run = options.runTransaction || runTransaction;

  return run(env, async tx => {
    const rider = await tx.get(`riders/${user.uid}`);
    if (!rider || rider.archived === true || rider.active === false) throw httpError(403, "RIDER_NOT_ELIGIBLE", "An active registered rider profile is required.");
    const refPath = `riderWalletPaymentRefs/${referenceHash}`;
    const existingRef = await tx.get(refPath);
    if (existingRef) throw httpError(409, "TRANSACTION_ID_ALREADY_USED", "This bKash Transaction ID has already been submitted.");
    tx.create(refPath, { paymentId, riderUid: user.uid, provider: "bkash", createdAt: now });
    tx.create(`riderWalletPayments/${paymentId}`, {
      paymentId, riderUid: user.uid, amountMinor, currencyCode: "BDT",
      provider: "bkash_manual", transactionId, transactionIdHash: referenceHash,
      senderNumber, status: "pending", submittedAt: now, reviewedAt: null,
      reviewedBy: null, ledgerEntryId: null, schemaVersion: 1
    });
    return { ok: true, payment: { paymentId, amountMinor, currencyCode: "BDT", provider: "bkash_manual", status: "pending", submittedAt: now } };
  }, { ...options, client });
}

/** Admin queue: pending manual receipts only. */
export async function listPendingRiderWalletPayments(env, user, options = {}) {
  requireAdmin(user);
  const client = clientFor(env, options);
  const payments = await client.list("riderWalletPayments", {
    filters: [{ field: "status", op: "EQUAL", value: "pending" }],
    pageSize: 100,
    orderBy: { field: "submittedAt", direction: "ASCENDING" }
  });
  const rows = await Promise.all(payments.map(async payment => {
    const rider = await client.get(`riders/${payment.riderUid}`);
    return {
      paymentId: payment.paymentId || payment.id,
      riderUid: payment.riderUid,
      riderName: rider?.name || rider?.displayName || "Unknown rider",
      riderPhone: rider?.phone || "",
      amountMinor: payment.amountMinor,
      currencyCode: payment.currencyCode || "BDT",
      provider: payment.provider,
      transactionId: payment.transactionId,
      senderNumber: payment.senderNumber || null,
      status: payment.status,
      submittedAt: payment.submittedAt
    };
  }));
  return { ok: true, payments: rows, count: rows.length };
}

/** Atomic review: one-time status transition + wallet projection + immutable ledger entry. */
export async function reviewRiderWalletPayment(env, user, paymentIdInput, body, options = {}) {
  requireAdmin(user);
  const paymentId = requireString(paymentIdInput, "paymentId", { min: 8, max: 128, pattern: /^[A-Za-z0-9_-]+$/ });
  requireObject(body);
  for (const key of Object.keys(body)) if (key !== "action" && key !== "reason") throw httpError(400, "FIELD_NOT_ALLOWED", `${key} cannot be supplied.`);
  const action = requireString(body.action, "action", { max: 16 });
  if (!["approve", "reject"].includes(action)) throw httpError(400, "INVALID_ACTION", "action must be approve or reject.");
  const reason = body.reason == null ? null : requireString(body.reason, "reason", { min: 3, max: 240 });
  if (action === "reject" && !reason) throw httpError(400, "REJECTION_REASON_REQUIRED", "A rejection reason is required.");
  const run = options.runTransaction || runTransaction;
  const now = new Date().toISOString();

  return run(env, async tx => {
    const path = `riderWalletPayments/${paymentId}`;
    const payment = await tx.get(path);
    if (!payment) throw httpError(404, "PAYMENT_NOT_FOUND", "Payment request was not found.");
    if (payment.status !== "pending") throw httpError(409, "PAYMENT_ALREADY_REVIEWED", "This payment request has already been reviewed.");
    const riderPath = `riders/${payment.riderUid}`;
    const rider = await tx.get(riderPath);
    if (!rider) throw httpError(409, "RIDER_NOT_FOUND", "The rider profile no longer exists.");

    if (action === "reject") {
      tx.patch(path, { status: "rejected", reviewedAt: now, reviewedBy: user.uid, rejectionReason: reason });
      return { ok: true, paymentId, status: "rejected", walletUpdated: false };
    }

    const amountMinor = payment.amountMinor;
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 || amountMinor > MAX_AMOUNT_MINOR) throw httpError(409, "PAYMENT_AMOUNT_INVALID", "The stored payment amount is invalid.");
    const walletPath = `riderWallets/${payment.riderUid}`;
    const wallet = await tx.get(walletPath);
    const currentBalance = wallet?.balanceMinor ?? 0;
    const ledgerVersion = wallet?.ledgerVersion ?? 0;
    if (!Number.isSafeInteger(currentBalance) || !Number.isSafeInteger(ledgerVersion) || ledgerVersion < 0) throw httpError(409, "WALLET_PROJECTION_INVALID", "The rider wallet requires reconciliation.");
    const nextBalance = currentBalance + amountMinor;
    if (!Number.isSafeInteger(nextBalance)) throw httpError(409, "WALLET_BALANCE_OVERFLOW", "The wallet balance is outside the supported range.");
    const entryId = `payment_${paymentId}`;
    const entryPath = `${walletPath}/entries/${entryId}`;
    const existingEntry = await tx.get(entryPath);
    if (existingEntry) throw httpError(409, "LEDGER_ENTRY_ALREADY_EXISTS", "A ledger entry already exists for this payment.");
    const entry = {
      schemaVersion: 1, riderUid: payment.riderUid, amountMinor,
      currencyCode: "BDT", entryType: "rider_company_payment",
      referenceType: "riderWalletPayments", referenceId: paymentId,
      idempotencyKey: `rider-wallet-payment:${paymentId}`,
      actorUid: user.uid, status: "posted",
      description: "Rider bKash payment verified by admin",
      metadata: { provider: payment.provider, transactionId: payment.transactionId },
      createdAt: now
    };
    tx.create(entryPath, entry);
    const walletPatch = {
      riderUid: payment.riderUid, currencyCode: "BDT",
      balanceMinor: nextBalance,
      withdrawableMinor: Math.max(0, nextBalance),
      ledgerVersion: ledgerVersion + 1, updatedAt: now
    };
    if (wallet) tx.patch(walletPath, walletPatch);
    else tx.create(walletPath, walletPatch);
    tx.patch(path, { status: "approved", reviewedAt: now, reviewedBy: user.uid, ledgerEntryId: entryId, rejectionReason: null });
    return { ok: true, paymentId, status: "approved", walletUpdated: true, amountMinor, balanceMinor: nextBalance, ledgerEntryId: entryId };
  }, options);
}
