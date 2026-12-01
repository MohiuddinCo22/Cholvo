// Phase 11 — authoritative legacy-to-canonical collection map. Used by docs, by tests (cross-checked against the legacy
// firestore.rules so a new legacy collection cannot be forgotten) and by the migration planner.
//
// strategy values:
//   keep-legacy        legacy collection stays the source of truth; no canonical twin yet
//   shared-collection  SAME collection name holds both shapes; classify by discriminator
//   projection         canonical record is truth; legacy fields are a server-written projection for old clients
//   bridge             legacy record is accepted through a server endpoint that applies canonical rules
export const COLLECTION_MAP = Object.freeze([
  { legacy: "orders", canonical: "orders (Phase 9) + deliveries (Phase 10)", strategy: "shared-collection",
    discriminator: "legacy: id matches ^CHV-[A-HJ-NP-Z2-9]{6}$ ; canonical: 32-hex id + schemaVersion>=1",
    note: "Legacy parcel/anything/food delivery orders stay in orders/{TN}. Dispatch addresses them by trackingNumber; Phase 9 orders by merchantOrderId." },
  { legacy: "tracking", canonical: "orders/{TN}.status + deliveries", strategy: "projection",
    discriminator: "doc id = TN", note: "Public status mirror kept in step by the server on every delivery transition. New clients read GET /api/orders/{id}/tracking." },
  { legacy: "orders/{tn}/statusHistory", canonical: "orderEvents", strategy: "projection",
    discriminator: "subcollection of a legacy order", note: "Server appends the same entry shape {stage,by,role,at} so the legacy admin timeline keeps working; canonical event goes to orderEvents." },
  { legacy: "riders", canonical: "riders (Phase 10)", strategy: "shared-collection",
    discriminator: "legacy: no schemaVersion, has approvalStatus ; canonical: schemaVersion>=1 + status",
    note: "doc id = Firebase UID in both shapes. Canonical `status` is authoritative; approvalStatus/active/isOnline/name are server-written mirrors." },
  { legacy: "riders/{uid}/docs", canonical: "riders/{uid}.verification.documents (Storage rider-kyc/{uid}/...)", strategy: "keep-legacy",
    discriminator: "subcollection", note: "Base64 KYC images stay readable as evidence for admin review of legacy sign-ups. New KYC uses private Storage." },
  { legacy: "riderPayments", canonical: "(Phase 12 finance ledger)", strategy: "keep-legacy", discriminator: "n/a", note: "Cash-custody records are untouched by Phase 11." },
  { legacy: "merchants", canonical: "merchants (Phase 7)", strategy: "shared-collection",
    discriminator: "legacy: no schemaVersion, id = owner auth uid, blocked:boolean ; canonical: schemaVersion>=1, ownerUid, status",
    note: "normalizeMerchant() gives {merchantId, ownerUid, active} for both." },
  { legacy: "merchantRequests", canonical: "(merchant onboarding, Phase 7 verification)", strategy: "keep-legacy", discriminator: "n/a", note: "Unchanged." },
  { legacy: "phoneIndex", canonical: "n/a", strategy: "keep-legacy", discriminator: "n/a", note: "Unchanged (registration duplicate guard)." },
  { legacy: "passwordResets", canonical: "n/a", strategy: "keep-legacy", discriminator: "n/a", note: "Unchanged." },
  { legacy: "restaurants", canonical: "merchants/branches + products (Phase 7)", strategy: "keep-legacy", discriminator: "doc id = merchant uid", note: "Food menu catalog migration is a separate data project (Phase 12)." },
  { legacy: "restaurants/{rid}/menu", canonical: "products / productVariants / inventory", strategy: "keep-legacy", discriminator: "subcollection", note: "Not migrated in Phase 11." },
  { legacy: "foodOrders", canonical: "orders + merchantOrders (Phase 9)", strategy: "bridge",
    discriminator: "legacy collection", note: "Merchant accept/reject goes through POST /api/legacy/food-orders/{id}/decision, which creates the legacy delivery order atomically and server-side." },
  { legacy: "customers", canonical: "users/userPrivate (future)", strategy: "keep-legacy", discriminator: "doc id = customer auth uid", note: "Identity preserved: same Firebase uid; phone@cholvo.app login unchanged." },
  { legacy: "config", canonical: "appConfig (future)", strategy: "keep-legacy", discriminator: "n/a", note: "config/riderSystem.perDelivery is read by the server to compute riderFee." },
  { legacy: "banners", canonical: "cmsBanners (future)", strategy: "keep-legacy", discriminator: "n/a", note: "Unchanged." },
  { legacy: "notifications", canonical: "notificationJobs (future)", strategy: "keep-legacy", discriminator: "n/a", note: "Unchanged." },
  { legacy: "private", canonical: "integrationConfigs (future)", strategy: "keep-legacy", discriminator: "n/a", note: "Unchanged." },
  { legacy: "riderPresence", canonical: "riderPresence (Phase 10)", strategy: "projection", discriminator: "server-only", note: "Server-only. Legacy riders/{uid}.lat/lng are mirrored from it for the legacy admin map." },
  { legacy: "deliveries", canonical: "deliveries (Phase 10)", strategy: "shared-collection", discriminator: "server-only; source = merchant_order | legacy_order", note: "One delivery shape for both order kinds." },
  { legacy: "riderActiveAssignments", canonical: "riderActiveAssignments (Phase 10)", strategy: "projection", discriminator: "server-only", note: "Phase 13 multi-active rider assignment index; legacy deliveryId/status mirror retained." },
  { legacy: "orderDeliveryLocks", canonical: "orderDeliveryLocks (Phase 11)", strategy: "projection", discriminator: "server-only", note: "One live delivery per order (duplicate-dispatch guard)." }
]);

export const LEGACY_COLLECTIONS = Object.freeze(COLLECTION_MAP.filter(row => !row.legacy.includes("/")).map(row => row.legacy));
