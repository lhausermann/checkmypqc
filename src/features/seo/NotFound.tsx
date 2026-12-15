import { Button } from "@/components/ui/button";
import { Prose } from "@/features/content/pages";
import { useI18n } from "@/i18n";
import { href } from "@/lib/router";

/** Unknown page on the website (the app falls back to the checker). */
export function NotFound() {
  const { t } = useI18n();
  return (
    <Prose title={t("notFound.title")} lead={t("notFound.lead")} cta={false}>
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <a href={href("/")}>{t("static.checkAction")}</a>
        </Button>
        <Button asChild variant="outline">
          <a href={href("/learn")}>{t("nav.learn")}</a>
        </Button>
      </div>
    </Prose>
  );
}
