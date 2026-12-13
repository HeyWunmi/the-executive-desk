import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { readFileSync } from 'node:fs'
import { validateTarget } from './contracts.mjs'
const cfg = JSON.parse(readFileSync(process.env.STAGING_TARGET_FILE, 'utf8'))
const target = validateTarget(cfg)
test('real login, intended destination, profile, refresh, keyboard and logout', async ({
  page,
}) => {
  let blocked = false
  const allowed = new Set([target.origin, target.supabase])
  await page.route('**/*', (route) => {
    if (!allowed.has(new URL(route.request().url()).origin)) {
      blocked = true
      return route.abort()
    }
    return route.continue()
  })
  await page.goto('/workspace/profile')
  await expect(page).toHaveURL(/\/login\?next=/)
  await page.getByLabel('Email address').fill(cfg.test_identities[0].email)
  await page
    .getByLabel('Password', { exact: true })
    .fill(process.env.STAGING_TEST_PASSWORD_1)
  const signedIn = page.waitForResponse(
    (response) =>
      response.url().startsWith(target.supabase + '/auth/v1/token') &&
      response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  const authResult = await (await signedIn).json()
  expect(authResult.user?.id === cfg.test_identities[0].id).toBe(true)
  await expect(page).toHaveURL(/\/workspace\/profile$/)
  await expect(
    page.getByRole('heading', { name: 'Candidate profile' }),
  ).toBeVisible()
  const before = await page
    .getByLabel('Full name', { exact: true })
    .inputValue()
  await page.reload()
  await expect(page.getByLabel('Full name', { exact: true })).toHaveValue(
    before,
  )
  await page.keyboard.press('Tab')
  expect(
    await page.evaluate(() => document.activeElement !== document.body),
  ).toBe(true)
  expect(
    (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze())
      .violations.length,
  ).toBe(0)
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true)
  await page.getByRole('button', { name: /sign out/i }).click()
  await page.goto('/workspace/profile')
  await expect(page).toHaveURL(/\/login\?next=/)
  expect(blocked).toBe(false)
})
