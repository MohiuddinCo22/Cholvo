import { FirestoreRestClient } from "../firestore/client.js";
import { httpError } from "../phase7/validation.js";
import { normalizeWalletDelta } from "../wallet/ledger.js";

async function walletStage(stage, operation) {
  try {
    return await operation();
  } catch (error) {
    console.error("[CHOLVO_WALLET_STAGE_ERROR]", {
      stage,
      name: typeof error?.name === "string" ? error.name : "Error",
      code: typeof error?.code === "string" ? error.code : "UNKNOWN",
      status: Number.isInteger(error?.status) ? error.status : null,
      message: typeof error?.message === "string" ? error.message : "Unknown error"
    });
    throw error;
  }
}

function requireAdmin(user) {
  if (!user?.uid) throw httpError(401, "UNAUTHENTICATED", "Authentication required.");
  if (!["admin", "super_admin"].includes(user.role)) throw httpError(403, "ADMIN_ONLY", "Admin access is required.");
}

/** Read-only admin overview. No balance mutation, settlement or payout actions. */
export async function listAdminRiderWallets(env, user, options = {}) {
  requireAdmin(user);
  const client = options.client || new FirestoreRestClient(env, options);
  const wallets = await walletStage("read_wallet_collection", () =>
    (options.listWallets || (limit => client.list("riderWallets", { pageSize: limit })))(100)
  );
  const items = await Promise.all(wallets.map(async wallet => {
    const uid = wallet.riderUid || wallet.id;
    if (!uid) return null;
    const [rider, entries] = await Promise.all([
      walletStage("read_rider_document", () => client.get(`riders/${uid}`)),
      walletStage("read_wallet_entries", () =>
        client.list(`riderWallets/${uid}/entries`, { pageSize: 10, orderBy: { field: "createdAt", direction: "DESCENDING" } })
      )
    ]);
    const balanceMinor = await walletStage("validate_wallet_balance", async () =>
      normalizeWalletDelta(wallet.balanceMinor ?? 0)
    );
    const withdrawableMinor = wallet.withdrawableMinor ?? Math.max(0, balanceMinor);
    if (!Number.isSafeInteger(withdrawableMinor) || withdrawableMinor < 0 || withdrawableMinor > Math.max(0, balanceMinor)) {
      throw httpError(500, "WALLET_PROJECTION_INVALID", "A wallet projection is invalid.");
    }
    const transactions = await walletStage("validate_wallet_entries", async () => entries.map(entry => ({
      id: entry.id,
      amountMinor: normalizeWalletDelta(entry.amountMinor),
      entryType: entry.entryType || "adjustment",
      status: entry.status || "posted",
      description: typeof entry.description === "string" ? entry.description : "",
      createdAt: entry.createdAt ?? null
    })));
    return {
      riderUid: uid,
      riderName: rider?.name || rider?.displayName || "Unknown rider",
      riderPhone: rider?.phone || "",
      currencyCode: wallet.currencyCode || "BDT",
      balanceMinor,
      withdrawableMinor,
      balanceDirection: balanceMinor > 0 ? "company_owes_rider" : balanceMinor < 0 ? "rider_owes_company" : "settled",
      ledgerVersion: Number.isSafeInteger(wallet.ledgerVersion) ? wallet.ledgerVersion : 0,
      updatedAt: wallet.updatedAt ?? null,
      transactions
    };
  }));
  return { ok: true, wallets: items.filter(Boolean), count: items.filter(Boolean).length, readOnly: true };
}
