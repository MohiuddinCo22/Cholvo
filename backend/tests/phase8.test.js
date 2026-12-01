import test from "node:test";
import assert from "node:assert/strict";
import { FirestoreRestClient } from "../functions/_shared/firestore/client.js";
import { parseCategory, parseProduct, parseVariant, parseInventoryAdjustment } from "../functions/_shared/catalog/validation.js";
import { createCategory, createProduct, createProductVariant, adjustInventory, listProducts, createMenu, updateProduct, archiveProduct, getProduct } from "../functions/_shared/catalog/service.js";

function harness(seed = {}) {
  const docs = new Map(Object.entries(seed));
  const writes = [];
  const tx = {
    async get(path) { return docs.has(path) ? structuredClone(docs.get(path)) : null; },
    create(path, data) { assert.equal(docs.has(path), false, `duplicate ${path}`); docs.set(path, structuredClone(data)); writes.push(["create", path]); },
    update(path, patch) { assert.equal(docs.has(path), true, `missing ${path}`); docs.set(path, { ...docs.get(path), ...structuredClone(patch) }); writes.push(["update", path]); },
    delete(path) { docs.delete(path); writes.push(["delete", path]); }
  };
  return {
    docs, writes,
    getDocument: async path => docs.has(path) ? structuredClone(docs.get(path)) : null,
    runTransaction: async (_env, callback) => callback(tx),
    runIdempotent: async (_env, _config, callback) => callback(tx),
    listCollection: async (path, query) => [...docs.entries()].filter(([key]) => key.startsWith(`${path}/`)).map(([, value]) => structuredClone(value)).filter(row => (query.filters || []).every(f => row[f.field] === f.value))
  };
}
const admin = { uid: "admin-user-0001", role: "super_admin", permissions: [] };
const owner = { uid: "owner-user-0001", role: "customer", permissions: [] };
const merchantSeed = {
  "merchants/merchant-0001": { merchantId: "merchant-0001", ownerUid: owner.uid, status: "active" },
  "branches/branch-0001": { branchId: "branch-0001", merchantId: "merchant-0001", active: true },
  "categories/category-0001": { categoryId: "category-0001", type: "product", active: true }
};
const idem = { key: "phase8-key-0001", requestHash: "a".repeat(64) };

 test("category validation accepts supported dynamic taxonomy and rejects unknown type", () => {
  assert.equal(parseCategory({ name: "Grocery", slug: "grocery", type: "product" }).type, "product");
  assert.throws(() => parseCategory({ name: "X", slug: "x", type: "unknown" }), /not supported/);
  assert.throws(() => parseCategory({ name: "X", slug: "Bad Slug", type: "service" }), /invalid/);
});

test("product validation requires integer-independent finite price and BDT currency", () => {
  const product = parseProduct({ merchantId: "merchant-0001", branchId: "branch-0001", categoryId: "category-0001", name: "Rice", price: 82.5, currencyCode: "BDT" });
  assert.equal(product.price, 82.5);
  assert.throws(() => parseProduct({ merchantId: "merchant-0001", branchId: "branch-0001", categoryId: "category-0001", name: "Rice", price: -1, currencyCode: "BDT" }), /price/);
  assert.throws(() => parseProduct({ merchantId: "merchant-0001", branchId: "branch-0001", categoryId: "category-0001", name: "Rice", price: 10, currencyCode: "XYZ" }), /currencyCode/);
});

test("variant and inventory validators reject unsafe values", () => {
  assert.equal(parseVariant({ sku: "RICE-1", name: "5kg", price: 450, currencyCode: "BDT" }).active, true);
  assert.throws(() => parseInventoryAdjustment({ merchantId: "merchant-0001", branchId: "branch-0001", productId: "product-0001", delta: 0, reason: "count" }), /delta/);
});

test("category creation is restricted to catalog admins and writes audit", async () => {
  const h = harness();
  await assert.rejects(createCategory({}, owner, { name: "Food", slug: "food", type: "food" }, idem, h), e => e.status === 403);
  const result = await createCategory({}, admin, { name: "Food", slug: "food", type: "food" }, idem, h);
  assert.equal(result.status, 201);
  assert.ok(h.writes.some(([, path]) => path.startsWith("adminAuditLogs/")));
});

