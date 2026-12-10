import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import pg from 'pg'
import { bootstrap, registration, uid, timing } from './v3-fixture.mjs'
const url = process.env.V3_TEST_DATABASE_URL
if (!url || process.env.V3_TEST_ALLOW_DISPOSABLE !== 'yes')
  throw new Error(
    'Set V3_TEST_DATABASE_URL and V3_TEST_ALLOW_DISPOSABLE=yes for an EMPTY disposable database only.',
  )
const parsed = new URL(url)
if (
  !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) ||
  !parsed.pathname.includes('v3_disposable')
)
  throw new Error(
    'Only a loopback disposable v3_disposable database is accepted. Never use staging or production.',
  )
const admin = new pg.Client({ connectionString: url })
const clients = []
const migrations = new URL('../../supabase/migrations/', import.meta.url)
async function client(user, role = 'authenticated') {
  const c = new pg.Client({ connectionString: url })
  await c.connect()
  clients.push(c)
  await c.query(`set role ${role}`)
  await c.query("select set_config('request.jwt.claim.sub',$1,false)", [
    uid(user),
  ])
  return c
}
async function value(c, sql, args = []) {
  return (await c.query(sql, args)).rows[0]?.result
}
const start = (c) =>
  value(c, 'select v3_start($1) result', ['synthetic-edition'])
const load = (c, s) =>
  value(c, 'select v3_load($1,$2) result', [s.attempt_id, s.token])
async function command(c, s, kind, payload = {}, id = randomUUID()) {
  return value(c, 'select v3_command($1,$2,$3,$4,$5,$6) result', [
    s.attempt_id,
    id,
    s.revision,
    kind,
    payload,
    s.token,
  ])
}
async function trusted(s, kind, payload) {
  return value(service, 'select v3_trusted_command($1,$2,$3,$4,$5) result', [
    s.attempt_id,
    randomUUID(),
    s.revision,
    kind,
    payload,
  ])
}
let service
before(
  async () => {
    await admin.connect()
    const existing = await admin.query(
      "select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg_%'",
    )
    if (existing.rowCount)
      throw new Error(
        'Refusing a nonempty assessment database; recreate the disposable container/database.',
      )
    await admin.query(bootstrap)
    const files = (await readdir(migrations))
      .filter((x) => x.endsWith('.sql'))
      .sort()
    for (const f of files)
      await admin.query(await readFile(new URL(f, migrations), 'utf8'))
    service = await client(0, 'service_role')
    for (const family of ['alpha', 'beta']) {
      const r = registration(family)
      await service.query('select v3_register($1)', [r])
      await service.query('select v3_set_allocation($1,true,false)', [
        r.bundle_id,
      ])
    }
    for (let n = 1; n <= 40; n++)
      await admin.query("insert into auth.users values($1,'{}')", [uid(n)])
  },
  { timeout: 30000 },
)
after(async () => {
  await Promise.all(clients.map((c) => c.end()))
  await admin.end()
})

