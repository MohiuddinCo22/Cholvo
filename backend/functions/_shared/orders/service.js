import { runTransaction } from "../firestore/transaction.js";
import { runIdempotent } from "../firestore/idempotency.js";
import { FirestoreRestClient } from "../firestore/client.js";
import { createAuditEvent } from "../audit.js";
import { httpError, requireDocumentId, requireString } from "../phase7/validation.js";
import { parseCreateOrder, parseMerchantDecision } from "./validation.js";
import { queueInitialDispatch } from "../logistics/initial-dispatch.js";

const now = () => new Date();
const makeId = () => crypto.randomUUID().replaceAll("-", "");
const adminRoles = new Set(["super_admin", "admin"]);
const money = value => Math.round(Number(value) * 100);
const amount = cents => Math.round(cents) / 100;

async function listRows(env, path, options = {}) {
  if (options.listCollection) return options.listCollection(path, options.query || {});
  const client = options.client || new FirestoreRestClient(env, options);
  return client.list(path, options.query || {});
}
async function getDoc(env, path, options = {}) {
  if (options.getDocument) return options.getDocument(path);
  const client = options.client || new FirestoreRestClient(env, options);
  return client.get(path);
}
function requireActor(user) {
  if (!user || typeof user.uid !== "string" || !user.uid) throw httpError(401, "UNAUTHENTICATED", "Authentication required.");
  return user.uid;
}
async function requireMerchantOrderAccess(tx, user, merchantId, permission = "orders.read") {
  const uid = requireActor(user);
  const merchant = await tx.get(`merchants/${merchantId}`);
  if (!merchant) throw httpError(404, "MERCHANT_NOT_FOUND", "Merchant was not found.");
  if (merchant.status !== "active" && !adminRoles.has(user.role)) throw httpError(409, "MERCHANT_NOT_ACTIVE", "Merchant order access is unavailable while the merchant is inactive.");
  if (!adminRoles.has(user.role) && merchant.ownerUid !== uid) {
    const staff = await tx.get(`merchantStaff/${merchantId}_${uid}`);
    if (!staff?.active || !(staff.permissions || []).includes(permission)) throw httpError(403, "ORDER_SCOPE_DENIED", "You do not have the required order permission for this merchant.");
  }
  return merchant;
}
function publicOrder(order, viewerUid) {
  const { internalNotes, reservedStock, ...safe } = order;
  if (safe.customerUid !== viewerUid) delete safe.deliveryAddress;
  return safe;
}

