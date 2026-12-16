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
export async function isAdmin() {
  return (await rpc("is_admin")) === true;
}
export function onAuthChange(cb) {
  if (!supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((event, session) => cb(event, session));
  return () => data.subscription.unsubscribe();
}
