import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
test('isolated inbox journey', async ({ page }, info) => {
  test.setTimeout(60000)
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
    await expect(page.locator('header img')).toBeVisible()
    await page.evaluate(async () => {
      await document.querySelector('img')!.decode()
      await document.fonts.ready
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      )
    })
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
  await expect(
    page.getByRole('heading', { name: 'Welcome to Northstar Advisory' }),
  ).toBeVisible()
  await expect(button('Read the briefing')).toBeEnabled()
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
  await page
    .getByRole('combobox', { name: 'Forward to' })
    .selectOption('Lola Peters')
  await page
    .getByLabel('Message', { exact: true })
    .fill('Please check availability.')
  await check('compose')
  await button('Send forward').click()
  await button('Notes').click()
  const collection = page.locator('.notebook')
  await expect(collection.locator('summary')).toHaveCount(5)
  await expect(collection.locator('textarea')).toHaveCount(0)
  await check('workplace-notes')
  const first = collection.locator('summary').first()
  await first.press('Enter')
  await expect(collection.getByText(/I read messages/)).toBeVisible()
  await check('reference')
  await button('My Notes').click()
  await page
    .getByLabel('Private notes')
    .fill('Ask the team about setup time.\nCheck the diary before lunch.')
  await check('my-notes')
  await button('Workplace Notes').click()
  await expect(collection.getByText(/I read messages/)).toBeVisible()
  await expect(collection).not.toContainText('Ask the team')
  await page.keyboard.press('Escape')
  await expect(button('Notes')).toBeFocused()
  await page.reload()
  await button('Notes').click()
  await button('My Notes').click()
  await expect(page.getByLabel('Private notes')).toHaveValue(/Ask the team/)
  await page.keyboard.press('Escape')
  await button('Daniel').click()
  await button('Write an update').click()
  await page
    .getByLabel('Executive update', { exact: true })
    .fill('The room hold changed.')
  await button('Send update').click()
  await expect(page.getByText(/received your message/)).toBeVisible()
  await check('daniel')
  await page.keyboard.press('Escape')
  await button('Pause').click()
  await page.reload()
  await expect(button('Resume practice')).toBeVisible()
  await button('Resume practice').click()
  await page.getByRole('button', { name: /Update: Friday room hold/ }).click()
  await button('Reply').click()
  await page
    .getByLabel('Message', { exact: true })
    .fill('I’ll check the revised times.')
  await button('Review').click()
  await expect(page.getByText(/3 sent/)).toBeVisible()
  await check('review')
  await button('Submit practice').click()
  await button('Confirm submission').click()
  await expect(page.getByText('Prototype practice finished')).toBeVisible()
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
  await click('My Notes')
  await page.getByLabel('Private notes').fill('Call studio')
  await page.keyboard.press('Escape')
  await expect(page.getByLabel('Message', { exact: true })).toHaveValue(
    'Can you advise?',
  )
  await click('Inbox')
  await click('Drafts')
  await expect(page.locator('.mail')).toHaveCount(1)
  await click('Review')
  await expect(page.getByText('1 unsent draft')).toBeVisible()
  await click('Submit practice')
  await click('Cancel')
  await click('Back to work')
  await click('Notes')
  await click('My Notes')
  await expect(page.getByLabel('Private notes')).toHaveValue('Call studio')
  await page.keyboard.press('Escape')
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true)
})

test('forward controls remain reachable with a reduced keyboard viewport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/prototype/inbox')
  for (const name of [
    'Read the briefing',
    'Start practice',
    'Nadia Cole',
    'Forward',
  ])
    await page
      .getByRole('button', { name: new RegExp(name) })
      .first()
      .click()
  await page.locator('select').first().selectOption('Lola Peters')
  const editor = page.getByLabel('Message', { exact: true })
  await editor.click()
  await page.setViewportSize({ width: 390, height: 390 })
  await editor.pressSequentially('Please check.')
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  for (const selector of ['select', 'textarea', 'form .primary']) {
    const hit = await page
      .locator(selector)
      .first()
      .evaluate((el) => {
        const r = el.getBoundingClientRect()
        return el.contains(
          document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
        )
      })
    expect(hit, selector).toBe(true)
  }
  await page.getByRole('button', { name: 'Send forward' }).click()
  await expect(page.getByText(/Forward sent to Lola/)).toBeVisible()
})

test('storage failure is visible and does not disable practice', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Unavailable')
    }
  })
  await page.goto('/prototype/inbox')
  await page.getByText('Read the briefing').click()
  await page.getByText('Start practice').click()
  await expect(page.getByText(/Storage unavailable/)).toBeVisible()
  await expect(page.locator('.mail')).toHaveCount(8)
})

test('calendar is read-only and preserves the meeting email draft', async ({
  page,
}, info) => {
  await page.goto('/prototype/inbox')
  const click = (name: string) =>
    page.getByRole('button', { name, exact: true }).first().click()
  await click('Read the briefing')
  await click('Start practice')
  await page.getByRole('button', { name: /Femi Aina/ }).click()
  await click('Reply')
  const draft = page.getByLabel('Message', { exact: true })
  await draft.fill('Hello Femi,')
  await click('Calendar')
  const dialog = page.getByRole('dialog', { name: 'Calendar' })
  await expect(dialog.getByText(/WAT/)).toBeVisible()
  await expect(dialog.locator('summary')).toHaveCount(4)
  await expect(
    dialog.locator('input,textarea,select,[contenteditable]'),
  ).toHaveCount(0)
  await expect(dialog.getByRole('button')).toHaveCount(1)
  async function check(stage: string) {
    await page.evaluate(() => document.fonts.ready)
    await expect
      .poll(() => dialog.evaluate((d) => d.scrollWidth <= d.clientWidth))
      .toBe(true)
    if (process.env.SHOTS)
      await page.screenshot({
        path:
          process.env.SHOTS + '/' + info.project.name + '-' + stage + '.png',
      })
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    expect(result.violations.map((v) => v.id)).toEqual([])
  }
  await check('calendar')
  await dialog
    .locator('summary')
    .filter({ hasText: 'Client calls' })
    .press('Enter')
  await expect(dialog.getByText('Video conference')).toBeVisible()
  await expect(dialog.getByText('Confirmed · 60 min')).toBeVisible()
  await check('appointment')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Calendar' })).toBeFocused()
  await expect(draft).toHaveValue('Hello Femi,')
  await expect(
    page.getByRole('heading', { name: 'A quick call with Daniel' }),
  ).toBeVisible()
})
