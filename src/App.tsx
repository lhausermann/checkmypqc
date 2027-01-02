import { useEffect, useState } from "react";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { Toaster } from "@/components/ui/sonner";
import { loadEngine } from "@/core/engine";
import { AssetPage } from "@/features/asset/AssetPage";
import { CheckPage } from "@/features/check/CheckPage";
import { ContactPage } from "@/features/contact/ContactPage";
import * as Content from "@/features/content/pages";
import { NewsPage } from "@/features/content/NewsList";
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
import { PATH_MODE, useRoute, type Route } from "@/lib/router";
import { FaqPage, GlossaryIndexPage, TermPage } from "@/features/content/GlossaryPages";
import { FindingPage, FindingsIndexPage, StackPage } from "@/features/fix/StackPages";
import { IndexPage } from "@/features/pqc-index/IndexPage";
import { NotFound } from "@/features/seo/NotFound";
import { PageFrame, usePageMeta } from "@/features/seo/PageFrame";
import { useApp } from "@/state/app";

function Page({ path, params }: { path: string; params: URLSearchParams }) {
  const shared: Record<string, () => JSX.Element> = {
    "/learn": Content.LearnIndex,
    "/learn/how-it-works": Content.HowItWorksPage,
    "/learn/why-pqc": Content.WhyPqcPage,
    "/learn/timeline": Content.TimelinePage,
    "/news": NewsPage,
    "/learn/migration": Content.TimelinePage,
    "/learn/next-steps": Content.NextStepsPage,
    "/learn/scope": Content.ScopePage,
    "/fix": FixGuidesPage,
    "/findings": FindingsIndexPage,
    "/glossary": GlossaryIndexPage,
    "/faq": FaqPage,
    "/index": () => <IndexPage />,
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
  const sub = /^\/(fix|findings|glossary|index)\/([\w.-]+)$/.exec(path);
  if (sub) {
    const [, kind, id] = sub;
    if (kind === "fix") return <StackPage id={id} />;
    if (kind === "findings") return <FindingPage id={id} />;
    if (kind === "glossary") return <TermPage id={id} />;
    return <IndexPage month={id} />;
  }
  const C = app[path] ?? shared[path] ?? (PATH_MODE ? NotFound : CheckPage);
  return <C />;
}

/** `ssr` is the route being prerendered at build time (scripts/prerender.ts). */
export function App({ ssr }: { ssr?: Route } = {}) {
  const { path, params } = useRoute(ssr);
  const { t } = useI18n();
  const { ready } = useApp();
  const meta = usePageMeta(path);
  const [engineVersion, setEngineVersion] = useState(__TARGET__ === "site" ? __APP_VERSION__ : "—");
  useCleanedNotice();
  useEffect(() => {
    if (__TARGET__ === "app") loadEngine().then((e) => e && setEngineVersion(e.version));
  }, []);
  useEffect(() => {
    document.title = meta && path !== "/" ? `${meta.title} · ${t("app.name")}` : meta?.title ?? t("app.name");
  }, [t, meta, path]);

  return (
    <div className="flex min-h-dvh flex-col">
      <Header path={path} />
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-3xl flex-1 px-4 pb-8 outline-none">
        {/* The website renders pages straight away (they are prerendered); the app waits for its engine. */}
        {ready || PATH_MODE ? (
          <PageFrame path={path}>
            <Page path={path} params={params} />
          </PageFrame>
        ) : null}
      </main>
      <Footer engineVersion={engineVersion} />
      <RegistrySheet />
      <Toaster />
    </div>
  );
}
