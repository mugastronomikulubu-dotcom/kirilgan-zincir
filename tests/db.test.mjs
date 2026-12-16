// Veritabanı katmanı: kayıt, kontenjan, eşzamanlılık, yetki (RLS) ve yönetici işlemleri.
// Yerel PostgreSQL + tests/supabase-stub.sql üzerinde çalışır.
import { pool, check, summary, as, errCode } from "./helpers.mjs";

const p = pool(60);
const ADMIN = "11111111-1111-4111-8111-111111111111";
const USER = "22222222-2222-4222-8222-222222222222";
await p.query("delete from public.participants; delete from public.audit_log; delete from public.admins; delete from auth.users; select setval('public.kz_reg_seq', 1, false)");
await p.query("update public.app_settings set registration_open = true, access_code_hash = null, logos = '{}'");
await p.query("insert into auth.users (id, email) values ($1, 'yonetici@example.org'), ($2, 'kullanici@example.org')", [ADMIN, USER]);
await p.query("insert into public.admins (user_id) values ($1)", [ADMIN]);

const reg = (name, cls, a1, a2, t1 = "", t2 = "", code = null) => as(p, "anon", null,
  "select public.register_participant($1, $2, $3::jsonb, $4) r",
  [name, cls, JSON.stringify([{ choice: a1, text: t1 }, { choice: a2, text: t2 }]), code]).then(r => r.rows[0].r);
const tryErr = async f => { try { await f(); return null; } catch (e) { return errCode(e); } };
const adm = (sql, params) => as(p, "authenticated", ADMIN, sql, params);
const usr = (sql, params) => as(p, "authenticated", USER, sql, params);

// 1. Yeni kayıt
const r1 = await reg("elif yılmaz", "11-b", "hayir", "evet");
check("Yeni katılımcı kaydı (Hayır/Evet → Kamu)", r1.actor === "kamu" && r1.reg_no === 1 && r1.receipt, r1);
check("Ad ve sınıf sunucuda biçimlendirildi", r1.full_name === "Elif Yılmaz" && r1.class_name === "11-B", r1);
const me = (await as(p, "anon", null, "select public.get_my_registration($1) r", [r1.receipt])).rows[0].r;
check("Makbuzla kendi kaydını görme (sayfa yenilense de)", me && me.reg_no === 1 && me.actor === "kamu");
check("Rastgele makbuzla başkasının kaydı görülemez", (await as(p, "anon", null, "select public.get_my_registration(gen_random_uuid()) r")).rows[0].r === null);

// 2. Tekrar kayıt ve geçersiz girişler
check("Aynı ad+sınıf (farklı yazım) tekrar kaydı engellenir", await tryErr(() => reg("  ELİF   Yılmaz ", "11 B", "evet", "evet")) === "KZ_DUPLICATE");
check("Boş cevap reddedilir", await tryErr(() => reg("Ali Veli", "9-A", null, "evet")) === "KZ_INVALID");
check("Boşluklardan oluşan açıklama boş sayılır", await tryErr(() => reg("Ali Veli", "9-A", null, "evet", "   \n ")) === "KZ_INVALID");
check("Tek kelimelik ad reddedilir", await tryErr(() => reg("Ali", "9-A", "evet", "evet")) === "KZ_INVALID");
check("Boş sınıf reddedilir", await tryErr(() => reg("Ali Veli", " - ", "evet", "evet")) === "KZ_INVALID");
check("Geçersiz seçenek reddedilir", await tryErr(() => reg("Ali Veli", "9-A", "belki", "evet")) === "KZ_INVALID");
check("20.000 karakteri aşan açıklama reddedilir", await tryErr(() => reg("Ali Veli", "9-A", "evet", "evet", "a".repeat(20001))) === "KZ_INVALID");
check("Yanlış biçimli yanıt dizisi reddedilir", await tryErr(() => as(p, "anon", null, "select public.register_participant('Ali Veli','9-A','{\"x\":1}'::jsonb)")) === "KZ_INVALID");
const t0 = Date.now();
const long = "Tarlada verim için sulama ve gübre şart, toprak ve hasat önemli. ".repeat(300).slice(0, 19990);
const rl = await reg("Can Demir", "10-A", "kararsiz", null, long, "Bilmiyorum, duruma göre.");
const tl = Date.now() - t0;
check("Uzun açıklama (≈20.000 karakter) kaydedildi ve Üretici'ye atandı", rl.actor === "uretici", `${tl} ms`);
const stored = (await p.query("select answers->0->>'text' t from public.participants where reg_no = $1", [rl.reg_no])).rows[0].t;
check("Uzun açıklama eksiksiz saklandı", stored.length === long.trim().length);
check("İstemcinin gönderdiği puan/aktör alanları yok sayılır (fonksiyon bunları kabul etmez)",
  await tryErr(() => as(p, "anon", null, "select public.register_participant('X Y','1',$1::jsonb,null,'kamu')", ["[]"])) !== null);

