import { validateReviews } from './validate-v3-reviews.mjs'
import { validateTravel } from './validate-v3-travel.mjs'
import { validateProject } from './validate-v3-project.mjs'
// Explicitly local-only in this milestone. Never prints bundle content or credentials.
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { validateTools } from './validate-v3-tools.mjs'
const file = process.argv[2]
if (!file) throw new Error('Provide a compiled private file path.')
const bundle = JSON.parse(readFileSync(file, 'utf8'))
validateTools(bundle)
validateProject(bundle)
validateTravel(bundle)
validateReviews(bundle)
if (process.argv[3] === '--import-local') {
  const url = new URL(process.env.SUPABASE_URL ?? '')
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    process.env.V3_IMPORT_DISPOSABLE !== 'yes'
  )
    throw new Error(
      'Only an explicitly disposable loopback service may be used.',
    )
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) throw new Error('Service role environment variable required.')
  const client = createClient(url.href, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { error } = await client.rpc(
    bundle.bundle.evidence
      ? 'v3_register_evidence'
      : bundle.bundle.grading
        ? 'v3_register_reviews'
        : bundle.bundle.travel
          ? 'v3_register_travel'
          : bundle.bundle.project
            ? 'v3_register_project'
            : 'v3_register_workplace',
    { p: bundle },
  )
  if (error)
    throw new Error(
      'Registration failed; inspect the private service audit without publishing content.',
    )
  console.log('Registered disabled, test-only workplace bundle.')
} else console.log('Workplace validation passed. Nothing imported.')
