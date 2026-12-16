// Yönetici paneli
import { $, $$, h, clear, toast, confirmDialog, fmtDate } from "./dom.js";
import { configured, libraryMissing, authLinkType, LIBRARY_MESSAGE, supabase, rpc, select, toAppError, applyLogos, guardLogos, logoUrl, LOGO_SLOTS, LOGO_VARIANTS } from "./database.js";
import { currentSession, signIn, signOut, isAdmin, onAuthChange, setPassword, sendReset } from "./auth.js";
import { ACTORS, QUESTIONS, CHOICES, CAPACITY, TOTAL_CAPACITY, DIMS, actor, normName, validatePerson, validateAnswers, MAX_TEXT } from "./assignment.js";
import { exportCSV, exportXLSX, TYPE } from "./export.js";

const CH = Object.fromEntries(CHOICES.map(c => [c.id, c.label]));
const ACTION = { kayit: "Kayıt", duzenleme: "Düzenleme", manuel_atama: "Manuel aktör değişikliği", silme: "Silme", ayar: "Ayarlar", sifirlama: "Sıfırlama" };
const S = { participants: [], log: [], settings: null, selected: null, drawerMode: "view", loaded: false, timer: null, email: "", needPassword: false };

/* ---------- Genel ---------- */
function show(view) {
  for (const v of ["login", "setpass", "denied", "app"]) $("#view-" + v).hidden = v !== view;
  $("#who").hidden = view === "login";
}
function notice(text, retry) {
  const n = $("#notice");
  if (!text) { n.hidden = true; clear(n); return; }
  clear(n, h("div.alert.alert-error", { role: "alert" }, text, retry ? h("div", h("button.btn.btn-sm", { type: "button", onclick: retry }, "Yeniden dene")) : null));
  n.hidden = false;
}
const counts = (list = S.participants, exclude = null) => {
  const c = Object.fromEntries(ACTORS.map(a => [a.id, 0]));
  list.forEach(p => { if (p.id !== exclude && c[p.assigned] != null) c[p.assigned]++; });
  return c;
};
const pill = id => { const a = actor(id); return a ? h("span.pill", h("i.dot", { style: { background: a.color } }), a.name) : "–"; };
const typeTag = t => h("span.tag" + (t === "kontenjan" ? ".tag-warn" : t === "manuel" ? ".tag-manual" : ""), TYPE[t] || t);
const no = n => String(n).padStart(3, "0");

async function handle(err, retry) {
  const e = toAppError(err);
  if (e.code === "AUTH" || e.code === "KZ_FORBIDDEN") { await boot(); toast(e.message); return; }
  if (retry) notice(e.message, retry); else toast(e.message);
}

/* ---------- Veri ---------- */
async function load(quiet = false) {
  try {
    const [participants, log, settings] = await Promise.all([
      select("participants", q => q.order("reg_no", { ascending: true })),
      select("audit_log", q => q.order("id", { ascending: false }).limit(1000)),
      rpc("admin_get_settings")
    ]);
    S.participants = participants; S.log = log; S.settings = settings; S.loaded = true;
    notice();
    $("#sync").textContent = "Son güncelleme: " + new Date().toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    render();
  } catch (err) {
    if (!quiet) handle(err, () => load());
    else $("#sync").textContent = "Bağlantı sorunu: veriler güncellenemedi. Sayfa açık kalabilir; yeniden denenecek.";
  }
}
function render() {
  applyLogos(S.settings?.logos, { project_light: $("#logo-project"), club_light: $("#logo-club") });
  renderOverview(); renderList(); renderLog(); renderSettings();
  if (S.selected && S.drawerMode === "view") {
    const p = S.participants.find(x => x.id === S.selected);
    if (p) renderDrawer(p); else closeDrawer();
  }
}