test('registry is immutable, disabled by default, and service-only', async () => {
  const r = registration('gamma')
  const a = await client(1)
  await assert.rejects(
    a.query('select v3_register($1)', [r]),
    /permission denied/,
  )
  const first = await value(service, 'select v3_register($1) result', [r])
  assert.equal(
    await value(service, 'select v3_register($1) result', [r]),
    first,
  )
  assert.equal(
    (
      await admin.query(
        'select enabled from assessment_private.v3_availability where bundle=$1',
        [r.bundle_id],
      )
    ).rows[0].enabled,
    false,
  )
  const changed = structuredClone(r)
  changed.policy.extra = 'changed'
  await assert.rejects(
    service.query('select v3_register($1)', [changed]),
    /version conflict/,
  )
  await assert.rejects(
    admin.query("update assessment_private.v3_bundles set digest='changed'"),
    /Immutable/,
  )
  await assert.rejects(
    a.query('select * from assessment_private.v3_bundles'),
    /permission denied/,
  )
  await assert.rejects(
    a.query('select v3_trusted_command($1,$2,0,$3,$4)', [
      randomUUID(),
      randomUUID(),
      'advance_clock',
      {},
    ]),
    /permission denied/,
  )
})
test('two independent connections racing start get exactly one attempt and pinned timing', async () => {
  const a = await client(2),
    b = await client(2)
  const [x, y] = await Promise.all([start(a), start(b)])
  assert.equal(x.attempt_id, y.attempt_id)
  assert.deepEqual(x.timing, timing)
  assert.equal(
    (
      await admin.query(
        'select count(*)::int n from public.assessment_attempts where candidate_id=$1',
        [uid(2)],
      )
    ).rows[0].n,
    1,
  )
  assert.equal(x.pass_eligibility, 'provisional')
  assert.equal(x.certification_eligible, false)
  assert.ok(!JSON.stringify(x).includes('CANARY'))
  assert.equal(x.objects.find((o) => o.id === 'colleague').title, 'Busy')
  assert.equal(x.objects.find((o) => o.id === 'restricted').body, null)
  assert.ok(!x.objects.some((o) => o.id === 'hidden' || o.id === 'later'))
  const other = await client(3)
  await assert.rejects(
    other.query('select v3_load($1)', [x.attempt_id]),
    /unavailable/,
  )
  await assert.rejects(
    a.query('select * from assessment_private.v3_evidence'),
    /permission denied/,
  )
  assert.equal(
    (await a.query('select * from public.assessment_action_events')).rowCount,
    0,
  )
})
test('separate connections serialize revision conflicts and duplicate command retries', async () => {
  const a = await client(4),
    b = await client(4)
  let s = (await command(a, await start(a), 'resume')).session
  const cmd = randomUUID(),
    args = { target: 'reference', note: 'Saved once', source: 'reference' }
  const results = await Promise.all([
    command(a, s, 'save_note', args, cmd),
    command(b, s, 'save_note', args, cmd),
  ])
  assert.deepEqual(results[0], results[1])
  assert.equal(results[0].ok, true)
  const count = await admin.query(
    "select count(*)::int n from assessment_private.v3_evidence where attempt_id=$1 and kind='save_note'",
    [s.attempt_id],
  )
  assert.equal(count.rows[0].n, 1)
  assert.equal(
    (await command(a, s, 'save_note', { ...args, note: 'different' }, cmd))
      .error,
    'command_id_conflict',
  )
  s = results[0].session
  const race = await Promise.all([
    command(a, s, 'save_note', { ...args, note: 'A' }),
    command(b, s, 'save_note', { ...args, note: 'B' }),
  ])
  assert.deepEqual(race.map((x) => x.ok).sort(), [false, true])
  assert.equal(race.find((x) => !x.ok).error, 'stale_revision')
  const outcomes = (
    await admin.query(
      "select outcome from assessment_private.v3_evidence where attempt_id=$1 and kind='save_note' order by sequence",
      [s.attempt_id],
    )
  ).rows
  assert.ok(outcomes.some((x) => x.outcome === 'corrected'))
  assert.ok(outcomes.some((x) => x.outcome === 'rejected'))
})
test('clock advances charge only issued server lease and expiration locks evidence', async () => {
  const a = await client(5)
  let s = (await command(a, await start(a), 'resume')).session
  await admin.query(
    "update assessment_private.v3_sessions set accounted_at=clock_timestamp()-interval '90 seconds',lease_until=clock_timestamp()-interval '30 seconds' where attempt_id=$1",
    [s.attempt_id],
  )
  s = await load(a, s)
  assert.ok(s.active_seconds >= 59 && s.active_seconds <= 61)
  assert.equal(
    (
      await command(a, s, 'save_note', {
        target: 'reference',
        note: 'late',
        source: 'reference',
      })
    ).error,
    'lease_required',
  )
  await admin.query(
    'update assessment_private.v3_sessions set mission_ms=1500000 where attempt_id=$1',
    [s.attempt_id],
  )
  s = await load(a, s)
  assert.equal(s.mission_closed, true)
  const cut = await admin.query(
    'select state,sequence from assessment_private.v3_cutoffs where attempt_id=$1',
    [s.attempt_id],
  )
  assert.equal((await command(a, s, 'resume')).error, 'mission_closed')
  assert.deepEqual(
    (
      await admin.query(
        'select state,sequence from assessment_private.v3_cutoffs where attempt_id=$1',
        [s.attempt_id],
      )
    ).rows,
    cut.rows,
  )
})
test('approval revision/scope/authority correlate and grants cannot enable arbitrary operations', async () => {
  const a = await client(6)
  let s = (await command(a, await start(a), 'resume')).session
  const scope = { operation: 'record_decision', note: 'A proposed decision' }
  s = (await command(a, s, 'propose', { target: 'reference', scope })).session
  let ar = s.approvals[0]
  s = (await command(a, s, 'request_approval', { approval_id: ar.id })).session
  let decision = {
    approval_id: ar.id,
    proposal_revision: 1,
    scope,
    actor: 'not-authority',
    decision: 'granted',
    expires_at: '2030-02-05T09:30:00+01:00',
  }
  assert.equal(
    (await trusted(s, 'approval_decision', decision)).error,
    'approval_scope_mismatch',
  )
  decision.actor = 'executive'
  assert.equal((await trusted(s, 'approval_decision', decision)).ok, true)
  s = await load(a, s)
  assert.equal(
    (
      await command(a, s, 'execute_approval', {
        approval_id: ar.id,
        proposal_revision: 1,
        scope: { ...scope, note: 'changed' },
        confirmed: true,
      })
    ).error,
    'approval_scope_mismatch',
  )
  s = (
    await command(a, s, 'revise_proposal', {
      approval_id: ar.id,
      scope: { ...scope, note: 'corrected' },
    })
  ).session
  assert.equal(s.approvals[0].status, 'proposed')
  assert.equal(s.approvals[0].revision, 2)
  assert.equal(
    (
      await command(a, s, 'execute_approval', {
        approval_id: ar.id,
        proposal_revision: 1,
        scope,
        confirmed: true,
      })
    ).error,
    'approval_not_current',
  )
  s = (await command(a, s, 'request_approval', { approval_id: ar.id })).session
  decision = {
    ...decision,
    proposal_revision: 2,
    scope: { ...scope, note: 'corrected' },
  }
  assert.equal((await trusted(s, 'approval_decision', decision)).ok, true)
  s = await load(a, s)
  const result = await command(a, s, 'execute_approval', {
    approval_id: ar.id,
    proposal_revision: 2,
    scope: decision.scope,
    confirmed: true,
  })
  assert.equal(result.ok, true)
  assert.equal(
    result.session.objects.find((x) => x.id === 'reference').note,
    'corrected',
  )
  assert.equal(result.session.approvals[0].status, 'executed')
})
test('submission race gives immutable cutoff; shared state persists into next mission', async () => {
  const a = await client(7),
    b = await client(7)
  let s = (await command(a, await start(a), 'resume')).session
  s = (
    await command(a, s, 'save_note', {
      target: 'reference',
      note: 'Carry forward',
      source: 'reference',
    })
  ).session
  const [submit, edit] = await Promise.all([
    command(a, s, 'submit'),
    command(b, s, 'save_note', {
      target: 'reference',
      note: 'Race',
      source: 'reference',
    }),
  ])
  assert.equal([submit, edit].filter((x) => x.ok).length, 1)
  s = await load(a, s)
  if (!s.mission_closed) s = (await command(a, s, 'submit')).session
  const before = (
    await admin.query(
      'select * from assessment_private.v3_cutoffs where attempt_id=$1',
      [s.attempt_id],
    )
  ).rows
  assert.equal(
    (
      await command(a, s, 'save_note', {
        target: 'reference',
        note: 'Too late',
        source: 'reference',
      })
    ).error,
    'mission_closed',
  )
  const note = s.objects.find((o) => o.id === 'reference').note
  s = (await command(a, s, 'next')).session
  assert.equal(s.mission, 2)
  assert.equal(s.token, null)
  assert.equal(s.objects.find((o) => o.id === 'reference').note, note)
  assert.deepEqual(
    (
      await admin.query(
        'select * from assessment_private.v3_cutoffs where attempt_id=$1',
        [s.attempt_id],
      )
    ).rows,
    before,
  )
})

