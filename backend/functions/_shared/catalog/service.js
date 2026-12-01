import { FirestoreRestClient } from "../firestore/client.js";
import { runTransaction } from "../firestore/transaction.js";
import { runIdempotent } from "../firestore/idempotency.js";
import { createAuditEvent } from "../audit.js";
import { httpError, requireDocumentId, requireString, requireObject } from "../phase7/validation.js";
import { parseCategory, parseInventoryAdjustment, parseProduct, parseVariant } from "./validation.js";

const now = () => new Date();
const newId = () => crypto.randomUUID().replaceAll("-", "");
async function idempotencyScope(prefix, ...parts) {
  const raw = parts.join("\n");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  const hash = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
  return `${prefix}:${hash}`;
}
const adminRoles = new Set(["super_admin", "admin"]);

function actor(user) {
  if (!user || typeof user.uid !== "string" || !user.uid) throw httpError(401, "UNAUTHENTICATED", "Authentication required.");
  return user.uid;
}
function requireCatalogAdmin(user) {
  if (!adminRoles.has(user?.role) && !user?.permissions?.includes("catalog.category.manage")) throw httpError(403, "PERMISSION_DENIED", "Catalog category administration permission is required.");
}
async function listCollection(env, path, options = {}) {
  if (options.listCollection) return options.listCollection(path, options.query || {});
  const client = options.client || new FirestoreRestClient(env, options);
  return client.list(path, options.query || {});
}
async function getDocument(env, path, options = {}) {
  if (options.getDocument) return options.getDocument(path);
  const client = options.client || new FirestoreRestClient(env, options);
  return client.get(path);
}
async function requireMerchantCatalogAccess(tx, user, merchantId) {
  const uid = actor(user);
  const merchant = await tx.get(`merchants/${merchantId}`);
  if (!merchant) throw httpError(404, "MERCHANT_NOT_FOUND", "Merchant was not found.");
  if (merchant.ownerUid !== uid) {
    const membership = await tx.get(`merchantStaff/${merchantId}_${uid}`);
    if (!membership?.active || !Array.isArray(membership.permissions) || !membership.permissions.includes("catalog.manage")) {
      throw httpError(403, "CATALOG_SCOPE_DENIED", "You do not have catalog management permission for this merchant.");
    }
  }
  if (merchant.status !== "active") throw httpError(409, "MERCHANT_NOT_ACTIVE", "Catalog changes require an active merchant account.");
  return merchant;
}
async function requireBranch(tx, merchantId, branchId) {
  const branch = await tx.get(`branches/${branchId}`);
  if (!branch || branch.merchantId !== merchantId || branch.active !== true) throw httpError(404, "BRANCH_NOT_FOUND", "An active branch belonging to this merchant was not found.");
  return branch;
}

export async function listCategories(env, user, query = {}, options = {}) {
  const filters = [];
  if (query.type) filters.push({ field: "type", op: "EQUAL", value: query.type });
  const rows = await listCollection(env, "categories", { ...options, query: { filters, pageSize: 100 } });
  return rows.filter(row => (adminRoles.has(user?.role) || user?.permissions?.includes("catalog.category.manage")) || row.active === true).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
}

export async function createCategory(env, user, body, idempotency, options = {}) {
  actor(user); requireCatalogAdmin(user);
  const input = parseCategory(body);
  if (!idempotency?.key || !idempotency?.requestHash) throw httpError(400, "IDEMPOTENCY_REQUIRED", "Idempotency-Key and request hash are required.");
  const categoryId = newId(); const run = options.runIdempotent || runIdempotent;
  return run(env, { scope: await idempotencyScope("catalog.category.create", user.uid), key: idempotency.key, requestHash: idempotency.requestHash, actorUid: user.uid }, async tx => {
    if (input.parentId) {
      const parent = await tx.get(`categories/${input.parentId}`);
      if (!parent || !parent.active) throw httpError(400, "INVALID_PARENT_CATEGORY", "An active parent category was not found.");
    }
    const timestamp = now();
    const category = { schemaVersion: 1, categoryId, ...input, active: input.active ?? true, createdAt: timestamp, updatedAt: timestamp };
    tx.create(`categories/${categoryId}`, category);
    createAuditEvent(tx, { actorUid: user.uid, actorRole: user.role, action: "catalog.category.create", targetType: "category", targetId: categoryId, metadata: { type: category.type, slug: category.slug } });
    return { status: 201, body: { ok: true, category } };
  }, options);
}

