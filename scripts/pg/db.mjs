// Τοπική απομονωμένη Postgres (ΟΧΙ η live βάση). Χρήση: node scripts/pg/db.mjs reset
import pg from 'pg'; import fs from 'fs'; import path from 'path';
const cfg = { host: '127.0.0.1', port: Number(process.env.HPG_PORT || 54329), user: 'postgres' };
export async function client(db = 'hyperadar_test') { const c = new pg.Client({ ...cfg, database: db }); await c.connect(); return c; }
export async function reset(db = 'hyperadar_test') {
  const root = await client('postgres');
  await root.query(`drop database if exists ${db} with (force)`); await root.query(`create database ${db}`); await root.end();
  const c = await client(db);
  const dir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..', 'supabase');
  for (const f of ['../scripts/pg/supabase_stub.sql', 'migrations/20261205000000_hyperadar_credits.sql', 'migrations/20261205000100_hyperadar_credits_v2.sql', 'drafts_2027/002_hyperadar_2027_phase2.sql'])
    await c.query(fs.readFileSync(path.join(dir, f), 'utf8'));
  return c;
}
if (process.argv[2] === 'reset') { const c = await reset(); console.log('ok'); await c.end(); }
