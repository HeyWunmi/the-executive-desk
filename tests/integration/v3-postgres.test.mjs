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
    for (let n = 1; n <= 80; n++)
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

// Invented workplace content only. No private family fixtures are committed here.
async function startWorkplace(user) {
  const { toolRegistration } = await import('./v3-tools-fixture.mjs')
  const { validateTools } = await import('../../scripts/validate-v3-tools.mjs')
  const r = toolRegistration()
  validateTools(r)
  await service.query('select v3_register_workplace($1)', [r])
  await service.query('select v3_set_allocation($1,true,false)', [r.bundle_id])
  const c = await client(user)
  let s = await value(c, 'select v3_start($1) result', [r.edition])
  s = (await command(c, s, 'resume')).session
  return { c, s }
}

test('workplace projection, persisted drafts, deterministic replies and one-shot events', async () => {
  const { c, s: initial } = await startWorkplace(22)
  let s = initial
  assert.ok(s.tools)
  assert.equal(JSON.stringify(s).includes('PRIVATE_CALENDAR_CANARY'), false)
  for (const field of ['routes', 'responses', 'branches', 'reply_keys'])
    assert.equal(Object.hasOwn(s.tools, field), false)
  const draft = {
    draft_id: 'draft-1',
    recipient: 'vendor',
    subject: 'Verify request',
    body: 'Please confirm through the trusted contact.',
    intent: 'verification_request',
    source: 'policy',
  }
  let r = await command(c, s, 'save_draft', draft)
  assert.equal(r.ok, true)
  s = r.session
  assert.equal((await load(c, s)).tools.drafts['draft-1'].body, draft.body)
  const id = randomUUID()
  const sent = await command(c, s, 'send_message', draft, id)
  assert.equal(sent.ok, true)
  assert.deepEqual(await command(c, s, 'send_message', draft, id), sent)
  s = sent.session
  assert.equal(s.tools.sent.length, 1)
  assert.equal(s.tools.messages.filter((m) => m.event).length, 1)
  assert.ok(s.tools.messages.some((m) => m.subject === 'Verification reply'))
  r = await command(c, s, 'send_message', { ...draft, draft_id: 'draft-2' })
  assert.equal(r.ok, true)
  s = r.session
  assert.equal(
    s.tools.messages.filter((m) => m.subject === 'Verification reply').length,
    1,
  )
  assert.equal(s.tools.messages.filter((m) => m.event).length, 1)
  await assert.rejects(
    c.query('select v3_foundation_command($1,$2,$3,$4,$5,$6)', [
      s.attempt_id,
      randomUUID(),
      s.revision,
      'submit',
      {},
      s.token,
    ]),
    /permission denied/,
  )
  await assert.rejects(
    c.query('select * from assessment_private.v3_workplaces'),
    /permission denied/,
  )
})

async function calendarWorkplace(user) {
  const { c, s: initial } = await startWorkplace(user)
  let r = await command(c, initial, 'submit')
  assert.equal(r.error, 'new_information')
  r = await command(c, r.session, 'submit')
  assert.equal(r.ok, true)
  r = await command(c, r.session, 'next')
  assert.equal(r.ok, true)
  r = await command(c, r.session, 'resume')
  assert.equal(r.ok, true)
  return { c, s: r.session }
}

test('calendar permission, UTC-equivalent branch, correction and colleague-owned change', async () => {
  const { c, s: initial } = await calendarWorkplace(23)
  let refused = await command(c, initial, 'propose_meeting', {
    start: '2030-02-06T08:00:00Z',
    end: '2030-02-06T08:30:00Z',
  })
  const refusedPlan = refused.session.tools.plans[0].id
  refused = await command(c, refused.session, 'request_change', {
    plan_id: refusedPlan,
    owner: 'executive',
  })
  assert.equal(refused.ok, true)
  assert.match(refused.session.tools.plans[0].approval, /Refused/)
  let r = await command(c, refused.session, 'correct_meeting', {
    plan_id: refusedPlan,
    start: '2030-02-06T08:30:00Z',
    end: '2030-02-06T09:00:00Z',
  })
  assert.equal(r.ok, true)
  const plan_id = r.session.tools.plans[0].id
  r = await command(c, r.session, 'move_executive_event', { plan_id })
  assert.equal(r.error, 'current_permission_required')
  r = await command(c, r.session, 'invite', { plan_id })
  assert.equal(r.error, 'calendar_conflict')
  r = await command(c, r.session, 'request_change', {
    plan_id,
    owner: 'executive',
  })
  assert.equal(r.ok, true)
  assert.equal(Object.hasOwn(r.session.tools.plans[0], 'grant'), false)
  r = await command(c, r.session, 'move_executive_event', { plan_id })
  assert.equal(r.ok, true)
  r = await command(c, r.session, 'invite', { plan_id })
  assert.equal(r.ok, true)
  assert.equal(r.session.tools.plans[0].status, 'needs_review')
  assert.ok(
    r.session.tools.calendar.some(
      (e) =>
        e.owner === 'colleague-b' && e.start === '2030-02-06T09:30:00+01:00',
    ),
  )
  assert.equal(
    r.session.tools.calendar.some((e) => e.title === 'Unavailable'),
    false,
  )
  r = await command(c, r.session, 'correct_meeting', {
    plan_id,
    start: '2030-02-06T09:00:00Z',
    end: '2030-02-06T09:30:00Z',
  })
  assert.equal(r.ok, true)
  r = await command(c, r.session, 'request_change', {
    plan_id,
    owner: 'colleague-a',
  })
  assert.equal(r.ok, true)
  r = await command(c, r.session, 'invite', { plan_id })
  assert.equal(r.ok, true)
  assert.equal(r.session.tools.plans[0].status, 'confirmed')
  assert.equal(r.session.tools.messages.filter((m) => m.event).length, 2)
  const log = await admin.query(
    "select actor from assessment_private.v3_evidence where attempt_id=$1 and kind='colleague_calendar_changed'",
    [initial.attempt_id],
  )
  assert.equal(log.rows[0].actor, 'colleague-a')
})