/* ---------- Sekmeler ---------- */
$$(".tabs [role=tab]").forEach(tab => tab.addEventListener("click", () => selectTab(tab.id)));
$(".tabs").addEventListener("keydown", e => {
  if (!["ArrowRight", "ArrowLeft"].includes(e.key)) return;
  const tabs = $$(".tabs [role=tab]"), i = tabs.indexOf(document.activeElement);
  if (i < 0) return;
  const next = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
  next.focus(); selectTab(next.id);
});
function selectTab(id) {
  $$(".tabs [role=tab]").forEach(t => {
    const on = t.id === id;
    t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1;
    $("#" + t.getAttribute("aria-controls")).hidden = !on;
  });
}

/* ---------- Genel bakış ---------- */
function renderOverview() {
  const c = counts(), total = S.participants.length;
  $("#k-total").textContent = `${total} / ${TOTAL_CAPACITY}`;
  $("#k-free").textContent = TOTAL_CAPACITY - total;
  $("#k-full").textContent = `${ACTORS.filter(a => c[a.id] >= CAPACITY).length} / ${ACTORS.length}`;
  $("#k-open").textContent = S.settings?.registration_open ? "Açık" : "Kapalı";
  clear($("#dist"), ACTORS.map(a => h("li",
    h("span.name", h("i.dot", { style: { background: a.color } }), a.name),
    h("span.seats", { role: "img", "aria-label": `${a.name}: ${c[a.id]} / ${CAPACITY}` },
      Array.from({ length: CAPACITY }, (_, i) => h("i", { style: i < c[a.id] ? { background: a.color } : {} }))),
    h("span.n", `${c[a.id]}/${CAPACITY}`, c[a.id] >= CAPACITY ? h("span.full", "Dolu") : null))));
  const shifted = S.participants.filter(p => p.assignment_type === "kontenjan").length;
  const manual = S.participants.filter(p => p.assignment_type === "manuel").length;
  $("#dist-note").textContent = total
    ? `${total - shifted - manual} katılımcı ilk tercihine, ${shifted} katılımcı kontenjan nedeniyle bir sonraki uygun aktöre yerleşti; ${manual} kayıt manuel değiştirildi.`
    : "Henüz kayıt yok.";
}

/* ---------- Katılımcı listesi ---------- */
$("#f-actor").append(...ACTORS.map(a => h("option", { value: a.id }, a.name)));
["#q", "#f-actor", "#f-type"].forEach(s => $(s).addEventListener("input", renderList));
function filtered() {
  const q = normName($("#q").value), fa = $("#f-actor").value, ft = $("#f-type").value;
  return S.participants.filter(p => (!fa || p.assigned === fa) && (!ft || p.assignment_type === ft)
    && (!q || normName(`${p.full_name} ${p.class_name} ${no(p.reg_no)} ${p.reg_no}`).includes(q)));
}
function renderList() {
  const list = filtered();
  clear($("#rows"), list.map(p => h("tr", {
      tabindex: 0, "aria-selected": p.id === S.selected ? "true" : "false", dataset: { id: p.id },
      onclick: () => openDrawer(p.id), onkeydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDrawer(p.id); } } },
    h("td.c-no.num", no(p.reg_no)), h("td.c-name", h("b", p.full_name)), h("td.c-class", p.class_name),
    h("td.c-actor", pill(p.assigned)), h("td.c-first", pill(p.first_choice)), h("td.c-type", typeTag(p.assignment_type)))));
  const empty = $("#rows-empty");
  empty.hidden = list.length > 0;
  empty.textContent = S.participants.length ? "Aramaya uyan kayıt yok." : "Henüz kayıt yok.";
  $("#list-meta").textContent = S.participants.length ? `${list.length} / ${S.participants.length} kayıt gösteriliyor.` : "";
}
$("#exp-csv").addEventListener("click", () => {
  if (!S.participants.length) return toast("Dışa aktarılacak kayıt yok.");
  exportCSV(S.participants); toast("CSV dosyası indirildi.");
});
$("#exp-xlsx").addEventListener("click", async e => {
  if (!S.participants.length) return toast("Dışa aktarılacak kayıt yok.");
  const b = e.currentTarget; b.disabled = true;
  try { await exportXLSX(S.participants, S.log); toast("Excel dosyası indirildi."); }
  catch { toast("Excel dosyası oluşturulamadı; CSV'yi deneyin."); }
  finally { b.disabled = false; }
});

