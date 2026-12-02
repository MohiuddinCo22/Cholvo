const EPSILON = 1e-10;

function validPoint(point) {
  return point && Number.isFinite(point.latitude) && point.latitude >= -90 && point.latitude <= 90
    && Number.isFinite(point.longitude) && point.longitude >= -180 && point.longitude <= 180;
}

function samePosition(a, b) {
  return Math.abs(a[0] - b[0]) <= EPSILON && Math.abs(a[1] - b[1]) <= EPSILON;
}

function validPosition(position) {
  return Array.isArray(position) && position.length >= 2
    && Number.isFinite(position[0]) && position[0] >= -180 && position[0] <= 180
    && Number.isFinite(position[1]) && position[1] >= -90 && position[1] <= 90;
}

function validRing(ring) {
  return Array.isArray(ring) && ring.length >= 4 && ring.every(validPosition)
    && samePosition(ring[0], ring[ring.length - 1]);
}

function validPolygon(polygon) {
  return Array.isArray(polygon) && polygon.length > 0 && polygon.every(validRing);
}

export function isValidServiceZoneGeometry(geometry) {
  if (!geometry || typeof geometry !== "object") return false;
  if (geometry.type === "Polygon") return validPolygon(geometry.coordinates);
  if (geometry.type === "MultiPolygon") {
    return Array.isArray(geometry.coordinates) && geometry.coordinates.length > 0
      && geometry.coordinates.every(validPolygon);
  }
  return false;
}

function pointOnSegment(point, start, end) {
  const [x, y] = point;
  const [x1, y1] = start;
  const [x2, y2] = end;
  const cross = (x - x1) * (y2 - y1) - (y - y1) * (x2 - x1);
  if (Math.abs(cross) > EPSILON) return false;
  const dot = (x - x1) * (x2 - x1) + (y - y1) * (y2 - y1);
  if (dot < -EPSILON) return false;
  const lengthSquared = (x2 - x1) ** 2 + (y2 - y1) ** 2;
  if (lengthSquared <= EPSILON) {
    return Math.abs(x - x1) <= EPSILON && Math.abs(y - y1) <= EPSILON;
  }
  return dot <= lengthSquared + EPSILON;
}

// GeoJSON positions use [longitude, latitude].
function pointInRing(point, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j];
    const b = ring[i];
    if (pointOnSegment(point, a, b)) return true;
    const intersects = ((a[1] > point[1]) !== (b[1] > point[1]))
      && (point[0] < ((b[0] - a[0]) * (point[1] - a[1])) / (b[1] - a[1]) + a[0]);
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInPolygon(point, polygon) {
  if (!pointInRing(point, polygon[0])) return false;
  // A hole's interior and boundary are both outside the service zone.
  for (const hole of polygon.slice(1)) {
    if (pointInRing(point, hole)) return false;
  }
  return true;
}

/**
 * Checks a customer GPS point against a GeoJSON Polygon or MultiPolygon.
 * Polygon boundaries count as inside; holes count as outside.
 * Invalid or unsupported geometry fails closed.
 */
export function pointInServiceZone(point, geometry) {
  if (!validPoint(point) || !isValidServiceZoneGeometry(geometry)) return false;
  const position = [point.longitude, point.latitude];
  if (geometry.type === "Polygon") return pointInPolygon(position, geometry.coordinates);
  return geometry.coordinates.some(polygon => pointInPolygon(position, polygon));
}