// 3. Doğrudan tablo erişimi ve RLS
check("Katılımcı (anon) tabloyu okuyamaz", await tryErr(() => as(p, "anon", null, "select * from public.participants")) !== null);
check("Katılımcı (anon) tabloya doğrudan yazamaz", await tryErr(() => as(p, "anon", null,
  "insert into public.participants (full_name) values ('x')")) !== null);
check("Katılımcı (anon) işlem geçmişini okuyamaz", await tryErr(() => as(p, "anon", null, "select * from public.audit_log")) !== null);
check("Yönetici olmayan oturum açmış kullanıcı 0 kayıt görür", (await usr("select count(*)::int n from public.participants")).rows[0].n === 0);
check("Yönetici olmayan kullanıcı güncelleyemez", await tryErr(() => usr("update public.participants set assigned='kamu'")) !== null);
check("Yönetici olmayan kullanıcı yönetici fonksiyonunu çağıramaz", await tryErr(() => usr("select public.admin_reset_all('SIFIRLA')")) === "KZ_FORBIDDEN");
check("Anon yönetici fonksiyonunu çağıramaz", await tryErr(() => as(p, "anon", null, "select public.admin_change_actor(gen_random_uuid(),'kamu',null)")) !== null);
check("Anon iç fonksiyonları (kz_*) çağıramaz", await tryErr(() => as(p, "anon", null, "select public.kz_counts(null)")) !== null);
check("Anon kendini yönetici yapamaz", await tryErr(() => as(p, "anon", null, "insert into public.admins values (gen_random_uuid())")) !== null);
check("Kullanıcı kendini yönetici yapamaz", await tryErr(() => usr("insert into public.admins (user_id) values ($1)", [USER])) !== null);
check("Yönetici bütün kayıtları görür", (await adm("select count(*)::int n from public.participants")).rows[0].n === 2);
check("is_admin(): yönetici true, kullanıcı false", (await adm("select public.is_admin() a")).rows[0].a === true && (await usr("select public.is_admin() a")).rows[0].a === false);
const pub = (await as(p, "anon", null, "select public.get_public_status() s")).rows[0].s;
check("Herkese açık durum yalnızca toplamları verir", pub.total === 2 && pub.remaining === 28 && !("counts" in pub) && pub.code_required === false, pub);

// 4. Eşzamanlı 40 kayıt (aynı profil) → 30 sınırı ve aktör başına 6
const results = await Promise.all(Array.from({ length: 40 }, (_, i) =>
  reg(`Kişi${i} Test`, `12-${i % 4}`, "hayir", "evet").then(r => ({ ok: true, r }), e => ({ ok: false, e: errCode(e) }))));
const counts = Object.fromEntries((await p.query("select assigned, count(*)::int n from public.participants group by 1")).rows.map(r => [r.assigned, r.n]));
const total = Object.values(counts).reduce((a, b) => a + b, 0);
check("Eşzamanlı kayıtta toplam 30'u geçmez", total === 30, counts);
check("Eşzamanlı kayıtta hiçbir aktör 6'yı geçmez", Object.values(counts).every(n => n === 6), counts);
check("Fazla 12 kayıt 'kontenjan doldu' ile reddedildi", results.filter(x => !x.ok).length === 12 && results.filter(x => !x.ok).every(x => x.e === "KZ_FULL"));
const shifted = (await p.query("select count(*)::int n from public.participants where first_choice='kamu' and assigned<>'kamu' and assignment_type='kontenjan'")).rows[0].n;
check("Kamu dolunca ikinci uygun aktöre atandı; ilk tercih ayrı saklandı", shifted > 0, `${shifted} kişi`);
check("Kayıt numaraları benzersiz ve ardışık", (await p.query("select count(distinct reg_no)::int d, max(reg_no) m from public.participants")).rows[0].d === 30);
check("Doluyken yeni kayıt reddedilir", await tryErr(() => reg("Geç Kalan", "9-Z", "evet", "evet")) === "KZ_FULL");

