import { ChevronRight, ShieldCheck } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import { href } from "@/lib/router";
import { findPage, sitePages, type PageMeta } from "./pages";

/** The page list for the current language (titles, crumbs, related links). */
export function usePages(): PageMeta[] {
  const { t, locale } = useI18n();
  return useMemo(() => sitePages(t, locale), [t, locale]);
}

export function usePageMeta(path: string): PageMeta | undefined {
  const pages = usePages();
  return findPage(pages, path);
}

/** Link to a language-neutral page path ("/fix/nginx/"). */
export const pageHref = (path: string) => href(path === "/" ? "/" : path.replace(/\/$/, ""));

function Breadcrumbs({ meta }: { meta: PageMeta }) {
  if (!meta.crumbs.length) return null;
  return (
    <nav aria-label="Breadcrumb" className="pt-4 text-sm text-muted-foreground sm:pt-6">
      <ol className="flex flex-wrap items-center gap-1">
        {meta.crumbs.map((c) => (
          <li key={c.path} className="flex items-center gap-1">
            <a className="hover:text-foreground hover:underline underline-offset-4" href={pageHref(c.path)}>
              {c.name}
            </a>
            <ChevronRight className="size-3.5" aria-hidden />
          </li>
        ))}
        <li aria-current="page" className="truncate text-foreground/80">
          {meta.title}
        </li>
      </ol>
    </nav>
  );
}

function CheckBox() {
  const { t } = useI18n();
  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="flex items-center gap-2 font-medium">
          <ShieldCheck className="size-4 text-primary" aria-hidden /> {t("static.checkTitle")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("static.checkBody")}</p>
      </div>
      <Button asChild className="shrink-0">
        <a href={href("/")}>{t("static.checkAction")}</a>
      </Button>
    </section>
  );
}

/**
 * Around every content page: breadcrumbs above; below, the date it was last updated, related pages and
 * a "check your site" box. The page itself renders its title (h1), lead and body.
 */
export function PageFrame({ path, children }: { path: string; children: ReactNode }) {
  const { t, locale } = useI18n();
  const meta = usePageMeta(path);
  if (!meta?.frame) return <>{children}</>;
  const updated = meta.updated ? new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(new Date(meta.updated + "T00:00:00Z")) : undefined;
  return (
    <>
      <Breadcrumbs meta={meta} />
      {children}
      <div className="mt-8 flex flex-col gap-6">
        {updated && <p className="text-xs text-muted-foreground">{t("static.updated", { date: updated })}</p>}
        {meta.related.length > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold">{t("static.related")}</h2>
            <ul className="grid gap-2 sm:grid-cols-2">
              {meta.related.map((r) => (
                <li key={r.path}>
                  <a className="flex h-full items-center justify-between gap-2 rounded-lg border bg-card px-4 py-3 text-sm font-medium hover:border-primary/40" href={pageHref(r.path)}>
                    {r.name} <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
        <CheckBox />
      </div>
    </>
  );
}