/* ---------- Ayrıntı paneli ---------- */
function openDrawer(id) { S.selected = id; S.drawerMode = "view"; const p = S.participants.find(x => x.id === id); if (p) renderDrawer(p); renderList(); }
function closeDrawer() {
  const back = S.selected;
  S.selected = null; S.drawerMode = "view"; clear($("#drawer-root")); renderList();
  document.removeEventListener("keydown", escClose);
  const row = back && $$("#rows tr").find(r => r.dataset.id === back); if (row) row.focus();
}
function escClose(e) {
  if (document.querySelector("dialog[open]")) return;
  if (e.key === "Escape") { closeDrawer(); return; }
  if (e.key !== "Tab") return;                       // odak panelin içinde kalsın
  const panel = document.querySelector(".drawer"); if (!panel) return;
  const items = [...panel.querySelectorAll("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])")].filter(el => !el.disabled && el.offsetParent !== null);
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1];
  if (!panel.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
  else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}
function drawerShell(p, title, ...content) {
  const panel = h("aside.drawer", { role: "dialog", "aria-modal": "true", "aria-labelledby": "dr-title" },
    h("header", h("div", { style: { flex: "1", minWidth: "0" } }, h("h2#dr-title", title), h("p.meta", `Kayıt ${no(p.reg_no)} · ${p.class_name}`)),
      h("button.btn.btn-sm", { type: "button", onclick: closeDrawer }, "Kapat")),
    h("div.body", content));
  clear($("#drawer-root"), h("div.drawer-backdrop", { onclick: closeDrawer }), panel);
  document.addEventListener("keydown", escClose);
  return panel;
}
function renderDrawer(p) {
  const order = ACTORS.slice().sort((a, b) => (p.scores?.[b.id] ?? 0) - (p.scores?.[a.id] ?? 0));
  const history = S.log.filter(l => l.participant_id === p.id);
  const focusKeep = document.activeElement && document.activeElement.closest(".drawer") ? null : true;
  const panel = drawerShell(p, p.full_name,
    h("h3", "Atama"),
    h("dl.kv", h("dt", "Aktör"), h("dd", pill(p.assigned)), h("dt", "İlk tercih"), h("dd", pill(p.first_choice)),
      h("dt", "Atama türü"), h("dd", typeTag(p.assignment_type))),
    h("p.reason", { style: { marginTop: "12px" } }, p.reason),
    h("h3", "Yanıtlar"),
    QUESTIONS.map((q, i) => { const a = (p.answers || [])[i] || {}; return h("div.answer", h("p.q", q.text), h("p.a", a.choice ? CH[a.choice] : "Seçenek işaretlenmedi"), a.text ? h("p.t", a.text) : null); }),
    h("h3", "Uygunluk puanları (0–100)"),
    order.map(a => h("div.score", h("span", a.name), h("span.track", h("span", { style: { width: `${p.scores?.[a.id] ?? 0}%`, background: a.color } })), h("b", p.scores?.[a.id] ?? 0))),
    h("p.meta", { style: { marginTop: "8px" } }, `Karar biçimi: ${p.decision || "–"}.`,
      (p.hits || []).length ? ` Açıklamada eşleşen ifadeler: ${p.hits.join(", ")}.` : " Açıklama yazılmamış; değerlendirme seçimlere dayanıyor."),
    h("h3", "Kayıt bilgileri"),
    h("dl.kv", h("dt", "Kayıt tarihi"), h("dd", fmtDate(p.created_at)), h("dt", "Son güncelleme"), h("dd", fmtDate(p.updated_at)),
      h("dt", "Kaynak"), h("dd", p.source === "yonetici" ? "Yönetici" : "Katılımcı")),
    h("h3", "Geçmiş"),
    history.length ? h("ul.log", history.map(l => h("li", h("time", fmtDate(l.at)), " ", h("span.by", l.actor_kind === "yonetici" ? `· ${l.actor_email || "Yönetici"}` : "· Katılımcı"), h("div", l.summary))))
      : h("p.meta", "Kayıt yok."),
    h("div.actions",
      h("button.btn", { type: "button", onclick: () => editForm(p) }, "Düzenle"),
      h("button.btn", { type: "button", onclick: () => moveForm(p) }, "Aktörü değiştir"),
      h("button.btn.btn-danger", { type: "button", onclick: () => deleteParticipant(p) }, "Sil")));
  if (focusKeep) panel.querySelector("header button").focus();
}

