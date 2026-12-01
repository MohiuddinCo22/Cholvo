# CHOLVO Phase 13D — Rider Candidate Selection Core

## Implemented
- Added a pure, deterministic candidate planner in `backend/functions/_shared/logistics/candidate-planner.js`.
- Fails closed when pickup coordinates are missing/invalid or dispatch settings are invalid.
- Eligibility checks: rider active + online + approved, presence online, GPS age <= 120 seconds, valid rider coordinates, no pending offer, known active assignment count below the configured capacity, optional service-area match, and configured dispatch radius.
- Excludes the previous rider in the same retry cycle.
- Ranks eligible riders by distance, then active workload, then oldest offer time, then stable UID tie-break.
- Added five tests for missing pickup GPS, eligibility exclusions, service-area/radius/ranking, retry exclusion and distance calculation.

## Important integration boundary
This phase adds the tested selection core only. It does **not** query Firestore, claim `dispatchJobs`, create rider offers, or connect the planner to the timeout watchdog. That is deliberate: current source inspection shows that canonical customer dropoff coordinates exist, but merchant branch pickup coordinates are not guaranteed by the branch schema, and legacy parcel/food pickup values are currently address strings (`vendor`/`from`/`pickup`) without a normalized coordinate contract. Guessing coordinates would risk dispatching to the wrong rider.

## Required before wiring live dispatch
1. Add and validate canonical pickup coordinates + service-area ID for each source: legacy parcel, legacy food, and merchant branch orders.
2. Load rider documents, `riderPresence`, `riderActiveAssignments`, and pending offers from Firestore with bounded pagination.
3. Add durable job claiming/lease and atomic offer creation so concurrent workers cannot offer the same order twice.
4. Add sequential offer progression and retry-cycle history; connect `needs_candidate` jobs to the planner.
5. Add Admin waiting-queue visibility and staging tests.

## Safety
- No live Firebase/Cloudflare calls were made.
- No secrets, production data, or deployment settings were changed.
- Automatic dispatch remains disabled / not operational until integration and staging verification are complete.
