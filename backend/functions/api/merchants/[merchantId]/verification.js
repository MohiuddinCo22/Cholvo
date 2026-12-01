import { submitMerchantVerification } from "../../../_shared/phase7/service.js";
import { readJson, withUser } from "../../../_shared/phase7/handler.js";
export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
export async function onRequestPost(context) { return withUser(context, async user => submitMerchantVerification(context.env, user, context.params.merchantId, await readJson(context.request))); }
