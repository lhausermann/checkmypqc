import { MessageCircle } from "lucide-react";
import { useEffect } from "react";
import { publisher } from "@publisher";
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
 * A HubSpot form, loaded as soon as its page opens (Contact and Get updates only, website only; the
 * private app never loads third-party code). The page says so under the form, and so does the privacy
 * page. HubSpot's embed script scans for `.hs-form-frame` elements when it runs, so the frame div is
 * rendered first and the script is (re)inserted after it.
 * Used by Contact (`publisher.contact`) and Get updates (`publisher.updates`), same portal and region.
 */
export function HubSpotForm({ formId, placeholder }: { formId: string; loadLabel?: string; placeholder?: string }) {
  const { t } = useI18n();
  const { hubspotPortalId: portalId, hubspotRegion: region } = publisher.contact;
  const ready = !!portalId && !!formId;
  useEffect(() => {
    if (!ready) return;
    document.getElementById(HS_SCRIPT_ID)?.remove();
    const s = document.createElement("script");
    s.id = HS_SCRIPT_ID;
    s.src = `https://js-${region}.hsforms.net/forms/embed/${portalId}.js`;
    s.defer = true;
    s.referrerPolicy = "strict-origin";
    document.body.appendChild(s);
  }, [ready, formId, portalId, region]);
  if (!ready) return <FormPlaceholder title={placeholder} />;
  return (
    <div className="flex flex-col gap-3">
      <div className="hs-form-frame min-h-64" data-region={region} data-form-id={formId} data-portal-id={portalId} />
      <p className="text-xs text-muted-foreground">{t("contact.embedNotice")}</p>
    </div>
  );
}