function editForm(p) {
  S.drawerMode = "edit";
  const err = h("div.alert.alert-error", { role: "alert", hidden: true });
  const name = h("input.input#e-name", { value: p.full_name, maxlength: 80 });
  const cls = h("input.input#e-class", { value: p.class_name, maxlength: 30 });
  const qs = QUESTIONS.map((q, i) => {
    const a = (p.answers || [])[i] || {};
    const sel = h(`select.input#e-c${i}`, h("option", { value: "" }, "Seçenek yok"), CHOICES.map(c => h("option", { value: c.id, selected: a.choice === c.id }, c.label)));
    const tx = h(`textarea.input#e-t${i}`, { maxlength: MAX_TEXT }); tx.value = a.text || "";
    return { sel, tx, node: h("div.field", h("label.label", { for: `e-c${i}` }, `Soru ${i + 1}`), h("p.meta", { style: { marginBottom: "6px" } }, q.text), sel,
      h("label.visually-hidden", { for: `e-t${i}` }, `Soru ${i + 1} açıklaması`), h("div", { style: { marginTop: "8px" } }, tx)) };
  });
  const reassign = h("input#e-re", { type: "checkbox" });
  const note = h("input.input#e-note", { maxlength: 500, placeholder: "İsteğe bağlı" });
  const save = h("button.btn.btn-primary", { type: "submit" }, "Kaydet");
  const form = h("form", { novalidate: true },
    h("div.field", h("label", { for: "e-name" }, "Ad soyad"), name),
    h("div.field", h("label", { for: "e-class" }, "Sınıf"), cls),
    qs.map(x => x.node),
    h("div.field", h("label.switch", reassign, h("span", "Yanıtlara göre yeniden ata")),
      h("span.hint", "İşaretlenmezse mevcut aktör korunur; puanlar, ilk tercih ve gerekçe her durumda güncellenir. İşaretlenirse kontenjan kuralı yeniden uygulanır.")),
    h("div.field", h("label", { for: "e-note" }, "Not"), note),
    err,
    h("div.actions", h("button.btn", { type: "button", onclick: () => { S.drawerMode = "view"; renderDrawer(p); } }, "Vazgeç"), save));
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const answers = qs.map(x => ({ choice: x.sel.value || null, text: x.tx.value }));
    const v = validatePerson(name.value, cls.value) || validateAnswers(answers);
    if (v) { err.textContent = v; err.hidden = false; return; }
    save.disabled = true; err.hidden = true;
    try {
      const r = await rpc("admin_update_participant", { p_id: p.id, p_full_name: name.value, p_class_name: cls.value,
        p_answers: answers, p_reassign: reassign.checked, p_note: note.value || null });
      S.drawerMode = "view";
      toast(r && r.changed === false ? "Değişiklik yok." : "Kayıt güncellendi.");
      await load(true);
    } catch (ex) { const a = toAppError(ex); err.textContent = a.message; err.hidden = false; save.disabled = false; if (a.code === "AUTH") boot(); }
  });
  drawerShell(p, "Kaydı düzenle", form);
  name.focus();
}

