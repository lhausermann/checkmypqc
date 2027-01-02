import { CheckCircle2, CircleAlert, CircleDashed, Loader2, Lock, MonitorSmartphone, X } from "lucide-react";
import { useRef, useState } from "react";
import { publisher } from "@publisher";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CheckError } from "@/core/adapters/live";
import { engineLoadError } from "@/core/engine";
import { displayHost, formatTarget } from "@/core/asset";
import type { Asset, AssetInput, Observation, ProgressEvent } from "@/core/types";
import { ContactCta } from "@/features/contact/ContactCta";
import { HomeNews } from "@/features/content/NewsList";
import { useI18n } from "@/i18n";
import { href } from "@/lib/router";
import { useApp } from "@/state/app";
import { StoreFullError } from "@/store/db";
import { CheckInput, type Overrides } from "./CheckInput";
import { ResultCard } from "./ResultCard";
import { runCheck } from "./runner";

type Phase =
  | { kind: "idle" }
  | { kind: "refused"; asset: Asset; code: string }
  | { kind: "running"; asset: Asset; steps: ProgressEvent[] }
  | { kind: "result"; asset: Asset; obs: Observation; saved: boolean };

function Capability() {
  const { t } = useI18n();
  const { capability } = useApp();
  if (!capability || capability.status === "live") return null;
  if (capability.status === "remote") return null;
  const r = capability.reason;
  const action =
    r === "no-engine" ? (
      <Button variant="outline" size="sm" onClick={() => location.reload()}>{t(`capability.${r}.action`)}</Button>
    ) : (
      <Button asChild variant="outline" size="sm">
        <a href={href("/install")}>{t(`capability.${r}.action`)}</a>
      </Button>
    );
  return (
    <Alert variant="info">
      <MonitorSmartphone aria-hidden />
      <AlertTitle>{t(`capability.${r}.title`)}</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3">
        <p>{t(`capability.${r}.body`)}</p>
        {r === "no-engine" && engineLoadError() && <p className="font-mono text-xs break-all text-muted-foreground">{engineLoadError()}</p>}
        {action}
      </AlertDescription>
    </Alert>
  );
}

