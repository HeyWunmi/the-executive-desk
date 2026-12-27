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
        fullPage: stage !== 'event' && stage !== 'daniel',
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
  await check('welcome')
  await button('Read the briefing').click()
  await check('brief')
  await button('Start practice').click()
  await check('inbox')
  await expect(page.getByText('8 unread')).toBeVisible()
  if (info.project.name === 'desktop') {
    await button('Collapse conversation').click()
    await expect(page.locator('aside')).toHaveCount(0)
    await button('Daniel').click()
  }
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
  await button('Files').click()
  await page.getByRole('button', { name: /Office directory/ }).click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.reload()
  await page
    .getByRole('button', { name: /Nadia Cole/ })
    .first()
    .click()
  await expect(page.getByLabel('Message', { exact: true })).toHaveValue(
    'Thanks for the details.',
  )
  await button('Send reply').click()
  await check('event')
  await page.getByRole('button', { name: /New mail/ }).click()
  await button('Forward').click()
  await page.getByRole('combobox').selectOption('Lola Peters')
  await page
    .getByLabel('Message', { exact: true })
    .fill('Please check availability.')
  await check('compose')
  await button('Send forward').click()
  await button('Notes').click()
  await page.getByLabel('Private notes').fill('Follow up')
  await page.keyboard.press('Escape')
  await button('Daniel').click()
  await button('Write an update').click()
  await page
    .getByLabel('Executive update', { exact: true })
    .fill('The room hold changed.')
  await button('Send update').click()
  await expect(page.getByText(/Thanks for the update/)).toBeVisible()
  await check('daniel')
  await page.keyboard.press('Escape')
  await button('Pause').click()
  await button('Resume practice').click()
  await button('Review').click()
  await expect(page.getByText(/3 sent/)).toBeVisible()
  await check('review')
  await button('Submit practice').click()
  await button('Confirm submission').click()
  await expect(page.getByText('Practice submitted')).toBeVisible()
  await check('end')
  expect(requests).toEqual([])
})

test('tablet navigation, filtering and unsent work', async ({ page }, info) => {
  await page.setViewportSize({
    width: info.project.name === 'mobile' ? 320 : 820,
    height: 900,
  })
  await page.goto('/prototype/inbox')
  const click = (name: string) =>
    page.getByRole('button', { name, exact: true }).first().click()
  await click('Read the briefing')
  await click('Start practice')
  await page.getByLabel('Search mail').fill('Nadia')
  await expect(page.locator('.mail')).toHaveCount(1)
  await page.locator('.mail').press('Enter')
  await click('Forward')
  await expect(
    page.getByRole('button', { name: 'Send forward' }),
  ).toBeDisabled()
  await page.getByLabel('Message', { exact: true }).fill('Can you advise?')
  await click('Notes')
  await page.getByLabel('Private notes').fill('Call studio')
  await page.keyboard.press('Escape')
  await expect(page.getByLabel('Message', { exact: true })).toHaveValue(
    'Can you advise?',
  )
  await click('Inbox')
  await click('Drafts')
  await expect(page.locator('.mail')).toHaveCount(1)
  await click('Review')
  await expect(page.getByText('1 unsent drafts')).toBeVisible()
  await click('Submit practice')
  await click('Cancel')
  await click('Back to work')
  await click('Notes')
  await expect(page.getByLabel('Private notes')).toHaveValue('Call studio')
  await page.keyboard.press('Escape')
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true)
})
