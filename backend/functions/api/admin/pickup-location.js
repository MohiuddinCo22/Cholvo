import { updateAdminPickupLocation } from "../../_shared/admin/pickup-location.js";
import { readJson, withUser } from "../../_shared/phase7/handler.js";
export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
export async function onRequestPatch(context) { return withUser(context, user => readJson(context.request).then(body => updateAdminPickupLocation(context.env, user, body))); }