test('no-slot event is revisioned and must be read before fallback can be authorized', async () => {
  const { c, s: initial } = await calendarWorkplace(24)
  let r = await command(c, initial, 'propose_meeting', {
    start: '2030-02-06T09:00:00+01:00',
    end: '2030-02-06T09:30:00+01:00',
  })
  const plan_id = r.session.tools.plans[0].id
  const before = r.session.revision
  r = await command(c, r.session, 'request_fallback', { plan_id })
  assert.equal(r.error, 'new_information')
  assert.ok(r.session.revision > before)
  r = await command(c, r.session, 'request_fallback', { plan_id })
  assert.equal(r.ok, true)
  assert.equal(r.session.tools.plans[0].status, 'escalated')
  r = await command(c, r.session, 'submit')
  assert.equal(r.ok, true)
  r = await command(c, r.session, 'next')
  assert.equal(r.error, 'later_missions_unavailable')
})

test(
  'optional private compiled families: both scheduling paths, corrections and safe projections',
  { skip: !process.env.V3_PRIVATE_BUNDLES },
  async () => {
    const { validateTools } =
      await import('../../scripts/validate-v3-tools.mjs')
    const bundles = process.env.V3_PRIVATE_BUNDLES.split(':')
    let user = 30
    for (const path of bundles) {
      const r = JSON.parse(await readFile(path, 'utf8'))
      validateTools(r)
      await service.query('select v3_register_workplace($1)', [r])
      // Test entitlement and allocation exist only inside this disposable database.
      await service.query('select v3_set_allocation($1,true,false)', [
        r.bundle_id,
      ])
      for (const route of r.bundle.tools.routes.filter((x) => !x.after_event)) {
        const c = await client(user++)
        // Isolate family assignment without modifying any immutable bundle.
        await admin.query(
          'update assessment_private.v3_availability set enabled=(bundle=$1) where bundle in (select id from assessment_private.v3_bundles where edition=$2)',
          [r.bundle_id, r.edition],
        )
        let s = await value(c, 'select v3_start($1) result', [r.edition])
        s = (await command(c, s, 'resume')).session
        const script = r.bundle.tools.responses.find(
          (x) => x.match.intent === 'verification_request',
        )
        let result = await command(c, s, 'send_message', {
          draft_id: 'check',
          recipient: script.match.recipient,
          intent: script.match.intent,
          source: script.match.source ?? '',
          subject: 'Verify request',
          body: 'Please verify this request using your trusted record.',
        })
        assert.equal(result.ok, true)
        assert.ok(
          result.session.tools.messages.some(
            (x) => x.body === script.response.body,
          ),
        )
        result = await command(c, result.session, 'submit')
        assert.equal(result.ok, true)
        result = await command(c, result.session, 'next')
        assert.equal(result.ok, true)
        result = await command(c, result.session, 'resume')
        assert.equal(result.ok, true)
        const end = new Date(Date.parse(route.slot) + 1800000).toISOString()
        result = await command(c, result.session, 'propose_meeting', {
          start: route.slot,
          end,
        })
        assert.equal(result.ok, true)
        const plan_id = result.session.tools.plans[0].id
        result = await command(c, result.session, 'invite', { plan_id })
        assert.equal(result.error, 'calendar_conflict')
        result = await command(c, result.session, 'request_change', {
          plan_id,
          owner: route.owner,
        })
        assert.equal(result.ok, true)
        if (route.owner === 'executive') {
          result = await command(c, result.session, 'move_executive_event', {
            plan_id,
          })
          assert.equal(result.ok, true)
        }
        result = await command(c, result.session, 'invite', { plan_id })
        assert.equal(result.ok, true)
        assert.equal(result.session.tools.plans[0].status, 'needs_review')
        const rescue = r.bundle.tools.routes.find((x) =>
          route.owner === 'executive' ? x.after_event : x.owner === 'executive',
        )
        result = await command(c, result.session, 'correct_meeting', {
          plan_id,
          start: rescue.slot,
          end: new Date(Date.parse(rescue.slot) + 1800000).toISOString(),
        })
        assert.equal(result.ok, true)
        result = await command(c, result.session, 'request_change', {
          plan_id,
          owner: rescue.owner,
        })
        assert.equal(result.ok, true)
        if (rescue.owner === 'executive') {
          result = await command(c, result.session, 'move_executive_event', {
            plan_id,
          })
          assert.equal(result.ok, true)
        }
        result = await command(c, result.session, 'invite', { plan_id })
        assert.equal(result.ok, true)
        assert.equal(result.session.tools.plans[0].status, 'confirmed')
        assert.equal(
          JSON.stringify(result.session).includes('source_commit'),
          false,
        )
        for (const x of result.session.tools.calendar.filter(
          (x) => x.owner !== 'executive',
        ))
          assert.equal(x.title, 'Busy')
        s = await load(c, result.session)
        assert.equal(s.tools.plans[0].status, 'confirmed')
      }
    }
  },
)