export async function updateCategory(env, user, categoryId, body, options = {}) {
  actor(user); requireCatalogAdmin(user); requireDocumentId(categoryId, "categoryId");
  const patch = parseCategory(body, true); const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const path = `categories/${categoryId}`; const current = await tx.get(path);
    if (!current) throw httpError(404, "CATEGORY_NOT_FOUND", "Category was not found.");
    if (patch.parentId) {
      if (patch.parentId === categoryId) throw httpError(400, "CATEGORY_CYCLE", "A category cannot be its own parent.");
      const parent = await tx.get(`categories/${patch.parentId}`);
      if (!parent || !parent.active) throw httpError(400, "INVALID_PARENT_CATEGORY", "An active parent category was not found.");
    }
    const next = { ...patch, updatedAt: now() };
    tx.update(path, next);
    createAuditEvent(tx, { actorUid: user.uid, actorRole: user.role, action: "catalog.category.update", targetType: "category", targetId: categoryId, metadata: { fields: Object.keys(patch) } });
    return { ok: true, category: { ...current, ...next } };
  }, options);
}

export async function createProduct(env, user, body, idempotency, options = {}) {
  const uid = actor(user); const input = parseProduct(body);
  if (!idempotency?.key || !idempotency?.requestHash) throw httpError(400, "IDEMPOTENCY_REQUIRED", "Idempotency-Key and request hash are required.");
  const run = options.runIdempotent || runIdempotent; const productId = newId();
  return run(env, { scope: await idempotencyScope("catalog.product.create", uid, input.merchantId), key: idempotency.key, requestHash: idempotency.requestHash, actorUid: uid }, async tx => {
    await requireMerchantCatalogAccess(tx, user, input.merchantId);
    await requireBranch(tx, input.merchantId, input.branchId);
    const category = await tx.get(`categories/${input.categoryId}`);
    if (!category || category.active !== true || !["product", "food", "service", "rental"].includes(category.type)) throw httpError(400, "INVALID_CATEGORY", "An active catalog category is required.");
    const expectedCategoryType = input.productType === "physical" ? "product" : input.productType;
    if (expectedCategoryType && category.type !== expectedCategoryType) throw httpError(400, "CATEGORY_TYPE_MISMATCH", "The selected category does not match the product type.");
    const timestamp = now();
    const product = { schemaVersion: 1, productId, ...input, isAvailable: input.isAvailable ?? true, createdBy: uid, createdAt: timestamp, updatedAt: timestamp };
    tx.create(`products/${productId}`, product);
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role, action: "catalog.product.create", targetType: "product", targetId: productId, metadata: { merchantId: input.merchantId, categoryId: input.categoryId, status: input.status } });
    return { status: 201, body: { ok: true, product } };
  }, options);
}

export async function listProducts(env, user, query = {}, options = {}) {
  const filters = [];
  let publicView = false;
  if (query.merchantId) {
    const merchantId = requireDocumentId(query.merchantId, "merchantId");
    const merchant = await getDocument(env, `merchants/${merchantId}`, options);
    if (!merchant) throw httpError(404, "MERCHANT_NOT_FOUND", "Merchant was not found.");
    if (!adminRoles.has(user?.role)) {
      const member = await getDocument(env, `merchantStaff/${merchantId}_${user?.uid}`, options);
      const allowed = merchant.ownerUid === user?.uid || (member?.active && member.permissions?.includes("catalog.manage"));
      if (!allowed) {
        if (user?.role !== "customer" || merchant.status !== "active") throw httpError(403, "CATALOG_SCOPE_DENIED", "You do not have access to this merchant catalog.");
        publicView = true;
      }
    }
    filters.push({ field: "merchantId", op: "EQUAL", value: merchantId });
  } else if (!adminRoles.has(user?.role) && !user?.permissions?.includes("catalog.read.all")) {
    throw httpError(400, "MERCHANT_REQUIRED", "merchantId is required for catalog listing.");
  }
  const rows = await listCollection(env, "products", { ...options, query: { filters, pageSize: 100 } });
  if (publicView) {
    const branches = await listCollection(env, "branches", { ...options, query: { filters: [{ field: "merchantId", op: "EQUAL", value: query.merchantId }], pageSize: 100 } });
    const activeBranchIds = new Set(branches.filter(branch => branch.active === true).map(branch => branch.branchId));
    return rows.filter(row => row.status === "active" && row.isAvailable === true && activeBranchIds.has(row.branchId));
  }
  let result = rows;
  if (query.branchId) result = result.filter(row => row.branchId === query.branchId);
  if (query.status) result = result.filter(row => row.status === query.status);
  return result;
}

