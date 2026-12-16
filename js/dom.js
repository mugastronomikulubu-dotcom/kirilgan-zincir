// Küçük DOM yardımcıları. Kullanıcı verisi her zaman textContent ile yazılır (XSS'e karşı).
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/** h("div.cls#id", {attr: v, onclick: fn}, ...children) */
export function h(tag, attrs, ...children) {
  const m = /^([a-z0-9]+)((?:[.#][\w-]+)*)$/i.exec(tag);
  const el = document.createElement(m ? m[1] : tag);
  if (m && m[2]) for (const part of m[2].match(/[.#][\w-]+/g)) {
    if (part[0] === ".") el.classList.add(part.slice(1)); else el.id = part.slice(1);
  }
  if (attrs && (typeof attrs !== "object" || attrs instanceof Node || Array.isArray(attrs))) { children.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k === "dataset") Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  append(el, children);
  return el;
}
function append(el, kids) {
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}
export function clear(el, ...children) { el.replaceChildren(); append(el, children); return el; }

let toastTimer;
export function toast(msg) {
  let t = document.getElementById("toast");
  if (!t) { t = h("div.toast#toast", { role: "status", "aria-live": "polite" }); document.body.append(t); }
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 4000);
}

/** Onay penceresi. requireText verilirse kullanıcının o metni yazması gerekir. */
export function confirmDialog({ title, message, confirmLabel = "Onayla", danger = false, requireText = null, inputLabel = null }) {
  return new Promise(resolve => {
    const input = requireText ? h("input.input", { id: "confirm-input", autocomplete: "off", "aria-describedby": "confirm-msg" }) : null;
    const ok = h("button.btn" + (danger ? ".btn-danger-solid" : ".btn-primary"), { type: "submit", value: "ok" }, confirmLabel);
    const dlg = h("dialog.confirm", { "aria-labelledby": "confirm-title" },
      h("form", { method: "dialog" },
        h("h2#confirm-title", title),
        h("p#confirm-msg", message),
        input ? h("div.field", h("label", { for: "confirm-input" }, inputLabel || `Onaylamak için “${requireText}” yazın`), input) : null,
        h("div.actions", h("button.btn", { type: "submit", value: "cancel" }, "Vazgeç"), ok)));
    if (input) { ok.disabled = true; input.addEventListener("input", () => { ok.disabled = input.value.trim() !== String(requireText); }); }
    dlg.addEventListener("close", () => { const v = dlg.returnValue === "ok"; dlg.remove(); resolve(v); });
    document.body.append(dlg);
    dlg.showModal();
    (input || ok).focus();
  });
}

export const fmtDate = t => t ? new Date(t).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
export const pad = n => String(n).padStart(3, "0");
