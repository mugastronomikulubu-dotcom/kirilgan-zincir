// Kural yapılandırmasını tek kaynaktan (tools/config.json) iki yere yazar:
//   js/assignment.js     — ">>> KZ_CONFIG" ile "<<< KZ_CONFIG" arasındaki blok
//   supabase/schema.sql  — kz_config() fonksiyonunun döndürdüğü JSON
// Kullanım: node tools/build.mjs        (değişiklik yoksa dosyalar aynı kalır)
//           node tools/build.mjs --check  (senkron değilse hata verir; CI'da kullanılır)
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");
const cfg = JSON.parse(readFileSync(join(root, "tools/config.json"), "utf8"));

const jsPath = join(root, "js/assignment.js");
const js = readFileSync(jsPath, "utf8");
const jsBlock = /(\/\/ >>> KZ_CONFIG\n)[\s\S]*?(\/\/ <<< KZ_CONFIG\n)/;
if (!jsBlock.test(js)) throw new Error("js/assignment.js içinde KZ_CONFIG işaretleri bulunamadı");
const jsNew = js.replace(jsBlock, (_, a, b) => `${a}export const CONFIG = ${JSON.stringify(cfg, null, 2)};\n${b}`);

const sqlPath = join(root, "supabase/schema.sql");
const sql = readFileSync(sqlPath, "utf8");
const sqlLine = /\$kzcfg\$ select '[\s\S]*?'::jsonb \$kzcfg\$;/;
if (!sqlLine.test(sql)) throw new Error("supabase/schema.sql içinde kz_config() bulunamadı");
const json = JSON.stringify(cfg).replace(/'/g, "''");
const sqlNew = sql.replace(sqlLine, () => `$kzcfg$ select '${json}'::jsonb $kzcfg$;`);

if (check) {
  const bad = [js !== jsNew && "js/assignment.js", sql !== sqlNew && "supabase/schema.sql"].filter(Boolean);
  if (bad.length) { console.error("Kural yapılandırması senkron değil: " + bad.join(", ") + " — node tools/build.mjs çalıştırın."); process.exit(1); }
  console.log("Kural yapılandırması senkron.");
} else {
  writeFileSync(jsPath, jsNew); writeFileSync(sqlPath, sqlNew);
  console.log("js/assignment.js ve supabase/schema.sql güncellendi.");
}