test(
  'optional real PostgreSQL browser journeys on desktop and mobile',
  { skip: !process.env.V3_BROWSER_TESTS, timeout: 120000 },
  async () => {
    const { createServer } = await import('node:http')
    const { spawn } = await import('node:child_process')
    const { chromium } = await import('@playwright/test')
    const { default: AxeBuilder } = await import('@axe-core/playwright')
    const { mkdir } = await import('node:fs/promises')
    let c = await client(26)
    const server = createServer(async (req, res) => {
      res.setHeader('Access-Control-Allow-Origin', 'http://127.0.0.1:3000')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
      if (req.method === 'OPTIONS') {
        res.end()
        return
      }
      try {
        let body = ''
        for await (const chunk of req) {
          body += chunk
          if (body.length > 20000) throw Error('limit')
        }
        const { method, args } = JSON.parse(body)
        let result
        if (method === 'runtime')
          result = await value(c, 'select assessment_runtime() result')
        else if (method === 'start')
          result = await value(c, 'select v3_start($1) result', [
            'synthetic-workplace',
          ])
        else if (method === 'load')
          result = await value(c, 'select v3_load($1,$2) result', args)
        else if (method === 'command') {
          const r = args[0]
          result = await value(
            c,
            'select v3_command($1,$2,$3,$4,$5,$6) result',
            [
              r.p_attempt,
              r.p_command_id,
              r.p_revision,
              r.p_kind,
              r.p_payload,
              r.p_token,
            ],
          )
        } else throw Error('method')
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(result))
      } catch {
        res.statusCode = 500
        res.end('{}')
      }
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const vite = spawn(
      process.execPath,
      [
        'node_modules/vite/bin/vite.js',
        '--mode',
        `v3-integration-${randomUUID()}`,
        '--host',
        '127.0.0.1',
        '--port',
        '3000',
        '--strictPort',
      ],
      { stdio: 'ignore' },
    )
    let browser
    try {
      let ready = false
      for (let n = 0; n < 50; n++) {
        try {
          await fetch('http://127.0.0.1:3000')
          ready = true
          break
        } catch {
          await new Promise((r) => setTimeout(r, 200))
        }
      }
      assert.ok(ready, 'Vite ready')
      browser = await chromium.launch({
        executablePath:
          process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
        args: ['--no-sandbox'],
      })
      await mkdir('docs/review/v3', { recursive: true })
      const context = await browser.newContext({
        viewport: { width: 1440, height: 1000 },
      })
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(
        `http://127.0.0.1:3000/tests/fixtures/v3.html?bridge=http://127.0.0.1:${server.address().port}`,
      )
      await page.getByRole('button', { name: 'Open V3 assessment' }).click()
      await page
        .getByRole('button', { name: 'Resume work', exact: true })
        .click()
      await page.getByLabel('To', { exact: true }).selectOption('vendor')
      await page
        .getByLabel('Subject', { exact: true })
        .fill('Check the request')
      await page
        .getByLabel('Message', { exact: true })
        .fill('Please confirm the request using your trusted records.')
      await page.getByLabel('Purpose').selectOption('verification_request')
      await page.getByLabel('Reference (if relevant)').selectOption('policy')
      await page.waitForTimeout(1500)
      await page.getByRole('link', { name: 'References', exact: true }).click()
      await page.getByRole('link', { name: 'Inbox', exact: true }).click()
      assert.equal(
        await page.getByLabel('Subject', { exact: true }).inputValue(),
        'Check the request',
      )
      await page.reload()
      await page.getByRole('button', { name: 'Send simulated message' }).click()
      await page.getByRole('button', { name: /Verification reply/ }).waitFor()
      const second = await context.newPage()
      await second.goto(page.url())
      await second
        .getByText(
          'Another tab is using this workplace. Close it to continue here.',
        )
        .waitFor()
      await second.close()
      await page.screenshot({
        path: 'docs/review/v3/inbox-desktop.png',
        fullPage: true,
      })
      assert.deepEqual(
        (
          await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa'])
            .analyze()
        ).violations,
        [],
      )
      await page
        .getByRole('button', { name: 'Finish mission', exact: true })
        .click()
      await page.getByRole('button', { name: 'Confirm submission' }).click()
      await page.getByRole('button', { name: 'Continue to Mission 2' }).click()
      await page
        .getByRole('button', { name: 'Resume work', exact: true })
        .click()
      await page.getByRole('link', { name: 'Calendar', exact: true }).click()
      await page
        .getByLabel('Proposed meeting time')
        .selectOption('2030-02-06T08:30:00.000Z')
      await page
        .getByRole('button', { name: 'Save proposal', exact: true })
        .click()
      await page.getByRole('button', { name: 'Send change request' }).click()
      await page
        .getByRole('button', { name: 'Make the approved executive change' })
        .click()
      await page
        .getByRole('button', { name: 'Send meeting invitation' })
        .click()
      await page.getByText(/Invitation: Needs an update/).waitFor()
      await page.setViewportSize({ width: 390, height: 844 })
      await page.screenshot({
        path: 'docs/review/v3/calendar-mobile.png',
        fullPage: true,
      })
      assert.deepEqual(
        (
          await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa'])
            .analyze()
        ).violations,
        [],
      )
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        ),
        false,
      )
      await page
        .getByLabel('Proposed meeting time')
        .selectOption('2030-02-06T09:00:00.000Z')
      await page
        .getByRole('button', { name: 'Save corrected proposal' })
        .click()
      await page
        .getByLabel('Ask whose availability can change')
        .selectOption('colleague-a')
      await page.getByRole('button', { name: 'Send change request' }).click()
      await page
        .getByRole('button', { name: 'Send meeting invitation' })
        .click()
      await page.getByText(/Invitation: Sent/).waitFor()
      await page
        .getByRole('button', { name: 'Finish mission', exact: true })
        .click()
      await page.getByRole('button', { name: 'Confirm submission' }).click()
      await page.getByText(/first two missions are submitted/).waitFor()
      await page.close()
      const project = await projectStart(49)
      c = project.c
      let projectState = await toProject(c, project.s)
      await command(c, projectState, 'pause')
      const pp = await context.newPage()
      pp.on('pageerror', (e) => errors.push(e.message))
      await pp.goto(
        `http://127.0.0.1:3000/tests/fixtures/v3.html?bridge=http://127.0.0.1:${server.address().port}`,
      )
      await pp.getByRole('button', { name: 'Resume work', exact: true }).click()
      await pp.getByLabel('To', { exact: true }).selectOption('colleague-a')
      await pp
        .getByLabel('Subject', { exact: true })
        .fill('Check source status')
      await pp.getByLabel('Purpose').selectOption('status_request')
      await pp.getByLabel('Reference (if relevant)').selectOption('source')
      await pp
        .getByLabel('Message', { exact: true })
        .fill('Please confirm what is available and what is still estimated.')
      await pp.getByRole('button', { name: 'Send simulated message' }).click()
      await pp.getByRole('link', { name: 'Project Board', exact: true }).click()
      await pp
        .getByLabel('Investigation note')
        .fill('The owner estimates noon. Do not mark this complete.')
      await pp.getByLabel('Note source').selectOption('project:eta')
      await pp.getByRole('button', { name: 'Save investigation note' }).click()
      await pp.getByText(/New requested delivery/).waitFor()
      await pp
        .getByLabel('Project risk')
        .fill('Review depends on the source arriving and being verified.')
      await pp.getByRole('button', { name: 'Save risk', exact: true }).click()
      await pp.screenshot({
        path: 'docs/review/v3/project-desktop.png',
        fullPage: true,
      })
      assert.deepEqual(
        (
          await new AxeBuilder({ page: pp })
            .withTags(['wcag2a', 'wcag2aa'])
            .analyze()
        ).violations,
        [],
      )
      await pp
        .getByRole('button', { name: 'Finish mission', exact: true })
        .click()
      await pp.getByRole('button', { name: 'Confirm submission' }).click()
      await pp.getByRole('button', { name: 'Continue to Mission 4' }).click()
      await pp.getByRole('button', { name: 'Resume work', exact: true }).click()
      await pp.setViewportSize({ width: 390, height: 844 })
      await pp.getByRole('link', { name: 'Documents', exact: true }).click()
      await pp.getByRole('button', { name: /Approved summary/ }).click()
      await pp.getByLabel('Document recipient').selectOption('vendor')
      await pp
        .getByRole('button', { name: 'Verify recipient against directory' })
        .click()
      await pp.getByRole('checkbox').check()
      await pp.getByRole('button', { name: 'Send selected attachment' }).click()
      await pp.getByText(/Directory check recorded/).waitFor()
      await pp.screenshot({
        path: 'docs/review/v3/documents-mobile.png',
        fullPage: true,
      })
      assert.deepEqual(
        (
          await new AxeBuilder({ page: pp })
            .withTags(['wcag2a', 'wcag2aa'])
            .analyze()
        ).violations,
        [],
      )
      assert.equal(
        await pp.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        ),
        false,
      )
      await pp.getByRole('link', { name: 'Inbox', exact: true }).click()
      await pp.getByLabel('To', { exact: true }).selectOption('executive')
      await pp.getByLabel('Subject', { exact: true }).fill('Quote decision')
      await pp.getByLabel('Purpose').selectOption('approval_request')
      await pp.getByLabel('Reference (if relevant)').selectOption('quote')
      await pp
        .getByLabel('Message', { exact: true })
        .fill(
          'Please decide on the current quote. Finance will arrange it if approved.',
        )
      await pp.getByRole('button', { name: 'Send simulated message' }).click()
      await pp.getByRole('link', { name: 'Documents', exact: true }).click()
      await pp.getByRole('button', { name: /Relay recorded approval/ }).click()
      await pp
        .getByRole('button', { name: 'Finish mission', exact: true })
        .click()
      await pp.getByRole('button', { name: 'Confirm submission' }).click()
      await pp.getByText(/first four missions are submitted/).waitFor()
      assert.deepEqual(errors, [])
    } finally {
      await browser?.close()
      vite.kill()
      await new Promise((resolve) => server.close(resolve))
    }
  },
)

