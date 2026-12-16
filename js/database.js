// Supabase bağlantısı ve hata çevirisi.
// Bütün kritik denetimler (puanlama, kontenjan, yetki) veritabanında yapılır;
// bu dosya yalnızca çağrıları yapar ve hataları anlaşılır Türkçe mesajlara çevirir.

const cfg = window.KZ_CONFIG || {};
export const configured = /^https:\/\/[a-z0-9.-]+$/i.test(String(cfg.supabaseUrl || "").replace(/\/+$/, "")) && String(cfg.supabaseAnonKey || "").length > 20;
export const SUPABASE_URL = String(cfg.supabaseUrl || "").replace(/\/+$/, "");

/** Supabase kütüphanesi (CDN) yüklenemediyse true */
export const libraryMissing = !(window.supabase && typeof window.supabase.createClient === "function");

/** Davet ya da şifre sıfırlama bağlantısıyla mı gelindi? (Supabase adres satırını işleyip temizlemeden önce okunur) */
export const authLinkType = (/[#&?]type=(invite|recovery)(?:&|$)/.exec(location.hash + "&" + location.search) || [])[1] || null;

export const supabase = configured && !libraryMissing
  ? window.supabase.createClient(SUPABASE_URL, cfg.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: "kz-admin-auth" }
    })
  : null;

const MESSAGES = {
  KZ_FULL: "Bütün kontenjanlar doldu; yeni kayıt alınamıyor.",
  KZ_DUPLICATE: "Bu ad ve sınıfla daha önce kayıt yapılmış. Aynı kişi ikinci kez kaydedilemez.",
  KZ_CLOSED: "Kayıtlar şu anda kapalı.",
  KZ_CODE: "Kayıt kodu hatalı. Kodu simülasyon yöneticisinden alabilirsiniz.",
  KZ_FORBIDDEN: "Bu işlem için yönetici yetkisi gerekiyor.",
  KZ_NOT_FOUND: "Kayıt bulunamadı; başka bir yönetici silmiş olabilir.",
  KZ_CAPACITY: "Seçilen aktörün kontenjanı dolu (6/6)."
};

export class AppError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** Supabase / ağ hatasını AppError'a çevirir */
export function toAppError(err) {
  if (err instanceof AppError) return err;
  const raw = String((err && (err.message || err.error_description || err.msg)) || err || "");
  const m = /^(KZ_[A-Z_]+)(?::(.*))?$/s.exec(raw.trim());
  if (m) return new AppError(m[1], m[2] ? m[2].trim() : (MESSAGES[m[1]] || "İşlem tamamlanamadı."));
  if (/Failed to fetch|NetworkError|Load failed|network|timeout|TIMEOUT/i.test(raw) || (err && err.name === "AbortError"))
    return new AppError("NETWORK", "Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edip yeniden deneyin.");
  if (/JWT|session|token/i.test(raw)) return new AppError("AUTH", "Oturumunuzun süresi doldu. Lütfen yeniden giriş yapın.");
  if (/Invalid login credentials/i.test(raw)) return new AppError("LOGIN", "E-posta adresi ya da şifre hatalı.");
  if (/Email not confirmed/i.test(raw)) return new AppError("LOGIN", "Bu hesabın e-posta adresi doğrulanmamış.");
  if (/permission denied|row-level security|not allowed/i.test(raw)) return new AppError("KZ_FORBIDDEN", MESSAGES.KZ_FORBIDDEN);
  if (/exceeded the maximum allowed size|Payload too large|413/i.test(raw)) return new AppError("FILE", "Dosya 2 MB sınırını aşıyor.");
  if (/mime type|invalid_mime_type/i.test(raw)) return new AppError("FILE", "Yalnızca PNG, JPEG veya WEBP yüklenebilir.");
  return new AppError("UNKNOWN", "Beklenmeyen bir hata oluştu. Lütfen yeniden deneyin.");
}

function withTimeout(promise, ms = 20000) {
  let t;
  return Promise.race([promise, new Promise((_, rej) => { t = setTimeout(() => rej(new AppError("NETWORK", "Sunucu yanıt vermedi. Lütfen yeniden deneyin.")), ms); })])
    .finally(() => clearTimeout(t));
}

export const LIBRARY_MESSAGE = "Veritabanı kütüphanesi yüklenemedi. İnternet bağlantınızı kontrol edip sayfayı yenileyin; okul/kurum ağı cdn.jsdelivr.net adresini engelliyor olabilir.";
function need() {
  if (!configured) throw new AppError("CONFIG", "Uygulama henüz yapılandırılmadı (js/config.js).");
  if (!supabase) throw new AppError("NETWORK", LIBRARY_MESSAGE);
}

export async function rpc(name, args = {}) {
  need();
  try {
    const { data, error } = await withTimeout(supabase.rpc(name, args));
    if (error) throw error;
    return data;
  } catch (e) { throw toAppError(e); }
}

export async function select(table, build = q => q) {
  need();
  try {
    const { data, error } = await withTimeout(build(supabase.from(table).select("*")));
    if (error) throw error;
    return data || [];
  } catch (e) { throw toAppError(e); }
}

/* ---------- Logolar ---------- */
export const LOGO_SLOTS = [
  { key: "club", name: "Gastronomi Kulübü logosu", use: "Sayfa üst alanında" },
  { key: "project", name: "Kırılgan Zincir proje logosu", use: "Sayfa üst alanında" },
  { key: "joint", name: "Paydaş logo şeridi (GSB, ÜNİDES, Munzur Üniversitesi, Gastronomi Kulübü)", use: "Sayfa alt bilgisinde" }
];
export const LOGO_VARIANTS = [
  { key: "light", name: "Açık zemin (renkli)" },
  { key: "dark", name: "Koyu zemin (beyaz)" }
];
/** Depoya yüklenmiş bir logo yoksa projeyle birlikte gelen Canva dışa aktarımları kullanılır */
export const DEFAULT_LOGOS = {
  club_light: "assets/logos/club-light.png",
  club_dark: "assets/logos/club-dark.png",
  project_light: "assets/logos/project-light.png",
  project_dark: "assets/logos/project-dark.png",
  joint_light: "assets/logos/joint-light.png"
};
export function logoUrl(logos, slot) {
  const path = logos && logos[slot];
  if (path && /^logos\/[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+$/.test(path) && SUPABASE_URL)
    return `${SUPABASE_URL}/storage/v1/object/public/${path}`;
  return DEFAULT_LOGOS[slot] || null;
}
export function applyLogos(logos, map) {
  for (const [slot, img] of Object.entries(map)) {
    if (!img) continue;
    const url = logoUrl(logos, slot);
    if (url) { if (img.getAttribute("src") !== url) { img.hidden = false; img.src = url; } }
    else img.hidden = true;
  }
  syncBrandSeparators();
}
/** Logo dosyası bulunamazsa kırık görsel yerine alanı gizler */
export function guardLogos() {
  document.querySelectorAll("img[data-logo]").forEach(img => {
    img.addEventListener("error", () => { img.hidden = true; syncBrandSeparators(); });
    img.addEventListener("load", () => { img.hidden = false; syncBrandSeparators(); });
    if (img.complete && img.naturalWidth === 0 && img.getAttribute("src")) img.hidden = true;
  });
  syncBrandSeparators();
}
function syncBrandSeparators() {
  document.querySelectorAll(".brand").forEach(b => {
    const shown = [...b.querySelectorAll("img")].filter(i => !i.hidden).length;
    b.querySelectorAll(".sep").forEach(s => { s.hidden = shown < 2; });
  });
}
