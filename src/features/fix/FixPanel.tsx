import { Copy, ExternalLink } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Finding, Protocol, Severity } from "@/core/types";
import { useI18n } from "@/i18n";
import { href } from "@/lib/router";
import { FINDINGS, SHARED_SOURCES, TIMELINE_PATH, fixModes } from "./findings";
import { GUIDES, GUIDE_GROUPS, type Guide } from "./guides";

const SEVERITY_VARIANT: Record<Severity, "warn" | "exp" | "neutral" | "outline"> = {
  high: "warn",
  medium: "exp",
  low: "neutral",
  info: "outline",
};

const STACK_KEY = "pqc-fix-stack";

function rememberedStack(protocol: Protocol): string {
  const fallback = GUIDES.find((g) => g.protocol === protocol)!.id;
  try {
    const id = localStorage.getItem(`${STACK_KEY}-${protocol}`);
    return GUIDES.some((g) => g.id === id && g.protocol === protocol) ? id! : fallback;
  } catch {
    return fallback;
  }
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  const { t } = useI18n();
  return <Badge variant={SEVERITY_VARIANT[severity]}>{t(`fix.severity.${severity}`)}</Badge>;
}

/** One finding: severity, title, explanation and its stable id. */
export function FindingItem({ finding }: { finding: Finding }) {
  const { t } = useI18n();
  const known = finding.id in FINDINGS;
  const source = known ? FINDINGS[finding.id].source : undefined;
  const also = (known && FINDINGS[finding.id].also) || [];
  return (
    <li className="flex flex-col gap-1 rounded-lg border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <SeverityBadge severity={finding.severity} />
        <span className="font-medium">{known ? t(`finding.${finding.id}.title`) : finding.id}</span>
      </div>
      {known && <p className="text-sm text-muted-foreground">{t(`finding.${finding.id}.body`)}</p>}
      {(source || also.length > 0) && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {source && (
            <a className="inline-flex items-center gap-1 text-primary hover:underline" href={source} target="_blank" rel="noopener noreferrer">
              {t(`finding.${finding.id}.source`)} <ExternalLink className="size-3" aria-hidden />
            </a>
          )}
          {also.map((k) => (
            <a key={k} className="inline-flex items-center gap-1 text-primary hover:underline" href={SHARED_SOURCES[k]} target="_blank" rel="noopener noreferrer">
              {t(`findingSource.${k}`)} <ExternalLink className="size-3" aria-hidden />
            </a>
          ))}
          {also.length > 0 && (
            <a className="text-primary hover:underline" href={href(TIMELINE_PATH)}>
              {t("findingSource.timeline")}
            </a>
          )}
        </p>
      )}
      <code className="self-start text-[11px] text-muted-foreground">{finding.id}</code>
    </li>
  );
}

export function Snippet({ code, file }: { code: string; file?: string }) {
  const { t } = useI18n();
  const copy = () =>
    navigator.clipboard?.writeText(code).then(
      () => toast.success(t("fix.copied")),
      () => undefined,
    );
  return (
    <div className="overflow-hidden rounded-lg border bg-muted/40">
      <div className="flex items-center justify-between border-b px-3 py-1.5">
        <span className="font-mono text-xs text-muted-foreground">{file ?? ""}</span>
        <Button variant="ghost" size="sm" onClick={copy} className="h-7 px-2 text-xs">
          <Copy aria-hidden /> {t("fix.copy")}
        </Button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[12.5px] leading-relaxed">{code}</pre>
    </div>
  );
}

/** How to apply one mode on one stack: what it needs, the snippet, the vendor's note and the source. */
export function GuideBody({ guide, mode, showNeeds = true }: { guide: Guide; mode: "transition" | "require"; showNeeds?: boolean }) {
  const { t, locale } = useI18n();
  const step = guide[mode];
  const checked = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(new Date(guide.checked + "T00:00:00Z"));
  return (
    <div className="flex flex-col gap-2">
      {showNeeds && (
        <p className="text-sm">
          <span className="text-muted-foreground">{t("fix.needs")}: </span>
          {guide.needs}
        </p>
      )}
      {step ? (
        <>
          {step.code && <Snippet code={step.code} file={step.file} />}
          {step.note && <p className="text-sm text-muted-foreground">{t(`guide.${guide.id}.${mode}`)}</p>}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">{t("fix.noRequire")}</p>
      )}
      <p className="text-xs text-muted-foreground">
        <a className="inline-flex items-center gap-1 text-primary hover:underline" href={guide.source} target="_blank" rel="noopener noreferrer">
          {t("fix.source")} <ExternalLink className="size-3" aria-hidden />
        </a>{" "}
        · {t("fix.checked", { date: checked })}
      </p>
    </div>
  );
}

export function StackSelect({ protocol, value, onChange }: { protocol: Protocol; value: string; onChange: (id: string) => void }) {
  const { t } = useI18n();
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-full sm:w-72" aria-label={t("fix.stack")}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {GUIDE_GROUPS.map((group) => {
          const items = GUIDES.filter((g) => g.group === group && g.protocol === protocol);
          if (!items.length) return null;
          return (
            <SelectGroup key={group}>
              <SelectLabel>{t(`fix.group.${group}`)}</SelectLabel>
              {items.map((g) => (
                <SelectItem key={g.id} value={g.id}>
                  {g.name}
                </SelectItem>
              ))}
            </SelectGroup>
          );
        })}
      </SelectContent>
    </Select>
  );
}

/** The "What to fix" part of a result: findings, then how to fix them on the visitor's stack. */
export function FixPanel({ findings, protocol }: { findings: Finding[]; protocol: Protocol }) {
  const { t } = useI18n();
  const [stack, setStack] = useState(() => rememberedStack(protocol));
  const modes = fixModes(findings);
  const guide = GUIDES.find((g) => g.id === stack) ?? GUIDES.find((g) => g.protocol === protocol)!;
  const choose = (id: string) => {
    setStack(id);
    try {
      localStorage.setItem(`${STACK_KEY}-${protocol}`, id);
    } catch {
      /* storage blocked: the choice lasts for this page only */
    }
  };
  return (
    <section className="flex flex-col gap-3" aria-labelledby="fix-title">
      <h3 id="fix-title" className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {t("fix.title")}
      </h3>
      <ul className="flex flex-col gap-2">
        {findings.map((f) => (
          <FindingItem key={f.id} finding={f} />
        ))}
      </ul>
      {modes.length > 0 && (
        <div className="flex flex-col gap-4 rounded-xl border bg-background p-4" data-capture-exclude>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="font-medium">{t("fix.howTo")}</p>
            <StackSelect protocol={protocol} value={guide.id} onChange={choose} />
          </div>
          {modes.map((m) => (
            <div key={m} className="flex flex-col gap-2">
              {modes.length > 1 || m === "require" ? <p className="text-sm font-medium">{t(`fix.mode.${m}`)}</p> : null}
              {m === "require" && <p className="text-sm text-muted-foreground">{t(`fix.requireWarning.${protocol}`)}</p>}
              <GuideBody guide={guide} mode={m} showNeeds={m === modes[0]} />
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            {t("fix.allGuides")}{" "}
            <a className="text-primary hover:underline" href={href("/fix")}>
              {t("learnMenu.fix")}
            </a>
          </p>
        </div>
      )}
    </section>
  );
}