// 5. Yönetici işlemleri
const rows = (await adm("select id, reg_no, assigned, first_choice, full_name from public.participants order by reg_no")).rows;
const target = rows.find(r => r.assigned === "kamu");
check("Dolu aktöre manuel taşıma engellenir", await tryErr(() => adm("select public.admin_change_actor($1,'uretici','test')", [target.id])) === "KZ_CAPACITY");
check("Yanlış kayıt no ile silme onayı reddedilir", await tryErr(() => adm("select public.admin_delete_participant($1, $2)", [target.id, target.reg_no + 1000])) === "KZ_INVALID");
await adm("select public.admin_delete_participant($1, $2)", [target.id, target.reg_no]);
check("Silme: kayıt silindi, Kamu'da 5 kişi kaldı", (await p.query("select count(*)::int n from public.participants where assigned='kamu'")).rows[0].n === 5);
const mover = rows.find(r => r.assigned === "tuketici");
await adm("select public.admin_change_actor($1,'kamu','grup dengesi')", [mover.id]);
const moved = (await p.query("select assigned, assignment_type, reason, first_choice from public.participants where id=$1", [mover.id])).rows[0];
check("Manuel aktör değişikliği kaydedildi, ilk tercih korunur", moved.assigned === "kamu" && moved.assignment_type === "manuel" && moved.first_choice === mover.first_choice, moved.reason);
// Düzenleme: yanıtlar değişir, atama korunur → gerekçe güncellenir
const ed = rows.find(r => r.assigned === "uretici");
await adm("select public.admin_update_participant($1,$2,$3,$4::jsonb,false,null)", [ed.id, ed.full_name, "12-0", JSON.stringify([{ choice: "evet", text: "Depoda stok tutarım, lojistik önemli" }, { choice: "kararsiz", text: "" }])]);
const e1 = (await p.query("select assigned, first_choice, assignment_type, reason from public.participants where id=$1", [ed.id])).rows[0];
check("Düzenleme (atama korunarak): puan ve ilk tercih yenilendi, gerekçe tutarlı", e1.assigned === "uretici" && e1.first_choice === "tedarikci" && e1.assignment_type === "manuel" && /korudu/.test(e1.reason), e1);
// Düzenleme + yeniden atama: tedarikçi dolu → kontenjan kuralı
const e2r = (await adm("select public.admin_update_participant($1,$2,$3,$4::jsonb,true,'yeniden') r", [ed.id, ed.full_name, "12-0", JSON.stringify([{ choice: "evet", text: "Depoda stok tutarım, lojistik önemli" }, { choice: "kararsiz", text: "" }])])).rows[0].r;
const e2 = (await p.query("select assigned, assignment_type, reason from public.participants where id=$1", [ed.id])).rows[0];
check("Düzenleme + yeniden atama kontenjan kuralını uygular", e2.assignment_type !== "manuel" && /yeniden atandı/.test(e2.reason), e2);
const other = (await p.query("select full_name, class_name from public.participants where id <> $1 limit 1", [ed.id])).rows[0];
check("Düzenlemede başka bir kişinin ad+sınıfı kullanılamaz", await tryErr(() => adm("select public.admin_update_participant($1,$2,$3,$4::jsonb,false,null)",
  [ed.id, other.full_name, other.class_name, JSON.stringify([{ choice: "evet", text: "" }, { choice: "evet", text: "" }])])) === "KZ_DUPLICATE");
const capOk = (await p.query("select assigned, count(*)::int n from public.participants group by 1")).rows.every(r => r.n <= 6);
check("Bütün yönetici işlemlerinden sonra kontenjanlar ≤ 6", capOk);
const fullActor = (await p.query("select assigned from public.participants group by 1 having count(*) = 6 limit 1")).rows[0].assigned;
check("Tetikleyici: veritabanına doğrudan yazılsa bile 7. kişi eklenemez", await tryErr(() => p.query(
  "update public.participants set assigned = $1 where id = (select id from public.participants where assigned <> $1 limit 1)", [fullActor])) === "KZ_CAPACITY");

