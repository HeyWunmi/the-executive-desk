import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
test('NovaSync assets, typography, white surfaces, keyboard focus and contrast', async ({
  page,
}) => {
  const failures: string[] = []
  page.on('pageerror', (error) => failures.push(error.message))
  for (const route of [
    '/',
    '/register',
    '/login',
    '/forgot-password',
    '/verify-email',
    '/reset-password',
  ]) {
    await page.goto(route)
    await page.evaluate(() => document.fonts.ready)
    expect(
      await page.evaluate(() => getComputedStyle(document.body).fontFamily),
    ).toContain('Plus Jakarta Sans')
    expect(
      await page.evaluate(
        () => getComputedStyle(document.documentElement).backgroundColor,
      ),
    ).toBe('rgb(255, 255, 255)')
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy()
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze()
    expect(results.violations).toEqual([])
  }
  await page.goto('/')
  const logo = page.getByRole('img', { name: 'NovaSync Solutions' }).first()
  await expect(logo).toBeVisible()
  expect(
    await logo.evaluate(
      (img: HTMLImageElement) =>
        img.complete && img.naturalWidth === 705 && img.naturalHeight === 520,
    ),
  ).toBeTruthy()
  const cta = page.getByRole('link', { name: 'Start your journey' })
  await cta.focus()
  await expect(cta).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(
    page.getByRole('link', { name: 'Explore the experience' }),
  ).toBeFocused()
  expect(failures).toEqual([])
})