export async function createOrder(env, user, body, idempotency, options = {}) {
  const uid = requireActor(user);
  if (user.role && user.role !== "customer" && !adminRoles.has(user.role)) throw httpError(403, "CUSTOMER_ORDER_ONLY", "Only a customer account can create a customer order.");
  const input = parseCreateOrder(body);
  if (!idempotency?.key || !idempotency?.requestHash) throw httpError(400, "IDEMPOTENCY_REQUIRED", "Idempotency-Key and request hash are required.");
  const run = options.runIdempotent || runIdempotent;
  const orderId = makeId();
  return run(env, { scope: `orders.create:${uid}`, key: idempotency.key, requestHash: idempotency.requestHash, actorUid: uid }, async tx => {
    // Complete all reads before queuing writes: this is required by the transaction facade.
    const resolved = [];
    const merchantCache = new Map();
    const branchCache = new Map();
    for (const requested of input.items) {
      const product = await tx.get(`products/${requested.productId}`);
      if (!product || product.status !== "active" || product.isAvailable !== true) throw httpError(409, "PRODUCT_UNAVAILABLE", `Product ${requested.productId} is not available.`);
      const merchantId = requireDocumentId(product.merchantId, "product.merchantId");
      const branchId = requireDocumentId(product.branchId, "product.branchId");
      if (!merchantCache.has(merchantId)) merchantCache.set(merchantId, await tx.get(`merchants/${merchantId}`));
      if (!branchCache.has(branchId)) branchCache.set(branchId, await tx.get(`branches/${branchId}`));
      const merchant = merchantCache.get(merchantId);
      const branch = branchCache.get(branchId);
      if (!merchant || merchant.status !== "active") throw httpError(409, "MERCHANT_NOT_ACTIVE", "A merchant in this order is not active.");
      if (!branch || branch.merchantId !== merchantId || branch.active !== true) throw httpError(409, "BRANCH_NOT_ACTIVE", "A product branch is not active.");
      let variant = null;
      if (requested.variantId) {
        variant = await tx.get(`productVariants/${requested.variantId}`);
        if (!variant || variant.productId !== requested.productId || variant.merchantId !== merchantId || variant.active !== true) throw httpError(400, "INVALID_VARIANT", "The selected product variant is not available.");
        if (variant.currencyCode !== product.currencyCode) throw httpError(409, "CURRENCY_MISMATCH", "Variant currency does not match the product.");
      }
      const unitPriceCents = money(variant?.price ?? product.price);
      if (!Number.isSafeInteger(unitPriceCents) || unitPriceCents < 0) throw httpError(409, "INVALID_CATALOG_PRICE", "A catalog price is invalid.");
      const stockId = `${branchId}_${requested.productId}_${requested.variantId || "base"}`;
      const stock = await tx.get(`inventory/${stockId}`);
      if (stock && (stock.merchantId !== merchantId || stock.branchId !== branchId || stock.productId !== requested.productId || (stock.variantId || null) !== requested.variantId)) throw httpError(409, "INVENTORY_SCOPE_MISMATCH", "Inventory record does not match the requested item.");
      if (stock && (!Number.isInteger(stock.available) || stock.available < requested.quantity)) throw httpError(409, "INSUFFICIENT_STOCK", "There is not enough available stock for an item.");
      resolved.push({ ...requested, merchantId, branchId, productName: product.name, productType: product.productType || "physical", variantName: variant?.name || null, sku: variant?.sku || product.sku || null, currencyCode: product.currencyCode, unitPrice: amount(unitPriceCents), unitPriceCents, lineTotal: amount(unitPriceCents * requested.quantity), lineTotalCents: unitPriceCents * requested.quantity, stockId: stock ? stockId : null, stockAvailable: stock?.available ?? null, stockOnHand: stock?.onHand ?? null, stockReserved: stock?.reserved ?? null });
    }
    const currencies = new Set(resolved.map(row => row.currencyCode));
    if (currencies.size !== 1) throw httpError(400, "MIXED_CURRENCY_ORDER", "All items in one order must use the same currency.");
    const orderTypes = new Set(resolved.map(row => row.productType));
    if (orderTypes.size !== 1) throw httpError(400, "MIXED_ORDER_TYPES", "A single order cannot mix food, rental, service and physical-product order types.");
    const currencyCode = resolved[0].currencyCode;
    const orderType = resolved[0].productType === "physical" ? "commerce" : resolved[0].productType;
    const groups = new Map();
    for (const row of resolved) {
      const key = `${row.merchantId}:${row.branchId}`;
      if (!groups.has(key)) groups.set(key, { merchantId: row.merchantId, branchId: row.branchId, items: [], subtotalCents: 0 });
      const group = groups.get(key); group.items.push(row); group.subtotalCents += row.lineTotalCents;
    }
    const timestamp = now();
    const merchantOrders = [...groups.values()].map(group => ({ merchantOrderId: makeId(), merchantId: group.merchantId, branchId: group.branchId, status: "pending_merchant_confirmation", subtotal: amount(group.subtotalCents), itemCount: group.items.reduce((n, item) => n + item.quantity, 0) }));
    const subtotalCents = resolved.reduce((n, item) => n + item.lineTotalCents, 0);
    const order = {
      schemaVersion: 1, orderId, customerUid: uid, status: "pending_merchant_confirmation", orderType,
      paymentMethod: input.paymentMethod, paymentStatus: "unpaid", currencyCode,
      pricing: { subtotal: amount(subtotalCents), deliveryFee: null, discount: 0, totalBeforeDeliveryFee: amount(subtotalCents), pricingStatus: "awaiting_delivery_quote" },
      itemCount: resolved.reduce((n, item) => n + item.quantity, 0), merchantOrderIds: merchantOrders.map(row => row.merchantOrderId), merchantOrders,
      items: resolved.map(({ stockAvailable, stockOnHand, stockReserved, stockId, ...item }) => item), deliveryAddress: input.deliveryAddress, customerNote: input.customerNote,
      reservedStock: resolved.filter(item => item.stockId).map(item => ({ stockId: item.stockId, quantity: item.quantity })),
      createdAt: timestamp, updatedAt: timestamp
    };
    const stockGroups = new Map();
    for (const item of resolved.filter(row => row.stockId)) {
      if (!stockGroups.has(item.stockId)) stockGroups.set(item.stockId, { quantity: 0, available: item.stockAvailable, onHand: item.stockOnHand, reserved: item.stockReserved });
      stockGroups.get(item.stockId).quantity += item.quantity;
    }
    for (const reservation of stockGroups.values()) {
      if (!Number.isInteger(reservation.available) || reservation.available < reservation.quantity) throw httpError(409, "INSUFFICIENT_STOCK", "There is not enough available stock for an item.");
    }
    tx.create(`orders/${orderId}`, order);
    for (let i = 0; i < merchantOrders.length; i++) {
      const merchantOrder = merchantOrders[i];
      const group = groups.get(`${merchantOrder.merchantId}:${merchantOrder.branchId}`);
      tx.create(`merchantOrders/${merchantOrder.merchantOrderId}`, { schemaVersion: 1, ...merchantOrder, orderId, customerUid: uid, currencyCode, items: group.items.map(({ stockAvailable, stockOnHand, stockReserved, stockId, ...item }) => item), createdAt: timestamp, updatedAt: timestamp });
    }
    // Reserve stock using the snapshots read before the first transaction write.
    for (const [stockId, reservation] of stockGroups) {
      tx.update(`inventory/${stockId}`, { reserved: (reservation.reserved || 0) + reservation.quantity, available: reservation.available - reservation.quantity, updatedAt: timestamp });
    }
    const eventId = makeId();
    tx.create(`orderEvents/${eventId}`, { schemaVersion: 1, eventId, orderId, actorUid: uid, actorRole: user.role || "customer", type: "order.created", fromStatus: null, toStatus: order.status, metadata: { merchantCount: merchantOrders.length, itemCount: order.itemCount }, createdAt: timestamp });
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role || "customer", action: "order.create", targetType: "order", targetId: orderId, metadata: { merchantCount: merchantOrders.length, itemCount: order.itemCount, subtotal: amount(subtotalCents), currencyCode } });
    return { status: 201, body: { ok: true, order } };
  }, options);
}

