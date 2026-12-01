import { FirestoreRestClient } from "../firestore/client.js";
import { httpError } from "../phase7/validation.js";
import { normalizeWalletDelta } from "./ledger.js";

function riderId(user) {
  if (!user?.uid || typeof user.uid !== "string") throw httpError(401, "UNAUTHENTICATED", "Authentication required.");
  // Rider status is stored in the canonical rider profile, not assumed from Firebase custom claims.
  return user.uid;
}

async function requireRiderProfile(client, uid) {
  const profile = await client.get(`riders/${uid}`);
  if (!profile) throw httpError(403, "RIDER_ONLY", "A registered rider profile is required.");
}

function clientFor(env, options) {
  if (options.client) return options.client;
  return new FirestoreRestClient(env, options);
}

/**
 * Wallet summary is a server-maintained projection. Do not derive it from a
 * bounded client-side order query or trust any balance supplied by the app.
 * All monetary values are integer minor units (BDT poisha: 100 = ৳1).
 */
export async function getRiderWalletSummary(env, user, options = {}) {
  const uid = riderId(user);
  const client = clientFor(env, options);
  await requireRiderProfile(client, uid);
  const wallet = await client.get(`riderWallets/${uid}`);
  const balanceMinor = wallet?.balanceMinor ?? 0;
  normalizeWalletDelta(balanceMinor);
  const withdrawableMinor = wallet?.withdrawableMinor ?? Math.max(0, balanceMinor);
  if (!Number.isSafeInteger(withdrawableMinor) || withdrawableMinor < 0 || withdrawableMinor > Math.max(0, balanceMinor)) {
    throw httpError(500, "WALLET_PROJECTION_INVALID", "Wallet summary is temporarily unavailable.");
  }
  return {
    ok: true,
    wallet: {
      riderUid: uid,
      currencyCode: wallet?.currencyCode || "BDT",
      balanceMinor,
      withdrawableMinor,
      balanceDirection: balanceMinor > 0 ? "company_owes_rider" : balanceMinor < 0 ? "rider_owes_company" : "settled",
      ledgerVersion: Number.isSafeInteger(wallet?.ledgerVersion) && wallet.ledgerVersion >= 0 ? wallet.ledgerVersion : 0,
      updatedAt: wallet?.updatedAt ?? null
    }
  };
}

/** Returns only the authenticated rider's own immutable ledger entries. */
export async function listRiderWalletTransactions(env, user, options = {}) {
  const uid = riderId(user);
  const limit = options.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw httpError(400, "INVALID_LIMIT", "limit must be between 1 and 100.");
  const client = clientFor(env, options);
  await requireRiderProfile(client, uid);
  const transactions = await client.list(`riderWallets/${uid}/entries`, {
    pageSize: limit,
    orderBy: { field: "createdAt", direction: "DESCENDING" }
  });
  return {
    ok: true,
    transactions: transactions.map(entry => ({
      id: entry.id,
      amountMinor: normalizeWalletDelta(entry.amountMinor),
      currencyCode: entry.currencyCode || "BDT",
      entryType: entry.entryType,
      referenceType: entry.referenceType,
      referenceId: entry.referenceId,
      status: entry.status,
      description: typeof entry.description === "string" ? entry.description : null,
      createdAt: entry.createdAt ?? null
    }))
  };
}
