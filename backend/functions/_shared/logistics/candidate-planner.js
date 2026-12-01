/**
 * Phase 13D — deterministic, fail-closed candidate ranking core.
 * This is deliberately a pure planner: callers must load authoritative rider,
 * presence, assignment-index and pickup-location data before invoking it.
 * It does not create offers or mutate Firestore.
 */
const MAX_LOCATION_AGE_MS = 120_000;

function validCoordinates(value) {
  return value && Number.isFinite(value.latitude) && value.latitude >= -90 && value.latitude <= 90
    && Number.isFinite(value.longitude) && value.longitude >= -180 && value.longitude <= 180;
}

function millis(value) {
  if (typeof value?.toDate === "function") return value.toDate().getTime();
  if (value instanceof Date) return value.getTime();
  return Date.parse(value);
}

export function distanceKm(a, b) {
  if (!validCoordinates(a) || !validCoordinates(b)) return Infinity;
  const rad = degrees => degrees * Math.PI / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const lat1 = rad(a.latitude);
  const lat2 = rad(b.latitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6371.0088 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Input candidates: [{ rider, presence, activeCount, hasPendingOffer, lastOfferedAt }].
 * Returns a ranked list plus stable exclusion reasons. Missing pickup GPS or service
 * area is never silently treated as a match.
 */
export function planRiderCandidates({ pickupLocation, serviceAreaId = null, candidates = [], maxActiveOrders = 1, dispatchRadiusKm = 10, previousRiderUid = null, now = new Date() } = {}) {
  if (!validCoordinates(pickupLocation)) return { ok: false, reason: "missing_or_invalid_pickup_location", candidates: [], excluded: [] };
  if (!Number.isInteger(maxActiveOrders) || maxActiveOrders < 1 || maxActiveOrders > 20) return { ok: false, reason: "invalid_capacity_setting", candidates: [], excluded: [] };
  if (!Number.isFinite(dispatchRadiusKm) || dispatchRadiusKm < 1 || dispatchRadiusKm > 100) return { ok: false, reason: "invalid_dispatch_radius", candidates: [], excluded: [] };

  const nowMs = millis(now);
  const eligible = [];
  const excluded = [];
  for (const item of candidates) {
    const rider = item?.rider || {};
    const uid = rider.riderUid;
    let reason = null;
    const locationTime = millis(item?.presence?.locationUpdatedAt);
    const age = nowMs - locationTime;
    if (!uid) reason = "missing_rider_uid";
    else if (uid === previousRiderUid) reason = "previous_rider_in_current_cycle";
    else if (rider.status !== "active" || rider.online !== true || rider.verification?.status && rider.verification.status !== "approved") reason = "rider_not_approved_and_online";
    else if (item?.presence?.online !== true) reason = "presence_offline";
    else if (!Number.isFinite(age) || age < 0 || age > MAX_LOCATION_AGE_MS) reason = "stale_or_missing_gps";
    else if (!validCoordinates(item.presence.location)) reason = "invalid_rider_gps";
    else if (item.hasPendingOffer === true) reason = "pending_offer_exists";
    else if (!Number.isInteger(item.activeCount) || item.activeCount < 0 || item.activeCount >= maxActiveOrders) reason = "active_capacity_reached_or_unknown";
    else if (serviceAreaId && (!Array.isArray(rider.serviceAreaIds) || !rider.serviceAreaIds.includes(serviceAreaId))) reason = "service_area_mismatch";

    if (reason) { excluded.push({ riderUid: uid || null, reason }); continue; }
    const distance = distanceKm(pickupLocation, item.presence.location);
    if (distance > dispatchRadiusKm) { excluded.push({ riderUid: uid, reason: "outside_dispatch_radius", distanceKm: Number(distance.toFixed(3)) }); continue; }
    eligible.push({ riderUid: uid, distanceKm: Number(distance.toFixed(3)), activeCount: item.activeCount, lastOfferedAt: millis(item.lastOfferedAt) || 0 });
  }

  eligible.sort((a, b) => a.distanceKm - b.distanceKm || a.activeCount - b.activeCount || a.lastOfferedAt - b.lastOfferedAt || a.riderUid.localeCompare(b.riderUid));
  return { ok: true, reason: eligible.length ? null : "no_eligible_rider", candidates: eligible, excluded };
}
