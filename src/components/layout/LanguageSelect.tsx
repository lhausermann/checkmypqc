import { Globe } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { LOCALES, saveLocale, SUPPORTED, useI18n } from "@/i18n";
import { navigateTo, parsePath, pathFor, PATH_MODE } from "@/lib/router";
import { cn } from "@/lib/utils";

const nativeName = (l: string) => ((LOCALES[l]?.meta as { nativeName?: string } | undefined)?.nativeName ?? l);

/** Native language names, no flags (PRD §13). */
export function LanguageSelect({ className, compact }: { className?: string; compact?: boolean }) {
  const { locale, setLocale, t } = useI18n();
  // Website: each language has its own URL; switching opens the same page in that language.
  const change = (l: string) => {
    if (!PATH_MODE) return setLocale(l);
    saveLocale(l);
    navigateTo(pathFor(parsePath(location.pathname).path, l) + location.hash);
  };
  return (
    <Select value={locale} onValueChange={change}>
      <SelectTrigger aria-label={t("footer.language")} className={cn(compact ? "h-9 w-auto gap-1.5 border-transparent bg-transparent px-2 shadow-none hover:bg-accent" : "w-48", className)}>
        <Globe className="size-4 text-muted-foreground" aria-hidden />
        <span>{compact ? locale.toUpperCase() : nativeName(locale)}</span>
      </SelectTrigger>
      <SelectContent align="end">
        {SUPPORTED.map((l) => (
          <SelectItem key={l} value={l} lang={l}>
            {nativeName(l)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
