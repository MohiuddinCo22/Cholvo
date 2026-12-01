import { createOrder, listCustomerOrders } from "../_shared/orders/service.js";
import { readJson, requestHash, withUser } from "../_shared/phase7/handler.js";
export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
export async function onRequestGet(context) { return withUser(context, user => listCustomerOrders(context.env, user)); }
export async function onRequestPost(context) {
  return withUser(context, async user => {
    const body = await readJson(context.request);
    return createOrder(context.env, user, body, { key: context.request.headers.get("Idempotency-Key"), requestHash: await requestHash(body) });
  });
}
