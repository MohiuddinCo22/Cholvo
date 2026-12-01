import { listMerchantOrders } from "../_shared/orders/service.js";
import { withUser } from "../_shared/phase7/handler.js";
export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
export async function onRequestGet(context) {
  return withUser(context, user => {
    const merchantId = new URL(context.request.url).searchParams.get("merchantId");
    return listMerchantOrders(context.env, user, merchantId);
  });
}
