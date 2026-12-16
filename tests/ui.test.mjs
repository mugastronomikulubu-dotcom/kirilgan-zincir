// Arayüz testleri: gerçek HTML + gerçek JS modülleri (esbuild ile paketlenir) + gerçek veritabanı.
import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import * as XLSXnode from "xlsx";
import { pool, check, summary } from "./helpers.mjs";
import { makeFakeSupabase } from "./fake-supabase.mjs";

const root = new URL("..", import.meta.url).pathname;
const p = pool(30);
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch { /* henüz değil */ } await sleep(20); } return false; }

const bundle = async entry => (await build({ entryPoints: [root + entry], bundle: true, format: "iife", write: false, platform: "browser", target: "es2020" })).outputFiles[0].text;
const appJs = await bundle("js/app.js"), adminJs = await bundle("js/admin.js");
const xlsxJs = readFileSync(root + "node_modules/xlsx/dist/xlsx.full.min.js", "utf8");

const ADMIN = { id: "11111111-1111-4111-8111-111111111111", email: "yonetici@example.org", password: "dogru-sifre-123" };
const USER = { id: "22222222-2222-4222-8222-222222222222", email: "kullanici@example.org", password: "baska-sifre-123" };
await p.query("delete from public.participants; delete from public.audit_log; delete from public.admins; delete from auth.users; delete from storage.objects; select setval('public.kz_reg_seq', 1, false)");
await p.query("update public.app_settings set registration_open = true, access_code_hash = null, logos = '{}'");
await p.query("insert into auth.users (id, email) values ($1,$2), ($3,$4)", [ADMIN.id, ADMIN.email, USER.id, USER.email]);
await p.query("insert into public.admins (user_id) values ($1)", [ADMIN.id]);

let offline = false;
const downloads = [];
function open(page, { config = true, storage = {}, nolib = false, hash = "", session = null, resets } = {}) {
  const html = readFileSync(root + page, "utf8").replace(/<script[\s\S]*?<\/script>/g, "");
  const dom = new JSDOM(html, { url: "https://ornek.github.io/kirilgan-zincir/" + page + hash, runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
  w.scrollTo = () => {};
  w.KZ_CONFIG = config ? { supabaseUrl: "https://ornekproje.supabase.co", supabaseAnonKey: "ornek-anon-anahtar-0123456789abcdef" } : { supabaseUrl: "", supabaseAnonKey: "" };
  if (!nolib) w.supabase = makeFakeSupabase(p, [ADMIN, USER], { offline: () => offline, session, resets });
  w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  w.URL.createObjectURL = b => { downloads.push(b); return "blob:test"; };
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () {};
  w.createImageBitmap = async () => ({ width: 200, height: 80 });
  if (page === "admin.html") w.eval(xlsxJs);
  w.eval(page === "admin.html" ? adminJs : appJs);
  return w;
}
const $ = (w, s) => w.document.querySelector(s);
const vis = (w, s) => { const e = $(w, s); return !!e && !e.hidden; };
const txt = (w, s) => ($(w, s)?.textContent || "").trim();
function type(w, s, v) { const e = $(w, s); e.value = v; e.dispatchEvent(new w.Event("input", { bubbles: true })); }
function submit(w, s) { $(w, s).dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true })); }
function choose(w, q, c) { const r = $(w, `input[name="q${q}"][value="${c}"]`); r.checked = true; r.dispatchEvent(new w.Event("change", { bubbles: true })); }
async function answerDialog(w, ok, text) {
  await waitFor(() => $(w, "dialog[open]"));
  const d = $(w, "dialog[open]");
  if (text != null) { const i = d.querySelector("input"); i.value = text; i.dispatchEvent(new w.Event("input")); }
  d.returnValue = ok ? "ok" : "cancel"; d.removeAttribute("open"); d.dispatchEvent(new w.Event("close"));
}
async function register(w, name, cls, a1, a2, t1 = "", t2 = "", code) {
  await waitFor(() => vis(w, "#step1"));
  type(w, "#f-name", name); type(w, "#f-class", cls); if (code != null) type(w, "#f-code", code);
  submit(w, "#step1");
  if (!vis(w, "#step2")) return { stage: 1, err: txt(w, "#f-name-err") || txt(w, "#f-class-err") || txt(w, "#f-code-hint") };
  if (a1) choose(w, 0, a1); if (a2) choose(w, 1, a2);
  if (t1) type(w, "#q0-x", t1); if (t2) type(w, "#q1-x", t2);
  submit(w, "#step2");
  await waitFor(() => !$(w, "#submit").disabled && ($(w, "#submit").textContent === "Kaydı tamamla"));
  await sleep(30);
  if (vis(w, "#step3")) return { ok: true, actor: txt(w, "#r-actor"), reg: txt(w, "#r-reg") };
  return { stage: vis(w, "#step1") ? 1 : 2, err: txt(w, "#notice") || txt(w, "#f-name-err") || txt(w, "#f-code-hint") };
}

