import { ArrowRight, CircleAlert, ExternalLink, Laptop, Server, Building2, Globe2 } from "lucide-react";
import type { ReactNode } from "react";
import { publisher } from "@publisher";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LEARN_ITEMS } from "@/components/layout/nav";
import { ContactCta } from "@/features/contact/ContactCta";
import { RegistryTable } from "@/features/registry/RegistryTable";
import { useI18n } from "@/i18n";
import { href } from "@/lib/router";
import { CHECKED_ON, MIGRATION } from "./migration";

export function Prose({ title, lead, children, cta = true }: { title: string; lead?: string; children?: ReactNode; cta?: boolean }) {
  return (
    <article className="flex flex-col gap-6 pt-4 sm:pt-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        {lead && <p className="text-lg text-muted-foreground">{lead}</p>}
      </header>
      <div className="flex flex-col gap-6 [&_p]:leading-relaxed">{children}</div>
      {cta && <ContactCta />}
    </article>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

const publisherName = (t: (k: string) => string) => publisher.name || t("contact.fallbackPublisher");

export function LearnIndex() {
  const { t } = useI18n();
  return (
    <Prose title={t("learn.title")} lead={t("learn.subtitle")}>
      <div className="grid gap-3 sm:grid-cols-2">
        {LEARN_ITEMS.map((i) => (
          <a key={i.path} href={href(i.path)} className="group rounded-xl border bg-card p-5 hover:border-primary/40">
            <p className="flex items-center justify-between font-medium">
              {t(`learnMenu.${i.key}`)}
              <ArrowRight className="size-4 text-muted-foreground group-hover:text-primary" aria-hidden />
            </p>
            <p className="mt-1 text-sm text-muted-foreground">{t(`learnMenu.${i.key}Desc`)}</p>
          </a>
        ))}
      </div>
    </Prose>
  );
}

/** Your device → service, with the publisher drawn outside the path. */
function PrivacyDiagram() {
  const { t } = useI18n();
  const box = "flex flex-col items-center gap-2 rounded-xl border bg-card p-4 text-center text-sm font-medium";
  return (
    <figure className="rounded-xl border bg-background p-4 sm:p-6">
      <div className="grid items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
        <div className={box}>
          <Laptop className="size-6 text-primary" aria-hidden />
          {t("how.diagramDevice")}
        </div>
        <div className="flex items-center justify-center text-primary" aria-hidden>
          <svg viewBox="0 0 80 16" className="h-4 w-20 rotate-90 sm:rotate-0">
            <path d="M2 8h72M66 2l8 6-8 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <div className={box}>
          <Server className="size-6 text-primary" aria-hidden />
          {t("how.diagramService")}
        </div>
      </div>
      <div className="mt-4 flex flex-col items-center gap-2 sm:flex-row sm:justify-between">
        <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
          <Globe2 className="size-4" aria-hidden /> {t("how.diagramDns")}
        </span>
        <span className="inline-flex items-center gap-2 rounded-full border border-dashed px-3 py-1 text-xs text-muted-foreground">
          <Building2 className="size-4" aria-hidden /> {t("how.diagramPublisher")} <span className="font-medium">— {t("how.diagramNotInPath")}</span>
        </span>
      </div>
    </figure>
  );
}

export function HowItWorksPage() {
  const { t } = useI18n();
  return (
    <Prose title={t("how.title")}>
      <ol className="grid gap-3 sm:grid-cols-2">
        {[1, 2, 3, 4].map((n) => (
          <li key={n} className="flex gap-3 rounded-xl border bg-card p-4">
            <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-primary">{n}</span>
            <span>{t(`how.step${n}`)}</span>
          </li>
        ))}
      </ol>
      <Section title={t("how.detailTitle")}>
        <p>{t("how.detailTls")}</p>
        <p>{t("how.detailSsh")}</p>
      </Section>
      <Card className="border-ok/30">
        <CardHeader>
          <CardTitle className="text-xl">{t("how.privateTitle")}</CardTitle>
          <p className="text-muted-foreground">{t("how.privateLead")}</p>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <PrivacyDiagram />
          <ul className="flex flex-col gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <li key={n} className="flex gap-2">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-ok" aria-hidden />
                {t(`how.private${n}`)}
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">{t("how.verify")}</p>
          <div className="flex flex-wrap gap-2">
            {publisher.sourceUrl && (
              <Button asChild variant="outline" size="sm">
                <a href={publisher.sourceUrl} target="_blank" rel="noopener noreferrer">{t("how.verifyCode")} <ExternalLink aria-hidden /></a>
              </Button>
            )}
            <Button asChild variant="outline" size="sm">
              <a href={href("/privacy")}>{t("how.verifyPrivacy")}</a>
            </Button>
          </div>
        </CardContent>
      </Card>
    </Prose>
  );
}

export function WhyPqcPage() {
  const { t } = useI18n();
  return (
    <Prose title={t("why.title")} lead={t("why.p1")}>
      <Section title={t("why.hndlTitle")}><p>{t("why.hndl")}</p></Section>
      <Section title={t("why.kexTitle")}><p>{t("why.kex")}</p></Section>
      <Section title={t("why.hybridTitle")}><p>{t("why.hybrid")}</p></Section>
    </Prose>
  );
}

export function MigrationPage() {
  const { t, locale } = useI18n();
  const fmt = (d: string) => new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z"));
  return (
    <Prose title={t("migration.title")} lead={t("migration.lead")}>
      {MIGRATION.map((g) => (
        <Section key={g.group} title={t(`migration.${g.group}`)}>
          <ol className="flex flex-col gap-3">
            {g.items.map((i) => (
              <li key={i.key} className="rounded-xl border bg-card p-4 sm:p-5">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {i.issuer} · <time dateTime={i.date}>{fmt(i.date)}</time>
                </p>
                <h3 className="mt-1 font-semibold">{t(`migration.items.${i.key}.title`)}</h3>
                <p className="mt-1 text-sm">{t(`migration.items.${i.key}.body`)}</p>
                {i.secondary && (
                  <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-warn">
                    <CircleAlert className="size-3.5" aria-hidden /> {t("migration.secondary")}
                  </p>
                )}
                <a href={i.url} target="_blank" rel="noopener noreferrer" className="mt-2 flex items-center gap-1 text-xs text-primary hover:underline">
                  {t("common.source")} · {t("common.checkedOn", { date: fmt(CHECKED_ON) })} <ExternalLink className="size-3" aria-hidden />
                </a>
              </li>
            ))}
          </ol>
        </Section>
      ))}
      <p className="text-sm text-muted-foreground">{t("migration.disclaimer")}</p>
    </Prose>
  );
}

export function NextStepsPage() {
  const { t } = useI18n();
  return (
    <Prose title={t("next.title")} lead={t("next.lead")}>
      <ol className="flex flex-col gap-3">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <li key={n} className="flex gap-4 rounded-xl border bg-card p-4 sm:p-5">
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary font-semibold text-primary">{n}</span>
            <div>
              <p className="font-medium">{t(`next.i${n}t`)}</p>
              <p className="text-sm text-muted-foreground">{t(`next.i${n}`)}</p>
            </div>
          </li>
        ))}
      </ol>
    </Prose>
  );
}

