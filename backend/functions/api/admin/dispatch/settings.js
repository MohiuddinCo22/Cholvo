import { getDispatchSettings, updateDispatchSettings } from "../../../_shared/admin/dispatch-settings.js";
import { readJson, withUser } from "../../../_shared/phase7/handler.js";
export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
export async function onRequestGet(context) { return withUser(context, user => getDispatchSettings(context.env, user)); }
export async function onRequestPatch(context) { return withUser(context, user => readJson(context.request).then(body => updateDispatchSettings(context.env, user, body))); }