// 6. Ayarlar: kayıt kapatma, kayıt kodu, logo yolu doğrulaması
await adm("select public.admin_delete_participant($1, $2)", [mover.id, mover.reg_no]);   // bir yer aç
await adm("select public.admin_update_settings($1::jsonb)", [JSON.stringify({ registration_open: false })]);
check("Kayıt kapalıyken kayıt reddedilir", await tryErr(() => reg("Yeni Kişi", "9-A", "evet", "evet")) === "KZ_CLOSED");
await adm("select public.admin_update_settings($1::jsonb)", [JSON.stringify({ registration_open: true, access_code: "KZ-2026-sinif" })]);
check("Kayıt kodu gerekiyorsa kodsuz kayıt reddedilir", await tryErr(() => reg("Yeni Kişi", "9-A", "evet", "evet")) === "KZ_CODE");
check("Yanlış kodla kayıt reddedilir", await tryErr(() => reg("Yeni Kişi", "9-A", "evet", "evet", "", "", "yanlis-kod")) === "KZ_CODE");
const rc = await reg("Yeni Kişi", "9-A", "evet", "evet", "", "", " KZ-2026-sinif ");
check("Doğru kodla kayıt yapılır", rc.reg_no > 0);
check("Kod ayarı yöneticiye düz metin olarak geri dönmez", !JSON.stringify((await adm("select public.admin_get_settings() s")).rows[0].s).includes("KZ-2026"));
check("Kısa kayıt kodu reddedilir", await tryErr(() => adm("select public.admin_update_settings($1::jsonb)", [JSON.stringify({ access_code: "123" })])) === "KZ_INVALID");
check("Geçersiz logo yolu reddedilir", await tryErr(() => adm("select public.admin_update_settings($1::jsonb)", [JSON.stringify({ logos: { club_light: "../../etc/passwd" } })])) === "KZ_INVALID");
await adm("select public.admin_update_settings($1::jsonb)", [JSON.stringify({ logos: { club_light: "logos/club_light/1712345678.png" } })]);
check("Geçerli logo yolu kaydedilir ve herkese açık durumda görünür", (await as(p, "anon", null, "select public.get_public_status() s")).rows[0].s.logos.club_light === "logos/club_light/1712345678.png");
check("Bilinmeyen ayar anahtarı reddedilir", await tryErr(() => adm("select public.admin_update_settings($1::jsonb)", [JSON.stringify({ is_admin: true })])) === "KZ_INVALID");
check("Yönetici olmayan ayar değiştiremez", await tryErr(() => usr("select public.admin_update_settings($1::jsonb)", [JSON.stringify({ registration_open: false })])) === "KZ_FORBIDDEN");

// 7. Depolama (logo) politikaları
check("Anon logo yükleyemez", await tryErr(() => as(p, "anon", null, "insert into storage.objects (bucket_id, name) values ('logos','x/a.png')")) !== null);
check("Yönetici olmayan kullanıcı logo yükleyemez", await tryErr(() => usr("insert into storage.objects (bucket_id, name) values ('logos','x/a.png')")) !== null);
check("Yönetici logo yükleyebilir", await tryErr(() => adm("insert into storage.objects (bucket_id, name) values ('logos','club_light/a.png')")) === null);
const b = (await p.query("select file_size_limit, allowed_mime_types from storage.buckets where id='logos'")).rows[0];
check("Logo deposu: 2 MB sınırı ve yalnızca PNG/JPEG/WEBP", b.file_size_limit === "2097152" && b.allowed_mime_types.join() === "image/png,image/jpeg,image/webp");

// 8. İşlem geçmişi
const log = (await adm("select action, actor_kind, actor_email from public.audit_log order by id")).rows;
const acts = new Set(log.map(l => l.action));
check("İşlem geçmişi: kayıt, silme, manuel atama, düzenleme ve ayar işlemleri kaydedildi",
  ["kayit", "silme", "manuel_atama", "duzenleme", "ayar"].every(a => acts.has(a)), [...acts].join(","));
check("Yönetici işlemlerinde yöneticinin e-postası kayıtlı", log.filter(l => l.actor_kind === "yonetici").every(l => l.actor_email === "yonetici@example.org"));
check("Katılımcı geçmişi okuyamaz; yönetici olmayan 0 satır görür", (await usr("select count(*)::int n from public.audit_log")).rows[0].n === 0);

// 9. Sıfırlama
check("Yanlış onay metniyle sıfırlama reddedilir", await tryErr(() => adm("select public.admin_reset_all('evet')")) === "KZ_INVALID");
await adm("select public.admin_reset_all('SIFIRLA')");
await adm("select public.admin_update_settings($1::jsonb)", [JSON.stringify({ access_code: null })]);
const r2 = await reg("İlk Kişi", "9-A", "evet", "evet");
check("Sıfırlamadan sonra kayıtlar silindi ve numara 1'den başladı", r2.reg_no === 1);
await adm("select public.admin_reset_all('SIFIRLA')");
await p.end();
const s = summary();
process.exit(s.fail ? 1 : 0);
