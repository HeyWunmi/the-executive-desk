import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
export async function run(step, uid) {
  const { respond, handle } = await import(process.env.NS_WORKER)
  for (const headers of [
    {},
    { authorization: 'Bearer fake', origin: 'https://wrong.invalid' },
    { authorization: 'Bearer fake', origin: 'https://example.invalid' },
  ]) {
    const r = await respond(
      {
        request: new Request('https://example.invalid/api/northstar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
        }),
        env: { NS_PUBLIC_KEY: 'fixture', NS_SERVICE_KEY: 'fixture' },
      },
      async (url) => {
        assert.ok(url.endsWith('/user'))
        return Response.json({}, { status: 401 })
      },
    )
    assert.ok([401, 403].includes(r.status))
  }
  const rpc = (op, data) => step(843, op, data, '6'.repeat(64))
  let state
  for (let m = 1; m <= 5; m++) {
    for (const op of ['start', 'submit'])
      state = await handle(
        {
          op,
          mission: m,
          request: randomUUID(),
          revision: state?.revision || 0,
          draft: { index: m - 1, runs: { [m - 1]: {} } },
        },
        rpc,
      )
  }
  assert.ok(state.results.every((r) => r.score === 0))
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  })
  try {
    for (const n of [841, 842]) {
      const page = await browser.newPage({
        viewport:
          n === 841
            ? { width: 1440, height: 930 }
            : { width: 390, height: 844 },
      })
      page.setDefaultTimeout(7000)
      const origin = 'http://127.0.0.1:3011'
      let retry = true
      await page.route('**/*', async (route) => {
        const req = route.request()
        if (!req.url().startsWith(origin + '/')) return route.abort()
        if (!req.url().endsWith('/api/northstar')) return route.continue()
        const response = await respond(
          {
            request: new Request(req.url(), {
              method: 'POST',
              headers: req.headers(),
              body: req.postData(),
            }),
            env: { NS_SERVICE_KEY: 'synthetic', NS_PUBLIC_KEY: 'synthetic' },
          },
          async (url, opts) => {
            if (url.endsWith('/user')) {
              assert.equal(opts.headers.Authorization, 'Bearer fixture')
              return Response.json({
                id: uid(n),
                email_confirmed_at: 'verified',
              })
            }
            const p = JSON.parse(opts.body)
            assert.equal(p.p_actor, uid(n))
            return Response.json(await step(n, p.p_op, p.p_data, p.p_digest))
          },
        )
        const body = await response.text()
        assert.doesNotMatch(body, /"criteria"|"reviews"|"outcome"|"digest"/)
        if (retry && req.postDataJSON().op === 'start') {
          retry = false
          return route.abort()
        }
        return route.fulfill({
          status: response.status,
          body,
          contentType: 'application/json',
        })
      })
      await page.addInitScript(
        (id) =>
          localStorage.setItem(
            'sb-rmrxjlmwjtlxaqvdsdjb-auth-token',
            JSON.stringify({
              access_token: 'fixture',
              refresh_token: 'fixture',
              expires_at: Math.floor(Date.now() / 1000) + 3600,
              user: { id },
            }),
          ),
        uid(n),
      )
      await page.goto(origin + '/workspace/northstar')
      const btn = (name) =>
        page.getByRole('button', { name, exact: true }).first()
      const click = (name) => btn(name).click()
      const match = (name) => page.getByRole('button', { name }).first().click()
      const saved = () =>
        expect(page.getByRole('status').first()).toHaveText('Saved on server', {
          timeout: 10000,
        })
      const shot = async () => {}
      await click('Read the briefing')
      for (let n = 1; n <= 5; n++) {
        await click('Start mission')
        await shot(n, 'work')
        switch (n) {
          case 1:
            await match(/Nadia Cole/)
            await click('Flag email')
            await click('Reply')
            await page
              .getByLabel('Message', { exact: true })
              .fill('Thank you for the quote.')
            await saved()
            await page.reload()
            await match(/Nadia Cole/)
            await expect(
              page.getByLabel('Message', { exact: true }),
            ).toHaveValue('Thank you for the quote.')
            await click('Send reply')
            await saved()
            await click('Pause')
            await saved()
            await page.reload()
            await click('Resume mission')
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
            await expect(
              page.getByText(/Sharing blocked/).first(),
            ).toBeVisible()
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
            await expect(
              page.getByText('Approved', { exact: true }),
            ).toBeVisible()
        }
        await saved()
        await page.reload()
        if (n > 1) await expect(page.locator('.development')).toBeVisible()
        await shot(n, 'change')
        await click('Notes')
        if (n > 1)
          await expect(page.getByText('Earlier handovers')).toBeVisible()
        await click('My Notes')
        await page.getByLabel('Private notes').fill('Local note ' + n)
        await page.keyboard.press('Escape')
        await click('Review')
        await expect(page.getByText(/passed|correct decision/i)).toHaveCount(0)
        await click('Submit mission')
        await click('Confirm submission')
        if (n < 5) await saved()
        if (n < 5) await match(/^Next ·/)
      }
      await expect(
        page.getByRole('heading', { name: /Provisional review/ }),
      ).toBeVisible()
      await page.reload()
      await expect(page.getByText('Safety review required')).toBeVisible()
      await page.close()
    }
  } finally {
    await browser.close()
  }
}
