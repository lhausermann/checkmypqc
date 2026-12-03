import { CheckCircle2, CircleSlash, ExternalLink } from "lucide-react";
import { publisher } from "@publisher";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { browserSupport } from "@/core/adapters";
import { Prose } from "@/features/content/pages";
import { useI18n } from "@/i18n";
import { href } from "@/lib/router";

export function InstallPage() {
  const { t } = useI18n();
  const support = browserSupport();
  return (
    <Prose title={t("install.title")} lead={t("install.lead")}>
      {support === "other" ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><CircleSlash className="size-5 text-neutral" aria-hidden />{t("install.otherTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col items-start gap-4">
            <p>{t("install.other")}</p>
            <Button asChild variant="outline"><a href={href("/learn/how-it-works")}>{t("install.otherAction")}</a></Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><CheckCircle2 className="size-5 text-ok" aria-hidden />{t("install.supportedTitle")}</CardTitle>
            <p className="text-muted-foreground">{t(support === "chromeos" ? "install.chromeos" : "install.desktop")}</p>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <h2 className="font-medium">{t("install.steps")}</h2>
            <ol className="flex flex-col gap-2">
              {[1, 2, 3].map((n) => (
                <li key={n} className="flex gap-3">
                  <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-primary">{n}</span>
                  {t(`install.step${n}`)}
                </li>
              ))}
            </ol>
            {publisher.releasesUrl && (
              <Button asChild className="self-start">
                <a href={publisher.releasesUrl} target="_blank" rel="noopener noreferrer">{t("install.releases")} <ExternalLink aria-hidden /></a>
              </Button>
            )}
          </CardContent>
        </Card>
      )}
      <Alert variant="info">
        <AlertDescription>{t("install.status")}</AlertDescription>
      </Alert>
    </Prose>
  );
}