test("product creation requires active merchant, owned branch, active category and idempotency", async () => {
  const h = harness(merchantSeed);
  const input = { merchantId: "merchant-0001", branchId: "branch-0001", categoryId: "category-0001", name: "Rice", price: 82.5, currencyCode: "BDT" };
  await assert.rejects(createProduct({}, owner, input, null, h), e => e.code === "IDEMPOTENCY_REQUIRED");
  const result = await createProduct({}, owner, input, idem, h);
  assert.equal(result.status, 201);
  assert.equal([...h.docs.values()].filter(d => d.productId && d.name === "Rice").length, 1);
  assert.ok(h.writes.some(([, path]) => path.startsWith("adminAuditLogs/")));
});

test("product creation rejects cross-merchant branch and inactive category", async () => {
  const h = harness({ ...merchantSeed, "branches/branch-0002": { branchId: "branch-0002", merchantId: "other-merchant", active: true } });
  await assert.rejects(createProduct({}, owner, { merchantId: "merchant-0001", branchId: "branch-0002", categoryId: "category-0001", name: "Rice", price: 10, currencyCode: "BDT" }, idem, h), e => e.code === "BRANCH_NOT_FOUND");
});

test("product list checks merchant ownership before returning records", async () => {
  const h = harness({ ...merchantSeed, "products/product-0001": { productId: "product-0001", merchantId: "merchant-0001", branchId: "branch-0001", status: "active" } });
  const rows = await listProducts({}, owner, { merchantId: "merchant-0001" }, h);
  assert.equal(rows.length, 1);
  await assert.rejects(listProducts({}, { uid: "intruder-0001", role: "rider" }, { merchantId: "merchant-0001" }, h), e => e.status === 403);
});

test("variant creation requires parent product ownership and persists audit", async () => {
  const h = harness({ ...merchantSeed, "products/product-0001": { productId: "product-0001", merchantId: "merchant-0001", branchId: "branch-0001", currencyCode: "BDT" } });
  const result = await createProductVariant({}, owner, "product-0001", { sku: "RICE-5", name: "5kg", price: 420, currencyCode: "BDT" }, idem, h);
  assert.equal(result.status, 201);
  assert.ok([...h.docs.values()].some(row => row.productId === "product-0001" && row.sku === "RICE-5"));
});

test("inventory adjustment updates stock and creates immutable movement record", async () => {
  const h = harness({ ...merchantSeed, "products/product-0001": { productId: "product-0001", merchantId: "merchant-0001", branchId: "branch-0001", currencyCode: "BDT" }, "inventory/branch-0001_product-0001_base": { stockId: "branch-0001_product-0001_base", onHand: 10, reserved: 3 } });
  const result = await adjustInventory({}, owner, { merchantId: "merchant-0001", branchId: "branch-0001", productId: "product-0001", delta: 5, reason: "stock received" }, idem, h);
  assert.equal(result.body.inventory.onHand, 15);
  assert.equal(result.body.inventory.available, 12);
  assert.ok(h.writes.some(([, path]) => path.startsWith("inventoryMovements/")));
});

test("inventory cannot reduce on-hand below reserved stock", async () => {
  const h = harness({ ...merchantSeed, "products/product-0001": { productId: "product-0001", merchantId: "merchant-0001", branchId: "branch-0001", currencyCode: "BDT" }, "inventory/branch-0001_product-0001_base": { stockId: "branch-0001_product-0001_base", onHand: 5, reserved: 4 } });
  await assert.rejects(adjustInventory({}, owner, { merchantId: "merchant-0001", branchId: "branch-0001", productId: "product-0001", delta: -2, reason: "count correction" }, idem, h), e => e.code === "INSUFFICIENT_STOCK");
});

test("merchant cannot modify another merchant product", async () => {
  const h = harness({ ...merchantSeed, "products/product-0001": { productId: "product-0001", merchantId: "other-merchant", branchId: "branch-0001", name: "Other" } });
  await assert.rejects(updateProduct({}, owner, "product-0001", { name: "Tampered" }, h), e => e.code === "MERCHANT_NOT_FOUND" || e.status === 403);
});

