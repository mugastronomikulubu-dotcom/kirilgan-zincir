// Testler için supabase-js istemcisinin küçük bir taklidi. Bütün çağrılar
// gerçek PostgreSQL'e, Supabase'deki gibi "anon" ya da "authenticated"
// rolüyle (RLS etkin) gider. Böylece arayüz + gerçek şema birlikte sınanır.
import { as } from "./helpers.mjs";

export function makeFakeSupabase(pool, users, opts = {}) {
  let session = opts.session || null;
  const listeners = new Set();
  const role = () => session ? ["authenticated", session.user.id] : ["anon", null];
  const run = async (sql, params) => {
    if (opts.offline && opts.offline()) throw new TypeError("Failed to fetch");
    const [r, sub] = role();
    return as(pool, r, sub, sql, params);
  };
  const wrap = async fn => { try { return { data: await fn(), error: null }; } catch (e) { if (e instanceof TypeError) throw e; return { data: null, error: { message: e.message } }; } };

  function rpc(name, args = {}) {
    const keys = Object.keys(args);
    const params = keys.map(k => { const v = args[k]; return v !== null && typeof v === "object" ? JSON.stringify(v) : v; });
    const sql = `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`;
    return wrap(async () => (await run(sql, params)).rows[0].r);
  }
  function from(table) {
    const q = { order: [], limit: null };
    const b = {
      select() { return b; },
      order(col, o = {}) { q.order.push(`${col} ${o.ascending === false ? "desc" : "asc"}`); return b; },
      limit(n) { q.limit = n; return b; },
      then(res, rej) {
        const sql = `select * from public.${table}` + (q.order.length ? " order by " + q.order.join(", ") : "") + (q.limit ? " limit " + q.limit : "");
        return wrap(async () => (await run(sql, [])).rows.map(r => JSON.parse(JSON.stringify(r)))).then(res, rej);
      }
    };
    return b;
  }
  const auth = {
    async getSession() { return { data: { session } }; },
    async signInWithPassword({ email, password }) {
      const u = users.find(x => x.email === email && x.password === password);
      if (!u) return { data: null, error: { message: "Invalid login credentials" } };
      session = { user: { id: u.id, email: u.email }, access_token: "test" };
      listeners.forEach(l => l("SIGNED_IN", session));
      return { data: { session }, error: null };
    },
    async updateUser({ password }) {
      if (!session) return { data: null, error: { message: "Auth session missing!" } };
      if (!password || password.length < 6) return { data: null, error: { message: "Password should be at least 6 characters." } };
      const u = users.find(x => x.id === session.user.id); if (u) u.password = password;
      return { data: { user: session.user }, error: null };
    },
    async resetPasswordForEmail(email, o = {}) { (opts.resets || []).push({ email, redirectTo: o.redirectTo }); return { data: {}, error: null }; },
    async signOut() { session = null; listeners.forEach(l => l("SIGNED_OUT", null)); return { error: null }; },
    onAuthStateChange(cb) { listeners.add(cb); return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } }; }
  };
  const storage = {
    from(bucket) {
      return {
        async upload(name, file, o = {}) {
          const b = (await pool.query("select * from storage.buckets where id = $1", [bucket])).rows[0];
          if (file.size > Number(b.file_size_limit)) return { data: null, error: { message: "The object exceeded the maximum allowed size" } };
          if (!b.allowed_mime_types.includes(o.contentType || file.type)) return { data: null, error: { message: "invalid_mime_type" } };
          return wrap(async () => { await run("insert into storage.objects (bucket_id, name) values ($1, $2)", [bucket, name]); return { path: name }; });
        },
        async remove(names) { return wrap(async () => { await run("delete from storage.objects where bucket_id = $1 and name = any($2)", [bucket, names]); return names; }); }
      };
    }
  };
  return { createClient: () => ({ rpc, from, auth, storage }), _session: () => session };
}
