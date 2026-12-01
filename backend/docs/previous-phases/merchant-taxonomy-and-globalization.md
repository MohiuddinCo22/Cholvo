# Merchant Taxonomy and International Readiness — v1

## Business type registry
Use stable machine codes; localized labels are editable translations.

- `restaurant` — menus, modifier groups, prep time
- `grocery` — weighted/variable products, substitutions, inventory
- `pharmacy` — regulated product metadata and prescription workflow where legally required
- `fashion` — size/color variants and returns
- `electronics` — SKU, warranty and serial/IMEI handling where applicable
- `beauty` — product catalog, variants and batch/expiry where applicable
- `surgical_medical` — product catalog with applicable compliance metadata
- `rental` — rentable assets, availability calendar, deposits, rental periods and return inspection
- `house_rental` — listing/lead/booking workflow; not a normal parcel checkout
- `general_retail` — standard catalog and inventory
- `service_provider` — service slots/appointments, not necessarily physical delivery

Do not use a single generic checkout rule for all types. Keep vertical-specific constraints behind capability flags and typed validation.

## Global reference data
- `countries/{ISO-3166-1-alpha-2}`: enabled, default currency, locales, timezone policy
- `currencies/{ISO-4217}`: minor-unit exponent, display metadata, enabled
- `languages/{BCP-47}`: locale, direction, enabled
- `cities/{cityId}`: countryCode, timezone, service state
- `serviceZones/{zoneId}`: cityId, geometry reference, pricing profile, operational hours

## Money and time
- Store money as integer minor units plus currency code. Read currency exponent from the currency registry; do not assume every currency has two decimal places.
- Never add or compare amounts from different currencies without an explicit FX quote and conversion record.
- Store event timestamps in UTC; store business timezone on city/zone and render locally.
- Preserve original transaction currency and amount on every payment and ledger entry.

## Address and language
- Address fields must be country-aware and extensible; do not require Bangladesh-specific district/postcode fields globally.
- Store locale preferences as BCP-47 tags, e.g. `bn-BD`, `en-US`.
- Translation documents should use stable keys, not translated text as identifiers.
