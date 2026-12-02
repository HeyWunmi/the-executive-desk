// Execute the production migration in PostgreSQL/WASM, with minimal Supabase
// auth schema/roles. This does not replace validation on the hosted project.
// @vitest-environment node
import { PGlite } from '@electric-sql/pglite'
import migration from '../../supabase/migrations/202612020001_auth_foundation.sql?raw'
import { beforeAll, afterAll, describe, expect, it } from 'vitest'
const a = '00000000-0000-0000-0000-000000000001'
const b = '00000000-0000-0000-0000-000000000002'
const attempt = '00000000-0000-0000-0000-000000000003'
let db: PGlite
beforeAll(async () => {
  db = new PGlite()
  await db.exec(
    `create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key, raw_user_meta_data jsonb); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$; grant usage on schema public, auth to authenticated, anon, service_role; grant execute on function auth.uid() to authenticated; insert into auth.users values ('${a}', '{"full_name":"Candidate A"}');`,
  )
  await db.exec(migration)
  await db.exec(
    `insert into auth.users values ('${b}', '{"full_name":"Candidate B"}'); insert into assessment_attempts(id,candidate_id,scenario_version) values ('${attempt}','${a}','v1'); insert into assessment_action_events(attempt_id,event_type) values ('${attempt}','trusted_event');`,
  )
}, 30000)
afterAll(async () => {
  await db.close()
})
async function asCandidate(id: string, sql: string) {
  await db.exec(
    `set role authenticated; select set_config('request.jwt.claim.sub','${id}',false);`,
  )
  try {
    return await db.query(sql)
  } finally {
    await db.exec('reset role')
  }
}
describe('database authorization', () => {
  it('backfills existing users and creates profiles for new users', async () => {
    const result = await db.query(
      'select full_name from candidate_profiles order by full_name',
    )
    expect(result.rows).toEqual([
      { full_name: 'Candidate A' },
      { full_name: 'Candidate B' },
    ])
  })
  it('isolates profile, attempt and event reads across accounts', async () => {
    expect(
      (await asCandidate(a, 'select * from candidate_profiles')).rows,
    ).toHaveLength(1)
    expect(
      (await asCandidate(a, 'select * from assessment_attempts')).rows,
    ).toHaveLength(1)
    expect(
      (await asCandidate(b, 'select * from assessment_attempts')).rows,
    ).toHaveLength(0)
    expect(
      (await asCandidate(b, 'select * from assessment_action_events')).rows,
    ).toHaveLength(0)
    expect(
      (await asCandidate(a, 'select * from assessment_action_events')).rows,
    ).toHaveLength(1)
  })
  it('permits only own name updates through RPC', async () => {
    await asCandidate(
      a,
      "select update_candidate_profile('Updated A','Certificate A')",
    )
    expect(
      (await asCandidate(a, 'select full_name from candidate_profiles')).rows,
    ).toEqual([{ full_name: 'Updated A' }])
    await asCandidate(
      a,
      `update candidate_profiles set full_name='Hacked' where id='${b}'`,
    )
    expect(
      (await asCandidate(b, 'select full_name from candidate_profiles')).rows,
    ).toEqual([{ full_name: 'Candidate B' }])
    await expect(
      asCandidate(a, "select update_candidate_profile('','')"),
    ).rejects.toThrow()
  })
  it.each([
    'update candidate_profiles set created_at=now()',
    'update candidate_profiles set updated_at=now()',
    `update candidate_profiles set id='${b}'`,
    `insert into candidate_profiles(id) values ('${a}')`,
    'delete from candidate_profiles',
    `insert into assessment_attempts(candidate_id,scenario_version) values ('${a}','forged')`,
    "update assessment_attempts set status='completed', completed_at=now()",
    'update assessment_attempts set active_seconds=0',
    'delete from assessment_attempts',
    `insert into assessment_action_events(attempt_id,event_type) values ('${attempt}','forged')`,
    "update assessment_action_events set event_payload='{}'",
    'delete from assessment_action_events',
  ])('rejects privileged candidate mutation: %s', async (sql) => {
    await expect(asCandidate(a, sql)).rejects.toThrow(/permission denied/)
  })
  it('denies anonymous table access and profile RPC', async () => {
    await db.exec('set role anon')
    try {
      await expect(
        db.query('select * from candidate_profiles'),
      ).rejects.toThrow(/permission denied/)
      await expect(
        db.query("select update_candidate_profile('A','B')"),
      ).rejects.toThrow(/permission denied/)
    } finally {
      await db.exec('reset role')
    }
  })
  it('allows trusted service writes while enforcing constraints', async () => {
    await db.exec('set role service_role')
    try {
      await db.exec(
        `insert into assessment_attempts(candidate_id,scenario_version) values ('${b}','v2')`,
      )
      await expect(
        db.exec(`update assessment_attempts set active_seconds=-1`),
      ).rejects.toThrow()
    } finally {
      await db.exec('reset role')
    }
  })
})
