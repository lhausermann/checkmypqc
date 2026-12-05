import { Bell, MessageCircle } from "lucide-react";
import { publisher } from "@publisher";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import { trackCta } from "@/lib/analytics";
import { href } from "@/lib/router";

/** Website routes; the private app opens them on the public website (it never embeds third-party code). */
function siteLink(path: string): { href: string; external: boolean } {
  if (__TARGET__ === "app") return { href: `${(publisher.siteUrl || "https://checkmypqc.com").replace(/\/$/, "")}/#${path}`, external: true };
  return { href: href(path), external: false };
}

/**
 * The advisory call to action: "Get advisory" (contact form) and "Get updates" (sign-up). Shown at the end
 * of content pages, on result cards and on the home page. Clicks are counted in Matomo (category `CTA`).
 */
export function AdvisoryCta({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  const advisory = siteLink("/contact");
  const updates = siteLink("/updates");
  const ext = (l: { external: boolean }) => (l.external ? { target: "_blank", rel: "noopener noreferrer" } : {});
  return (
    <aside
      className={`flex flex-col gap-3 rounded-xl border border-dashed border-primary/30 bg-secondary/60 sm:flex-row sm:items-center sm:justify-between ${compact ? "p-4" : "p-5"}`}
      data-capture-exclude
    >
      <div>
        <p className="font-medium">{t("cta.title")}</p>
        <p className="text-sm text-muted-foreground">{t("cta.body")}</p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        <Button asChild variant="outline">
          <a href={updates.href} {...ext(updates)} onClick={() => trackCta("updates")}>
            <Bell aria-hidden /> {t("cta.updates")}
          </a>
        </Button>
        <Button asChild>
          <a href={advisory.href} {...ext(advisory)} onClick={() => trackCta("advisory")}>
            <MessageCircle aria-hidden /> {t("cta.advisory")}
          </a>
        </Button>
      </div>
    </aside>
  );
}

/** Kept for existing imports. */
export const ContactCta = AdvisoryCta;
