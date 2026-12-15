import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import en from "./locales/en.json";
import { onRouteChange, parsePath, PATH_MODE, setLinkLocale } from "@/lib/router";

type Dict = Record<string, unknown>;

const modules = import.meta.glob<{ default: Dict }>("./locales/*.json", { eager: true });
export const LOCALES: Record<string, Dict> = Object.fromEntries(
  Object.entries(modules).map(([path, m]) => [path.replace(/^.*\/(.+)\.json$/, "$1"), m.default]),
);
/** Launch locales, in selector order. A locale ships only when its file exists and is complete. */
export const SUPPORTED = ["en", "fr", "de", "es", "it", "nl"].filter((l) => l in LOCALES);
const STORAGE_KEY = "pqc-check.locale";

export function savedLocale(): string | undefined {
  if (typeof localStorage === "undefined") return undefined;
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v && SUPPORTED.includes(v) ? v : undefined;
  } catch {
    return undefined;
  }
}

/** explicit → saved → first navigator.languages subtag match → en (PRD §13). Never IP-based. */
export function resolveLocale(explicit?: string, saved = savedLocale(), langs: readonly string[] = typeof navigator === "undefined" ? [] : navigator.languages ?? []): string {
  if (explicit && SUPPORTED.includes(explicit)) return explicit;
  if (saved) return saved;
  for (const l of langs) {
    const base = l.toLowerCase().split("-")[0];
    if (SUPPORTED.includes(base)) return base;
  }
  return "en";
}

function lookup(dict: Dict, key: string): unknown {
  return key.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Dict)[k] : undefined), dict);
}

export type Vars = Record<string, string | number>;
export type TFn = (key: string, vars?: Vars) => string;

interface I18n {
  locale: string;
  setLocale(l: string): void;
  t: TFn;
  formatDate(iso: string): string;
  formatRelative(iso: string): string;
  formatNumber(n: number): string;
}

/** The `t` function of one language (also used at build time to prerender pages). */
export function translator(locale: string): TFn {
  const dict = LOCALES[locale] ?? en;
  const plural = new Intl.PluralRules(locale);
  return (key, vars) => {
    let k = key;
    if (vars && typeof vars.count === "number") {
      const pk = `${key}_${plural.select(vars.count)}`;
      k = lookup(dict, pk) !== undefined || lookup(en, pk) !== undefined ? pk : `${key}_other`;
    }
    const raw = lookup(dict, k) ?? lookup(en, k);
    if (typeof raw !== "string") return key;
    return vars ? raw.replace(/\{(\w+)\}/g, (_, v) => (v in vars ? String(vars[v]) : `{${v}}`)) : raw;
  };
}

const Ctx = createContext<I18n | null>(null);

/** Remember the visitor's explicit language choice. */
export function saveLocale(l: string) {
  try {
    localStorage.setItem(STORAGE_KEY, l);
  } catch {
    /* storage blocked: keep for this session */
  }
}

/**
 * On the website the language comes from the URL (`initialLocale`, then the route); the app resolves it
 * from the saved choice and the browser's languages.
 */
export function I18nProvider({ children, initialLocale }: { children: ReactNode; initialLocale?: string }) {
  const [locale, setLocaleState] = useState(() => resolveLocale(initialLocale));
  // Links rendered below keep this language (website paths carry the /<lang>/ prefix).
  if (PATH_MODE) setLinkLocale(locale);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  // Website: following a link to /fr/… switches the language (without saving it as a choice).
  useEffect(() => {
    if (!PATH_MODE) return;
    return onRouteChange(() => {
      const l = parsePath(location.pathname).locale;
      if (SUPPORTED.includes(l)) setLocaleState(l);
    });
  }, []);

  const setLocale = useCallback((l: string) => {
    if (!SUPPORTED.includes(l)) return;
    saveLocale(l);
    setLocaleState(l);
  }, []);

  const value = useMemo<I18n>(() => {
    const t = translator(locale);
    const dtf = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    const nf = new Intl.NumberFormat(locale);
    return {
      locale,
      setLocale,
      t,
      formatDate: (iso) => dtf.format(new Date(iso)),
      formatRelative: (iso) => {
        const s = (Date.parse(iso) - Date.now()) / 1000;
        const abs = Math.abs(s);
        if (abs < 60) return rtf.format(Math.round(s), "second");
        if (abs < 3600) return rtf.format(Math.round(s / 60), "minute");
        if (abs < 86400) return rtf.format(Math.round(s / 3600), "hour");
        return rtf.format(Math.round(s / 86400), "day");
      },
      formatNumber: (n) => nf.format(n),
    };
  }, [locale, setLocale]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error("useI18n outside provider");
  return v;
}
