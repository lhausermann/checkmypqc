import { ExternalLink } from "lucide-react";
import { useI18n } from "@/i18n";
import { Prose } from "./pages";
import { REFERENCE_GROUPS, REFERENCES } from "./references";

/** Learn → References: the primary sources behind the checker's verdicts, findings and guidance. */
export function ReferencesPage() {
  const { t, locale } = useI18n();
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" });
  return (
    <Prose title={t("refsPage.title")} lead={t("refsPage.lead")}>
      {REFERENCE_GROUPS.map((group) => (
        <section key={group} className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">{t(`refsPage.group.${group}`)}</h2>
          <ul className="flex flex-col gap-3">
            {REFERENCES.filter((r) => r.group === group).map((r) => (
              <li key={r.id} id={`ref-${r.id}`} className="flex flex-col gap-1 rounded-lg border bg-card p-3">
                <a className="inline-flex items-start gap-1 font-medium text-primary hover:underline" href={r.url} target="_blank" rel="noopener noreferrer">
                  <span>{r.title}</span> <ExternalLink className="mt-1 size-3 shrink-0" aria-hidden />
                </a>
                <p className="text-xs text-muted-foreground">
                  {r.publisher}
                  {r.date && ` · ${fmt.format(new Date(r.date + "T00:00:00Z"))}`}
                </p>
                <p className="text-sm text-muted-foreground">{t(`refs.${r.id}`)}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="text-sm text-muted-foreground">{t("refsPage.more")}</p>
    </Prose>
  );
}
