import test from "node:test";
import assert from "node:assert/strict";
import { planLegacyRiderPaymentMigration } from "../functions/_shared/wallet/legacy-rider-payments.js";

const approvedPayment = {
  amount: 120,
  status: "approved",
  method: "bkash",
  ref: "253081",
  createdAt: "2026-11-11T13:02:53.000Z"
};

test("legacy ৳120 receipt converts to 12000 poisha and settles only reconciled debt", () => {
  const plan = planLegacyRiderPaymentMigration({
    paymentId: "payment-doc-1",
    payment: approvedPayment,
    riderUid: "rider-1",
    reconciledOutstandingMinor: -12000
  });
  assert.equal(plan.outcome, "ready");
  assert.equal(plan.paymentMinor, 12000);
  assert.equal(plan.appliedMinor, 12000);
  assert.equal(plan.entry.amountMinor, 12000);
  assert.equal(plan.entry.referenceType, "riderpayments");
  assert.equal(plan.entry.referenceId, "payment-doc-1");
  assert.equal(plan.idempotencyKey, "legacy-rider-payment:payment-doc-1");
});

test("migration is deterministic and keeps the same idempotency key on repeated planning", () => {
  const input = {
    paymentId: "payment-doc-1",
    payment: approvedPayment,
    riderUid: "rider-1",
    reconciledOutstandingMinor: -12000
  };
  const first = planLegacyRiderPaymentMigration(input);
  const second = planLegacyRiderPaymentMigration(input);
  assert.equal(first.idempotencyKey, second.idempotencyKey);
  assert.deepEqual(first.entry, second.entry);
});

test("unknown opening balance is review-only and never creates a ledger entry", () => {
  const plan = planLegacyRiderPaymentMigration({
    paymentId: "payment-doc-2",
    payment: approvedPayment,
    riderUid: "rider-1",
    reconciledOutstandingMinor: null
  });
  assert.equal(plan.outcome, "review_required");
  assert.equal(plan.reason, "reconciled_negative_opening_balance_required");
  assert.equal("entry" in plan, false);
});

test("overpayment applies only the reconciled debt and flags the remainder", () => {
  const plan = planLegacyRiderPaymentMigration({
    paymentId: "payment-doc-3",
    payment: approvedPayment,
    riderUid: "rider-1",
    reconciledOutstandingMinor: -5000
  });
  assert.equal(plan.outcome, "partial_review");
  assert.equal(plan.appliedMinor, 5000);
  assert.equal(plan.unappliedMinor, 7000);
  assert.equal(plan.entry.amountMinor, 5000);
});

test("non-approved legacy payment is skipped", () => {
  const plan = planLegacyRiderPaymentMigration({
    paymentId: "payment-doc-4",
    payment: { ...approvedPayment, status: "pending" },
    riderUid: "rider-1",
    reconciledOutstandingMinor: -12000
  });
  assert.equal(plan.outcome, "skip");
  assert.equal("entry" in plan, false);
});

test("fractional BDT amounts with more than two decimals are sent for review", () => {
  const plan = planLegacyRiderPaymentMigration({
    paymentId: "payment-doc-5",
    payment: { ...approvedPayment, amount: 120.001 },
    riderUid: "rider-1",
    reconciledOutstandingMinor: -12000
  });
  assert.equal(plan.outcome, "review_required");
  assert.equal(plan.reason, "invalid_legacy_amount");
});