export async function getOrder(env, user, orderId, options = {}) {
  const uid = requireActor(user); requireDocumentId(orderId, "orderId");
  const order = await getDoc(env, `orders/${orderId}`, options);
  if (!order) throw httpError(404, "ORDER_NOT_FOUND", "Order was not found.");
  if (!adminRoles.has(user.role) && order.customerUid !== uid) throw httpError(403, "ORDER_SCOPE_DENIED", "You do not have access to this order.");
  return { ok: true, order: publicOrder(order, uid) };
}

export async function listCustomerOrders(env, user, options = {}) {
  const uid = requireActor(user);
  const rows = await listRows(env, "orders", { ...options, query: { filters: [{ field: "customerUid", op: "EQUAL", value: uid }], pageSize: 100 } });
  return { ok: true, orders: rows.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))).map(row => publicOrder(row, uid)) };
}

export async function listMerchantOrders(env, user, merchantId, options = {}) {
  requireDocumentId(merchantId, "merchantId");
  const run = options.runTransaction || runTransaction;
  await run(env, tx => requireMerchantOrderAccess(tx, user, merchantId), options);
  const rows = await listRows(env, "merchantOrders", { ...options, query: { filters: [{ field: "merchantId", op: "EQUAL", value: merchantId }], pageSize: 100 } });
  return { ok: true, merchantOrders: rows };
}

