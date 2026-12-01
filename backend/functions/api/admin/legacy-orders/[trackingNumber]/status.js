import { updateLegacyOrderStatus } from "../../../../_shared/logistics/service.js";
import { readJson, withUser } from "../../../../_shared/phase7/handler.js";
export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
export async function onRequestPatch(context) {
  return withUser(context, async user => updateLegacyOrderStatus(context.env, user, context.params.trackingNumber, await readJson(context.request)));
}
