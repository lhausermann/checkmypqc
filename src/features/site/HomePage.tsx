import { ArrowRight, Eye, HardDrive, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ResultCard } from "@/features/check/ResultCard";
import { ContactCta } from "@/features/contact/ContactCta";
import type { AssetInput, Observation } from "@/core/types";
import { useI18n } from "@/i18n";
import { href } from "@/lib/router";

// A clearly labelled, static example. It is not a check and involves no network request.
const EXAMPLE_ASSET: AssetInput = { key: "", protocol: "tls", host: "example.com", port: 443, sni: "example.com" };
const EXAMPLE_OBS: Observation = {
  id: "example",
  assetId: "example",
  observedAt: "2026-12-01T09:30:00Z",
  method: "live",
  engineVersion: "0.1.0",
  registryVersion: "1",
  probeProfile: "tls-v1-single-group",
  tls: [
    { group: "X25519MLKEM768", result: "completed", cipher_suite: "TLS_AES_128_GCM_SHA256", signature_scheme: "ecdsa_secp256r1_sha256", certificates: 2 },
    { group: "SecP256r1MLKEM768", result: "rejected", alert: "handshake_failure" },
    { group: "SecP384r1MLKEM1024", result: "rejected", alert: "handshake_failure" },
    { group: "X25519Kyber768Draft00", result: "rejected", alert: "handshake_failure" },
    { group: "x25519", result: "completed" },
  ],
  classification: {
    verdict: "pqc_used",
    reason: "pq_exchange_completed",
    evidence_level: "completed",
    pq_algorithms: ["X25519MLKEM768"],
    draft_algorithms: [],
    classical_algorithms: ["x25519"],
    unrecognised_algorithms: [],
  },
};

export function HomePage() {
  const { t } = useI18n();
  const values = [
    { Icon: Lock, k: "v1" },
    { Icon: Eye, k: "v2" },
    { Icon: HardDrive, k: "v3" },
  ];
  return (
    <div className="flex flex-col gap-12 pt-6 sm:pt-12">
      <section className="flex flex-col gap-5">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">{t("site.heroTitle")}</h1>
        <p className="max-w-2xl text-lg text-muted-foreground">{t("site.heroBody")}</p>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg">
            <a href={href("/install")}>{t("nav.getApp")} <ArrowRight aria-hidden /></a>
          </Button>
          <Button asChild size="lg" variant="outline">
            <a href={href("/learn/how-it-works")}>{t("site.secondary")}</a>
          </Button>
        </div>
      </section>
      <section className="grid gap-3 sm:grid-cols-3">
        {values.map(({ Icon, k }) => (
          <div key={k} className="rounded-xl border bg-card p-5">
            <Icon className="mb-3 size-5 text-primary" aria-hidden />
            <p className="font-medium">{t(`site.${k}t`)}</p>
            <p className="text-sm text-muted-foreground">{t(`site.${k}`)}</p>
          </div>
        ))}
      </section>
      <section className="flex flex-col gap-3">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("site.exampleCaption")}</p>
        <div className="pointer-events-auto">
          <ResultCard asset={EXAMPLE_ASSET} obs={EXAMPLE_OBS} saved />
        </div>
      </section>
      <ContactCta />
    </div>
  );
}
