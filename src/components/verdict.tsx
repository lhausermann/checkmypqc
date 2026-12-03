import { CheckCircle2, CircleHelp, CircleArrowUp, FlaskConical, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Verdict } from "@/core/types";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";

export const VERDICT_STYLE: Record<Verdict, { variant: "ok" | "warn" | "exp" | "neutral"; Icon: typeof CheckCircle2; tint: string; text: string }> = {
  pqc_used: { variant: "ok", Icon: ShieldCheck, tint: "bg-ok-bg", text: "text-ok" },
  pqc_supported: { variant: "ok", Icon: CheckCircle2, tint: "bg-ok-bg", text: "text-ok" },
  classical: { variant: "warn", Icon: CircleArrowUp, tint: "bg-warn-bg", text: "text-warn" },
  experimental: { variant: "exp", Icon: FlaskConical, tint: "bg-exp-bg", text: "text-exp" },
  unknown: { variant: "neutral", Icon: CircleHelp, tint: "bg-neutral-bg", text: "text-neutral" },
};

export function VerdictBadge({ verdict, className }: { verdict: Verdict; className?: string }) {
  const { t } = useI18n();
  const { variant, Icon } = VERDICT_STYLE[verdict];
  return (
    <Badge variant={variant} className={className}>
      <Icon aria-hidden />
      {t(`verdict.${verdict}.label`)}
    </Badge>
  );
}

export function VerdictIcon({ verdict, className }: { verdict: Verdict; className?: string }) {
  const { Icon, tint, text } = VERDICT_STYLE[verdict];
  return (
    <span className={cn("inline-flex size-11 shrink-0 items-center justify-center rounded-full", tint, text, className)} aria-hidden>
      <Icon className="size-6" />
    </span>
  );
}
