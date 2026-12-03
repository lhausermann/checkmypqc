// Local storage: IndexedDB in this browser profile/origin, with a session-only fallback.
// Nothing here is ever sent anywhere.
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Asset, AssetInput, Observation } from "@/core/types";

export const DB_NAME = "pqc-check";
export const MAX_ASSETS = 100;
export const MAX_OBSERVATIONS_PER_ASSET = 20;

export interface Settings {
  locale?: string;
  /** Reuse the "Remember on this device" choice for subsequent checks. */
  autoRemember?: boolean;
}

interface Schema extends DBSchema {
  assets: { key: string; value: Asset; indexes: { key: string } };
  observations: { key: string; value: Observation; indexes: { assetId: string } };
  settings: { key: string; value: unknown };
}

export interface Store {
  persistent: boolean;
  listAssets(): Promise<Asset[]>;
  getAsset(id: string): Promise<Asset | undefined>;
  findAssetByKey(key: string): Promise<Asset | undefined>;
  addAsset(input: AssetInput, label?: string): Promise<Asset>;
  updateAsset(asset: Asset): Promise<void>;
  removeAsset(id: string): Promise<void>;
  addObservation(o: Observation): Promise<void>;
  observations(assetId: string): Promise<Observation[]>;
  allObservations(): Promise<Observation[]>;
  getSettings(): Promise<Settings>;
  setSettings(s: Partial<Settings>): Promise<void>;
  clearWatchlist(): Promise<void>;
}

export class StoreFullError extends Error {}

const byNewest = (a: Observation, b: Observation) => b.observedAt.localeCompare(a.observedAt);

/** Which observations to drop so at most MAX remain, never dropping the latest good result. */
export function pruneList(list: Observation[], max = MAX_OBSERVATIONS_PER_ASSET): Observation[] {
  if (list.length <= max) return [];
  const sorted = [...list].sort(byNewest);
  const latestGood = sorted.find((o) => !o.error);
  const drop: Observation[] = [];
  for (let i = sorted.length - 1; i >= 0 && sorted.length - drop.length > max; i--) {
    if (sorted[i] !== latestGood) drop.push(sorted[i]);
  }
  return drop;
}

function newAsset(input: AssetInput, label?: string): Asset {
  return { ...input, id: crypto.randomUUID(), label: label || undefined, createdAt: new Date().toISOString() };
}

// ---------------------------------------------------------------------------------------------

class IdbStore implements Store {
  persistent = true;
  constructor(readonly db: IDBPDatabase<Schema>) {}

  listAssets() {
    return this.db.getAll("assets").then((a) => a.sort((x, y) => x.createdAt.localeCompare(y.createdAt)));
  }
  getAsset(id: string) {
    return this.db.get("assets", id);
  }
  findAssetByKey(key: string) {
    return this.db.getFromIndex("assets", "key", key);
  }
  async addAsset(input: AssetInput, label?: string) {
    const existing = await this.findAssetByKey(input.key);
    if (existing) return existing;
    if ((await this.db.count("assets")) >= MAX_ASSETS) throw new StoreFullError();
    const a = newAsset(input, label);
    await this.db.add("assets", a);
    return a;
  }
  async updateAsset(asset: Asset) {
    await this.db.put("assets", asset);
  }
  async removeAsset(id: string) {
    const tx = this.db.transaction(["assets", "observations"], "readwrite");
    await tx.objectStore("assets").delete(id);
    const obs = tx.objectStore("observations");
    for (const key of await obs.index("assetId").getAllKeys(id)) await obs.delete(key);
    await tx.done;
  }
  async addObservation(o: Observation) {
    const tx = this.db.transaction("observations", "readwrite");
    await tx.store.put(o);
    const all = await tx.store.index("assetId").getAll(o.assetId);
    for (const d of pruneList(all)) await tx.store.delete(d.id);
    await tx.done;
  }
  observations(assetId: string) {
    return this.db.getAllFromIndex("observations", "assetId", assetId).then((l) => l.sort(byNewest));
  }
  allObservations() {
    return this.db.getAll("observations");
  }
  async getSettings() {
    return ((await this.db.get("settings", "settings")) as Settings | undefined) ?? {};
  }
  async setSettings(s: Partial<Settings>) {
    await this.db.put("settings", { ...(await this.getSettings()), ...s }, "settings");
  }
  async clearWatchlist() {
    const tx = this.db.transaction(["assets", "observations"], "readwrite");
    await tx.objectStore("assets").clear();
    await tx.objectStore("observations").clear();
    await tx.done;
  }
}

/** Session-only fallback (private browsing, storage blocked). Lost when the tab closes. */
export class MemoryStore implements Store {
  persistent = false;
  private assets = new Map<string, Asset>();
  private obs = new Map<string, Observation>();
  private settings: Settings = {};

  async listAssets() {
    return [...this.assets.values()].sort((x, y) => x.createdAt.localeCompare(y.createdAt));
  }
  async getAsset(id: string) {
    return this.assets.get(id);
  }
  async findAssetByKey(key: string) {
    return [...this.assets.values()].find((a) => a.key === key);
  }
  async addAsset(input: AssetInput, label?: string) {
    const existing = await this.findAssetByKey(input.key);
    if (existing) return existing;
    if (this.assets.size >= MAX_ASSETS) throw new StoreFullError();
    const a = newAsset(input, label);
    this.assets.set(a.id, a);
    return a;
  }
  async updateAsset(a: Asset) {
    this.assets.set(a.id, a);
  }
  async removeAsset(id: string) {
    this.assets.delete(id);
    for (const [k, o] of this.obs) if (o.assetId === id) this.obs.delete(k);
  }
  async addObservation(o: Observation) {
    this.obs.set(o.id, o);
    for (const d of pruneList(await this.observations(o.assetId))) this.obs.delete(d.id);
  }
  async observations(assetId: string) {
    return [...this.obs.values()].filter((o) => o.assetId === assetId).sort(byNewest);
  }
  async allObservations() {
    return [...this.obs.values()];
  }
  async getSettings() {
    return { ...this.settings };
  }
  async setSettings(s: Partial<Settings>) {
    this.settings = { ...this.settings, ...s };
  }
  async clearWatchlist() {
    this.assets.clear();
    this.obs.clear();
  }
}

export async function openStore(): Promise<Store> {
  try {
    if (typeof indexedDB === "undefined") throw new Error("no indexedDB");
    const db = await openDB<Schema>(DB_NAME, 1, {
      upgrade(db) {
        db.createObjectStore("assets", { keyPath: "id" }).createIndex("key", "key", { unique: true });
        db.createObjectStore("observations", { keyPath: "id" }).createIndex("assetId", "assetId");
        db.createObjectStore("settings");
      },
    });
    // Probe a write: some private modes open the database but refuse writes.
    await db.put("settings", (await db.get("settings", "settings")) ?? {}, "settings");
    return new IdbStore(db);
  } catch {
    return new MemoryStore();
  }
}

/**
 * "Clean all data from this browser": everything this origin stored, including language.
 * Browser history and DNS caches are outside the app's control.
 */
export async function cleanAllBrowserData(store: Store): Promise<void> {
  if (store instanceof IdbStore) store.db.close();
  await new Promise<void>((resolve) => {
    if (typeof indexedDB === "undefined") return resolve();
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    /* storage may be blocked */
  }
  if ("caches" in globalThis) {
    for (const k of await caches.keys()) await caches.delete(k);
  }
  if ("serviceWorker" in navigator) {
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
  }
}
