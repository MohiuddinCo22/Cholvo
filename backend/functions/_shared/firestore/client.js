import { getGoogleAccessToken } from "../identity/google-oauth.js";
import { parseFirestoreResponse, FirestoreApiError } from "./errors.js";
import { decodeDocument, encodeFields, encodeValue } from "./values.js";

function getProjectId(env) {
  const id = env.FIREBASE_PROJECT_ID;
  if (!id || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(id)) {
    throw new Error("FIREBASE_PROJECT_ID is missing or invalid.");
  }
  return id;
}

function quoteFieldPath(field) {
  return "`" + String(field).replace(/\\\\/g, "\\\\\\\\").replace(/`/g, "\\\\`") + "`";
}

export function normalizeDocumentPath(path) {
  if (typeof path !== "string" || !path.trim()) throw new TypeError("A Firestore document path is required.");
  const parts = path.split("/");
  if (parts.length % 2 !== 0 || parts.some(p => !p || p === "." || p === "..")) {
    throw new TypeError("Firestore document paths must alternate collection and document IDs.");
  }
  if (parts.some(p => p.includes("?") || p.includes("#"))) throw new TypeError("Invalid Firestore path segment.");
  return parts;
}

export class FirestoreRestClient {
  constructor(env, { fetchImpl = (...args) => globalThis.fetch(...args), accessTokenProvider = getGoogleAccessToken } = {}) {
    this.env = env;
    this.fetchImpl = fetchImpl;
    this.accessTokenProvider = accessTokenProvider;
    this.project = getProjectId(env);
    this.documentsUrl = `https://firestore.googleapis.com/v1/projects/${this.project}/databases/(default)/documents`;
  }

  resourceName(path) {
    const parts = normalizeDocumentPath(path);
    return `${this.documentsUrl}/${parts.map(encodeURIComponent).join("/")}`;
  }

  async request(url, init = {}) {
    if (this.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      let account;
      try { account = JSON.parse(this.env.FIREBASE_SERVICE_ACCOUNT_JSON); }
      catch { throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON must be valid JSON."); }
      if (account.project_id && account.project_id !== this.project) {
        throw new Error("Service account project does not match FIREBASE_PROJECT_ID.");
      }
    }
    const token = await this.accessTokenProvider(this.env, this.fetchImpl);
    const headers = new Headers(init.headers || {});
    headers.set("Authorization", `Bearer ${token}`);
    if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    const response = await this.fetchImpl(url, { ...init, headers });
    return parseFirestoreResponse(response);
  }

  async get(path, { transaction } = {}) {
    const url = new URL(this.resourceName(path));
    if (transaction) url.searchParams.set("transaction", transaction);
    try {
      const document = await this.request(url.toString());
      return decodeDocument(document);
    } catch (error) {
      if (error instanceof FirestoreApiError && (error.status === 404 || error.code === "NOT_FOUND")) return null;
      throw error;
    }
  }

  async list(collectionPath, { filters = [], pageSize = 50, orderBy = null, transaction } = {}) {
    if (typeof collectionPath !== "string" || !collectionPath.trim()) throw new TypeError("A Firestore collection path is required.");
    const parts = collectionPath.split("/");
    if (parts.length % 2 !== 1 || parts.some(part => !part || part === "." || part === ".." || part.includes("?") || part.includes("#"))) throw new TypeError("A Firestore collection path must have an odd number of valid segments.");
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) throw new TypeError("pageSize must be between 1 and 100.");
    if (!Array.isArray(filters) || filters.length > 5) throw new TypeError("At most five filters are supported.");
    const fieldFilters = filters.map(filter => {
      if (!filter || typeof filter.field !== "string" || !/^[A-Za-z][A-Za-z0-9_]*$/.test(filter.field)) throw new TypeError("Invalid query field.");
      if (filter.op !== "EQUAL") throw new TypeError("Only equality filters are supported.");
      return { fieldFilter: { field: { fieldPath: filter.field }, op: "EQUAL", value: encodeValue(filter.value) } };
    });
    const structuredQuery = {
      from: [{ collectionId: parts.at(-1) }],
      ...(fieldFilters.length === 1 ? { where: fieldFilters[0] } : fieldFilters.length > 1 ? { where: { compositeFilter: { op: "AND", filters: fieldFilters } } } : {}),
      ...(orderBy ? { orderBy: [{ field: { fieldPath: orderBy.field }, direction: orderBy.direction === "DESCENDING" ? "DESCENDING" : "ASCENDING" }] } : {}),
      limit: pageSize
    };
    const parentPath = parts.slice(0, -1).map(encodeURIComponent).join("/");
    const runQueryUrl = parentPath
      ? `${this.documentsUrl}/${parentPath}:runQuery`
      : `${this.documentsUrl}:runQuery`;
    const url = new URL(runQueryUrl);
    if (transaction) url.searchParams.set("transaction", transaction);
    const result = await this.request(url.toString(), { method: "POST", body: JSON.stringify({ structuredQuery }) });
    return (Array.isArray(result) ? result : []).filter(item => item.document).map(item => decodeDocument(item.document));
  }

  async beginTransaction() {
    const result = await this.request(`${this.documentsUrl}:beginTransaction`, {
      method: "POST",
      body: JSON.stringify({ options: { readWrite: {} } })
    });
    if (!result?.transaction) throw new FirestoreApiError("Firestore did not return a transaction token.");
    return result.transaction;
  }

  async commit(writes, transaction) {
    if (!Array.isArray(writes) || writes.length === 0) {
      if (transaction) await this.rollback(transaction);
      return null;
    }
    return this.request(`${this.documentsUrl}:commit`, {
      method: "POST",
      body: JSON.stringify({ writes, ...(transaction ? { transaction } : {}) })
    });
  }

  async rollback(transaction) {
    try {
      await this.request(`${this.documentsUrl}:rollback`, {
        method: "POST",
        body: JSON.stringify({ transaction })
      });
    } catch { /* best-effort rollback; original error wins */ }
  }

  makeUpdateWrite(path, data, { exists, updateMask } = {}) {
    const write = { update: { name: this.resourceName(path), fields: encodeFields(data) } };
    if (updateMask?.length) write.updateMask = { fieldPaths: updateMask.map(quoteFieldPath) };
    if (exists !== undefined) write.currentDocument = { exists };
    return write;
  }

  /**
   * Phase 11: nested-path patch for an EXISTING document. Keys use dots for nesting ("stageTimes.ACCEPTED").
   * Only the named paths change; sibling keys in the same map keep their stored type (e.g. Timestamps).
   * Never read-modify-write a map: decoded Timestamps are ISO strings and would be rewritten as strings.
   */
  makePatchWrite(path, patch) {
    const fields = {};
    const mask = [];
    const quoteSegment = segment => "`" + String(segment).replace(/\\/g, "\\\\").replace(/`/g, "\\`") + "`";
    for (const [key, value] of Object.entries(patch || {})) {
      if (value === undefined) continue;
      const segments = key.split(".");
      if (!segments.length || segments.some(segment => !segment || segment.startsWith("__"))) throw new TypeError(`Invalid Firestore field path: ${key}`);
      let cursor = fields;
      segments.forEach((segment, index) => {
        if (index === segments.length - 1) {
          if (segment in cursor) throw new TypeError(`Conflicting patch paths at ${key}.`);
          cursor[segment] = encodeValue(value);
        } else {
          if (cursor[segment] && !cursor[segment].mapValue) throw new TypeError(`Conflicting patch paths at ${key}.`);
          cursor[segment] ||= { mapValue: { fields: {} } };
          cursor = cursor[segment].mapValue.fields;
        }
      });
      mask.push(segments.map(quoteSegment).join("."));
    }
    if (!mask.length) throw new TypeError("An update patch cannot be empty.");
    return { update: { name: this.resourceName(path), fields }, updateMask: { fieldPaths: mask }, currentDocument: { exists: true } };
  }

  makeDeleteWrite(path, { exists } = {}) {
    const write = { delete: this.resourceName(path) };
    if (exists !== undefined) write.currentDocument = { exists };
    return write;
  }
}
