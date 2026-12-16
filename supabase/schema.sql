-- =====================================================================
--  KIRILGAN ZİNCİR – AKTÖR BELİRLEME SİSTEMİ
--  Supabase veritabanı kurulumu (PostgreSQL 15+)
--
--  Supabase panelinde: SQL Editor → New query → bu dosyanın tamamını
--  yapıştırın → Run. Dosya tekrar çalıştırılabilir (idempotent); mevcut
--  kayıtları silmez.
--
--  kz_config() içindeki kural yapılandırması tools/config.json dosyasından
--  gelir. Kuralları değiştirmek için tools/config.json dosyasını düzenleyip
--  "node tools/build.mjs" çalıştırın (js/assignment.js de güncellenir).
--
--  Güvenlik modeli
--  • Katılımcılar hesap açmaz; yalnızca register_participant(),
--    get_public_status() ve get_my_registration() fonksiyonlarını
--    çağırabilir. Tablolara doğrudan erişimleri yoktur.
--  • Puanlama ve aktör ataması sunucuda yapılır; istemcinin gönderdiği
--    puan ya da aktör kabul edilmez.
--  • Yöneticiler Supabase Auth ile giriş yapar ve public.admins
--    tablosunda kayıtlı olmalıdır. Bütün yönetici işlemleri sunucuda
--    is_admin() ile denetlenir ve audit_log tablosuna yazılır.
--  • Kayıt ve yönetici değişiklikleri tek bir danışma kilidiyle
--    (advisory lock) sıraya alınır; kontenjan tetikleyicisi ikinci bir
--    güvence katmanıdır.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tablolar
-- ---------------------------------------------------------------------
create table if not exists public.admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.app_settings (
  id                 int primary key default 1 check (id = 1),
  registration_open  boolean not null default true,
  access_code_hash   text,
  logos              jsonb not null default '{}'::jsonb,
  updated_at         timestamptz not null default now()
);
insert into public.app_settings (id) values (1) on conflict (id) do nothing;

create sequence if not exists public.kz_reg_seq;