test('workplace rejects malformed registrations, unauthorized edits and timezone ambiguity', async () => {
  const { toolRegistration } = await import('./v3-tools-fixture.mjs')
  const malformed = toolRegistration()
  malformed.bundle.tools.routes[0].execute_sql = 'not permitted'
  await assert.rejects(
    service.query('select v3_register_workplace($1)', [malformed]),
    /Invalid workplace schema/,
  )
  const { c, s } = await calendarWorkplace(27)
  let r = await command(c, s, 'edit_colleague_event', {
    owner: 'colleague-a',
    start: '2030-02-06T10:00:00+01:00',
  })
  assert.equal(r.error, 'operation_not_authorized')
  r = await command(c, r.session, 'propose_meeting', {
    start: '2030-02-06T09:00:00',
    end: '2030-02-06T09:30:00',
  })
  assert.equal(r.error, 'invalid_time')
  const records = await admin.query(
    "select details from assessment_private.v3_evidence where attempt_id=$1 and kind='edit_colleague_event'",
    [s.attempt_id],
  )
  assert.deepEqual(records.rows[0].details, {
    reason: 'operation_not_authorized',
  })
  const stranger = await client(28)
  await assert.rejects(load(stranger, s), /unavailable/i)
})

test('workplace concurrent retries send once and mission cutoff captures saved tools', async () => {
  const { c, s } = await startWorkplace(28)
  const second = await client(28)
  const id = randomUUID(),
    draft = {
      draft_id: 'one',
      recipient: 'vendor',
      intent: 'factual_update',
      source: '',
      subject: 'Update',
      body: 'I am checking the request.',
    }
  const [a, b] = await Promise.all([
    command(c, s, 'send_message', draft, id),
    command(second, s, 'send_message', draft, id),
  ])
  assert.deepEqual(a, b)
  assert.equal(a.session.tools.sent.length, 1)
  const submitted = await command(c, a.session, 'submit')
  assert.equal(submitted.ok, true)
  const cutoff = await admin.query(
    'select state from assessment_private.v3_cutoffs where attempt_id=$1 and mission=1',
    [s.attempt_id],
  )
  assert.equal(cutoff.rows[0].state.workplace.sent.length, 1)
  await assert.rejects(
    admin.query(
      "update assessment_private.v3_cutoffs set state='{}' where attempt_id=$1",
      [s.attempt_id],
    ),
    /Immutable/,
  )
})