function moveForm(p) {
  S.drawerMode = "edit";
  const c = counts(S.participants, p.id);
  const err = h("div.alert.alert-error", { role: "alert", hidden: true });
  const note = h("input.input#m-note", { maxlength: 500, placeholder: "Örn. grup dengesi" });
  const save = h("button.btn.btn-primary", { type: "submit" }, "Aktörü değiştir");
  const form = h("form", { novalidate: true },
    h("p.meta", { style: { marginBottom: "14px" } }, `Şu anki aktör: ${actor(p.assigned).name}. Kontenjanı dolu aktörler seçilemez.`),
    h("fieldset.choices", { style: { gridTemplateColumns: "1fr" } }, h("legend.visually-hidden", "Yeni aktör"),
      ACTORS.map(a => {
        const full = c[a.id] >= CAPACITY && a.id !== p.assigned;
        return h("label.choice", h("input", { type: "radio", name: "mv", value: a.id, checked: a.id === p.assigned, disabled: full }),
          h("span", { style: { justifyContent: "space-between", padding: "8px 14px", opacity: full ? ".5" : "1" } },
            a.name, h("small", `${c[a.id]}/${CAPACITY} · puan ${p.scores?.[a.id] ?? 0}${full ? " · dolu" : ""}`)));
      })),
    h("div.field", h("label", { for: "m-note" }, "Not"), note),
    err,
    h("div.actions", h("button.btn", { type: "button", onclick: () => { S.drawerMode = "view"; renderDrawer(p); } }, "Vazgeç"), save));
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const sel = form.querySelector("input[name=mv]:checked");
    if (!sel || sel.value === p.assigned) { err.textContent = "Farklı bir aktör seçin."; err.hidden = false; return; }
    const ok = await confirmDialog({ title: "Aktör değiştirilsin mi?", message: `${p.full_name}: ${actor(p.assigned).name} → ${actor(sel.value).name}. İşlem geçmişe kaydedilir.`, confirmLabel: "Değiştir" });
    if (!ok) return;
    save.disabled = true; err.hidden = true;
    try {
      await rpc("admin_change_actor", { p_id: p.id, p_actor: sel.value, p_note: note.value || null });
      S.drawerMode = "view"; toast("Aktör değiştirildi."); await load(true);
    } catch (ex) { const a = toAppError(ex); err.textContent = a.message; err.hidden = false; save.disabled = false; if (a.code === "AUTH") boot(); }
  });
  drawerShell(p, "Aktörü değiştir", form);
}

async function deleteParticipant(p) {
  const ok = await confirmDialog({ title: "Kayıt silinsin mi?", danger: true, confirmLabel: "Kalıcı olarak sil",
    message: `${p.full_name} (${p.class_name}, ${actor(p.assigned).name}) silinecek ve kontenjanı boşalacak. Bu işlem geri alınamaz.`,
    requireText: String(p.reg_no), inputLabel: `Onaylamak için kayıt numarasını yazın: ${p.reg_no}` });
  if (!ok) return;
  try {
    await rpc("admin_delete_participant", { p_id: p.id, p_confirm_reg_no: p.reg_no });
    toast("Kayıt silindi."); closeDrawer(); await load(true);
  } catch (ex) { handle(ex); }
}

/* ---------- İşlem geçmişi ---------- */
$("#log-filter").addEventListener("input", renderLog);
function renderLog() {
  const f = $("#log-filter").value;
  const list = S.log.filter(l => !f || l.action === f);
  clear($("#log"), list.slice(0, 500).map(l => h("li",
    h("time", fmtDate(l.at)), " ", h("span.by", `· ${ACTION[l.action] || l.action} · ${l.actor_kind === "yonetici" ? (l.actor_email || "Yönetici") : "Katılımcı"}${l.reg_no ? " · Kayıt " + no(l.reg_no) : ""}`),
    h("div", l.summary))));
  $("#log-meta").textContent = list.length ? (list.length > 500 ? `Son 500 işlem gösteriliyor (${list.length}). Tamamı Excel dosyasında.` : `${list.length} işlem.`) : "Kayıt yok.";
}

