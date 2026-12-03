import { ArrowRight, Settings2 } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { parseAssetInput, type AssetError } from "@/core/asset";
import type { AssetInput, Protocol } from "@/core/types";
import { useI18n } from "@/i18n";

export interface Overrides {
  protocol?: Protocol;
  port?: number;
}

export function CheckInput({
  value,
  onChange,
  onSubmit,
  disabled,
  submitLabel,
  overrides,
  onOverrides,
}: {
  value: string;
  onChange(v: string): void;
  onSubmit(asset: AssetInput, stripped: boolean): void;
  disabled?: boolean;
  submitLabel: string;
  overrides: Overrides;
  onOverrides(o: Overrides): void;
}) {
  const { t } = useI18n();
  const id = useId();
  const [error, setError] = useState<AssetError | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [draftProto, setDraftProto] = useState<string>(overrides.protocol ?? "auto");
  const [draftPort, setDraftPort] = useState(overrides.port ? String(overrides.port) : "");

  const preview = parseAssetInput(value, overrides);
  const proto = preview.ok ? preview.asset.protocol : overrides.protocol ?? "tls";
  const port = preview.ok ? preview.asset.port : overrides.port ?? (proto === "ssh" ? 22 : 443);

  const submit = (raw = value) => {
    const r = parseAssetInput(raw, overrides);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setError(null);
    onSubmit(r.asset, r.stripped);
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const text = e.dataTransfer.getData("text/uri-list").split("\n").find((l) => l && !l.startsWith("#")) || e.dataTransfer.getData("text/plain");
        if (text) {
          onChange(text.trim());
          setError(null);
        }
      }}
      className="flex flex-col gap-2"
    >
      <Label htmlFor={id} className="text-base">
        {t("check.inputLabel")}
      </Label>
      <div className={`flex flex-col gap-2 rounded-xl sm:flex-row ${dragOver ? "ring-[3px] ring-ring" : ""}`}>
        <Input
          id={id}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            if (error) setError(null);
          }}
          placeholder={t("check.inputPlaceholder")}
          aria-invalid={!!error}
          aria-describedby={`${id}-hint`}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode="url"
          className="h-14 flex-1 px-4 text-lg"
          disabled={disabled}
        />
        <Button type="submit" size="lg" className="h-14 px-8 text-base" disabled={disabled}>
          {submitLabel} <ArrowRight aria-hidden />
        </Button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p id={`${id}-hint`} className={error ? "text-sm font-medium text-destructive" : "text-sm text-muted-foreground"} role={error ? "alert" : undefined}>
          {error ? t(`input.error.${error}`) : t("check.inputHint")}
        </p>
        <Popover
          onOpenChange={(o) => {
            if (o) {
              setDraftProto(overrides.protocol ?? "auto");
              setDraftPort(overrides.port ? String(overrides.port) : "");
            }
          }}
        >
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" aria-label={t("check.optionsTitle")}>
              <Settings2 aria-hidden />
              {t("check.options", { protocol: t(`common.${proto}`), port })}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="flex flex-col gap-3">
            <p className="font-medium">{t("check.optionsTitle")}</p>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${id}-proto`}>{t("check.optionsTitle").split(" ")[0]}</Label>
              <Select value={draftProto} onValueChange={setDraftProto}>
                <SelectTrigger id={`${id}-proto`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">{t("check.protocolAuto")}</SelectItem>
                  <SelectItem value="tls">{t("check.protocolTls")}</SelectItem>
                  <SelectItem value="ssh">{t("check.protocolSsh")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${id}-port`}>{t("check.port")}</Label>
              <Input
                id={`${id}-port`}
                inputMode="numeric"
                placeholder={t("check.portDefault")}
                value={draftPort}
                onChange={(e) => setDraftPort(e.target.value.replace(/\D/g, "").slice(0, 5))}
              />
            </div>
            <PopoverClose asChild>
              <Button
                type="button"
                onClick={() =>
                  onOverrides({
                    protocol: draftProto === "auto" ? undefined : (draftProto as Protocol),
                    port: draftPort ? Number(draftPort) : undefined,
                  })
                }
              >
                {t("check.apply")}
              </Button>
            </PopoverClose>
          </PopoverContent>
        </Popover>
      </div>
    </form>
  );
}
