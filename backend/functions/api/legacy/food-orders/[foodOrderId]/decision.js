import { decideLegacyFoodOrder } from "../../../../_shared/compat/food-orders.js";
import { readJson, withUser } from "../../../../_shared/phase7/handler.js";
export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
export async function onRequestPost(context) { return withUser(context, async user => decideLegacyFoodOrder(context.env, user, context.params.foodOrderId, await readJson(context.request))); }