/* ================= Katılımcı ekranı ================= */
let w = open("index.html", { nolib: true });
await waitFor(() => vis(w, "#notice"));
check("Veritabanı kütüphanesi (CDN) yüklenemezse açık hata + yeniden dene", /kütüphanesi yüklenemedi/.test(txt(w, "#notice")) && !!$(w, "#notice button") && !vis(w, "#step1"));
w = open("index.html", { config: false });
await waitFor(() => vis(w, "#notice"));
check("Yapılandırılmamışsa açık bir uyarı gösterilir", /yapılandırılmadı/.test(txt(w, "#notice")));

w = open("index.html");
check("Kayıt formu açılıyor ve kalan yer görünüyor", await waitFor(() => vis(w, "#step1")) && /25 \/ 25/.test(txt(w, "#remaining")), txt(w, "#remaining"));
$(w, "#logo-club").dispatchEvent(new w.Event("error"));
check("Logo dosyası yoksa kırık görsel yerine alan gizlenir", $(w, "#logo-club").hidden === true && $(w, ".brand .sep").hidden === true);
$(w, "#logo-club").hidden = false; $(w, ".brand .sep").hidden = false;
check("Alt bilgide ÜNİDES destek ifadesi var", /T\.C\. Gençlik ve Spor Bakanlığı ÜNİDES “Çevre ve İklim” Özel Çağrı Döneminde kabul görmüştür ve desteklenmektedir\./.test(txt(w, ".footer .support")));
check("Logolar sayfa üstünde (kulüp + proje) ve altta (ortak)", $(w, "#logo-club").getAttribute("src").endsWith("club-light.png") && $(w, "#logo-project").getAttribute("src").endsWith("project-light.png") && !$(w, "#logo-joint").hidden);
type(w, "#f-name", "Elif"); type(w, "#f-class", "11-B"); submit(w, "#step1");
check("Tek kelimelik ad: alanın altında açık hata", !vis(w, "#step2") && /soyadınızı/.test(txt(w, "#f-name-err")) && $(w, "#f-name").getAttribute("aria-invalid") === "true");
type(w, "#f-name", "Elif Yılmaz"); type(w, "#f-class", " - "); submit(w, "#step1");
check("Boş sınıf: alanın altında açık hata", !vis(w, "#step2") && /sınıf/.test(txt(w, "#f-class-err")));
type(w, "#f-class", "11-B"); submit(w, "#step1");
check("Geçerli bilgilerle soru adımına geçiliyor", vis(w, "#step2") && $(w, "#steps li[data-step='2']").getAttribute("aria-current") === "step");
submit(w, "#step2");
check("Boş cevaplarla gönderim engelleniyor", /Soru 1/.test(txt(w, "#notice")) && vis(w, "#step2"));
choose(w, 0, "hayir"); choose(w, 1, "evet"); submit(w, "#step2");
await waitFor(() => vis(w, "#step3"));
check("Yeni katılımcı kaydı → Kamu, kayıt no 001", txt(w, "#r-actor") === "Kamu" && txt(w, "#r-reg") === "001", txt(w, "#r-actor"));
const saved = w.localStorage.getItem("kz-kayit");
check("Makbuz bu cihazda saklandı (kişisel veri sunucuda, makbuz yalnızca rastgele kimlik)", !!saved && JSON.parse(saved).receipt.length === 36);

