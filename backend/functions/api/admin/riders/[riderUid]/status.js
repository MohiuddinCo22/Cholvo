import { setRiderAdminState } from "../../../../_shared/admin/riders.js";
import { readJson, withUser } from "../../../../_shared/phase7/handler.js";
export async function onRequestOptions(context) { return withUser(context, async () => ({ status: 204, body: null })); }
// Body: { action: "block" | "unblock" | "activate" | "deactivate" | "reopen_review" | "archive" | "restore" }. Admin only.
export async function onRequestPatch(context) { return withUser(context, user => readJson(context.request).then(body => setRiderAdminState(context.env, user, context.params.riderUid, body))); }
