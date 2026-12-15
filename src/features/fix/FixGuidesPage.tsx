import { Prose } from "@/features/content/pages";
import { useI18n } from "@/i18n";
import { FINDING_IDS, FINDINGS } from "./findings";
import { FindingItem, GuideBody } from "./FixPanel";
import { GUIDES, GUIDE_GROUPS } from "./guides";
import { pageHref } from "@/features/seo/PageFrame";
import { stackTitle } from "@/features/seo/pages";

/** Learn → Fix guides: every finding the checker can report, and every stack's configuration. */
export function FixGuidesPage() {
  const { t } = useI18n();
  return (
    <Prose title={t("fixPage.title")} lead={t("fixPage.lead")}>
      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">{t("fixPage.modesTitle")}</h2>
        <p>{t("fixPage.transition")}</p>
        <p>{t("fixPage.require")}</p>
        <p className="text-sm text-muted-foreground">{t("fixPage.check")}</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">{t("fixPage.findingsTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("fixPage.findingsLead")}</p>
        <ul className="flex flex-col gap-2">
          {FINDING_IDS.map((id) => (
            <FindingItem key={id} finding={{ id, severity: FINDINGS[id].severity }} />
          ))}
        </ul>
      </section>

      {GUIDE_GROUPS.map((group) => (
        <section key={group} className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold">{t(`fix.group.${group}`)}</h2>
          {GUIDES.filter((g) => g.group === group).map((g) => (
            <details key={g.id} id={`stack-${g.id}`} className="group rounded-xl border bg-card p-4">
              <summary className="cursor-pointer font-medium">{g.name}</summary>
              <div className="mt-3 flex flex-col gap-4">
                <a className="self-start text-sm text-primary hover:underline" href={pageHref(`/fix/${g.id}/`)}>
                  {stackTitle(t, g)}
                </a>
                <div className="flex flex-col gap-2">
                  <p className="text-sm font-medium">{t("fix.mode.transition")}</p>
                  <GuideBody guide={g} mode="transition" />
                </div>
                <div className="flex flex-col gap-2">
                  <p className="text-sm font-medium">{t("fix.mode.require")}</p>
                  <GuideBody guide={g} mode="require" showNeeds={false} />
                </div>
              </div>
            </details>
          ))}
        </section>
      ))}
      <p className="text-sm text-muted-foreground">{t("fixPage.disclaimer")}</p>
    </Prose>
  );
}
