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
import { RegistrySheet } from "@/features/registry/RegistrySheet";
import { HomePage } from "@/features/site/HomePage";
import { InstallPage } from "@/features/site/InstallPage";
import { WatchlistPage } from "@/features/watchlist/WatchlistPage";
import { useI18n } from "@/i18n";
import { useRoute } from "@/lib/router";
import { useApp } from "@/state/app";

function Page({ path }: { path: string }) {
  const isApp = __TARGET__ === "app";
  const shared: Record<string, () => JSX.Element> = {
    "/learn": Content.LearnIndex,
    "/learn/how-it-works": Content.HowItWorksPage,
    "/learn/why-pqc": Content.WhyPqcPage,
    "/learn/migration": Content.MigrationPage,
    "/learn/next-steps": Content.NextStepsPage,
    "/learn/scope": Content.ScopePage,
    "/about": Content.AboutPage,
    "/privacy": Content.PrivacyPage,
    "/algorithms": Content.AlgorithmsPage,
    "/contact": ContactPage,
    "/install": InstallPage,
  };
  const app: Record<string, () => JSX.Element> = { "/": CheckPage, "/watchlist": WatchlistPage, "/data": DataPage };
  const site: Record<string, () => JSX.Element> = { "/": HomePage };
  const asset = /^\/asset\/([\w-]+)$/.exec(path);
  if (isApp && asset) return <AssetPage id={asset[1]} />;
  const C = (isApp ? app : site)[path] ?? shared[path] ?? (isApp ? CheckPage : HomePage);
  return <C />;
}

export function App() {
  const { path } = useRoute();
  const { t } = useI18n();
  const { ready } = useApp();
  const [engineVersion, setEngineVersion] = useState("—");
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
        {ready ? <Page path={path} /> : null}
      </main>
      <Footer engineVersion={engineVersion} />
      <RegistrySheet />
      <Toaster />
    </div>
  );
}