let w2 = open("index.html", { storage: { "kz-kayit": saved } });
check("Sayfa yenilendiğinde sonuç korunuyor", await waitFor(() => vis(w2, "#step3")) && txt(w2, "#r-actor") === "Kamu");

const other = open("index.html");
const dup = await register(other, "  ELİF  yılmaz", "11 b", "evet", "evet");
check("Aynı kişinin başka cihazdan tekrar kaydı engellenir", dup.stage === 1 && /daha önce/.test(dup.err), dup.err);

const longText = "Tarlada verim için sulama ve gübre şart, toprak ve hasat önemli. ".repeat(320).slice(0, 20000);
const rl = await register(open("index.html"), "Can Demir", "10-A", "kararsiz", null, longText, "Bilmiyorum, duruma göre.");
check("Uzun açıklama (20.000 karakter) + Kararsızım + yalnızca metinli soru", rl.ok && rl.actor === "Üretici", rl);

// Bağlantı kesintisi
const wn = open("index.html");
await waitFor(() => vis(wn, "#step1"));
offline = true;
const rn = await register(wn, "Deniz Kaya", "9-C", "evet", "kararsiz", "Stok yaparım");
check("Bağlantı kesilince açık hata + yeniden dene düğmesi; yanıtlar korunur", rn.stage === 2 && /ulaşılamadı/.test(rn.err) && $(wn, "#q0-x").value === "Stok yaparım" && !!$(wn, "#notice button"));
offline = false;
$(wn, "#notice button").click();
check("Bağlantı gelince 'Yeniden dene' kaydı tamamlar", await waitFor(() => vis(wn, "#step3")) && txt(wn, "#r-actor") === "Tedarikçi", txt(wn, "#r-actor"));
offline = true;
const woff = open("index.html");
check("Sistem hiç açılamazsa açık hata gösterilir", await waitFor(() => vis(woff, "#notice")) && /ulaşılamadı/.test(txt(woff, "#notice")));
offline = false;

// CSV formül enjeksiyonu denemesi
await register(open("index.html"), "Formül Deneme", "12-F", "evet", "hayir", "=HYPERLINK(\"http://kotu.example\",\"tıkla\")", "+1+2");

/* ================= Yönetici paneli ================= */
let a = open("admin.html");
check("Giriş yapılmamışsa giriş ekranı", await waitFor(() => vis(a, "#view-login")) && !vis(a, "#view-app"));
type(a, "#l-email", ADMIN.email); type(a, "#l-pass", "yanlis"); submit(a, "#login-form");
check("Yanlış şifre açık hata verir", await waitFor(() => vis(a, "#login-err")) && /hatalı/.test(txt(a, "#login-err")));
type(a, "#l-email", USER.email); type(a, "#l-pass", USER.password); submit(a, "#login-form");
check("Yönetici olmayan hesap paneli göremez (sunucu is_admin() = false)", await waitFor(() => vis(a, "#view-denied")) && !vis(a, "#view-app"));
$(a, "#denied-logout").click();
await waitFor(() => vis(a, "#view-login"));
type(a, "#l-email", ADMIN.email); type(a, "#l-pass", ADMIN.password); submit(a, "#login-form");
check("Yönetici girişi panel açar", await waitFor(() => vis(a, "#view-app") && txt(a, "#k-total") === "4 / 25"), txt(a, "#k-total"));
check("Genel bakış: kalan kapasite ve dağılım", txt(a, "#k-free") === "21" && a.document.querySelectorAll("#dist li").length === 5);
$(a, "#tab-liste").click();
check("Katılımcı listesi 4 kayıt", a.document.querySelectorAll("#rows tr").length === 4);
type(a, "#q", "elif");
check("Arama (Türkçe harfe duyarsız)", a.document.querySelectorAll("#rows tr").length === 1);
type(a, "#q", ""); $(a, "#f-actor").value = "uretici"; $(a, "#f-actor").dispatchEvent(new a.Event("input"));
check("Aktöre göre filtre", a.document.querySelectorAll("#rows tr").length === 1);
$(a, "#f-actor").value = ""; $(a, "#f-actor").dispatchEvent(new a.Event("input"));