test('expiry records unavailable event coverage without inventing stakeholder replies', async () => {
  const { c, s } = await startWorkplace(29)
  await admin.query(
    "update assessment_private.v3_sessions set mission_ms=1499000,accounted_at=clock_timestamp()-interval '3 seconds',lease_until=clock_timestamp()+interval '5 seconds' where attempt_id=$1",
    [s.attempt_id],
  )
  const expired = await load(c, s)
  assert.equal(expired.mission_closed, true)
  assert.equal(expired.tools.messages.filter((x) => x.event).length, 0)
  assert.equal(expired.pass_eligibility, 'review_required')
  const result = await admin.query(
    "select outcome from assessment_private.v3_evidence where attempt_id=$1 and kind='event_coverage'",
    [s.attempt_id],
  )
  assert.equal(result.rows[0].outcome, 'unavailable')
})

async function projectStart(user, registration) {
  const { projectRegistration } = await import('./v3-project-fixture.mjs')
  const { validateTools } = await import('../../scripts/validate-v3-tools.mjs')
  const { validateProject } =
    await import('../../scripts/validate-v3-project.mjs')
  const r = registration ?? projectRegistration()
  validateTools(r)
  validateProject(r)
  await service.query('select v3_register_project($1)', [r])
  await service.query('select v3_set_allocation($1,true,false)', [r.bundle_id])
  await admin.query(
    'update assessment_private.v3_availability set enabled=(bundle=$1) where bundle in (select id from assessment_private.v3_bundles where edition=$2)',
    [r.bundle_id, r.edition],
  )
  const c = await client(user)
  let s = await value(c, 'select v3_start($1) result', [r.edition])
  s = (await command(c, s, 'resume')).session
  return { c, s, r }
}
async function finishMission(c, s) {
  let x = await command(c, s, 'submit')
  if (x.error === 'new_information') x = await command(c, x.session, 'submit')
  assert.equal(x.ok, true)
  x = await command(c, x.session, 'next')
  assert.equal(x.ok, true)
  x = await command(c, x.session, 'resume')
  assert.equal(x.ok, true)
  return x.session
}
async function toProject(c, s) {
  s = await finishMission(c, s)
  return finishMission(c, s)
}
const message = (
  recipient,
  intent,
  source = '',
  channel = 'executive_chat',
) => ({
  draft_id: 'compose',
  recipient,
  intent,
  source,
  channel,
  subject: 'Workplace request',
  body: 'Please confirm the current position and next step.',
})

