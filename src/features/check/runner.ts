import type { CheckAdapter } from "@/core/adapters/types";
import type { Asset, Observation, ProgressEvent } from "@/core/types";
import { CheckError } from "@/core/adapters/live";
import type { Store } from "@/store/db";

export const MAX_CONCURRENT_ASSETS = 2;

export async function runCheck(adapter: CheckAdapter, asset: Asset, signal: AbortSignal, onProgress?: (e: ProgressEvent) => void): Promise<Observation> {
  return adapter.check(asset, { signal, onProgress });
}

/** Recheck saved assets, at most two at a time (PRD §8). Cancelled checks are not stored. */
export async function recheckMany(
  adapter: CheckAdapter,
  store: Store,
  assets: Asset[],
  signal: AbortSignal,
  onEach: (assetId: string, state: "running" | "done") => void,
): Promise<void> {
  const queue = [...assets];
  const worker = async () => {
    for (let a = queue.shift(); a && !signal.aborted; a = queue.shift()) {
      onEach(a.id, "running");
      try {
        await store.addObservation(await runCheck(adapter, a, signal));
      } catch (e) {
        if (!(e instanceof CheckError && e.code === "cancelled")) console.warn(e);
      }
      onEach(a.id, "done");
    }
  };
  await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENT_ASSETS, assets.length) }, worker));
}
