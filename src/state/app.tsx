import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { detectCapability } from "@/core/adapters";
import type { Capability } from "@/core/adapters/types";
import type { Asset, Observation } from "@/core/types";
import { openStore, type Store } from "@/store/db";

interface AppState {
  ready: boolean;
  store: Store | null;
  capability: Capability | null;
  assets: Asset[];
  /** Newest first, per asset. */
  history: Map<string, Observation[]>;
  refresh(): Promise<void>;
  registryOpen: boolean;
  registryFocus?: string;
  openRegistry(focus?: string): void;
  closeRegistry(): void;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<Store | null>(null);
  const [capability, setCapability] = useState<Capability | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [history, setHistory] = useState(new Map<string, Observation[]>());
  const [registryOpen, setRegistryOpen] = useState(false);
  const [registryFocus, setRegistryFocus] = useState<string>();

  const load = useCallback(async (s: Store) => {
    const list = await s.listAssets();
    const m = new Map<string, Observation[]>();
    for (const a of list) m.set(a.id, await s.observations(a.id));
    setAssets(list);
    setHistory(m);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [s, c] = await Promise.all([__TARGET__ === "app" ? openStore() : Promise.resolve(null), detectCapability()]);
      if (!alive) return;
      setStore(s);
      setCapability(c);
      if (s) await load(s);
    })();
    return () => {
      alive = false;
    };
  }, [load]);

  const value = useMemo<AppState>(
    () => ({
      ready: capability !== null,
      store,
      capability,
      assets,
      history,
      refresh: async () => {
        if (store) await load(store);
      },
      registryOpen,
      registryFocus,
      openRegistry: (focus) => {
        setRegistryFocus(focus);
        setRegistryOpen(true);
      },
      closeRegistry: () => setRegistryOpen(false),
    }),
    [store, capability, assets, history, load, registryOpen, registryFocus],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside provider");
  return v;
}

export const latestGood = (list: Observation[] | undefined) => list?.find((o) => !o.error) ?? list?.[0];
export const STALE_MS = 24 * 60 * 60 * 1000;
