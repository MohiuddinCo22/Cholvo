# CHOLVO Target Backend Architecture

## Architecture principles
- One identity system and one source of truth for operational data.
- Client apps may read permitted realtime data, but privileged state changes go through trusted server APIs.
- Every tenant-owned record carries `merchantId`/`branchId` where applicable.
- Every operational record carries `countryCode`, `currencyCode` and timestamps where relevant.
- Use stable IDs; never use display names as foreign keys.
- Preserve legacy app compatibility during migration.

## Service layout

### 1. Identity and access
Firebase Authentication for customer, merchant staff, rider and admin sign-in.
Use Firebase custom claims for coarse roles:
- `super_admin`
- `admin`
- `operations`
- `finance`
- `support`
- `merchant_owner`
- `merchant_staff`
- `rider`
- `customer`

Firestore documents hold detailed scoped permissions and profile data. A role alone must not grant access across every merchant or country. Validate tenant, branch and action scope.

### 2. Data layer
Cloud Firestore remains the initial operational database because the supplied apps already depend on it and it supports realtime updates.
Use a versioned schema (`schemaVersion`) and server timestamps.
Use subcollections for high-volume append-only histories.
Do not store large media files as base64 in Firestore; store media in object storage and keep metadata/URLs in Firestore.

### 3. Trusted API layer
Cloudflare Pages Functions (or Workers when the API is split from the website) handles:
- ID token verification and role checks
- order creation/price validation
- rider assignment
- payment callbacks/webhooks
- wallet ledger posting
- refunds and settlement
- notification dispatch
- media signing/upload authorization
- international carrier integrations

Never trust client-supplied totals, delivery fees, commissions, wallet balances or role claims without server verification.

### 4. Realtime events
Firestore listeners can continue to power live order updates.
Write authoritative status transitions through API endpoints or tightly constrained transactions.
Store an append-only event/history record for each transition.

### 5. Admin CMS/configuration
Use database-backed configuration for editable:
- website/app banners and content sections
- category visibility/order
- country/city/service-zone settings
- enabled modules and feature flags
- theme tokens and supported languages
- delivery pricing rules
- merchant onboarding settings

Admin changes content/configuration, not executable code. New application logic still requires a code release.

## Logical modules
1. Identity & access
2. Country/city/zone management
3. Merchant, branch and staff management
4. Catalog, variants, inventory and pricing
5. Restaurant menus and modifier groups
6. Cart, checkout and order orchestration
7. Dispatch, rider availability and tracking
8. Payments, COD, wallet, ledger and settlement
9. Notifications and customer support
10. CMS, app configuration and feature flags
11. Analytics, audit logs and compliance

## Global readiness
Represent money as integer minor units plus ISO currency code (for example, BDT with poisha precision where needed). Never assume every country uses two decimal places.
Store timestamps in UTC; render local timezone per country/city.
Use ISO country codes and locale identifiers.
Keep address structure flexible by country.
Use provider adapters for payment gateways, maps, SMS and international carriers.

## Technology decision
Continue with Firebase + Cloudflare for the first implementation because it matches the supplied codebase and reduces unnecessary rewrites. Re-evaluate database technology only if future workload/transaction/reporting requirements justify it.