export async function decideMerchantOrder(env, user, merchantOrderId, body, options = {}) {
  const uid = requireActor(user); requireDocumentId(merchantOrderId, "merchantOrderId");
  const input = parseMerchantDecision(body); const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const path = `merchantOrders/${merchantOrderId}`; const merchantOrder = await tx.get(path);
    if (!merchantOrder) throw httpError(404, "MERCHANT_ORDER_NOT_FOUND", "Merchant order was not found.");
    await requireMerchantOrderAccess(tx, user, merchantOrder.merchantId, "orders.manage");
    if (merchantOrder.status !== "pending_merchant_confirmation") throw httpError(409, "ORDER_ALREADY_DECIDED", "This merchant order is no longer awaiting a decision.");
    const orderPath = `orders/${merchantOrder.orderId}`; const order = await tx.get(orderPath);
    if (!order || order.status !== "pending_merchant_confirmation") throw httpError(409, "ORDER_NOT_PENDING", "The parent order is no longer pending.");
    const nextMerchantStatus = input.decision === "accept" ? "accepted" : "rejected";
    const merchantRows = [];
    const stockRows = [];
    if (input.decision === "reject") {
      for (const row of order.merchantOrders || []) {
        const doc = await tx.get(`merchantOrders/${row.merchantOrderId}`);
        merchantRows.push({ id: row.merchantOrderId, doc });
      }
      for (const reservation of order.reservedStock || []) stockRows.push({ reservation, stock: await tx.get(`inventory/${reservation.stockId}`) });
    }
    const nextMerchants = order.merchantOrders.map(row => row.merchantOrderId === merchantOrderId
      ? { ...row, status: nextMerchantStatus }
      : input.decision === "reject" ? { ...row, status: "cancelled" } : row);
    const nextOrderStatus = input.decision === "reject" ? "merchant_rejected" : nextMerchants.every(row => row.status === "accepted") ? "confirmed" : "pending_merchant_confirmation";
    const timestamp = now();
    // Read the deterministic first-attempt records before the first write so the
    // transaction can atomically create the dispatchable delivery + durable job.
    const initialDispatch = input.decision === "accept"
      ? await queueInitialDispatch(tx, { source: "merchant_order", orderKey: `mo_${merchantOrderId}`, orderId: merchantOrder.orderId, merchantOrderId, merchantId: merchantOrder.merchantId, branchId: merchantOrder.branchId, customerUid: merchantOrder.customerUid }, timestamp)
      : null;
    if (input.decision === "reject") {
      for (const row of stockRows) if (row.stock) {
        const reserved = Math.max(0, (row.stock.reserved || 0) - row.reservation.quantity);
        tx.update(`inventory/${row.reservation.stockId}`, { reserved, available: (row.stock.onHand || 0) - reserved, updatedAt: timestamp });
      }
      for (const row of merchantRows) if (row.doc && row.id !== merchantOrderId && row.doc.status !== "cancelled") {
        tx.update(`merchantOrders/${row.id}`, { status: "cancelled", updatedAt: timestamp });
      }
    }
    tx.update(path, { status: nextMerchantStatus, decisionReason: input.reason, decidedBy: uid, decidedAt: timestamp, updatedAt: timestamp });
    tx.update(orderPath, { merchantOrders: nextMerchants, status: nextOrderStatus, ...(input.decision === "reject" ? { reservedStock: [] } : {}), updatedAt: timestamp });
    const eventId = makeId();
    tx.create(`orderEvents/${eventId}`, { schemaVersion: 1, eventId, orderId: order.orderId, merchantOrderId, actorUid: uid, actorRole: user.role || "merchant", type: `merchant.${input.decision}`, fromStatus: order.status, toStatus: nextOrderStatus, metadata: { reason: input.reason }, createdAt: timestamp });
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role || "merchant", action: `order.merchant.${input.decision}`, targetType: "order", targetId: order.orderId, metadata: { merchantOrderId, merchantId: merchantOrder.merchantId, reason: input.reason } });
    return { ok: true, merchantOrder: { ...merchantOrder, status: nextMerchantStatus, decisionReason: input.reason, decidedBy: uid, decidedAt: timestamp }, orderStatus: nextOrderStatus, ...(initialDispatch ? { dispatch: initialDispatch } : {}) };
  }, options);
}

