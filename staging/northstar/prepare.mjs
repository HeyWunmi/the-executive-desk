// Build a private Pages working directory. Never publish the parent of dist.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  readFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  writeFileSync,
  readdirSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
const ref = 'rmrxjlmwjtlxaqvdsdjb'
const privateRoot = resolve(process.argv[2] || '')
const policy = readFileSync(join(privateRoot, 'policy.mjs'))
const handler = readFileSync(join(privateRoot, 'functions/api/northstar.js'))
const sha = (b) => createHash('sha256').update(b).digest('hex')
if (
  sha(policy) !==
    '676f84c8eb720253b19191054f2e641b765b615f5af22b11385b66a9218b9a36' ||
  sha(handler) !==
    '76e72b5bf2e279674430d63052db5f6495fd85c3f0ea981c0434600a39ca8b8b'
)
  throw Error('Private source mismatch')
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
if (!key?.startsWith('sb_publishable_'))
  throw Error('Use only the staging publishable key')
process.umask(0o077)
const dir = mkdtempSync(join(tmpdir(), 'northstar-'))
execFileSync('npm', ['run', 'build'], {
  stdio: 'inherit',
  env: {
    HOME: process.env.HOME,
    PATH: process.env.PATH,
    VITE_NORTHSTAR: 'staging',
    VITE_SUPABASE_URL: 'https://' + ref + '.supabase.co',
    VITE_SUPABASE_PUBLISHABLE_KEY: key,
  },
})
const assets = readdirSync('dist/assets')
  .filter((x) => x.endsWith('.js'))
  .map((x) => readFileSync(join('dist/assets', x), 'utf8'))
  .join('\n')
const refs = [...assets.matchAll(/([a-z0-9]{20})\.supabase\.co/g)].map(
  (x) => x[1],
)
if (
  !refs.includes(ref) ||
  refs.some((x) => x !== ref) ||
  !assets.includes(key) ||
  /NS_SERVICE_KEY|sb_secret_[a-zA-Z0-9_-]+|ns_step|swvmiyztuxjfhdhbunts/.test(assets)
)
  throw Error('Unexpected public bindings')
cpSync('dist', join(dir, 'dist'), { recursive: true })
mkdirSync(join(dir, 'functions/api'), { recursive: true })
writeFileSync(join(dir, 'functions/api/northstar.js'), handler)
writeFileSync(join(dir, 'policy.mjs'), policy)
writeFileSync(
  join(dir, 'dist/_routes.json'),
  JSON.stringify({ version: 1, include: ['/api/northstar'], exclude: [] }),
)
execFileSync(
  'wrangler',
  ['pages', 'functions', 'build', '--outfile=worker-check.js'],
  {
    cwd: dir,
    stdio: 'inherit',
    env: { HOME: dir, PATH: process.env.PATH, WRANGLER_SEND_METRICS: 'false' },
  },
)
console.log('Private working directory, serve only dist:', dir)
