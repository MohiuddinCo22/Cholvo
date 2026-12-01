import test from "node:test";
import assert from "node:assert/strict";
import { getRiderWalletSummary, listRiderWalletTransactions } from "../functions/_shared/wallet/service.js";
import { FakeFirestore, opts } from "./helpers/fake-firestore.js";

const rider = { uid: "rider-123", role: "rider" };

test("new rider receives a zero wallet with the agreed balance direction", async () => {
  const db = new FakeFirestore().seed("riders/rider-123", {});
  const result = await getRiderWalletSummary({}, rider, opts(db));
  assert.equal(result.wallet.balanceMinor, 0);
  assert.equal(result.wallet.withdrawableMinor, 0);
  assert.equal(result.wallet.balanceDirection, "settled");
  assert.equal(result.wallet.currencyCode, "BDT");
});

test("positive and negative wallet projections retain the agreed meaning", async () => {
  const db = new FakeFirestore()
    .seed("riders/rider-123", {})
    .seed("riders/rider-456", {})
    .seed("riderWallets/rider-123", { balanceMinor: 12500, withdrawableMinor: 10000, ledgerVersion: 3 })
    .seed("riderWallets/rider-456", { balanceMinor: -4500, withdrawableMinor: 0 });
  const positive = await getRiderWalletSummary({}, rider, opts(db));
  assert.equal(positive.wallet.balanceDirection, "company_owes_rider");
  assert.equal(positive.wallet.withdrawableMinor, 10000);
  const negative = await getRiderWalletSummary({}, { uid: "rider-456", role: "rider" }, opts(db));
  assert.equal(negative.wallet.balanceDirection, "rider_owes_company");
  assert.equal(negative.wallet.withdrawableMinor, 0);
});

test("wallet summary refuses malformed server projection", async () => {
  const db = new FakeFirestore().seed("riders/rider-123", {}).seed("riderWallets/rider-123", { balanceMinor: 1.25 });
  await assert.rejects(getRiderWalletSummary({}, rider, opts(db)), /safe integer/);
});

test("wallet reads are restricted to authenticated rider role", async () => {
  const db = new FakeFirestore();
  await assert.rejects(getRiderWalletSummary({}, { uid: "admin-1", role: "admin" }, opts(db)), e => e.status === 403);
  await assert.rejects(listRiderWalletTransactions({}, { uid: "rider-123", role: "customer" }, opts(db)), e => e.status === 403);
});

test("transaction history is scoped to rider subcollection and bounded", async () => {
  const db = new FakeFirestore()
    .seed("riders/rider-123", {})
    .seed("riderWallets/rider-123/entries/e1", { id: "e1", amountMinor: 3000, entryType: "adjustment", referenceType: "admin_adjustment", referenceId: "adj-1", status: "posted", createdAt: "2026-11-30T10:00:00.000Z" })
    .seed("riderWallets/rider-456/entries/e2", { id: "e2", amountMinor: 9000, entryType: "adjustment", referenceType: "admin_adjustment", referenceId: "adj-2", status: "posted" });
  const result = await listRiderWalletTransactions({}, rider, opts(db));
  assert.equal(result.transactions.length, 1);
  assert.equal(result.transactions[0].id, "e1");
  await assert.rejects(listRiderWalletTransactions({}, rider, { ...opts(db), limit: 101 }), e => e.status === 400);
});

test("wallet summary cannot expose withdrawable funds above positive balance", async () => {
  const db = new FakeFirestore().seed("riders/rider-123", {}).seed("riderWallets/rider-123", { balanceMinor: 5000, withdrawableMinor: 6000 });
  await assert.rejects(getRiderWalletSummary({}, rider, opts(db)), e => e.code === "WALLET_PROJECTION_INVALID");
});
