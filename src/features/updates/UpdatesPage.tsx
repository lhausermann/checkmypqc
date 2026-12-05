import { ExternalLink, ShieldCheck } from "lucide-react";
import { publisher } from "@publisher";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Prose } from "@/features/content/pages";
import { FormPlaceholder, HubSpotForm } from "@/features/contact/HubSpotForm";
import { useI18n } from "@/i18n";

/** Get updates: PQC deadlines, browser changes and new checks, by email (HubSpot form, loaded when the page opens). */
export function UpdatesPage() {
  const { t } = useI18n();
  const formId = publisher.updates.hubspotFormId;
  const siteLink = `${(publisher.siteUrl || "https://checkmypqc.com").replace(/\/$/, "")}/#/updates`;
  let body;
  if (__TARGET__ === "app")
    body = (
      <Button asChild size="lg">
        <a href={siteLink} target="_blank" rel="noopener noreferrer">
          {t("updates.openSite")} <ExternalLink aria-hidden />
        </a>
      </Button>
    );
  else if (publisher.contact.mode === "embed") body = <HubSpotForm formId={formId} loadLabel={t("updates.loadForm")} placeholder={t("updates.placeholder")} />;
  else body = <FormPlaceholder title={t("updates.placeholder")} />;
  return (
    <Prose title={t("updates.title")} lead={t("updates.lead")} cta={false}>
      <ul className="flex list-disc flex-col gap-1 pl-5">
        {[1, 2, 3, 4].map((n) => (
          <li key={n}>{t(`updates.item${n}`)}</li>
        ))}
      </ul>
      <Card>
        <CardContent className="pt-5 sm:pt-6">{body}</CardContent>
      </Card>
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden />
        {t("updates.privacy", { publisher: publisher.name })}
      </p>
    </Prose>
  );
}
