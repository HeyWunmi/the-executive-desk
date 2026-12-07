import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
test('Mission 1 persists decisions, restores drafts, releases updates and submits to review', async ({
  page,
}, info) => {
  test.setTimeout(90000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const db = new PGlite()
  try {
    await db.exec(
      `create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema public,auth to authenticated,anon;grant execute on function auth.uid() to authenticated;`,
    )
    for (const file of [
      '202612020001_auth_foundation.sql',
      '202612040001_assessment_engine.sql',
    ])
      await db.exec(readFileSync('supabase/migrations/' + file, 'utf8'))
    await db.exec(readFileSync('tests/fixtures/scenarios.sql', 'utf8'))
    await db.exec(
      `insert into auth.users values('00000000-0000-0000-0000-000000000001','{}');set role authenticated;select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false)`,
    )
    await page.route('**/__assessment_test_rpc', async (route) => {
      const { action, payload } = route.request().postDataJSON()
      try {
        const r = await db.query<{ result: unknown }>(
          'select assessment_command($1,$2::jsonb) result',
          [action, JSON.stringify(payload)],
        )
        await route.fulfill({ json: r.rows[0].result })
      } catch (e) {
        await route.fulfill({
          status: 400,
          json: { error: (e as Error).message },
        })
      }
    })
    await page.goto('/tests/fixtures/assessment.html')
    await page.getByRole('button', { name: 'Begin Mission 1' }).click()
    await expect(
      page.getByRole('button', { name: 'Pause session' }),
    ).toBeVisible()
    const list = page.locator('.message-list button')
    await expect(list).toHaveCount(12)
    for (let i = 0; i < 3; i++) {
      await list.nth(i).click()
      await page.getByLabel('Priority', { exact: true }).selectOption('high')
      await expect(list.nth(i)).toContainText('high')
    }
    await expect(list).toHaveCount(13)
    await list.nth(0).click()
    await page
      .getByLabel('Message', { exact: true })
      .fill(
        'Daniel, please confirm the proposed approval and communication plan. I will verify the figures and coordinate a deputy for the conflicting commitment.',
      )
    // Automatic draft save, no Save button click.

    await expect(page.getByRole('button', { name: 'Drafts (1)' })).toBeVisible()
    const second = await page.context().newPage()
    await second.goto('/tests/fixtures/assessment.html')
    await expect(second.getByRole('alert')).toContainText('Another tab')
    await expect(
      second.getByRole('button', { name: 'Begin Mission 1' }),
    ).toBeDisabled()
    await second.close()
    await page.reload()
    await expect(
      page.getByRole('button', { name: 'Pause session' }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Drafts (1)' }).click()
    await page.locator('.message-list button').first().click()
    await expect(page.getByLabel('Message', { exact: true })).toHaveValue(
      /Daniel, please confirm/,
    )
    await page
      .getByRole('button', { name: 'Send simulated message', exact: true })
      .click()
    await page.getByRole('button', { name: /Inbox/ }).click()
    await expect(list).toHaveCount(14)
    for (let i = 3; i < 6; i++) {
      await list.nth(i).click()
      await page.getByLabel('Priority', { exact: true }).selectOption('normal')
      await expect(list.nth(i)).toContainText('normal')
    }
    await page
      .getByLabel('Message', { exact: true })
      .fill(
        'Please use our approved secure sharing process. I will confirm access authority before releasing the file.',
      )
    await page
      .getByRole('button', { name: 'Send simulated message', exact: true })
      .click()
    await expect(list).toHaveCount(15)
    await page
      .getByLabel('Follow-up task', { exact: true })
      .fill('Verify approval and confirm a secure delivery channel')
    await page.getByRole('button', { name: 'Create task', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Tasks (1)' })).toBeVisible()
    expect(
      (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze())
        .violations,
    ).toEqual([])
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true)
    await page.evaluate(() => document.fonts.ready)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({
      path: `docs/review/phase-3/inbox-${info.project.name}.png`,
      fullPage: true,
    })
    await page
      .getByLabel('I have reviewed my work and saved any draft edits.')
      .check()
    await page
      .getByRole('button', { name: 'Submit for evaluation', exact: true })
      .click()
    await expect(
      page.getByText('Submitted · evaluation pending', { exact: true }),
    ).toBeVisible()
    await page.reload()
    await expect(
      page.getByText('Submitted · evaluation pending', { exact: true }),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Submit for evaluation', exact: true }),
    ).toHaveCount(0)
    expect(errors).toEqual([])
  } finally {
    await db.close()
  }
})
