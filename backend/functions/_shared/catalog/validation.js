import { httpError, requireDocumentId, requireObject, requireString } from "../phase7/validation.js";

const CURRENCIES = new Set(["BDT", "USD", "INR", "AED", "SAR"]);
const CATEGORY_TYPES = new Set(["product", "food", "service", "rental"]);
const PRODUCT_STATUSES = new Set(["draft", "active", "inactive"]);

export function parseCategory(body, partial = false) {
  requireObject(body);
  const allowed = new Set(["name", "slug", "type", "parentId", "description", "sortOrder", "active", "translations"]);
  for (const key of Object.keys(body)) if (!allowed.has(key)) throw httpError(400, "FIELD_NOT_ALLOWED", `${key} cannot be changed.`);
  const out = {};
  if (!partial || "name" in body) out.name = requireString(body.name, "name", { max: 100 });
  if (!partial || "slug" in body) out.slug = requireString(body.slug, "slug", { max: 100, pattern: /^[a-z0-9]+(?:-[a-z0-9]+)*$/ });
  if (!partial || "type" in body) {
    out.type = requireString(body.type, "type", { max: 20 });
    if (!CATEGORY_TYPES.has(out.type)) throw httpError(400, "INVALID_CATEGORY_TYPE", "Category type is not supported.");
  }
  if ("parentId" in body) out.parentId = body.parentId === null ? null : requireDocumentId(body.parentId, "parentId");
  else if (!partial) out.parentId = null;
  if ("description" in body) out.description = requireString(body.description, "description", { max: 500 });
  if ("sortOrder" in body) {
    if (!Number.isInteger(body.sortOrder) || body.sortOrder < 0 || body.sortOrder > 100000) throw httpError(400, "INVALID_INPUT", "sortOrder must be a non-negative integer.");
    out.sortOrder = body.sortOrder;
  } else if (!partial) out.sortOrder = 0;
  if ("active" in body) {
    if (typeof body.active !== "boolean") throw httpError(400, "INVALID_INPUT", "active must be a boolean.");
    out.active = body.active;
  }
  if ("translations" in body) {
    if (!body.translations || typeof body.translations !== "object" || Array.isArray(body.translations) || Object.keys(body.translations).length > 12) throw httpError(400, "INVALID_INPUT", "translations must be a small language map.");
    const translations = {};
    for (const [locale, value] of Object.entries(body.translations)) translations[requireString(locale, "locale", { max: 12, pattern: /^[a-z]{2}(?:-[A-Z]{2})?$/ })] = requireString(value, `translations.${locale}`, { max: 100 });
    out.translations = translations;
  }
  if (partial && !Object.keys(out).length) throw httpError(400, "EMPTY_PATCH", "At least one category field is required.");
  return out;
}

