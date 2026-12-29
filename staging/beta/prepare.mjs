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
const candidate = process.argv[3] === 'candidate'
const folder = candidate ? 'candidate' : 'functions'
const policy = readFileSync(join(privateRoot, 'policy.mjs'))
const handler = readFileSync(join(privateRoot, folder, 'api/northstar.js'))
const sha = (b) => createHash('sha256').update(b).digest('hex')
const middleware = readFileSync(join(privateRoot, folder, '_middleware.js'))
if (
  sha(middleware) !==
  (candidate
    ? '5c085cb2e92a37668b5755110ec13cb1c99d0e27beae063a86eced24cc0dbe96'
    : 'c58815891d88ae406ae788a3d7ca452597d723afb6c13e2dddddad9007c7ce7b')
)
  throw Error('Access middleware mismatch')
if (
  sha(policy) !==
    '676f84c8eb720253b19191054f2e641b765b615f5af22b11385b66a9218b9a36' ||
  sha(handler) !==
    (candidate
      ? '1412be2ac6adec99866eda08d9d959e2e9c21230824474535a7f1046b482366a'
      : 'dcd5493a621db415eeee3402504278724148be4706ee5f9d4153eb630d038c50')
)
  throw Error('Private source mismatch')
const site = process.env.VITE_TURNSTILE_SITE_KEY
if (!site || !/^[-_a-zA-Z0-9]{5,100}$/.test(site))
  throw Error('Missing Turnstile site key')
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
    VITE_NORTHSTAR: candidate ? 'candidate' : 'beta-staging',
    VITE_TURNSTILE_SITE_KEY: site,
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
  !assets.includes(site) ||
  /NS_SERVICE_KEY|beta_step|beta_limit|NS_RATE_SALT|sb_secret_[a-zA-Z0-9_-]+|ns_step|swvmiyztuxjfhdhbunts/.test(
    assets,
  )
)
  throw Error('Unexpected public bindings')
cpSync('dist', join(dir, 'dist'), { recursive: true })
mkdirSync(join(dir, 'functions/api'), { recursive: true })
writeFileSync(join(dir, 'functions/api/northstar.js'), handler)
writeFileSync(join(dir, 'functions/_middleware.js'), middleware)
writeFileSync(join(dir, 'policy.mjs'), policy)
writeFileSync(
  join(dir, 'dist/_routes.json'),
  JSON.stringify({ version: 1, include: ['/*'], exclude: [] }),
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
