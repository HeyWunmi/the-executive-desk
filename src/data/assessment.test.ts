// @vitest-environment node
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, afterAll, expect, it } from 'vitest'
import foundation from '../../supabase/migrations/202612020001_auth_foundation.sql?raw'
import fixtures from '../../tests/fixtures/scenarios.sql?raw'
import engine from '../../supabase/migrations/202612040001_assessment_engine.sql?raw'
import type { Assessment } from '../features/assessment/api'
let db: PGlite
const a = '00000000-0000-0000-0000-000000000001',
  b = '00000000-0000-0000-0000-000000000002'
let state: Assessment
beforeAll(async () => {
  db = new PGlite()
  await db.exec(
    `create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema public,auth to authenticated,anon;grant execute on function auth.uid() to authenticated;`,
  )
  await db.exec(foundation)
  await db.exec(engine)
  await db.exec(fixtures)
  await db.exec(`insert into auth.users values('${a}','{}'),('${b}','{}')`)
}, 30000)
afterAll(async () => {
  await db.close()
})
async function rpc(
  action: string,
  payload: Record<string, unknown> = {},
  id = a,
) {
  await db.exec(
    `set role authenticated;select set_config('request.jwt.claim.sub','${id}',false)`,
  )
  try {
    return (
      await db.query<{ result: Assessment }>(
        'select assessment_command($1,$2::jsonb) result',
        [action, JSON.stringify(payload)],
      )
    ).rows[0].result
  } finally {
    await db.exec('reset role')
  }
}
async function act(action: string, payload: Record<string, unknown> = {}) {
  state = await rpc(action, {
    token: state.token,
    revision: state.revision,
    ...payload,
  })
  return state
}
it('creates one initial random scenario and restores without leaking the lease', async () => {
  expect(await rpc('load')).toBeNull()
  state = await rpc('start')
  expect(state.state.messages).toHaveLength(12)
  expect(state.token).toBeTruthy()
  const restored = await rpc('load')
  expect(restored.id).toBe(state.id)
  expect(restored.token).toBeNull()
  await expect(rpc('start')).rejects.toThrow(/another tab/)
  expect(
    (await db.query('select * from assessment_private.scenarios')).rows,
  ).toHaveLength(3)
})
it('rejects anonymous operations, cross-account access and privileged fields', async () => {
  expect(await rpc('load', {}, b)).toBeNull()
  await expect(
    rpc(
      'priority',
      { token: state.token, revision: 0, message_id: '1', value: 'high' },
      b,
    ),
  ).rejects.toThrow()
  await expect(rpc('load', { candidate_id: b })).rejects.toThrow(/Unexpected/)
  await db.exec('set role anon')
  try {
    await expect(
      db.query("select assessment_command('start')"),
    ).rejects.toThrow(/permission denied/)
  } finally {
    await db.exec('reset role')
  }
  await db.exec(
    `set role authenticated;select set_config('request.jwt.claim.sub','${b}',false)`,
  )
  try {
    expect(
      (await db.query('select * from mission_sessions')).rows,
    ).toHaveLength(0)
    expect(
      (await db.query('select * from assessment_action_events')).rows,
    ).toHaveLength(0)
    await expect(
      db.query('update mission_sessions set revision=0'),
    ).rejects.toThrow(/permission denied/)
    await expect(
      db.query('select * from assessment_private.scenarios'),
    ).rejects.toThrow(/permission denied/)
    await expect(
      db.query('select * from assessment_private.reviews'),
    ).rejects.toThrow(/permission denied/)
  } finally {
    await db.exec('reset role')
  }
})
it('persists inbox decisions, drafts and tasks with append-only server logs', async () => {
  await act('read', { message_id: '2', value: true })
  await act('flag', { message_id: '2', value: true })
  await act('draft', {
    message_id: '2',
    recipient: 'daniel@northstar.example',
    mode: 'reply',
    body: 'I will verify the figures before promising a delivery time.',
  })
  expect((await rpc('load')).state.drafts).toHaveLength(1)
  await act('draft', {
    message_id: '2',
    recipient: 'daniel@northstar.example',
    mode: 'reply',
    body: '',
  })
  expect(state.state.drafts).toHaveLength(0)
  await act('task', {
    message_id: '2',
    title: 'Confirm approval with Finance before releasing the pack',
  })
  await act('task_done', { task_id: state.state.tasks[0].id })
  expect(state.state.tasks[0].done).toBe(true)
  const events = await db.query(
    'select event_type from assessment_action_events',
  )
  expect(events.rows.length).toBeGreaterThan(4)
  await expect(
    act('priority', { message_id: 'missing', value: 'high' }),
  ).rejects.toThrow(/not found/)
  await expect(
    act('send', {
      message_id: '2',
      recipient: 'real@external.com',
      mode: 'reply',
      body: 'hello',
    }),
  ).rejects.toThrow(/directory/)
  await expect(
    rpc('flag', {
      token: state.token,
      revision: 0,
      message_id: '2',
      value: false,
    }),
  ).rejects.toThrow(/out of date/)
})
it('releases three controlled events and requires a briefing before submission', async () => {
  await expect(act('submit')).rejects.toThrow(/pending/)
  for (const id of ['1', '2', '3'])
    await act('priority', { message_id: id, value: 'high' })
  expect(state.state.events_released).toBe(1)
  await act('send', {
    message_id: '2',
    recipient: 'finance@northstar.example',
    mode: 'forward',
    body: 'Please identify the authoritative figures and approval owner.',
  })
  expect(state.state.events_released).toBe(2)
  for (const id of ['4', '5', '6'])
    await act('priority', { message_id: id, value: 'normal' })
  await act('send', {
    message_id: 'event-deadline',
    recipient:
      'amina@' +
      (state.state.title.startsWith('Harbour')
        ? 'harbour'
        : state.state.title.startsWith('Cedar')
          ? 'cedar'
          : 'meridian') +
      '.example',
    mode: 'reply',
    body: 'We can offer an issues note while figures are verified. Please confirm this meets the revised decision need.',
  })
  expect(state.state.events_released).toBe(3)
  await expect(act('submit')).rejects.toThrow(/Daniel/)
  await act('send', {
    message_id: '1',
    recipient: 'daniel@northstar.example',
    mode: 'reply',
    body: 'I recommend an issues note, verified figures and a deputy for the conflicting briefing. Finance owns reconciliation; I am coordinating follow-ups.',
  })
})
it('accounts only server lease time, pauses and resumes without resetting totals', async () => {
  await db.exec(
    `update mission_sessions set accounted_at=clock_timestamp()-interval '120 seconds',lease_until=clock_timestamp()-interval '60 seconds' where attempt_id='${state.id}'`,
  )
  const loaded = await rpc('load')
  expect(loaded.active_seconds).toBeGreaterThanOrEqual(59)
  expect(loaded.active_seconds).toBeLessThanOrEqual(61)
  state = await rpc('resume')
  const prior = state.active_seconds
  await act('pause')
  state = await rpc('resume')
  expect(state.active_seconds).toBe(prior)
  await expect(
    rpc('heartbeat', { token: '00000000-0000-0000-0000-000000000099' }),
  ).rejects.toThrow(/paused/)
})
it('submits immutable evidence for review without fabricating a score or unlocking missions', async () => {
  await act('submit')
  expect(state.status).toBe('submitted')
  expect(state.token).toBeNull()
  const before = state.state
  await act('priority', { message_id: '2', value: 'low' })
  expect(state.state).toEqual(before)
  const review = await db.query<{
    review_status: string
    evidence: Record<string, unknown>
  }>('select * from assessment_private.reviews')
  expect(review.rows[0].review_status).toBe('queued')
  expect(review.rows[0].evidence).not.toHaveProperty('score')
  expect((await rpc('start')).id).toBe(state.id)
})
it('expires at mission allocation and retains evidence without accepting more edits', async () => {
  let other = await rpc('start', {}, b)
  await db.exec(
    `update mission_sessions set active_seconds=2090 where attempt_id='${other.id}';update mission_sessions set accounted_at=clock_timestamp()-interval '20 seconds',lease_until=clock_timestamp()+interval '40 seconds' where attempt_id='${other.id}'`,
  )
  other = await rpc('heartbeat', { token: other.token }, b)
  expect(other.status).toBe('submitted')
  expect(other.mission_active_seconds).toBe(2100)
  expect(other.active_seconds).toBeLessThan(60)
  expect(other.token).toBeNull()
})