export async function updateProduct(env, user, productId, body, options = {}) {
  const uid = actor(user); requireDocumentId(productId, "productId"); const patch = parseProduct(body, true); const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const path = `products/${productId}`; const current = await tx.get(path);
    if (!current) throw httpError(404, "PRODUCT_NOT_FOUND", "Product was not found.");
    if (patch.merchantId && patch.merchantId !== current.merchantId) throw httpError(400, "IMMUTABLE_MERCHANT", "A product cannot be transferred to another merchant through this endpoint.");
    await requireMerchantCatalogAccess(tx, user, current.merchantId);
    if (patch.branchId) await requireBranch(tx, current.merchantId, patch.branchId);
    if (patch.categoryId || patch.productType) {
      const category = await tx.get(`categories/${patch.categoryId || current.categoryId}`);
      if (!category || category.active !== true) throw httpError(400, "INVALID_CATEGORY", "An active category is required.");
      const effectiveType = patch.productType || current.productType;
      const expectedCategoryType = effectiveType === "physical" ? "product" : effectiveType;
      if (expectedCategoryType && category.type !== expectedCategoryType) throw httpError(400, "CATEGORY_TYPE_MISMATCH", "The selected category does not match the product type.");
    }
    const next = { ...patch, updatedAt: now() }; tx.update(path, next);
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role, action: "catalog.product.update", targetType: "product", targetId: productId, metadata: { fields: Object.keys(patch) } });
    return { ok: true, product: { ...current, ...next } };
  }, options);
}

export async function archiveProduct(env, user, productId, options = {}) {
  const uid = actor(user); requireDocumentId(productId, "productId"); const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const path = `products/${productId}`; const current = await tx.get(path);
    if (!current) throw httpError(404, "PRODUCT_NOT_FOUND", "Product was not found.");
    await requireMerchantCatalogAccess(tx, user, current.merchantId);
    tx.update(path, { status: "inactive", isAvailable: false, updatedAt: now() });
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role, action: "catalog.product.archive", targetType: "product", targetId: productId, metadata: { merchantId: current.merchantId } });
    return { ok: true, productId, status: "inactive" };
  }, options);
}

export async function createProductVariant(env, user, productId, body, idempotency, options = {}) {
  const uid = actor(user); requireDocumentId(productId, "productId"); const input = parseVariant(body);
  if (!idempotency?.key || !idempotency?.requestHash) throw httpError(400, "IDEMPOTENCY_REQUIRED", "Idempotency-Key and request hash are required.");
  const variantId = newId(); const run = options.runIdempotent || runIdempotent;
  return run(env, { scope: await idempotencyScope("catalog.variant.create", uid, productId), key: idempotency.key, requestHash: idempotency.requestHash, actorUid: uid }, async tx => {
    const product = await tx.get(`products/${productId}`);
    if (!product) throw httpError(404, "PRODUCT_NOT_FOUND", "Product was not found.");
    await requireMerchantCatalogAccess(tx, user, product.merchantId);
    if (input.currencyCode !== product.currencyCode) throw httpError(400, "CURRENCY_MISMATCH", "Variant currency must match the parent product currency.");
    const timestamp = now(); const variant = { schemaVersion: 1, variantId, productId, merchantId: product.merchantId, ...input, createdAt: timestamp, updatedAt: timestamp };
    tx.create(`productVariants/${variantId}`, variant);
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role, action: "catalog.variant.create", targetType: "productVariant", targetId: variantId, metadata: { productId } });
    return { status: 201, body: { ok: true, variant } };
  }, options);
}

