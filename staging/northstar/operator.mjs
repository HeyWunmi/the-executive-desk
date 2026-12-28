// Run from a reviewed checkout with pg installed. No configurable hostname.
import pg from 'pg'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8')
const mode = process.argv[2]
if (
  !['check', 'install-reviewed', 'verify'].includes(mode) ||
  !process.env.NS_DB_PASSWORD ||
  !process.env.NS_CA
)
  throw Error('Expected mode and staging credentials')
const sql = read('202612290001_northstar.sql')
if (
  createHash('sha256').update(sql).digest('hex') !==
  '0b4f7a5f9808347fab0b5998f9ad058609331db8c148269314e4249bb6ca4c9f'
)
  throw Error('Unexpected migration')
const db = new pg.Client({
  host: 'db.rmrxjlmwjtlxaqvdsdjb.supabase.co',
  user: 'postgres',
  database: 'postgres',
  port: 5432,
  password: process.env.NS_DB_PASSWORD,
  ssl: { ca: readFileSync(process.env.NS_CA), rejectUnauthorized: true },
  connectionTimeoutMillis: 10000,
})
await db.connect()
try {
  await db.query(mode === 'install-reviewed' ? 'begin' : 'begin read only')
  await db.query(
    "set local lock_timeout='3s';set local statement_timeout='30s'",
  )
  await db.query(read('pre.sql'))
  if (mode !== 'verify') await db.query(read('fresh.sql'))
  if (mode === 'install-reviewed') await db.query(sql)
  if (mode !== 'check') await db.query(read('verify.sql'))
  await db.query('commit')
  console.log('PASS', mode)
} finally {
  await db.end()
}
