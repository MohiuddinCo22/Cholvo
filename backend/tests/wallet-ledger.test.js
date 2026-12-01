import test from "node:test";
import assert from "node:assert/strict";
import {
  buildWalletLedgerEntry,
  calculateWalletBalance,
  normalizeWalletDelta,
  toAmountMinor
} from "../functions/_shared/wallet/ledger.js";

test("wallet sign convention: positive means company owes rider", () => {
  assert.equal(calculateWalletBalance([{ status: "posted", amountMinor: 3000 }]), 3000);
  assert.equal(calculateWalletBalance([{ status: "posted", amountMinor: -3000 }]), -3000);
  assert.equal(calculateWalletBalance([{ status: "posted", amountMinor: 3000 }, { status: "posted", amountMinor: -3000 }]), 0);
});

test("only posted entries affect balance", () => {
  assert.equal(calculateWalletBalance([
    { status: "posted", amountMinor: 1200 },
    { status: "pending", amountMinor: -500 },
    { status: "rejected", amountMinor: -700 }
  ]), 1200);
});

test("wallet amounts must be safe integer minor units", () => {
  assert.equal(toAmountMinor(23000), 23000);
  assert.throws(() => toAmountMinor(1.5), /safe integer/);
  assert.throws(() => toAmountMinor(-1), /non-negative/);
  assert.throws(() => normalizeWalletDelta(1.2), /safe integer/);
});

test("ledger entry requires traceable identity and idempotency", () => {
  const entry = buildWalletLedgerEntry({
    riderUid: "rider-1",
    amountMinor: 3000,
    entryType: "order_settlement",
    referenceType: "order",
    referenceId: "order-1",
    idempotencyKey: "order-1-rider-settlement",
    actorUid: "system"
  });
  assert.equal(entry.amountMinor, 3000);
  assert.equal(entry.currencyCode, "BDT");
  assert.equal(entry.status, "posted");
  assert.equal(Object.isFrozen(entry), true);
  assert.throws(() => buildWalletLedgerEntry({
    riderUid: "rider-1", amountMinor: 10, entryType: "x",
    referenceType: "order", referenceId: "order-1", idempotencyKey: "short", actorUid: "system"
  }), /idempotencyKey/);
});

test("wallet balance overflow is rejected", () => {
  assert.throws(() => calculateWalletBalance([
    { status: "posted", amountMinor: Number.MAX_SAFE_INTEGER },
    { status: "posted", amountMinor: 1 }
  ]), /safe integer range/);
});