// Ayrıntı ve düzenleme
const rowCan = [...a.document.querySelectorAll("#rows tr")].find(r => /Can Demir/.test(r.textContent));
rowCan.click();
check("Ayrıntı paneli: yanıtlar, puanlar, gerekçe, geçmiş", await waitFor(() => $(a, ".drawer")) && /Uygunluk puanları/.test(txt(a, ".drawer")) && /Kayıt oluşturuldu/.test(txt(a, ".drawer")));
[...a.document.querySelectorAll(".drawer .actions button")].find(b => b.textContent === "Düzenle").click();
await waitFor(() => $(a, "#e-name"));
$(a, "#e-c0").value = "evet"; $(a, "#e-t0").value = "Depoda stok tutarım, lojistik ve dağıtım önemli";
submit(a, ".drawer form");
await waitFor(async () => (await p.query("select first_choice from public.participants where full_name='Can Demir'")).rows[0].first_choice === "tedarikci");
const canRow = (await p.query("select assigned, first_choice, assignment_type, reason from public.participants where full_name='Can Demir'")).rows[0];
check("Düzenleme: puan ve ilk tercih yenilendi, atama korundu, gerekçe güncellendi", canRow.assigned === "uretici" && canRow.first_choice === "tedarikci" && canRow.assignment_type === "manuel" && /korudu/.test(canRow.reason), canRow.reason);

// Manuel aktör değişikliği
await waitFor(() => /korudu/.test(txt(a, ".drawer")));
[...a.document.querySelectorAll(".drawer .actions button")].find(b => b.textContent === "Aktörü değiştir").click();
await waitFor(() => $(a, "input[name=mv]"));
$(a, "input[name=mv][value=tuketici]").checked = true;
submit(a, ".drawer form");
await answerDialog(a, true);
await waitFor(async () => (await p.query("select assigned from public.participants where full_name='Can Demir'")).rows[0].assigned === "tuketici");
check("Manuel aktör değişikliği onaydan sonra uygulandı", (await p.query("select assigned, assignment_type from public.participants where full_name='Can Demir'")).rows[0].assignment_type === "manuel");
await waitFor(() => /Tüketici/.test(txt(a, ".drawer")));

// Silme (kayıt no onayı)
const delId = (await p.query("select reg_no from public.participants where full_name='Formül Deneme'")).rows[0];
// önce CSV/Excel
$(a, ".drawer header button").click();
downloads.length = 0;
$(a, "#exp-csv").click();
await waitFor(() => downloads.length === 1);
const csvBytes = new Uint8Array(await readBlob(a, downloads[0], "buf"));
const csv = new TextDecoder("utf-8", { ignoreBOM: true }).decode(csvBytes);
check("CSV: UTF-8 BOM, Türkçe başlıklar, 4 kayıt", csv.startsWith("﻿Kayıt No;Ad Soyad;Sınıf") && csv.split("\r\n").length === 5);
check("CSV: formül enjeksiyonu etkisizleştirildi", csv.includes("'=HYPERLINK") && csv.includes(";'+1+2;") && !/;=HYPERLINK/.test(csv));
$(a, "#exp-xlsx").click();
await waitFor(() => downloads.length === 2);
const wb = XLSXnode.read(new Uint8Array(await readBlob(a, downloads[1], "buf")), { type: "array" });
const sheet = XLSXnode.utils.sheet_to_json(wb.Sheets["Katılımcılar"], { header: 1 });
check("Excel: 3 sayfa (Katılımcılar, Dağılım, İşlem Geçmişi) ve 4 kayıt", wb.SheetNames.join() === "Katılımcılar,Dağılım,İşlem Geçmişi" && sheet.length === 5, wb.SheetNames);
check("Excel: hücrelerde formül yok", !Object.values(wb.Sheets["Katılımcılar"]).some(c => c && c.f));

