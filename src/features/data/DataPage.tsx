import { Database, Download, HardDrive, Trash2, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useDataActions } from "@/features/watchlist/WatchlistPage";
import { useI18n } from "@/i18n";
import { useApp } from "@/state/app";
import { cleanAllBrowserData } from "@/store/db";

const CLEANED_FLAG = "pqc-check.cleaned";

export function DataPage() {
  const { t, formatNumber } = useI18n();
  const { store, assets, history, refresh } = useApp();
  const { exportJson, exportCsv, openImport, importInput } = useDataActions();
  const [size, setSize] = useState<number | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmClean, setConfirmClean] = useState(false);
  const observations = [...history.values()].reduce((n, l) => n + l.length, 0);

  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => setSize(e.usage ?? null)).catch(() => {});
  }, [assets.length, observations]);

  const fmtSize = (b: number) => (b < 1024 * 1024 ? `${formatNumber(Math.round(b / 1024))} KB` : `${formatNumber(Math.round(b / 1024 / 1024))} MB`);

  return (
    <div className="flex flex-col gap-6 pt-4 sm:pt-8">
      {importInput}
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">{t("data.title")}</h1>
        <p className="text-muted-foreground">{t("data.subtitle")}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><HardDrive className="size-5 text-primary" aria-hidden />{t("data.statusTitle")}</CardTitle>
          <CardDescription>{store?.persistent ? t("data.persistent") : t("data.session")}</CardDescription>
        </CardHeader>
        <CardContent className="text-sm">
          <p>{t("data.counts", { assets: assets.length, observations })}</p>
          {size !== null && <p className="text-muted-foreground">{t("data.size", { size: fmtSize(size) })}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Database className="size-5 text-primary" aria-hidden />{t("data.exportTitle")}</CardTitle>
          <CardDescription>{t("data.exportBody")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={exportJson} disabled={!assets.length}><Download aria-hidden />{t("watchlist.exportJson")}</Button>
          <Button variant="outline" onClick={exportCsv} disabled={!assets.length}><Download aria-hidden />{t("watchlist.exportCsv")}</Button>
          <Button variant="outline" onClick={openImport}><Upload aria-hidden />{t("watchlist.import")}</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("data.clearTitle")}</CardTitle>
          <CardDescription>{t("data.clearBody")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => setConfirmClear(true)} disabled={!assets.length}>{t("data.clearAction")}</Button>
        </CardContent>
      </Card>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive"><Trash2 className="size-5" aria-hidden />{t("data.cleanTitle")}</CardTitle>
          <CardDescription>{t("data.cleanBody")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-3">
          <Button variant="outline" className="border-destructive/50 text-destructive hover:bg-destructive/5 hover:text-destructive" onClick={() => setConfirmClean(true)}>
            {t("data.cleanAction")}
          </Button>
          <p className="text-xs text-muted-foreground">{t("data.cleanOutside")}</p>
        </CardContent>
      </Card>

      <Dialog open={confirmClear} onOpenChange={setConfirmClear}>
        <DialogContent closeLabel={t("common.close")}>
          <DialogHeader>
            <DialogTitle>{t("data.clearConfirm")}</DialogTitle>
            <DialogDescription>{t("data.clearBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmClear(false)}>{t("common.cancel")}</Button>
            <Button variant="destructive" onClick={async () => { await store?.clearWatchlist(); await refresh(); setConfirmClear(false); toast.success(t("data.cleared")); }}>
              {t("data.clearAction")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmClean} onOpenChange={setConfirmClean}>
        <DialogContent closeLabel={t("common.close")}>
          <DialogHeader>
            <DialogTitle>{t("data.cleanConfirmTitle")}</DialogTitle>
            <DialogDescription>{t("data.cleanWill")}</DialogDescription>
          </DialogHeader>
          <ul className="list-disc pl-5 text-sm">
            <li>{t("data.cleanItem1")}</li>
            <li>{t("data.cleanItem2")}</li>
            <li>{t("data.cleanItem3")}</li>
          </ul>
          <p className="text-sm font-medium">{t("data.cleanExportHint")}</p>
          <DialogFooter>
            <Button variant="outline" onClick={exportJson} disabled={!assets.length}><Download aria-hidden />{t("watchlist.export")}</Button>
            <Button variant="outline" onClick={() => setConfirmClean(false)}>{t("common.cancel")}</Button>
            <Button
              variant="destructive"
              onClick={async () => {
                if (store) await cleanAllBrowserData(store);
                // One-shot flag so the fresh app can confirm; it is removed on display.
                try { sessionStorage.setItem(CLEANED_FLAG, "1"); } catch { /* ignore */ }
                location.hash = "/";
                location.reload();
              }}
            >
              {t("data.cleanAction")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Shows the confirmation toast after a reload triggered by "Clean all data". */
export function useCleanedNotice() {
  const { t } = useI18n();
  useEffect(() => {
    try {
      if (sessionStorage.getItem(CLEANED_FLAG)) {
        sessionStorage.removeItem(CLEANED_FLAG);
        toast.success(t("data.cleanDone"));
      }
    } catch { /* ignore */ }
  }, [t]);
}
