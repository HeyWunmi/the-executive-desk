// Creates and removes only its own loopback-bound disposable PostgreSQL container.
import { execFileSync, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
const name = `executive-v3-test-${randomUUID()}`
const env = { ...process.env }
for (const key of [
  'DOCKER_HOST',
  'DOCKER_CONTEXT',
  'DOCKER_TLS',
  'DOCKER_TLS_VERIFY',
  'DOCKER_CERT_PATH',
])
  delete env[key]
const docker = (...args) =>
  execFileSync('docker', ['--host=unix:///var/run/docker.sock', ...args], {
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
let created = false
try {
  docker(
    'run',
    '--rm',
    '-d',
    '--name',
    name,
    '-e',
    'POSTGRES_HOST_AUTH_METHOD=trust',
    '-e',
    'POSTGRES_DB=v3_disposable',
    '-p',
    '127.0.0.1::5432',
    'postgres:16-alpine',
  )
  created = true
  let ready = false
  for (let i = 0; i < 30; i++) {
    try {
      docker('exec', name, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres')
      ready = true
      break
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
  }
  if (!ready) throw new Error('Disposable PostgreSQL did not become ready')
  const port = docker('port', name, '5432/tcp').match(
    /^127\.0\.0\.1:(\d+)$/,
  )?.[1]
  if (!port) throw new Error('Expected loopback-only database port')
  const result = spawnSync(
    process.execPath,
    ['--test', 'tests/integration/v3-postgres.test.mjs'],
    {
      stdio: 'inherit',
      env: {
        ...process.env,
        V3_TEST_DATABASE_URL: `postgresql://postgres@127.0.0.1:${port}/v3_disposable`,
        V3_TEST_ALLOW_DISPOSABLE: 'yes',
      },
    },
  )
  process.exitCode = result.status ?? 1
} finally {
  if (created) docker('rm', '-f', name)
}
