import { readdir, readFile } from 'node:fs/promises'
async function scan(path) {
  for (const entry of await readdir(path, { withFileTypes: true })) {
    const file = `${path}/${entry.name}`
    if (entry.isDirectory()) await scan(file)
    else if (/\.(js|html|json|map)$/.test(file)) {
      const text = await readFile(file, 'utf8')
      if (
        /SUPABASE_SERVICE_ROLE_KEY|OPENAI_API_KEY|blocked_forwards|claim_assessment_grade|Synthetic integration fixture|test-rubric-1|synthetic-policy|import_assessment_suite|rule_match|retry_rule_grade|PRIVATE_.*CANARY|v3-tools-1|v3_register_workplace|v3_register_project|v3-project-1|v3-travel-1|v3_register_reviews|v3-scoring-matrix-1|opportunity_supported|v3_register_travel|withdraw_unapproved|source_commit|Loopback test bridge/.test(
          text,
        )
      )
        throw new Error(
          'Server-only or test-only content found in public build',
        )
    }
  }
}
await scan('dist')
console.log('Public build boundary check passed.')
