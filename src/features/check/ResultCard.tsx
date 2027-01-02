import { Bookmark, BookmarkCheck, ChevronDown, Clock, RotateCcw, Server } from "lucide-react";
import { useRef, useState } from "react";
import { publisher } from "@publisher";
import { ShareActions } from "@/features/share/ShareActions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { VerdictBadge, VerdictIcon } from "@/components/verdict";
import { displayHost, formatTarget } from "@/core/asset";
import { findAlgorithm } from "@/core/registry";
import type { Asset, AssetInput, Observation } from "@/core/types";
import { FixPanel } from "@/features/fix/FixPanel";
import { fixModes } from "@/features/fix/findings";
import { AdvisoryCta } from "@/features/contact/ContactCta";
import { AlgorithmChip } from "@/features/registry/RegistrySheet";
import { useI18n } from "@/i18n";

const RESULT_TONE: Record<string, string> = {
  completed: "text-ok",
  retry: "text-ok",
  rejected: "text-muted-foreground",
  not_tls13: "text-warn",
  accepted: "text-warn",
  malformed: "text-neutral",
  error: "text-neutral",
};

/** Hint from the OpenSSH version in the banner (openssh.org/pq.html): no PQ by default before 9.0,
 * sntrup761 only before 9.9. A hint only: distributions backport and banners can be changed. */
function opensshHint(version?: string): "opensshBefore90" | "openssh90to98" | null {
  const m = version?.match(/^(\d+)\.(\d+)/);
  if (!m) return null;
  const v = Number(m[1]) * 100 + Number(m[2]);
  if (v < 900) return "opensshBefore90";
  if (v < 909) return "openssh90to98";
  return null;
}

