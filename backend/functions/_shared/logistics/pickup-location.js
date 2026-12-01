/**
 * Phase 13E — canonical dispatch pickup contract.
 * Accepted shape: { pickupLocation: { latitude, longitude }, serviceAreaId }.
 * Address strings are display/routing text only and are NEVER geocoded here.
 */
function validCoordinates(value) {
  return !!value && Number.isFinite(value.latitude) && value.latitude >= -90 && value.latitude <= 90
    && Number.isFinite(value.longitude) && value.longitude >= -180 && value.longitude <= 180;
}

function result(record, source, id) {
  if (!validCoordinates(record?.pickupLocation)) {
    return { ok: false, reason: "missing_or_invalid_pickup_location", source, sourceId: id || null };
  }
  const serviceAreaId = typeof record.serviceAreaId === "string" && record.serviceAreaId.trim()
    ? record.serviceAreaId.trim() : null;
  return {
    ok: true,
    source,
    sourceId: id || null,
    pickupLocation: {
      latitude: record.pickupLocation.latitude,
      longitude: record.pickupLocation.longitude
    },
    serviceAreaId
  };
}

/** Resolve only explicit, persisted canonical fields; never infer GPS from addresses. */
export function resolveDispatchPickup({ source, legacyOrder = null, branch = null } = {}) {
  if (source === "merchant_order") return result(branch, "merchant_branch", branch?.branchId);
  if (source === "legacy_order") return result(legacyOrder, "legacy_order", legacyOrder?.tn || legacyOrder?.trackingNumber);
  return { ok: false, reason: "unsupported_order_source", source: source || null, sourceId: null };
}

export function parsePickupLocationInput(value) {
  if (value == null) return null;
  if (!validCoordinates(value)) {
    const error = new Error("pickupLocation must contain valid latitude and longitude.");
    error.status = 400;
    error.code = "INVALID_PICKUP_LOCATION";
    throw error;
  }
  return { latitude: value.latitude, longitude: value.longitude };
}
