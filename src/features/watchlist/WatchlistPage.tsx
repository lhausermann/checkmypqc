import { Download, Loader2, MoreHorizontal, RefreshCw, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { VerdictBadge } from "@/components/verdict";
import { displayHost, formatTarget } from "@/core/asset";
import { buildCsv, buildExport, downloadFile, parseImport } from "@/core/export";
import type { Asset, Observation } from "@/core/types";
import { recheckMany } from "@/features/check/runner";
import { useI18n } from "@/i18n";
import { href, navigate } from "@/lib/router";
import { latestGood, STALE_MS, useApp } from "@/state/app";

const stamp = () => new Date().toISOString().slice(0, 10);

export function useDataActions() {
  const { t } = useI18n();
  const { store, assets, history, refresh } = useApp();
  const fileRef = useRef<HTMLInputElement>(null);
  const exportJson = async () => {
    if (!store) return;
    downloadFile(`pqc-check-${stamp()}.json`, JSON.stringify(buildExport(assets, await store.allObservations()), null, 2), "application/json");
  };
  const exportCsv = () => {
    const latest = new Map(assets.map((a) => [a.id, latestGood(history.get(a.id))]));
    downloadFile(`pqc-check-${stamp()}.csv`, buildCsv(assets, latest), "text/csv");
  };
  const onFile = async (f: File | undefined) => {
    if (!f || !store) return;
    const r = parseImport(await f.text());
    if (!r.ok) {
      toast.error(t(`watchlist.importError.${r.error}`));
      return;
    }
    let n = 0;
    const idMap = new Map<string, string>();
    for (const a of r.data.assets) {
      const saved = await store.addAsset(a, a.label).catch(() => null);
      if (saved) {
        idMap.set(a.id, saved.id);
        n++;
      }
    }
    for (const o of r.data.observations) {
      const id = idMap.get(o.assetId);
      if (id) await store.addObservation({ ...o, assetId: id });
    }
    await refresh();
    toast.success(t("watchlist.importDone", { count: n }));
  };
  const importInput = (
    <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
  );
  return { exportJson, exportCsv, openImport: () => fileRef.current?.click(), importInput };
}

function RemoveDialog({ asset, onClose }: { asset: Asset | null; onClose(): void }) {
  const { t } = useI18n();
  const { store, refresh } = useApp();
  return (
    <Dialog open={!!asset} onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t("common.close")}>
        <DialogHeader>
          <DialogTitle>{asset && t("watchlist.removeTitle", { target: formatTarget({ host: displayHost(asset.host), port: asset.port }) })}</DialogTitle>
          <DialogDescription>{t("watchlist.removeBody")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t("common.cancel")}</Button>
          <Button variant="destructive" onClick={async () => { if (asset && store) { await store.removeAsset(asset.id); await refresh(); } onClose(); }}>
            {t("common.remove")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function EditDialog({ asset, onClose }: { asset: Asset | null; onClose(): void }) {
  const { t } = useI18n();
  const { store, refresh } = useApp();
  const [label, setLabel] = useState("");
  return (
    <Dialog open={!!asset} onOpenChange={(o) => { if (o && asset) setLabel(asset.label ?? ""); if (!o) onClose(); }}>
      <DialogContent closeLabel={t("common.close")} onOpenAutoFocus={() => setLabel(asset?.label ?? "")}>
        <DialogHeader>
          <DialogTitle>{asset && t("watchlist.editTitle", { target: formatTarget({ host: displayHost(asset.host), port: asset.port }) })}</DialogTitle>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (asset && store) { await store.updateAsset({ ...asset, label: label.trim().slice(0, 100) || undefined }); await refresh(); }
            onClose();
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="asset-label">{t("watchlist.labelField")}</Label>
            <Input id="asset-label" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={100} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t("common.cancel")}</Button>
            <Button type="submit">{t("common.save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function changed(list: Observation[] | undefined): boolean {
  const good = list?.filter((o) => !o.error) ?? [];
  return good.length >= 2 && good[0].classification.verdict !== good[1].classification.verdict;
}

export function WatchlistPage() {
  const { t, formatRelative } = useI18n();
  const { assets, history, capability, store, refresh } = useApp();
  const [running, setRunning] = useState(new Set<string>());
  const [removing, setRemoving] = useState<Asset | null>(null);
  const [editing, setEditing] = useState<Asset | null>(null);
  const abort = useRef<AbortController | null>(null);
  const { exportJson, exportCsv, openImport, importInput } = useDataActions();
  const live = !!capability && "adapter" in capability;

  const stale = assets.filter((a) => {
    const o = history.get(a.id)?.[0];
    return !o || Date.now() - Date.parse(o.observedAt) > STALE_MS;
  });

  const recheck = async (list: Asset[]) => {
    if (!(capability && "adapter" in capability) || !store || list.length === 0) return;
    const ctrl = new AbortController();
    abort.current = ctrl;
    await recheckMany((capability as { adapter: import("@/core/adapters/types").CheckAdapter }).adapter, store, list, ctrl.signal, (id, s) => {
      setRunning((r) => { const n = new Set(r); if (s === "running") n.add(id); else n.delete(id); return n; });
      if (s === "done") refresh();
    });
    abort.current = null;
  };

  return (
    <div className="flex flex-col gap-6 pt-4 sm:pt-8">
      {importInput}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{t("watchlist.title")}</h1>
          <p className="text-muted-foreground">{t("watchlist.subtitle")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => recheck(assets)} disabled={!live || assets.length === 0 || running.size > 0}>
            <RefreshCw className={running.size ? "animate-spin" : ""} aria-hidden /> {t("watchlist.recheckAll")}
          </Button>
          {running.size > 0 && <Button variant="outline" onClick={() => abort.current?.abort()}>{t("progress.cancel")}</Button>}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" disabled={assets.length === 0}><Download aria-hidden /> {t("watchlist.export")}</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={exportJson}>{t("watchlist.exportJson")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={exportCsv}>{t("watchlist.exportCsv")}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" onClick={openImport}><Upload aria-hidden /> {t("watchlist.import")}</Button>
        </div>
      </div>

      {live && stale.length > 0 && running.size === 0 && (
        <Alert variant="info">
          <RefreshCw aria-hidden />
          <AlertTitle>{t("watchlist.staleTitle", { count: stale.length })}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <p>{t("watchlist.staleBody")}</p>
            <Button size="sm" variant="outline" onClick={() => recheck(stale)}>{t("watchlist.staleAction")}</Button>
          </AlertDescription>
        </Alert>
      )}

      {assets.length === 0 ? (
        <Card className="flex flex-col items-center gap-4 p-10 text-center">
          <p className="max-w-md text-muted-foreground">{t("watchlist.empty")}</p>
          <Button asChild><a href={href("/")}>{t("watchlist.emptyAction")}</a></Button>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader className="hidden sm:table-header-group">
              <TableRow>
                <TableHead>{t("watchlist.colAsset")}</TableHead>
                <TableHead>{t("watchlist.colResult")}</TableHead>
                <TableHead>{t("watchlist.colChecked")}</TableHead>
                <TableHead className="text-right"><span className="sr-only">{t("watchlist.colActions")}</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {assets.map((a) => {
                const list = history.get(a.id);
                const good = latestGood(list);
                const last = list?.[0];
                return (
                  <TableRow key={a.id} className="flex flex-col gap-2 py-2 sm:table-row sm:py-0">
                    <TableCell className="py-1 sm:py-3">
                      <a href={href(`/asset/${a.id}`)} className="group flex flex-col">
                        {a.label && <span className="font-medium group-hover:underline">{a.label}</span>}
                        <span className={a.label ? "font-mono text-xs text-muted-foreground" : "font-mono text-[13px] group-hover:underline"}>
                          {a.protocol.toUpperCase()} · {formatTarget({ host: displayHost(a.host), port: a.port })}
                        </span>
                      </a>
                    </TableCell>
                    <TableCell className="py-1 sm:py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {running.has(a.id) ? (
                          <Loader2 className="size-4 animate-spin text-primary" aria-label={t("progress.connecting")} />
                        ) : good ? (
                          <VerdictBadge verdict={good.classification.verdict} />
                        ) : (
                          <span className="text-sm text-muted-foreground">{t("watchlist.never")}</span>
                        )}
                        {changed(list) && <Badge variant="secondary">{t("watchlist.changed")}</Badge>}
                        {last?.error && good && last !== good && <Badge variant="neutral">{t("verdict.unknown.label")}</Badge>}
                      </div>
                    </TableCell>
                    <TableCell className="py-1 text-sm text-muted-foreground sm:py-3">
                      {last ? <time dateTime={last.observedAt}>{formatRelative(last.observedAt)}</time> : "—"}
                    </TableCell>
                    <TableCell className="py-1 sm:py-3 sm:text-right">
                      <div className="flex items-center gap-1 sm:justify-end">
                        <Button size="sm" variant="outline" disabled={!live || running.has(a.id)} onClick={() => recheck([a])}>
                          {t("watchlist.recheck")}
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon" variant="ghost" className="size-8" aria-label={t("watchlist.colActions")}><MoreHorizontal aria-hidden /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => navigate(`/asset/${a.id}`)}>{t("watchlist.open")}</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setEditing(a)}>{t("watchlist.edit")}</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setRemoving(a)} className="text-destructive focus:text-destructive">{t("watchlist.remove")}</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}
      <p className="text-xs text-muted-foreground">{t("result.storageNote")} <a className="text-primary hover:underline" href={href("/data")}>{t("nav.yourData")}</a></p>
      <RemoveDialog asset={removing} onClose={() => setRemoving(null)} />
      <EditDialog asset={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
