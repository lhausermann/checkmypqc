import { Download, ExternalLink } from "lucide-react";
import { publisher } from "@publisher";
import { Prose } from "@/features/content/pages";
import { pageHref } from "@/features/seo/PageFrame";
import { NotFound } from "@/features/seo/NotFound";
import { useI18n } from "@/i18n";
import { href } from "@/lib/router";
import { cn } from "@/lib/utils";
import { CUTOFF_SOURCE, formatPct, INDEX_MONTHS, indexHeadline, LICENSE, monthLabel, p256Headline, share, TRANCO, type IndexMonth } from "./data";

type Tone = "good" | "warn" | "mid" | "mute";
const FILL: Record<Tone, string> = { good: "bg-primary", warn: "bg-destructive", mid: "bg-amber-500", mute: "bg-slate-400" };

function Bar({ label, n, of, tone = "good", hint }: { label: string; n: number; of: number; tone?: Tone; hint?: string }) {
  const { locale } = useI18n();
  // A row with nothing in it says nothing; the method section says what is checked.
  if (n === 0) return null;
  const pct = formatPct(n, of, locale);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_6rem] items-center gap-x-3 gap-y-1">
      <span className="col-span-2 text-sm">{label}</span>
      <span className="h-2.5 overflow-hidden rounded-full border bg-muted" role="img" aria-label={`${label}: ${pct}`}>
        <span className={cn("block h-full", FILL[tone])} style={{ width: `${share(n, of).toFixed(1)}%` }} />
      </span>
      <span className="text-right text-sm tabular-nums">
        {pct} <span className="text-muted-foreground">({n})</span>
      </span>
      {hint && <span className="col-span-2 text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

const th = "whitespace-nowrap border-b px-2 py-2 text-left font-medium";
const td = "border-b px-2 py-1.5 align-top";
const num = "text-right tabular-nums";

function Month({ m }: { m: IndexMonth }) {
  const { t, locale } = useI18n();
  const s = m.summary;
  const pqOther = Math.max(0, s.verdicts.pqc_used + s.verdicts.pqc_supported - s.browserPq);
  const dns = s.unreachable.byReason.dns ?? 0;
  const noTls13 = s.findings["CMP-TLS-NO-TLS13"] ?? 0;
  const classicalHint = t("index.hintClassical") + (noTls13 ? " " + t("index.hintNoTls13", { n: noTls13 }) : "");
  const fmtDate = (iso: string) => new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(new Date(iso + "T00:00:00Z"));
  const methodVars = { top: String(m.tranco.top), id: m.tranco.id, date: fmtDate(m.tranco.date), workers: "8" };
  const section = "flex flex-col gap-3";
  const h2 = "text-xl font-semibold";
  const title = `${t("index.title")} · ${monthLabel(m.month, locale)}`;
  return (
    <Prose title={title} lead={indexHeadline(t, m, locale)}>
      <p>
        {p256Headline(t, m, locale)}{" "}
        <a className="text-primary hover:underline" href={CUTOFF_SOURCE} target="_blank" rel="noopener noreferrer">
          {t("static.source")}
        </a>
      </p>
      <p className="text-sm text-muted-foreground">{t("index.scanned", { scanned: s.scanned, reachable: s.reachable, unreachable: s.unreachable.total })}</p>

      <section className={section}>
        <h2 className={h2}>{t("index.keyExchangeTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("index.keyExchangeLead")}</p>
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-5">
          <Bar label={t("index.rowBrowserPq")} n={s.browserPq} of={s.reachable} hint={t("index.hintBrowserPq")} />
          <Bar label={t("index.rowPqOther")} n={pqOther} of={s.reachable} tone="mute" hint={t("index.hintPqOther")} />
          <Bar label={t("verdict.experimental.label")} n={s.verdicts.experimental} of={s.reachable} tone="mid" hint={t("index.hintExperimental")} />
          <Bar label={t("verdict.classical.label")} n={s.verdicts.classical} of={s.reachable} tone="warn" hint={classicalHint} />
          <Bar label={t("index.rowCnsa2")} n={s.cnsa2?.accepted ?? 0} of={s.cnsa2?.tested ?? 0} tone="mute" hint={t("index.hintCnsa2")} />
        </div>
      </section>

      <section className={section}>
        <h2 className={h2}>{t("index.chainTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("index.chainLead")}</p>
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-5">
          <Bar label={t("finding.CMP-TLS-CERT-CA-P256.title")} n={s.p256.caCertain} of={s.reachable} tone="warn" />
          <Bar label={t("finding.CMP-TLS-CERT-LEAF-P256.title")} n={s.p256.leaf} of={s.reachable} tone="warn" hint={t("index.hintLeafP256")} />
          <Bar label={t("finding.CMP-TLS-CERT-CA-P256-LIKELY.title")} n={s.p256.caLikely} of={s.reachable} tone="mid" />
          <Bar label={t("finding.CMP-TLS-TLS12-ACCEPTED.title")} n={s.tls12.accepted} of={s.tls12.tested} tone="mute" />
        </div>
      </section>

      <section className={section}>
        <h2 className={h2}>{t("index.trendTitle")}</h2>
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className={th}>{t("index.colMonth")}</th>
                <th className={cn(th, num)}>{t("index.colReachable")}</th>
                <th className={cn(th, num)}>{t("index.colBrowserPq")}</th>
                <th className={cn(th, num)}>{t("index.colTls12")}</th>
                <th className={cn(th, num)}>{t("index.colP256Ca")}</th>
              </tr>
            </thead>
            <tbody>
              {INDEX_MONTHS.slice()
                .reverse()
                .map((x) => {
                  const y = x.summary;
                  return (
                    <tr key={x.month}>
                      <td className={td}>
                        <a className="text-primary hover:underline" href={pageHref(`/index/${x.month}/`)}>
                          {monthLabel(x.month, locale)}
                        </a>
                      </td>
                      <td className={cn(td, num)}>{y.reachable}</td>
                      <td className={cn(td, num)}>{formatPct(y.browserPq, y.reachable, locale)}</td>
                      <td className={cn(td, num)}>{formatPct(y.tls12.accepted, y.tls12.tested, locale)}</td>
                      <td className={cn(td, num)}>{formatPct(y.p256.caCertain + y.p256.caLikely, y.reachable, locale)}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </section>

      <section className={section}>
        <h2 className={h2}>{t("index.topTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("index.topLead")}</p>
        <div className="max-h-[36rem] overflow-auto rounded-xl border bg-card">
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 bg-card">
              <tr>
                <th className={cn(th, num)}>{t("index.colRank")}</th>
                <th className={th}>{t("index.colSite")}</th>
                <th className={th}>{t("index.colResult")}</th>
                <th className={th}>{t("index.colBrowser")}</th>
                <th className={th}>{t("index.colLeaf")}</th>
                <th className={th}>{t("index.colChain")}</th>
              </tr>
            </thead>
            <tbody>
              {m.sites.map((r) => (
                <tr key={r.rank}>
                  <td className={cn(td, num)}>{r.rank}</td>
                  <td className={td}>{r.domain}</td>
                  <td className={td}>{t(`verdict.${r.verdict}.label`)}</td>
                  <td className={td}>{r.browser ?? "–"}</td>
                  <td className={td}>{r.leaf ?? "–"}</td>
                  <td className={td}>{r.cas.length ? [...new Set(r.cas)].join(", ") : t("index.none")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={section}>
        <h2 className={h2}>{t("index.methodTitle")}</h2>
        <ul className="ml-5 list-disc space-y-1.5">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <li key={n}>{t(`index.m${n}`, methodVars)}</li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">
          <a className="text-primary hover:underline" href={TRANCO} target="_blank" rel="noopener noreferrer">
            Tranco
          </a>
          {" · "}
          <a className="text-primary hover:underline" href={CUTOFF_SOURCE} target="_blank" rel="noopener noreferrer">
            {t("static.source")}: Chrome
          </a>
          {" · "}
          <a className="text-primary hover:underline" href={href("/learn/how-it-works")}>
            {t("learnMenu.howItWorks")}
          </a>
        </p>
      </section>

      <section className={section}>
        <h2 className={h2}>{t("index.downloadTitle")}</h2>
        <p>{t("index.downloadLead")}</p>
        <div className="flex flex-wrap gap-2">
          {(["json", "csv"] as const).map((ext) => (
            <a key={ext} className="inline-flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm font-medium hover:border-primary/40" href={`/index/data/${m.month}.${ext}`} download>
              <Download className="size-4" aria-hidden /> {t(ext === "json" ? "index.downloadJson" : "index.downloadCsv")}
            </a>
          ))}
          <a className="inline-flex items-center gap-1 self-center text-sm text-primary hover:underline" href={LICENSE} target="_blank" rel="noopener noreferrer">
            CC BY 4.0 <ExternalLink className="size-3" aria-hidden />
          </a>
        </div>
      </section>

      <section className={section}>
        <h2 className={h2}>{t("index.correctionsTitle")}</h2>
        <p>
          {t("index.corrections")}{" "}
          <a className="text-primary hover:underline" href={href("/contact")}>
            {t("footer.contact")}
          </a>
          {publisher.contactEmail && (
            <>
              {" · "}
              <a className="text-primary hover:underline" href={`mailto:${publisher.contactEmail}`}>
                {publisher.contactEmail}
              </a>
            </>
          )}
        </p>
      </section>

      <section className={section}>
        <h2 className={h2}>{t("index.notWebsitesTitle")}</h2>
        <p>{t("index.notWebsites", { scanned: s.scanned, reachable: s.reachable, dns, other: s.unreachable.total - dns })}</p>
      </section>
    </Prose>
  );
}

/** /index/ (latest month) and /index/YYYY-MM/. */
export function IndexPage({ month }: { month?: string }) {
  const latest = INDEX_MONTHS.at(-1);
  const m = month ? INDEX_MONTHS.find((x) => x.month === month) : latest;
  if (!m) return <NotFound />;
  return <Month m={m} />;
}
