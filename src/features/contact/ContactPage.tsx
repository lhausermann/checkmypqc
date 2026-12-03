import { ExternalLink, MessageCircle, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { publisher } from "@publisher";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Prose } from "@/features/content/pages";
import { useI18n } from "@/i18n";

function Placeholder() {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-input bg-background p-10 text-center">
      <MessageCircle className="size-8 text-muted-foreground" aria-hidden />
      <p className="font-medium">{t("contact.placeholder")}</p>
      <p className="text-sm text-muted-foreground">{t("contact.placeholderBody")}</p>
    </div>
  );
}

const HS_SCRIPT_ID = "hs-form-embed";

/**
 * HubSpot loads only on the website, only after an explicit click (PRD §9: no third-party
 * runtime scripts by default). HubSpot's embed script scans for `.hs-form-frame` elements when
 * it runs, so the frame div is rendered first and the script is (re)inserted after it.
 */
function HubSpotEmbed() {
  const { t } = useI18n();
  const [load, setLoad] = useState(false);
  const { hubspotPortalId: portalId, hubspotFormId: formId, hubspotRegion: region } = publisher.contact;
  useEffect(() => {
    if (!load) return;
    document.getElementById(HS_SCRIPT_ID)?.remove();
    const s = document.createElement("script");
    s.id = HS_SCRIPT_ID;
    s.src = `https://js-${region}.hsforms.net/forms/embed/${portalId}.js`;
    s.defer = true;
    s.referrerPolicy = "strict-origin";
    document.body.appendChild(s);
  }, [load, portalId, region]);
  if (!portalId || !formId) return <Placeholder />;
  return load ? (
    <div className="hs-form-frame min-h-64" data-region={region} data-form-id={formId} data-portal-id={portalId} />
  ) : (
    <div className="flex flex-col items-start gap-3 rounded-xl border bg-background p-5">
      <p className="text-sm text-muted-foreground">{t("contact.embedNotice")}</p>
      <Button onClick={() => setLoad(true)}>{t("contact.loadForm")}</Button>
    </div>
  );
}

export function ContactPage() {
  const { t } = useI18n();
  const name = publisher.name || t("contact.fallbackPublisher");
  const { mode, url } = publisher.contact;
  // The app never embeds third-party code: it sends people to the website's contact page.
  const appLink = publisher.siteUrl ? `${publisher.siteUrl.replace(/\/$/, "")}/#/contact` : "";

  let body;
  if (__TARGET__ === "app") body = appLink ? <LinkOut href={appLink} /> : <Placeholder />;
  else if (mode === "embed") body = <HubSpotEmbed />;
  else body = url ? <LinkOut href={url} /> : <Placeholder />;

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

function LinkOut({ href }: { href: string }) {
  const { t } = useI18n();
  return (
    <Button asChild size="lg">
      <a href={href} target="_blank" rel="noopener noreferrer">
        {t("contact.openForm")} <ExternalLink aria-hidden />
      </a>
    </Button>
  );
}
