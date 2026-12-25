// Send changed addresses to IndexNow (Bing, Yandex and others; Google does not use it).
// Run after a publish: node seo/indexnow.mjs https://www.liveeze.com/page1 https://www.liveeze.com/page2
// With no addresses it sends every address in the sitemaps (use only after a large publish).
import fs from "node:fs";
import { execFileSync } from "node:child_process";
const KEY = "e41df50604c468f34fa8f60211c26b7f", HOST = "www.liveeze.com";
let urls = process.argv.slice(2);
if (!urls.length) for (const f of ["website/sitemap.xml", "website/sitemap-guides.xml", "dist/sitemap-cities.xml"]) if (fs.existsSync(f)) urls.push(...[...fs.readFileSync(f, "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]));
urls = [...new Set(urls)].filter((u) => u.startsWith(`https://${HOST}/`));
// curl is used because Node's fetch does not go through the workspace proxy (it got 403 there).
const body = JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList: urls });
const code = execFileSync("curl", ["-s", "-o", "/dev/null", "-w", "%{http_code}", "-X", "POST", "https://api.indexnow.org/indexnow", "-H", "Content-Type: application/json; charset=utf-8", "--data-binary", "@-"], { input: body }).toString();
console.log(`IndexNow: sent ${urls.length} addresses, answer ${code} (200 or 202 = accepted)`);