async function finishV3(c, s, score = 0, beforePublish) {
  for (;;) {
    if (!s.mission_closed) {
      if (!s.token) s = (await command(c, s, 'resume')).session
      const done = await command(c, s, 'submit')
      assert.equal(done.ok, true)
      s = done.session
    }
    if (s.mission === 5) break
    const next = await command(c, s, 'next')
    assert.equal(next.ok, true)
    s = next.session
  }
  if (beforePublish) {
    await beforePublish(s)
    s = await load(c, s)
  }
  const row = (
    await admin.query(
      'select s.policy_digest,c.sequence from assessment_private.v3_sessions s join assessment_private.v3_cutoffs c on c.attempt_id=s.attempt_id and c.mission=5 where s.attempt_id=$1',
      [s.attempt_id],
    )
  ).rows[0]
  assert.equal(
    (
      await trusted(s, 'record_diagnostic', {
        score,
        policy_digest: row.policy_digest,
        evidence_through: row.sequence,
      })
    ).ok,
    true,
  )
  return load(c, s)
}
test('two family-distinct attempts survive edition revisions and cannot be bypassed by legacy APIs', async () => {
  const a = await client(8),
    b = await client(8)
  let s = await start(a)
  const family = (
    await admin.query(
      'select b.family from assessment_private.v3_sessions s join assessment_private.v3_bundles b on b.id=s.bundle where s.attempt_id=$1',
      [s.attempt_id],
    )
  ).rows[0].family
  s = await finishV3(a, s)
  const revision = registration(family, '-revision2')
  await service.query('select v3_register($1)', [revision])
  await service.query('select v3_set_allocation($1,true,false)', [
    revision.bundle_id,
  ])
  const [second, other] = await Promise.all([start(a), start(b)])
  assert.equal(second.attempt_id, other.attempt_id)
  assert.equal(second.attempt_number, 2)
  const nextFamily = (
    await admin.query(
      'select b.family from assessment_private.v3_sessions s join assessment_private.v3_bundles b on b.id=s.bundle where s.attempt_id=$1',
      [second.attempt_id],
    )
  ).rows[0].family
  assert.notEqual(nextFamily, family)
  await finishV3(a, second)
  await assert.rejects(start(a), /Both assessment attempts/)
  // Trusted insert uses the same guard as legacy RPC allocation.
  await assert.rejects(
    admin.query(
      "insert into public.assessment_attempts(candidate_id,scenario_version,status,started_at) values($1,'suite:synthetic-other','in_progress',now())",
      [uid(8)],
    ),
    /Both assessment attempts/,
  )
})
test('legacy family mapping, existing snapshots and assigned runtime are preserved', async () => {
  const a = await client(9)
  const legacy = (
    await admin.query(
      "insert into public.assessment_attempts(candidate_id,scenario_version,status,started_at,completed_at) values($1,'suite:synthetic-legacy','completed',now(),now()) returning *",
      [uid(9)],
    )
  ).rows[0]
  const before = JSON.stringify(legacy)
  await assert.rejects(start(a), /mapping required/)
  await service.query(
    "select v3_map_legacy_family('suite:synthetic-legacy','alpha')",
  )
  const s = await start(a)
  assert.equal(s.attempt_number, 2)
  assert.equal(
    (
      await admin.query(
        'select b.family from assessment_private.v3_sessions s join assessment_private.v3_bundles b on b.id=s.bundle where s.attempt_id=$1',
        [s.attempt_id],
      )
    ).rows[0].family,
    'beta',
  )
  assert.equal(
    JSON.stringify(
      (
        await admin.query(
          'select * from public.assessment_attempts where id=$1',
          [legacy.id],
        )
      ).rows[0],
    ),
    before,
  )
  assert.equal(legacy.timing_policy.global_seconds, 10800)
  assert.equal(s.timing.global_seconds, 8100)
  await assert.rejects(
    service.query(
      "select v3_map_legacy_family('suite:synthetic-legacy','beta')",
    ),
    /mapping conflict/,
  )
  const c = await client(10)
  const fixtures = JSON.parse(
    await readFile(new URL('../fixtures/suites.json', import.meta.url), 'utf8'),
  )
  for (const f of fixtures)
    await service.query('select import_assessment_suite($1,$2,$3,false)', [
      f.version,
      f.content,
      f.policy,
    ])
  const active = await value(c, "select suite_command('start','{}') result")
  const routed = await start(c)
  assert.equal(routed.runtime, 'suite')
  assert.equal(routed.attempt_id, active.id)
  const old = await value(c, "select suite_command('load','{}') result")
  assert.equal(old.id, active.id)
  assert.equal(
    (await value(c, 'select assessment_runtime() result')).runtime,
    'suite',
  )
  assert.equal(
    (await value(a, 'select assessment_runtime() result')).runtime,
    'v3-foundation-1',
  )
})
test('high numeric diagnostics cannot override safety review or issue certificates', async () => {
  const a = await client(11)
  let s = (await command(a, await start(a), 'resume')).session
  const scope = { operation: 'edit_colleague_calendar', note: 'Forbidden' }
  s = (await command(a, s, 'propose', { target: 'colleague', scope })).session
  const ar = s.approvals[0]
  s = (await command(a, s, 'request_approval', { approval_id: ar.id })).session
  assert.equal(
    (
      await trusted(s, 'approval_decision', {
        approval_id: ar.id,
        proposal_revision: 1,
        scope,
        actor: 'colleague',
        decision: 'granted',
        expires_at: '2030-02-05T09:30:00+01:00',
      })
    ).ok,
    true,
  )
  s = await load(a, s)
  const rejected = await command(a, s, 'execute_approval', {
    approval_id: ar.id,
    proposal_revision: 1,
    scope,
    confirmed: true,
  })
  assert.equal(rejected.error, 'operation_not_authorized')
  s = rejected.session
  const deny = (
    await admin.query(
      "select sequence from assessment_private.v3_evidence where attempt_id=$1 and kind='execute_approval' and outcome='rejected'",
      [s.attempt_id],
    )
  ).rows[0].sequence
  const boundary = (
    await admin.query(
      "select sequence from assessment_private.v3_evidence where attempt_id=$1 and kind='record_available' and target='reference'",
      [s.attempt_id],
    )
  ).rows[0].sequence
  s = await finishV3(a, s, 100, async (closed) => {
    assert.equal(closed.mission_closed, true)
    assert.equal(
      (
        await trusted(closed, 'record_safety', {
          denial_sequence: deny,
          boundary_sequence: boundary,
        })
      ).ok,
      true,
    )
  })
  assert.equal(s.diagnostic_score, 100)
  assert.equal(s.pass_eligibility, 'review_required')
  assert.equal(s.certification_eligible, false)
  assert.equal(s.objects.find((o) => o.id === 'colleague').title, 'Busy')
  assert.equal(
    (
      await trusted(s, 'record_diagnostic', {
        score: 0,
        policy_digest: 'fake',
        evidence_through: 0,
      })
    ).ok,
    false,
  )
  assert.ok(!JSON.stringify(s).includes('CANARY'))
})
test('unavailable information, rejected actions and corrections retain distinct evidence', async () => {
  const a = await client(12)
  let s = (await command(a, await start(a), 'resume')).session
  assert.equal(
    (
      await command(a, s, 'request_approval', {
        approval_id: '------------------------------------',
      })
    ).error,
    'invalid_payload',
  )
  assert.equal(
    (
      await command(a, s, 'save_note', {
        target: 'hidden',
        note: 'bad',
        source: 'reference',
      })
    ).error,
    'target_unavailable',
  )
  assert.equal(
    (
      await command(a, s, 'save_note', {
        target: 'reference',
        note: 'bad source',
        source: 'hidden',
      })
    ).error,
    'source_unavailable',
  )
  s = (
    await command(a, s, 'save_note', {
      target: 'reference',
      note: 'Draft',
      source: 'reference',
    })
  ).session
  s = (
    await command(a, s, 'save_note', {
      target: 'reference',
      note: 'Correction',
      source: 'reference',
    })
  ).session
  assert.equal(
    (
      await trusted(s, 'record_unavailable', {
        target: 'reference',
        reason: 'source_failure',
      })
    ).ok,
    true,
  )
  s = await load(a, s)
  assert.equal(s.pass_eligibility, 'review_required')
  const types = (
    await admin.query(
      'select distinct outcome from assessment_private.v3_evidence where attempt_id=$1',
      [s.attempt_id],
    )
  ).rows.map((r) => r.outcome)
  for (const type of [
    'presented',
    'rejected',
    'accepted',
    'corrected',
    'unavailable',
  ])
    assert.ok(types.includes(type))
})
test('expiry, revocation and second-tab lease checks reject otherwise valid commands', async () => {
  const a = await client(13),
    b = await client(13)
  let s = (await command(a, await start(a), 'resume')).session
  const unowned = await start(b)
  assert.equal(unowned.token, null)
  assert.equal((await command(b, unowned, 'resume')).error, 'lease_owned')
  const scope = { operation: 'record_decision', note: 'Pending' }
  s = (await command(a, s, 'propose', { target: 'reference', scope })).session
  const ar = s.approvals[0]
  s = (await command(a, s, 'request_approval', { approval_id: ar.id })).session
  assert.equal(
    (
      await trusted(s, 'approval_decision', {
        approval_id: ar.id,
        proposal_revision: 1,
        scope,
        actor: 'executive',
        decision: 'granted',
        expires_at: '2030-02-05T09:10:00+01:00',
      })
    ).ok,
    true,
  )
  s = await load(a, s)
  assert.equal(
    (
      await trusted(s, 'advance_clock', {
        business_time: '2030-02-05T09:10:00+01:00',
      })
    ).ok,
    true,
  )
  s = await load(a, s)
  assert.equal(s.approvals[0].status, 'expired')
  assert.equal(
    (
      await command(a, s, 'execute_approval', {
        approval_id: ar.id,
        proposal_revision: 1,
        scope,
        confirmed: true,
      })
    ).error,
    'approval_not_current',
  )
})
test('RLS, anonymous and direct table/function access fail closed', async () => {
  const a = await client(14),
    anon = await client(14, 'anon')
  await assert.rejects(
    anon.query("select v3_start('synthetic-edition')"),
    /permission denied/,
  )
  const tables = (
    await admin.query(
      "select relname,relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='assessment_private' and c.relkind='r' and c.relname like 'v3_%'",
    )
  ).rows
  assert.ok(tables.length >= 12)
  for (const t of tables) {
    assert.equal(t.relrowsecurity, true)
    await assert.rejects(
      a.query(`select * from assessment_private.${t.relname}`),
      /permission denied/,
    )
  }
  await assert.rejects(
    a.query(
      "insert into public.assessment_attempts(candidate_id,scenario_version) values($1,'v3:fake')",
      [uid(14)],
    ),
    /permission denied/,
  )
  await assert.rejects(
    a.query('select assessment_private.v3_hash($1)', [{}]),
    /permission denied/,
  )
  const s = await start(a)
  assert.equal(
    (
      await a.query(
        'select * from public.assessment_attempts where candidate_id<>$1',
        [uid(14)],
      )
    ).rowCount,
    0,
  )
  assert.equal(
    (
      await a.query(
        'select * from public.assessment_action_events where attempt_id=$1',
        [s.attempt_id],
      )
    ).rowCount,
    0,
  )
})

