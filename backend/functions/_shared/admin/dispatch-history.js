import { FirestoreRestClient } from "../firestore/client.js";
import { httpError } from "../phase7/validation.js";

const isAdmin = user => ["admin", "super_admin"].includes(user?.role);
export async function getDispatchHistory(env, user, options = {}) {
  if (!user?.uid) throw httpError(401, "UNAUTHENTICATED", "Authentication required.");
  if (!isAdmin(user)) throw httpError(403, "ADMIN_ONLY", "Admin access is required.");
  const client = options.client || (options.listCollection && options.getDocument ? null : new FirestoreRestClient(env, options));
  const list = options.listCollection || ((path, query) => client.list(path, query));
  const rows = await list("adminAuditLogs", { filters: [{ field: "targetType", op: "EQUAL", value: "delivery" }], pageSize: 100, orderBy: { field: "createdAt", direction: "DESCENDING" } });
  const allowed = /^(delivery\.(dispatch|auto_offer|accepted|rejected|expired|cancelled|admin_unassigned|pickup|complete)|dispatch\.retry\.requested)$/;
  const items = rows.filter(row => allowed.test(row.action || "")).map(row => ({
    eventId: row.id || null,
    action: row.action,
    targetId: row.targetId,
    actorUid: row.actorUid || null,
    actorRole: row.actorRole || null,
    metadata: row.metadata || {},
    createdAt: row.createdAt || null
  }));
  return { ok: true, items, count: items.length, limit: 100 };
}