[...a.document.querySelectorAll("#rows tr")].find(r => /Formül Deneme/.test(r.textContent)).click();
await waitFor(() => $(a, ".drawer"));
[...a.document.querySelectorAll(".drawer .actions button")].find(b => b.textContent === "Sil").click();
await waitFor(() => $(a, "dialog[open]"));
const okBtn = $(a, "dialog[open] button[value=ok]");
check("Silme onayı, kayıt numarası yazılmadan etkinleşmez", okBtn.disabled === true);
await answerDialog(a, true, String(delId.reg_no));
check("Kayıt silindi", await waitFor(async () => (await p.query("select count(*)::int n from public.participants")).rows[0].n === 3));

// Ayarlar
$(a, "#tab-ayarlar").click();
$(a, "#s-open").checked = false; $(a, "#s-open").dispatchEvent(new a.Event("change"));
await answerDialog(a, true);
await waitFor(async () => (await p.query("select registration_open from public.app_settings")).rows[0].registration_open === false);
const wc = open("index.html");
check("Kayıt kapatılınca katılımcı sayfası kayıt almaz", await waitFor(() => vis(wc, "#notice")) && /kapalı/.test(txt(wc, "#notice")) && !vis(wc, "#step1"));
$(a, "#s-open").checked = true; $(a, "#s-open").dispatchEvent(new a.Event("change"));
await waitFor(async () => (await p.query("select registration_open from public.app_settings")).rows[0].registration_open === true);
type(a, "#s-code", "Zincir-2026"); submit(a, "#s-code-form");
await waitFor(async () => (await p.query("select access_code_hash from public.app_settings")).rows[0].access_code_hash !== null);
const wcode = open("index.html");
await waitFor(() => vis(wcode, "#step1"));
check("Kayıt kodu tanımlıysa kod alanı görünür", vis(wcode, "#code-field"));
const bad = await register(wcode, "Kod Deneme", "9-A", "evet", "evet", "", "", "yanlis-kod");
check("Yanlış kodla kayıt reddedilir", bad.stage === 1 && /hatalı/.test(bad.err), bad.err);
const good = await register(wcode, "Kod Deneme", "9-A", "evet", "evet", "", "", "Zincir-2026");
check("Doğru kodla kayıt yapılır", good.ok, good);

