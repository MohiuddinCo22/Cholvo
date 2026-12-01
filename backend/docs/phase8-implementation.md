# CHOLVO Backend — Phase 8: Catalog API

## Status

Implemented in source and covered by automated Node tests. This phase has **not** been connected to Firebase Emulator, Staging, or Production. No remote data was changed.

## Added modules

- `functions/_shared/catalog/validation.js` — allowlisted schemas for categories, products, variants, and stock adjustments.
- `functions/_shared/catalog/service.js` — catalog domain services, merchant scope enforcement, audit writes, idempotent creation/stock adjustment, and customer-safe read filtering.
- `functions/api/catalog/categories.js` and `[categoryId].js` — dynamic taxonomy management.
- `functions/api/catalog/products.js` and `[productId].js` — product listing, creation, update, soft archive, and customer-safe product reads.
- `functions/api/catalog/products/[productId]/variants.js` and `functions/api/catalog/variants/[variantId].js` — variant management.
- `functions/api/catalog/inventory.js` — inventory read and stock adjustment.
- `functions/api/catalog/menus.js` and `[menuId].js` — restaurant menu creation, listing, and update.
- Firestore REST `list()` query support with constrained equality filters and a maximum page size of 100.

## API contract

All routes require a valid Firebase ID token, except preflight requests. Write operations that can be retried use `Idempotency-Key` and a canonical SHA-256 request hash.

| Method | Route | Access |
|---|---|---|
| GET | `/api/catalog/categories?type=food` | Authenticated; active categories visible to users |
| POST | `/api/catalog/categories` | `super_admin`, `admin`, or `catalog.category.manage` |
| PATCH | `/api/catalog/categories/:categoryId` | Same category-admin permission; use `active:false` to deactivate |
| GET | `/api/catalog/products?merchantId=...` | Merchant owner/catalog staff; customers see active, available products only |
| POST | `/api/catalog/products` | Merchant owner or active staff with `catalog.manage`; idempotency required |
| GET | `/api/catalog/products/:productId` | Merchant catalog staff/admin or public-safe active product |
| PATCH | `/api/catalog/products/:productId` | Merchant owner/catalog staff |
| DELETE | `/api/catalog/products/:productId` | Merchant owner/catalog staff; soft archive only |
| GET | `/api/catalog/products/:productId/variants` | Authorized merchant or public-safe product reader |
| POST | `/api/catalog/products/:productId/variants` | Merchant owner/catalog staff; idempotency required |
| PATCH | `/api/catalog/variants/:variantId` | Merchant owner/catalog staff |
| GET | `/api/catalog/inventory?merchantId=...&branchId=...` | Merchant owner/catalog staff/admin |
| POST | `/api/catalog/inventory` | Merchant owner/catalog staff; idempotency required |
| GET | `/api/catalog/menus?merchantId=...` | Merchant owner/catalog staff; customers see active menus |
| POST | `/api/catalog/menus` | Merchant owner/catalog staff; idempotency required |
| PATCH | `/api/catalog/menus/:menuId` | Merchant owner/catalog staff |

## Data model

- `categories/{categoryId}` — `schemaVersion`, name, slug, type (`product`, `food`, `service`, `rental`), parent, translations, sort order, active state.
- `products/{productId}` — merchant and branch ownership, category, title/description, SKU, images, price/currency, product type, publication status, availability.
- `productVariants/{variantId}` — parent product, merchant, SKU, option map, price/currency, active state.
- `inventory/{stockId}` — merchant, branch, product/variant, on-hand, reserved, available quantities.
- `inventoryMovements/{movementId}` — append-only stock movement record with delta, reason, actor, timestamp.
- `menus/{menuId}` — merchant/branch, menu name, product availability list, active state.

All new business documents carry `schemaVersion: 1`. Product deletion is a soft archive; stock changes create an immutable movement record. Variant currency must match the parent product currency.

## Security decisions

- Product and inventory writes require active merchant status, branch ownership, and `catalog.manage` permission (or merchant ownership).
- Category writes require an admin role or explicit `catalog.category.manage` permission.
- Merchant IDs cannot be changed through product update.
- Product categories and menu products are validated server-side.
- Customers only see active products that are available and belong to active branches of active merchants.
- Customer product-variant reads are limited to active variants of a publicly readable product.
- Inventory cannot be reduced below reserved quantity or below zero.
- Inventory adjustments, product/variant/menu creation use idempotency; audit records are written in the same Firestore transaction.
- Product archive is a soft delete to preserve references from historical orders.
- API uses the existing server-side Firebase service-account integration. Never expose service-account credentials or call these write APIs directly from client-side Firestore SDK code.

## Query and pagination limits

The Firestore REST query adapter currently supports up to five equality filters and a maximum of 100 results per request. This phase does not yet implement cursor pagination, text search, faceted filtering, category tree caching, or composite-index deployment. Keep catalog queries bounded and use the merchant filter for merchant-scoped reads.

## Tests

Run:

```bash
npm install
npm test
npm run check
```

The test suite includes Phase 5–7 regression tests plus Phase 8 validation, role/scope, product, variant, inventory, menu, customer visibility, and Firestore query tests.

## Not included yet

- Modifier groups/modifiers and option pricing.
- Bulk product import/export.
- SKU uniqueness reservation across concurrent writes.
- Category slug uniqueness transaction/index enforcement.
- Cursor pagination and full-text search.
- Firebase Emulator, Staging, live API, and app integration tests.
- Customer cart/order price snapshots (Phase 9).
