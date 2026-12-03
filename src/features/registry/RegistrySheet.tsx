import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useI18n } from "@/i18n";
import { href } from "@/lib/router";
import { useApp } from "@/state/app";
import { RegistryTable } from "./RegistryTable";

export function RegistrySheet() {
  const { t } = useI18n();
  const { registryOpen, closeRegistry, registryFocus } = useApp();
  return (
    <Sheet open={registryOpen} onOpenChange={(o) => !o && closeRegistry()}>
      <SheetContent closeLabel={t("common.close")}>
        <SheetHeader>
          <SheetTitle>{t("registry.title")}</SheetTitle>
          <SheetDescription>{t("registry.description")}</SheetDescription>
          <a href={href("/algorithms")} onClick={closeRegistry} className="text-sm text-primary hover:underline">
            {t("registry.openFull")}
          </a>
        </SheetHeader>
        <RegistryTable focus={registryFocus} />
      </SheetContent>
    </Sheet>
  );
}

export function AlgorithmChip({ id }: { id: string }) {
  const { openRegistry } = useApp();
  return (
    <button
      type="button"
      onClick={() => openRegistry(id)}
      className="inline-flex items-center rounded-md border bg-muted/50 px-2 py-0.5 font-mono text-[13px] hover:border-primary/40 hover:bg-secondary"
    >
      {id}
    </button>
  );
}