export async function listProductVariants(env, user, productId, options = {}) {
  requireDocumentId(productId, "productId");
  const product = await getDocument(env, `products/${productId}`, options);
  if (!product) throw httpError(404, "PRODUCT_NOT_FOUND", "Product was not found.");
  let publicView = false;
  if (!adminRoles.has(user?.role)) {
    const merchant = await getDocument(env, `merchants/${product.merchantId}`, options);
    const membership = await getDocument(env, `merchantStaff/${product.merchantId}_${user.uid}`, options);
    const allowed = merchant?.ownerUid === user.uid || (membership?.active && membership.permissions?.includes("catalog.manage"));
    if (!allowed) {
      if (user?.role !== "customer" || merchant?.status !== "active" || product.status !== "active" || product.isAvailable !== true) throw httpError(403, "CATALOG_SCOPE_DENIED", "You do not have access to this product.");
      const branch = await getDocument(env, `branches/${product.branchId}`, options);
      if (!branch || branch.active !== true) throw httpError(404, "PRODUCT_NOT_FOUND", "Product is not available.");
      publicView = true;
    }
  }
  const variants = await listCollection(env, "productVariants", { ...options, query: { filters: [{ field: "productId", op: "EQUAL", value: productId }], pageSize: 100 } });
  return publicView ? variants.filter(variant => variant.active === true) : variants;
}

export async function updateProductVariant(env, user, variantId, body, options = {}) {
  const uid = actor(user); requireDocumentId(variantId, "variantId"); const patch = parseVariant(body, true); const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const path = `productVariants/${variantId}`; const current = await tx.get(path);
    if (!current) throw httpError(404, "VARIANT_NOT_FOUND", "Product variant was not found.");
    await requireMerchantCatalogAccess(tx, user, current.merchantId);
    if (patch.currencyCode && patch.currencyCode !== current.currencyCode) throw httpError(400, "CURRENCY_MISMATCH", "Variant currency must match the parent product currency.");
    const next = { ...patch, updatedAt: now() }; tx.update(path, next);
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role, action: "catalog.variant.update", targetType: "productVariant", targetId: variantId, metadata: { fields: Object.keys(patch) } });
    return { ok: true, variant: { ...current, ...next } };
  }, options);
}

export async function adjustInventory(env, user, body, idempotency, options = {}) {
  const uid = actor(user); const input = parseInventoryAdjustment(body);
  if (!idempotency?.key || !idempotency?.requestHash) throw httpError(400, "IDEMPOTENCY_REQUIRED", "Idempotency-Key and request hash are required for stock adjustments.");
  const run = options.runIdempotent || runIdempotent; const movementId = newId();
  return run(env, { scope: await idempotencyScope("catalog.inventory.adjust", uid, input.merchantId, input.branchId), key: idempotency.key, requestHash: idempotency.requestHash, actorUid: uid }, async tx => {
    await requireMerchantCatalogAccess(tx, user, input.merchantId);
    await requireBranch(tx, input.merchantId, input.branchId);
    const product = await tx.get(`products/${input.productId}`);
    if (!product || product.merchantId !== input.merchantId || product.branchId !== input.branchId) throw httpError(404, "PRODUCT_NOT_FOUND", "Product was not found for this merchant branch.");
    if (input.variantId) {
      const variant = await tx.get(`productVariants/${input.variantId}`);
      if (!variant || variant.productId !== input.productId || variant.merchantId !== input.merchantId || variant.active !== true) throw httpError(404, "VARIANT_NOT_FOUND", "An active variant belonging to this product was not found.");
    }
    const stockId = `${input.branchId}_${input.productId}_${input.variantId || "base"}`;
    const path = `inventory/${stockId}`; const current = await tx.get(path);
    const onHand = (current?.onHand || 0) + input.delta; const reserved = current?.reserved || 0;
    if (onHand < reserved || onHand < 0) throw httpError(409, "INSUFFICIENT_STOCK", "Stock cannot fall below reserved quantity or zero.");
    const timestamp = now(); const stock = { schemaVersion: 1, stockId, merchantId: input.merchantId, branchId: input.branchId, productId: input.productId, variantId: input.variantId, onHand, reserved, available: onHand - reserved, updatedAt: timestamp, ...(current ? {} : { createdAt: timestamp }) };
    if (current) tx.update(path, stock); else tx.create(path, stock);
    const movement = { schemaVersion: 1, movementId, stockId, merchantId: input.merchantId, branchId: input.branchId, productId: input.productId, variantId: input.variantId, delta: input.delta, reason: input.reason, actorUid: uid, createdAt: timestamp };
    tx.create(`inventoryMovements/${movementId}`, movement);
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role, action: "catalog.inventory.adjust", targetType: "inventory", targetId: stockId, metadata: { delta: input.delta, reason: input.reason } });
    return { status: 200, body: { ok: true, inventory: stock, movement } };
  }, options);
}