function Progress({ asset, steps, onCancel, remote }: { asset: Asset; steps: ProgressEvent[]; onCancel(): void; remote: boolean }) {
  const { t } = useI18n();
  const groups = steps.filter((s) => s.group);
  const byGroup = new Map<string, ProgressEvent>();
  for (const s of groups) byGroup.set(s.group!, s);
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 pt-5 sm:pt-6">
        <div className="flex items-center justify-between gap-3">
          <p className="font-medium" aria-live="polite">
            {t("progress.title", { target: formatTarget({ host: displayHost(asset.host), port: asset.port }) })}
          </p>
          <Button variant="outline" size="sm" onClick={onCancel}>
            <X aria-hidden /> {t("progress.cancel")}
          </Button>
        </div>
        <ul className="flex flex-col gap-2 text-sm">
          {byGroup.size === 0 && (
            <li className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden /> {remote ? t("progress.remote") : t("progress.connecting")}
            </li>
          )}
          {[...byGroup.values()].map((s) => (
            <li key={s.group} className="flex items-center gap-2">
              {s.result ? (
                s.result === "completed" || s.result === "retry" ? (
                  <CheckCircle2 className="size-4 text-ok" aria-hidden />
                ) : (
                  <CircleDashed className="size-4 text-muted-foreground" aria-hidden />
                )
              ) : (
                <Loader2 className="size-4 animate-spin text-primary" aria-hidden />
              )}
              <span>
                {s.group === "KEXINIT"
                  ? t("progress.readingSsh")
                  : s.group === "modern"
                    ? t("progress.browser")
                    : t("progress.trying", { group: "" })}
              </span>
              {s.group !== "KEXINIT" && s.group !== "modern" && <code className="text-[13px]">{s.group}</code>}
              {s.result && <span className="text-muted-foreground">— {t(`progress.result.${s.result}`)}</span>}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

export function CheckPage({ initial }: { initial?: URLSearchParams } = {}) {
  const { t } = useI18n();
  const { capability, store, refresh } = useApp();
  // "Check it now" from a shared result pre-fills the form; the visitor still presses Check.
  const [value, setValue] = useState(() => initial?.get("target") ?? "");
  const [overrides, setOverrides] = useState<Overrides>(() => {
    const p = initial?.get("protocol");
    const port = Number(initial?.get("port"));
    return { protocol: p === "tls" || p === "ssh" ? p : undefined, port: Number.isInteger(port) && port > 0 && port < 65536 ? port : undefined };
  });
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const abort = useRef<AbortController | null>(null);
  const live = capability?.status === "live";
  const remote = capability?.status === "remote";
  const canCheck = live || remote;

  const start = async (input: AssetInput, stripped: boolean) => {
    if (!capability || !("adapter" in capability)) return;
    if (stripped) toast(t("check.stripped", { target: formatTarget(input) }));
    const existing = store ? await store.findAssetByKey(input.key) : undefined;
    const asset: Asset = existing ?? { ...input, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
    const ctrl = new AbortController();
    abort.current = ctrl;
    setPhase({ kind: "running", asset, steps: [] });
    try {
      const obs = await runCheck(capability.adapter, asset, ctrl.signal, (e) =>
        setPhase((p) => (p.kind === "running" ? { ...p, steps: [...p.steps, e] } : p)),
      );
      // A remembered service keeps its history up to date automatically.
      if (existing && store) {
        await store.addObservation(obs);
        await refresh();
      }
      setPhase({ kind: "result", asset, obs, saved: !!existing });
    } catch (e) {
      if (e instanceof CheckError && e.code === "cancelled") setPhase({ kind: "idle" });
      // Refusals (rate limit, port, private address…) are not observations of the service: not stored.
      else if (e instanceof CheckError) setPhase({ kind: "refused", asset, code: e.code });
      else throw e;
    } finally {
      abort.current = null;
    }
  };

  const remember = async () => {
    if (phase.kind !== "result" || !store) return;
    try {
      const saved = await store.addAsset(phase.asset);
      await store.addObservation({ ...phase.obs, assetId: saved.id });
      await refresh();
      setPhase({ ...phase, asset: saved, saved: true });
    } catch (e) {
      if (e instanceof StoreFullError) toast.error(t("watchlist.full", { max: 100 }));
      else throw e;
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3 pt-4 sm:pt-10">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t("check.title")}</h1>
        <p className="text-lg text-muted-foreground">{t("check.subtitle")}</p>
        <p className="text-sm text-muted-foreground">{t("check.free", { publisher: publisher.name })}</p>
      </section>

      <Capability />

      <CheckInput
        value={value}
        onChange={setValue}
        onSubmit={start}
        disabled={!canCheck || phase.kind === "running"}
        submitLabel={t("check.submit")}
        overrides={overrides}
        onOverrides={setOverrides}
      />

      <p className="-mt-4 flex items-start gap-2 text-sm text-muted-foreground">
        <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          {t("check.privacyStored")} {live && t("check.privacyLive")} {remote && t("check.privacyRemote")}
          {remote && (
            <>
              {" "}
              <a href={href("/install")} className="text-primary hover:underline">{t("check.privateAppLink")}</a>
            </>
          )}
        </span>
      </p>

      {phase.kind === "running" && <Progress asset={phase.asset} steps={phase.steps} remote={remote} onCancel={() => abort.current?.abort()} />}

      {phase.kind === "refused" && (
        <Alert variant="warn">
          <CircleAlert aria-hidden />
          <AlertTitle>{t("verdict.unknown.title")}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <p>{t(`reason.${phase.code}`)}</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => start(phase.asset, false)}>{t("result.retry")}</Button>
              {(phase.code === "port_not_allowed" || phase.code === "not_public") && (
                <Button size="sm" variant="ghost" asChild>
                  <a href={href("/install")}>{t("nav.getApp")}</a>
                </Button>
              )}
            </div>
          </AlertDescription>
        </Alert>
      )}

      {phase.kind === "result" && (
        <>
          <ResultCard
            asset={phase.asset}
            obs={phase.obs}
            saved={phase.saved}
            shareable={!phase.obs.error}
            onRemember={store ? remember : undefined}
            onCheckAgain={() => start(phase.asset, false)}
            onCheckAnother={() => {
              setValue("");
              setPhase({ kind: "idle" });
            }}
          />
          <ContactCta />
        </>
      )}

      {phase.kind === "idle" && (
        <section aria-labelledby="steps" className="flex flex-col gap-3">
          <h2 id="steps" className="sr-only">{t("check.stepsTitle")}</h2>
          <ol className="grid gap-3 sm:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <li key={n} className="rounded-xl border bg-card p-4">
                <span className="mb-2 inline-flex size-7 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-primary">{n}</span>
                <p className="font-medium">{t(`check.step${n}Title`)}</p>
                <p className="text-sm text-muted-foreground">{t(`check.step${n}Body`)}</p>
              </li>
            ))}
          </ol>
          <a href={href("/learn/how-it-works")} className="self-start text-sm text-primary hover:underline">{t("common.learnMore")}</a>
        </section>
      )}

      {phase.kind === "idle" && <HomeNews />}
    </div>
  );
}
