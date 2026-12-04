// Run only on a trusted operator machine or protected private CI runner.
import { readFile } from 'node:fs/promises'
const path = process.argv[2]
if (
  !path ||
  !process.env.SUPABASE_URL ||
  !process.env.SUPABASE_SERVICE_ROLE_KEY
)
  throw new Error(
    'Provide a private JSON path and server Supabase environment variables',
  )
try {
  if (new URL(process.env.SUPABASE_URL).protocol !== 'https:')
    throw new Error('HTTPS required')
  const { version, content, rubric, test_only } = JSON.parse(
    await readFile(path, 'utf8'),
  )
  if (typeof test_only !== 'boolean')
    throw new Error('test_only must be explicit')
  const r = await fetch(
    `${process.env.SUPABASE_URL}/rest/v1/rpc/import_assessment_scenario`,
    {
      method: 'POST',
      signal: AbortSignal.timeout(30000),
      headers: {
        apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_version: version,
        p_content: content,
        p_rubric: rubric,
        p_test_only: test_only,
      }),
    },
  )
  if (!r.ok)
    throw new Error(
      'Import rejected. Check version uniqueness and private schema validation with an administrator.',
    )
  console.log('Scenario import completed.')
} catch {
  console.error('Import failed. No content or credentials have been logged.')
  process.exitCode = 1
}
