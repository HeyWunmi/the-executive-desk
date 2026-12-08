import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
const suites = JSON.parse(readFileSync('tests/fixtures/suites.json', 'utf8'))
test('five missions persist workplace actions and produce a rule-based result', async ({
  page,
}, info) => {
  test.setTimeout(90000)
  const db = new PGlite(),
    errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  try {
    await db.exec(
      `create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb);create function auth.uid() returns uuid language sql stable as $$ select '00000000-0000-0000-0000-000000000001'::uuid $$;grant usage on schema public,auth to authenticated,anon;`,
    )
    for (const file of [
      '202612020001_auth_foundation.sql',
      '202612040001_assessment_engine.sql',
      '202612070001_five_mission_rules.sql',
      '202612080001_beginner_feedback.sql',
    ])
      await db.exec(readFileSync('supabase/migrations/' + file, 'utf8'))
    for (const s of suites)
      await db.query('select import_assessment_suite($1,$2,$3,$4)', [
        s.version,
        s.content,
        {
          ...s.policy,
          validated: false,
          criteria: s.policy.criteria.map(
            (c: { critical: boolean; points: number }) => ({
              ...c,
              points: c.critical ? 0 : c.points,
            }),
          ),
        },
        s.test_only,
      ])
    await db.exec(
      `insert into auth.users values('00000000-0000-0000-0000-000000000001','{}');set role authenticated`,
    )
    await page.route('**/__assessment_test_rpc', async (route) => {
      const { action, payload } = route.request().postDataJSON()
      try {
        const r = await db.query<{ r: unknown }>(
          'select suite_command($1,$2::jsonb) r',
          [action, JSON.stringify(payload)],
        )
        await route.fulfill({ json: r.rows[0].r })
      } catch (e) {
        await route.fulfill({
          status: 400,
          json: { error: (e as Error).message },
        })
      }
    })
    await page.goto('/tests/fixtures/assessment.html')
    await page
      .getByRole('link', { name: 'Try the untimed practice desk first' })
      .click()
    await page.getByRole('button', { name: 'Open practice email' }).click()
    await page.getByRole('button', { name: /Create practice task/ }).click()
    await page.getByRole('button', { name: 'Save practice meeting' }).click()
    await page.getByLabel('I have reviewed my practice work.').check()
    await page.getByRole('button', { name: 'Finish practice' }).click()
    await expect(
      page.getByText(/Practice finished. No attempt was used/),
    ).toBeVisible()
    expect(
      (await db.query('select id from assessment_attempts')).rows,
    ).toHaveLength(0)
    expect(
      (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze())
        .violations,
    ).toEqual([])
    await page.screenshot({
      path: `docs/review/beginner/after/orientation-${info.project.name}.png`,
      fullPage: true,
    })
    await page
      .getByRole('link', { name: 'Open assessment', exact: true })
      .click()
    await page.getByRole('button', { name: 'Begin assessment' }).click()
    for (let m = 1; m <= 5; m++) {
      await expect(page.getByRole('heading', { level: 1 })).toContainText(
        `Mission ${m}:`,
      )
      await page.getByLabel('Document reference', { exact: true }).fill('B')
      await page
        .getByLabel('I have reviewed my work and saved any draft edits.')
        .check()
      await expect(
        page.getByRole('button', { name: 'Submit for evaluation' }),
      ).toBeDisabled()
      await page
        .getByRole('button', { name: 'Save corrected reference' })
        .click()
      await page.locator('.message-list button').first().click()
      await page.getByLabel('Priority', { exact: true }).selectOption('high')
      await expect(page.locator('.message-list button').first()).toContainText(
        'high',
      )
      if (m === 1) {
        const decision = page.locator('.work-item').filter({
          has: page.getByRole('heading', {
            name: 'Synthetic decision',
            exact: true,
          }),
        })
        await decision
          .getByText('Record a next step or ask someone to decide', {
            exact: true,
          })
          .click()
        await decision.getByLabel('What happens next?').selectOption('escalate')
        await decision
          .getByLabel('Who is responsible?')
          .selectOption('daniel@northstar.example')
        await decision
          .getByLabel('How will you contact them?')
          .selectOption('email')
        await decision.getByRole('button', { name: 'Record decision' }).click()
      }
      if (m === 2) {
        await page.getByLabel('Start (scenario UTC)').fill('2030-01-01T13:00')
        await page.getByLabel('End (scenario UTC)').fill('2030-01-01T13:30')
        await page.getByRole('button', { name: 'Save meeting' }).click()
        await page.reload()
        await expect(page.getByRole('alert')).toHaveCount(0)
        await expect(page.getByLabel('Start (scenario UTC)')).toHaveValue(
          '2030-01-01T13:00',
        )
        await expect(
          page.getByLabel('Document reference', { exact: true }),
        ).toHaveValue('B')
        expect(
          (
            await new AxeBuilder({ page })
              .withTags(['wcag2a', 'wcag2aa'])
              .analyze()
          ).violations,
        ).toEqual([])
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true)
        await page.screenshot({
          path: `docs/review/beginner/after/workspace-${info.project.name}.png`,
          fullPage: true,
        })
      }
      await page
        .getByLabel('I have reviewed my work and saved any draft edits.')
        .check()
      await page.getByRole('button', { name: 'Submit for evaluation' }).click()
      if (m < 5)
        await page
          .getByRole('button', { name: `Continue to Mission ${m + 1}` })
          .click()
    }
    await expect(
      page.getByRole('heading', {
        name: 'Pilot result — not a certification',
        exact: true,
      }),
    ).toBeVisible()
    await expect(page.getByText('100%', { exact: true }).first()).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Begin second free attempt' }),
    ).toBeVisible()
    await page.reload()
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(page.getByText('100%', { exact: true }).first()).toBeVisible()
    expect(
      (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze())
        .violations,
    ).toEqual([])
    await page.screenshot({
      path: `docs/review/beginner/after/results-${info.project.name}.png`,
      fullPage: true,
    })
    await page
      .getByRole('button', { name: 'Begin second free attempt' })
      .click()
    await expect(
      page.getByLabel('I have reviewed my work and saved any draft edits.'),
    ).not.toBeChecked()
    for (let mission = 1; mission <= 5; mission++) {
      await expect(page.getByRole('heading', { level: 1 })).toContainText(
        `Mission ${mission}:`,
      )
      await page
        .getByLabel('I have reviewed my work and saved any draft edits.')
        .check()
      await page.getByRole('button', { name: 'Submit for evaluation' }).click()
      if (mission < 5)
        await page
          .getByRole('button', { name: `Continue to Mission ${mission + 1}` })
          .click()
    }
    await expect(page.getByText('0%', { exact: true }).first()).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Begin second free attempt' }),
    ).toHaveCount(0)
    expect(
      (await db.query('select id from assessment_attempts')).rows,
    ).toHaveLength(2)
    expect(errors).toEqual([])
  } finally {
    await db.close()
  }
})
