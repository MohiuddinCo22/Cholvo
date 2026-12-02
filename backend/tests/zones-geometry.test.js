import test from "node:test";
import assert from "node:assert/strict";
import { isValidServiceZoneGeometry, pointInServiceZone } from "../functions/_shared/zones/geometry.js";

const square = {
  type: "Polygon",
  coordinates: [[
    [91.7, 22.3], [91.8, 22.3], [91.8, 22.4], [91.7, 22.4], [91.7, 22.3]
  ]]
};

test("service zone geometry accepts a valid GeoJSON Polygon", () => {
  assert.equal(isValidServiceZoneGeometry(square), true);
});

test("point lookup detects inside, outside and boundary coordinates", () => {
  assert.equal(pointInServiceZone({ latitude: 22.35, longitude: 91.75 }, square), true);
  assert.equal(pointInServiceZone({ latitude: 22.45, longitude: 91.75 }, square), false);
  assert.equal(pointInServiceZone({ latitude: 22.3, longitude: 91.75 }, square), true);
});

test("service zone supports GeoJSON MultiPolygon", () => {
  const geometry = {
    type: "MultiPolygon",
    coordinates: [
      square.coordinates,
      [[[91.9, 22.3], [92.0, 22.3], [92.0, 22.4], [91.9, 22.4], [91.9, 22.3]]]
    ]
  };
  assert.equal(pointInServiceZone({ latitude: 22.35, longitude: 91.95 }, geometry), true);
  assert.equal(pointInServiceZone({ latitude: 22.35, longitude: 91.85 }, geometry), false);
});

test("polygon holes and their boundaries are excluded", () => {
  const withHole = {
    type: "Polygon",
    coordinates: [
      square.coordinates[0],
      [[91.74, 22.34], [91.76, 22.34], [91.76, 22.36], [91.74, 22.36], [91.74, 22.34]]
    ]
  };
  assert.equal(pointInServiceZone({ latitude: 22.32, longitude: 91.72 }, withHole), true);
  assert.equal(pointInServiceZone({ latitude: 22.35, longitude: 91.75 }, withHole), false);
  assert.equal(pointInServiceZone({ latitude: 22.34, longitude: 91.75 }, withHole), false);
});

test("invalid coordinates and malformed GeoJSON fail closed", () => {
  assert.equal(pointInServiceZone({ latitude: 91, longitude: 91.75 }, square), false);
  assert.equal(pointInServiceZone({ latitude: 22.35, longitude: 181 }, square), false);
  assert.equal(pointInServiceZone({ latitude: 22.35, longitude: 91.75 }, { type: "Circle", coordinates: [] }), false);
  assert.equal(isValidServiceZoneGeometry({ type: "Polygon", coordinates: [[[91.7, 22.3], [91.8, 22.3]]] }), false);
});
