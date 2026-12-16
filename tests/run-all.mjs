// Bütün testler: node tests/run-all.mjs
// Gereken: yerel PostgreSQL (15+), boş bir "kz" veritabanı. Betik, Supabase taklidini ve şemayı kendisi yükler.
import { execFileSync } from "node:child_process";
const env = { ...process.env, PGHOST: process.env.PGHOST || "localhost", PGPORT: process.env.PGPORT || "5544", PGUSER: process.env.PGUSER || "postgres", PGDATABASE: process.env.PGDATABASE || "kz" };
const run = (cmd, args) => execFileSync(cmd, args, { stdio: "inherit", env });
run("psql", ["-q", "-v", "ON_ERROR_STOP=1", "-f", "tests/supabase-stub.sql"]);
run("psql", ["-q", "-v", "ON_ERROR_STOP=1", "-f", "supabase/schema.sql"]);
for (const t of ["parity", "db", "ui"]) { console.log(`\n=== ${t} ===`); run("node", [`tests/${t}.test.mjs`]); }
