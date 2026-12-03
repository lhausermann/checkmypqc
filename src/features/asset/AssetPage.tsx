import { ArrowLeft, Loader2, RefreshCw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { VerdictBadge } from "@/components/verdict";
import { recheckMany } from "@/features/check/runner";
import { ResultCard } from "@/features/check/ResultCard";
import { EditDialog } from "@/features/watchlist/WatchlistPage";
import { useI18n } from "@/i18n";
import { href, navigate } from "@/lib/router";
import { latestGood, useApp } from "@/state/app";
import { MAX_OBSERVATIONS_PER_ASSET } from "@/store/db";

export function AssetPage({ id }: { id: string }) {
  const { t, formatDate } = useI18n();
  const { assets, history, capability, store, refresh } = useApp();
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const asset = assets.find((a) => a.id === id);
  const back = (
    <a href={href("/watchlist")} className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
      <ArrowLeft className="size-4" aria-hidden /> {t("asset.back")}
    </a>
  );
  if (!asset) return <div className="flex flex-col gap-4 pt-8">{back}<p>{t("asset.notFound")}</p></div>;
  const list = history.get(asset.id) ?? [];
  const good = latestGood(list);

  const recheck = async () => {
    if (!(capability && "adapter" in capability) || !store) return;
    setBusy(true);
    await recheckMany((capability as { adapter: import("@/core/adapters/types").CheckAdapter }).adapter, store, [asset], new AbortController().signal, () => {});
    await refresh();
    setBusy(false);
  };

  return (
    <div className="flex flex-col gap-6 pt-4 sm:pt-8">
      {back}
      <div className="flex flex-wrap gap-2">
        <Button onClick={recheck} disabled={busy || !(capability && "adapter" in capability)}>
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />} {t("watchlist.recheck")}
        </Button>
        <Button variant="outline" onClick={() => setEditing(true)}>{t("watchlist.edit")}</Button>
        <Button
          variant="ghost"
          className="text-destructive"
          onClick={async () => { if (store && confirm(t("watchlist.removeBody"))) { await store.removeAsset(asset.id); await refresh(); navigate("/watchlist"); } }}
        >
          {t("watchlist.remove")}
        </Button>
      </div>
      {asset.label && <h1 className="text-2xl font-semibold">{asset.label}</h1>}
      {good ? <ResultCard asset={asset} obs={good} saved shareable /> : <p className="text-muted-foreground">{t("watchlist.never")}</p>}
      <Card>
        <CardHeader>
          <CardTitle>{t("asset.history")}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("asset.historyNote", { max: MAX_OBSERVATIONS_PER_ASSET })}</p>
        </CardHeader>
        <CardContent>
          <ol className="flex flex-col">
            {list.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-3 border-b py-3 last:border-0">
                <time dateTime={o.observedAt} className="w-44 text-sm text-muted-foreground">{formatDate(o.observedAt)}</time>
                <VerdictBadge verdict={o.classification.verdict} />
                {o.error && <span className="text-sm text-muted-foreground">{t(`reason.${o.error.code}`)}</span>}
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
      <EditDialog asset={editing ? asset : null} onClose={() => setEditing(false)} />
    </div>
  );
}