create table if not exists public.participants (
  id              uuid primary key default gen_random_uuid(),
  reg_no          int  not null unique default nextval('public.kz_reg_seq'),
  receipt         uuid not null unique default gen_random_uuid(),
  full_name       text not null check (char_length(full_name) between 3 and 80),
  class_name      text not null check (char_length(class_name) between 1 and 30),
  name_key        text not null unique,
  answers         jsonb not null check (jsonb_typeof(answers) = 'array'),
  scores          jsonb not null,
  choice_part     jsonb not null,
  text_part       jsonb not null,
  dims            jsonb not null,
  hits            jsonb not null default '[]'::jsonb,
  decision        text  not null,
  rank_order      text[] not null,
  first_choice    text not null check (first_choice in ('uretici','tedarikci','isletme','kamu','tuketici')),
  assigned        text not null check (assigned     in ('uretici','tedarikci','isletme','kamu','tuketici')),
  assignment_type text not null check (assignment_type in ('davranissal','kontenjan','manuel')),
  reason          text not null,
  source          text not null default 'katilimci' check (source in ('katilimci','yonetici')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
alter sequence public.kz_reg_seq owned by public.participants.reg_no;
create index if not exists participants_assigned_idx on public.participants (assigned);

create table if not exists public.audit_log (
  id             bigint generated always as identity primary key,
  at             timestamptz not null default now(),
  actor_kind     text not null check (actor_kind in ('katilimci','yonetici','sistem')),
  actor_user     uuid,
  actor_email    text,
  action         text not null,
  participant_id uuid,
  reg_no         int,
  summary        text not null,
  details        jsonb not null default '{}'::jsonb
);
create index if not exists audit_log_at_idx on public.audit_log (at desc);
create index if not exists audit_log_participant_idx on public.audit_log (participant_id);

-- ---------------------------------------------------------------------
-- 2. Kural yapılandırması ve yardımcı fonksiyonlar
-- ---------------------------------------------------------------------
create or replace function public.kz_config() returns jsonb
language sql immutable set search_path = public, pg_temp as
$kzcfg$ select '{"capacity":6,"actors":[{"id":"uretici","name":"Üretici","color":"#31c2ca","description":"Toprak, su ve emekle gıdanın ilk halkasını oluşturur; verim ile kaynakların korunması arasında denge kurar."},{"id":"tedarikci","name":"Tedarikçi","color":"#2f6fae","description":"Ürünü tarladan rafa taşır; stok, lojistik ve fiyat dalgalanmalarını yönetir."},{"id":"isletme","name":"Gıda İşletmesi","color":"#ef4444","description":"Maliyet, müşteri ve kaliteyi aynı anda gözetir; menü ve süreçleri koşullara uyarlar."},{"id":"kamu","name":"Kamu","color":"#8a9bb8","description":"Ortak yararı gözetir; kural koyar, denetler, kaynakların adil paylaşımını sağlar."},{"id":"tuketici","name":"Tüketici","color":"#0e8a91","description":"Bütçesi ve ihtiyaçlarıyla zincirin son halkasıdır; tercihleri bütün sistemi etkiler."}],"questions":[{"id":"s1","text":"Bir ürünün fiyatının yakında artacağını duydunuz. İhtiyacınızdan fazlasını alıp stok yapar mısınız?","hint":"Neden böyle davranacağınızı da yazabilirsiniz.","weights":{"evet":{"uretici":5,"tedarikci":40,"isletme":30,"kamu":0,"tuketici":10},"kararsiz":{"uretici":15,"tedarikci":15,"isletme":25,"kamu":20,"tuketici":15},"hayir":{"uretici":25,"tedarikci":0,"isletme":10,"kamu":30,"tuketici":35}}},{"id":"s2","text":"Yaşadığınız bölgede kuraklık başladı. Su kullanımına herkes için zorunlu sınırlar getirilmesini destekler misiniz?","hint":"Aklınızdan geçen koşulları ya da çekinceleri ekleyebilirsiniz.","weights":{"evet":{"uretici":0,"tedarikci":5,"isletme":20,"kamu":45,"tuketici":15},"kararsiz":{"uretici":10,"tedarikci":20,"isletme":25,"kamu":10,"tuketici":25},"hayir":{"uretici":45,"tedarikci":25,"isletme":10,"kamu":0,"tuketici":15}}}],"choices":[{"id":"evet","label":"Evet"},{"id":"kararsiz","label":"Kararsızım"},{"id":"hayir","label":"Hayır"}],"lexicon":[{"stems":["tarla","tarım","tarim","çiftçi","çiftlik","ekin","ekim","ekiyor","ekmek ek","hasat","gübre","tohum","toprak","sulama","sula","verim","rekolte","sera","hayvan","bahçe","fide","yetiştir","üretim","üretir","üretic","üret","mahsul","zirai","ilaçlama","nadas","köy"],"weights":{"uretici":10,"kamu":1}},{"stems":["stok","depo","lojistik","nakliye","taşı","kargo","dağıtım","dağıt","toptan","tedarik","sevkiyat","ihracat","ithalat","pazar","ticaret","tüccar","aracı","kâr","kar marj","spekül","fırsat","elde tut","satış","sat","envanter","soğuk hava","rafa","yatırım"],"weights":{"tedarikci":10,"isletme":2}},{"stems":["menü","menu","porsiyon","restoran","lokanta","kafe","mutfak","şef","müşteri","işletme","dükkan","dükkân","tarif","reçete","maliyet","gider","personel","çalışan","fire","israf","ziyan","kalite","hizmet","sipariş","esnaf","fiyat listesi","zam yap"],"weights":{"isletme":10,"tedarikci":1}},{"stems":["kural","yasa","kanun","düzenle","denetim","denetle","devlet","belediye","bakanlık","hükümet","kamu","toplum","herkes","ortak","adalet","adil","eşit","hakkı","hakları","politika","teşvik","sübvansiyon","destekle","yaptırım","ceza","zorunlu","kota","planlama","kriz","vatandaş","sosyal","dayanışma","kamu yararı"],"weights":{"kamu":10}},{"stems":["bütçe","ucuz","pahalı","indirim","alternatif","market","alışveriş","ihtiyac","ihtiyaç","aile","ailem","evim","cebim","maaş","harcama","tasarruf","idare et","kısarım","vazgeç","muadil","marka","tercih eder","satın al","alırım","almam","fiyata bak","geçim","öğrenci"],"weights":{"tuketici":10}},{"stems":["çevre","doğa","iklim","sürdürülebil","kuraklık","yeraltı","su kayna","ekosistem","karbon","gelecek nesil","toprağı koru","kirlilik","yeşil","geri dönüş","biyoçeşit"],"weights":{"kamu":4,"uretici":4,"tuketici":1}},{"stems":["fiyat","para","ekonomi","enflasyon","zam","maliyet","kazanç","zarar","risk","piyasa","talep","arz","rekabet","plan","strateji","önceden","tedbir"],"weights":{"tedarikci":3,"isletme":3,"tuketici":1}},{"stems":["ben ","benim","kendim","kendi ","şahsen","bireysel","özgür","kimseye"],"weights":{"tuketici":3,"tedarikci":1}},{"stems":["biz ","birlikte","toplumsal","insanlar","komşu","paylaş","yardımlaş","diğer","başkaları","vicdan","etik"],"weights":{"kamu":4,"tuketici":1}}],"dims":[{"id":"kaynak","name":"Kaynak kullanımı","lexRow":0},{"id":"ekonomik","name":"Ekonomik tercih","lexRow":6},{"id":"cevre","name":"Çevresel sorumluluk","lexRow":5},{"id":"bireysel","name":"Bireysel öncelik","lexRow":7},{"id":"toplumsal","name":"Toplumsal öncelik","lexRow":8}]}'::jsonb $kzcfg$;

create or replace function public.kz_capacity() returns int
language sql immutable set search_path = public, pg_temp as
$$ select (public.kz_config()->>'capacity')::int $$;

create or replace function public.kz_actor_ids() returns text[]
language sql immutable set search_path = public, pg_temp as
$$ select array(select a->>'id' from jsonb_array_elements(public.kz_config()->'actors') a) $$;

create or replace function public.kz_actor_name(p_id text) returns text
language sql immutable set search_path = public, pg_temp as
$$ select a->>'name' from jsonb_array_elements(public.kz_config()->'actors') a where a->>'id' = p_id $$;

-- Türkçe küçük/büyük harf (istemcideki lower()/niceName() ile aynı)
create or replace function public.kz_lower(t text) returns text
language sql immutable set search_path = public, pg_temp as
$$ select lower(translate(coalesce(t, ''), 'ÇĞIİÖŞÜÂÎÛ', 'çğıiöşüâîû')) $$;

create or replace function public.kz_upper(t text) returns text
language sql immutable set search_path = public, pg_temp as
$$ select upper(translate(coalesce(t, ''), 'çğıiöşüâîû', 'ÇĞIİÖŞÜÂÎÛ')) $$;

-- JavaScript \s ile aynı boşluk karakterleri
create or replace function public.kz_ws() returns text
language sql immutable set search_path = public, pg_temp as
$$ select '[\t\n\x0b\f\r \xa0\x1680\x2000-\x200a\x2028\x2029\x202f\x205f\x3000\xfeff]+' $$;

create or replace function public.kz_collapse(t text) returns text
language sql immutable set search_path = public, pg_temp as
$$ select btrim(regexp_replace(coalesce(t, ''), public.kz_ws(), ' ', 'g')) $$;

create or replace function public.kz_norm_name(t text) returns text
language sql immutable set search_path = public, pg_temp as
$$ select btrim(regexp_replace(regexp_replace(normalize(public.kz_lower(t), NFC),
          '[^a-zçğıöşüâîû0-9 ]+', ' ', 'g'), public.kz_ws(), ' ', 'g')) $$;

create or replace function public.kz_norm_class(t text) returns text
language sql immutable set search_path = public, pg_temp as
$$ select regexp_replace(normalize(public.kz_lower(t), NFC), '[^a-zçğıöşü0-9]+', '', 'g') $$;

create or replace function public.kz_nice_name(t text) returns text
language sql immutable set search_path = public, pg_temp as
$$ select coalesce(string_agg(public.kz_upper(left(w, 1)) || substr(w, 2), ' ' order by n), '')
     from regexp_split_to_table(public.kz_collapse(t), ' ') with ordinality as x(w, n) where w <> '' $$;

create or replace function public.kz_js_round(x double precision) returns double precision
language sql immutable set search_path = public, pg_temp as
$$ select floor(x + 0.5) $$;

create or replace function public.kz_round1(x double precision) returns double precision
language sql immutable set search_path = public, pg_temp as
$$ select floor(x * 10 + 0.5) / 10 $$;

-- ---------------------------------------------------------------------
-- 3. Metin analizi (anahtar kelime eşleştirme, kural tabanlı)
-- ---------------------------------------------------------------------
create or replace function public.kz_analyze(p_text text) returns jsonb
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  cfg    jsonb := public.kz_config();
  ids    text[] := public.kz_actor_ids();
  neg_re text := '(değil|asla|hiç|hiçbir|karşıyım|istemem|istemiyorum|sanmıyorum|düşünmüyorum|katılmıyorum|yapmam|etmem|almam|desteklemem|[a-zçğıöşü]{2,}m[ae]m(?![a-zçğıöşü])|[a-zçğıöşü]{2,}m[ae]z(d[ıi]m|s[ıi]n|l[ae]r)?(?![a-zçğıöşü])|[a-zçğıöşü]{2,}m[ıiuü]yor)';
  hedge_re text := '(^|[^a-zçğıöşü])(belki|emin değil|duruma göre|bilmiyorum|bağlı|tartışılır|bazen|ama|fakat|ancak|kararsız)(?![a-zçğıöşü])';
  t text; s text; padded text; stem text; hit text;
  sentences text[];
  acc double precision[] := array_fill(0::double precision, array[5]);
  dim_ids text[] := array(select d->>'id' from jsonb_array_elements(cfg->'dims') d);
  dim_rows int[] := array(select (d->>'lexRow')::int from jsonb_array_elements(cfg->'dims') d);
  dacc double precision[];
  hits text[] := '{}';
  mult double precision; n int; li int; di int; ai int; k text;
  row_ jsonb; nrows int := jsonb_array_length(cfg->'lexicon');
  words int := 0; hedge boolean := false;
  actor_obj jsonb := '{}'; dims_obj jsonb := '{}';
begin
  dacc := array_fill(0::double precision, array[coalesce(array_length(dim_ids, 1), 0)]);
  t := ' ' || regexp_replace(public.kz_lower(p_text), public.kz_ws(), ' ', 'g') || ' ';
  if btrim(t) <> '' then
    words := array_length(string_to_array(btrim(t), ' '), 1);
    hedge := t ~ hedge_re;
    sentences := regexp_split_to_array(t, '[.!?;\n]+');
    foreach s in array sentences loop
      continue when btrim(s) = '';
      mult := case when s ~ neg_re then 0.35 else 1 end;
      padded := ' ' || s || ' ';
      for li in 0 .. nrows - 1 loop
        row_ := cfg->'lexicon'->li;
        for stem in select jsonb_array_elements_text(row_->'stems') loop
          continue when strpos(padded, stem) = 0;
          select count(*) into n from regexp_matches(padded,
            '(^|[^a-zçğıöşüâîû])' || regexp_replace(stem, '([.*+?^${}()|\[\]\\])', '\\\1', 'g'), 'g');
          continue when n = 0;
          n := least(n, 3);
          for k in select jsonb_object_keys(row_->'weights') loop
            ai := array_position(ids, k);
            acc[ai] := acc[ai] + (row_->'weights'->>k)::double precision * n * mult;
          end loop;
          for di in 1 .. coalesce(array_length(dim_ids, 1), 0) loop
            if dim_rows[di] = li then dacc[di] := dacc[di] + n * mult; end if;
          end loop;
          hit := btrim(stem);
          if not (hit = any(hits)) then hits := hits || hit; end if;
        end loop;
      end loop;
    end loop;
  end if;
  for ai in 1 .. 5 loop actor_obj := actor_obj || jsonb_build_object(ids[ai], acc[ai]); end loop;
  for di in 1 .. coalesce(array_length(dim_ids, 1), 0) loop dims_obj := dims_obj || jsonb_build_object(dim_ids[di], dacc[di]); end loop;
  return jsonb_build_object('actor', actor_obj, 'dims', dims_obj, 'hits', to_jsonb(hits),
                            'words', words, 'hedge', hedge);
end $$;

-- ---------------------------------------------------------------------
-- 4. Puanlama (0–100) ve sıralama / atama
-- ---------------------------------------------------------------------
create or replace function public.kz_score(p_answers jsonb) returns jsonb
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  cfg jsonb := public.kz_config();
  ids text[] := public.kz_actor_ids();
  dim_ids text[] := array(select d->>'id' from jsonb_array_elements(cfg->'dims') d);
  choice double precision[] := array_fill(0::double precision, array[5]);
  raw    double precision[] := array_fill(0::double precision, array[5]);
  txt    double precision[] := array_fill(0::double precision, array[5]);
  dacc   double precision[];
  hits text[] := '{}'; h text;
  hedges int := 0; words int := 0;
  q jsonb; a jsonb; an jsonb; ch text; i int; ai int; di int;
  max_raw double precision := 0; intensity double precision;
  scores jsonb := '{}'; choice_obj jsonb := '{}'; text_obj jsonb := '{}'; dims_obj jsonb := '{}';
  c0 text; c1 text; decision text := 'Dengeli';
begin
  dacc := array_fill(0::double precision, array[coalesce(array_length(dim_ids, 1), 0)]);
  for i in 0 .. jsonb_array_length(cfg->'questions') - 1 loop
    q := cfg->'questions'->i;
    a := coalesce(p_answers->i, '{}'::jsonb);
    ch := nullif(a->>'choice', '');
    if ch is not null and (q->'weights') ? ch then
      for ai in 1 .. 5 loop choice[ai] := choice[ai] + (q->'weights'->ch->>ids[ai])::double precision; end loop;
    end if;
    an := public.kz_analyze(a->>'text');
    for ai in 1 .. 5 loop raw[ai] := raw[ai] + (an->'actor'->>ids[ai])::double precision; end loop;
    for di in 1 .. coalesce(array_length(dim_ids, 1), 0) loop dacc[di] := dacc[di] + (an->'dims'->>dim_ids[di])::double precision; end loop;
    for h in select jsonb_array_elements_text(an->'hits') loop
      if not (h = any(hits)) then hits := hits || h; end if;
    end loop;
    if (an->>'hedge')::boolean then hedges := hedges + 1; end if;
    words := words + (an->>'words')::int;
  end loop;
  for ai in 1 .. 5 loop max_raw := greatest(max_raw, raw[ai]); end loop;
  -- PostgreSQL çok küçük exp() sonucunda hata verir; JavaScript 0 döndürür. 700'ün üstünde sonuç her ikisinde de 1'dir.
  intensity := case when max_raw / 22 > 700 then 1 else 1 - exp(-max_raw / 22) end;
  for ai in 1 .. 5 loop
    txt[ai] := case when max_raw > 0 then 40 * intensity * greatest(0, raw[ai]) / max_raw else 0 end;
  end loop;
  if hedges > 0 then
    txt[array_position(ids, 'isletme')]  := txt[array_position(ids, 'isletme')]  + 3 * hedges;
    txt[array_position(ids, 'tuketici')] := txt[array_position(ids, 'tuketici')] + 2 * hedges;
  end if;
  for ai in 1 .. 5 loop
    scores     := scores     || jsonb_build_object(ids[ai], greatest(0, least(100, public.kz_js_round((choice[ai] + txt[ai]) * 100 / 110)))::int);
    choice_obj := choice_obj || jsonb_build_object(ids[ai], choice[ai]);
    text_obj   := text_obj   || jsonb_build_object(ids[ai], public.kz_round1(txt[ai]));
  end loop;
  for di in 1 .. coalesce(array_length(dim_ids, 1), 0) loop
    dims_obj := dims_obj || jsonb_build_object(dim_ids[di], public.kz_round1(dacc[di]));
  end loop;
  c0 := p_answers->0->>'choice'; c1 := p_answers->1->>'choice';
  if exists (select 1 from jsonb_array_elements(p_answers) e where e->>'choice' = 'kararsiz') or hedges > 0 then
    decision := 'Temkinli / koşullara bağlı';
  end if;
  if c0 = 'evet' then decision := 'Planlı / önleyici'; end if;
  if c0 = 'hayir' and c1 = 'evet' then decision := 'İlkeli / ortak yarar odaklı'; end if;
  return jsonb_build_object('scores', scores, 'choicePart', choice_obj, 'textPart', text_obj,
    'dims', dims_obj, 'hits', to_jsonb(hits[1:20]), 'words', words, 'decision', decision);
end $$;

-- Sıralama: puan ↓, metin katkısı ↓, boş kontenjan ↓, sabit aktör sırası
create or replace function public.kz_rank(p_result jsonb, p_counts jsonb) returns text[]
language sql immutable set search_path = public, pg_temp as $$
  select array(
    select id from unnest(public.kz_actor_ids()) with ordinality as a(id, ord)
    order by (p_result->'scores'->>id)::int desc,
             round((p_result->'textPart'->>id)::numeric, 1) desc,
             public.kz_capacity() - coalesce((p_counts->>id)::int, 0) desc,
             ord asc)
$$;

create or replace function public.kz_assign(p_result jsonb, p_counts jsonb) returns jsonb
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  ord text[] := public.kz_rank(p_result, p_counts);
  first_ text := ord[1]; i int; id text; skipped text;
begin
  for i in 1 .. array_length(ord, 1) loop
    id := ord[i];
    if coalesce((p_counts->>id)::int, 0) < public.kz_capacity() then
      if i = 1 then
        return jsonb_build_object('first', first_, 'assigned', id, 'order', to_jsonb(ord), 'type', 'davranissal',
          'reason', 'Kurallara göre en yüksek uygunluk puanı ' || public.kz_actor_name(id) || ' (' || (p_result->'scores'->>id) || '/100). Kontenjan uygun olduğu için doğrudan atandı.');
      end if;
      select string_agg(public.kz_actor_name(s) || ' (' || (p_result->'scores'->>s) || ')', ', ' order by n)
        into skipped from unnest(ord[1:i-1]) with ordinality as x(s, n);
      return jsonb_build_object('first', first_, 'assigned', id, 'order', to_jsonb(ord), 'type', 'kontenjan',
        'reason', 'İlk tercih ' || public.kz_actor_name(first_) || ' (' || (p_result->'scores'->>first_) || '/100) idi. Dolu kontenjan nedeniyle atlanan: ' || skipped
          || '. Boş kontenjanı olan en uygun aktör ' || public.kz_actor_name(id) || ' (' || (p_result->'scores'->>id) || '/100) atandı.');
    end if;
  end loop;
  return null;
end $$;

create or replace function public.kz_counts(p_exclude uuid default null) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(a.id, coalesce(c.n, 0)), '{}'::jsonb)
  from unnest(public.kz_actor_ids()) as a(id)
  left join (select assigned, count(*)::int n from public.participants
             where p_exclude is null or id <> p_exclude group by assigned) c on c.assigned = a.id
$$;

-- ---------------------------------------------------------------------
-- 5. Doğrulama
-- ---------------------------------------------------------------------
create or replace function public.kz_clean_person(p_full_name text, p_class_name text) returns jsonb
language plpgsql immutable set search_path = public, pg_temp as $$
declare n text := public.kz_nice_name(p_full_name); c text := public.kz_upper(public.kz_collapse(p_class_name));
begin
  if p_full_name is null or char_length(p_full_name) > 200 or char_length(n) > 80 then raise exception 'KZ_INVALID:Ad soyad en fazla 80 karakter olabilir.'; end if;
  if coalesce(array_length(string_to_array(public.kz_norm_name(n), ' '), 1), 0) < 2 or char_length(n) < 3 then
    raise exception 'KZ_INVALID:Lütfen adınızı ve soyadınızı birlikte yazın.';
  end if;
  if p_class_name is null or char_length(p_class_name) > 100 or char_length(c) > 30 then raise exception 'KZ_INVALID:Sınıf bilgisi en fazla 30 karakter olabilir.'; end if;
  if public.kz_norm_class(c) = '' then raise exception 'KZ_INVALID:Lütfen sınıf bilginizi yazın.'; end if;
  return jsonb_build_object('name', n, 'class', c, 'key', public.kz_norm_name(n) || '|' || public.kz_norm_class(c));
end $$;

create or replace function public.kz_clean_answers(p_answers jsonb) returns jsonb
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  cfg jsonb := public.kz_config(); nq int := jsonb_array_length(cfg->'questions');
  out_ jsonb := '[]'; a jsonb; ch text; tx text; i int;
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) <> nq then
    raise exception 'KZ_INVALID:Bütün soruları yanıtlayın.';
  end if;
  for i in 0 .. nq - 1 loop
    a := p_answers->i;
    if jsonb_typeof(a) <> 'object' then raise exception 'KZ_INVALID:Geçersiz yanıt biçimi.'; end if;
    if a ? 'choice' and jsonb_typeof(a->'choice') not in ('string', 'null') then raise exception 'KZ_INVALID:Geçersiz seçenek.'; end if;
    if a ? 'text' and jsonb_typeof(a->'text') not in ('string', 'null') then raise exception 'KZ_INVALID:Geçersiz açıklama.'; end if;
    ch := nullif(a->>'choice', '');
    tx := coalesce(a->>'text', '');
    if ch is not null and ch not in ('evet', 'kararsiz', 'hayir') then raise exception 'KZ_INVALID:Geçersiz seçenek.'; end if;
    if char_length(tx) > 20000 then raise exception 'KZ_INVALID:Soru % açıklaması çok uzun (en fazla 20.000 karakter).', i + 1; end if;
    tx := regexp_replace(tx, '[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]', '', 'g');
    if ch is null and public.kz_collapse(tx) = '' then
      raise exception 'KZ_INVALID:Soru % için bir seçenek işaretleyin ya da düşüncenizi yazın.', i + 1;
    end if;
    out_ := out_ || jsonb_build_array(jsonb_build_object('q', cfg->'questions'->i->>'id', 'choice', ch, 'text', btrim(tx)));
  end loop;
  return out_;