/* ---------- Ayarlar ---------- */
const MAX_LOGO = 2 * 1024 * 1024;
const LOGO_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const slotStatus = {};
function renderSettings() {
  const st = S.settings; if (!st) return;
  $("#s-open").checked = !!st.registration_open;
  $("#s-open-label").textContent = st.registration_open ? "Kayıtlar açık" : "Kayıtlar kapalı";
  $("#s-code-state").textContent = st.code_required
    ? "Kayıt kodu tanımlı. Katılımcılar kayıt sırasında kodu yazmak zorunda. Kodu değiştirmek için yeni kodu yazın."
    : "Kayıt kodu tanımlı değil; bağlantıyı bilen herkes kayıt olabilir. Kötü niyetli toplu kayıtlara karşı bir kod tanımlamanız önerilir (en az 6 karakter).";
  $("#s-code-clear").hidden = !st.code_required;
  clear($("#logo-slots"), LOGO_SLOTS.map(sl => h("div", { style: { marginTop: "18px" } },
    h("p.label", sl.name, " ", h("span.meta", `· ${sl.use}`)),
    h("div.logo-grid", LOGO_VARIANTS.map(v => {
      const key = `${sl.key}_${v.key}`, custom = st.logos?.[key], url = logoUrl(st.logos, key), stt = slotStatus[key] || {};
      const input = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp", "aria-label": `${sl.name} – ${v.name} yükle`,
        onchange: e => uploadLogo(key, e.target.files[0]) });
      return h("div.logo-slot",
        h("span.title", v.name),
        h("div.preview." + v.key, url ? h("img", { src: url, alt: `${sl.name} önizleme` }) : h("span", "Logo yok")),
        h("div.btns", h("label.btn.btn-sm.file-btn", custom ? "Değiştir" : "Yükle", input),
          custom ? h("button.btn.btn-sm.btn-quiet", { type: "button", onclick: () => removeLogo(key) }, "Varsayılana dön") : null),
        h("p.status" + (stt.cls ? "." + stt.cls : ""), { role: "status" }, stt.msg || (custom ? "Yüklenen logo kullanılıyor." : url ? "Projeyle gelen logo kullanılıyor." : "")));
    })))));
}
function setSlot(key, msg, cls) { slotStatus[key] = { msg, cls }; renderSettings(); }

