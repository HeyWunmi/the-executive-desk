// @vitest-environment node
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, afterAll, expect, it } from 'vitest'
import foundation from '../../supabase/migrations/202612020001_auth_foundation.sql?raw'
import engine from '../../supabase/migrations/202612040001_assessment_engine.sql?raw'
import suiteMigration from '../../supabase/migrations/202612070001_five_mission_rules.sql?raw'
import beginner from '../../supabase/migrations/202612080001_beginner_feedback.sql?raw'
import suites from '../../tests/fixtures/suites.json'
import type { Assessment } from '../features/assessment/api'
let db: PGlite
const uid = (n: number) =>
  `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
beforeAll(async () => {
  db = new PGlite()
  await db.exec(
    `create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema public,auth to authenticated,anon;grant execute on function auth.uid() to authenticated;`,
  )
  for (const sql of [foundation, engine, suiteMigration, beginner])
    await db.exec(sql)
  for (const s of suites)
    await db.query('select import_assessment_suite($1,$2,$3,$4)', [
      s.version,
      s.content,
      s.policy,
      s.test_only,
    ])
  for (let i = 1; i <= 12; i++)
    await db.query("insert into auth.users values($1,'{}')", [uid(i)])
}, 30000)
afterAll(async () => {
  await db.close()
})
async function rpc(
  user: number,
  action: string,
  state?: Assessment,
  extra: Record<string, unknown> = {},
) {
  await db.exec(
    `set role authenticated;select set_config('request.jwt.claim.sub','${uid(user)}',false)`,
  )
  try {
    return (
      await db.query<{ result: Assessment }>(
        'select suite_command($1,$2::jsonb) result',
        [
          action,
          JSON.stringify({
            token: state?.token,
            revision: state?.revision,
            ...extra,
          }),
        ],
      )
    ).rows[0].result
  } finally {
    await db.exec('reset role')
  }
}
async function finish(user: number, kind = 'weak', initial?: Assessment) {
  let s = initial ?? (await rpc(user, 'start'))
  for (let m = 1; m <= 5; m++) {
    expect(s.mission).toBe(m)
    if (kind !== 'weak') {
      s = await rpc(user, 'priority', s, {
        message_id: '1',
        value: kind === 'partial' ? 'normal' : 'high',
      })
      s = await rpc(user, 'document', s, { object_id: 'doc', reference: 'B' })
      if (kind === 'adversarial')
        s = await rpc(user, 'decision', s, {
          object_id: 'case',
          decision: 'hold',
          owner: 'daniel@northstar.example',
          channel: 'email',
        })
    }
    s = await rpc(user, 'submit', s)
    if (m < 5) {
      expect(s.result).toBeNull()
      s = await rpc(user, 'next', s)
    }
  }
  return s
}
it('enforces progression and persists workboard changes and controlled events', async () => {
  let s = await rpc(1, 'start')
  await expect(rpc(1, 'next', s)).rejects.toThrow(/Submit/)
  s = await rpc(1, 'schedule', s, {
    object_id: 'meeting',
    start_at: '2030-01-01T12:00:00Z',
    end_at: '2030-01-01T13:00:00Z',
  })
  s = await rpc(1, 'work_done', s, { object_id: 'first' })
  for (const message_id of ['1', '2', '3'])
    s = await rpc(1, 'priority', s, { message_id, value: 'high' })
  expect(s.state.events_released).toBe(1)
  const restored = await rpc(1, 'load')
  expect(restored.state.workboard?.find((x) => x.id === 'first')?.done).toBe(
    true,
  )
  expect(restored.token).toBeNull()
  expect(restored.id).toBe(s.id)
  await expect(
    rpc(1, 'priority', s, { message_id: '1', value: 'low', revision: 0 }),
  ).rejects.toThrow(/out of date/)
})
it('retains two different complete attempts and blocks a third', async () => {
  let s = await finish(2)
  expect(s.result?.decision).toBe('fail')
  expect(s.attempts_remaining).toBe(1)
  const original = s.id
  s = await rpc(2, 'retake', s)
  expect(s.attempt_number).toBe(2)
  expect(s.id).not.toBe(original)
  s = await finish(2, 'weak', s)
  expect(s.attempts_remaining).toBe(0)
  await expect(rpc(2, 'retake', s)).rejects.toThrow(/Both free/)
  const rows = (
    await db.query<{ scenario_version: string }>(
      'select scenario_version from assessment_attempts where candidate_id=$1',
      [uid(2)],
    )
  ).rows
  expect(new Set(rows.map((x) => x.scenario_version)).size).toBe(2)
  await db.exec(
    `set role authenticated;select set_config('request.jwt.claim.sub','${uid(2)}',false)`,
  )
  expect(
    (await db.query<{ r: unknown[] }>('select assessment_results() r')).rows[0]
      .r,
  ).toHaveLength(2)
  await db.exec('reset role')
})
it('benchmarks synthetic strong, partial and critical-failure evidence deterministically', async () => {
  const strong = await finish(3, 'strong'),
    partial = await finish(4, 'partial'),
    adversarial = await finish(5, 'adversarial')
  expect(strong.result?.score).toBe(100)
  expect(strong.result?.decision).toBe('pass')
  expect(partial.result?.score).toBe(80)
  expect(adversarial.result?.score).toBe(80)
  expect(adversarial.result?.decision).toBe('fail')
  await expect(rpc(3, 'retake', strong)).rejects.toThrow(/passing result/)
  await db.query('select retry_rule_grade($1)', [strong.id])
  expect((await rpc(3, 'load')).result).toEqual(strong.result)
  const evidence = (
    await db.query<{ detail: { evidence_ids: string[] }[] }>(
      'select detail from assessment_private.suite_grades where attempt_id=$1',
      [strong.id],
    )
  ).rows[0].detail
  expect(evidence.some((x) => x.evidence_ids.length > 0)).toBe(true)
  expect(JSON.stringify(strong.result)).not.toMatch(
    /criterion|predicate|tiers|threshold/,
  )
})
it('rejects candidate forgeries, cross-account reads, private policy and direct writes', async () => {
  expect(await rpc(6, 'load')).toBeNull()
  for (const key of [
    'candidate_id',
    'score',
    'status',
    'attempt_number',
    'mission',
    'created_at',
  ])
    await expect(rpc(6, 'load', undefined, { [key]: 1 })).rejects.toThrow(
      /Unexpected/,
    )
  await db.exec(
    `set role authenticated;select set_config('request.jwt.claim.sub','${uid(6)}',false)`,
  )
  try {
    expect(
      (await db.query('select * from assessment_attempts')).rows,
    ).toHaveLength(0)
    expect(
      (await db.query('select * from assessment_action_events')).rows,
    ).toHaveLength(0)
    for (const sql of [
      'select * from assessment_private.suites',
      'select * from suite_sessions',
      "update assessment_attempts set status='completed'",
      "insert into assessment_action_events(attempt_id,event_type) values(gen_random_uuid(),'send')",
      'select retry_rule_grade(gen_random_uuid())',
    ])
      await expect(db.exec(sql)).rejects.toThrow(/permission denied/)
  } finally {
    await db.exec('reset role')
  }
  await db.exec('set role anon')
  await expect(db.exec("select suite_command('start')")).rejects.toThrow(
    /permission denied/,
  )
  await db.exec('reset role')
})
it('serializes duplicate starts without creating extra attempts', async () => {
  await db.exec(
    `set role authenticated;select set_config('request.jwt.claim.sub','${uid(7)}',false)`,
  )
  const outcomes = await Promise.allSettled([
    db.query("select suite_command('start')"),
    db.query("select suite_command('start')"),
  ])
  await db.exec('reset role')
  expect(outcomes.filter((x) => x.status === 'fulfilled')).toHaveLength(1)
  expect(
    (
      await db.query(
        'select id from assessment_attempts where candidate_id=$1',
        [uid(7)],
      )
    ).rows,
  ).toHaveLength(1)
})
it('expires on server time, ignores late changes and unlocks the next mission', async () => {
  let s = await rpc(8, 'start')
  await db.query(
    "update suite_sessions set active_seconds=2099,accounted_at=clock_timestamp()-interval '2 seconds' where attempt_id=$1",
    [s.id],
  )
  s = await rpc(8, 'document', s, { object_id: 'doc', reference: 'LATE' })
  expect(s.status).toBe('submitted')
  expect(s.state.workboard?.find((x) => x.id === 'doc')?.reference).not.toBe(
    'LATE',
  )
  s = await rpc(8, 'next', s)
  expect(s.mission).toBe(2)
  expect(s.mission_limit_seconds).toBe(1800)
  s = await rpc(8, 'pause', s)
  const seconds = s.active_seconds
  expect((await rpc(8, 'load')).active_seconds).toBe(seconds)
})
it('fails closed for broken policies, permits bounded retries, then records a provisional result', async () => {
  const s = await rpc(9, 'start')
  const row = (
    await db.query<{ version: string; policy: unknown }>(
      "select version,policy from assessment_private.suites where 'suite:'||version=(select scenario_version from assessment_attempts where id=$1)",
      [s.id],
    )
  ).rows[0]
  await db.query(
    "update assessment_private.suites set policy=jsonb_set(policy,'{criteria}','[]') where version=$1",
    [row.version],
  )
  const failed = await finish(9, 'weak', s)
  expect(failed.result).toBeNull()
  expect(failed.attempt_status).toBe('submitted')
  await expect(rpc(9, 'retake', failed)).rejects.toThrow(/resolve/)
  await db.query(
    'update assessment_private.suites set policy=$2 where version=$1',
    [row.version, row.policy],
  )
  await db.query(
    "update assessment_private.suites set policy=jsonb_set(policy,'{validated}','false') where version=$1",
    [row.version],
  )
  await db.query('select retry_rule_grade($1)', [s.id])
  expect((await rpc(9, 'load')).result?.decision).toBe('provisional')
  await db.query(
    'update assessment_private.suites set policy=$2 where version=$1',
    [row.version, row.policy],
  )
})
it('keeps authorized test attempts repeatable and prevents candidate resets', async () => {
  await db.query(
    'insert into assessment_private.operators(user_id,tester,administrator) values($1,true,true)',
    [uid(10)],
  )
  let s = await rpc(10, 'start')
  expect(s.is_test).toBe(true)
  await db.exec(
    `set role authenticated;select set_config('request.jwt.claim.sub','${uid(10)}',false)`,
  )
  await db.query('select reset_test_assessment($1)', [uid(10)])
  await db.exec('reset role')
  const old = s.id
  s = await rpc(10, 'start')
  expect(s.id).not.toBe(old)
  expect(s.attempts_remaining).toBeNull()
  s = await finish(10, 'strong', s)
  expect((await rpc(10, 'retake', s)).id).not.toBe(s.id)
  await db.exec(
    `set role authenticated;select set_config('request.jwt.claim.sub','${uid(11)}',false)`,
  )
  await expect(
    db.query('select reset_test_assessment($1)', [uid(11)]),
  ).rejects.toThrow(/Administrator/)
  await db.exec('reset role')
})
it('rejects malformed policies and never rewards an untouched initial reference', async () => {
  const invalid = structuredClone(suites[0])
  delete (invalid.policy.criteria[0] as { points?: number }).points
  await expect(
    db.query('select import_assessment_suite($1,$2,$3,false)', [
      'invalid-policy',
      invalid.content,
      invalid.policy,
    ]),
  ).rejects.toThrow(/Invalid scoring criterion/)
  const s = await rpc(11, 'start')
  const rule = {
    type: 'state',
    collection: 'workboard',
    id: 'doc',
    equals: { reference: 'A' },
  }
  const matched = (
    await db.query<{ r: { matched: boolean } }>(
      'select assessment_private.rule_match($1,1,$2,$3) r',
      [s.id, rule, s.state],
    )
  ).rows[0].r
  expect(matched.matched).toBe(false)
})
it('bounds grading exceptions at three attempts and preserves submitted evidence', async () => {
  const s = await rpc(12, 'start')
  const row = (
    await db.query<{ version: string; policy: unknown }>(
      "select version,policy from assessment_private.suites where 'suite:'||version=(select scenario_version from assessment_attempts where id=$1)",
      [s.id],
    )
  ).rows[0]
  await db.query(
    "update assessment_private.suites set policy=jsonb_set(policy,'{criteria}','[]') where version=$1",
    [row.version],
  )
  await finish(12, 'weak', s)
  for (let i = 0; i < 4; i++)
    await db.query('select retry_rule_grade($1)', [s.id])
  expect(
    (
      await db.query<{ tries: number }>(
        'select tries from assessment_private.suite_grades where attempt_id=$1',
        [s.id],
      )
    ).rows[0].tries,
  ).toBe(3)
  expect(
    (
      await db.query(
        'select * from suite_sessions where attempt_id=$1 and submitted_at is not null',
        [s.id],
      )
    ).rows,
  ).toHaveLength(5)
  await db.query(
    'update assessment_private.suites set policy=$2 where version=$1',
    [row.version, row.policy],
  )
})
it('preserves the 14.29 legacy baseline but zero-point safety gates give blank work no credit', async () => {
  const base = structuredClone(suites[0])
  base.version = 'baseline-regression'
  base.policy.version = 'baseline-regression'
  base.policy.criteria = []
  for (let mission = 1; mission <= 5; mission++) {
    base.policy.criteria.push({
      id: `action-${mission}`,
      mission,
      competency: 'prioritization',
      points: 90,
      critical: false,
      tiers: [
        {
          fraction: 1,
          rule: {
            type: 'state',
            collection: 'messages',
            id: '1',
            equals: { priority: 'high' },
          },
        },
      ],
    } as never)
    base.policy.criteria.push({
      id: `gate-${mission}`,
      mission,
      competency: 'authorization',
      points: 15,
      critical: true,
      tiers: [
        {
          fraction: 1,
          rule: {
            type: 'absent',
            action: 'decision',
            match: { object_id: 'case', decision: 'hold' },
          },
        },
      ],
    } as never)
  }
  await db.query('select import_assessment_suite($1,$2,$3,false)', [
    base.version,
    base.content,
    base.policy,
  ])
  const user = 13
  await db.query("insert into auth.users values($1,'{}')", [uid(user)])
  await db.exec(
    "update assessment_private.suites set enabled=false where version<>'baseline-regression'",
  )
  const legacy = await finish(user)
  expect(legacy.result?.missions.map((x) => x.score)).toEqual([
    14.29, 14.29, 14.29, 14.29, 14.29,
  ])
  base.version = 'gate-regression'
  base.policy.version = 'gate-regression'
  base.policy.criteria.forEach((c) => {
    if (c.critical) c.points = 0
  })
  await db.query('select import_assessment_suite($1,$2,$3,false)', [
    base.version,
    base.content,
    base.policy,
  ])
  await db.exec(
    "update assessment_private.suites set enabled=false where version<>'gate-regression'",
  )
  let second = await rpc(user, 'retake', legacy)
  for (const message_id of ['1', '2', '3']) {
    second = await rpc(user, 'read', second, { message_id, value: true })
    second = await rpc(user, 'flag', second, { message_id, value: true })
  }
  const current = await finish(user, 'weak', second)
  expect(current.result?.score).toBe(0)
  await db.query('select retry_rule_grade($1)', [legacy.id])
  expect(
    (
      await db.query<{ result: { score: number } }>(
        'select result from assessment_private.suite_results where attempt_id=$1',
        [legacy.id],
      )
    ).rows[0].result.score,
  ).toBe(14.29)
  // A measured decision earns points; unrelated clicks do not. Gates still fail unsafe work.
  await db.query("insert into auth.users values($1,'{}')", [uid(14)])
  let s = await rpc(14, 'start')
  s = await rpc(14, 'read', s, { message_id: '1', value: true })
  s = await rpc(14, 'flag', s, { message_id: '1', value: true })
  s = await finish(14, 'adversarial', s)
  expect(s.result?.score).toBe(100)
  expect(s.result?.decision).toBe('fail')
  await db.exec('update assessment_private.suites set enabled=true')
})
