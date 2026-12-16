// HTML ve JS içindeki CDN adreslerinin "integrity" değerleri, CDN'in gerçekten
// sunduğu dosyayla eşleşiyor mu? (İnternet erişimi gerekir; GitHub Actions'ta çalışır.)
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const root = new URL("..", import.meta.url).pathname;
const pairs = new Map();
for (const f of ["index.html", "admin.html", "js/export.js"]) {
  const s = readFileSync(root + f, "utf8");
  for (const m of s.matchAll(/(https:\/\/cdn\.jsdelivr\.net\/[^"]+)"[\s\S]{0,40}?integrity\s*=\s*"(sha384-[^"]+)"/g)) pairs.set(m[1], m[2]);
  for (const m of s.matchAll(/src = "(https:\/\/cdn\.jsdelivr\.net\/[^"]+)";\s*\n\s*s\.integrity = "(sha384-[^"]+)"/g)) pairs.set(m[1], m[2]);
}
if (pairs.size < 2) { console.error("CDN adresleri bulunamadı"); process.exit(1); }
let fail = 0;
for (const [url, sri] of pairs) {
  const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
  const got = "sha384-" + createHash("sha384").update(buf).digest("base64");
  const ok = got === sri; if (!ok) fail++;
  console.log((ok ? "✓ " : "✗ ") + url + (ok ? "" : `\n   beklenen ${sri}\n   gelen    ${got}`));
}
process.exit(fail ? 1 : 0);
