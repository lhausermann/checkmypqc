// `make indexnow`: tell IndexNow engines (Bing, Yandex, Seznam, Naver…) that the pages in the live
// sitemap changed, so new or updated answer pages are crawled quickly. Bing's index also feeds ChatGPT
// search. The key is public by design: it is the file public/<key>.txt, served at the site root.
import { readdirSync } from "node:fs";

const host = "checkmypqc.com";
const keyFile = readdirSync(new URL("../public/", import.meta.url)).find((f) => /^[0-9a-f]{32}\.txt$/.test(f));
if (!keyFile) throw new Error("no IndexNow key file (public/<32 hex>.txt)");
const key = keyFile.replace(/\.txt$/, "");

const sitemap = await (await fetch(`https://${host}/sitemap.xml`)).text();
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).slice(0, 10000);
const res = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host, key, keyLocation: `https://${host}/${keyFile}`, urlList }),
});
console.log(`IndexNow: HTTP ${res.status} for ${urlList.length} URLs`);
if (res.status >= 400) process.exit(1);
