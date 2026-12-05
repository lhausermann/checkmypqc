import { ArrowRight, CircleAlert, ExternalLink, Laptop, Server, Building2 } from "lucide-react";
import type { ReactNode } from "react";
import { publisher } from "@publisher";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GitHubMark } from "@/components/github";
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

/** Online check goes through the checker, which keeps nothing; the private app connects directly. */
function PrivacyDiagram() {
  const { t } = useI18n();
  const node = "flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm font-medium";
  const arrow = (
    <svg viewBox="0 0 40 12" className="h-3 w-8 shrink-0 rotate-90 text-primary sm:rotate-0" aria-hidden>
      <path d="M2 6h32M28 1l6 5-6 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
  const Row = ({ label, children }: { label: string; children: ReactNode }) => (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center">{children}</div>
    </div>
  );
  return (
    <figure className="flex flex-col gap-5 rounded-xl border bg-background p-4 sm:p-6">
      <Row label={t("how.diagramOnline")}>
        <span className={node}><Laptop className="size-4 text-primary" aria-hidden />{t("how.diagramDevice")}</span>
        {arrow}
        <span className={node}>
          <Building2 className="size-4 text-primary" aria-hidden />
          {t("how.diagramChecker")}
          <span className="rounded-full bg-ok-bg px-2 text-xs font-normal text-ok">{t("how.diagramKeepsNothing")}</span>
        </span>
        {arrow}
        <span className={node}><Server className="size-4 text-primary" aria-hidden />{t("how.diagramService")}</span>
      </Row>
      <Row label={t("how.diagramPrivate")}>
        <span className={node}><Laptop className="size-4 text-primary" aria-hidden />{t("how.diagramDevice")}</span>
        {arrow}
        <span className={node}><Server className="size-4 text-primary" aria-hidden />{t("how.diagramService")}</span>
      </Row>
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
                <a href={publisher.sourceUrl} target="_blank" rel="noopener noreferrer"><GitHubMark /> {t("how.verifyCode")}</a>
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
  const name = publisherName(t);
  return (
    <Prose title={t("about.title")}>
      <p className="text-lg">{t("about.p1", { publisher: name })}</p>
      <p>{t("about.p2")}</p>
      <p>{t("about.p3")}</p>
      <div className="flex flex-wrap gap-2">
        {publisher.sourceUrl && (
          <Button asChild variant="outline">
            <a href={publisher.sourceUrl} target="_blank" rel="noopener noreferrer">
              <GitHubMark /> {t("about.source")}
            </a>
          </Button>
        )}
        {publisher.url && (
          <Button asChild variant="outline">
            <a href={publisher.url} target="_blank" rel="noopener noreferrer">
              {t("about.visit", { publisher: name })} <ExternalLink aria-hidden />
            </a>
          </Button>
        )}
      </div>
    </Prose>
  );
}

export function PrivacyPage() {
  const { t } = useI18n();
  const items = ["local", "network", "share", "mcp", "host", "analytics", "none", "contact"] as const;
  return (
    <Prose title={t("privacy.title")} lead={t("privacy.lead")} cta={false}>
      {items.map((k) => (
        <Section key={k} title={t(`privacy.${k}Title`)}>
          <p>{t(`privacy.${k}`, { publisher: publisherName(t) })}</p>
          {k === "network" && <p>{t("privacy.privateApp")}</p>}
        </Section>
      ))}
      <Section title={t("privacy.controlTitle")}>
        <p>{t("privacy.control")}</p>
        <Button asChild variant="outline" className="self-start">
          <a href={href("/data")}>{t("privacy.controlAction")}</a>
        </Button>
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
