// In-memory Firestore REST double for tests. It reuses the REAL write builders of FirestoreRestClient (so makeUpdateWrite /
// makePatchWrite / makeDeleteWrite output is what gets applied) and the REAL transaction.js / idempotency.js on top of it.
// Semantics modelled: optimistic read-version validation (ABORTED on conflict), currentDocument preconditions, updateMask
// with nested + backtick-quoted field paths, atomic multi-write commit, rollback, and fault injection.
// Values are stored in Firestore's ENCODED form so tests can assert that a Timestamp stays a timestampValue.
import { FirestoreRestClient } from "../../functions/_shared/firestore/client.js";
import { FirestoreApiError } from "../../functions/_shared/firestore/errors.js";
import { decodeDocument, encodeFields } from "../../functions/_shared/firestore/values.js";

export function parseFieldPath(path) {
  const segments = []; let current = ""; let quoted = false;
  for (let i = 0; i < path.length; i++) {
    const ch = path[i];
    if (quoted) {
      if (ch === "\\") { current += path[++i]; }
      else if (ch === "`") quoted = false;
      else current += ch;
    } else if (ch === "`") quoted = true;
    else if (ch === ".") { segments.push(current); current = ""; }
    else current += ch;
  }
  segments.push(current);
  return segments;
}

export class FakeFirestore extends FirestoreRestClient {
  constructor() {
    super({ FIREBASE_PROJECT_ID: "cholvo-test" }, { fetchImpl: () => { throw new Error("network is disabled in tests"); }, accessTokenProvider: async () => "test-token" });
    this.docs = new Map();          // path -> { fields, version }
    this.txns = new Map();          // token -> Map(path -> versionSeen)
    this.nextTxn = 1;
    this.seq = 0;                   // commit sequence (snapshot isolation)
    this.lastWrite = new Map();     // path -> seq of the last commit that touched it (incl. deletes)
    this.stats = { commits: 0, aborts: 0, rollbacks: 0 };
    this.faults = [];               // queue of errors thrown by the next commit(s)
    this.yieldReads = true;         // force interleaving between concurrent transactions
  }

  // ---- test helpers
  seed(path, data) { this.docs.set(path, { fields: encodeFields(data), version: 1 }); return this; }
  raw(path) { return this.docs.get(path)?.fields ?? null; }
  plain(path) { const d = this.docs.get(path); return d ? decodeDocument({ name: `x/${path}`, fields: d.fields }) : null; }
  exists(path) { return this.docs.has(path); }
  list_(prefix) { return [...this.docs.keys()].filter(k => k.startsWith(`${prefix}/`) && !k.slice(prefix.length + 1).includes("/")); }
  failNextCommit(error) { this.faults.push(error); }
  abortNextCommit() { this.faults.push(new FirestoreApiError("Firestore request failed (409).", { status: 409, code: "ABORTED", retryable: true })); }

  pathOf(name) { return name.slice(this.documentsUrl.length + 1).split("/").map(decodeURIComponent).join("/"); }

  // ---- REST surface used by transaction.js / services
  async get(path, { transaction } = {}) {
    if (this.yieldReads) await new Promise(resolve => setImmediate(resolve));
    const doc = this.docs.get(path);
    if (transaction) {
      const reads = this.txns.get(transaction); if (!reads) throw new Error("unknown transaction");
      // Snapshot isolation: a document committed after this transaction began cannot be read consistently -> ABORTED (retryable).
      if ((this.lastWrite.get(path) ?? 0) > reads.startSeq) { this.stats.aborts++; throw new FirestoreApiError("Firestore request failed (409).", { status: 409, code: "ABORTED", retryable: true }); }
      if (!reads.has(path)) reads.set(path, doc ? doc.version : 0);
    }
    return doc ? decodeDocument({ name: `${this.documentsUrl}/${path}`, fields: structuredClone(doc.fields) }) : null;
  }

  async list(collectionPath, { filters = [] } = {}) {
    const out = [];
    for (const path of this.list_(collectionPath)) {
      const row = this.plain(path);
      if (filters.every(f => row[f.field] === f.value)) out.push(row);
    }
    return out;
  }

  async beginTransaction() { const token = `txn-${this.nextTxn++}`; const reads = new Map(); reads.startSeq = this.seq; this.txns.set(token, reads); return token; }
  async rollback(token) { this.stats.rollbacks++; this.txns.delete(token); }

  async commit(writes, token) {
    if (this.yieldReads) await new Promise(resolve => setImmediate(resolve)); // let other in-flight transactions finish their reads first
    if (this.faults.length) { const error = this.faults.shift(); if (token) this.txns.delete(token); if (error.code === "ABORTED") this.stats.aborts++; throw error; }
    if (token) {
      const reads = this.txns.get(token); this.txns.delete(token);
      for (const [path, seen] of reads || []) {
        const now = this.docs.get(path)?.version ?? 0;
        if (now !== seen) { this.stats.aborts++; throw new FirestoreApiError("Firestore request failed (409).", { status: 409, code: "ABORTED", retryable: true }); }
      }
    }
    const next = new Map([...this.docs].map(([k, v]) => [k, { fields: structuredClone(v.fields), version: v.version }]));
    for (const write of writes) {
      if (write.delete) {
        const path = this.pathOf(write.delete);
        if (write.currentDocument?.exists === true && !next.has(path)) throw new FirestoreApiError("not found", { status: 404, code: "NOT_FOUND" });
        next.delete(path); continue;
      }
      const path = this.pathOf(write.update.name); const current = next.get(path);
      if (write.currentDocument?.exists === false && current) throw new FirestoreApiError("already exists", { status: 409, code: "ALREADY_EXISTS" });
      if (write.currentDocument?.exists === true && !current) throw new FirestoreApiError("not found", { status: 404, code: "NOT_FOUND" });
      const incoming = structuredClone(write.update.fields);
      if (!write.updateMask) { next.set(path, { fields: incoming, version: (current?.version ?? 0) + 1 }); continue; }
      const target = current ? current.fields : {};
      for (const maskPath of write.updateMask.fieldPaths) {
        const segments = parseFieldPath(maskPath);
        let src = incoming; for (const s of segments.slice(0, -1)) src = src?.[s]?.mapValue?.fields;
        const value = src?.[segments.at(-1)];
        let cursor = target;
        for (const s of segments.slice(0, -1)) { cursor[s] = cursor[s]?.mapValue ? cursor[s] : { mapValue: { fields: {} } }; cursor[s].mapValue.fields ||= {}; cursor = cursor[s].mapValue.fields; }
        if (value === undefined) delete cursor[segments.at(-1)]; else cursor[segments.at(-1)] = value;
      }
      next.set(path, { fields: target, version: (current?.version ?? 0) + 1 });
    }
    this.seq++;
    for (const write of writes) this.lastWrite.set(this.pathOf(write.delete || write.update.name), this.seq);
    this.docs = next; this.stats.commits++;
    return { writeResults: writes.map(() => ({})) };
  }
}

export const noSleep = () => Promise.resolve();
export const opts = fake => ({ client: fake, sleep: noSleep });
