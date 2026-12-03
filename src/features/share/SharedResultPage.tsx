import { Link2, Loader2, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { decodeShare, type SharedResult } from "@/core/share";
import { ResultCard } from "@/features/check/ResultCard";
import { useI18n } from "@/i18n";
import { href, navigate } from "@/lib/router";

/** Renders a result carried entirely inside the link fragment. Nothing is fetched. */
export function SharedResultPage({ data }: { data: string }) {
  const { t, formatDate } = useI18n();
  const [state, setState] = useState<SharedResult | null | "loading">("loading");
  useEffect(() => {
    let alive = true;
    decodeShare(data).then((r) => alive && setState(r));
    return () => {
      alive = false;
    };
  }, [data]);

  if (state === "loading")
    return (
      <p className="flex items-center gap-2 pt-10 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden />
      </p>
    );
  if (!state)
    return (
      <div className="flex flex-col items-start gap-4 pt-10">
        <h1 className="text-2xl font-semibold">{t("shared.invalid")}</h1>
        <Button asChild>
          <a href={href("/")}>{t("shared.invalidAction")}</a>
        </Button>
      </div>
    );

  const { asset, obs } = state;
  const recheck = () => {
    const q = new URLSearchParams({ target: asset.host, protocol: asset.protocol, port: String(asset.port) });
    navigate(`/?${q}`);
  };
  return (
    <div className="flex flex-col gap-6 pt-4 sm:pt-8">
      <h1 className="text-3xl font-semibold tracking-tight">{t("shared.title")}</h1>
      <ResultCard
        asset={asset}
        obs={obs}
        saved
        shareable
        banner={
          <Alert variant="info">
            <Link2 aria-hidden />
            <AlertTitle>{t("shared.bannerTitle")}</AlertTitle>
            <AlertDescription>{t("shared.banner", { date: formatDate(obs.observedAt) })}</AlertDescription>
          </Alert>
        }
      />
      <Button onClick={recheck} size="lg" className="self-start">
        <RefreshCw aria-hidden /> {t("shared.checkNow")}
      </Button>
    </div>
  );
}
