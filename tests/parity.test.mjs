// İstemci (js/assignment.js) ile sunucu (kz_score / kz_assign) aynı sonucu veriyor mu?
import * as A from "../js/assignment.js";
import { pool, check, summary } from "./helpers.mjs";

const p = pool(4);
const C = ["evet", "kararsiz", "hayir", null];
let seed = 7;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = arr => arr[Math.floor(rnd() * arr.length)];
const stems = A.CONFIG.lexicon.flatMap(r => r.stems);
const extras = ["değil", "asla", "yapmam", "almazdım", "istemiyorum", "belki", "ama", "duruma göre", "ve", "çok", "bence",
  "İSTANBUL", "IĞDIR", "Şehir", "ÇİFTÇİ", "STOK", "Kamu", "aile.", "!", "?", ";", "\n", "  ", " ", "tamam", "almamış", "fiyatlar", "toplumun"];
function randText() {
  if (rnd() < 0.2) return "";
  const n = 1 + Math.floor(rnd() * 40);
  const w = [];
  for (let i = 0; i < n; i++) {
    let x = rnd() < 0.55 ? pick(stems) : pick(extras);
    if (rnd() < 0.3) x += pick(["", "lar", "ı", "imiz", "ları", "de", "."]);
    if (rnd() < 0.15) x = x.toLocaleUpperCase("tr-TR");
    w.push(x);
  }
  return w.join(rnd() < 0.8 ? " " : ", ");
}

const N = 400;
let same = 0, firstDiff = null, sameAssign = 0;
for (let i = 0; i < N; i++) {
  const answers = [0, 1].map(() => {
    let ch = pick(C), tx = randText();
    if (!ch && !tx.trim()) ch = "evet";
    return { choice: ch, text: tx };
  });
  const js = A.score(answers);
  const r = await p.query("select public.kz_score($1::jsonb) s", [JSON.stringify(answers)]);
  const sq = r.rows[0].s;
  const ok = JSON.stringify(js.scores) === JSON.stringify(Object.fromEntries(A.IDS.map(k => [k, sq.scores[k]])))
    && A.IDS.every(k => Math.abs(js.textPart[k] - sq.textPart[k]) < 1e-9)
    && JSON.stringify(js.hits) === JSON.stringify(sq.hits) && js.decision === sq.decision && js.words === sq.words;
  if (ok) same++; else if (!firstDiff) firstDiff = { answers, js: { s: js.scores, t: js.textPart, h: js.hits, w: js.words }, sql: { s: sq.scores, t: sq.textPart, h: sq.hits, w: sq.words } };
  // atama: rastgele doluluk
  const counts = Object.fromEntries(A.IDS.map(k => [k, Math.floor(rnd() * 7)]));
  const ja = A.assign(js, counts);
  const sa = (await p.query("select public.kz_assign($1::jsonb, $2::jsonb) a", [JSON.stringify(sq), JSON.stringify(counts)])).rows[0].a;
  if ((ja === null && sa === null) || (ja && sa && ja.assigned === sa.assigned && ja.first === sa.first && ja.type === sa.type && ja.reason === sa.reason)) sameAssign++;
  else if (!firstDiff) firstDiff = { counts, ja, sa };
}
check(`Puanlama: istemci ve sunucu ${N} rastgele yanıtta aynı`, same === N, `${same}/${N}` + (firstDiff ? " ilk fark: " + JSON.stringify(firstDiff).slice(0, 900) : ""));
check(`Atama: istemci ve sunucu ${N} rastgele dolulukta aynı`, sameAssign === N, `${sameAssign}/${N}`);

// Orijinal 9 seçim kombinasyonu (önceki sürümle aynı sonuç beklenir)
const expect = { "evet,evet": "isletme", "evet,kararsiz": "tedarikci", "evet,hayir": "tedarikci", "kararsiz,evet": "kamu",
  "kararsiz,kararsiz": "isletme", "kararsiz,hayir": "uretici", "hayir,evet": "kamu", "hayir,kararsiz": "tuketici", "hayir,hayir": "uretici" };
let combos = 0;
for (const [k, v] of Object.entries(expect)) {
  const [a, b] = k.split(",");
  const s = (await p.query("select public.kz_score($1::jsonb) s", [JSON.stringify([{ choice: a, text: "" }, { choice: b, text: "" }])])).rows[0].s;
  const first = (await p.query("select (public.kz_rank($1::jsonb, '{}'::jsonb))[1] f", [JSON.stringify(s)])).rows[0].f;
  if (first === v) combos++;
}
check("9 seçim kombinasyonunun ilk tercihi önceki sürümle aynı", combos === 9, `${combos}/9`);

// Türkçe büyük/küçük harf ve ad normalizasyonu
const names = ["  ELİF   Yılmaz ", "ılgın IŞIK", "Şeyma İğdır-Öz", "ayşe  ÇAĞLAR"];
for (const n of names) {
  const r = (await p.query("select public.kz_norm_name($1) a, public.kz_nice_name($1) b", [n])).rows[0];
  check(`Ad normalizasyonu aynı: "${n.trim()}"`, r.a === A.normName(n) && r.b === A.niceName(n), `${r.a} | ${r.b}`);
}
await p.end();
const s = summary();
process.exit(s.fail ? 1 : 0);
