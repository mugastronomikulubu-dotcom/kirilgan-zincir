// CSV ve Excel dışa aktarma
import { ACTORS, QUESTIONS, CHOICES, actor, CAPACITY, TOTAL_CAPACITY } from "./assignment.js";
import { fmtDate } from "./dom.js";

const CH = Object.fromEntries(CHOICES.map(c => [c.id, c.label]));
const TYPE = { davranissal: "İlk tercih", kontenjan: "Kontenjan nedeniyle", manuel: "Manuel" };
export { TYPE };

export function participantRows(list) {
  const head = ["Kayıt No", "Ad Soyad", "Sınıf"];
  QUESTIONS.forEach((q, i) => head.push(`Soru ${i + 1} Yanıt`, `Soru ${i + 1} Açıklama`));
  ACTORS.forEach(a => head.push(`${a.name} Puanı`));
  head.push("İlk Belirlenen Aktör", "Nihai Aktör", "Atama Türü", "Atama Gerekçesi", "Karar Biçimi", "Kayıt Kaynağı", "Kayıt Tarihi", "Son Güncelleme");
  const body = list.slice().sort((a, b) => a.reg_no - b.reg_no).map(p => {
    const row = [p.reg_no, p.full_name, p.class_name];
    QUESTIONS.forEach((q, i) => { const a = (p.answers || [])[i] || {}; row.push(CH[a.choice] || "", a.text || ""); });
    ACTORS.forEach(a => row.push((p.scores || {})[a.id] ?? ""));
    row.push(actor(p.first_choice)?.name || "", actor(p.assigned)?.name || "", TYPE[p.assignment_type] || "", p.reason || "", p.decision || "",
      p.source === "yonetici" ? "Yönetici" : "Katılımcı", fmtDate(p.created_at), fmtDate(p.updated_at));
    return row;
  });
  return [head, ...body];
}

/* Formül enjeksiyonuna karşı: =, +, -, @, sekme ve satır başı ile başlayan
   hücrelerin başına kesme işareti eklenir (OWASP önerisi). */
export function safeCell(v) {
  if (v == null) return "";
  if (typeof v === "number") return String(v);
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return s;
}
export function toCSV(rows) {
  const esc = v => { const s = safeCell(v); return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return "﻿" + rows.map(r => r.map(esc).join(";")).join("\r\n");
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.rel = "noopener";
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`; };

export function exportCSV(list) {
  downloadBlob(new Blob([toCSV(participantRows(list))], { type: "text/csv;charset=utf-8" }), `kirilgan-zincir-katilimcilar_${stamp()}.csv`);
}

let xlsxLoading = null;
function loadXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  xlsxLoading ||= new Promise((ok, no) => {
    const s = document.createElement("script");
    // SheetJS 0.18.5 — jsDelivr, bütünlük (SRI) doğrulamalı
    s.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
    s.integrity = "sha384-vtjasyidUo0kW94K5MXDXntzOJpQgBKXmE7e2Ga4LG0skTTLeBi97eFAXsqewJjw";
    s.crossOrigin = "anonymous";
    s.referrerPolicy = "no-referrer";
    s.onload = () => ok(window.XLSX); s.onerror = () => { xlsxLoading = null; no(new Error("xlsx")); };
    document.head.append(s);
  });
  return xlsxLoading;
}
export async function exportXLSX(list, log) {
  const XLSX = await loadXLSX();
  const wb = XLSX.utils.book_new();
  // Hücreler metin olarak yazılır; Excel formül olarak çalıştırmaz. Tutarlılık için aynı önlem burada da uygulanır.
  const rows = participantRows(list).map((r, i) => i === 0 ? r : r.map(v => typeof v === "number" ? v : safeCell(v)));
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = rows[0].map(h => ({ wch: /Açıklama|Gerekçe/.test(h) ? 50 : 16 }));
  XLSX.utils.book_append_sheet(wb, ws, "Katılımcılar");
  const counts = Object.fromEntries(ACTORS.map(a => [a.id, list.filter(p => p.assigned === a.id).length]));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Aktör", "Atanan", "Kontenjan", "Boş"],
    ...ACTORS.map(a => [a.name, counts[a.id], CAPACITY, CAPACITY - counts[a.id]]), ["Toplam", list.length, TOTAL_CAPACITY, TOTAL_CAPACITY - list.length]]), "Dağılım");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Tarih", "Kayıt No", "İşlemi yapan", "İşlem", "Açıklama"],
    ...(log || []).map(l => [fmtDate(l.at), l.reg_no ?? "", l.actor_kind === "yonetici" ? (l.actor_email || "Yönetici") : "Katılımcı", l.action, safeCell(l.summary)])]), "İşlem Geçmişi");
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  downloadBlob(new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `kirilgan-zincir-katilimcilar_${stamp()}.xlsx`);
}
