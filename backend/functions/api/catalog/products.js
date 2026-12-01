import { createProduct, listProducts } from "../../_shared/catalog/service.js";
import { readJson, requestHash, withUser } from "../../_shared/phase7/handler.js";
export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
export async function onRequestGet(context) { return withUser(context, user => { const q = new URL(context.request.url).searchParams; return listProducts(context.env, user, { merchantId: q.get("merchantId") || undefined, branchId: q.get("branchId") || undefined, status: q.get("status") || undefined }); }); }
export async function onRequestPost(context) { return withUser(context, async user => { const body = await readJson(context.request); return createProduct(context.env, user, body, { key: context.request.headers.get("Idempotency-Key"), requestHash: await requestHash(body) }); }); }
