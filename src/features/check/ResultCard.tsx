import { Bookmark, BookmarkCheck, ChevronDown, Clock, RotateCcw, Server } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { VerdictBadge, VerdictIcon } from "@/components/verdict";
import { displayHost, formatTarget } from "@/core/asset";
import { findAlgorithm } from "@/core/registry";
import type { Asset, AssetInput, Observation } from "@/core/types";
import { AlgorithmChip } from "@/features/registry/RegistrySheet";
import { useI18n } from "@/i18n";

const RESULT_TONE: Record<string, string> = {
  completed: "text-ok",
  retry: "text-ok",
  rejected: "text-muted-foreground",
  not_tls13: "text-warn",
  malformed: "text-neutral",
  error: "text-neutral",
};

export function TechnicalDetails({ obs }: { obs: Observation }) {
  const { t } = useI18n();
  const first = obs.tls?.find((p) => p.signature_scheme);
  const row = (label: string, value: React.ReactNode) => (
    <div className="grid gap-1 py-2 sm:grid-cols-[14rem_1fr]">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm">{value}</dd>
    </div>
  );
  return (
    <div className="flex flex-col gap-5">
      {obs.tls && (
        <section>
          <h4 className="mb-2 font-medium">{t("result.keyExchange")}</h4>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("result.group")}</TableHead>
                <TableHead>{t("result.outcome")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {obs.tls.map((p) => (
                <TableRow key={p.group}>
                  <TableCell>{findAlgorithm(p.group) ? <AlgorithmChip id={p.group} /> : <code>{p.group}</code>}</TableCell>
                  <TableCell className={RESULT_TONE[p.result]}>
                    {t(`progress.result.${p.result}`)}
                    {p.alert && <span className="block font-mono text-xs text-muted-foreground">{p.alert}</span>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      )}
      {obs.ssh && (
        <section>
          <h4 className="mb-2 font-medium">{t("result.keyExchange")}</h4>
          <dl className="divide-y">
            {obs.ssh.banner && row(t("result.banner"), <code className="break-all">{obs.ssh.banner}</code>)}
            {obs.ssh.negotiated_kex && row(t("result.negotiated"), <AlgorithmChip id={obs.ssh.negotiated_kex} />)}
            {row(
              t("result.advertisedKex"),
              <span className="flex flex-wrap gap-1.5">
                {obs.ssh.kex_algorithms.map((k) => (findAlgorithm(k) ? <AlgorithmChip key={k} id={k} /> : <code key={k} className="rounded border px-1.5 text-[13px]">{k}</code>))}
              </span>,
            )}
          </dl>
        </section>
      )}
      <section>
        <h4 className="mb-1 font-medium">{t("result.authentication")}</h4>
        <p className="mb-2 text-sm text-muted-foreground">{t("result.authenticationNote")}</p>
        <dl className="divide-y">
          {first?.signature_scheme && row(t("result.signature"), <code>{first.signature_scheme}</code>)}
          {first?.certificates !== undefined && row(t("result.certificates"), first.certificates)}
          {obs.ssh && obs.ssh.host_key_algorithms.length > 0 && row(t("result.hostKeys"), <code className="break-all">{obs.ssh.host_key_algorithms.join(", ")}</code>)}
          {first?.cipher_suite &&
            row(
              t("result.cipher"),
              <>
                <code>{first.cipher_suite}</code>
                <span className="block text-xs text-muted-foreground">{t("result.cipherNote")}</span>
              </>,
            )}
        </dl>
      </section>
      <dl className="divide-y border-t">
        {obs.endpoint && row(t("result.endpoint"), <code>{obs.endpoint}</code>)}
        {row(t("result.measurement"), t(`measurement.${obs.classification.evidence_level ?? "none"}`))}
        {row("", <span className="text-xs text-muted-foreground">{t("result.versions", { engine: obs.engineVersion, registry: obs.registryVersion })}</span>)}
      </dl>
      {obs.excerpt && (
        <details className="rounded-lg border bg-muted/40 p-3">
          <summary className="cursor-pointer text-sm font-medium">{t("result.excerpt")}</summary>
          <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] text-muted-foreground">{obs.excerpt}</pre>
        </details>
      )}
    </div>
  );
}

export function ResultCard({
  asset,
  obs,
  saved,
  onRemember,
  onCheckAgain,
  onCheckAnother,
}: {
  asset: Asset | AssetInput;
  obs: Observation;
  saved: boolean;
  onRemember?: () => void;
  onCheckAgain?: () => void;
  onCheckAnother?: () => void;
}) {
  const { t, formatDate } = useI18n();
  const [open, setOpen] = useState(false);
  const v = obs.classification.verdict;
  const target = formatTarget({ host: displayHost(asset.host), port: asset.port });
  const reason = obs.error?.code ?? obs.classification.reason;

  return (
    <Card aria-live="polite">
      <CardHeader className="gap-4">
        <div className="flex items-start gap-4">
          <VerdictIcon verdict={v} />
          <div className="flex min-w-0 flex-col gap-1.5">
            <VerdictBadge verdict={v} className="self-start" />
            <h2 className="text-xl font-semibold sm:text-2xl">{t(`verdict.${v}.title`)}</h2>
            <p className="text-muted-foreground">
              {t(`verdict.${v}.summary`, { target })} {t(`reason.${reason}`) !== `reason.${reason}` && t(`reason.${reason}`)}
            </p>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="rounded-xl border bg-background p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("result.whatNext")}</p>
          <p className="mt-1 font-medium">{t(`verdict.${v}.next`)}</p>
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="flex items-center gap-1.5 text-muted-foreground"><Server className="size-4" aria-hidden />{t("result.asset")}</dt>
            <dd className="mt-0.5 break-all font-mono text-[13px]">
              {asset.protocol.toUpperCase()} · {target}
            </dd>
          </div>
          <div>
            <dt className="flex items-center gap-1.5 text-muted-foreground"><Clock className="size-4" aria-hidden />{t("result.checkedAt")}</dt>
            <dd className="mt-0.5"><time dateTime={obs.observedAt}>{formatDate(obs.observedAt)}</time></dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("result.measurement")}</dt>
            <dd className="mt-0.5">{t(`measurement.${obs.classification.evidence_level ?? "none"}`)}</dd>
          </div>
        </dl>
        {asset.protocol === "tls" && v !== "unknown" && <p className="text-xs text-muted-foreground">{t("result.cdnNote")}</p>}
        <Collapsible open={open} onOpenChange={setOpen}>
          <CollapsibleTrigger asChild>
            <Button variant="outline" className="w-full justify-between">
              {t("result.technicalDetails")}
              <ChevronDown className={open ? "rotate-180 transition-transform" : "transition-transform"} aria-hidden />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-4">
            <TechnicalDetails obs={obs} />
          </CollapsibleContent>
        </Collapsible>
      </CardContent>
      {(onRemember || onCheckAgain || onCheckAnother) && (
        <CardFooter className="flex-col items-stretch gap-3 border-t pt-5 sm:flex-row sm:items-center sm:pt-6">
          {onRemember &&
            (saved ? (
              <span className="inline-flex items-center gap-2 text-sm font-medium text-ok">
                <BookmarkCheck className="size-4" aria-hidden /> {t("result.remembered")}
              </span>
            ) : (
              <div className="flex flex-col gap-1">
                <Button onClick={onRemember}>
                  <Bookmark aria-hidden /> {t("result.remember")}
                </Button>
                <span className="text-xs text-muted-foreground">{t("result.storageNote")}</span>
              </div>
            ))}
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            {onCheckAgain && (
              <Button variant="outline" onClick={onCheckAgain}>
                <RotateCcw aria-hidden /> {obs.error ? t("result.retry") : t("result.checkAgain")}
              </Button>
            )}
            {onCheckAnother && (
              <Button variant="ghost" onClick={onCheckAnother}>
                {t("result.checkAnother")}
              </Button>
            )}
          </div>
        </CardFooter>
      )}
    </Card>
  );
}
