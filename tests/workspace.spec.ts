import { expect, test } from '@playwright/test'
test('public journey, onboarding, and honest mission placeholders', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Show it.',
  )
  await page.getByRole('link', { name: 'Start your journey' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Take your seat.',
  )
  await page
    .getByRole('link', { name: 'Explore the Phase 1 workspace' })
    .click()
  await expect(
    page.getByRole('link', { name: 'View mission outline' }),
  ).toHaveCount(5)
  await page.getByRole('link', { name: 'Start Assessment' }).click()
  await expect(
    page.getByRole('heading', { name: 'Daniel Okafor' }),
  ).toBeVisible()
  await page.getByRole('link', { name: 'View first mission outline' }).click()
  await expect(
    page.getByRole('heading', { name: 'This mission is not available yet.' }),
  ).toBeVisible()
  expect(errors).toEqual([])
})
test('workspace tools, deep links, mobile navigation and layout', async ({
  page,
  isMobile,
}) => {
  for (const route of [
    '/',
    '/login',
    '/register',
    '/workspace',
    '/workspace/onboarding',
    '/workspace/inbox',
    '/workspace/calendar',
    '/workspace/chat',
    '/workspace/tasks',
    '/workspace/documents',
    '/workspace/profile',
    '/workspace/missions/5',
    '/not-found',
  ]) {
    await page.goto(route)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBeTruthy()
  }
  await page.goto('/workspace')
  if (isMobile)
    await page.getByRole('button', { name: 'Workspace menu' }).click()
  await page.getByRole('link', { name: 'Inbox', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Your inbox is taking shape.' }),
  ).toBeVisible()
})
test('keyboard skip link reaches main content', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur())
  await page.keyboard.press('Control+Home')
  await page.keyboard.press('Tab')
  // Route focus starts at main; focus the skip link to verify its keyboard action independently.
  await page.getByRole('link', { name: 'Skip to content' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#main-content')).toBeFocused()
})