end $$;

-- Kontenjan güvencesi (danışma kilidinin yanında ikinci katman)
create or replace function public.kz_enforce_capacity() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if (select count(*) from public.participants where assigned = new.assigned and id <> new.id) >= public.kz_capacity() then
    raise exception 'KZ_CAPACITY';
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.participants) >= public.kz_capacity() * cardinality(public.kz_actor_ids()) then
    raise exception 'KZ_FULL';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists participants_capacity on public.participants;
create trigger participants_capacity before insert or update on public.participants
  for each row execute function public.kz_enforce_capacity();

-- ---------------------------------------------------------------------
-- 6. Yetki
-- ---------------------------------------------------------------------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() is not null and exists (select 1 from public.admins where user_id = auth.uid())
$$;

create or replace function public.kz_require_admin() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare e text;
begin
  if not public.is_admin() then raise exception 'KZ_FORBIDDEN'; end if;
  select email into e from auth.users where id = auth.uid();
  return jsonb_build_object('id', auth.uid(), 'email', e);
end $$;

create or replace function public.kz_lock() returns void
language sql volatile set search_path = public, pg_temp as
$$ select pg_advisory_xact_lock(724240001) $$;

create or replace function public.kz_log(p_kind text, p_admin jsonb, p_action text, p_pid uuid, p_reg int, p_summary text, p_details jsonb)
returns void language sql volatile security definer set search_path = public, pg_temp as $$
  insert into public.audit_log (actor_kind, actor_user, actor_email, action, participant_id, reg_no, summary, details)
  values (p_kind, (p_admin->>'id')::uuid, p_admin->>'email', p_action, p_pid, p_reg, p_summary, coalesce(p_details, '{}'::jsonb))
