import { FirestoreRestClient } from "../firestore/client.js";
import { requireDocumentId, httpError } from "../phase7/validation.js";

export async function listMerchantBranches(env, user, merchantId, options = {}) {
  if (!user?.uid) throw httpError(401, "UNAUTHENTICATED", "Authentication required.");
  requireDocumentId(merchantId, "merchantId");
  const client = options.client || (options.listCollection && options.getDocument ? null : new FirestoreRestClient(env, options));
  const get = options.getDocument || (path => client.get(path));
  const list = options.listCollection || ((path, query) => client.list(path, query));
  const merchant = await get(`merchants/${merchantId}`);
  if (!merchant) throw httpError(404, "MERCHANT_NOT_FOUND", "Merchant was not found.");
  if (merchant.ownerUid !== user.uid) {
    const membership = await get(`merchantStaff/${merchantId}_${user.uid}`);
    if (!membership?.active || !Array.isArray(membership.permissions) || !membership.permissions.includes("branch.manage")) {
      throw httpError(403, "MERCHANT_SCOPE_DENIED", "You do not have permission to manage branches.");
    }
  }
  const rows = await list("branches", { filters: [{ field: "merchantId", op: "EQUAL", value: merchantId }], pageSize: 100 });
  const branches = rows.filter(row => row.merchantId === merchantId).map(row => ({
    branchId: row.branchId || row.id,
    name: row.name || "Branch",
    address: typeof row.address === "string" ? row.address : row.address?.addressLine || row.address?.formattedAddress || "",
    phone: row.phone || "",
    cityId: row.cityId || null,
    active: row.active === true,
    pickupLocation: row.pickupLocation || null,
    serviceAreaId: row.serviceAreaId || null,
    updatedAt: row.updatedAt || null
  })).sort((a, b) => a.name.localeCompare(b.name));
  return { ok: true, branches };
}