export async function listOrderEvents(env, user, orderId, options = {}) {
  requireDocumentId(orderId, "orderId");
  await getOrder(env, user, orderId, options);
  const rows = await listRows(env, "orderEvents", { ...options, query: { filters: [{ field: "orderId", op: "EQUAL", value: orderId }], pageSize: 100 } });
  return { ok: true, events: rows.sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || ""))) };
}

export async function cancelOrder(env, user, orderId, body = {}, options = {}) {
  const uid = requireActor(user); requireDocumentId(orderId, "orderId");
  if (!body || typeof body !== "object" || Array.isArray(body)) throw httpError(400, "INVALID_INPUT", "Cancellation body must be an object.");
  if (Object.keys(body).some(key => key !== "reason")) throw httpError(400, "FIELD_NOT_ALLOWED", "Only reason can be supplied when cancelling an order.");
  const reason = body.reason == null ? null : requireString(body.reason, "reason", { max: 300 });
  const run = options.runTransaction || runTransaction;
  return run(env, async tx => {
    const path = `orders/${orderId}`; const order = await tx.get(path);
    if (!order) throw httpError(404, "ORDER_NOT_FOUND", "Order was not found.");
    if (!adminRoles.has(user.role) && order.customerUid !== uid) throw httpError(403, "ORDER_SCOPE_DENIED", "You cannot cancel this order.");
    if (order.status !== "pending_merchant_confirmation") throw httpError(409, "ORDER_NOT_CANCELLABLE", "Only orders awaiting merchant confirmation can be cancelled in this phase.");
    const stockRows = [];
    for (const reservation of order.reservedStock || []) stockRows.push({ reservation, stock: await tx.get(`inventory/${reservation.stockId}`) });
    const merchantRows = [];
    for (const merchantOrderId of order.merchantOrderIds || []) merchantRows.push({ merchantOrderId, merchantOrder: await tx.get(`merchantOrders/${merchantOrderId}`) });
    for (const row of stockRows) if (row.stock) {
      const reserved = Math.max(0, (row.stock.reserved || 0) - row.reservation.quantity);
      tx.update(`inventory/${row.reservation.stockId}`, { reserved, available: (row.stock.onHand || 0) - reserved, updatedAt: now() });
    }
    const timestamp = now();
    tx.update(path, { status: "cancelled", cancellationReason: reason, cancelledBy: uid, cancelledAt: timestamp, reservedStock: [], updatedAt: timestamp });
    for (const { merchantOrderId, merchantOrder } of merchantRows) {
      if (merchantOrder && merchantOrder.status !== "cancelled") tx.update(`merchantOrders/${merchantOrderId}`, { status: "cancelled", updatedAt: timestamp });
    }
    const eventId = makeId();
    tx.create(`orderEvents/${eventId}`, { schemaVersion: 1, eventId, orderId, actorUid: uid, actorRole: user.role || "customer", type: "order.cancelled", fromStatus: order.status, toStatus: "cancelled", metadata: { reason }, createdAt: timestamp });
    createAuditEvent(tx, { actorUid: uid, actorRole: user.role || "customer", action: "order.cancel", targetType: "order", targetId: orderId, metadata: { reason } });
    return { ok: true, orderId, status: "cancelled" };
  }, options);
}
