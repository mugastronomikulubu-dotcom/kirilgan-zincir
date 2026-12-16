// Katılımcı kayıt ekranı
import { $, h, clear } from "./dom.js";
import { configured, libraryMissing, LIBRARY_MESSAGE, rpc, applyLogos, guardLogos } from "./database.js";
import { QUESTIONS, CHOICES, actor, validatePerson, validateAnswers, MAX_TEXT, normName, normClass } from "./assignment.js";

const RECEIPT_KEY = "kz-kayit";
const DRAFT_KEY = "kz-taslak";
const store = {
  get(k, s = localStorage) { try { return JSON.parse(s.getItem(k) || "null"); } catch { return null; } },
  set(k, v, s = localStorage) { try { s.setItem(k, JSON.stringify(v)); } catch { /* özel gezinme */ } },
  del(k, s = localStorage) { try { s.removeItem(k); } catch { /* yok say */ } }
};

const state = { status: null, step: 1, answers: QUESTIONS.map(() => ({ choice: null, text: "" })), busy: false };

/* ---------- Görünüm ---------- */
function showStep(n) {
  state.step = n;
  $("#loading").hidden = true;
  $("#step1").hidden = n !== 1;
  $("#step2").hidden = n !== 2;
  $("#step3").hidden = n !== 3;
  $("#steps").hidden = n === 0;
  document.querySelectorAll("#steps li").forEach(li => {
    const s = +li.dataset.step;
    if (s === n) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
    li.classList.toggle("done", s < n);
  });
}
function notice(kind, text, retry) {
  const n = $("#notice");
  if (!text) { n.hidden = true; clear(n); return; }
  n.className = "alert " + (kind === "error" ? "alert-error" : "alert-info");
  clear(n, h("span", text), retry ? h("div", h("button.btn.btn-sm", { type: "button", onclick: retry }, "Yeniden dene")) : null);
  n.hidden = false;
}
function blockPage(text) { notice("info", text); showStep(0); $("#loading").hidden = true; }
function fieldError(id, msg) {
  const input = $("#" + id), hint = $("#" + id + "-err");
  input.setAttribute("aria-invalid", msg ? "true" : "false");
  if (hint) hint.textContent = msg || "";
  if (msg) input.focus();
}

function renderQuestions() {
  clear($("#questions"), QUESTIONS.map((q, i) => h("div.question", { role: "group", "aria-labelledby": `q${i}-t` },
    h("p.qn", `Soru ${i + 1} / ${QUESTIONS.length}`),
    h(`h2#q${i}-t`, q.text),
    h("fieldset.choices", h("legend.visually-hidden", `Soru ${i + 1} yanıtı`),
      CHOICES.map(c => h("label.choice",
        h("input", { type: "radio", name: `q${i}`, value: c.id, checked: state.answers[i].choice === c.id,
          onchange: () => { state.answers[i].choice = c.id; saveDraft(); notice(); } }),
        h("span", c.label)))),
    h("label.label", { for: `q${i}-x` }, "Açıklamanız ", h("span.meta", "(isteğe bağlı)")),
    h(`textarea.input#q${i}-x`, { maxlength: MAX_TEXT, placeholder: q.hint,
      oninput: e => { state.answers[i].text = e.target.value; saveDraft(); notice(); } }))));
  QUESTIONS.forEach((_, i) => { $(`#q${i}-x`).value = state.answers[i].text; });
}

function showResult(r) {
  const a = actor(r.actor);
  $("#r-actor").textContent = a ? a.name : r.actor;
  $("#r-bar").style.background = a ? a.color : "";
  $("#r-desc").textContent = a ? a.description : "";
  $("#r-reg").textContent = String(r.reg_no).padStart(3, "0");
  $("#r-name").textContent = r.full_name || "";
  $("#r-class").textContent = r.class_name || "";
  notice();
  showStep(3);
  $("#step3").focus();
}

/* ---------- Taslak (sayfa yenilenirse yazılanlar kaybolmasın) ---------- */
function saveDraft() {
  store.set(DRAFT_KEY, { name: $("#f-name").value, cls: $("#f-class").value, answers: state.answers }, sessionStorage);
}
function loadDraft() {
  const d = store.get(DRAFT_KEY, sessionStorage);
  if (!d) return;
  $("#f-name").value = d.name || ""; $("#f-class").value = d.cls || "";
  if (Array.isArray(d.answers)) d.answers.forEach((a, i) => {
    if (state.answers[i] && a) state.answers[i] = { choice: CHOICES.some(c => c.id === a.choice) ? a.choice : null, text: String(a.text || "").slice(0, MAX_TEXT) };
  });
}

