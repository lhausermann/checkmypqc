import { Globe } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { LOCALES, SUPPORTED, useI18n } from "@/i18n";
import { cn } from "@/lib/utils";

const nativeName = (l: string) => ((LOCALES[l]?.meta as { nativeName?: string } | undefined)?.nativeName ?? l);

/** Native language names, no flags (PRD §13). */
export function LanguageSelect({ className, compact }: { className?: string; compact?: boolean }) {
  const { locale, setLocale, t } = useI18n();
  return (
    <Select value={locale} onValueChange={setLocale}>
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
