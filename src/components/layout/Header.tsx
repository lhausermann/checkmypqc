import { BookOpen, ChevronDown, Menu } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useI18n } from "@/i18n";
import { href } from "@/lib/router";
import { cn } from "@/lib/utils";
import { useApp } from "@/state/app";
import { GitHubMark, sourceUrl } from "@/components/github";
import { LanguageSelect } from "./LanguageSelect";
import { LEARN_ITEMS } from "./nav";
import { INDEX_MONTHS } from "@/features/pqc-index/data";

function Wordmark() {
  const { t } = useI18n();
  return (
    <a href={href("/")} className="flex items-center gap-2 rounded-md font-semibold tracking-tight">
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden>
        <rect width="32" height="32" rx="8" fill="#2457C5" />
        <path d="M9 16.5l4.5 4.5L23 11.5" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>{t("app.name")}</span>
    </a>
  );
}

function NavLink({ to, current, children, className }: { to: string; current: boolean; children: React.ReactNode; className?: string }) {
  return (
    <a
      href={href(to)}
      aria-current={current ? "page" : undefined}
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground",
        current && "bg-secondary text-foreground",
        className,
      )}
    >
      {children}
    </a>
  );
}

export function Header({ path }: { path: string }) {
  const { t } = useI18n();
  const { assets, openRegistry } = useApp();
  const [open, setOpen] = useState(false);
  const isApp = __TARGET__ === "app";
  const primary = [
    { to: "/", label: t("nav.check") },
    { to: "/watchlist", label: t("nav.watchlist"), count: assets.length },
    ...(!isApp && INDEX_MONTHS.length ? [{ to: "/index", label: t("index.navLabel") }] : []),
  ];
  const learnActive = /^\/(learn|fix|findings|faq|glossary)(\/|$)/.test(path);

  return (
    <header className="sticky top-0 z-40 border-b bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/85">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:rounded-md focus:bg-card focus:px-3 focus:py-2">
        {t("nav.skip")}
      </a>
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4">
        <Wordmark />
        <nav aria-label="Main" className="ml-6 hidden items-center gap-1 md:flex">
          {primary.map((p) => (
            <NavLink key={p.to} to={p.to} current={path === p.to || (p.to !== "/" && path.startsWith(p.to + "/"))}>
              {p.label}
              {"count" in p && p.count ? (
                <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">{p.count}</span>
              ) : null}
            </NavLink>
          ))}
          <Button variant="ghost" size="sm" className="h-9 text-muted-foreground" onClick={() => openRegistry()}>
            {t("nav.algorithms")}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className={cn("h-9 text-muted-foreground", learnActive && "bg-secondary text-foreground")}>
                {t("nav.learn")} <ChevronDown aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-80">
              {LEARN_ITEMS.map((i) => (
                <DropdownMenuItem key={i.path} asChild>
                  <a href={href(i.path)} className="flex-col items-start gap-0.5">
                    <span className="font-medium">{t(`learnMenu.${i.key}`)}</span>
                    <span className="text-xs text-muted-foreground">{t(`learnMenu.${i.key}Desc`)}</span>
                  </a>
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <a href={href("/learn")}>
                  <BookOpen aria-hidden /> {t("learnMenu.overview")}
                </a>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </nav>
        <div className="ml-auto hidden items-center gap-1 md:flex">
          <NavLink to="/contact" current={path === "/contact"}>
            {t("nav.contact")}
          </NavLink>
          {sourceUrl && (
            <Button asChild variant="ghost" size="icon" className="size-9 text-muted-foreground" title={t("nav.github")}>
              <a href={sourceUrl} target="_blank" rel="noopener noreferrer" aria-label={t("nav.github")}>
                <GitHubMark className="size-5" />
              </a>
            </Button>
          )}
          <LanguageSelect compact />
          {!isApp && (
            <Button asChild size="sm" variant="outline" className="ml-2 h-9">
              <a href={href("/install")}>{t("nav.getApp")}</a>
            </Button>
          )}
        </div>
        <Button variant="ghost" size="icon" className="ml-auto md:hidden" onClick={() => setOpen(true)} aria-label={t("nav.menu")}>
          <Menu className="size-5" />
        </Button>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" closeLabel={t("common.close")} aria-describedby={undefined}>
          <SheetTitle className="sr-only">{t("nav.menu")}</SheetTitle>
          <Wordmark />
          <nav aria-label="Mobile" className="flex flex-col gap-1" onClick={(e) => (e.target as HTMLElement).closest("a,button") && setOpen(false)}>
            {primary.map((p) => (
              <NavLink key={p.to} to={p.to} current={path === p.to} className="h-11 text-base">
                {p.label}
              </NavLink>
            ))}
            <Button variant="ghost" className="h-11 justify-start px-3 text-base text-muted-foreground" onClick={() => openRegistry()}>
              {t("nav.algorithms")}
            </Button>
            <p className="mt-3 px-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("nav.learn")}</p>
            {LEARN_ITEMS.map((i) => (
              <NavLink key={i.path} to={i.path} current={path === i.path} className="h-11 text-base">
                {t(`learnMenu.${i.key}`)}
              </NavLink>
            ))}
            <div className="my-2 h-px bg-border" />
            <NavLink to="/contact" current={path === "/contact"} className="h-11 text-base">
              {t("nav.contact")}
            </NavLink>
            <NavLink to="/data" current={path === "/data"} className="h-11 text-base">
              {t("nav.yourData")}
            </NavLink>
            {sourceUrl && (
              <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center gap-2 rounded-lg px-3 text-base font-medium text-muted-foreground hover:bg-accent hover:text-foreground">
                <GitHubMark /> {t("nav.github")}
              </a>
            )}
            {!isApp && (
              <Button asChild variant="outline" className="mt-2">
                <a href={href("/install")}>{t("nav.getApp")}</a>
              </Button>
            )}
          </nav>
          <div className="mt-auto pt-4">
            <LanguageSelect className="w-full" />
          </div>
        </SheetContent>
      </Sheet>
    </header>
  );
}
