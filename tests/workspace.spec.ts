import { expect, test } from '@playwright/test'
test('public journey and anonymous workspace protection', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Start your journey' }).click()
  await expect(
    page.getByRole('heading', { name: 'Take your seat.' }),
  ).toBeVisible()
  for (const route of [
    '/workspace',
    '/workspace/profile',
    '/workspace/results',
    '/workspace/inbox',
    '/workspace/calendar',
    '/workspace/chat',
    '/workspace/tasks',
    '/workspace/documents',
    '/workspace/onboarding',
    '/workspace/orientation',
    '/workspace/missions/5',
  ]) {
    await page.goto(route)
    await expect(page).toHaveURL(new RegExp('/login\\?next='))
    await expect(
      page.getByRole('heading', { name: 'Welcome back.' }),
    ).toBeVisible()
    await expect(
      page.getByRole('navigation', { name: 'Workspace' }),
    ).toHaveCount(0)
  }
})
test('auth pages are responsive and reset requires a session', async ({
  page,
}) => {
  for (const route of [
    '/',
    '/login',
    '/register',
    '/forgot-password',
    '/verify-email',
    '/reset-password',
    '/auth/callback',
  ]) {
    await page.goto(route)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBeTruthy()
  }
  await page.goto('/reset-password')
  await expect(page.getByRole('alert')).toContainText('valid recovery link')
})
