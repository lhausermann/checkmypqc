// "What's new": what changed on checkmypqc.com and the news behind it, newest first.
// Texts are under `news.items.<key>` in the locale files. Shown on the home page (latest three),
// on /news/ and in the Atom feed /news/feed.xml.

export interface NewsItem {
  /** ISO date of the change on the site. */
  date: string;
  key: string;
  /** Where to read more on this site. */
  path: string;
}

export const NEWS: NewsItem[] = [
  { date: "2027-01-02", key: "legacySsh", path: "/findings/CMP-SSH-KX-WEAK-DH" },
  { date: "2027-01-02", key: "timeline", path: "/learn/timeline" },
  { date: "2026-12-31", key: "usg", path: "/findings/CMP-TLS-CERT-LEAF-P256" },
  { date: "2026-12-23", key: "nsa", path: "/learn/timeline" },
  { date: "2026-12-14", key: "index", path: "/index" },
  { date: "2026-12-05", key: "chrome", path: "/findings/CMP-TLS-CERT-CA-P256" },
  { date: "2026-12-05", key: "mcp", path: "/learn/ai" },
  { date: "2026-12-04", key: "fix", path: "/fix" },
];

/** The date of the newest entry: "last updated" on the home page. */
export const NEWS_UPDATED = NEWS[0].date;
