// Yönetici kimlik doğrulaması (Supabase Auth, e-posta + şifre).
// Arayüzdeki kontroller yalnızca görünüm içindir; asıl yetki denetimi
// veritabanında is_admin() ve RLS politikalarıyla yapılır.
import { supabase, rpc, toAppError } from "./database.js";

export async function currentSession() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session || null;
}
export async function signIn(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email: String(email).trim(), password });
  if (error) throw toAppError(error);
  return data.session;
}
export async function signOut() {
  try { await supabase.auth.signOut(); } catch { /* yerel oturum yine de temizlenir */ }
}
/** Davet ya da şifre sıfırlama bağlantısıyla gelen kullanıcının yeni şifresini kaydeder */
export async function setPassword(password) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    const raw = String(error.message || "");
    if (/should be different/i.test(raw)) throw new Error("Yeni şifre eskisiyle aynı olamaz.");
    if (/password/i.test(raw) && /(least|short|weak|characters)/i.test(raw)) throw new Error("Şifre kabul edilmedi: en az 8 karakter kullanın, harf ve rakam karıştırın.");
    throw toAppError(error);
  }
}
/** Şifre sıfırlama e-postası gönderir; bağlantı bu sayfaya döner */
export async function sendReset(email) {
  const { error } = await supabase.auth.resetPasswordForEmail(String(email).trim(), { redirectTo: location.href.split("#")[0].split("?")[0] });
  if (error) throw toAppError(error);
}
export async function isAdmin() {
  return (await rpc("is_admin")) === true;
}
export function onAuthChange(cb) {
  if (!supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((event, session) => cb(event, session));
  return () => data.subscription.unsubscribe();
}
