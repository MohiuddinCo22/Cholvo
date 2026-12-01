import test from "node:test";
import assert from "node:assert/strict";
import { getOfferExpiry } from "../functions/_shared/logistics/service.js";

test("Phase 13B: offer expiry defaults to the approved 20 seconds", () => {
  const start = new Date("2026-11-28T06:00:00.000Z");
  assert.equal(getOfferExpiry(start).toISOString(), "2026-11-28T06:00:20.000Z");
});

test("Phase 13B: offer expiry follows Admin-configured timeout", () => {
  const start = new Date("2026-11-28T06:00:00.000Z");
  assert.equal(getOfferExpiry(start, { offerTimeoutSeconds: 35 }).toISOString(), "2026-11-28T06:00:35.000Z");
});

test("Phase 13B: invalid timeout safely falls back to 20 seconds", () => {
  const start = new Date("2026-11-28T06:00:00.000Z");
  for (const offerTimeoutSeconds of [9, 121, 20.5, "30"]) {
    assert.equal(getOfferExpiry(start, { offerTimeoutSeconds }).toISOString(), "2026-11-28T06:00:20.000Z");
  }
});
