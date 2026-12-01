// Phase 13F — admin-controlled canonical pickup GPS updates.
import { runTransaction } from "../firestore/transaction.js";
import { createAuditEvent } from "../audit.js";
import { parsePickupLocationInput } from "../logistics/pickup-location.js";
import { httpError, requireObject, requireString } from "../phase7/validation.js";

const ADMIN_ROLES = new Set(["admin", "super_admin"]);
const ID = /^[A-Za-z0-9_-]{4,128}$/;
const TRACKING = /^CHV-[A-Z0-9]{4,12}$/i;
function requireAdmin(user) {
  if (!user?.uid) throw httpError(401, "UNAUTHENTICATED", "Authentication required.");
  if (!ADMIN_ROLES.has(user.role)) throw httpError(403, "ADMIN_ONLY", "Admin access is required.");
}

export async function updateAdminPickupLocation(env, user, body, options = {}) {
  requireAdmin(user);
  requireObject(body);
  const allowed = new Set(["targetType", "targetId", "pickupLocation", "serviceAreaId"]);
  if (Object.keys(body).some(key => !allowed.has(key))) throw httpError(400, "FIELD_NOT_ALLOWED", "Only targetType, targetId, pickupLocation and serviceAreaId may be supplied.");
  const targetType = requireString(body.targetType, "targetType", { max: 24 });
  if (!["legacy_order", "merchant_branch", "legacy_restaurant"].includes(targetType)) throw httpError(400, "INVALID_TARGET_TYPE", "targetType must be legacy_order, merchant_branch or legacy_restaurant.");
  const targetId = requireString(body.targetId, "targetId", { min: 4, max: 128 });
  if (!(targetType === "legacy_order" ? TRACKING.test(targetId) : ID.test(targetId))) throw httpError(400, "INVALID_TARGET_ID", "The target ID format is invalid.");
  const pickupLocation = parsePickupLocationInput(body.pickupLocation);
  if (!pickupLocation) throw httpError(400, "INVALID_PICKUP_LOCATION", "A valid pickupLocation is required.");
  const serviceAreaIdProvided = Object.prototype.hasOwnProperty.call(body, "serviceAreaId");
  const requestedServiceAreaId = !serviceAreaIdProvided || body.serviceAreaId == null || body.serviceAreaId === "" ? null : requireString(body.serviceAreaId, "serviceAreaId", { max: 80 });
  if (requestedServiceAreaId && !/^[A-Za-z0-9_-]+$/.test(requestedServiceAreaId)) throw httpError(400, "INVALID_SERVICE_AREA", "serviceAreaId contains unsupported characters.");

  const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const path = targetType === "legacy_order" ? `orders/${targetId}` : targetType === "merchant_branch" ? `branches/${targetId}` : `restaurants/${targetId}`;
    const target = await tx.get(path);
    if (!target) throw httpError(404, targetType === "legacy_order" ? "ORDER_NOT_FOUND" : targetType === "merchant_branch" ? "BRANCH_NOT_FOUND" : "RESTAURANT_NOT_FOUND", "The selected pickup record was not found.");
    if (targetType === "legacy_order") {
      if (target.riderId || target.deliveryId) throw httpError(409, "ORDER_ALREADY_ASSIGNED", "Pickup GPS cannot be changed after a rider has been assigned.");
      if (["Dropped Off", "Delivered", "Cancelled", "Returned"].includes(target.status)) throw httpError(409, "ORDER_TERMINAL", "Pickup GPS cannot be changed for a completed or cancelled order.");
    }
    const serviceAreaId = serviceAreaIdProvided ? requestedServiceAreaId : (target.serviceAreaId || null);
    if (serviceAreaId) {
      const area = await tx.get(`serviceZones/${serviceAreaId}`);
      if (!area || area.active === false) throw httpError(400, "SERVICE_AREA_NOT_FOUND", "The selected service area does not exist or is inactive.");
    }
    const timestamp = new Date();
    const patch = { pickupLocation, serviceAreaId, pickupLocationUpdatedAt: timestamp, pickupLocationUpdatedBy: user.uid, updatedAt: timestamp };
    tx.patch(path, patch);
    createAuditEvent(tx, { actorUid: user.uid, actorRole: user.role, action: "dispatch.pickup_location.update", targetType, targetId, metadata: { hasServiceArea: Boolean(serviceAreaId), latitude: pickupLocation.latitude, longitude: pickupLocation.longitude } });
    return { ok: true, targetType, targetId, pickupLocation, serviceAreaId, updatedAt: timestamp };
  }, options);
}
