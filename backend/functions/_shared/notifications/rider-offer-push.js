import { FirestoreRestClient } from "../firestore/client.js";
import { getGoogleAccessToken } from "../identity/google-oauth.js";

const str = value => typeof value === "string" ? value : "";
const amount = value => Number.isFinite(Number(value)) ? Number(value) : 0;

/** Best-effort FCM notification. Dispatch state is committed first; push failure never rolls back an offer. */
export async function sendRiderOfferPush(env, { deliveryId, riderUid }, options = {}) {
  const client = options.client || new FirestoreRestClient(env, options);
  const fetchImpl = options.fetchImpl || fetch;
  const [rider, delivery, config] = await Promise.all([
    client.get(`riders/${riderUid}`), client.get(`deliveries/${deliveryId}`), client.get("config/riderSystem")
  ]);
  const fcmToken = str(rider?.fcmToken);
  if (!fcmToken) return { sent: false, reason: "no_token" };
  if (!delivery || delivery.riderUid !== riderUid || delivery.status !== "offered") return { sent: false, reason: "offer_no_longer_active" };
  let source = null;
  if (delivery.source === "legacy_order" && delivery.trackingNumber) source = await client.get(`orders/${delivery.trackingNumber}`);
  else if (delivery.source === "merchant_order" && delivery.merchantOrderId) {
    const merchantOrder = await client.get(`merchantOrders/${delivery.merchantOrderId}`);
    const branch = merchantOrder?.branchId ? await client.get(`branches/${merchantOrder.branchId}`) : null;
    const canonical = delivery.orderId ? await client.get(`orders/${delivery.orderId}`) : null;
    source = { pickup: branch?.address?.addressLine || branch?.address?.formattedAddress || branch?.address || "", drop: canonical?.deliveryAddress?.addressLine || "", deliveryCharge: canonical?.pricing?.deliveryFee };
  }
  const tn = str(delivery.trackingNumber || delivery.orderId || delivery.merchantOrderId || deliveryId);
  const pickup = str(source?.pickup || source?.from || source?.vendor || "Pickup");
  const drop = str(source?.drop || source?.addr || source?.address || "Delivery address");
  const charge = amount(source?.deliveryCharge ?? source?.deliveryFee ?? config?.perDelivery);
  const fill = value => str(value).replace(/\{tn\}/g, tn).replace(/\{pickup\}/g, pickup).replace(/\{drop\}/g, drop).replace(/\{charge\}/g, String(charge));
  const title = fill(config?.notifTitle || "🛵 New delivery request").slice(0, 80);
  const body = fill(config?.notifBody || "{tn}: {pickup} → {drop}").slice(0, 200);
  const getToken = options.accessTokenProvider || getGoogleAccessToken;
  const accessToken = await getToken(env, fetchImpl);
  const project = env.FIREBASE_PROJECT_ID;
  const response = await fetchImpl(`https://fcm.googleapis.com/v1/projects/${project}/messages:send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message: {
      token: fcmToken,
      notification: { title, body },
      data: { kind: "delivery_offer", deliveryId, tn, expiresAt: str(delivery.assignment?.expiresAt), pickup: pickup.slice(0, 200), drop: drop.slice(0, 200), charge: String(charge) },
      android: { priority: "HIGH", ttl: "60s", notification: { channel_id: "orders_v2", notification_priority: "PRIORITY_MAX", visibility: "PUBLIC", default_vibrate_timings: true } },
      apns: { headers: { "apns-priority": "10", "apns-expiration": String(Math.floor(Date.now() / 1000) + 60) }, payload: { aps: { sound: "default" } } }
    } })
  });
  if (response.ok) return { sent: true };
  const detail = await response.json().catch(() => ({}));
  const message = JSON.stringify(detail);
  return { sent: false, reason: /UNREGISTERED|registration-token-not-registered/i.test(message) ? "invalid_token" : `fcm_http_${response.status}` };
}
