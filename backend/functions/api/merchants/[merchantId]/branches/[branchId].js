import { updateMerchantBranchPickupLocation } from "../../../../_shared/phase7/service.js";
import { readJson, withUser } from "../../../../_shared/phase7/handler.js";
export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
export async function onRequestPatch(context) { return withUser(context, async user => updateMerchantBranchPickupLocation(context.env, user, context.params.merchantId, context.params.branchId, await readJson(context.request))); }
