import { Check, Copy, Download, ImageDown, Link2, Mail, Share2 } from "lucide-react";
import { useState, type RefObject } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { displayHost, formatTarget } from "@/core/asset";
import { encodeShare } from "@/core/share";
import type { AssetInput, Observation } from "@/core/types";
import { useI18n } from "@/i18n";
import { ShieldCheck } from "lucide-react";

/** Renders the capture node (the result card plus a brand footer) to a PNG. */
export async function captureImage(node: HTMLElement, setCapturing: (b: boolean) => void): Promise<Blob | null> {
  setCapturing(true);
  try {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const { toBlob } = await import("html-to-image");
    return await toBlob(node, {
      pixelRatio: 2,
      backgroundColor: "#FAFAF7",
      cacheBust: false,
      filter: (n) => !(n instanceof HTMLElement && n.dataset.captureExclude !== undefined),
    });
  } catch (e) {
    console.warn("capture failed", e);
    return null;
  } finally {
    setCapturing(false);
  }
}

function fileName(asset: Pick<AssetInput, "host" | "port">, obs: Observation) {
  return `checkmypqc-${asset.host.replace(/[^a-z0-9.-]/g, "_")}-${asset.port}-${obs.observedAt.slice(0, 10)}.png`;
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ShareActions({
  asset,
  obs,
  captureRef,
  setCapturing,
}: {
  asset: Pick<AssetInput, "protocol" | "host" | "port">;
  obs: Observation;
  captureRef: RefObject<HTMLElement | null>;
  setCapturing: (b: boolean) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const target = formatTarget({ host: displayHost(asset.host), port: asset.port });

  const openDialog = async () => {
    setLink(await encodeShare(asset, obs));
    setCopied(false);
    setOpen(true);
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      toast.success(t("share.copied"));
    } catch {
      /* the link stays selectable in the field */
    }
  };

  const image = async (mode: "download" | "copy") => {
    if (!captureRef.current) return;
    setBusy(true);
    const blob = await captureImage(captureRef.current, setCapturing);
    setBusy(false);
    if (!blob) return toast.error(t("share.imageFailed"));
    if (mode === "download") return download(blob, fileName(asset, obs));
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      toast.success(t("share.imageCopied"));
    } catch {
      download(blob, fileName(asset, obs));
    }
  };

  const mailto = `mailto:?subject=${encodeURIComponent(t("share.emailSubject", { target }))}&body=${encodeURIComponent(
    `${t("share.emailBody", { target })}\n\n${link}\n`,
  )}`;
  const canNativeShare = typeof navigator.share === "function";

  return (
    <>
      <div className="flex flex-wrap gap-2" data-capture-exclude>
        <Button variant="outline" onClick={openDialog}>
          <Share2 aria-hidden /> {t("share.button")}
        </Button>
        <Button variant="outline" onClick={() => image("download")} disabled={busy}>
          <ImageDown aria-hidden /> {t("share.image")}
        </Button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent closeLabel={t("common.close")}>
          <DialogHeader>
            <DialogTitle>{t("share.title")}</DialogTitle>
            <DialogDescription>{target}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <label htmlFor="share-link" className="text-sm font-medium">
              {t("share.linkLabel")}
            </label>
            <div className="flex gap-2">
              <Input id="share-link" readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="font-mono text-xs" />
              <Button onClick={copyLink} className="shrink-0">
                {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {t("share.copy")}
              </Button>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button asChild variant="outline" size="sm">
                <a href={mailto} className="matomo_ignore">
                  <Mail aria-hidden /> {t("share.email")}
                </a>
              </Button>
              {canNativeShare && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigator.share({ title: t("share.emailSubject", { target }), url: link }).catch(() => {})}
                >
                  <Link2 aria-hidden /> {t("share.native")}
                </Button>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-2 border-t pt-4">
            <p className="text-sm font-medium">{t("share.imageTitle")}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => image("download")} disabled={busy}>
                <Download aria-hidden /> {t("share.download")}
              </Button>
              {"ClipboardItem" in window && (
                <Button variant="outline" size="sm" onClick={() => image("copy")} disabled={busy}>
                  <Copy aria-hidden /> {t("share.copyImage")}
                </Button>
              )}
            </div>
          </div>
          <p className="flex items-start gap-2 border-t pt-4 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden />
            {t("share.privacy")}
          </p>
        </DialogContent>
      </Dialog>
    </>
  );
}
