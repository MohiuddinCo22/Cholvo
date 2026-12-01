import { createMerchantBranch } from "../../../_shared/phase7/service.js";
import { listMerchantBranches } from "../../../_shared/merchant/branches.js";
import { readJson, withUser } from "../../../_shared/phase7/handler.js";
export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
export async function onRequestPost(context) { return withUser(context, async user => createMerchantBranch(context.env, user, context.params.merchantId, await readJson(context.request))); }

export async function onRequestGet(context) { return withUser(context, user => listMerchantBranches(context.env, user, context.params.merchantId)); }