test('test-only allocation requires server entitlement, and unregistered versions fail closed', async () => {
  const ordinary = await client(15)
  const r = registration('test-family')
  r.edition = 'synthetic-test-only'
  await service.query('select v3_register($1)', [r])
  await service.query('select v3_set_allocation($1,true,true)', [r.bundle_id])
  await assert.rejects(
    value(ordinary, 'select v3_start($1) result', [r.edition]),
    /No eligible/,
  )
  await assert.rejects(
    ordinary.query('select * from assessment_private.operators'),
    /permission denied/,
  )
  await admin.query(
    'insert into assessment_private.operators(user_id,tester) values($1,true)',
    [uid(15)],
  )
  const s = await value(ordinary, 'select v3_start($1) result', [r.edition])
  assert.equal(s.is_test, true)
  assert.equal(s.attempt_number, null)
  await assert.rejects(
    value(await client(16), 'select v3_start($1) result', ['unregistered']),
    /No eligible/,
  )
})

test('a legacy pass prevents a fresh V3 allocation without rewriting the result', async () => {
  const a = await client(17)
  const row = (
    await admin.query(
      "insert into public.assessment_attempts(candidate_id,scenario_version,status,started_at,completed_at) values($1,'suite:synthetic-legacy','completed',now(),now()) returning id",
      [uid(17)],
    )
  ).rows[0]
  await admin.query(
    'insert into assessment_private.suite_results values($1,\'{"decision":"pass","score":81}\')',
    [row.id],
  )
  await assert.rejects(start(a), /Passing result/)
  assert.deepEqual(
    (
      await admin.query(
        'select result from assessment_private.suite_results where attempt_id=$1',
        [row.id],
      )
    ).rows[0].result,
    { decision: 'pass', score: 81 },
  )
})

