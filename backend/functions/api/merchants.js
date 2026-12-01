import { registerMerchant } from "../_shared/phase7/service.js";
import { readJson, requestHash, withUser } from "../_shared/phase7/handler.js";

export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
export async function onRequestPost(context) {
  return withUser(context, async user => {
    const body = await readJson(context.request);
    const key = context.request.headers.get("Idempotency-Key");
    const result = await registerMerchant(context.env, user, body, { key, requestHash: await requestHash(body) });
    return { status: result.status, body: result.body };
  });
}
