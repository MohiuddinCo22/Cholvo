import { dispatchDelivery } from "../../_shared/logistics/service.js";
import { sendRiderOfferPush } from "../../_shared/notifications/rider-offer-push.js";
import { idempotencyFrom, readJson, withUser } from "../../_shared/phase7/handler.js";
export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
// Exactly one of merchantOrderId (Phase 9 unified order) or trackingNumber (legacy CHV-XXXXXX order) plus riderUid.
// Idempotency-Key is mandatory: a retried or double-clicked dispatch replays the first result instead of creating a second delivery.
export async function onRequestPost(context) {
  return withUser(context, async user => {
    const body = await readJson(context.request);
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(k => !["merchantOrderId", "trackingNumber", "riderUid"].includes(k))) {
      const e = new Error("Only merchantOrderId or trackingNumber, and riderUid, are allowed."); e.status = 400; e.code = "FIELD_NOT_ALLOWED"; throw e;
    }
    const idempotency = await idempotencyFrom(context.request, body);
    const result = await dispatchDelivery(context.env, user, body.merchantOrderId ?? null, { riderUid: body.riderUid, ...(body.trackingNumber != null ? { trackingNumber: body.trackingNumber } : {}) }, { idempotency });
    const delivery = result?.body?.delivery || result?.delivery;
    if (!result?.replayed && delivery?.deliveryId && delivery?.riderUid && context.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      try { await sendRiderOfferPush(context.env, { deliveryId: delivery.deliveryId, riderUid: delivery.riderUid }); }
      catch { /* The assignment is already committed; the Rider App polling path remains available. */ }
    }
    return result;
  });
}
