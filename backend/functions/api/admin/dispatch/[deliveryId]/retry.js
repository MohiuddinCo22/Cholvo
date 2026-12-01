import { retryDispatchJob } from "../../../../_shared/admin/dispatch-retry.js";
import { withUser } from "../../../../_shared/phase7/handler.js";
export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
export async function onRequestPost(context) { return withUser(context, user => retryDispatchJob(context.env, user, context.params.deliveryId)); }
