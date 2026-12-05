import { useEffect, useState } from "react";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { Toaster } from "@/components/ui/sonner";
import { loadEngine } from "@/core/engine";
import { AssetPage } from "@/features/asset/AssetPage";
import { CheckPage } from "@/features/check/CheckPage";
import { ContactPage } from "@/features/contact/ContactPage";
import * as Content from "@/features/content/pages";
import { DataPage, useCleanedNotice } from "@/features/data/DataPage";
import { SharedResultPage } from "@/features/share/SharedResultPage";
import { RegistrySheet } from "@/features/registry/RegistrySheet";
import { InstallPage } from "@/features/site/InstallPage";
import { WatchlistPage } from "@/features/watchlist/WatchlistPage";
import { FixGuidesPage } from "@/features/fix/FixGuidesPage";
import { ReferencesPage } from "@/features/content/ReferencesPage";
import { AiAssistantsPage } from "@/features/content/AiAssistantsPage";
import { UpdatesPage } from "@/features/updates/UpdatesPage";
import { useI18n } from "@/i18n";
import { useRoute } from "@/lib/router";
import { useApp } from "@/state/app";

function Page({ path, params }: { path: string; params: URLSearchParams }) {
  const shared: Record<string, () => JSX.Element> = {
    "/learn": Content.LearnIndex,
    "/learn/how-it-works": Content.HowItWorksPage,
    "/learn/why-pqc": Content.WhyPqcPage,
    "/learn/migration": Content.MigrationPage,
    "/learn/next-steps": Content.NextStepsPage,
    "/learn/scope": Content.ScopePage,
    "/learn/fix": FixGuidesPage,
    "/learn/references": ReferencesPage,
    "/learn/ai": AiAssistantsPage,
    "/about": Content.AboutPage,
    "/privacy": Content.PrivacyPage,
    "/algorithms": Content.AlgorithmsPage,
    "/contact": ContactPage,
    "/updates": UpdatesPage,
    "/install": InstallPage,
  };
  const app: Record<string, () => JSX.Element> = { "/": CheckPage, "/watchlist": WatchlistPage, "/data": DataPage };
  const asset = /^\/asset\/([\w-]+)$/.exec(path);
  if (asset) return <AssetPage id={asset[1]} />;
  if (path === "/r") return <SharedResultPage data={params.get("d") ?? ""} />;
  if (path === "/") return <CheckPage initial={params} />;
  const C = app[path] ?? shared[path] ?? CheckPage;
  return <C />;
}

export function App() {
  const { path, params } = useRoute();
  const { t } = useI18n();
  const { ready } = useApp();
  const [engineVersion, setEngineVersion] = useState(__TARGET__ === "site" ? __APP_VERSION__ : "—");
  useCleanedNotice();
  useEffect(() => {
    if (__TARGET__ === "app") loadEngine().then((e) => e && setEngineVersion(e.version));
  }, []);
  useEffect(() => {
    document.title = t("app.name");
  }, [t]);

  return (
    <div className="flex min-h-dvh flex-col">
      <Header path={path} />
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-3xl flex-1 px-4 pb-8 outline-none">
        {ready ? <Page path={path} params={params} /> : null}
      </main>
      <Footer engineVersion={engineVersion} />
      <RegistrySheet />
      <Toaster />
    </div>
  );
}
