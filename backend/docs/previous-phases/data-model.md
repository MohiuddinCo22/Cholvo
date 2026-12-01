# CHOLVO Proposed Data Model (v1)

This is a target model, not a command to rename or delete legacy collections.

## Identity
- `users/{uid}` — canonical profile, account status, default locale, createdAt.
- `userPrivate/{uid}` — private PII with stricter access.
- `roles/{uid}` or custom claims — role assignments and scope.
- `adminAuditLogs/{id}` — actor, action, target, timestamp, before/after summary.

## Global geography
- `countries/{countryCode}` — currency, timezone defaults, enabled state.
- `cities/{cityId}` — countryCode, timezone, service status.
- `serviceZones/{zoneId}` — cityId, polygon/coverage metadata, pricing profile.

## Merchant
- `merchants/{merchantId}` — ownerUid, businessType, status, countryCode.
- `merchants/{merchantId}/branches/{branchId}` — address, geo, opening hours.
- `merchantStaff/{uid}` — merchantId, branchIds, scoped permissions.
- `merchantPayoutProfiles/{merchantId}` — provider references; never store raw secrets.

## Catalog
- `categories/{categoryId}` — taxonomy, parentId, translations, sortOrder.
- `products/{productId}` — merchantId, branchIds, categoryId, status.
- `products/{productId}/variants/{variantId}` — SKU, options, price, currency.
- `inventory/{stockId}` — product/variant, branchId, quantity, reserved quantity.
- `restaurants/{restaurantId}/menus/{menuId}` — restaurant menu grouping.
- `modifierGroups/{groupId}` and `modifiers/{modifierId}` — required/optional choices, min/max, price delta.

## Commerce
- `carts/{cartId}` — customerUid, merchantId, branchId, currencyCode.
- `orders/{orderId}` — orderType, customerUid, merchantId, branchId, countryCode, currencyCode, totals snapshot, status, payment state, delivery state, schemaVersion.
- `orders/{orderId}/items/{itemId}` — product/variant/modifier snapshots, quantity and price snapshot.
- `orders/{orderId}/events/{eventId}` — append-only lifecycle events.
- `tracking/{trackingId}` — public-safe tracking fields only.

## Logistics
- `riders/{riderId}` — account/status/vehicle/operational profile.
- `riderPresence/{riderId}` — online state and latest location (strict TTL/retention policy).
- `deliveries/{deliveryId}` — orderId, riderId, pickup/drop snapshots, stage, fee snapshot.
- `deliveryAssignments/{id}` — assignment history, offered/accepted/rejected timestamps.

## Finance
- `paymentIntents/{id}` — amount, currency, provider, status.
- `paymentTransactions/{id}` — provider reference, verified result.
- `ledgerAccounts/{id}` — account owner/type/currency.
- `ledgerEntries/{id}` — immutable debit/credit entry, reference, actor, timestamp.
- `settlements/{id}` — merchant/rider payout batch and status.
- `refunds/{id}` — original payment reference, amount, reason, status.

## Platform and CMS
- `appConfig/{configId}` — feature flags and app behavior settings.
- `cmsPages/{pageId}` — editable page content.
- `cmsBanners/{bannerId}` — image reference, placement, schedule, country/city scope.
- `notificationJobs/{id}` — delivery state and provider response summary.
- `supportTickets/{id}` — customer/merchant/rider support.
- `integrationConfigs/{providerId}` — non-secret settings; secrets remain in Cloudflare secrets.

## Legacy compatibility mapping
- `customers/{uid}` → gradually merge into `users/{uid}` plus `userPrivate/{uid}`.
- `merchants/{uid}` → preserve existing document IDs initially; add schemaVersion and businessType.
- `riders/{uid}` → preserve UID identity; split sensitive docs/location into restricted areas later.
- `orders/{tn}` → preserve tracking number; add normalized order fields and `schemaVersion`.
- `foodOrders/{id}` → keep as compatibility/read model until food ordering is migrated into unified `orders`.
- `restaurants/{id}/menu/{itemId}` → map to products and modifier groups when catalog migration is ready.
- `riderPayments` → preserve history; introduce ledger entries before any balance migration.
- `config/riderSystem` → map to versioned `appConfig`/logistics settings after compatibility adapters exist.
