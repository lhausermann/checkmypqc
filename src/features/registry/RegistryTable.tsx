import { ExternalLink, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { codepointHex, findAlgorithm, registry, type Contribution, type SshKex, type TlsGroup } from "@/core/registry";
import { useI18n } from "@/i18n";

const SAYS_VARIANT: Record<Contribution, "ok" | "exp" | "warn" | "neutral"> = { pqc: "ok", experimental: "exp", classical: "warn", ignore: "neutral" };

function Rows({ rows, tls, focus }: { rows: (TlsGroup | SshKex)[]; tls: boolean; focus?: string }) {
  const { t } = useI18n();
  const isExp = (r: TlsGroup | SshKex) => r.maturity !== "current" && r.type !== "classical";
  const groups = [rows.filter((r) => !isExp(r)), rows.filter(isExp)];
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("registry.colId")}</TableHead>
          {tls && <TableHead>{t("registry.colCode")}</TableHead>}
          <TableHead>{t("registry.colType")}</TableHead>
          <TableHead>{t("registry.colMaturity")}</TableHead>
          <TableHead>{t("registry.colSays")}</TableHead>
          {tls && <TableHead>{t("registry.colProbe")}</TableHead>}
          <TableHead>
            <span className="sr-only">{t("registry.colSource")}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {groups.map((g, gi) => [
          gi === 1 && g.length > 0 ? (
            <TableRow key="exp-head">
              <TableCell colSpan={tls ? 7 : 5} className="bg-muted/60 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {t("registry.experimentalGroup")}
              </TableCell>
            </TableRow>
          ) : null,
          ...g.map((r) => (
            <TableRow key={r.id} id={`alg-${r.id}`} data-highlight={focus === r.id}>
              <TableCell className="whitespace-nowrap font-mono text-[13px]">{r.id}</TableCell>
              {tls && <TableCell className="font-mono text-[13px] text-muted-foreground">{codepointHex((r as TlsGroup).code)}</TableCell>}
              <TableCell>{t(`registry.type.${r.type}`)}</TableCell>
              <TableCell>{t(`registry.maturity.${r.maturity}`)}</TableCell>
              <TableCell>
                <Badge variant={SAYS_VARIANT[r.verdict]}>{t(`registry.says.${r.verdict}`)}</Badge>
              </TableCell>
              {tls && <TableCell className="text-muted-foreground">{t(`registry.probe.${(r as TlsGroup).probe}`)}</TableCell>}
              <TableCell>
                <a href={r.source} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline" title={r.source}>
                  {t("common.source")} <ExternalLink className="size-3.5" aria-hidden />
                </a>
              </TableCell>
            </TableRow>
          )),
        ])}
      </TableBody>
    </Table>
  );
}

export function RegistryTable({ focus }: { focus?: string }) {
  const { t, formatDate } = useI18n();
  const [q, setQ] = useState("");
  const initial = focus ? findAlgorithm(focus)?.protocol ?? "tls" : "tls";
  const [tab, setTab] = useState<string>(initial);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus) setTimeout(() => ref.current?.querySelector(`[id="alg-${CSS.escape(focus)}"]`)?.scrollIntoView({ block: "center" }), 50);
  }, [focus]);
  const filter = <T extends { id: string }>(l: T[]) => l.filter((r) => r.id.toLowerCase().includes(q.trim().toLowerCase()));
  const tls = useMemo(() => filter(registry.tls), [q]);
  const ssh = useMemo(() => filter(registry.ssh.filter((k) => k.type !== "signal")), [q]);

  return (
    <div ref={ref} className="flex flex-col gap-4">
      <p className="text-xs text-muted-foreground">
        {t("registry.version", { version: registry.version, date: formatDate(registry.updated + "T00:00:00Z").split(",")[0] })}
      </p>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("registry.search")} aria-label={t("registry.search")} className="pl-9" />
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="tls">{t("registry.tabTls")}</TabsTrigger>
          <TabsTrigger value="ssh">{t("registry.tabSsh")}</TabsTrigger>
        </TabsList>
        <TabsContent value="tls">{tls.length ? <Rows rows={tls} tls focus={focus} /> : <p className="text-sm text-muted-foreground">{t("registry.noMatch")}</p>}</TabsContent>
        <TabsContent value="ssh">{ssh.length ? <Rows rows={ssh} tls={false} focus={focus} /> : <p className="text-sm text-muted-foreground">{t("registry.noMatch")}</p>}</TabsContent>
      </Tabs>
    </div>
  );
}
