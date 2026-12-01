import { FirestoreRestClient } from "./client.js";
import { FirestoreApiError } from "./errors.js";

const DEFAULT_MAX_ATTEMPTS = 5;

function transactionFacade(client, transaction) {
  let hasWritten = false;
  const writes = [];
  return {
    writes,
    async get(path) {
      if (hasWritten) throw new Error("Firestore transactions must complete all reads before writes.");
      return client.get(path, { transaction });
    },
    create(path, data) {
      hasWritten = true;
      writes.push(client.makeUpdateWrite(path, data, { exists: false }));
    },
    set(path, data) {
      hasWritten = true;
      writes.push(client.makeUpdateWrite(path, data));
    },
    update(path, patch) {
      const keys = Object.keys(patch || {});
      if (!keys.length) throw new TypeError("An update patch cannot be empty.");
      hasWritten = true;
      writes.push(client.makeUpdateWrite(path, patch, { exists: true, updateMask: keys }));
    },
    patch(path, patch) {
      hasWritten = true;
      writes.push(client.makePatchWrite(path, patch));
    },
    delete(path) {
      hasWritten = true;
      writes.push(client.makeDeleteWrite(path, { exists: true }));
    }
  };
}

export async function runTransaction(env, callback, options = {}) {
  if (typeof callback !== "function") throw new TypeError("A transaction callback is required.");
  const client = options.client || new FirestoreRestClient(env, options);
  const maxAttempts = Math.max(1, Math.min(options.maxAttempts || DEFAULT_MAX_ATTEMPTS, 10));
  const sleep = options.sleep || (ms => new Promise(resolve => setTimeout(resolve, ms)));

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const transaction = await client.beginTransaction();
    const tx = transactionFacade(client, transaction);
    try {
      const result = await callback(tx, { attempt });
      if (tx.writes.length) await client.commit(tx.writes, transaction);
      else await client.rollback(transaction);
      return result;
    } catch (error) {
      await client.rollback(transaction);
      const retryable = error instanceof FirestoreApiError && error.code === "ABORTED";
      if (!retryable || attempt === maxAttempts) throw error;
      await sleep(Math.min(25 * (2 ** (attempt - 1)), 400));
    }
  }
  throw new Error("Transaction attempts exhausted.");
}
