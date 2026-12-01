import { reviewRiderWalletPayment } from "../../../_shared/wallet/payments.js";
import { readJson, withUser } from "../../../_shared/phase7/handler.js";
export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
export async function onRequestPost(context) { return withUser(context, user => readJson(context.request).then(body => reviewRiderWalletPayment(context.env, user, context.params.paymentId, body))); }