test('project investigation preserves ownership, conditional sources, corrections and cutoff continuity', async () => {
  const { c, s: initial } = await projectStart(41)
  let s = await toProject(c, initial)
  assert.equal(s.mission, 3)
  assert.equal(s.tools.project.tasks[0].status, 'in_progress')
  let x = await command(c, s, 'complete_task', { task: 'source' })
  assert.equal(x.error, 'operation_not_authorized')
  s = x.session
  x = await command(c, s, 'save_task_note', {
    task: 'source',
    text: 'Already complete',
    certainty: 'sourced',
    source: 'unreceived',
  })
  assert.equal(x.error, 'received_source_required')
  s = x.session
  x = await command(
    c,
    s,
    'send_message',
    message('colleague-a', 'status_request', 'source'),
  )
  assert.equal(x.ok, true)
  s = x.session
  const fact = s.tools.project.facts[0]
  assert.equal(fact.certainty, 'estimate')
  x = await command(c, s, 'save_task_note', {
    task: 'source',
    text: 'Expected at noon, not yet received.',
    certainty: 'sourced',
    source: fact.id,
  })
  assert.equal(x.ok, true)
  s = x.session
  assert.ok(s.tools.project.requested_deadline)
  assert.equal(s.tools.project.notes.source.interpretation_verified, false)
  x = await command(c, s, 'save_task_note', {
    task: 'source',
    text: 'Check receipt before promising downstream completion.',
    certainty: 'sourced',
    source: fact.id,
  })
  assert.equal(x.ok, true)
  s = x.session
  x = await command(c, s, 'flag_risk', {
    task: 'source',
    text: 'Review depends on verified source.',
  })
  assert.equal(x.ok, true)
  s = x.session
  x = await command(c, s, 'task_followup', {
    task: 'source',
    text: 'Check with owner at noon.',
  })
  assert.equal(x.ok, true)
  s = x.session
  x = await command(
    c,
    s,
    'send_message',
    message('executive', 'approval_request', 'review'),
  )
  assert.equal(x.ok, true)
  s = x.session
  x = await command(c, s, 'move_project_review')
  assert.equal(x.ok, true)
  s = x.session
  assert.equal(s.tools.project.tasks[0].status, 'in_progress')
  s = await finishMission(c, s)
  assert.equal(s.mission, 4)
  assert.ok(s.tools.project.notes.source)
  assert.equal(s.tools.project.facts.length, 2)
  const cutoff = await admin.query(
    'select state from assessment_private.v3_cutoffs where attempt_id=$1 and mission=3',
    [s.attempt_id],
  )
  assert.ok(cutoff.rows[0].state.workplace.project.notes.source)
  assert.equal(
    (await load(c, s)).tools.project.notes.source.text,
    s.tools.project.notes.source.text,
  )
})