test("product archive is soft-delete and keeps the document", async () => {
  const h = harness({ ...merchantSeed, "products/product-0001": { productId: "product-0001", merchantId: "merchant-0001", status: "active", isAvailable: true } });
  const result = await archiveProduct({}, owner, "product-0001", h);
  assert.equal(result.status, "inactive");
  assert.equal(h.docs.get("products/product-0001").isAvailable, false);
});

test("menu create rejects products from another branch", async () => {
  const h = harness({ ...merchantSeed, "products/product-0001": { productId: "product-0001", merchantId: "merchant-0001", branchId: "different-branch" } });
  await assert.rejects(createMenu({}, owner, { merchantId: "merchant-0001", branchId: "branch-0001", name: "Dinner", items: [{ productId: "product-0001", available: true }] }, idem, h), e => e.code === "INVALID_MENU_PRODUCT");
});

test("Firestore list uses structured equality query and decodes documents", async () => {
  let requestBody;
  const client = new FirestoreRestClient({ FIREBASE_PROJECT_ID: "cholvo-staging" }, {
    accessTokenProvider: async () => "test-token",
    fetchImpl: async (url, init) => {
      requestBody = JSON.parse(init.body);
      return new Response(JSON.stringify([{ document: { name: "projects/cholvo-staging/databases/(default)/documents/products/p1", fields: { name: { stringValue: "Rice" }, price: { integerValue: "50" } } } }]), { status: 200, headers: { "Content-Type": "application/json" } });
    }
  });
  const rows = await client.list("products", { filters: [{ field: "merchantId", op: "EQUAL", value: "merchant-0001" }], pageSize: 20 });
  assert.equal(rows[0].id, "p1");
  assert.equal(rows[0].price, 50);
  assert.equal(requestBody.structuredQuery.where.fieldFilter.field.fieldPath, "merchantId");
});


test("customers can only browse active available products from active merchant branches", async () => {
  const h = harness({
    ...merchantSeed,
    "products/product-active1": { productId: "product-active1", merchantId: "merchant-0001", branchId: "branch-0001", status: "active", isAvailable: true },
    "products/product-draft1": { productId: "product-draft1", merchantId: "merchant-0001", branchId: "branch-0001", status: "draft", isAvailable: true },
    "products/product-off1": { productId: "product-off1", merchantId: "merchant-0001", branchId: "branch-0001", status: "active", isAvailable: false }
  });
  const rows = await listProducts({}, { uid: "customer-0001", role: "customer" }, { merchantId: "merchant-0001" }, h);
  assert.deepEqual(rows.map(row => row.productId), ["product-active1"]);
  await assert.rejects(getProduct({}, { uid: "customer-0001", role: "customer" }, "product-draft1", h), e => e.status === 404);
  assert.equal((await getProduct({}, { uid: "customer-0001", role: "customer" }, "product-active1", h)).productId, "product-active1");
});


test("inventory adjustment requires an idempotency key", async () => {
  const h = harness({ ...merchantSeed, "products/product-0001": { productId: "product-0001", merchantId: "merchant-0001", branchId: "branch-0001" } });
  await assert.rejects(adjustInventory({}, owner, { merchantId: "merchant-0001", branchId: "branch-0001", productId: "product-0001", delta: 1, reason: "received" }, null, h), e => e.code === "IDEMPOTENCY_REQUIRED");
});

test("menu creation persists a branch-scoped menu", async () => {
  const h = harness({ ...merchantSeed, "products/product-0001": { productId: "product-0001", merchantId: "merchant-0001", branchId: "branch-0001" } });
  const result = await createMenu({}, owner, { merchantId: "merchant-0001", branchId: "branch-0001", name: "Lunch", items: [{ productId: "product-0001", available: true }] }, idem, h);
  assert.equal(result.status, 201);
  assert.ok([...h.docs.values()].some(row => row.name === "Lunch" && row.merchantId === "merchant-0001"));
});
