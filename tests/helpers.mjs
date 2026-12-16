import pg from "pg";
export const PG = { host: process.env.PGHOST || "localhost", port: +(process.env.PGPORT || 5544), user: process.env.PGUSER || "postgres", database: process.env.PGDATABASE || "kz" };
export function pool(max = 40) { return new pg.Pool({ ...PG, max }); }
let pass = 0, fail = 0; const failures = [];
export function check(name, cond, extra) {
  if (cond) pass++; else { fail++; failures.push(name); }
  console.log((cond ? "✓ " : "✗ ") + name + (extra !== undefined ? "  → " + (typeof extra === "string" ? extra : JSON.stringify(extra)) : ""));
}
export function summary() { console.log(`\n${pass} başarılı, ${fail} başarısız`); return { pass, fail, failures }; }
/* Supabase'deki gibi bir rolle (anon / authenticated) ve JWT talepleriyle çağrı */
export async function as(p, role, sub, sql, params = []) {
  const c = await p.connect();
  try {
    await c.query("begin");
    await c.query(`set local role ${role}`);
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(sub ? { sub, role } : { role })]);
    const r = await c.query(sql, params);
    await c.query("commit");
    return r;
  } catch (e) { await c.query("rollback").catch(() => {}); throw e; }
  finally { c.release(); }
}
export const errCode = e => String(e && e.message || e).split(":")[0];