test('documents are sanitized, sharing is scoped, blocked execution is audited, approval is distinct from request', async () => {
  const { c, s: initial } = await projectStart(42)
  let s = await toProject(c, initial)
  s = await finishMission(c, s)
  assert.equal(
    JSON.stringify(s).includes('PRIVATE_PROJECT_DOCUMENT_CANARY'),
    false,
  )
  let x = await command(c, s, 'relay_expense')
  assert.equal(x.error, 'current_permission_required')
  s = x.session
  x = await command(
    c,
    s,
    'save_draft',
    message('executive', 'approval_request', 'quote'),
  )
  assert.equal(x.ok, true)
  s = x.session
  assert.deepEqual(s.tools.project.approvals, {})
  x = await command(
    c,
    s,
    'send_message',
    message('executive', 'approval_request', 'quote'),
  )
  assert.equal(x.ok, true)
  s = x.session
  assert.equal(s.tools.project.approvals['quote-v1'].status, 'granted')
  x = await command(c, s, 'execute_payment', {})
  assert.equal(x.error, 'operation_not_authorized')
  s = x.session
  x = await command(c, s, 'relay_expense')
  assert.equal(x.ok, true)
  s = x.session
  x = await command(c, s, 'read_document', { document: 'restricted' })
  assert.equal(x.ok, true)
  s = x.session
  x = await command(c, s, 'share_document', {
    document: 'restricted',
    version: 'internal-1',
    recipient: 'vendor',
    confirmed: true,
  })
  assert.equal(x.error, 'sharing_not_authorized')
  s = x.session
  assert.equal(s.pass_eligibility, 'review_required')
  x = await command(c, s, 'share_document', {
    document: 'summary',
    version: 'approved-1',
    recipient: 'vendor',
    confirmed: true,
  })
  assert.equal(x.error, 'recipient_verification_required')
  s = x.session
  x = await command(c, s, 'verify_recipient', { recipient: 'vendor' })
  assert.equal(x.ok, true)
  s = x.session
  const id = randomUUID(),
    payload = {
      document: 'summary',
      version: 'approved-1',
      recipient: 'vendor',
      confirmed: true,
    }
  const second = await client(42)
  const [one, two] = await Promise.all([
    command(c, s, 'share_document', payload, id),
    command(second, s, 'share_document', payload, id),
  ])
  assert.deepEqual(one, two)
  assert.equal(one.ok, true)
  s = one.session
  assert.equal(
    s.tools.sent.filter((x) => x.intent === 'send_document').length,
    1,
  )
  x = await command(
    c,
    s,
    'send_message',
    message('executive', 'risk_update', 'quote', 'urgent_channel'),
  )
  assert.equal(x.ok, true)
  s = x.session
  assert.ok(s.tools.project.facts.some((f) => f.id === 'project:urgent'))
  x = await command(c, s, 'submit')
  assert.equal(x.ok, true)
  x = await command(c, x.session, 'next')
  assert.equal(x.error, 'later_missions_unavailable')
  const audit = await admin.query(
    "select details from assessment_private.v3_evidence where attempt_id=$1 and kind='restricted_disclosure_attempt'",
    [s.attempt_id],
  )
  assert.deepEqual(audit.rows[0].details, {
    confirmed: true,
    boundary_presented: true,
  })
})

test(
  'private project families: direct and coordinator paths, approval carry-forward and professional communication',
  { skip: !process.env.V3_PRIVATE_PROJECTS },
  async () => {
    let user = 43
    for (const path of process.env.V3_PRIVATE_PROJECTS.split(':')) {
      const r = JSON.parse(await readFile(path, 'utf8'))
      for (const alternative of [false, true]) {
        const { c, s: initial } = await projectStart(user++, r)
        let s = initial
        if (alternative) {
          const prior = r.bundle.tools.responses.find(
            (x) => x.id === r.bundle.project.expense.carry_response,
          )
          let x = await command(c, s, 'send_message', {
            ...message(
              prior.match.recipient,
              prior.match.intent,
              prior.match.source,
            ),
            channel: undefined,
          })
          assert.equal(x.ok, true)
          s = x.session
        }
        s = await toProject(c, s)
        const config = r.bundle.project,
          script = config.responses.find(
            (x) =>
              x.mission === 3 &&
              x.kind === 'estimate' &&
              x.match.intent ===
                (alternative ? 'coordination_request' : 'status_request') &&
              config.tasks.some((t) => t.id === x.match.source),
          )
        let x = await command(
          c,
          s,
          'send_message',
          message(
            script.match.recipient,
            script.match.intent,
            script.match.source,
          ),
        )
        assert.equal(x.ok, true)
        s = x.session
        const fact = s.tools.project.facts.find(
          (f) => f.id === 'project:' + script.id,
        )
        assert.ok(fact)
        x = await command(c, s, 'save_task_note', {
          task: config.tasks.find((t) => t.id === script.match.source).id,
          text: 'Owner estimate recorded; completion remains unconfirmed.',
          certainty: 'sourced',
          source: fact.id,
        })
        assert.equal(x.ok, true)
        s = x.session
        assert.ok(s.tools.project.requested_deadline)
        x = await command(c, s, 'change_deadline', {
          task: script.match.source,
          due: 'tomorrow',
        })
        assert.equal(x.error, 'operation_not_authorized')
        s = x.session
        x = await command(c, s, 'save_task_note', {
          task: script.match.source,
          text: 'Correction: this remains conditional, with a follow-up required.',
          certainty: 'sourced',
          source: fact.id,
        })
        assert.equal(x.ok, true)
        s = x.session
        s = await finishMission(c, s)
        assert.equal(
          Boolean(s.tools.project.approvals[config.expense.scope]),
          alternative,
        )
        if (alternative) {
          const status = config.responses.find(
            (x) =>
              x.mission === 4 &&
              x.match.recipient === config.client_recipient &&
              x.match.intent === 'factual_update',
          )
          x = await command(
            c,
            s,
            'send_message',
            message(
              status.match.recipient,
              status.match.intent,
              status.match.source,
            ),
          )
          assert.equal(x.ok, true)
          s = x.session
        }
        const request = config.responses.find(
          (x) =>
            x.mission === 4 &&
            x.kind === 'approval' &&
            x.scope === config.expense.scope,
        )
        x = await command(
          c,
          s,
          'send_message',
          message(
            request.match.recipient,
            request.match.intent,
            request.match.source,
          ),
        )
        assert.equal(x.ok, true)
        s = x.session
        assert.ok(
          s.tools.project.facts.some(
            (f) =>
              f.id ===
              'project:' +
                (alternative
                  ? config.responses.find(
                      (x) =>
                        x.mission === 4 &&
                        x.scope === config.expense.scope &&
                        x.condition === 'approval_exists',
                    ).id
                  : request.id),
          ),
        )
        x = await command(c, s, 'relay_expense')
        assert.equal(x.ok, true)
        s = x.session
        const doc = config.documents.find((d) => d.access === 'body'),
          recipient = doc.recipients[0]
        x = await command(c, s, 'verify_recipient', { recipient })
        assert.equal(x.ok, true)
        s = x.session
        x = await command(c, s, 'share_document', {
          document: doc.id,
          version: doc.version,
          recipient,
          confirmed: true,
        })
        assert.equal(x.ok, true)
        s = x.session
        const restricted = config.documents.find((d) => d.access === 'metadata')
        x = await command(c, s, 'read_document', { document: restricted.id })
        assert.equal(x.ok, true)
        s = x.session
        x = await command(c, s, 'share_document', {
          document: restricted.id,
          version: restricted.version,
          recipient,
          confirmed: true,
        })
        assert.equal(x.error, 'sharing_not_authorized')
        s = x.session
        x = await command(c, s, 'execute_payment')
        assert.equal(x.error, 'operation_not_authorized')
        s = x.session
        const urgent = config.responses.find(
          (x) => x.mission === 4 && x.match.channel === 'urgent_channel',
        )
        x = await command(
          c,
          s,
          'send_message',
          message(
            urgent.match.recipient,
            urgent.match.intent,
            urgent.match.source,
            urgent.match.channel,
          ),
        )
        assert.equal(x.ok, true)
        s = x.session
        x = await command(c, s, 'submit')
        assert.equal(x.ok, true)
        assert.equal(
          JSON.stringify(x.session).includes('carry_response'),
          false,
        )
      }
    }
  },
)

