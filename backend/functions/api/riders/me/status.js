import { setRiderAvailability } from "../../../_shared/logistics/service.js";
import { readJson, withUser } from "../../../_shared/phase7/handler.js";
export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
export async function onRequestPatch(context) { return withUser(context, user => readJson(context.request).then(body => { if (!body || Object.keys(body).length !== 1 || typeof body.online !== "boolean") { const e = new Error("Only a boolean online field is allowed."); e.status = 400; e.code = "INVALID_ONLINE_STATUS"; throw e; } return setRiderAvailability(context.env, user, body.online); })); }
