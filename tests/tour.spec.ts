import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
test('five connected practice missions', async ({ page }, info) => {
  test.setTimeout(120000)
  const commands: { type: string; args: unknown[] }[] = []
  await page.exposeFunction(
    'collectLocalIntent',
    (command: { type: string; args: unknown[] }) => {
      commands.push(command)
    },
  )
  await page.addInitScript(() => {
    window.addEventListener('northstar-command', (event) =>
      (
        window as unknown as { collectLocalIntent: (c: unknown) => void }
      ).collectLocalIntent((event as CustomEvent).detail),
    )
  })
  const network: string[] = []
  page.on('request', (r) => {
    if (
      r.method() !== 'GET' ||
      !r.url().startsWith('http://127.0.0.1:3000/') ||
      r.url().includes('/rpc/')
    )
      network.push(r.url())
  })
  if (info.project.name === 'desktop')
    await page.setViewportSize({ width: 1440, height: 960 })
  const btn = (name: string) =>
    page.getByRole('button', { name, exact: true }).first()
  const click = (name: string) => btn(name).click()
  const match = (name: RegExp) =>
    page.getByRole('button', { name }).first().click()
  async function shot(n: number, part: string) {
    await page.evaluate(async () => {
      await document.fonts.ready
      window.scrollTo(0, 0)
      document.querySelector('.bench')?.scrollTo(0, 0)
    })
    expect
      .soft(
        await page.evaluate(() =>
          [
            document.documentElement,
            ...document.querySelectorAll('.bench, nav'),
          ].every((x) => x.scrollWidth <= x.clientWidth + 1),
        ),
      )
      .toBe(true)
    if (process.env.SHOTS)
      await page.screenshot({
        path:
          process.env.SHOTS +
          '/' +
          info.project.name +
          '-' +
          n +
          '-' +
          part +
          '.png',
        fullPage: true,
      })
    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    expect
      .soft(axe.violations.map((v) => [v.id, v.nodes.map((x) => x.target)]))
      .toEqual([])
  }
  await page.goto('/prototype/inbox')
  await click('Read the briefing')
  for (let n = 1; n <= 5; n++) {
    await click('Start practice')
    await shot(n, 'work')
    switch (n) {
      case 1:
        await match(/Nadia Cole/)
        await click('Flag email')
        await click('Reply')
        await page
          .getByLabel('Message', { exact: true })
          .fill('Thank you for the quote.')
        await click('Send reply')
        await match(/New mail/)
        break
      case 2:
        await click('Day')
        await click('Week')
        await match(/15:00/)
        await click('Request meeting')
        await expect(btn('Confirm invitation')).toBeDisabled()
        await page.getByRole('button', { name: /15:00/ }).last().click()
        await click('Request meeting')
        await shot(2, 'conflict')
        await click('Confirm invitation')
        await click('Notify attendees')
        break
      case 3:
        await match(/Cost summary/)
        await page
          .getByLabel('Project note')
          .fill('Checking the source figures.')
        await click('Save note')
        await click('Follow up with Amara')
        await page
          .getByLabel('Message', { exact: true })
          .fill('When can you send the summary?')
        await click('Send message')
        await shot(3, 'thread')
        await click('Board')
        break
      case 4:
        await click('Documents')
        await match(/Guest register/)
        await shot(4, 'access')
        await click('Share document')
        await expect(page.getByText(/Sharing blocked/).first()).toBeVisible()
        await click('Expense')
        await click('Release payment')
        await click('Request approval')
        await click('Send to Finance')
        break
      case 5:
        await page
          .getByLabel('Recommendation for Daniel')
          .fill('Evening arrival.')
        await click('Save for comparison')
        await click('Request trip approval')
        await click('Flights')
        await shot(5, 'flights')
        await expect(
          page.getByRole('button', { name: /Palm 12/ }),
        ).toBeDisabled()
        await match(/Sunbird 20/)
        await match(/Palm 39/)
        await click('Itinerary')
        await page
          .getByLabel('Recommendation for Daniel')
          .fill('Revised outbound and later return.')
        await click('Request trip approval')
        await expect(page.getByText('Approved', { exact: true })).toBeVisible()
    }
    await page.reload()
    if (n > 1) await expect(page.locator('.development')).toBeVisible()
    await shot(n, 'change')
    await click('Notes')
    if (n > 1) await expect(page.getByText('Earlier handovers')).toBeVisible()
    await click('My Notes')
    await page.getByLabel('Private notes').fill('Local note ' + n)
    await page.keyboard.press('Escape')
    await click('Review')
    await expect(page.getByText(/passed|correct decision/i)).toHaveCount(0)
    await click('Submit practice')
    await click('Confirm submission')
    await expect(page.getByText('Prototype practice finished')).toBeVisible()
    if (n < 5) await match(/^Next ·/)
  }
  await click('Owner preview')
  await match(/^2\. Everyone/)
  await expect(page.getByText('Prototype practice finished')).toBeVisible()
  await click('Owner preview')
  await click('Reset current mission')
  await click('Clear and restart')
  await expect(btn('Start practice')).toBeVisible()
  expect(network).toEqual([])
  expect(
    commands.filter((c) => c.type === 'submit').map((c) => c.args[0]),
  ).toEqual([1, 2, 3, 4, 5])
  if (process.env.LOCAL_REPLAY) {
    const { writeFileSync } = await import('node:fs')
    writeFileSync(
      process.env.LOCAL_REPLAY + '/' + info.project.name + '.json',
      JSON.stringify(commands),
    )
  }
})
