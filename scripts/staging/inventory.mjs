import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { compareInventory } from './contracts.mjs'
export function inventory() {
  const root = new URL('../../supabase/migrations/', import.meta.url)
  const names = readdirSync(root)
    .filter((n) => /^\d+_.+\.sql$/.test(n))
    .sort()
  if (new Set(names.map((n) => n.split('_')[0])).size !== names.length)
    throw new Error('Duplicate migration version.')
  return names.map((name, i) => ({
    version: name.split('_')[0],
    file: `supabase/migrations/${name}`,
    sha256: createHash('sha256')
      .update(readFileSync(new URL(name, root)))
      .digest('hex'),
    depends_on: i ? names[i - 1].split('_')[0] : null,
  }))
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const output = process.argv[2]
  if (!output)
    throw new Error(
      'Provide an output JSON path. This tool performs no network access.',
    )
  writeFileSync(
    output,
    JSON.stringify(
      {
        applied_inventory: 'unverified',
        migrations: compareInventory(inventory(), null),
      },
      null,
      2,
    ) + '\n',
    { mode: 0o600 },
  )
  console.log('Local migration inventory written. No database contacted.')
}