export function parseProduct(body, partial = false) {
  requireObject(body);
  const allowed = new Set(["merchantId", "branchId", "categoryId", "name", "description", "sku", "imageUrls", "price", "currencyCode", "status", "productType", "isAvailable"]);
  for (const key of Object.keys(body)) if (!allowed.has(key)) throw httpError(400, "FIELD_NOT_ALLOWED", `${key} cannot be changed.`);
  const out = {};
  for (const key of ["merchantId", "branchId", "categoryId"]) if (!partial || key in body) out[key] = requireDocumentId(body[key], key);
  if (!partial || "name" in body) out.name = requireString(body.name, "name", { max: 160 });
  if ("description" in body) out.description = requireString(body.description, "description", { max: 2000 });
  if ("sku" in body) out.sku = requireString(body.sku, "sku", { max: 64, pattern: /^[A-Za-z0-9._-]+$/ });
  if ("imageUrls" in body) {
    if (!Array.isArray(body.imageUrls) || body.imageUrls.length > 8 || body.imageUrls.some(x => typeof x !== "string" || x.length > 2048 || !/^https:\/\//i.test(x))) throw httpError(400, "INVALID_INPUT", "imageUrls must contain up to 8 HTTPS URLs.");
    out.imageUrls = body.imageUrls;
  }
  if (!partial || "price" in body) {
    if (typeof body.price !== "number" || !Number.isFinite(body.price) || body.price < 0 || body.price > 100000000) throw httpError(400, "INVALID_PRICE", "price must be a valid non-negative amount.");
    out.price = Math.round(body.price * 100) / 100;
  }
  if (!partial || "currencyCode" in body) {
    out.currencyCode = requireString(body.currencyCode, "currencyCode", { min: 3, max: 3 });
    if (!CURRENCIES.has(out.currencyCode)) throw httpError(400, "INVALID_CURRENCY", "currencyCode is not supported.");
  }
  if ("status" in body) {
    out.status = requireString(body.status, "status", { max: 20 });
    if (!PRODUCT_STATUSES.has(out.status)) throw httpError(400, "INVALID_PRODUCT_STATUS", "Product status is not supported.");
  } else if (!partial) out.status = "draft";
  if ("productType" in body) {
    out.productType = requireString(body.productType, "productType", { max: 24 });
    if (!["physical", "food", "service", "rental"].includes(out.productType)) throw httpError(400, "INVALID_PRODUCT_TYPE", "productType is not supported.");
  }
  if ("isAvailable" in body) {
    if (typeof body.isAvailable !== "boolean") throw httpError(400, "INVALID_INPUT", "isAvailable must be a boolean.");
    out.isAvailable = body.isAvailable;
  } else if (!partial) out.isAvailable = true;
  if (partial && !Object.keys(out).length) throw httpError(400, "EMPTY_PATCH", "At least one product field is required.");
  return out;
}

export function parseVariant(body, partial = false) {
  requireObject(body);
  const allowed = new Set(["sku", "name", "options", "price", "currencyCode", "active"]);
  for (const key of Object.keys(body)) if (!allowed.has(key)) throw httpError(400, "FIELD_NOT_ALLOWED", `${key} cannot be changed.`);
  const out = {};
  if (!partial || "sku" in body) out.sku = requireString(body.sku, "sku", { max: 64, pattern: /^[A-Za-z0-9._-]+$/ });
  if (!partial || "name" in body) out.name = requireString(body.name, "name", { max: 100 });
  if ("options" in body) {
    if (!body.options || typeof body.options !== "object" || Array.isArray(body.options) || Object.keys(body.options).length > 12) throw httpError(400, "INVALID_INPUT", "options must be a small object.");
    out.options = body.options;
  }
  if (!partial || "price" in body) {
    if (typeof body.price !== "number" || !Number.isFinite(body.price) || body.price < 0 || body.price > 100000000) throw httpError(400, "INVALID_PRICE", "price must be a valid non-negative amount.");
    out.price = Math.round(body.price * 100) / 100;
  }
  if (!partial || "currencyCode" in body) {
    out.currencyCode = requireString(body.currencyCode, "currencyCode", { min: 3, max: 3 });
    if (!CURRENCIES.has(out.currencyCode)) throw httpError(400, "INVALID_CURRENCY", "currencyCode is not supported.");
  }
  if ("active" in body) {
    if (typeof body.active !== "boolean") throw httpError(400, "INVALID_INPUT", "active must be a boolean.");
    out.active = body.active;
  } else if (!partial) out.active = true;
  if (partial && !Object.keys(out).length) throw httpError(400, "EMPTY_PATCH", "At least one variant field is required.");
  return out;
}

export function parseInventoryAdjustment(body) {
  requireObject(body);
  const allowed = new Set(["merchantId", "branchId", "productId", "variantId", "delta", "reason"]);
  for (const key of Object.keys(body)) if (!allowed.has(key)) throw httpError(400, "FIELD_NOT_ALLOWED", `${key} cannot be changed.`);
  const merchantId = requireDocumentId(body.merchantId, "merchantId");
  const branchId = requireDocumentId(body.branchId, "branchId");
  const productId = requireDocumentId(body.productId, "productId");
  const variantId = body.variantId == null ? null : requireDocumentId(body.variantId, "variantId");
  if (!Number.isInteger(body.delta) || body.delta === 0 || Math.abs(body.delta) > 1000000) throw httpError(400, "INVALID_STOCK_DELTA", "delta must be a non-zero integer within the allowed range.");
  const reason = requireString(body.reason, "reason", { max: 200 });
  return { merchantId, branchId, productId, variantId, delta: body.delta, reason };
}