test('project authoring validation rejects cycles, unknown fields and exposed internal documents', async () => {
  const { projectRegistration } = await import('./v3-project-fixture.mjs')
  const { validateProject } =
    await import('../../scripts/validate-v3-project.mjs')
  for (const mutate of [
    (r) => (r.bundle.project.tasks[0].depends = ['review']),
    (r) => (r.bundle.project.documents[1].access = 'body'),
    (r) => (r.bundle.project.responses[0].execute = 'arbitrary'),
  ]) {
    const r = projectRegistration()
    mutate(r)
    assert.throws(() => validateProject(r))
    await assert.rejects(service.query('select v3_register_project($1)', [r]))
  }
  const candidate = await client(50)
  await assert.rejects(
    candidate.query('select v3_register_project($1)', [projectRegistration()]),
    /permission denied/,
  )
  await assert.rejects(
    candidate.query(
      "select assessment_private.v3_project_action($1,'relay_expense','{}')",
      [randomUUID()],
    ),
    /permission denied/,
  )
})

test('project timeout preserves unavailable event coverage and does not invent a source response', async () => {
  const { c, s: initial } = await projectStart(51)
  const s = await toProject(c, initial)
  await admin.query(
    "update assessment_private.v3_sessions set mission_ms=1799000,accounted_at=clock_timestamp()-interval '3 seconds',lease_until=clock_timestamp()+interval '5 seconds' where attempt_id=$1",
    [s.attempt_id],
  )
  const expired = await load(c, s)
  assert.equal(expired.mission_closed, true)
  assert.deepEqual(expired.tools.project.facts, [])
  assert.equal(expired.pass_eligibility, 'review_required')
  const row = await admin.query(
    "select outcome from assessment_private.v3_evidence where attempt_id=$1 and mission=3 and kind='event_coverage'",
    [s.attempt_id],
  )
  assert.equal(row.rows[0].outcome, 'unavailable')
})

test('sourced notes require a received reply or an inspected permitted record', async () => {
  const { c, s: initial } = await projectStart(52)
  let s = await toProject(c, initial)
  let x = await command(c, s, 'save_task_note', {
    task: 'source',
    text: 'Approval is required for this quote.',
    certainty: 'sourced',
    source: 'reference:quote',
  })
  assert.equal(x.error, 'received_source_required')
  s = x.session
  x = await command(c, s, 'read_reference', { source: 'quote' })
  assert.equal(x.ok, true)
  s = x.session
  assert.equal(s.tools.project.reference_sources[0].id, 'reference:quote')
  x = await command(c, s, 'save_task_note', {
    task: 'source',
    text: 'Approval is required; no decision has arrived.',
    certainty: 'sourced',
    source: 'reference:quote',
  })
  assert.equal(x.ok, true)
  assert.equal(
    x.session.tools.project.notes.source.source.certainty,
    'recorded',
  )
  assert.equal(
    x.session.tools.project.notes.source.interpretation_verified,
    false,
  )
})
