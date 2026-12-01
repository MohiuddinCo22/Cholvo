import { getMerchantForActor } from "../../_shared/phase7/service.js";
import { withUser } from "../../_shared/phase7/handler.js";
export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
export async function onRequestGet(context) { return withUser(context, user => getMerchantForActor(context.env, user, context.params.merchantId)); }
