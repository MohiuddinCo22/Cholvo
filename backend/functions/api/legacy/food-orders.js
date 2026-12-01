import { createCustomerFoodOrder, listOwnedLegacyFoodOrders } from "../../_shared/compat/customer-food-orders.js";
import { idempotencyFrom, readJson, withUser } from "../../_shared/phase7/handler.js";
export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
export async function onRequestGet(context) { return withUser(context, user => listOwnedLegacyFoodOrders(context.env, user)); }
export async function onRequestPost(context) {
  return withUser(context, async user => {
    const body = await readJson(context.request);
    return createCustomerFoodOrder(context.env, user, body, await idempotencyFrom(context.request, body));
  });
}
