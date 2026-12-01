import test from "node:test";
import assert from "node:assert/strict";
import { listAdminRiderWallets } from "../functions/_shared/admin/wallets.js";

test("admin wallet overview is read-only and reports signed balances with recent ledger entries", async () => {
  const calls = [];
  const client = {
    list: async (path, options) => {
      calls.push(["list", path, options]);
      if (path === "riderWallets") return [
        { id: "rider-0001", balanceMinor: 12500, withdrawableMinor: 10000, ledgerVersion: 2 },
        { id: "rider-0002", balanceMinor: -2500, withdrawableMinor: 0 }
      ];
      return [{ id: "entry-1", amountMinor: 12500, entryType: "delivery_earning", status: "posted" }];
    },
    get: async path => {
      calls.push(["get", path]);
      return path === "riders/rider-0001" ? { name: "Rider One", phone: "01700000001" } : { name: "Rider Two" };
    }
  };
  const result = await listAdminRiderWallets({}, { uid: "admin-uid", role: "admin" }, { client });
  assert.equal(result.readOnly, true);
  assert.equal(result.count, 2);
  assert.equal(result.wallets[0].balanceDirection, "company_owes_rider");
  assert.equal(result.wallets[1].balanceDirection, "rider_owes_company");
  assert.equal(result.wallets[0].transactions[0].amountMinor, 12500);
  assert.ok(calls.some(x => x[1] === "riderWallets"));
  assert.ok(!calls.some(x => /set|update|commit|delete/i.test(x[0])), "overview must not write data");
});

test("admin wallet overview rejects non-admin users", async () => {
  await assert.rejects(
    listAdminRiderWallets({}, { uid: "rider-uid", role: "rider" }, { client: {} }),
    error => error.status === 403 && error.code === "ADMIN_ONLY"
  );
});

test("admin wallet overview rejects invalid withdrawable projection", async () => {
  const client = {
    list: async () => [{ id: "rider-0001", balanceMinor: 1000, withdrawableMinor: 1001 }],
    get: async () => ({ name: "Rider" })
  };
  await assert.rejects(
    listAdminRiderWallets({}, { uid: "admin-uid", role: "super_admin" }, { client }),
    error => error.code === "WALLET_PROJECTION_INVALID"
  );
});
