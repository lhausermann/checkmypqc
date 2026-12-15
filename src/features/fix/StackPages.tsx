import { Prose } from "@/features/content/pages";
import { pageHref, usePageMeta } from "@/features/seo/PageFrame";
import { useI18n } from "@/i18n";
import { FINDING_IDS, FINDINGS } from "./findings";
import { FindingItem, GuideBody, SeverityBadge } from "./FixPanel";
import { GUIDES } from "./guides";
import { NotFound } from "@/features/seo/NotFound";

const card = "flex flex-col gap-3 rounded-xl border bg-card p-5";

/** /fix/<stack>/: the steps, both modes with their snippets, the vendor source and related findings. */
export function StackPage({ id }: { id: string }) {
  const { t } = useI18n();
  const g = GUIDES.find((x) => x.id === id);
  const meta = usePageMeta(`/fix/${id}/`);
  if (!g || !meta) return <NotFound />;
  const steps = [t("static.step1", { needs: g.needs }), t("static.step2"), t("static.step3")];
  const findings = FINDING_IDS.filter((f) => FINDINGS[f].protocol === g.protocol && FINDINGS[f].fix);
  return (
    <Prose title={meta.title} lead={meta.description}>
      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">{t("static.steps")}</h2>
        <ol className="ml-5 list-decimal space-y-1">
          {steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </section>
      {(["transition", "require"] as const).map((m) => (
        <section key={m} className={card}>
          <h2 className="text-lg font-semibold">{t(`fix.mode.${m}`)}</h2>
          {m === "require" && <p className="text-sm text-muted-foreground">{t(`fix.requireWarning.${g.protocol}`)}</p>}
          <GuideBody guide={g} mode={m} showNeeds={false} />
        </section>
      ))}
      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">{t("static.findings")}</h2>
        <ul className="flex flex-col gap-2">
          {findings.map((f) => (
            <li key={f}>
              <a className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-4 py-3 hover:border-primary/40" href={pageHref(`/findings/${f}/`)}>
                <SeverityBadge severity={FINDINGS[f].severity} />
                <span className="font-medium">{t(`finding.${f}.title`)}</span>
                <code className="text-xs text-muted-foreground">{f}</code>
              </a>
            </li>
          ))}
        </ul>
      </section>
      <p className="text-sm text-muted-foreground">{t("fixPage.check")}</p>
    </Prose>
  );
}

/** /findings/: every finding the checker can report. */
export function FindingsIndexPage() {
  const { t } = useI18n();
  return (
    <Prose title={t("static.findings")} lead={t("static.findingsLead")}>
      <ul className="flex flex-col gap-2">
        {FINDING_IDS.map((id) => (
          <li key={id}>
            <a className="flex flex-col gap-1 rounded-lg border bg-card px-4 py-3 hover:border-primary/40" href={pageHref(`/findings/${id}/`)}>
              <span className="flex flex-wrap items-center gap-2">
                <SeverityBadge severity={FINDINGS[id].severity} />
                <span className="font-medium">{t(`finding.${id}.title`)}</span>
              </span>
              <code className="text-xs text-muted-foreground">{id}</code>
            </a>
          </li>
        ))}
      </ul>
    </Prose>
  );
}

/** /findings/<ID>/: what the finding means, its source, and the stacks whose guide fixes it. */
export function FindingPage({ id }: { id: string }) {
  const { t } = useI18n();
  const f = FINDINGS[id];
  const meta = usePageMeta(`/findings/${id}/`);
  if (!f || !meta) return <NotFound />;
  const stacks = GUIDES.filter((g) => g.protocol === f.protocol);
  return (
    <Prose title={t(`finding.${id}.title`)} lead={meta.description}>
      <ul>
        <FindingItem finding={{ id, severity: f.severity }} />
      </ul>
      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">{t("static.findingFix")}</h2>
        {f.fix ? (
          <>
            <p>{t("static.findingFixConfig")}</p>
            <ul className="grid gap-2 sm:grid-cols-2">
              {stacks.map((g) => (
                <li key={g.id}>
                  <a className="block rounded-lg border bg-card px-4 py-2.5 text-sm font-medium hover:border-primary/40" href={pageHref(`/fix/${g.id}/`)}>
                    {g.name}
                  </a>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>{t("static.findingNoConfig")}</p>
        )}
      </section>
    </Prose>
  );
}
