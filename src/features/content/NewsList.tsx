import { ArrowRight, Rss } from "lucide-react";
import { useI18n } from "@/i18n";
import { href } from "@/lib/router";
import { NEWS, NEWS_UPDATED } from "./news";

function useFmt() {
  const { locale } = useI18n();
  return (d: string) => new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z"));
}

/** Dated updates, newest first; `limit` for the home page. */
export function NewsList({ limit }: { limit?: number }) {
  const { t } = useI18n();
  const fmt = useFmt();
  const items = limit ? NEWS.slice(0, limit) : NEWS;
  return (
    <ol className={limit ? "grid gap-3 sm:grid-cols-3" : "flex flex-col gap-3"}>
      {items.map((n) => (
        <li key={`${n.date}-${n.key}`} className="flex flex-col gap-1 rounded-xl border bg-card p-4">
          <time dateTime={n.date} className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{fmt(n.date)}</time>
          <a href={href(n.path)} className="font-medium hover:underline">{t(`news.items.${n.key}.title`)}</a>
          <p className="text-sm text-muted-foreground">{t(`news.items.${n.key}.body`)}</p>
        </li>
      ))}
    </ol>
  );
}

/** Home page: the three latest updates and the sources we follow. */
export function HomeNews() {
  const { t } = useI18n();
  const fmt = useFmt();
  return (
    <section aria-labelledby="news" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="news" className="text-lg font-semibold">{t("news.homeTitle")}</h2>
        <span className="text-xs text-muted-foreground">{t("news.updated", { date: fmt(NEWS_UPDATED) })}</span>
      </div>
      <p className="text-sm text-muted-foreground">{t("news.following")}</p>
      <NewsList limit={3} />
      <a href={href("/news")} className="inline-flex items-center gap-1 self-start text-sm text-primary hover:underline">
        {t("news.all")} <ArrowRight className="size-3.5" aria-hidden />
      </a>
    </section>
  );
}

/** /news/: every update, with the feed link. */
export function NewsPage() {
  const { t } = useI18n();
  return (
    <article className="flex flex-col gap-6 pt-4 sm:pt-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("news.title")}</h1>
        <p className="text-lg text-muted-foreground">{t("news.lead")}</p>
        <a href="/news/feed.xml" className="inline-flex items-center gap-1.5 self-start text-sm text-primary hover:underline">
          <Rss className="size-3.5" aria-hidden /> {t("news.feed")}
        </a>
      </header>
      <NewsList />
    </article>
  );
}