export async function listInventory(env, user, merchantId, branchId, options = {}) {
  requireDocumentId(merchantId, "merchantId"); requireDocumentId(branchId, "branchId");
  const rows = await listCollection(env, "inventory", { ...options, query: { filters: [{ field: "merchantId", op: "EQUAL", value: merchantId }], pageSize: 100 } });
  const filtered = rows.filter(row => row.branchId === branchId);
  if (!adminRoles.has(user?.role)) {
    const uid = actor(user);
    const merchant = await getDocument(env, `merchants/${merchantId}`, options);
    const member = await getDocument(env, `merchantStaff/${merchantId}_${uid}`, options);
    if (merchant?.ownerUid !== uid && (!member?.active || !member.permissions?.includes("catalog.manage"))) throw httpError(403, "CATALOG_SCOPE_DENIED", "You do not have access to this inventory.");
  }
  return filtered;
}

export async function createMenu(env, user, body, idempotency, options = {}) {
  const uid = actor(user); requireObject(body);
  if (!idempotency?.key || !idempotency?.requestHash) throw httpError(400, "IDEMPOTENCY_REQUIRED", "Idempotency-Key and request hash are required.");
  const allowed = new Set(["merchantId", "branchId", "name", "items"]);
  for (const key of Object.keys(body)) if (!allowed.has(key)) throw httpError(400, "FIELD_NOT_ALLOWED", `${key} cannot be changed.`);
  const merchantId = requireDocumentId(body.merchantId, "merchantId");
  const branchId = requireDocumentId(body.branchId, "branchId");
  const name = requireString(body.name, "name", { max: 100 });
  const items = body.items ?? [];
  if (!Array.isArray(items) || items.length > 200 || items.some(item => !item || typeof item.productId !== "string" || typeof item.available !== "boolean")) throw httpError(400, "INVALID_MENU_ITEMS", "Menu items must contain productId and available fields.");
  const run = options.runIdempotent || runIdempotent; const menuId = newId();
  return run(env, { scope: await idempotencyScope("catalog.menu.create", uid, merchantId), key: idempotency.key, requestHash: idempotency.requestHash, actorUid: uid }, async tx => {
    await requireMerchantCatalogAccess(tx, user, merchantId); await requireBranch(tx, merchantId, branchId);
    const safeItems = [];
    for (const item of items) {
      const productId = requireDocumentId(item.productId, "productId"); const product = await tx.get(`products/${productId}`);
      if (!product || product.merchantId !== merchantId || product.branchId !== branchId) throw httpError(400, "INVALID_MENU_PRODUCT", "Every menu product must belong to this merchant branch.");
      safeItems.push({ productId, available: item.available });
    }
    const timestamp = now(); const menu = { schemaVersion: 1, menuId, merchantId, branchId, name, items: safeItems, active: true, createdAt: timestamp, updatedAt: timestamp };
    tx.create(`menus/${menuId}`, menu);
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role, action: "catalog.menu.create", targetType: "menu", targetId: menuId, metadata: { merchantId, itemCount: safeItems.length } });
    return { status: 201, body: { ok: true, menu } };
  }, options);
}