// Logo yükleme
await load(a);
const fileInput = () => [...a.document.querySelectorAll("#logo-slots input[type=file]")][0];   // club_light
const png = new a.File([new Uint8Array(1200)], "logo.png", { type: "image/png" });
Object.defineProperty(fileInput(), "files", { value: [png] }); fileInput().dispatchEvent(new a.Event("change"));
check("Logo yükleme: depoya yazıldı ve ayara kaydedildi", await waitFor(async () => /^logos\/club_light\//.test((await p.query("select logos->>'club_light' l from public.app_settings")).rows[0].l || "")));
check("Logo yükleme: başarı bildirimi", await waitFor(() => /güncellendi/.test(txt(a, "#logo-slots"))));
const svg = new a.File(["<svg/>"], "x.svg", { type: "image/svg+xml" });
Object.defineProperty(fileInput(), "files", { value: [svg] }); fileInput().dispatchEvent(new a.Event("change"));
check("Logo yükleme: SVG/başka tür reddedilir", await waitFor(() => /Yalnızca PNG/.test(txt(a, "#logo-slots"))));
const big = new a.File([new Uint8Array(2 * 1024 * 1024 + 1)], "b.png", { type: "image/png" });
Object.defineProperty(fileInput(), "files", { value: [big] }); fileInput().dispatchEvent(new a.Event("change"));
check("Logo yükleme: 2 MB sınırı", await waitFor(() => /en fazla 2 MB/.test(txt(a, "#logo-slots"))));
const wl = open("index.html");
check("Yüklenen logo katılımcı sayfasında kullanılıyor", await waitFor(() => /supabase\.co\/storage\/v1\/object\/public\/logos\/club_light\//.test($(wl, "#logo-club").getAttribute("src"))));

// İşlem geçmişi ve sıfırlama
$(a, "#tab-gecmis").click();
await load(a);
check("İşlem geçmişi yönetici işlemlerini gösteriyor", /Manuel aktör değişikliği/.test(txt(a, "#log")) && /Silme/.test(txt(a, "#log")) && /yonetici@example\.org/.test(txt(a, "#log")));
$(a, "#tab-ayarlar").click();
$(a, "#s-reset").click();
await answerDialog(a, true, "SIFIRLA");
check("Tüm kayıtları sil (SIFIRLA onayıyla)", await waitFor(async () => (await p.query("select count(*)::int n from public.participants")).rows[0].n === 0));
$(a, "#logout").click();
check("Çıkış yapınca panel kapanır", await waitFor(() => vis(a, "#view-login") && !vis(a, "#view-app")));

// Davet / şifre sıfırlama bağlantısıyla gelen yönetici şifresini belirler
const inv = open("admin.html", { hash: "#access_token=x&refresh_token=y&type=invite", session: { user: { id: ADMIN.id, email: ADMIN.email }, access_token: "test" } });
check("Davet bağlantısıyla gelince 'Şifrenizi belirleyin' ekranı açılır", await waitFor(() => vis(inv, "#view-setpass")) && !vis(inv, "#view-app"));
type(inv, "#sp-pass", "yeni-sifre-2026"); type(inv, "#sp-pass2", "baska-sifre-2026"); submit(inv, "#setpass-form");
check("Şifre belirleme: iki şifre farklıysa açık hata", /aynı değil/.test(txt(inv, "#setpass-err")) && vis(inv, "#view-setpass"));
type(inv, "#sp-pass", "kisa"); type(inv, "#sp-pass2", "kisa"); submit(inv, "#setpass-form");
check("Şifre belirleme: 8 karakterden kısa şifre reddedilir", /en az 8/.test(txt(inv, "#setpass-err")));
type(inv, "#sp-pass", "yeni-sifre-2026"); type(inv, "#sp-pass2", "yeni-sifre-2026"); submit(inv, "#setpass-form");
check("Şifre kaydedilince panel açılır ve yeni şifre geçerli olur", await waitFor(() => vis(inv, "#view-app")) && ADMIN.password === "yeni-sifre-2026");
const rec = open("admin.html", { hash: "#access_token=x&type=recovery", session: { user: { id: USER.id, email: USER.email }, access_token: "test" } });
check("Şifre sıfırlama bağlantısında da şifre ekranı açılır (panel atlanmaz)", await waitFor(() => vis(rec, "#view-setpass")) && !vis(rec, "#view-denied"));
const resets = [];
const fg = open("admin.html", { resets });
await waitFor(() => vis(fg, "#view-login"));
$(fg, "#forgot-btn").click();
check("Şifremi unuttum: e-posta yazılmadan uyarı verir", /e-posta adresinizi/.test(txt(fg, "#forgot-msg")) && resets.length === 0);
type(fg, "#l-email", ADMIN.email); $(fg, "#forgot-btn").click();
check("Şifremi unuttum: sıfırlama e-postası istenir, bağlantı yönetici sayfasına döner", await waitFor(() => resets.length === 1 && /gönderildi/.test(txt(fg, "#forgot-msg"))) && resets[0].email === ADMIN.email && resets[0].redirectTo === "https://ornek.github.io/kirilgan-zincir/admin.html");

async function load(win) { await sleep(150); }
function readBlob(win, b, kind) { return new Promise((ok, no) => { const r = new win.FileReader(); r.onload = () => ok(r.result); r.onerror = no; kind === "text" ? r.readAsText(b) : r.readAsArrayBuffer(b); }); }
await p.query("update public.app_settings set access_code_hash = null, logos = '{}'");
await p.end();
const s = summary();
process.exit(s.fail ? 1 : 0);
