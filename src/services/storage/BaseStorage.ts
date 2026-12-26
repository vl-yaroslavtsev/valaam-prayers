import { toRaw } from "vue";
import { IDBPDatabase, StoreNames } from "idb";
import { ensureDB, getDB, getDBGeneration, reopenDB, ValaamDB } from "./indexedDB";
import type { TableStorage } from "./types";

function isClosedDbError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const name = (error as { name?: unknown }).name;
  return name === "InvalidStateError" || name === "AbortError";
}

export class BaseStorage<T extends StoreNames<ValaamDB>> implements TableStorage<ValaamDB[T]['key'], ValaamDB[T]['value']> {
  protected name: T;
  private readonly generation: number;

  constructor(name: T) {
    this.name = name;
    this.generation = getDBGeneration();
  }

  protected get db(): IDBPDatabase<ValaamDB> {
    return getDB();
  }

  protected async withDb<R>(op: (db: IDBPDatabase<ValaamDB>) => Promise<R>): Promise<R> {
    const current = await ensureDB(this.generation);
    try {
      return await op(current);
    } catch (error) {
      if (!isClosedDbError(error)) throw error;
      const fresh = await reopenDB(this.generation);
      return op(fresh);
    }
  }

  async get(id: ValaamDB[T]['key']) {
    return this.withDb((db) => db.get(this.name, id));
  }

  async getMany(ids: ValaamDB[T]['key'][]) {
    return this.withDb(async (db) => {
      const tx = db.transaction(this.name, "readonly");
      const results = await Promise.all(ids.map((id) => tx.store.get(id)));
      await tx.done;
      return results;
    });
  }

  async getAll() {
    return this.withDb((db) => db.getAll(this.name));
  }

  async put(item: ValaamDB[T]['value']) {
    return this.withDb((db) => db.put(this.name, toRaw(item)));
  }

  async putAll(items: ValaamDB[T]['value'][]) {
    return this.withDb((db) => Promise.all(items.map((item) => db.put(this.name, toRaw(item)))));
  }

  async delete(id: ValaamDB[T]['key']) {
    return this.withDb((db) => db.delete(this.name, id));
  }

  async clear() {
    return this.withDb((db) => db.clear(this.name));
  }

}