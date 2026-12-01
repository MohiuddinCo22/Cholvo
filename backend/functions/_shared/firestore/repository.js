import { FirestoreRestClient } from "./client.js";

export class FirestoreRepository {
  constructor(env, options = {}) {
    this.client = options.client || new FirestoreRestClient(env, options);
  }

  get(path) { return this.client.get(path); }

  list(collectionPath, options) { return this.client.list(collectionPath, options); }

  async create(path, data) {
    await this.client.commit([this.client.makeUpdateWrite(path, data, { exists: false })]);
    return this.get(path);
  }

  async set(path, data) {
    await this.client.commit([this.client.makeUpdateWrite(path, data)]);
    return this.get(path);
  }

  async update(path, patch) {
    const keys = Object.keys(patch || {});
    if (!keys.length) throw new TypeError("An update patch cannot be empty.");
    await this.client.commit([this.client.makeUpdateWrite(path, patch, { exists: true, updateMask: keys })]);
    return this.get(path);
  }

  async delete(path) {
    await this.client.commit([this.client.makeDeleteWrite(path, { exists: true })]);
    return true;
  }
}
