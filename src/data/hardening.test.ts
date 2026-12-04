// @vitest-environment node
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, afterAll, it, expect } from 'vitest'
import base from '../../supabase/migrations/202612020001_auth_foundation.sql?raw'
import engine from '../../supabase/migrations/202612040001_assessment_engine.sql?raw'
import fixtures from '../../tests/fixtures/scenarios.sql?raw'
import type { Assessment } from '../features/assessment/api'
let db: PGlite
const a = '00000000-0000-0000-0000-000000000001',
  b = '00000000-0000-0000-0000-000000000002',
  admin = '00000000-0000-0000-0000-000000000003'
beforeAll(async () => {
  db = new PGlite()
  await db.exec(
    `create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema public,auth to authenticated,anon,service_role;grant execute on function auth.uid() to authenticated;`,
  )
  await db.exec(base)
  await db.exec(engine)
  await db.exec(
    `insert into auth.users values('${a}','{}'),('${b}','{}'),('${admin}','{}');`,
  )
}, 30000)
afterAll(async () => {
  await db.close()
})
async function role<T>(
  name: string,
  sql: string,
  args: unknown[] = [],
  id = a,
) {
  await db.exec(
    `set role ${name};select set_config('request.jwt.claim.sub','${id}',false)`,
  )
  try {
    return (await db.query<T>(sql, args)).rows
  } finally {
    await db.exec('reset role')
  }
}
async function rpc(
  action: string,
  payload: Record<string, unknown> = {},
  id = a,
) {
  return (
    await role<{ v: Assessment }>(
      'authenticated',
      'select assessment_command($1,$2::jsonb) v',
      [action, JSON.stringify(payload)],
      id,
    )
  )[0].v
}
it('ships zero scenarios and fails closed before private import', async () => {
  expect(
    (await db.query('select * from assessment_private.scenarios')).rows,
  ).toHaveLength(0)
  await expect(rpc('start')).rejects.toThrow(/not configured/)
  expect(engine).not.toContain('Harbour Health')
  await db.exec(fixtures)
})
it('snapshots timing and enforces both mission and global allocation', async () => {
  const s = await rpc('start')
  expect(s.mission_limit_seconds).toBe(2100)
  expect(s.global_limit_seconds).toBe(10800)
  expect(s.remaining_seconds).toBe(2100)
  expect(s.deadline).toBeTruthy()
  await role('service_role', 'select configure_assessment_timing($1)', [
    JSON.stringify({
      version: 'test-2',
      global_seconds: 10800,
      missions: [1800, 2100, 2700, 2100, 2100],
    }),
  ])
  expect((await rpc('load')).mission_limit_seconds).toBe(2100)
  await expect(
    role('service_role', 'select configure_assessment_timing($1)', [
      JSON.stringify({
        version: 'bad',
        global_seconds: 50,
        missions: [60, 60, 60, 60, 60],
      }),
    ]),
  ).rejects.toThrow()
  await db.exec(
    `update assessment_attempts set active_seconds=10799 where id='${s.id}';update mission_sessions set accounted_at=clock_timestamp()-interval '5 seconds' where attempt_id='${s.id}'`,
  )
  expect((await rpc('load')).status).toBe('submitted')
  expect((await rpc('load')).active_seconds).toBe(10800)
})
it('restricts privileged functions and grading tables', async () => {
  for (const sql of [
    'select claim_assessment_grade()',
    `select configure_assessment_timing('{}')`,
    `select import_assessment_scenario('bad','{}','{}',false)`,
    `select finish_assessment_grade('${a}','${b}','{}')`,
  ])
    await expect(role('authenticated', sql)).rejects.toThrow(
      /permission denied/,
    )
  for (const table of [
    'operators',
    'audit',
    'grading_jobs',
    'settings',
    'scenarios',
    'reviews',
  ])
    await expect(
      role('authenticated', `select * from assessment_private.${table}`),
    ).rejects.toThrow(/permission denied/)
  await expect(
    role('authenticated', `select reset_test_assessment('${b}')`),
  ).rejects.toThrow(/authorization/)
  await expect(rpc('load', { is_test: true })).rejects.toThrow(/Unexpected/)
  await expect(
    role('authenticated', `update assessment_attempts set is_test=true`),
  ).rejects.toThrow(/permission denied/)
})
it('permits audited resets only for authorized test accounts', async () => {
  await db.exec(
    `insert into assessment_private.operators(user_id,tester,administrator) values('${b}',true,false),('${admin}',false,true)`,
  )
  const first = await rpc('start', {}, b)
  expect(first.is_test).toBe(true)
  await expect(
    role('authenticated', `select reset_test_assessment('${a}')`, [], admin),
  ).rejects.toThrow(/Only authorized/)
  await role('authenticated', `select reset_test_assessment('${b}')`, [], admin)
  const second = await rpc('start', {}, b)
  expect(second.id).not.toBe(first.id)
  expect(second.is_test).toBe(true)
  expect(
    (
      await db.query(
        `select * from assessment_private.audit where action='test_attempt_reset'`,
      )
    ).rows,
  ).toHaveLength(1)
  expect(
    (
      await role<{ candidate_id: string }>(
        'authenticated',
        'select * from assessment_attempts',
        [],
        b,
      )
    ).every((r) => r.candidate_id === b),
  ).toBe(true)
  expect((await rpc('start')).status).toBe('submitted')
})
it('rejects malformed/duplicate imports and confines the candidate projection', async () => {
  const row = (
    await db.query<{ content: Record<string, unknown>; rubric: unknown }>(
      'select content,rubric from assessment_private.scenarios limit 1',
    )
  ).rows[0]
  await expect(
    role('service_role', 'select import_assessment_scenario($1,$2,$3,true)', [
      'new-private',
      JSON.stringify({ ...row.content, answer_key: 'hidden' }),
      JSON.stringify(row.rubric),
    ]),
  ).rejects.toThrow(/Unknown/)
  await role(
    'service_role',
    'select import_assessment_scenario($1,$2,$3,true)',
    ['new-private', JSON.stringify(row.content), JSON.stringify(row.rubric)],
  )
  await expect(
    role('service_role', 'select import_assessment_scenario($1,$2,$3,true)', [
      'new-private',
      JSON.stringify(row.content),
      JSON.stringify(row.rubric),
    ]),
  ).rejects.toThrow(/duplicate/)
  expect(JSON.stringify(await rpc('load'))).not.toContain('test-rubric')
})
it('fences stale workers and exhausts retries into exception', async () => {
  type J = { job_id: string; claim_token: string; try: number }
  const claim = async () =>
    (
      await role<{ v: J | null }>(
        'service_role',
        'select claim_assessment_grade() v',
      )
    )[0].v
  const finish = (j: J, claimToken: string, status: string) =>
    role('service_role', 'select finish_assessment_grade($1,$2,$3)', [
      j.job_id,
      claimToken,
      JSON.stringify({ status, error: 'fixture' }),
    ])
  const j = await claim()
  expect(j).toBeTruthy()
  expect(await claim()).toBeNull()
  await expect(finish(j!, a, 'graded')).rejects.toThrow(/Stale/)
  await finish(j!, j!.claim_token, 'retry')
  expect(await claim()).toBeNull()
  await db.exec(
    "update assessment_private.grading_jobs set available_at=now()-interval '1 second'",
  )
  const retry = await claim()
  expect(retry?.try).toBe(2)
  await db.exec(
    "update assessment_private.grading_jobs set locked_until=now()-interval '1 second'",
  )
  const third = await claim()
  expect(third?.try).toBe(3)
  await expect(finish(retry!, retry!.claim_token, 'graded')).rejects.toThrow(
    /Stale/,
  )
  await db.exec(
    "update assessment_private.grading_jobs set locked_until=now()-interval '1 second'",
  )
  expect(await claim()).toBeNull()
  expect(
    (
      await db.query<{ status: string }>(
        'select status from assessment_private.grading_jobs',
      )
    ).rows[0].status,
  ).toBe('exception')
})
