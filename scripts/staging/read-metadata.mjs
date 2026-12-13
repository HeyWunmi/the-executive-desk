// Read-only catalog inventory; never reads candidate data, function bodies or bundle bodies.
import { readFileSync, writeFileSync } from 'node:fs'
import pg from 'pg'
import {
  validateTarget,
  validateDatabase,
  compareInventory,
} from './contracts.mjs'
import { inventory } from './inventory.mjs'
let client
try {
  const config = JSON.parse(readFileSync(process.argv[2], 'utf8'))
  const target = validateTarget(config)
  if (process.env.STAGING_METADATA_READ !== 'approved')
    throw new Error('Read authorization missing')
  const connectionString = process.env.STAGING_DATABASE_URL
  validateDatabase(connectionString, target)
  if (!process.argv[3]) throw new Error('Private output path required')
  client = new pg.Client({
    connectionString,
    ssl: { rejectUnauthorized: true },
    connectionTimeoutMillis: 10000,
    application_name: 'executive-desk-readonly-inventory',
  })
  await client.connect()
  await client.query('BEGIN READ ONLY')
  await client.query("SET LOCAL statement_timeout = '10s'")
  const exists = (
    await client.query(
      "select to_regclass('supabase_migrations.schema_migrations') is not null as present",
    )
  ).rows[0].present
  const applied = exists
    ? (
        await client.query(
          'select version from supabase_migrations.schema_migrations order by version',
        )
      ).rows
    : null
  const tables = (
    await client.query(
      "select n.nspname as schema,c.relname as name,c.relrowsecurity as rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','assessment_private') and c.relkind in ('r','p') order by 1,2",
    )
  ).rows
  const functions = (
    await client.query(
      "select n.nspname as schema,p.proname as name,pg_get_function_identity_arguments(p.oid) as arguments,p.prosecdef as security_definer,p.proconfig as settings,has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,has_function_privilege('authenticated',p.oid,'EXECUTE') as candidate_execute from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','assessment_private') order by 1,2,3",
    )
  ).rows
  await client.query('ROLLBACK')
  const local = inventory()
  writeFileSync(
    process.argv[3],
    JSON.stringify(
      {
        project_ref: target.ref,
        observed_at: new Date().toISOString(),
        applied_versions: applied,
        unknown_remote_versions:
          applied?.filter((r) => !local.some((m) => m.version === r.version)) ??
          null,
        migrations: compareInventory(local, applied),
        tables,
        functions,
        caution:
          'Ledger presence is not checksum/schema equivalence. Reconcile manual SQL separately.',
      },
      null,
      2,
    ),
    { mode: 0o600, flag: 'wx' },
  )
  console.log(
    'Read-only metadata captured privately; no candidate records read or modified.',
  )
} catch {
  console.error(
    'Metadata capture blocked or failed. Check target confirmation, read-only credentials, TLS, network access and private output path. No credential details logged.',
  )
  process.exitCode = 1
} finally {
  await client?.end().catch(() => {})
}
