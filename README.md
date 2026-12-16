# Kırılgan Zincir – Aktör Belirleme Sistemi

**Kırılgan Zincir: Gıda, İklim ve Ortak Karar Simülasyonu** için katılımcı kayıt ve aktör yerleştirme uygulaması.

Katılımcılar hesap açmadan, uygulama indirmeden, doğrudan tarayıcıdan kayıt olur. İki kısa soruya verdikleri yanıtlara göre beş aktörden birine yerleştirilirler. Her aktörde 6, toplamda 30 kişilik yer vardır. Yöneticiler ayrı bir panelden kayıtları yönetir.

- **Barındırma:** GitHub Pages. Yalnızca statik dosyalardan oluşur, sunucu kurulumu gerekmez.
- **Veritabanı ve yönetici girişi:** Supabase. PostgreSQL ve Auth ücretsiz planda yeterlidir.
- **Claude'a bağımlılık:** Yok.

> Yerleştirme, şeffaf kurallara dayalı bir simülasyon aracıdır. Psikometrik bir ölçüm ya da yapay zekâ analizi **değildir** (bkz. [Aktör belirleme kuralları](#aktör-belirleme-kuralları)).

---

## İçindekiler

1. [Mimari](#mimari)
2. [Klasör yapısı](#klasör-yapısı)
3. [Kurulum (adım adım)](#kurulum-adım-adım)
4. [Yapılandırma değerleri](#yapılandırma-değerleri)
5. [Yönetici hesabı](#yönetici-hesabı)
6. [GitHub Pages'te yayınlama](#github-pagesde-yayınlama)
7. [Kullanım](#kullanım)
8. [Aktör belirleme kuralları](#aktör-belirleme-kuralları)
9. [Güvenlik](#güvenlik)
10. [Testler](#testler)
11. [Sorun giderme](#sorun-giderme)
12. [Bilinen sınırlamalar](#bilinen-sınırlamalar)

---

## Mimari

Dış kaynaklar (derleme adımı yoktur):

- **supabase-js 2.120.1:** jsDelivr üzerinden yüklenir.
- **SheetJS 0.18.5:** Yalnızca Excel indirirken jsDelivr üzerinden yüklenir.
- **Poppins:** Google Fonts üzerinden yüklenir.

Kütüphaneler `integrity` (SRI) özetiyle yüklenir: CDN'deki dosya değişirse tarayıcı çalıştırmaz. Bu özetler npm paketlerindeki aynı dosyalarla karşılaştırılarak doğrulandı; `tests/check-sri.mjs` aynı denetimi doğrudan jsDelivr üzerinden yapar. Bir okul ağı `cdn.jsdelivr.net` adresini engellerse sayfa bunu açıkça bildirir.

```
Tarayıcı (GitHub Pages)                 Supabase
──────────────────────                  ─────────────────────────────────────────
index.html  → katılımcı kaydı  ──rpc──▶ register_participant()  (puanlama + kontenjan, tek işlem)
                                        get_public_status(), get_my_registration()
admin.html  → yönetici paneli  ──Auth─▶ e-posta + şifre girişi
                               ──rpc──▶ admin_*()  (her biri is_admin() denetler, audit_log'a yazar)
                               ──REST─▶ participants, audit_log  (RLS: yalnızca yöneticiler okur)
                               ──Storage▶ logos kovası (herkes okur, yalnızca yönetici yükler)
```

- **Puanlama ve atama sunucuda yapılır.** Tarayıcıdaki `js/assignment.js` aynı kuralların kopyasıdır ve yalnızca form doğrulamasında kullanılır. Bir katılımcı kodu değiştirse bile kendi aktörünü seçemez.
- **Katılımcıların tablolara doğrudan erişimi yoktur.** Yalnızca üç fonksiyonu çağırabilirler.
- **Eşzamanlı kayıt güvenliği:** Kayıt ve yönetici işlemleri tek bir PostgreSQL danışma kilidiyle (advisory lock) sıraya alınır. Ayrıca bir tetikleyici 6 ve 30 sınırlarını veritabanı düzeyinde ikinci kez denetler.

## Klasör yapısı

```
kirilgan-zincir/
├── index.html              Katılımcı kayıt sayfası
├── admin.html              Yönetici paneli (ayrı sayfa)
├── css/styles.css          Bütün stiller (kurumsal renkler)
├── js/
│   ├── config.js           ← Supabase URL ve anon/publishable anahtar (DOLDURULACAK)
│   ├── assignment.js       Kurallar (otomatik üretilir; düzenlemeyin)
│   ├── database.js         Supabase bağlantısı, hata mesajları, logo adresleri
│   ├── auth.js             Yönetici girişi
│   ├── app.js              Katılımcı ekranı
│   ├── admin.js            Yönetici paneli
│   ├── export.js           CSV / Excel dışa aktarma
│   ├── dom.js              Güvenli DOM yardımcıları, onay penceresi
│   └── frame-guard.js      Yönetici sayfasının başka sitelere gömülmesini engeller
├── assets/logos/           Canva'dan dışa aktarılmış özgün logolar (PNG) — bkz. assets/logos/README.md
├── supabase/schema.sql     ← Veritabanı kurulumu (tek dosya)
├── tools/config.json       Kural yapılandırması (tek kaynak) + build.mjs
├── tests/                  Otomatik testler (yayın için gerekli değil)
├── package.json            Yalnızca geliştirme/test komutları
├── .nojekyll
└── .gitignore
```

## Kurulum (adım adım)

### 1. Supabase projesi oluşturun

1. <https://supabase.com> adresinde ücretsiz bir hesap açın.
2. **New project** düğmesine basın.
   - Ad: `kirilgan-zincir`
   - Bölge: Avrupa'dan birini seçin (örn. *Central EU – Frankfurt*).
   - Veritabanı şifresi güçlü olsun ve bir yere kaydedin. Uygulamada kullanılmaz.
3. Proje hazırlanana kadar 1–2 dakika bekleyin.

### 2. Veritabanını kurun

1. Sol menüden **SQL Editor** → **New query** sayfasını açın.
2. `supabase/schema.sql` dosyasının **tamamını** kopyalayıp yapıştırın ve **Run** düğmesine basın.
3. "Success. No rows returned" mesajı görmelisiniz. Dosya tekrar çalıştırılabilir; var olan kayıtları silmez.

Bu adım şunları oluşturur:

- Tablolar: `participants`, `audit_log`, `app_settings`, `admins`.
- Fonksiyonlar, RLS politikaları ve izinler.
- `logos` depolama kovası. En fazla 2 MB, yalnızca PNG, JPEG ve WEBP kabul eder.

### 3. Kimlik doğrulama ayarları

**Authentication → Sign In / Providers → Email** sayfasında:

- **Allow new users to sign up** seçeneğini **kapatın**. Böylece yalnızca sizin eklediğiniz hesaplar giriş yapabilir. Açık kalsa bile yönetici yetkisi `admins` tablosuna bağlı olduğu için yeni hesaplar hiçbir veriye erişemez.

### 4. Yönetici hesabını oluşturun

Bkz. [Yönetici hesabı](#yönetici-hesabı).

### 5. `js/config.js` dosyasını doldurun

Değerler **Project Settings → API** sayfasındadır (yeni panellerde **Connect** düğmesi ya da **API Keys** sayfası):

```js
window.KZ_CONFIG = {
  supabaseUrl: "https://PROJE-KIMLIGINIZ.supabase.co",
  supabaseAnonKey: "eyJhbGciOi... (anon public)  ya da  sb_publishable_..."
};
```

> ⚠️ **`service_role` / `secret` anahtarını asla bu dosyaya, depoya ya da başka bir istemci koduna koymayın.** Bu anahtar bütün güvenlik kurallarını atlar. Anon/publishable anahtar ise herkese açık olacak şekilde tasarlanmıştır; güvenliği veritabanı kuralları sağlar.

### 6. GitHub'a yükleyip yayınlayın

Bkz. [GitHub Pages'te yayınlama](#github-pagesde-yayınlama).

## Yapılandırma değerleri

| Değer | Nerede | Nereye | Gizli mi? |
|---|---|---|---|
| Project URL | Supabase → Project Settings → API | `js/config.js` → `supabaseUrl` | Hayır |
| anon public / publishable key | Supabase → Project Settings → API | `js/config.js` → `supabaseAnonKey` | Hayır (herkese açık tasarlanmıştır) |
| service_role / secret key | Supabase | **Hiçbir yere** | **Evet** |
| Yönetici e-posta ve şifresi | Supabase → Authentication → Users | Yalnızca giriş ekranında yazılır | Evet |
| Kayıt kodu (isteğe bağlı) | Yönetici paneli → Ayarlar | Veritabanında yalnızca SHA-256 özeti tutulur | Katılımcılarla sözlü paylaşılır |

Supabase'te **özel alan adı** (custom domain) kullanırsanız `index.html` ve `admin.html` içindeki `Content-Security-Policy` satırına o alan adını ekleyin. Satır şu an `https://*.supabase.co` adresine izin veriyor.

## Yönetici hesabı

1. Supabase → **Authentication → URL Configuration** sayfasında **Site URL** alanına yönetici sayfasının adresini yazın (örn. `https://KULLANICI-ADINIZ.github.io/kirilgan-zincir/admin.html`) ve kaydedin. Davet ve şifre sıfırlama bağlantıları bu adrese döner.
2. Supabase → **Authentication → Users → Add user → Send invitation** ile yöneticinin e-postasına davet gönderin. Kişi e-postadaki bağlantıya tıklayınca yönetici sayfasında **Şifrenizi belirleyin** ekranı açılır ve kendi şifresini belirler.
   - Alternatif: **Create new user** ile e-posta ve şifreyi siz girin, **Auto Confirm User** seçeneğini işaretleyin.
3. **SQL Editor** sayfasında şu komutu çalıştırın (e-postayı kendi adresinizle değiştirin):

   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'yonetici@ornek.edu.tr'
   on conflict do nothing;
   ```

4. Yayınlanan sitede `admin.html` sayfasını açın (katılımcı sayfasının altında **Yönetici girişi** bağlantısı var) ve giriş yapın.

**Birden fazla yönetici** için 2. ve 3. adımları her kişi için tekrarlayın.

**Yöneticiyi kaldırmak** için:

```sql
delete from public.admins where user_id = (select id from auth.users where email = 'eski@ornek.edu.tr');
```

**Şifre sıfırlama:** Yönetici giriş ekranında e-postayı yazıp **Şifremi unuttum** bağlantısına basın (ya da Supabase'te Authentication → Users → kullanıcı → **Send password recovery**). E-postadaki bağlantı yönetici sayfasında yeni şifre ekranını açar.

## GitHub Pages'te yayınlama

### Bu depo için (dosyalar zaten yüklü)

Kod `mugastronomikulubu-dotcom/kirilgan-zincir` deposunun `main` dalında. Yalnızca Pages'i açmanız gerekir:

1. Depoda **Settings → Pages** sayfasını açın.
2. **Source:** *Deploy from a branch* · **Branch:** `main` · klasör: `/ (root)` → **Save**.
3. 1–2 dakika sonra site şu adreste açılır: <https://mugastronomikulubu-dotcom.github.io/kirilgan-zincir/>
   - Yönetici paneli: <https://mugastronomikulubu-dotcom.github.io/kirilgan-zincir/admin.html>

Supabase ayarlanıp `js/config.js` doldurulana kadar sayfa "Uygulama henüz yapılandırılmadı" uyarısı gösterir; bu beklenen davranıştır.

### Sıfırdan yeni bir depoya, tarayıcıdan (komut satırı gerekmez)

1. GitHub'da **New repository** → ad: `kirilgan-zincir` → **Public** → **Create repository**.
   - GitHub Pages ücretsiz hesaplarda yalnızca herkese açık depolarda çalışır. Depoda gizli bilgi yoktur.
2. **uploading an existing file** bağlantısına tıklayın.
3. ZIP'ten çıkardığınız klasörün **içindekileri** sürükleyin. `index.html` deponun en üstünde olmalı.
   - `node_modules` klasörü pakette yoktur, eklemeyin.
   - Gizli dosyalar (`.nojekyll`, `.gitignore`) sürükle-bırakta görünmeyebilir. Görünmezse **Add file → Create new file** ile adı `.nojekyll`, içeriği boş bir dosya oluşturun.
4. **Commit changes** düğmesine basın.
5. **Settings → Pages** sayfasını açın.
   - **Source:** *Deploy from a branch*
   - **Branch:** `main`, klasör: `/ (root)`
   - **Save** düğmesine basın.
6. 1–2 dakika sonra adres görünür: `https://KULLANICI-ADINIZ.github.io/kirilgan-zincir/`
   - Katılımcılar bu adresi kullanır.
   - Yönetici paneli: `…/kirilgan-zincir/admin.html`

### Logolar

Logolar `assets/logos/` klasörüne yüklendi. Bir logoyu değiştirmek isterseniz aynı adla yeniden yükleyin; dosya eksik olsa bile site çalışır, yalnızca o logo alanı boş görünür.

1. Depoda `assets/logos` klasörünü açın.
2. **Add file → Upload files** ile PNG dosyalarını sürükleyin. Dosya adları `assets/logos/README.md` dosyasındaki tabloyla aynı olmalı.
3. **Commit changes** düğmesine basın.

Bilgisayarınızın **İndirilenler** klasöründeki dosyalar ve depodaki adları:

| İndirilenler'deki dosya | Depodaki adı |
|---|---|
| `kz-logo-club-light.png` | `club-light.png` |
| `kz-logo-project-horizontal.png` | `project-light.png` |
| `kz-logo-joint-light.png` | `joint-light.png` |
| `kz-logo-club-dark.png` | `club-dark.png` |
| `kz-logo-project-dark.png` | `project-dark.png` |

Bunun yerine yönetici panelindeki **Ayarlar → Logolar** bölümünden de yükleyebilirsiniz; logolar o zaman Supabase'te saklanır.

### Komut satırından

```bash
cd kirilgan-zincir
git init && git add . && git commit -m "Kırılgan Zincir aktör belirleme"
git branch -M main
git remote add origin https://github.com/KULLANICI-ADINIZ/kirilgan-zincir.git
git push -u origin main
# Ardından Settings → Pages ayarı (yukarıdaki 5. adım)
```

**Güncelleme:** Bir dosyayı değiştirip yeniden yükleyin. Sayfa birkaç dakika içinde yenilenir. Tarayıcı eski dosyayı gösteriyorsa `Ctrl+F5` ile yenileyin.

## Kullanım

### Katılımcı

1. Ad soyad ve sınıfı yazar. Kayıt kodu tanımlıysa kodu da girer.
2. İki soruda **Evet / Kararsızım / Hayır** seçeneklerinden birini seçer. İsterse açıklama yazar. Seçenek seçmeden yalnızca açıklama yazmak da kabul edilir.
3. **Kaydı tamamla** düğmesine basınca rolünü ve kayıt numarasını görür.
   - Sonuç cihazda saklanır; sayfa yenilense de görünür. Cihazda yalnızca rastgele bir makbuz kimliği tutulur.
   - Aynı ad ve sınıfla ikinci kayıt yapılamaz. Büyük/küçük harf, boşluk, tire ve Türkçe karakter farkları yok sayılır.
4. Ortak cihazda (örn. bir tablette sırayla) kayıt alınıyorsa **Bu cihazdan başka bir katılımcı kaydet** bağlantısı kullanılır.

### Yönetici paneli

- **Genel bakış:**
  - Kayıtlı katılımcı sayısı ve kalan kapasite.
  - Kontenjanı dolan aktörler ve kayıt durumu.
  - Aktörlere göre dağılım.
- **Katılımcılar:**
  - Arama (ad, sınıf, kayıt no). Aktöre ve atama türüne göre filtre.
  - CSV ve Excel dışa aktarma.
  - Bir satıra tıklayınca ayrıntı paneli açılır: yanıtlar, 5 aktör puanı, gerekçe, kişinin işlem geçmişi.
    - **Düzenle:** Ad, sınıf ve yanıtlar değiştirilebilir. Puanlar, ilk tercih ve gerekçe her zaman yeniden hesaplanır. Atama varsayılan olarak korunur; **Yanıtlara göre yeniden ata** işaretlenirse kontenjan kuralı yeniden uygulanır.
    - **Aktörü değiştir:** Dolu aktörler seçilemez ve işlem onay ister.
    - **Sil:** Onay için kayıt numarasını yazmak gerekir.
- **İşlem geçmişi:** Kayıt, düzenleme, manuel atama, silme, ayar ve sıfırlama işlemleri listelenir. Yönetici işlemlerinde işlemi yapanın e-postası görünür.
- **Ayarlar:**
  - Kayıtları açma ve kapatma.
  - Kayıt kodu tanımlama ve kaldırma.
  - Logolar: üç marka alanı için açık ve koyu zemin sürümü; önizleme, değiştir, varsayılana dön, durum bildirimi.
  - Tüm kayıtları silme: `SIFIRLA` yazarak onaylanır; işlem geçmişi korunur.

### Logolar

`assets/logos/` klasöründeki dosyalar Canva'daki özgün tasarımlardan PNG olarak dışa aktarılmıştır. Yeniden çizilmedi; renkleri ve oranları değiştirilmedi. Yalnızca çevredeki tamamen şeffaf boşluk kırpıldı; paydaş şeridi, aynı satırın tekrarlandığı sayfadan ilk satır kesilerek alındı.

| Dosya | Canva tasarımı | Kullanım |
|---|---|---|
| `club-light.png` | G.K Yeni Logo Dikey & Yatay, s. 3 (renkli, yatay) | Üst alan |
| `club-dark.png` | G.K Yeni Logo Dikey & Yatay, s. 16 (beyaz, yatay) | Koyu zemin |
| `project-light.png` | Kırılgan Zincir … Dikey & Yatay Logo, s. 2 (renkli, yatay) | Üst alan |
| `project-vertical.png` | Kırılgan Zincir … Dikey & Yatay Logo, s. 1 (renkli, dikey) | Yedek |
| `project-dark.png` | Kırılgan Zincir … Dikey & Yatay Logo, s. 10 (beyaz, yatay) | Koyu zemin |
| `joint-light.png` | G.K X Kırılgan Zincir Logo Şablonu, s. 1, ilk satır (paydaş şeridi) | Sayfa altı |

Panelden yüklenen logolar bu dosyaların yerine geçer. "Varsayılana dön" düğmesi yüklenen dosyayı siler ve bu dosyalara geri döner.

## Aktör belirleme kuralları

Kurallar önceki sürümle aynıdır. Testlerde 9 seçim kombinasyonunun hepsi aynı ilk tercihi verdi.

1. **Seçim puanı:** Her sorunun her seçeneği beş aktöre sabit puanlar verir (`tools/config.json` → `questions[].weights`). Örneğin 1. soruda "Evet": Tedarikçi +40, Gıda İşletmesi +30.
2. **Açıklama puanı (isteğe bağlı):** Açıklamada sabit bir anahtar kelime listesindeki kökler aranır (`lexicon`). Örneğin "tarla, hasat" Üretici'ye, "stok, depo" Tedarikçi'ye puan verir.
   - Aynı kök bir cümlede en fazla 3 kez sayılır.
   - "değil, yapmam, istemiyorum" gibi olumsuzluk içeren cümlelerde etki %35'e düşer.
   - Toplam açıklama katkısı aktör başına en fazla 40 puandır ve uzun metin puanı şişirmez.
   - "belki, duruma göre, ama" gibi çekince ifadeleri Gıda İşletmesi'ne +3, Tüketici'ye +2 ekler.
3. **0–100 ölçeği:** `(seçim + açıklama) × 100 / 110`, 0–100 arasına sınırlanır.
4. **Sıralama:**
   1. Puan yüksek olan önce gelir.
   2. Eşitlikte açıklama katkısı yüksek olan önce gelir.
   3. Hâlâ eşitse boş yeri çok olan aktör önce gelir.
   4. Son olarak sabit aktör sırası uygulanır.

   Rastgelelik yoktur.
5. **Kontenjan:**
   - En yüksek puanlı aktörde yer varsa oraya atanır.
   - Yoksa bir sonraki aktöre geçilir. Bu durumda ilk tercih ve nihai aktör ayrı ayrı kaydedilir ve gerekçede belirtilir.
   - 30 kişi dolunca yeni kayıt kabul edilmez.

**Önceki sürüme göre iyileştirmeler** (sonuçları değiştiren bir kural değişikliği yoktur):

- Olumsuzluk ifadelerindeki kelime sonu denetimi (`\b`) Türkçe harflerde yanlış çalışıyordu. Örneğin "almamış" olumsuz sayılıyordu. Denetim "ardından harf gelmiyor" kuralıyla düzeltildi.
- Gerekçe metnindeki "Davranışsal uygunluk" ifadesi, aracın bir ölçüm gibi algılanmaması için "Kurallara göre en yüksek uygunluk puanı" olarak değiştirildi.
- Yönetici bir kaydı düzenlediğinde gerekçe artık güncelleniyor; eski sürümde eski gerekçe kalıyordu. Atama korunduysa bu açıkça yazılıyor ve atama türü "Manuel" oluyor.
- Çok uzun açıklamalarda sunucu tarafında taşma hatası oluşmaması için `exp()` sınır koruması eklendi.

**Kuralları değiştirmek için:**

1. `tools/config.json` dosyasını düzenleyin.
2. `node tools/build.mjs` komutunu çalıştırın. Bu komut `js/assignment.js` ve `supabase/schema.sql` içindeki kural bloğunu birlikte günceller.
3. Yeni `schema.sql` dosyasını Supabase'te yeniden çalıştırın.
4. `node tests/run-all.mjs` ile istemci ve sunucunun hâlâ aynı sonucu verdiğini doğrulayın.

## Güvenlik

| Gereksinim | Uygulama |
|---|---|
| Katılımcılar hesap açmadan kayıt olur | `register_participant()` anon rolüne açık tek yazma yoludur. |
| Yönetici paneli yalnızca yetkililere açık | Supabase Auth girişi + `admins` tablosu. Her yönetici fonksiyonu sunucuda `is_admin()` denetler. |
| Yetki yalnızca JavaScript'te denetlenmez | RLS politikaları + `SECURITY DEFINER` fonksiyonlar. Arayüzdeki kontroller yalnızca görünüm içindir. |
| Katılımcılar başkalarının verisini göremez | `participants` ve `audit_log` için anon'a hiçbir izin yok; giriş yapmış ama yönetici olmayan kullanıcı 0 satır görür. Herkese açık durum fonksiyonu yalnızca toplamları verir. |
| Tekrar kayıt engellenir | Normalize edilmiş "ad + sınıf" anahtarı üzerinde benzersizlik kısıtı. |
| Eşzamanlı kayıtta kapasite aşılmaz | Danışma kilidi + kontenjan tetikleyicisi. 40 eşzamanlı kayıtla test edildi. |
| Atomik işlemler | Her fonksiyon tek bir veritabanı işlemidir; hata olursa hiçbir değişiklik kalmaz. |
| Sunucu tarafı doğrulama | Ad (2+ kelime, ≤80), sınıf (≤30), seçenek (yalnızca 3 değer), açıklama (≤20.000 karakter, kontrol karakterleri temizlenir), JSON biçimi. |
| Puan/aktör istemciden alınmaz | Fonksiyon bu parametreleri kabul etmez; puanlar sunucuda hesaplanır. |
| Yönetici işlemleri kayıt altında | `audit_log`: kim, ne zaman, ne yaptı, önceki/sonraki değerler. |
| CSV formül enjeksiyonu | `=`, `+`, `-`, `@`, sekme ve satır başı ile başlayan hücrelerin başına `'` eklenir. Excel'de hücreler metin olarak yazılır. |
| Dosya yükleme sınırları | Kova düzeyinde 2 MB ve PNG/JPEG/WEBP. İstemcide tür, boyut ve görsel doğrulaması. SVG kabul edilmez. |
| Güvenli girdi işleme | Bütün kullanıcı verisi `textContent` ile yazılır (`innerHTML` yok). Content-Security-Policy yalnızca şunlara izin verir: kendi dosyaları, Supabase, jsDelivr (SRI ile) ve Google Fonts. |
| Clickjacking | GitHub Pages başlık gönderemediği için yönetici sayfası başka bir siteye gömülürse kendini gizler (`js/frame-guard.js`). |
| Gizli anahtar istemcide yok | Yalnızca anon/publishable anahtar kullanılır; `.gitignore` gizli dosyaları dışlar. |
| Kötü niyetli toplu kayıt | İsteğe bağlı **kayıt kodu** (6–64 karakter, veritabanında SHA-256 özeti) ve kayıtları kapatma düğmesi. |

## Testler

Testler yerel bir PostgreSQL 16 üzerinde, Supabase'in `auth`/`storage` şemalarını ve `anon`/`authenticated` rollerini taklit eden `tests/supabase-stub.sql` ile çalıştırıldı. Gerçek `supabase/schema.sql` dosyası kullanıldı.

```bash
npm install                 # yalnızca test araçları (pg, jsdom, esbuild, xlsx)
createdb kz                 # boş veritabanı
node tests/run-all.mjs      # PGHOST / PGPORT / PGUSER ortam değişkenleriyle
```

**Çalıştırılan testler: 123 / 123 başarılı.** Ayrıntılı liste için teslim notuna bakın. Özet:

- **İstemci–sunucu eşliği (7):** 400 rastgele yanıtta puanlar, metin katkıları, eşleşen kelimeler ve atama sonuçları birebir aynı. Türkçe büyük/küçük harf normalizasyonu da aynı.
- **Veritabanı (62):**
  - Kayıt, tekrar kayıt, boş/geçersiz/uzun girdiler.
  - 40 eşzamanlı kayıt denemesi: toplam 30'u aşmadı, fazlası "kontenjan doldu" ile reddedildi, her aktör en fazla 6.
  - RLS: anon ve yönetici olmayan kullanıcı tabloları okuyamaz ya da yazamaz, kendini yönetici yapamaz.
  - Düzenleme (atama korunarak ve yeniden atanarak), manuel değişiklik, silme onayı, sıfırlama.
  - Ayarlar, kayıt kodu, logo yolu doğrulaması, depolama politikaları, işlem geçmişi.
- **Arayüz (54):** Gerçek HTML ve JS gerçek veritabanına bağlanarak (jsdom) sınandı.
  - Form doğrulamaları ve kayıt.
  - Sayfa yenilenince sonucun korunması.
  - Bağlantı kesilince hata mesajı ve "Yeniden dene".
  - Yönetici girişi ve yetkisiz hesap.
  - Arama, filtre, düzenleme, manuel değişiklik, silme.
  - CSV (BOM, formül koruması) ve Excel (3 sayfa, formülsüz).
  - Kayıt kapatma, kayıt kodu.
  - Logo yükleme (tür/boyut sınırları), işlem geçmişi, sıfırlama, çıkış.
  - Davet ve şifre sıfırlama bağlantısıyla şifre belirleme, "Şifremi unuttum".

### Otomatik testler (GitHub Actions) — isteğe bağlı, elle eklenir

Claude'un GitHub bağlantısının iş akışı dosyası yazma izni olmadığı için (`.github/workflows/` klasörüne yazma GitHub tarafından reddedildi) bu dosya depoya eklenemedi. Eklemek isterseniz depoda **Add file → Create new file** deyin, ad olarak `.github/workflows/tests.yml` yazın ve aşağıdaki içeriği yapıştırıp **Commit changes** düğmesine basın. Ardından testler her gönderimde çalışır ve sonuçlar **Actions** sekmesinde görünür. Site bu dosya olmadan da çalışır.

```yaml
name: Testler
on:
  push:
  pull_request:
  workflow_dispatch:
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16
        env:
          POSTGRES_PASSWORD: postgres
          POSTGRES_DB: kz
        ports: ["5432:5432"]
        options: >-
          --health-cmd pg_isready --health-interval 5s --health-timeout 5s --health-retries 12
    env:
      PGHOST: localhost
      PGPORT: "5432"
      PGUSER: postgres
      PGPASSWORD: postgres
      PGDATABASE: kz
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - name: Test araçlarını kur
        run: npm install --no-audit --no-fund
      - name: Kural yapılandırması senkron mu
        run: node tools/build.mjs --check
      - name: Testler (eşlik, veritabanı, arayüz)
        run: node tests/run-all.mjs
      - name: CDN kütüphanelerinin bütünlüğü (SRI)
        run: node tests/check-sri.mjs
```

**Görsel kontrol:** Katılımcı ve yönetici ekranları masaüstünde (1200 px) ve telefonda (390 px) örnek verilerle incelendi.

**Bu ortamda yapılamayan testler:**

- Gerçek bir Supabase projesi.
- Gerçek GitHub Pages yayını.
- Gerçek telefonlar.
- Ekran okuyucu.

Kurulumdan sonra [Sorun giderme](#sorun-giderme) bölümündeki kısa kontrol listesini uygulayın.

## Sorun giderme

**Kurulumdan sonra 5 dakikalık kontrol listesi:**

1. Katılımcı sayfası "Kalan yer: 30 / 30" gösteriyor mu?
2. Kendi adınızla deneme kaydı yapın. Sonuç ekranı geliyor mu, sayfa yenilenince sonuç kalıyor mu?
3. Aynı ad ve sınıfla tekrar deneyin. Engelleniyor mu?
4. `admin.html` ile giriş yapın. Deneme kaydı listede görünüyor mu? CSV ve Excel iniyor mu?
5. Ayarlar'dan bir logo yükleyip **Varsayılana dön** ile geri alın.
6. Deneme kaydını silin ya da **Tüm kayıtları sil** ile sıfırlayın.

| Belirti | Çözüm |
|---|---|
| "Uygulama henüz yapılandırılmadı" | `js/config.js` boş ya da hatalı. URL `https://` ile başlamalı. |
| "Kayıt sistemine ulaşılamadı" | Supabase projesi duraklatılmış olabilir (ücretsiz planda 7 gün hareketsizlikten sonra). Panelden **Restore** düğmesine basın. URL'yi ve anahtarı kontrol edin. |
| Yönetici girişinde "Yetki yok" | `insert into public.admins …` komutu çalıştırılmamış ya da e-posta farklı yazılmış. |
| Davet bağlantısı `localhost` adresine gidiyor | Authentication → URL Configuration → **Site URL** ayarlanmamış (bkz. Yönetici hesabı, 1. adım). Daveti yeniden gönderin. |
| "E-posta adresi ya da şifre hatalı" | Kullanıcı oluşturulurken **Auto Confirm** işaretlenmemiş olabilir. Authentication → Users sayfasından onaylayın. |
| Logo yüklenmiyor | `schema.sql` tam çalışmamış olabilir; `logos` kovası Storage sayfasında görünmeli. Dosya 2 MB'tan küçük ve PNG/JPEG/WEBP olmalı. |
| Sayfa eski görünüyor | Tarayıcı önbelleği: `Ctrl+F5`. |
| Konsolda CSP hatası | Supabase özel alan adı kullanıyorsanız HTML'deki CSP satırına ekleyin. |

## Bilinen sınırlamalar

- **Supabase ücretsiz plan**, 7 gün hiç kullanılmayan projeleri duraklatır. Etkinlikten önce panelden projenin aktif olduğunu kontrol edin.
- **Aynı kişinin tespiti ad + sınıf ile yapılır.** Biri farklı bir ad yazarak ikinci kez kayıt olabilir. Buna karşı kayıt kodu, kayıt kapatma ve yönetici silme araçları vardır. Hesapsız bir sistemde kesin kimlik doğrulaması mümkün değildir.
- **Kayıt kodu bir paylaşılan parola gibidir.** Etkinlik sırasında sözlü paylaşın ve en az 8–10 karakterli bir kod seçin.
- **Önceki Claude sürümündeki kayıtlar** otomatik olarak aktarılmaz. Gerekirse eski sürümden alınan Excel listesindeki kişiler katılımcı formuyla yeniden kaydedilebilir.
- **Sayfalar canlı güncellenmez.** Yönetici paneli 20 saniyede bir yenilenir.

---

Lisanslar:

- **Poppins:** SIL Open Font License 1.1 (Google Fonts).
- **supabase-js:** MIT.
- **SheetJS Community Edition:** Apache 2.0.
- **Logolar:** Munzur Gastronomi Kulübü ve Kırılgan Zincir projesine aittir.