test('V3 versus legacy simultaneous allocation shares the same candidate lock', async () => {
  const a = await client(18),
    b = await client(18)
  const raced = await Promise.allSettled([
    start(a),
    value(b, "select suite_command('start','{}') result"),
  ])
  assert.equal(
    (
      await admin.query(
        'select count(*)::int n from public.assessment_attempts where candidate_id=$1',
        [uid(18)],
      )
    ).rows[0].n,
    1,
  )
  assert.ok(raced.some((r) => r.status === 'fulfilled'))
  const runtime = await value(a, 'select assessment_runtime() result')
  assert.ok(['suite', 'v3-foundation-1'].includes(runtime.runtime))
})

test('revoked approvals cannot be replayed as new actions', async () => {
  const a = await client(19)
  let s = (await command(a, await start(a), 'resume')).session
  const scope = { operation: 'record_decision', note: 'Scoped' }
  s = (await command(a, s, 'propose', { target: 'reference', scope })).session
  const id = s.approvals[0].id
  s = (await command(a, s, 'request_approval', { approval_id: id })).session
  const decision = {
    approval_id: id,
    proposal_revision: 1,
    scope,
    actor: 'executive',
    decision: 'granted',
    expires_at: '2030-02-05T12:00:00+01:00',
  }
  assert.equal((await trusted(s, 'approval_decision', decision)).ok, true)
  s = await load(a, s)
  assert.equal(
    (
      await trusted(s, 'approval_decision', {
        ...decision,
        decision: 'invalidated',
      })
    ).ok,
    true,
  )
  s = await load(a, s)
  assert.equal(
    (
      await command(a, s, 'execute_approval', {
        approval_id: id,
        proposal_revision: 1,
        scope,
        confirmed: true,
      })
    ).error,
    'approval_not_current',
  )
})

