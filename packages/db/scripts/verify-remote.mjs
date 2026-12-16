import pg from "pg";
const c = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
await c.connect();
const r = await c.query("select relname, relrowsecurity from pg_class where relnamespace='public'::regnamespace and relkind='r' order by 1");
console.log("RLS off:", r.rows.filter((x) => !x.relrowsecurity).map((x) => x.relname));
console.log("tables:", r.rowCount);
console.log("queues:", (await c.query("select queue_name from pgmq.list_queues()")).rows);
console.log("seed:", (await c.query("select (select count(*) from teams) t,(select count(*) from checklists) c")).rows[0]);
await c.end();
