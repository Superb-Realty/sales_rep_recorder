// Applies supabase/migrations/*.sql in order, recording each in supabase_migrations.schema_migrations.
// Usage: node --env-file=../../.env scripts/migrate.mjs [--seed] [--inspect]
import pg from "pg";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "../../../supabase");
const client = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  if (process.argv.includes("--inspect")) {
    const t = await client.query("select table_schema, table_name from information_schema.tables where table_schema in ('public','supabase_migrations') order by 1,2");
    console.log("tables:", t.rows.map((r) => `${r.table_schema}.${r.table_name}`));
    const e = await client.query("select extname from pg_extension order by 1");
    console.log("extensions:", e.rows.map((r) => r.extname).join(","));
    const a = await client.query("select name from pg_available_extensions where name='pgmq'");
    console.log("pgmq available:", a.rowCount === 1);
    process.exit(0);
  }
  await client.query("create schema if not exists supabase_migrations");
  await client.query("create table if not exists supabase_migrations.schema_migrations (version text primary key, name text, applied_at timestamptz default now())");
  const done = new Set((await client.query("select version from supabase_migrations.schema_migrations")).rows.map((r) => r.version));
  for (const f of readdirSync(join(root, "migrations")).filter((f) => f.endsWith(".sql")).sort()) {
    const version = f.split("_")[0];
    if (done.has(version)) { console.log("skip", f); continue; }
    await client.query("begin");
    try {
      await client.query(readFileSync(join(root, "migrations", f), "utf8"));
      await client.query("insert into supabase_migrations.schema_migrations (version, name) values ($1,$2)", [version, f]);
      await client.query("commit");
      console.log("applied", f);
    } catch (e) { await client.query("rollback"); throw new Error(`${f}: ${e.message}`); }
  }
  if (process.argv.includes("--seed")) { await client.query(readFileSync(join(root, "seed.sql"), "utf8")); console.log("seeded"); }
} finally { await client.end(); }
