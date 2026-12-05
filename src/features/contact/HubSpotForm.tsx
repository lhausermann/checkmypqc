import { MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { publisher } from "@publisher";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";

export function FormPlaceholder({ title }: { title?: string }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-input bg-background p-10 text-center">
      <MessageCircle className="size-8 text-muted-foreground" aria-hidden />
      <p className="font-medium">{title ?? t("contact.placeholder")}</p>
      <p className="text-sm text-muted-foreground">{t("contact.placeholderBody")}</p>
    </div>
  );
}

const HS_SCRIPT_ID = "hs-form-embed";

/**
 * A HubSpot form, loaded only on the website and only after an explicit click (PRD §9: no
 * third-party runtime scripts by default). HubSpot's embed script scans for `.hs-form-frame`
 * elements when it runs, so the frame div is rendered first and the script is (re)inserted after it.
 * Used by Contact (`publisher.contact`) and Get updates (`publisher.updates`), same portal and region.
 */
export function HubSpotForm({ formId, loadLabel, placeholder }: { formId: string; loadLabel: string; placeholder?: string }) {
  const { t } = useI18n();
  const [load, setLoad] = useState(false);
  const { hubspotPortalId: portalId, hubspotRegion: region } = publisher.contact;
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
  if (!portalId || !formId) return <FormPlaceholder title={placeholder} />;
  return load ? (
    <div className="hs-form-frame min-h-64" data-region={region} data-form-id={formId} data-portal-id={portalId} />
  ) : (
    <div className="flex flex-col items-start gap-3 rounded-xl border bg-background p-5">
      <p className="text-sm text-muted-foreground">{t("contact.embedNotice")}</p>
      <Button onClick={() => setLoad(true)}>{loadLabel}</Button>
    </div>
  );
}
