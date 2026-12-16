// Kural yapılandırması (KZ_CONFIG bloğu) tools/config.json dosyasından üretilir.
// Kuralları değiştirmek için tools/config.json dosyasını düzenleyip
// "node tools/build.mjs" çalıştırın; bu komut supabase/schema.sql içindeki
// kz_config() fonksiyonunu da aynı değerlerle günceller.
// >>> KZ_CONFIG
export const CONFIG = {
  "capacity": 6,
  "actors": [
    {
      "id": "uretici",
      "name": "Üretici",
      "color": "#31c2ca",
      "description": "Toprak, su ve emekle gıdanın ilk halkasını oluşturur; verim ile kaynakların korunması arasında denge kurar."
    },
    {
      "id": "tedarikci",
      "name": "Tedarikçi",
      "color": "#2f6fae",
      "description": "Ürünü tarladan rafa taşır; stok, lojistik ve fiyat dalgalanmalarını yönetir."
    },
    {
      "id": "isletme",
      "name": "Gıda İşletmesi",
      "color": "#ef4444",
      "description": "Maliyet, müşteri ve kaliteyi aynı anda gözetir; menü ve süreçleri koşullara uyarlar."
    },
    {
      "id": "kamu",
      "name": "Kamu",
      "color": "#8a9bb8",
      "description": "Ortak yararı gözetir; kural koyar, denetler, kaynakların adil paylaşımını sağlar."
    },
    {
      "id": "tuketici",
      "name": "Tüketici",
      "color": "#0e8a91",
      "description": "Bütçesi ve ihtiyaçlarıyla zincirin son halkasıdır; tercihleri bütün sistemi etkiler."
    }
  ],
  "questions": [
    {
      "id": "s1",
      "text": "Bir ürünün fiyatının yakında artacağını duydunuz. İhtiyacınızdan fazlasını alıp stok yapar mısınız?",
      "hint": "Neden böyle davranacağınızı da yazabilirsiniz.",
      "weights": {
        "evet": {
          "uretici": 5,
          "tedarikci": 40,
          "isletme": 30,
          "kamu": 0,
          "tuketici": 10
        },
        "kararsiz": {
          "uretici": 15,
          "tedarikci": 15,
          "isletme": 25,
          "kamu": 20,
          "tuketici": 15
        },
        "hayir": {
          "uretici": 25,
          "tedarikci": 0,
          "isletme": 10,
          "kamu": 30,
          "tuketici": 35
        }
      }
    },
    {
      "id": "s2",
      "text": "Yaşadığınız bölgede kuraklık başladı. Su kullanımına herkes için zorunlu sınırlar getirilmesini destekler misiniz?",
      "hint": "Aklınızdan geçen koşulları ya da çekinceleri ekleyebilirsiniz.",
      "weights": {
        "evet": {
          "uretici": 0,
          "tedarikci": 5,
          "isletme": 20,
          "kamu": 45,
          "tuketici": 15
        },
        "kararsiz": {
          "uretici": 10,
          "tedarikci": 20,
          "isletme": 25,
          "kamu": 10,
          "tuketici": 25
        },
        "hayir": {
          "uretici": 45,
          "tedarikci": 25,
          "isletme": 10,
          "kamu": 0,
          "tuketici": 15
        }
      }
    }
  ],
  "choices": [
    {
      "id": "evet",
      "label": "Evet"
    },
    {
      "id": "kararsiz",
      "label": "Kararsızım"
    },
    {
      "id": "hayir",
      "label": "Hayır"
    }
  ],
  "lexicon": [
    {
      "stems": [
        "tarla",
        "tarım",
        "tarim",
        "çiftçi",
        "çiftlik",
        "ekin",
        "ekim",
        "ekiyor",
        "ekmek ek",
        "hasat",
        "gübre",
        "tohum",
        "toprak",
        "sulama",
        "sula",
        "verim",
        "rekolte",
        "sera",
        "hayvan",
        "bahçe",
        "fide",
        "yetiştir",
        "üretim",
        "üretir",
        "üretic",
        "üret",
        "mahsul",
        "zirai",
        "ilaçlama",
        "nadas",
        "köy"
      ],
      "weights": {
        "uretici": 10,
        "kamu": 1
      }
    },
    {
      "stems": [
        "stok",
        "depo",
        "lojistik",
        "nakliye",
        "taşı",
        "kargo",
        "dağıtım",
        "dağıt",
        "toptan",
        "tedarik",
        "sevkiyat",
        "ihracat",
        "ithalat",
        "pazar",
        "ticaret",
        "tüccar",
        "aracı",
        "kâr",
        "kar marj",
        "spekül",
        "fırsat",
        "elde tut",
        "satış",
        "sat",
        "envanter",
        "soğuk hava",
        "rafa",
        "yatırım"
      ],
      "weights": {
        "tedarikci": 10,
        "isletme": 2
      }
    },
    {
      "stems": [
        "menü",
        "menu",
        "porsiyon",
        "restoran",
        "lokanta",
        "kafe",
        "mutfak",
        "şef",
        "müşteri",
        "işletme",
        "dükkan",
        "dükkân",
        "tarif",
        "reçete",
        "maliyet",
        "gider",
        "personel",
        "çalışan",
        "fire",
        "israf",
        "ziyan",
        "kalite",
        "hizmet",
        "sipariş",
        "esnaf",
        "fiyat listesi",
        "zam yap"
      ],
      "weights": {
        "isletme": 10,
        "tedarikci": 1
      }
    },
    {
      "stems": [
        "kural",
        "yasa",
        "kanun",
        "düzenle",
        "denetim",
        "denetle",
        "devlet",
        "belediye",
        "bakanlık",
        "hükümet",
        "kamu",
        "toplum",
        "herkes",
        "ortak",
        "adalet",
        "adil",
        "eşit",
        "hakkı",
        "hakları",
        "politika",
        "teşvik",
        "sübvansiyon",
        "destekle",
        "yaptırım",
        "ceza",
        "zorunlu",
        "kota",
        "planlama",
        "kriz",
        "vatandaş",
        "sosyal",
        "dayanışma",
        "kamu yararı"
      ],
      "weights": {
        "kamu": 10
      }
    },
    {
      "stems": [
        "bütçe",
        "ucuz",
        "pahalı",
        "indirim",
        "alternatif",
        "market",
        "alışveriş",
        "ihtiyac",
        "ihtiyaç",
        "aile",
        "ailem",
        "evim",
        "cebim",
        "maaş",
        "harcama",
        "tasarruf",
        "idare et",
        "kısarım",
        "vazgeç",
        "muadil",
        "marka",
        "tercih eder",
        "satın al",
        "alırım",
        "almam",
        "fiyata bak",
        "geçim",
        "öğrenci"
      ],
      "weights": {
        "tuketici": 10
      }
    },
    {
      "stems": [
        "çevre",
        "doğa",
        "iklim",
        "sürdürülebil",
        "kuraklık",
        "yeraltı",
        "su kayna",
        "ekosistem",
        "karbon",
        "gelecek nesil",
        "toprağı koru",
        "kirlilik",
        "yeşil",
        "geri dönüş",
        "biyoçeşit"
      ],
      "weights": {
        "kamu": 4,
        "uretici": 4,
        "tuketici": 1
      }
    },
    {
      "stems": [
        "fiyat",
        "para",
        "ekonomi",
        "enflasyon",
        "zam",
        "maliyet",
        "kazanç",
        "zarar",
        "risk",
        "piyasa",
        "talep",
        "arz",
        "rekabet",
        "plan",
        "strateji",
        "önceden",
        "tedbir"
      ],
      "weights": {
        "tedarikci": 3,
        "isletme": 3,
        "tuketici": 1
      }
    },
    {
      "stems": [
        "ben ",
        "benim",
        "kendim",
        "kendi ",
        "şahsen",
        "bireysel",
        "özgür",
        "kimseye"
      ],
      "weights": {
        "tuketici": 3,
        "tedarikci": 1
      }
    },
    {
      "stems": [
        "biz ",
        "birlikte",
        "toplumsal",
        "insanlar",
        "komşu",
        "paylaş",
        "yardımlaş",
        "diğer",
        "başkaları",
        "vicdan",
        "etik"
      ],
      "weights": {
        "kamu": 4,
        "tuketici": 1
      }
    }
  ],
  "dims": [
    {
      "id": "kaynak",
      "name": "Kaynak kullanımı",
      "lexRow": 0
    },
    {
      "id": "ekonomik",
      "name": "Ekonomik tercih",
      "lexRow": 6
    },
    {
      "id": "cevre",
      "name": "Çevresel sorumluluk",
      "lexRow": 5
    },
    {
      "id": "bireysel",
      "name": "Bireysel öncelik",
      "lexRow": 7
    },
    {
      "id": "toplumsal",
      "name": "Toplumsal öncelik",
      "lexRow": 8
    }
  ]
};
// <<< KZ_CONFIG

