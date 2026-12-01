export function encodeValue(value) {
  if (value === null) return { nullValue: null };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("Firestore numbers must be finite.");
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  if (typeof value === "object") {
    const fields = {};
    for (const [key, item] of Object.entries(value)) {
      if (item !== undefined) fields[key] = encodeValue(item);
    }
    return { mapValue: { fields } };
  }
  throw new TypeError(`Unsupported Firestore value type: ${typeof value}`);
}

export function encodeFields(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new TypeError("Firestore document data must be an object.");
  }
  const fields = {};
  for (const [key, value] of Object.entries(data)) {
    if (!key || key.includes("/") || key.startsWith("__")) {
      throw new TypeError(`Invalid Firestore field name: ${key}`);
    }
    if (value !== undefined) fields[key] = encodeValue(value);
  }
  return fields;
}

export function decodeValue(value) {
  if (!value || typeof value !== "object") return null;
  if ("nullValue" in value) return null;
  if ("stringValue" in value) return value.stringValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("timestampValue" in value) return value.timestampValue;
  if ("bytesValue" in value) return value.bytesValue;
  if ("referenceValue" in value) return value.referenceValue;
  if ("geoPointValue" in value) return value.geoPointValue;
  if ("arrayValue" in value) return (value.arrayValue.values || []).map(decodeValue);
  if ("mapValue" in value) return decodeFields(value.mapValue.fields || {});
  return null;
}

export function decodeFields(fields = {}) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, decodeValue(value)]));
}

export function decodeDocument(document) {
  if (!document) return null;
  const name = document.name || "";
  const id = name.split("/").at(-1) || null;
  return { id, name, createTime: document.createTime || null, updateTime: document.updateTime || null, ...decodeFields(document.fields) };
}