$$;

-- ---------------------------------------------------------------------
-- 7. Katılımcı fonksiyonları (hesapsız erişim)
-- ---------------------------------------------------------------------
create or replace function public.get_public_status() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'registration_open', s.registration_open,
    'code_required', s.access_code_hash is not null,
    'total', (select count(*) from public.participants),
    'capacity_total', public.kz_capacity() * cardinality(public.kz_actor_ids()),
    'remaining', public.kz_capacity() * cardinality(public.kz_actor_ids()) - (select count(*) from public.participants),
    'logos', s.logos)
  from public.app_settings s where s.id = 1
$$;

create or replace function public.register_participant(p_full_name text, p_class_name text, p_answers jsonb, p_access_code text default null)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  person jsonb; ans jsonb; res jsonb; asg jsonb; st public.app_settings; total int;
  new_id uuid; new_reg int; new_receipt uuid;
begin
  person := public.kz_clean_person(p_full_name, p_class_name);
  ans := public.kz_clean_answers(p_answers);
  select * into st from public.app_settings where id = 1;
  if not st.registration_open then raise exception 'KZ_CLOSED'; end if;
  if st.access_code_hash is not null and
     (p_access_code is null or encode(sha256(convert_to(btrim(p_access_code), 'UTF8')), 'hex') <> st.access_code_hash) then
    raise exception 'KZ_CODE';
  end if;
  res := public.kz_score(ans);              -- kilitten önce: uzun metinler sırayı bekletmesin
  perform public.kz_lock();
  select count(*) into total from public.participants;
  if total >= public.kz_capacity() * cardinality(public.kz_actor_ids()) then raise exception 'KZ_FULL'; end if;
  if exists (select 1 from public.participants where name_key = person->>'key') then raise exception 'KZ_DUPLICATE'; end if;
  asg := public.kz_assign(res, public.kz_counts(null));
  if asg is null then raise exception 'KZ_FULL'; end if;
  insert into public.participants (full_name, class_name, name_key, answers, scores, choice_part, text_part, dims, hits,
      decision, rank_order, first_choice, assigned, assignment_type, reason, source)
  values (person->>'name', person->>'class', person->>'key', ans, res->'scores', res->'choicePart', res->'textPart', res->'dims',
      res->'hits', res->>'decision', array(select jsonb_array_elements_text(asg->'order')),
      asg->>'first', asg->>'assigned', asg->>'type', asg->>'reason', 'katilimci')
  returning id, reg_no, receipt into new_id, new_reg, new_receipt;
  perform public.kz_log('katilimci', null, 'kayit', new_id, new_reg,
    'Kayıt oluşturuldu. ' || (asg->>'reason'),
    jsonb_build_object('assigned', asg->>'assigned', 'first_choice', asg->>'first', 'type', asg->>'type'));
  return jsonb_build_object('reg_no', new_reg, 'receipt', new_receipt, 'actor', asg->>'assigned',
                            'full_name', person->>'name', 'class_name', person->>'class');
