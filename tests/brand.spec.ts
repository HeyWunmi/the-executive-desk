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
  await expect(page.getByText('MORE THAN WHAT YOU KNOW.')).toHaveCount(0)
  await expect(page.locator('.feature-grid svg')).toHaveCount(0)
  await expect(
    page.locator('.orbit, .floating-note, .welcome-symbol'),
  ).toHaveCount(0)
  await expect(page.locator('.desk-window')).toHaveCSS('transform', 'none')
  const logo = page.getByRole('img', { name: 'NovaSync Solutions' }).first()
  await expect(logo).toBeVisible()
  expect(
    await logo.evaluate(
      (img: HTMLImageElement) =>
        img.complete && img.naturalWidth === 705 && img.naturalHeight === 520,
    ),
  ).toBeTruthy()
  const cta = page.getByRole('link', { name: 'Start your journey' })
  await expect(cta).toHaveCSS('background-color', 'rgb(91, 10, 43)')
  await cta.hover()
  await expect(cta).toHaveCSS('background-color', 'rgb(130, 22, 64)')
  await expect(cta).toHaveCSS('text-decoration-line', 'underline')
  const bounds = await logo.boundingBox()
  expect(bounds!.width).toBeGreaterThanOrEqual(84)
  expect(bounds!.width / bounds!.height).toBeCloseTo(705 / 520, 1)
  await expect(page.locator('.mini-nav')).toHaveCSS(
    'color',
    'rgb(255, 255, 255)',
  )
  await cta.focus()
  await expect(cta).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(
    page.getByRole('link', { name: 'Explore the experience' }),
  ).toBeFocused()
  expect(failures).toEqual([])
})
