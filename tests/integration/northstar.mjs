import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
export async function run(step, uid, beta) {
  const { respond, handle } = await import(
    beta ? process.env.BETA_WORKER : process.env.NS_WORKER
  )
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
  if (beta) {
    for (const mode of [
      'unverified',
      'forged',
      'throttled',
      'missing captcha',
      'autoconfirm',
      'anonymous',
    ]) {
      let calls = 0
      const signup = mode === 'missing captcha'
      const response = await respond(
        {
          request: new Request('https://preview.invalid/api/northstar', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              origin: 'https://preview.invalid',
              'CF-Connecting-IP': '192.0.2.1',
              authorization: 'Bearer synthetic',
              'X-Northstar': signup ? 'signup' : 'assessment',
            },
            body: JSON.stringify({
              op: 'load',
              request: randomUUID(),
              actor: 'spoof',
              p_actor: 'spoof',
              score: 100,
              review: {},
              name: 'test',
              email: 'tester@example.invalid',
              password: 'synthetic testing',
            }),
          }),
          env: {
            NS_ORIGIN: 'https://preview.invalid',
            NS_SERVICE_KEY: 'private-fixture',
            NS_PUBLIC_KEY: 'fixture',
            NS_RATE_SALT: 'salt',
          },
        },
        async (url, opts) => {
          if (url.endsWith('/beta_limit'))
            return Response.json(mode !== 'throttled')
          if (url.endsWith('/settings'))
            return Response.json({ mailer_autoconfirm: mode === 'autoconfirm' })
          if (url.endsWith('/user'))
            return Response.json({
              id: uid(860),
              email: 'tester@example.invalid',
              email_confirmed_at: mode === 'unverified' ? null : 'yes',
              is_anonymous: mode === 'anonymous',
            })
          calls++
          const p = JSON.parse(opts.body)
          assert.equal(p.p_actor, uid(860))
          assert.deepEqual(Object.keys(p.p_data), ['request'])
          return Response.json({
            history: ['private-fixture'],
            reviews: [],
            phase: 'ready',
          })
        },
      )
      assert.equal(
        response.status,
        mode === 'forged'
          ? 200
          : mode === 'throttled'
            ? 429
            : signup
              ? 400
              : 403,
      )
      assert.equal(calls, Number(mode === 'forged'))
      assert.doesNotMatch(await response.text(), /private-fixture|spoof|score/)
    }
  }
  const rpc = (op, data) => step(beta ? 863 : 843, op, data, '6'.repeat(64))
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
    for (const n of beta ? [861, 862] : [841, 842]) {
      const page = await browser.newPage({
        viewport:
          n % 2 === 1
            ? { width: 1440, height: 930 }
            : { width: 390, height: 844 },
      })
      page.setDefaultTimeout(7000)
      const origin = beta ? 'http://127.0.0.1:3024' : 'http://127.0.0.1:3011'
      let confirmed = false,
        registered = false
      const email = n + '@example.invalid'
      const user = () => ({
        id: uid(n),
        email,
        email_confirmed_at: confirmed ? new Date().toISOString() : null,
        is_anonymous: false,
      })
      const session = () => ({
        user: user(),
        access_token: 'fixture',
        refresh_token: 'fixture',
        expires_in: 3600,
        token_type: 'bearer',
      })

      let retry = true
      await page.route('**/*', async (route) => {
        const req = route.request()
        if (beta && req.url().startsWith('https://challenges.cloudflare.com/'))
          return route.fulfill({
            contentType: 'application/javascript',
            body: 'window.turnstile={render(el){let i=document.createElement("input");i.name="cf-turnstile-response";i.type="hidden";i.value="test-captcha";el.append(i);return "id"},remove(){}}',
          })
        if (
          beta &&
          req
            .url()
            .startsWith('https://rmrxjlmwjtlxaqvdsdjb.supabase.co/auth/v1/')
        ) {
          if (req.method() === 'OPTIONS')
            return route.fulfill({
              status: 204,
              headers: {
                'Access-Control-Allow-Origin': origin,
                'Access-Control-Allow-Headers': '*',
              },
            })
          if (req.url().includes('/token')) {
            assert.equal(
              req.postDataJSON().gotrue_meta_security.captcha_token,
              'test-captcha',
            )
            return route.fulfill({
              json: session(),
              headers: { 'Access-Control-Allow-Origin': origin },
            })
          }
          return route.fulfill({
            json: user(),
            headers: { 'Access-Control-Allow-Origin': origin },
          })
        }
        if (!req.url().startsWith(origin + '/')) return route.abort()
        if (!req.url().endsWith('/api/northstar')) return route.continue()
        const response = await respond(
          {
            request: new Request(req.url(), {
              method: 'POST',
              headers: {
                ...req.headers(),
                'CF-Connecting-IP': '192.0.2.' + (n % 100),
              },
              body: req.postData(),
            }),
            env: {
              NS_ORIGIN: origin,
              NS_RATE_SALT: 'test',
              NS_SERVICE_KEY: 'synthetic',
              NS_PUBLIC_KEY: 'synthetic',
            },
          },
          async (url, opts) => {
            if (beta && url.endsWith('/settings'))
              return Response.json({ mailer_autoconfirm: false })
            if (beta && url.endsWith('beta_limit')) {
              const { p_scope, p_key } = JSON.parse(opts.body)
              return Response.json(await beta.limit(p_scope, p_key))
            }
            if (beta && url.includes('/signup?')) {
              const payload = JSON.parse(opts.body)
              assert.equal(
                payload.gotrue_meta_security.captcha_token,
                'test-captcha',
              )
              assert.equal(payload.email, email)
              await beta.join(n)
              registered = true
              return Response.json(user())
            }
            if (url.endsWith('/user')) {
              assert.equal(opts.headers.Authorization, 'Bearer fixture')
              if (beta) return Response.json(user())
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
      if (beta) {
        await beta.gate(false)
        await page.goto(origin)
        await page.getByRole('link', { name: /Start your journey/ }).click()
        await page.getByLabel('Full name').fill('Synthetic User')
        await page.getByLabel('Email address').fill(email)
        await page
          .getByLabel('Password', { exact: false })
          .fill('Synthetic-only-449')
        await page.getByRole('button', { name: 'Create account' }).click()
        await expect(page.getByText(/Check your email to verify/)).toBeVisible()
        assert.equal(registered, true)
        await assert.rejects(step(n, 'load', {}, '6'.repeat(64)))
        await beta.confirm(n)
        confirmed = true
        await page.goto(origin + '/login')
        await page.getByLabel('Email address').fill(email)
        await page.getByLabel('Password').fill('Synthetic-only-449')
        await page.getByRole('button', { name: 'Sign in' }).click()
        await expect(
          page.getByRole('link', { name: /Start Assessment/ }),
        ).toBeVisible()
        await page.reload()
        await expect(
          page.getByRole('link', { name: /Start Assessment/ }),
        ).toBeVisible()
        await assert.rejects(
          step(n, 'start', {}, '6'.repeat(64)),
          /Verified beta/,
        )
        if (process.env.CANDIDATE_TEST === 'yes') {
          await page.getByRole('link', { name: /Start Assessment/ }).click()
          await expect(page.getByText(/The beta is closed/)).toBeVisible()
          await page.getByText('Back to dashboard').click()
        }
        await beta.gate(true)
        await page.getByRole('link', { name: /Start Assessment/ }).click()
      } else {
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
      }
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
      if (process.env.CANDIDATE_TEST === 'yes') {
        await expect(
          page.getByRole('heading', { name: 'Strengths' }),
        ).toHaveCount(5)
        await expect(
          page.getByRole('heading', { name: 'Areas for improvement' }),
        ).toHaveCount(5)
      }
      await page.close()
    }
  } finally {
    await browser.close()
  }
}
