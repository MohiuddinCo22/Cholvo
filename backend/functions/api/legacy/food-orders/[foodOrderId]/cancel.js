import { cancelCustomerFoodOrder } from "../../../../_shared/compat/customer-food-orders.js";
import { withUser } from "../../../../_shared/phase7/handler.js";
export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
export async function onRequestPost(context) { return withUser(context, user => cancelCustomerFoodOrder(context.env, user, context.params.foodOrderId)); }