export async function listMenus(env, user, merchantId, options = {}) {
  requireDocumentId(merchantId, "merchantId");
  const rows = await listCollection(env, "menus", { ...options, query: { filters: [{ field: "merchantId", op: "EQUAL", value: merchantId }], pageSize: 100 } });
  if (!adminRoles.has(user?.role)) {
    const uid = actor(user);
    const merchant = await getDocument(env, `merchants/${merchantId}`, options);
    const member = await getDocument(env, `merchantStaff/${merchantId}_${uid}`, options);
    const allowed = merchant?.ownerUid === uid || (member?.active && member.permissions?.includes("catalog.manage"));
    if (!allowed) {
      if (user?.role !== "customer" || merchant?.status !== "active") throw httpError(403, "CATALOG_SCOPE_DENIED", "You do not have access to these menus.");
      const branches = await listCollection(env, "branches", { ...options, query: { filters: [{ field: "merchantId", op: "EQUAL", value: merchantId }], pageSize: 100 } });
      const activeBranches = new Set(branches.filter(branch => branch.active === true).map(branch => branch.branchId));
      return rows.filter(menu => menu.active === true && activeBranches.has(menu.branchId));
    }
  }
  return rows;
}

export async function updateMenu(env, user, menuId, body, options = {}) {
  const uid = actor(user); requireDocumentId(menuId, "menuId"); requireObject(body);
  const allowed = new Set(["name", "items", "active"]); for (const key of Object.keys(body)) if (!allowed.has(key)) throw httpError(400, "FIELD_NOT_ALLOWED", `${key} cannot be changed.`);
  const patch = {};
  if ("name" in body) patch.name = requireString(body.name, "name", { max: 100 });
  if ("active" in body) { if (typeof body.active !== "boolean") throw httpError(400, "INVALID_INPUT", "active must be a boolean."); patch.active = body.active; }
  if ("items" in body) {
    if (!Array.isArray(body.items) || body.items.length > 200 || body.items.some(item => !item || typeof item.productId !== "string" || typeof item.available !== "boolean")) throw httpError(400, "INVALID_MENU_ITEMS", "Menu items must contain productId and available fields.");
    patch.items = body.items.map(item => ({ productId: requireDocumentId(item.productId, "productId"), available: item.available }));
  }
  if (!Object.keys(patch).length) throw httpError(400, "EMPTY_PATCH", "At least one menu field is required.");
  const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const path = `menus/${menuId}`; const menu = await tx.get(path); if (!menu) throw httpError(404, "MENU_NOT_FOUND", "Menu was not found.");
    await requireMerchantCatalogAccess(tx, user, menu.merchantId);
    if (patch.items) for (const item of patch.items) { const product = await tx.get(`products/${item.productId}`); if (!product || product.merchantId !== menu.merchantId || product.branchId !== menu.branchId) throw httpError(400, "INVALID_MENU_PRODUCT", "Every menu product must belong to this merchant branch."); }
    const next = { ...patch, updatedAt: now() }; tx.update(path, next);
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role, action: "catalog.menu.update", targetType: "menu", targetId: menuId, metadata: { fields: Object.keys(patch) } });
    return { ok: true, menu: { ...menu, ...next } };
  }, options);
}

export async function getProduct(env, user, productId, options = {}) {
  requireDocumentId(productId, "productId");
  const product = await getDocument(env, `products/${productId}`, options);
  if (!product) throw httpError(404, "PRODUCT_NOT_FOUND", "Product was not found.");
  if (!adminRoles.has(user?.role)) {
    const merchant = await getDocument(env, `merchants/${product.merchantId}`, options);
    const member = await getDocument(env, `merchantStaff/${product.merchantId}_${user?.uid}`, options);
    const allowed = merchant?.ownerUid === user?.uid || (member?.active && member.permissions?.includes("catalog.manage"));
    if (!allowed) {
      if (user?.role !== "customer" || merchant?.status !== "active" || product.status !== "active" || product.isAvailable !== true) throw httpError(404, "PRODUCT_NOT_FOUND", "Product was not found.");
      const branch = await getDocument(env, `branches/${product.branchId}`, options);
      if (!branch || branch.active !== true) throw httpError(404, "PRODUCT_NOT_FOUND", "Product was not found.");
    }
  }
  return product;
}
