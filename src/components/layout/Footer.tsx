import { publisher } from "@publisher";
import { registry } from "@/core/registry";
import { GitHubMark } from "@/components/github";
import { useI18n } from "@/i18n";
import { href } from "@/lib/router";
import { LanguageSelect } from "./LanguageSelect";

export function Footer({ engineVersion }: { engineVersion: string }) {
  const { t } = useI18n();
  const link = "rounded text-muted-foreground hover:text-foreground hover:underline underline-offset-4";
  return (
    <footer className="mt-16 border-t bg-card">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 text-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <a className={link} href={href("/learn/how-it-works")}>{t("footer.howItWorks")}</a>
            <a className={link} href={href("/about")}>{t("footer.about")}</a>
            <a className={link} href={href("/privacy")}>{t("footer.privacy")}</a>
            <a className={link} href={href("/contact")}>{t("footer.contact")}</a>
            <a className={link} href={href("/updates")}>{t("footer.updates")}</a>
            <a className={link} href={href("/data")}>{t("nav.yourData")}</a>
            {__TARGET__ === "site" && (
              <a className={link} href="/llms.txt" title="Plain-text summary of this site for AI assistants">
                llms.txt
              </a>
            )}
          </nav>
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">{t("footer.language")}</span>
            <LanguageSelect className="h-9 w-40" />
          </div>
        </div>
        <div className="flex flex-col gap-2 border-t pt-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            {t("footer.openSource")}
            {publisher.sourceUrl && (
              <>
                {" · "}
                <a className={`${link} inline-flex items-center gap-1`} href={publisher.sourceUrl} rel="noopener noreferrer" target="_blank">
                  <GitHubMark className="size-3.5" /> {t("footer.source")}
                </a>
              </>
            )}
            {" · "}
            {t("footer.versions", { engine: engineVersion, registry: registry.version })}
          </p>
          {publisher.name && (
            <p>
              {publisher.url ? (
                <a className={link} href={publisher.url} rel="noopener noreferrer" target="_blank">
                  {t("footer.initiative", { publisher: publisher.name })}
                </a>
              ) : (
                t("footer.initiative", { publisher: publisher.name })
              )}
            </p>
          )}
        </div>
      </div>
    </footer>
  );
}