async function uploadLogo(key, file) {
  if (!file) return;
  const ext = LOGO_TYPES[file.type];
  if (!ext) return setSlot(key, "Yalnızca PNG, JPEG veya WEBP yüklenebilir.", "bad");
  if (file.size > MAX_LOGO) return setSlot(key, `Dosya ${(file.size / 1048576).toFixed(1)} MB; en fazla 2 MB olabilir.`, "bad");
  try {
    const bmp = await createImageBitmap(file);
    if (bmp.width > 6000 || bmp.height > 6000) return setSlot(key, "Görsel çok büyük (en fazla 6000 piksel).", "bad");
  } catch { return setSlot(key, "Dosya okunabilir bir görsel değil.", "bad"); }
  setSlot(key, "Yükleniyor…", "");
  const objectName = `${key}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  try {
    const { error } = await supabase.storage.from("logos").upload(objectName, file, { contentType: file.type, upsert: false, cacheControl: "31536000" });
    if (error) throw error;
    const old = S.settings?.logos?.[key];
    await rpc("admin_update_settings", { p_patch: { logos: { [key]: "logos/" + objectName } } });
    if (old) await supabase.storage.from("logos").remove([old.replace(/^logos\//, "")]).catch(() => {});
    slotStatus[key] = { msg: "Logo güncellendi.", cls: "ok" };
    toast("Logo güncellendi.");
    await load(true);
  } catch (ex) {
    supabase.storage.from("logos").remove([objectName]).catch(() => {});
    setSlot(key, "Yüklenemedi: " + toAppError(ex).message, "bad");
  }
}
async function removeLogo(key) {
  const old = S.settings?.logos?.[key];
  if (!old) return;
  const ok = await confirmDialog({ title: "Logo kaldırılsın mı?", message: "Yüklenen dosya silinir; bu alanda projeyle gelen logo gösterilir.", confirmLabel: "Kaldır" });
  if (!ok) return;
  setSlot(key, "Kaldırılıyor…", "");
  try {
    await rpc("admin_update_settings", { p_patch: { logos: { [key]: null } } });
    await supabase.storage.from("logos").remove([old.replace(/^logos\//, "")]).catch(() => {});
    slotStatus[key] = { msg: "Varsayılan logoya dönüldü.", cls: "ok" };
    toast("Logo kaldırıldı."); await load(true);
  } catch (ex) { setSlot(key, "Kaldırılamadı: " + toAppError(ex).message, "bad"); }
}

$("#s-open").addEventListener("change", async e => {
  const want = e.target.checked;
  if (!want) {
    const ok = await confirmDialog({ title: "Kayıtlar kapatılsın mı?", message: "Katılımcı sayfası yeni kayıt almayı durdurur. İstediğiniz zaman yeniden açabilirsiniz.", confirmLabel: "Kayıtları kapat" });
    if (!ok) { e.target.checked = true; return; }
  }
  try { await rpc("admin_update_settings", { p_patch: { registration_open: want } }); toast(want ? "Kayıtlar açıldı." : "Kayıtlar kapatıldı."); await load(true); }
  catch (ex) { e.target.checked = !want; handle(ex); }
});
$("#s-code-form").addEventListener("submit", async e => {
  e.preventDefault();
  const code = $("#s-code").value.trim();
  if (code.length < 6) return toast("Kayıt kodu en az 6 karakter olmalı.");
  try { await rpc("admin_update_settings", { p_patch: { access_code: code } }); $("#s-code").value = ""; toast("Kayıt kodu kaydedildi. Katılımcılarla paylaşmayı unutmayın."); await load(true); }
  catch (ex) { handle(ex); }
});
$("#s-code-clear").addEventListener("click", async () => {
  const ok = await confirmDialog({ title: "Kayıt kodu kaldırılsın mı?", message: "Bağlantıyı bilen herkes kod olmadan kayıt olabilir.", confirmLabel: "Kodu kaldır" });
  if (!ok) return;
  try { await rpc("admin_update_settings", { p_patch: { access_code: null } }); toast("Kayıt kodu kaldırıldı."); await load(true); }
  catch (ex) { handle(ex); }
});
$("#s-reset").addEventListener("click", async () => {
  const ok = await confirmDialog({ title: "Bütün kayıtlar silinsin mi?", danger: true, confirmLabel: "Hepsini sil",
    message: `${S.participants.length} katılımcı kaydı kalıcı olarak silinecek ve kayıt numaraları 1'den başlayacak. İşlem geçmişi korunur.`,
    requireText: "SIFIRLA" });
  if (!ok) return;
  try { const r = await rpc("admin_reset_all", { p_confirm: "SIFIRLA" }); toast(`${r.deleted} kayıt silindi.`); closeDrawer(); await load(true); }
  catch (ex) { handle(ex); }
});