/* ------------------------------------------------------------------
   Kural tabanlı aktör yerleştirme.
   Bu bir psikometrik ölçüm ya da yapay zekâ analizi değildir:
   iki sorunun seçenek ağırlıkları + açıklama metnindeki anahtar
   kelimelerin sabit ağırlıkları toplanır. Sunucu (supabase/schema.sql)
   aynı kuralları uygular; nihai atama her zaman sunucuda yapılır.
   ------------------------------------------------------------------ */

export const CAPACITY = CONFIG.capacity;
export const ACTORS = CONFIG.actors;
export const QUESTIONS = CONFIG.questions;
export const CHOICES = CONFIG.choices;
export const DIMS = CONFIG.dims;
export const IDS = ACTORS.map(a => a.id);
export const TOTAL_CAPACITY = CAPACITY * ACTORS.length;

/* Olumsuzluk ve çekince ifadeleri. Türkçe harflerde de doğru çalışması
   için kelime sonu \b yerine "ardından harf gelmiyor" kontrolü kullanılır. */
export const NEG_SOURCE = "(değil|asla|hiç|hiçbir|karşıyım|istemem|istemiyorum|sanmıyorum|düşünmüyorum|katılmıyorum|yapmam|etmem|almam|desteklemem|[a-zçğıöşü]{2,}m[ae]m(?![a-zçğıöşü])|[a-zçğıöşü]{2,}m[ae]z(d[ıi]m|s[ıi]n|l[ae]r)?(?![a-zçğıöşü])|[a-zçğıöşü]{2,}m[ıiuü]yor)";
export const HEDGE_SOURCE = "(^|[^a-zçğıöşü])(belki|emin değil|duruma göre|bilmiyorum|bağlı|tartışılır|bazen|ama|fakat|ancak|kararsız)(?![a-zçğıöşü])";
export const STEM_PREFIX = "(^|[^a-zçğıöşüâîû])";
const NEG = new RegExp(NEG_SOURCE);
const HEDGE = new RegExp(HEDGE_SOURCE);
const STEM_RE = CONFIG.lexicon.map(row => row.stems.map(stem =>
  new RegExp(STEM_PREFIX + stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")));

const UPPER = "ÇĞIİÖŞÜÂÎÛ", LOWER = "çğıiöşüâîû";
/** Türkçe kurallara göre küçük harf (sunucudaki kz_lower ile aynı) */
export function lower(s) {
  let out = "";
  for (const ch of String(s == null ? "" : s)) {
    const i = UPPER.indexOf(ch);
    out += i >= 0 ? LOWER[i] : ch.toLowerCase();
  }
  return out;
}
export function normName(s) {
  return lower(s).normalize("NFC").replace(/[^a-zçğıöşüâîû0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}
export function normClass(s) {
  return lower(s).normalize("NFC").replace(/[^a-zçğıöşü0-9]+/g, "");
}
export function niceName(s) {
  return String(s || "").replace(/\s+/g, " ").trim().split(" ").map(w => {
    if (!w) return w;
    const f = w.charAt(0), i = LOWER.indexOf(f);
    return (i >= 0 ? UPPER[i] : f.toUpperCase()) + w.slice(1);
  }).join(" ");
}
export function zero() { const o = {}; IDS.forEach(k => { o[k] = 0; }); return o; }
export function actor(id) { return ACTORS.find(a => a.id === id) || null; }

export function analyzeText(text) {
  const t = " " + lower(text).replace(/\s+/g, " ") + " ";
  const out = { actor: zero(), dims: {}, hits: [], words: 0, hedge: false };
  DIMS.forEach(d => { out.dims[d.id] = 0; });
  if (!t.trim()) return out;
  out.words = t.trim().split(" ").length;
  out.hedge = HEDGE.test(t);
  t.split(/[.!?;\n]+/).forEach(s => {
    if (!s.trim()) return;
    const mult = NEG.test(s) ? 0.35 : 1;
    const padded = " " + s + " ";
    CONFIG.lexicon.forEach((row, li) => {
      row.stems.forEach((stem, si) => {
        const m = padded.match(STEM_RE[li][si]);
        if (!m) return;
        const n = Math.min(m.length, 3);
        Object.keys(row.weights).forEach(k => { out.actor[k] += row.weights[k] * n * mult; });
        DIMS.forEach(d => { if (d.lexRow === li) out.dims[d.id] += n * mult; });
        const h = stem.trim();
        if (!out.hits.includes(h)) out.hits.push(h);
      });
    });
  });
  return out;
}

const r1 = x => Math.round(x * 10) / 10;

/** answers: [{choice:'evet'|'kararsiz'|'hayir'|null, text:string}, ...] */
export function score(answers) {
  const choice = zero(), textRaw = zero(), dims = {}, hits = [];
  let hedges = 0, words = 0;
  DIMS.forEach(d => { dims[d.id] = 0; });
  QUESTIONS.forEach((q, i) => {
    const a = answers[i] || {};
    if (a.choice && q.weights[a.choice]) IDS.forEach(k => { choice[k] += q.weights[a.choice][k]; });
    const an = analyzeText(a.text);
    IDS.forEach(k => { textRaw[k] += an.actor[k]; });
    DIMS.forEach(d => { dims[d.id] += an.dims[d.id]; });
    an.hits.forEach(h => { if (!hits.includes(h)) hits.push(h); });
    if (an.hedge) hedges++;
    words += an.words;
  });
  let maxRaw = 0;
  IDS.forEach(k => { maxRaw = Math.max(maxRaw, textRaw[k]); });
  const intensity = 1 - Math.exp(-maxRaw / 22);
  const text = zero();
  IDS.forEach(k => { text[k] = maxRaw > 0 ? 40 * intensity * Math.max(0, textRaw[k]) / maxRaw : 0; });
  if (hedges) { text.isletme += 3 * hedges; text.tuketici += 2 * hedges; }
  const scores = {};
  IDS.forEach(k => { scores[k] = Math.max(0, Math.min(100, Math.round((choice[k] + text[k]) * 100 / 110))); });
  const ch = answers.map(a => a && a.choice);
  let decision = "Dengeli";
  if (ch.includes("kararsiz") || hedges) decision = "Temkinli / koşullara bağlı";
  if (ch[0] === "evet") decision = "Planlı / önleyici";
  if (ch[0] === "hayir" && ch[1] === "evet") decision = "İlkeli / ortak yarar odaklı";
  const textPart = {}, dimsR = {};
  IDS.forEach(k => { textPart[k] = r1(text[k]); });
  DIMS.forEach(d => { dimsR[d.id] = r1(dims[d.id]); });
  return { scores, choicePart: choice, textPart, dims: dimsR, hits: hits.slice(0, 20), words, decision };
}

/** Sıralama: puan ↓, metin katkısı ↓, boş kontenjan ↓, sabit aktör sırası */
export function rank(result, counts = {}) {
  return IDS.slice().sort((a, b) => {
    let d = result.scores[b] - result.scores[a];
    if (d) return d;
    d = (result.textPart[b] || 0) - (result.textPart[a] || 0);
    if (Math.abs(d) > 0.05) return d;
    d = (CAPACITY - (counts[b] || 0)) - (CAPACITY - (counts[a] || 0));
    if (d) return d;
    return IDS.indexOf(a) - IDS.indexOf(b);
  });
}

/** Kontenjan algoritması: en uygun aktör doluysa bir sonraki en uygun aktör */
export function assign(result, counts) {
  const order = rank(result, counts);
  const first = order[0];
  for (let i = 0; i < order.length; i++) {
    const id = order[i];
    if ((counts[id] || 0) < CAPACITY) {
      if (i === 0) {
        return { first, assigned: id, order, type: "davranissal",
          reason: "Kurallara göre en yüksek uygunluk puanı " + actor(id).name + " (" + result.scores[id] + "/100). Kontenjan uygun olduğu için doğrudan atandı." };
      }
      const skipped = order.slice(0, i).map(s => actor(s).name + " (" + result.scores[s] + ")").join(", ");
      return { first, assigned: id, order, type: "kontenjan",
        reason: "İlk tercih " + actor(first).name + " (" + result.scores[first] + "/100) idi. Dolu kontenjan nedeniyle atlanan: " + skipped + ". Boş kontenjanı olan en uygun aktör " + actor(id).name + " (" + result.scores[id] + "/100) atandı." };
    }
  }
  return null;
}

/** Sunucuyla aynı kurallarla giriş doğrulaması (kullanıcıya erken geri bildirim için) */
export function validateAnswers(answers) {
  if (!Array.isArray(answers) || answers.length !== QUESTIONS.length) return "Bütün soruları yanıtlayın.";
  for (let i = 0; i < answers.length; i++) {
    const a = answers[i] || {};
    if (a.choice != null && !CHOICES.some(c => c.id === a.choice)) return "Geçersiz seçenek.";
    if (!a.choice && !String(a.text || "").trim()) return "Soru " + (i + 1) + " için bir seçenek işaretleyin ya da düşüncenizi yazın.";
    if (String(a.text || "").length > MAX_TEXT) return "Soru " + (i + 1) + " açıklaması çok uzun (en fazla " + MAX_TEXT.toLocaleString("tr-TR") + " karakter).";
  }
  return null;
}
export const MAX_TEXT = 20000;
export function validatePerson(name, cls) {
  const n = normName(name);
  if (n.split(" ").filter(Boolean).length < 2) return "Lütfen adınızı ve soyadınızı birlikte yazın.";
  if (String(name).trim().length > 80) return "Ad soyad en fazla 80 karakter olabilir.";
  if (!normClass(cls)) return "Lütfen sınıf bilginizi yazın.";
  if (String(cls).trim().length > 30) return "Sınıf bilgisi en fazla 30 karakter olabilir.";
  return null;
}
