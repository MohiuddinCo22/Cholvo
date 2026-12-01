# Phase 10 API Contract — Rider & Delivery Logistics

Base path: `/api`. Firebase ID token required on every endpoint except OPTIONS preflight.

## Rider lifecycle

- `POST /riders/me` — allowlisted profile fields only: `displayName`, `phone`, `cityId`, `vehicleType`, optional `vehicleNumber`. Creates `pending_verification` rider keyed by authenticated UID.
- `POST /riders/me/verification` — 1–6 KYC document descriptors. Supported types: `national_id`, `driving_license`, `vehicle_registration`, `profile_photo`, `other`. Storage paths must begin `rider-kyc/{uid}/`. Each uploaded object must be private, include custom metadata `ownerUid={uid}`, and pass server-side existence, MIME type and size verification.
- `POST /admin/riders/{riderUid}/verification` — admin-only `{ "decision": "approve" }` or `{ "decision": "reject", "reason": "..." }`.
- `PATCH /riders/me/status` — `{ "online": true }` or false. Only active/approved riders can go online.
- `PUT /riders/me/location` — latitude/longitude plus optional accuracyMeters, heading and speedKph. Updates are throttled to one per 3 seconds.
- `GET /riders/me/assignments` — only the caller's offered, accepted and picked-up assignments.

## Delivery lifecycle

- `POST /deliveries/dispatch` — `{ "merchantOrderId": "...", "riderUid": "..." }`. Merchant order must be accepted; caller must own the merchant, hold `orders.manage`, or be admin; rider must be active and online with no active assignment.
- Assignment starts `offered` and expires after 90 seconds. The rider responds using `POST /deliveries/{deliveryId}/decision` with accept or reject and a reason for rejection.
- `POST /deliveries/{deliveryId}/pickup` — assigned rider only, accepted state only.
- `POST /deliveries/{deliveryId}/complete` — assigned rider only, picked-up state only; requires recipientName and proofStoragePath under `delivery-proof/{deliveryId}/`. The proof object must include custom metadata `ownerUid={riderUid}` and `deliveryId={deliveryId}`, be an image, and pass server-side object verification.

## Customer tracking

`GET /orders/{orderId}/tracking` checks customer ownership. For accepted/picked-up deliveries, a coordinate is returned only if presence is online and location is at most 120 seconds old. Rider identity and phone are not returned. This is a polling snapshot, not a streaming connection.
