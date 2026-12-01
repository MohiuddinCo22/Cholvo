import { archiveProduct, getProduct, updateProduct } from "../../../_shared/catalog/service.js";
import { readJson, withUser } from "../../../_shared/phase7/handler.js";
export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
export async function onRequestGet(context) { return withUser(context, user => getProduct(context.env, user, context.params.productId)); }
export async function onRequestPatch(context) { return withUser(context, async user => updateProduct(context.env, user, context.params.productId, await readJson(context.request))); }
export async function onRequestDelete(context) { return withUser(context, user => archiveProduct(context.env, user, context.params.productId)); }