/* ---------- Olaylar ---------- */
$("#step1").addEventListener("submit", e => {
  e.preventDefault();
  const name = $("#f-name").value, cls = $("#f-class").value;
  fieldError("f-name", ""); fieldError("f-class", "");
  const err = validatePerson(name, cls);
  if (err) return fieldError(/sınıf/i.test(err) ? "f-class" : "f-name", err);
  if (state.status && state.status.code_required && !$("#f-code").value.trim()) {
    $("#f-code").setAttribute("aria-invalid", "true"); $("#f-code-hint").textContent = "Kayıt kodunu yazın."; $("#f-code").focus(); return;
  }
  saveDraft(); notice(); showStep(2);
  window.scrollTo(0, 0);
});
["f-name", "f-class"].forEach(id => $("#" + id).addEventListener("input", () => { fieldError(id, ""); saveDraft(); }));
$("#f-code").addEventListener("input", () => { $("#f-code").setAttribute("aria-invalid", "false"); $("#f-code-hint").textContent = "Kodu simülasyon yöneticisi paylaşır."; });
$("#back").addEventListener("click", () => { notice(); showStep(1); });

$("#step2").addEventListener("submit", async e => {
  e.preventDefault();
  if (state.busy) return;
  const err = validateAnswers(state.answers);
  if (err) { notice("error", err); return; }
  await submit();
});

async function submit() {
  state.busy = true;
  const btn = $("#submit"); btn.disabled = true; btn.textContent = "Kaydediliyor…";
  notice();
  try {
    const r = await rpc("register_participant", {
      p_full_name: $("#f-name").value,
      p_class_name: $("#f-class").value,
      p_answers: state.answers.map(a => ({ choice: a.choice, text: a.text })),
      p_access_code: state.status && state.status.code_required ? $("#f-code").value : null
    });
    store.set(RECEIPT_KEY, { receipt: r.receipt, reg_no: r.reg_no, actor: r.actor, full_name: r.full_name, class_name: r.class_name });
    store.del(DRAFT_KEY, sessionStorage);
    showResult(r);
  } catch (err) {
    if (err.code === "KZ_DUPLICATE") { showStep(1); fieldError("f-name", err.message); }
    else if (err.code === "KZ_CODE") { showStep(1); $("#f-code").setAttribute("aria-invalid", "true"); $("#f-code-hint").textContent = err.message; $("#f-code").focus(); }
    else if (err.code === "KZ_FULL" || err.code === "KZ_CLOSED") blockPage(err.message);
    else if (err.code === "KZ_INVALID" && /ad|sınıf/i.test(err.message) && !/Soru/.test(err.message)) { showStep(1); fieldError(/sınıf/i.test(err.message) ? "f-class" : "f-name", err.message); }
    else if (err.code === "NETWORK") notice("error", err.message + " Yanıtlarınız bu sayfada duruyor.", () => submit());
    else notice("error", err.message);
  } finally {
    state.busy = false; btn.disabled = false; btn.textContent = "Kaydı tamamla";
  }
}

$("#another").addEventListener("click", () => {
  store.del(RECEIPT_KEY);
  state.answers = QUESTIONS.map(() => ({ choice: null, text: "" }));
  $("#f-name").value = ""; $("#f-class").value = ""; $("#f-code").value = "";
  store.del(DRAFT_KEY, sessionStorage);
  renderQuestions();
  start();
});

/* ---------- Başlangıç ---------- */
async function start() {
  notice(); $("#loading").hidden = false; showStep(-1); $("#loading").hidden = false;
  if (!configured) {
    blockPage("Uygulama henüz yapılandırılmadı. Yönetici js/config.js dosyasına Supabase bağlantı bilgilerini eklemelidir.");
    return;
  }
  if (libraryMissing) { $("#loading").hidden = true; notice("error", LIBRARY_MESSAGE, () => location.reload()); return; }
  // Bu cihazda daha önce yapılmış kayıt
  const saved = store.get(RECEIPT_KEY);
  if (saved && saved.receipt) {
    try {
      const r = await rpc("get_my_registration", { p_receipt: saved.receipt });
      if (r) { showResult(r); loadStatus(true); return; }
      store.del(RECEIPT_KEY);                     // yönetici silmiş
    } catch (err) {
      if (err.code === "NETWORK") { showResult(saved); notice("info", "Çevrimdışı görüntüleniyor: bu cihazda kayıtlı sonucunuz."); return; }
    }
  }
  await loadStatus(false);
}

async function loadStatus(quiet) {
  try {
    const s = await rpc("get_public_status");
    state.status = s;
    applyLogos(s.logos, { club_light: $("#logo-club"), project_light: $("#logo-project"), joint_light: $("#logo-joint") });
    if (quiet) return;
    if (!s.registration_open) return blockPage("Kayıtlar şu anda kapalı. Simülasyon yöneticisi kayıtları açtığında bu sayfadan kayıt olabilirsiniz.");
    if (s.remaining <= 0) return blockPage(`Simülasyonun ${s.capacity_total} kişilik kontenjanı doldu. Yeni kayıt alınmıyor.`);
    $("#code-field").hidden = !s.code_required;
    $("#remaining").textContent = `Kalan yer: ${s.remaining} / ${s.capacity_total}`;
    showStep(1);
  } catch (err) {
    if (quiet) return;
    $("#loading").hidden = true;
    notice("error", err.code === "NETWORK" ? "Kayıt sistemine ulaşılamadı. İnternet bağlantınızı kontrol edin." : err.message, () => start());
  }
}

guardLogos();
loadDraft();
renderQuestions();
start();

// Testlerde kullanılmak üzere (davranışı değiştirmez)
export const __test = { state, normName, normClass };