export function TechnicalDetails({ obs }: { obs: Observation }) {
  const { t } = useI18n();
  const first = obs.tls?.find((p) => p.signature_scheme);
  // Certificates as a browser would see them: from the browser-like probe, else any probe that got them.
  const chain = (obs.tls?.find((p) => p.group === "modern" && p.certificate_chain?.length) ?? obs.tls?.find((p) => p.certificate_chain?.length))
    ?.certificate_chain;
  const sshHint = opensshHint(obs.ssh?.openssh_version);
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
                  <TableCell>
                    {p.group === "modern" ? (
                      <span className="font-medium">{t("result.browserOffer")}</span>
                    ) : p.group === "tls12" ? (
                      <span className="font-medium">{t("result.tls12Offer")}</span>
                    ) : findAlgorithm(p.group) ? (
                      <AlgorithmChip id={p.group} />
                    ) : (
                      <code>{p.group}</code>
                    )}
                  </TableCell>
                  <TableCell className={RESULT_TONE[p.result]}>
                    {t(`progress.result.${p.result}`)}
                    {p.group === "modern" && p.selected_group && (
                      <span className="block font-mono text-xs text-muted-foreground">→ {p.selected_group}</span>
                    )}
                    {p.group === "tls12" && p.result === "accepted" && p.cipher_suite && (
                      <span className="block font-mono text-xs text-muted-foreground">{p.cipher_suite}</span>
                    )}
                    {p.alert && <span className="block font-mono text-xs text-muted-foreground">{p.alert}</span>}
                    {p.result === "error" && p.detail && (
                      <span className="block text-xs text-muted-foreground">{t(`reason.${p.detail}`)}</span>
                    )}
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
            {obs.ssh.result === "exchanged" &&
              row(t("result.sshExchange"), <span>{t("result.sshExchangeDone", { hostKey: obs.ssh.exchange_host_key ?? "?" })}</span>)}
            {obs.ssh.client_outcomes && obs.ssh.client_outcomes.length > 0 &&
              row(
                t("result.sshClients"),
                <ul className="flex flex-col gap-1">
                  {obs.ssh.client_outcomes.map((c) => (
                    <li key={c.client} className="flex flex-wrap items-center gap-2">
                      <span className="text-muted-foreground">{t(`sshClient.${c.client}`)}</span>
                      {c.kex ? <AlgorithmChip id={c.kex} /> : <span>{t("result.sshNoCommon")}</span>}
                    </li>
                  ))}
                </ul>,
              )}
            {sshHint && row(t("result.sshVersion"), <span>{t(`result.${sshHint}`, { version: obs.ssh.openssh_version ?? "" })}</span>)}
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
        {obs.ssh && <p className="mb-2 text-sm text-muted-foreground">{t("result.hostKeyNote")}</p>}
        <dl className="divide-y">
          {first?.signature_scheme && row(t("result.signature"), <code>{first.signature_scheme}</code>)}
          {first?.certificates !== undefined && row(t("result.certificates"), first.certificates)}
          {chain &&
            row(
              t("result.chain"),
              <ol className="flex flex-col gap-1">
                {chain.map((c, i) => (
                  <li key={i}>
                    <span className={c.pq ? "font-medium text-ok" : undefined}>{c.key}</span>
                    <span className="text-muted-foreground"> · {t("result.signedWith", { alg: c.signature })}</span>
                  </li>
                ))}
              </ol>,
            )}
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
        {row(t("result.checkedFrom"), obs.method === "remote" ? t("result.fromChecker") : t("result.fromDevice"))}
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
  shareable,
  banner,
}: {
  asset: Asset | AssetInput;
  obs: Observation;
  saved: boolean;
  onRemember?: () => void;
  onCheckAgain?: () => void;
  onCheckAnother?: () => void;
  /** Show Share / Image actions. */
  shareable?: boolean;
  /** Optional element above the card, included in the image (e.g. "shared result" notice). */
  banner?: React.ReactNode;
}) {
  const { t, formatDate } = useI18n();
  const [open, setOpen] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const captureRef = useRef<HTMLDivElement>(null);
  const v = obs.classification.verdict;
  const target = formatTarget({ host: displayHost(asset.host), port: asset.port });
  const reason = obs.error?.code ?? obs.classification.reason;
  const findings = obs.classification.findings;
  // The stack guides replace the generic advice only when something is to configure (key exchange);
  // certificate findings alone keep it, since key exchange may well be fine.
  const configures = !!findings && fixModes(findings).length > 0;

  return (
    <div ref={captureRef} className={capturing ? "flex w-[760px] flex-col gap-3 bg-background p-6 [&_[data-capture-exclude]]:hidden" : "flex flex-col gap-3"}>
    {banner}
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
        {!configures && (
        <div className="rounded-xl border bg-background p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("result.whatNext")}</p>
          <p className="mt-1 font-medium">{t(`verdict.${v}.next`)}</p>
          {asset.protocol === "ssh" && v === "classical" && (
            <p className="mt-2 text-sm text-muted-foreground">
              {t("result.sshWarning")}{" "}
              <a className="text-primary hover:underline" href="https://www.openssh.org/pq.html" target="_blank" rel="noopener noreferrer">
                openssh.org/pq.html
              </a>
            </p>
          )}
        </div>
        )}
        {findings && findings.length > 0 && <FixPanel findings={findings} protocol={asset.protocol} />}
        {findings && findings.length > 0 && <AdvisoryCta compact />}
        {!findings && (v === "classical" || v === "experimental" || v === "pqc_supported") && (
          <p className="text-sm text-muted-foreground">{t("fix.olderResult")}</p>
        )}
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
        {obs.classification.pq_algorithms.length > 0 && (
          <p className="text-sm">
            <span className="text-muted-foreground">{t("result.pqAlgorithms")}: </span>
            <span className="font-mono text-[13px]">{obs.classification.pq_algorithms.join(", ")}</span>
          </p>
        )}
        {obs.classification.tls12_accepted && <p className="text-sm text-muted-foreground">{t("result.tls12Accepted")}</p>}
        {obs.classification.browser_group && (
          <p className="text-sm">
            <span className="text-muted-foreground">{t("result.browserGroup")}: </span>
            <span className="font-mono text-[13px]">{obs.classification.browser_group}</span>
          </p>
        )}
        {obs.classification.cnsa2_accepted !== undefined && (
          <p className="text-sm">
            <span className="text-muted-foreground">{t("result.cnsa2")}: </span>
            {obs.classification.cnsa2_accepted ? (
              <>
                <span className="font-mono text-[13px]">{t("result.cnsa2Yes", { group: obs.classification.cnsa2_group ?? "ML-KEM-1024" })}</span>
                {obs.classification.cnsa2_group === "SecP384r1MLKEM1024" && <span className="text-muted-foreground"> {t("result.cnsa2Anssi")}</span>}
              </>
            ) : (
              <span>{t("result.cnsa2No")}</span>
            )}
          </p>
        )}
        {!!obs.classification.ssh_pq_host_keys?.length && (
          <p className="text-sm">
            <span className="text-muted-foreground">{t("result.sshPqHostKey")}: </span>
            <span className="font-mono text-[13px]">{obs.classification.ssh_pq_host_keys.join(", ")}</span>
          </p>
        )}
        {asset.protocol === "tls" && v !== "unknown" && <p className="text-xs text-muted-foreground">{t("result.cdnNote")}</p>}
        <Collapsible open={open} onOpenChange={setOpen}>
          <CollapsibleTrigger asChild>
            <Button variant="outline" className="w-full justify-between" data-capture-exclude={open ? undefined : ""}>
              {t("result.technicalDetails")}
              <ChevronDown className={open ? "rotate-180 transition-transform" : "transition-transform"} aria-hidden />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-4">
            <TechnicalDetails obs={obs} />
          </CollapsibleContent>
        </Collapsible>
      </CardContent>
      {(onRemember || onCheckAgain || onCheckAnother || shareable) && (
        <CardFooter className="flex-col items-stretch gap-3 border-t pt-5 sm:flex-row sm:items-center sm:pt-6" data-capture-exclude>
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
            {shareable && <ShareActions asset={asset} obs={obs} captureRef={captureRef} setCapturing={setCapturing} />}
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
    {capturing && (
      <p className="flex items-center justify-between px-1 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">checkmypqc.com</span>
        <span>{t("share.footer", { publisher: publisher.name })}</span>
      </p>
    )}
    </div>
  );
}
