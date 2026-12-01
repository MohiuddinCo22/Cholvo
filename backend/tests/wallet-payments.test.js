import test from "node:test";
import assert from "node:assert/strict";
import {
  submitRiderWalletPayment,
  listPendingRiderWalletPayments,
  reviewRiderWalletPayment
} from "../functions/_shared/wallet/payments.js";
import { FakeFirestore, opts } from "./helpers/fake-firestore.js";

const rider = { uid: "rider-123456", role: "rider" };
const admin = { uid: "admin-123456", role: "admin" };

test("rider bKash submission creates pending request without changing wallet", async () => {
  const db = new FakeFirestore().seed("riders/rider-123456", { name: "Test Rider" });
  const result = await submitRiderWalletPayment({}, rider, {
    amountBdt: 120,
    transactionId: "ABC123456",
    senderNumber: "01700000000"
  }, opts(db));
  assert.equal(result.payment.status, "pending");
  assert.equal(result.payment.amountMinor, 12000);
  assert.equal(db.plain("riderWallets/rider-123456"), null);
  assert.equal(db.list_("riderWalletPayments").length, 1);
  assert.equal(db.list_("riderWalletPaymentRefs").length, 1);
});

test("same bKash transaction ID cannot be submitted twice, including different letter case", async () => {
  const db = new FakeFirestore().seed("riders/rider-123456", {});
  await submitRiderWalletPayment({}, rider, { amountBdt: 120, transactionId: "ABC123456" }, opts(db));
  await assert.rejects(
    submitRiderWalletPayment({}, rider, { amountBdt: 120, transactionId: "abc123456" }, opts(db)),
    error => error.code === "TRANSACTION_ID_ALREADY_USED"
  );
  assert.equal(db.list_("riderWalletPayments").length, 1);
});

test("admin approval atomically posts ledger and increments wallet exactly once", async () => {
  const db = new FakeFirestore()
    .seed("riders/rider-123456", { name: "Test Rider" })
    .seed("riderWallets/rider-123456", { balanceMinor: -20000, withdrawableMinor: 0, ledgerVersion: 4, currencyCode: "BDT", keepMe: true });
  const submitted = await submitRiderWalletPayment({}, rider, { amountBdt: 120, transactionId: "ABC123456" }, opts(db));
  const result = await reviewRiderWalletPayment({}, admin, submitted.payment.paymentId, { action: "approve" }, opts(db));
  assert.equal(result.status, "approved");
  assert.equal(result.balanceMinor, -8000);
  const wallet = db.plain("riderWallets/rider-123456");
  assert.equal(wallet.balanceMinor, -8000);
  assert.equal(wallet.withdrawableMinor, 0);
  assert.equal(wallet.ledgerVersion, 5);
  assert.equal(wallet.keepMe, true);
  const entries = db.list_("riderWallets/rider-123456/entries");
  assert.equal(entries.length, 1);
  const ledgerEntry = db.plain(`riderWallets/rider-123456/entries/payment_${submitted.payment.paymentId}`);
  assert.equal(ledgerEntry.amountMinor, 12000);
  await assert.rejects(
    reviewRiderWalletPayment({}, admin, submitted.payment.paymentId, { action: "approve" }, opts(db)),
    error => error.code === "PAYMENT_ALREADY_REVIEWED"
  );
  assert.equal(db.list_("riderWallets/rider-123456/entries").length, 1);
});

test("admin rejection records reason and never changes wallet", async () => {
  const db = new FakeFirestore().seed("riders/rider-123456", {});
  const submitted = await submitRiderWalletPayment({}, rider, { amountBdt: 50.25, transactionId: "REJECT123" }, opts(db));
  const result = await reviewRiderWalletPayment({}, admin, submitted.payment.paymentId, {
    action: "reject", reason: "Transaction not found in bKash"
  }, opts(db));
  assert.equal(result.status, "rejected");
  assert.equal(result.walletUpdated, false);
  assert.equal(db.plain("riderWallets/rider-123456"), null);
  assert.equal(db.plain(`riderWalletPayments/${submitted.payment.paymentId}`).rejectionReason, "Transaction not found in bKash");
});

test("admin queue is restricted to admins and returns pending requests", async () => {
  const db = new FakeFirestore().seed("riders/rider-123456", { name: "Test Rider", phone: "01700000000" });
  await submitRiderWalletPayment({}, rider, { amountBdt: 80, transactionId: "QUEUE12345" }, opts(db));
  const result = await listPendingRiderWalletPayments({}, admin, opts(db));
  assert.equal(result.count, 1);
  assert.equal(result.payments[0].riderName, "Test Rider");
  await assert.rejects(listPendingRiderWalletPayments({}, rider, opts(db)), error => error.status === 403);
});

test("invalid amount, inactive rider, and missing rejection reason are rejected", async () => {
  const db = new FakeFirestore().seed("riders/rider-123456", { active: false });
  await assert.rejects(
    submitRiderWalletPayment({}, rider, { amountBdt: 10.001, transactionId: "INVALID123" }, opts(db)),
    error => error.code === "INVALID_AMOUNT"
  );
  await assert.rejects(
    submitRiderWalletPayment({}, rider, { amountBdt: 10, transactionId: "INACTIVE123" }, opts(db)),
    error => error.code === "RIDER_NOT_ELIGIBLE"
  );
  await assert.rejects(
    reviewRiderWalletPayment({}, admin, "payment-123456", { action: "reject" }, opts(db)),
    error => error.code === "REJECTION_REASON_REQUIRED"
  );
});
