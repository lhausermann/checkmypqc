import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import { href } from "@/lib/router";

export function ContactCta() {
  const { t } = useI18n();
  return (
    <aside className="flex flex-col gap-3 rounded-xl border border-dashed border-primary/30 bg-secondary/60 p-5 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="font-medium">{t("contact.ctaTitle")}</p>
        <p className="text-sm text-muted-foreground">{t("contact.ctaBody")}</p>
      </div>
      <Button asChild variant="outline" className="shrink-0">
        <a href={href("/contact")}>
          <MessageCircle aria-hidden /> {t("contact.ctaAction")}
        </a>
      </Button>
    </aside>
  );
}
