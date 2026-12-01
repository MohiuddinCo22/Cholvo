export class FirestoreApiError extends Error {
  constructor(message, { status = 500, code = "FIRESTORE_ERROR", retryable = false } = {}) {
    super(message);
    this.name = "FirestoreApiError";
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

export async function parseFirestoreResponse(response) {
  if (response.ok) {
    if (response.status === 204) return null;
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }
  let body = {};
  try { body = await response.json(); } catch { /* intentionally omit upstream response */ }
  const statusName = body?.error?.status || "FIRESTORE_ERROR";
  const status = response.status || 500;
  throw new FirestoreApiError(
    `Firestore request failed (${status}).`,
    {
      status,
      code: statusName,
      retryable: statusName === "ABORTED" || status === 429 || status >= 500
    }
  );
}

export function toPublicDatabaseError(error) {
  if (!(error instanceof FirestoreApiError)) {
    return { status: 500, code: "INTERNAL_ERROR", message: "The database operation could not be completed." };
  }
  if (error.code === "NOT_FOUND" || error.status === 404) {
    return { status: 404, code: "NOT_FOUND", message: "The requested record was not found." };
  }
  if (error.code === "ALREADY_EXISTS" || error.status === 409) {
    return { status: 409, code: "CONFLICT", message: "The record conflicts with an existing change." };
  }
  if (error.status === 429 || error.status >= 500) {
    return { status: 503, code: "DATABASE_UNAVAILABLE", message: "The database is temporarily unavailable." };
  }
  return { status: 400, code: "DATABASE_OPERATION_FAILED", message: "The database operation was rejected." };
}
