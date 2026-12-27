import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
test('isolated inbox journey', async ({ page }, info) => {
  const requests: string[] = []
  page.on('request', (r) => {
    if (
      r.method() !== 'GET' ||
      !r.url().startsWith('http://127.0.0.1:3000/') ||
      /supabase|\/rpc\//i.test(r.url())
    )
      requests.push(r.url())
  })
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true }).first()
  async function check(stage: string) {
    await page.evaluate(() => document.fonts.ready)
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true)
    if (process.env.SHOTS)
      await page.screenshot({
        path:
          process.env.SHOTS + '/' + info.project.name + '-' + stage + '.png',
      })
    const a = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    expect
      .soft(a.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]))
      .toEqual([])
  }
  if (info.project.name === 'desktop')
    await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/prototype/inbox')
  await button('Read the briefing').click()
  await check('brief')
  await button('Start practice').click()
  await check('inbox')
  await page
    .getByRole('button', { name: /Nadia Cole/ })
    .first()
    .click()
  await check('reader')
  await button('Studio brief.txt').click()
  await page.keyboard.press('Escape')
  await expect(button('Studio brief.txt')).toBeFocused()
  await button('Flag email').click()
  await button('Reply').click()
  await page
    .getByLabel('Message', { exact: true })
    .fill('Thanks for the details.')
  await page.reload()
  await page
    .getByRole('button', { name: /Nadia Cole/ })
    .first()
    .click()
  await button('Send reply').click()
  await page.getByRole('button', { name: /New mail/ }).click()
  await button('Forward').click()
  await page.getByRole('combobox').selectOption('Lola Peters')
  await page
    .getByLabel('Message', { exact: true })
    .fill('Please check availability.')
  await button('Send forward').click()
  await button('Notes').click()
  await page.getByLabel('Private notes').fill('Follow up')
  await button('Daniel').click()
  await button('Write an update').click()
  await page
    .getByLabel('Message', { exact: true })
    .fill('The room hold changed.')
  await button('Send update').click()
  await button('Pause').click()
  await button('Resume practice').click()
  await button('Review').click()
  await expect(page.getByText(/3 sent/)).toBeVisible()
  await check('review')
  await button('Submit practice').click()
  await button('Confirm submission').click()
  await expect(page.getByText('Practice submitted')).toBeVisible()
  expect(requests).toEqual([])
})
