import { defineConfig, devices } from '@playwright/test'
import { readFileSync, mkdirSync, chmodSync } from 'node:fs'
import { resolve } from 'node:path'
import { validateTarget } from './contracts.mjs'
if (process.env.STAGING_HOSTED_TESTS !== 'separately-authorized')
  throw new Error('Hosted browser execution requires separate authorization.')
const config = JSON.parse(readFileSync(process.env.STAGING_TARGET_FILE, 'utf8'))
const target = validateTarget(config)
if (
  !config.test_identities?.[0]?.approved ||
  !process.env.STAGING_TEST_PASSWORD_1
)
  throw new Error('Approved identity and protected password required.')
const output = resolve(
  process.env.STAGING_PRIVATE_OUTPUT || '/tmp/executive-desk-staging-browser',
)
if (output.startsWith(resolve('.') + '/'))
  throw new Error('Keep hosted output outside the public checkout.')
mkdirSync(output, { recursive: true, mode: 0o700 })
chmodSync(output, 0o700)
export default defineConfig({
  testDir: '.',
  testMatch: 'browser.spec.mjs',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['./safe-reporter.mjs']],
  outputDir: output,
  use: {
    baseURL: target.origin,
    trace: 'off',
    screenshot: 'off',
    video: 'off',
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    {
      name: 'mobile-chromium',
      use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' },
    },
    { name: 'desktop-firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'mobile-webkit', use: { ...devices['iPhone 13'] } },
  ],
})
