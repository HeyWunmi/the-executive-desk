// Offline PostgreSQL JSONB hashing, matching v3_hash. Never imports a bundle.
import { readFileSync, writeFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
const payload = JSON.parse(readFileSync(process.argv[2], 'utf8'))
if (!process.argv[3]) throw new Error('Private output path required')
const db = new PGlite()
try {
  const result = await db.query(
    "select encode(sha256(convert_to($1::jsonb::text,'UTF8')),'hex') as registration_digest, encode(sha256(convert_to(($1::jsonb->'policy')::text,'UTF8')),'hex') as policy_digest",
    [JSON.stringify(payload)],
  )
  writeFileSync(process.argv[3], JSON.stringify(result.rows[0]), {
    mode: 0o600,
    flag: 'wx',
  })
  console.log('Offline registry digests written. No remote service contacted.')
} finally {
  await db.close()
}
