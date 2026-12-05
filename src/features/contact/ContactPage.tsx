import { ExternalLink, ShieldCheck } from "lucide-react";
import { publisher } from "@publisher";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Prose } from "@/features/content/pages";
import { useI18n } from "@/i18n";
import { FormPlaceholder, HubSpotForm } from "./HubSpotForm";

export function ContactPage() {
  const { t } = useI18n();
  const name = publisher.name || t("contact.fallbackPublisher");
  const { mode, url } = publisher.contact;
  // The app never embeds third-party code: it sends people to the website's contact page.
  const appLink = publisher.siteUrl ? `${publisher.siteUrl.replace(/\/$/, "")}/#/contact` : "";

  let body;
  if (__TARGET__ === "app") body = appLink ? <LinkOut href={appLink} /> : <FormPlaceholder />;
  else if (mode === "embed") body = <HubSpotForm formId={publisher.contact.hubspotFormId} loadLabel={t("contact.loadForm")} />;
  else body = url ? <LinkOut href={url} /> : <FormPlaceholder />;

  return (
    <Prose title={t("contact.title")} lead={t("contact.lead", { publisher: name })} cta={false}>
      <p>{t("contact.body")}</p>
      <Card>
        <CardContent className="pt-5 sm:pt-6">{body}</CardContent>
      </Card>
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden />
        {t("contact.privacyNote", { publisher: name })}
      </p>
    </Prose>
  );
}

export function LinkOut({ href }: { href: string }) {
  const { t } = useI18n();
  return (
    <Button asChild size="lg">
      <a href={href} target="_blank" rel="noopener noreferrer">
        {t("contact.openForm")} <ExternalLink aria-hidden />
      </a>
    </Button>
  );
}
