import { createLegacyParcel } from "../../_shared/compat/parcels.js";
import { idempotencyFrom, readJson, withUser } from "../../_shared/phase7/handler.js";
export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
export async function onRequestPost(context) {
  return withUser(context, async user => {
    const body = await readJson(context.request);
    return createLegacyParcel(context.env, user, body, await idempotencyFrom(context.request, body));
  });
}