export function ScopePage() {
  const { t } = useI18n();
  return (
    <Prose title={t("scope.title")}>
      <p>{t("scope.p1")}</p>
      <p>{t("scope.p2")}</p>
      <p>{t("scope.p3")}</p>
    </Prose>
  );
}

export function AboutPage() {
  const { t } = useI18n();
  return (
    <Prose title={t("about.title")}>
      <p>{t("about.p1", { publisher: publisherName(t) })}</p>
      <p>{t("about.p2")}</p>
    </Prose>
  );
}

export function PrivacyPage() {
  const { t } = useI18n();
  const items = ["local", "network", "host", "none", "contact"] as const;
  return (
    <Prose title={t("privacy.title")} lead={t("privacy.lead")} cta={false}>
      {items.map((k) => (
        <Section key={k} title={t(`privacy.${k}Title`)}>
          <p>{t(`privacy.${k}`)}</p>
        </Section>
      ))}
      <Section title={t("privacy.controlTitle")}>
        <p>{t("privacy.control")}</p>
        {__TARGET__ === "app" && (
          <Button asChild variant="outline" className="self-start">
            <a href={href("/data")}>{t("privacy.controlAction")}</a>
          </Button>
        )}
      </Section>
    </Prose>
  );
}

export function AlgorithmsPage() {
  const { t } = useI18n();
  return (
    <Prose title={t("registry.title")} lead={t("registry.description")} cta={false}>
      <Card className="p-4 sm:p-6">
        <RegistryTable />
      </Card>
    </Prose>
  );
}