/* ---------- Giriş / çıkış ---------- */
$("#login-form").addEventListener("submit", async e => {
  e.preventDefault();
  const err = $("#login-err"), btn = $("#login-btn");
  err.hidden = true;
  const email = $("#l-email").value.trim(), pass = $("#l-pass").value;
  if (!email || !pass) { err.textContent = "E-posta ve şifre gerekli."; err.hidden = false; return; }
  btn.disabled = true; btn.textContent = "Giriş yapılıyor…";
  try { await signIn(email, pass); $("#l-pass").value = ""; await boot(); }
  catch (ex) { err.textContent = toAppError(ex).message; err.hidden = false; }
  finally { btn.disabled = false; btn.textContent = "Giriş yap"; }
});
/* ---------- Şifre belirleme (davet / şifre sıfırlama bağlantısı) ---------- */
$("#setpass-form").addEventListener("submit", async e => {
  e.preventDefault();
  const err = $("#setpass-err"), btn = $("#setpass-btn");
  err.hidden = true;
  const p1 = $("#sp-pass").value, p2 = $("#sp-pass2").value;
  if (p1.length < 8) { err.textContent = "Şifre en az 8 karakter olmalı."; err.hidden = false; return; }
  if (p1 !== p2) { err.textContent = "İki şifre aynı değil."; err.hidden = false; return; }
  btn.disabled = true; btn.textContent = "Kaydediliyor…";
  try {
    await setPassword(p1);
    $("#sp-pass").value = ""; $("#sp-pass2").value = "";
    S.needPassword = false;
    try { history.replaceState(null, "", location.pathname); } catch { /* adres satırı temizlenemese de sorun değil */ }
    toast("Şifreniz kaydedildi.");
    await boot();
  } catch (ex) { err.textContent = ex instanceof Error && !ex.code ? ex.message : toAppError(ex).message; err.hidden = false; }
  finally { btn.disabled = false; btn.textContent = "Şifreyi kaydet"; }
});
$("#forgot-btn").addEventListener("click", async () => {
  const msg = $("#forgot-msg"), email = $("#l-email").value.trim();
  msg.hidden = false; msg.className = "alert alert-info";
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { msg.className = "alert alert-error"; msg.textContent = "Önce e-posta adresinizi yazın."; $("#l-email").focus(); return; }
  try { await sendReset(email); msg.textContent = "Bu adres kayıtlı bir yöneticiye aitse şifre sıfırlama bağlantısı gönderildi. E-postanızı kontrol edin."; }
  catch (ex) { msg.className = "alert alert-error"; msg.textContent = toAppError(ex).message; }
});

async function logout() { clearInterval(S.timer); await signOut(); S.participants = []; S.log = []; S.settings = null; closeDrawer(); show("login"); }
$("#logout").addEventListener("click", logout);
$("#denied-logout").addEventListener("click", logout);

async function boot() {
  clearInterval(S.timer);
  if (!configured) { show("login"); $("#login-form").hidden = true; notice("Uygulama henüz yapılandırılmadı. js/config.js dosyasına Supabase bağlantı bilgilerini ekleyin (README)."); return; }
  if (libraryMissing) { show("login"); $("#login-form").hidden = true; notice(LIBRARY_MESSAGE, () => location.reload()); return; }
  const session = await currentSession();
  if (!session) { show("login"); $("#l-email").focus(); return; }
  if (S.needPassword) { show("setpass"); $("#sp-pass").focus(); return; }
  S.email = session.user?.email || ""; $("#who-email").textContent = S.email;
  let admin = false;
  try { admin = await isAdmin(); }
  catch (ex) { show("login"); notice(toAppError(ex).message, () => boot()); return; }
  if (!admin) { show("denied"); return; }
  show("app");
  await load();
  // Başka yöneticilerin ya da yeni katılımcıların değişikliklerini görmek için düzenli yenileme
  S.timer = setInterval(() => { if (!document.hidden && S.drawerMode === "view" && !document.querySelector("dialog[open]")) load(true); }, 20000);
}
onAuthChange(event => {
  if (event === "SIGNED_OUT") { clearInterval(S.timer); show("login"); }
  if (event === "PASSWORD_RECOVERY") { S.needPassword = true; boot(); }
});
S.needPassword = authLinkType !== null;
guardLogos();
selectTab("tab-ozet");
boot();