end $$;

create or replace function public.get_my_registration(p_receipt uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('reg_no', reg_no, 'actor', assigned, 'full_name', full_name, 'class_name', class_name)
  from public.participants where receipt = p_receipt
$$;

-- ---------------------------------------------------------------------
-- 8. Yönetici fonksiyonları (her biri sunucuda is_admin() denetler)
-- ---------------------------------------------------------------------
create or replace function public.admin_update_participant(p_id uuid, p_full_name text, p_class_name text, p_answers jsonb,
    p_reassign boolean default false, p_note text default null)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  adm jsonb := public.kz_require_admin();
  person jsonb := public.kz_clean_person(p_full_name, p_class_name);
  ans jsonb := public.kz_clean_answers(p_answers);
  res jsonb := public.kz_score(ans);
  cur public.participants; cnt jsonb; asg jsonb; ord text[]; first_ text;
  new_assigned text; new_type text; new_reason text; changes text[] := '{}';
  note text := left(public.kz_collapse(p_note), 500);
begin
  perform public.kz_lock();
  select * into cur from public.participants where id = p_id for update;
  if not found then raise exception 'KZ_NOT_FOUND'; end if;
  if exists (select 1 from public.participants where name_key = person->>'key' and id <> p_id) then raise exception 'KZ_DUPLICATE'; end if;
  if cur.full_name <> person->>'name' then changes := changes || 'ad soyad'::text; end if;
  if cur.class_name <> person->>'class' then changes := changes || 'sınıf'::text; end if;
  if cur.answers <> ans then changes := changes || 'yanıtlar'::text; end if;
  cnt := public.kz_counts(p_id);
  if p_reassign then
    asg := public.kz_assign(res, cnt);
    if asg is null then raise exception 'KZ_CAPACITY'; end if;
    ord := array(select jsonb_array_elements_text(asg->'order'));
    first_ := asg->>'first'; new_assigned := asg->>'assigned'; new_type := asg->>'type';
    new_reason := (asg->>'reason') || ' (Yönetici düzenlemesinden sonra yeniden atandı.)';
    changes := changes || 'yeniden atama'::text;
  else
    ord := public.kz_rank(res, cnt); first_ := ord[1]; new_assigned := cur.assigned;
    if cur.assignment_type = 'manuel' or new_assigned <> first_ then
      new_type := 'manuel';
      new_reason := 'Yönetici kaydı düzenledi ve mevcut atamayı korudu: ' || public.kz_actor_name(new_assigned)
        || '. Güncel yanıtlara göre ilk tercih ' || public.kz_actor_name(first_) || ' (' || (res->'scores'->>first_) || '/100).';
    else
      new_type := 'davranissal';
      new_reason := 'Kurallara göre en yüksek uygunluk puanı ' || public.kz_actor_name(first_) || ' (' || (res->'scores'->>first_)
        || '/100). Düzenlemeden sonra da ilk tercihle aynı aktörde.';
    end if;
  end if;
  if note <> '' then new_reason := new_reason || ' Not: ' || note; end if;
  if cardinality(changes) = 0 then return jsonb_build_object('changed', false); end if;
  update public.participants set full_name = person->>'name', class_name = person->>'class', name_key = person->>'key',
    answers = ans, scores = res->'scores', choice_part = res->'choicePart', text_part = res->'textPart', dims = res->'dims',
    hits = res->'hits', decision = res->>'decision', rank_order = ord, first_choice = first_,
    assigned = new_assigned, assignment_type = new_type, reason = new_reason
  where id = p_id;
  perform public.kz_log('yonetici', adm, 'duzenleme', p_id, cur.reg_no,
    'Kayıt düzenlendi (' || array_to_string(changes, ', ') || '). ' || new_reason,
    jsonb_build_object('before', jsonb_build_object('full_name', cur.full_name, 'class_name', cur.class_name, 'answers', cur.answers,
                         'assigned', cur.assigned, 'first_choice', cur.first_choice),
                       'after', jsonb_build_object('full_name', person->>'name', 'class_name', person->>'class', 'answers', ans,
                         'assigned', new_assigned, 'first_choice', first_)));
  return jsonb_build_object('changed', true, 'assigned', new_assigned, 'first_choice', first_);
end $$;

create or replace function public.admin_change_actor(p_id uuid, p_actor text, p_note text default null)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare adm jsonb := public.kz_require_admin(); cur public.participants; reason_ text;
        note text := left(public.kz_collapse(p_note), 500);
begin
  if not (p_actor = any(public.kz_actor_ids())) then raise exception 'KZ_INVALID:Geçersiz aktör.'; end if;
  perform public.kz_lock();
  select * into cur from public.participants where id = p_id for update;
  if not found then raise exception 'KZ_NOT_FOUND'; end if;
  if cur.assigned = p_actor then raise exception 'KZ_INVALID:Katılımcı zaten bu aktörde.'; end if;
  if coalesce((public.kz_counts(p_id)->>p_actor)::int, 0) >= public.kz_capacity() then raise exception 'KZ_CAPACITY'; end if;
  reason_ := 'Yönetici tarafından manuel olarak ' || public.kz_actor_name(cur.assigned) || ' → ' || public.kz_actor_name(p_actor)
    || ' değiştirildi' || case when note <> '' then ' (' || note || ')' else '' end
    || '. Kurallara göre ilk tercih: ' || public.kz_actor_name(cur.first_choice) || ' (' || (cur.scores->>cur.first_choice) || '/100).';
  update public.participants set assigned = p_actor, assignment_type = 'manuel', reason = reason_ where id = p_id;
  perform public.kz_log('yonetici', adm, 'manuel_atama', p_id, cur.reg_no, reason_,
    jsonb_build_object('from', cur.assigned, 'to', p_actor, 'note', note));
  return jsonb_build_object('assigned', p_actor);
end $$;

create or replace function public.admin_delete_participant(p_id uuid, p_confirm_reg_no int)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare adm jsonb := public.kz_require_admin(); cur public.participants;
begin
  perform public.kz_lock();
  select * into cur from public.participants where id = p_id for update;
  if not found then raise exception 'KZ_NOT_FOUND'; end if;
  if cur.reg_no <> p_confirm_reg_no then raise exception 'KZ_INVALID:Onay için kayıt numarası eşleşmedi.'; end if;
  delete from public.participants where id = p_id;
  perform public.kz_log('yonetici', adm, 'silme', p_id, cur.reg_no,
    'Kayıt silindi: ' || cur.full_name || ' (' || cur.class_name || '), ' || public.kz_actor_name(cur.assigned) || '.',
    jsonb_build_object('full_name', cur.full_name, 'class_name', cur.class_name, 'assigned', cur.assigned));
  return jsonb_build_object('deleted', true);
end $$;

create or replace function public.admin_reset_all(p_confirm text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare adm jsonb := public.kz_require_admin(); n int;
begin
  if p_confirm is distinct from 'SIFIRLA' then raise exception 'KZ_INVALID:Onay metni hatalı.'; end if;
  perform public.kz_lock();
  select count(*) into n from public.participants;
  delete from public.participants;
  perform setval('public.kz_reg_seq', 1, false);
  perform public.kz_log('yonetici', adm, 'sifirlama', null, null, 'Bütün kayıtlar silindi (' || n || ' kayıt). Kayıt numaraları 1''den başlayacak.', jsonb_build_object('count', n));
  return jsonb_build_object('deleted', n);
end $$;

create or replace function public.admin_update_settings(p_patch jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  adm jsonb := public.kz_require_admin();
  st public.app_settings; k text; v jsonb; logos_ jsonb; changes text[] := '{}';
  slots text[] := array['club_light','club_dark','project_light','project_dark','joint_light','joint_dark'];
begin
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then raise exception 'KZ_INVALID:Geçersiz ayar.'; end if;
  for k in select jsonb_object_keys(p_patch) loop
    if k not in ('registration_open', 'access_code', 'logos') then raise exception 'KZ_INVALID:Bilinmeyen ayar: %', k; end if;
  end loop;
  perform public.kz_lock();
  select * into st from public.app_settings where id = 1 for update;
  if p_patch ? 'registration_open' then
    if jsonb_typeof(p_patch->'registration_open') <> 'boolean' then raise exception 'KZ_INVALID:Geçersiz kayıt durumu.'; end if;
    st.registration_open := (p_patch->>'registration_open')::boolean;
    changes := changes || (case when st.registration_open then 'kayıt açıldı' else 'kayıt kapatıldı' end)::text;
  end if;
  if p_patch ? 'access_code' then
    if jsonb_typeof(p_patch->'access_code') = 'null' or btrim(p_patch->>'access_code') = '' then
      st.access_code_hash := null; changes := changes || 'kayıt kodu kaldırıldı'::text;
    else
      if char_length(btrim(p_patch->>'access_code')) not between 6 and 64 then raise exception 'KZ_INVALID:Kayıt kodu 6–64 karakter olmalı.'; end if;
      st.access_code_hash := encode(sha256(convert_to(btrim(p_patch->>'access_code'), 'UTF8')), 'hex');
      changes := changes || 'kayıt kodu değiştirildi'::text;
    end if;
  end if;
  if p_patch ? 'logos' then
    if jsonb_typeof(p_patch->'logos') <> 'object' then raise exception 'KZ_INVALID:Geçersiz logo ayarı.'; end if;
    logos_ := st.logos;
    for k, v in select * from jsonb_each(p_patch->'logos') loop
      if not (k = any(slots)) then raise exception 'KZ_INVALID:Bilinmeyen logo alanı: %', k; end if;
      if jsonb_typeof(v) = 'null' then logos_ := logos_ - k;
      elsif jsonb_typeof(v) = 'string' and (v #>> '{}') ~ '^logos/[A-Za-z0-9_-]{1,40}/[A-Za-z0-9._-]{1,120}$' then logos_ := logos_ || jsonb_build_object(k, v #>> '{}');
      else raise exception 'KZ_INVALID:Geçersiz logo yolu.'; end if;
      changes := changes || ('logo: ' || k);
    end loop;
    st.logos := logos_;
  end if;
  update public.app_settings set registration_open = st.registration_open, access_code_hash = st.access_code_hash,
    logos = st.logos, updated_at = now() where id = 1;
  perform public.kz_log('yonetici', adm, 'ayar', null, null, 'Ayarlar güncellendi: ' || array_to_string(changes, ', ') || '.', jsonb_build_object('keys', changes));
  return jsonb_build_object('registration_open', st.registration_open, 'code_required', st.access_code_hash is not null, 'logos', st.logos);
end $$;

create or replace function public.admin_get_settings() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare st public.app_settings;
begin
  perform public.kz_require_admin();
  select * into st from public.app_settings where id = 1;
  return jsonb_build_object('registration_open', st.registration_open, 'code_required', st.access_code_hash is not null,
                            'logos', st.logos, 'updated_at', st.updated_at);
end $$;

-- ---------------------------------------------------------------------
-- 9. Satır düzeyi güvenlik (RLS) ve izinler
-- ---------------------------------------------------------------------
alter table public.participants enable row level security;
alter table public.audit_log    enable row level security;
alter table public.app_settings enable row level security;
alter table public.admins       enable row level security;

drop policy if exists "kz admin okur" on public.participants;
create policy "kz admin okur" on public.participants for select to authenticated using (public.is_admin());
drop policy if exists "kz admin okur" on public.audit_log;
create policy "kz admin okur" on public.audit_log for select to authenticated using (public.is_admin());
drop policy if exists "kz kendi kaydi" on public.admins;
create policy "kz kendi kaydi" on public.admins for select to authenticated using (user_id = auth.uid());
-- app_settings için politika yok: okuma get_public_status() / admin_get_settings() üzerinden.

revoke all on public.participants, public.audit_log, public.app_settings, public.admins from public, anon, authenticated;
revoke all on sequence public.kz_reg_seq from public, anon, authenticated;
grant select on public.participants, public.audit_log, public.admins to authenticated;

-- Fonksiyon izinleri: önce hepsini kapat, sonra yalnızca gerekenleri aç
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'kz\_%' or p.proname in
             ('is_admin','get_public_status','register_participant','get_my_registration','admin_update_participant',
              'admin_change_actor','admin_delete_participant','admin_reset_all','admin_update_settings','admin_get_settings'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
grant execute on function public.get_public_status()                              to anon, authenticated;
grant execute on function public.register_participant(text, text, jsonb, text)    to anon, authenticated;
grant execute on function public.get_my_registration(uuid)                        to anon, authenticated;
grant execute on function public.is_admin()                                       to authenticated;
grant execute on function public.admin_update_participant(uuid, text, text, jsonb, boolean, text) to authenticated;
grant execute on function public.admin_change_actor(uuid, text, text)            to authenticated;
grant execute on function public.admin_delete_participant(uuid, int)             to authenticated;
grant execute on function public.admin_reset_all(text)                           to authenticated;
grant execute on function public.admin_update_settings(jsonb)                    to authenticated;
grant execute on function public.admin_get_settings()                            to authenticated;

-- ---------------------------------------------------------------------
-- 10. Logo deposu (Supabase Storage)
--     Herkes okuyabilir (logolar kamuya açıktır); yalnızca yöneticiler
--     yükler/siler. En fazla 2 MB, yalnızca PNG / JPEG / WEBP.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 2097152,
  allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

drop policy if exists "kz logo yukle" on storage.objects;
create policy "kz logo yukle" on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and public.is_admin());
drop policy if exists "kz logo guncelle" on storage.objects;
create policy "kz logo guncelle" on storage.objects for update to authenticated
  using (bucket_id = 'logos' and public.is_admin()) with check (bucket_id = 'logos' and public.is_admin());
drop policy if exists "kz logo sil" on storage.objects;
create policy "kz logo sil" on storage.objects for delete to authenticated
  using (bucket_id = 'logos' and public.is_admin());
drop policy if exists "kz logo listele" on storage.objects;
create policy "kz logo listele" on storage.objects for select to authenticated
  using (bucket_id = 'logos' and public.is_admin());

-- is_admin() storage politikalarında authenticated rolüyle çağrılır
grant execute on function public.is_admin() to authenticated;

-- =====================================================================
-- Kurulum bitti. Yönetici eklemek için README.md → "Yönetici hesabı".
-- =====================================================================
