const SENSITIVE_KEY = /(authorization|password|secret|token|otp|phone|mobile|email|address|nid|national.?id|document.?number|bank.?account|card.?number)/i;

export function redactAuditMetadata(value, depth = 0) {
  if (depth > 8) return "[TRUNCATED]";
  if (Array.isArray(value)) return value.slice(0, 100).map(item => redactAuditMetadata(item, depth + 1));
  if (!value || typeof value !== "object") {
    if (typeof value === "string" && value.length > 1000) return `${value.slice(0, 1000)}…`;
    return value;
  }
  const output = {};
  for (const [key, item] of Object.entries(value).slice(0, 100)) {
    output[key] = SENSITIVE_KEY.test(key) ? "[REDACTED]" : redactAuditMetadata(item, depth + 1);
  }
  return output;
}

export function createAuditEvent(tx, {
  actorUid,
  actorRole,
  action,
  targetType,
  targetId,
  metadata = {},
  requestId = null
}) {
  if (!tx || typeof tx.create !== "function") throw new TypeError("A Firestore transaction facade is required.");
  for (const [key, value] of Object.entries({ actorUid, action, targetType, targetId })) {
    if (typeof value !== "string" || !value.trim()) throw new TypeError(`${key} is required.`);
  }
  const id = crypto.randomUUID();
  tx.create(`adminAuditLogs/${id}`, {
    schemaVersion: 1,
    actorUid,
    actorRole: typeof actorRole === "string" ? actorRole : "unknown",
    action,
    targetType,
    targetId,
    requestId: typeof requestId === "string" ? requestId : null,
    metadata: redactAuditMetadata(metadata),
    createdAt: new Date()
  });
  return id;
}
