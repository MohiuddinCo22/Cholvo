import { getUserProfile, updateUserProfile } from "../_shared/phase7/service.js";
import { readJson, withUser } from "../_shared/phase7/handler.js";

export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
export async function onRequestGet(context) { return withUser(context, user => getUserProfile(context.env, user)); }
export async function onRequestPatch(context) { return withUser(context, async user => updateUserProfile(context.env, user, await readJson(context.request))); }
