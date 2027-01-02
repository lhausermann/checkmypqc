// Atom feed of "What's new" (src/features/content/news.ts), in English: /news/feed.xml.
import { NEWS } from "../src/features/content/news";

type Dict = { [k: string]: string | Dict };

const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export function buildNewsFeed({ en, base }: { en: Dict; base: string }): string {
  const get = (key: string): string => {
    let cur: Dict | string | undefined = en;
    for (const part of key.split(".")) cur = typeof cur === "object" ? cur[part] : undefined;
    if (typeof cur !== "string") throw new Error(`news feed: missing string "${key}"`);
    return cur;
  };
  const url = (path: string) => `${base}${path.endsWith("/") ? path : `${path}/`}`;
  const entries = NEWS.map(
    (n) => `  <entry>
    <id>${base}/news/#${n.date}-${n.key}</id>
    <title>${esc(get(`news.items.${n.key}.title`))}</title>
    <link href="${esc(url(n.path))}"/>
    <updated>${n.date}T12:00:00Z</updated>
    <summary>${esc(get(`news.items.${n.key}.body`))}</summary>
  </entry>`,
  ).join("\n");
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${base}/news/</id>
  <title>${esc(`checkmypqc.com: ${get("news.title")}`)}</title>
  <subtitle>${esc(get("news.lead"))}</subtitle>
  <link href="${base}/news/"/>
  <link rel="self" href="${base}/news/feed.xml"/>
  <updated>${NEWS[0].date}T12:00:00Z</updated>
${entries}
</feed>
`;
}
