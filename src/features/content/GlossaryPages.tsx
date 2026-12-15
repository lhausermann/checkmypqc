import { ExternalLink } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { Prose } from "@/features/content/pages";
import { pageHref } from "@/features/seo/PageFrame";
import { NotFound } from "@/features/seo/NotFound";
import { useI18n } from "@/i18n";
import { FAQ_IDS, TERMS } from "./glossary";

/** Inline markdown used in the FAQ answers: `code`, **bold**, [text](url) and bare https URLs. */
export function InlineMd({ text }: { text: string }) {
  const out: ReactNode[] = [];
  const re = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(((?:https?:\/\/|\/)[^)\s]+)\)|(https:\/\/[^\s<)]+[^\s<).,;:])/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = m.index;
    if (m[1]) out.push(<code key={k} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.9em]">{m[1]}</code>);
    else if (m[2]) out.push(<strong key={k}>{m[2]}</strong>);
    else if (m[3]) {
      const internal = m[4].startsWith("/");
      out.push(
        <a key={k} className="text-primary hover:underline" href={internal ? pageHref(m[4]) : m[4]} {...(internal ? {} : { target: "_blank", rel: "noopener noreferrer" })}>
          {m[3]}
        </a>,
      );
    } else if (m[5])
      out.push(
        <a key={k} className="break-all text-primary hover:underline" href={m[5]} target="_blank" rel="noopener noreferrer">
          {m[5]}
        </a>,
      );
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out.map((x, i) => (typeof x === "string" ? <Fragment key={`t${i}`}>{x}</Fragment> : x))}</>;
}

/** /glossary/: every term with its short definition. */
export function GlossaryIndexPage() {
  const { t } = useI18n();
  return (
    <Prose title={t("glossary.title")} lead={t("glossary.lead")}>
      <dl className="flex flex-col gap-3">
        {TERMS.map((x) => (
          <div key={x.id} className="rounded-lg border bg-card px-4 py-3">
            <dt>
              <a className="font-medium text-primary hover:underline" href={pageHref(`/glossary/${x.id}/`)}>
                {t(`glossary.${x.id}.term`)}
              </a>
            </dt>
            <dd className="mt-1 text-sm text-muted-foreground">{t(`glossary.${x.id}.def`)}</dd>
          </div>
        ))}
      </dl>
    </Prose>
  );
}

/** /glossary/<term>/: one definition and its primary source. */
export function TermPage({ id }: { id: string }) {
  const { t } = useI18n();
  const term = TERMS.find((x) => x.id === id);
  if (!term) return <NotFound />;
  return (
    <Prose title={t(`glossary.${id}.term`)}>
      <p className="text-lg">{t(`glossary.${id}.def`)}</p>
      <p className="text-sm text-muted-foreground">
        {t("static.source")}:{" "}
        <a className="inline-flex items-center gap-1 break-all text-primary hover:underline" href={term.source} target="_blank" rel="noopener noreferrer">
          {term.source} <ExternalLink className="size-3 shrink-0" aria-hidden />
        </a>
      </p>
    </Prose>
  );
}

/** /faq/: direct answers to the questions people ask about post-quantum TLS and SSH. */
export function FaqPage() {
  const { t } = useI18n();
  return (
    <Prose title={t("faqPage.title")} lead={t("faqPage.lead")}>
      {FAQ_IDS.map((q) => (
        <section key={q} id={q} className="flex scroll-mt-20 flex-col gap-2">
          <h2 className="text-xl font-semibold">{t(`faq.${q}.q`)}</h2>
          <p>
            <InlineMd text={t(`faq.${q}.a`)} />
          </p>
        </section>
      ))}
    </Prose>
  );
}