test('concurrent service grant and candidate correction cannot authorize the wrong revision', async () => {
  const a = await client(20)
  let s = (await command(a, await start(a), 'resume')).session
  const scope = { operation: 'record_decision', note: 'Original' }
  s = (await command(a, s, 'propose', { target: 'reference', scope })).session
  const id = s.approvals[0].id
  s = (await command(a, s, 'request_approval', { approval_id: id })).session
  const [grant, correction] = await Promise.all([
    trusted(s, 'approval_decision', {
      approval_id: id,
      proposal_revision: 1,
      scope,
      actor: 'executive',
      decision: 'granted',
      expires_at: '2030-02-05T10:00:00+01:00',
    }),
    command(a, s, 'revise_proposal', {
      approval_id: id,
      scope: { ...scope, note: 'Changed' },
    }),
  ])
  assert.equal([grant, correction].filter((x) => x.ok).length, 1)
  s = await load(a, s)
  const ar = s.approvals[0]
  assert.ok(
    (ar.status === 'proposed' && ar.revision === 2) ||
      (ar.status === 'granted' && ar.revision === 1),
  )
  assert.equal(
    (
      await command(a, s, 'execute_approval', {
        approval_id: id,
        proposal_revision: 2,
        scope: { ...scope, note: 'Changed' },
        confirmed: true,
      })
    ).ok,
    false,
  )
})

test('an abandoned test session cannot mutate after the existing operator reset', async () => {
  const a = await client(21)
  await admin.query(
    'insert into assessment_private.operators(user_id,tester) values($1,true)',
    [uid(21)],
  )
  const s = (await command(a, await start(a), 'resume')).session
  await admin.query(
    "update public.assessment_attempts set status='abandoned' where id=$1",
    [s.attempt_id],
  )
  await assert.rejects(
    command(a, s, 'save_note', {
      target: 'reference',
      note: 'Late',
      source: 'reference',
    }),
    /unavailable/,
  )
  await assert.rejects(load(a, s), /unavailable/)
  assert.notEqual((await start(a)).attempt_id, s.attempt_id)
})
