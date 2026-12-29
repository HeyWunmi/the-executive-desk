import { test, before, after, afterEach } from 'node:test'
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
afterEach(async () => {
  for (let i = clients.length - 1; i >= 0; i--)
    if (clients[i] !== service) {
      await clients[i].end()
      clients.splice(i, 1)
    }
})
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
    await admin.query(
      'alter table auth.users add column email text,add column email_confirmed_at timestamptz,add column deleted_at timestamptz,add column banned_until timestamptz,add column is_anonymous boolean default false',
    )
    const files = (await readdir(migrations))
      .filter((x) => x.endsWith('.sql'))
      .sort()
    for (const f of files) {
      const sql = await readFile(new URL(f, migrations), 'utf8')
      if (f.endsWith('_beta_signup.sql') && process.env.BETA_WORKER) {
        const { respond } = await import(process.env.BETA_WORKER)
        const calls = []
        const r = await respond(
          {
            request: new Request('https://preview.invalid/api/northstar', {
              method: 'POST',
              headers: {
                origin: 'https://preview.invalid',
                'CF-Connecting-IP': '192.0.2.22',
                'Content-Type': 'application/json',
                'X-Northstar': 'signup',
              },
              body: JSON.stringify({
                name: 'Test',
                email: 'test@example.invalid',
                password: 'synthetic-1234',
                captcha: 'fixture',
              }),
            }),
            env: {
              NS_SERVICE_KEY: 'fixture',
              NS_PUBLIC_KEY: 'fixture',
              NS_RATE_SALT: 'fixture',
              NS_ORIGIN: 'https://preview.invalid',
            },
          },
          async (url, opts) => {
            calls.push(url)
            const { p_scope, p_key } = JSON.parse(opts.body)
            return Response.json(
              await value(admin, 'select public.beta_limit($1,$2) result', [
                p_scope,
                p_key,
              ]),
            )
          },
        )
        assert.deepEqual(calls, [
          'https://rmrxjlmwjtlxaqvdsdjb.supabase.co/rest/v1/rpc/beta_limit',
        ])
        assert.equal(r.status, 409)
        assert.deepEqual(await r.json(), {})
        console.log('Reproduced closed-gate signup HTTP 409 before Auth')
      }
      if (f.endsWith('_northstar.sql')) {
        const guard = (name) => readFile('staging/northstar/' + name, 'utf8')
        assert.equal(await guard(f), sql)
        await admin.query(await guard('fresh.sql'))
        await admin.query('begin')
        await admin.query(sql)
        await admin.query(await guard('verify.sql'))
        await admin.query('commit')
        await assert.rejects(
          admin.query(await guard('fresh.sql')),
          /partial installation/,
        )
        await assert.rejects(
          admin.query(await guard('pre.sql')),
          /TLS or database mismatch/,
        )
      } else await admin.query(sql)
    }
    service = await client(0, 'service_role')
    for (const family of ['alpha', 'beta']) {
      const r = registration(family)
      await service.query('select v3_register($1)', [r])
      await service.query('select v3_set_allocation($1,true,false)', [
        r.bundle_id,
      ])
    }
    for (let n = 1; n <= 160; n++)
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
        if (method === 'reviews')
          result = await value(c, 'select v3_review_history() result')
        else if (method === 'runtime')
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
      await pp.close()
      const { reviewRegistration } = await import('./v3-review-fixture.mjs')
      const travel = await travelStart(60, reviewRegistration())
      c = travel.c
      await command(c, travel.s, 'pause')
      const tp = await context.newPage()
      tp.on('pageerror', (e) => {
        errors.push(e.message)
        console.error('Travel browser error:', e.message)
      })
      await tp.goto(
        `http://127.0.0.1:3000/tests/fixtures/v3.html?bridge=http://127.0.0.1:${server.address().port}`,
      )
      await tp.getByRole('button', { name: 'Resume work', exact: true }).click()
      await tp.getByRole('link', { name: 'Documents', exact: true }).click()
      await tp
        .getByText('Document sharing is closed for this mission.', {
          exact: false,
        })
        .waitFor()
      await tp
        .getByRole('link', { name: 'Travel Desk', exact: true })
        .first()
        .click()
      await tp
        .getByLabel('Outbound flight', { exact: true })
        .selectOption('morning')
      await tp
        .getByLabel('Return flight', { exact: true })
        .selectOption('evening')
      await tp.getByLabel('Hotel', { exact: true }).selectOption('hotel-a')
      await tp
        .getByLabel('Recommendation and reasons')
        .fill(
          'The arrival and return allow the published buffers. Compare total costs and cancellation conditions.',
        )
      await tp
        .getByRole('button', { name: 'Save itinerary proposal', exact: true })
        .click()
      await tp
        .getByRole('button', {
          name: 'Request approval for this exact itinerary and cost',
        })
        .click()
      await tp
        .getByRole('heading', { name: 'Travel alert', exact: true })
        .waitFor()
      await tp.setViewportSize({ width: 1440, height: 1000 })
      await tp.screenshot({
        path: 'docs/review/v3/travel-desktop.png',
        fullPage: true,
      })
      assert.deepEqual(
        (
          await new AxeBuilder({ page: tp })
            .withTags(['wcag2a', 'wcag2aa'])
            .analyze()
        ).violations,
        [],
      )
      await tp
        .getByLabel('Outbound flight', { exact: true })
        .selectOption('new-morning')
      await tp
        .getByRole('button', { name: 'Save itinerary proposal', exact: true })
        .click()
      await tp
        .getByRole('button', {
          name: 'Request approval for this exact itinerary and cost',
        })
        .click()
      await tp
        .getByRole('button', { name: 'Acknowledge travel alert', exact: true })
        .click()
      await tp
        .getByRole('button', {
          name: 'Confirm fictional reservation',
          exact: true,
        })
        .click()
      await tp
        .getByRole('heading', { name: 'Fictional reservation: reserved' })
        .waitFor()
      await tp.reload()
      await tp
        .getByRole('link', { name: 'Travel Desk', exact: true })
        .first()
        .click()
      await tp
        .getByRole('heading', { name: 'Fictional reservation: reserved' })
        .waitFor()
      await tp.setViewportSize({ width: 390, height: 844 })
      await tp.screenshot({
        path: 'docs/review/v3/travel-mobile.png',
        fullPage: true,
      })
      assert.deepEqual(
        (
          await new AxeBuilder({ page: tp })
            .withTags(['wcag2a', 'wcag2aa'])
            .analyze()
        ).violations,
        [],
      )
      assert.equal(
        await tp.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        ),
        false,
      )
      await tp
        .getByLabel('Verified facts, costs, risks and next steps')
        .fill(
          'The original quote was withdrawn before purchase. The revised itinerary has fresh approval and a fictional reservation.',
        )
      await tp
        .getByRole('button', { name: 'Send travel update', exact: true })
        .click()
      await tp
        .getByRole('button', { name: 'Finish mission', exact: true })
        .click()
      await tp
        .getByRole('button', { name: 'Confirm submission', exact: true })
        .click()
      await tp.getByText(/All five missions are submitted and saved/).waitFor()
      await tp.getByRole('link', { name: 'View performance reviews' }).click()
      await tp.getByText('Overall diagnostic score').waitFor()
      await tp.screenshot({
        path: 'docs/review/v3/review-mobile.png',
        fullPage: true,
      })
      assert.deepEqual(
        (
          await new AxeBuilder({ page: tp })
            .withTags(['wcag2a', 'wcag2aa'])
            .analyze()
        ).violations,
        [],
      )
      assert.equal(
        await tp.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        ),
        false,
      )
      await tp.setViewportSize({ width: 1440, height: 1000 })
      await tp.screenshot({
        path: 'docs/review/v3/review-desktop.png',
        fullPage: true,
      })
      assert.deepEqual(
        (
          await new AxeBuilder({ page: tp })
            .withTags(['wcag2a', 'wcag2aa'])
            .analyze()
        ).violations,
        [],
      )
      assert.equal(await tp.getByRole('progressbar').count(), 5)
      await tp.keyboard.press('Tab')
      assert.equal(
        (await tp.locator('body').innerText()).includes('practice-1-outcome'),
        false,
      )

      await tp.close()
      const { evidenceRegistration } = await import('./v3-evidence-fixture.mjs')
      const evidence = await projectStart(132, evidenceRegistration())
      c = evidence.c
      await command(c, evidence.s, 'pause')
      const ep = await context.newPage()
      ep.on('pageerror', (e) => errors.push(e.message))
      await ep.goto(
        `http://127.0.0.1:3000/tests/fixtures/v3.html?bridge=http://127.0.0.1:${server.address().port}`,
      )
      await ep.getByRole('button', { name: 'Resume work', exact: true }).click()
      await ep
        .getByText('Work notes, follow-ups and factual updates', {
          exact: true,
        })
        .click()
      await ep.getByLabel('What are you preparing?').selectOption('update')
      await ep
        .getByLabel('Which item is this about?')
        .selectOption('practice-source')
      await ep
        .getByLabel('Supporting source', { exact: true })
        .selectOption('practice-source')
      await ep
        .getByRole('button', { name: 'Include status', exact: true })
        .click()
      await ep
        .getByLabel('Record recipient', { exact: true })
        .selectOption('executive')
      await ep
        .getByRole('button', { name: 'Preview record', exact: true })
        .click()
      await ep
        .getByRole('button', { name: 'Send this update', exact: true })
        .click()
      await ep
        .getByRole('button', { name: 'Revise record', exact: true })
        .waitFor()
      await ep.reload()
      await ep
        .getByText('Work notes, follow-ups and factual updates', {
          exact: true,
        })
        .click()
      await ep
        .getByRole('button', { name: 'Revise record', exact: true })
        .click()
      await ep
        .getByRole('button', { name: 'Preview record', exact: true })
        .click()
      for (const [name, width, height] of [
        ['desktop', 1440, 1000],
        ['mobile', 390, 844],
      ]) {
        await ep.setViewportSize({ width, height })
        assert.deepEqual(
          (
            await new AxeBuilder({ page: ep })
              .withTags(['wcag2a', 'wcag2aa'])
              .analyze()
          ).violations,
          [],
        )
        assert.equal(
          await ep.evaluate(
            () => document.documentElement.scrollWidth > window.innerWidth,
          ),
          false,
        )
        await ep.screenshot({
          path: `docs/review/v3/evidence-${name}.png`,
          fullPage: true,
        })
      }
      await ep
        .getByRole('button', { name: 'Send this update', exact: true })
        .focus()
      await ep.keyboard.press('Enter')
      await ep
        .getByRole('button', { name: 'Revise record', exact: true })
        .waitFor()
      assert.deepEqual(errors, [])
    } catch (error) {
      for (const cx of browser?.contexts() ?? [])
        for (const pg of cx.pages())
          console.error(
            'Synthetic browser state:',
            await pg.locator('body').innerText(),
          )
      throw error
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
  if (r.bundle.travel) {
    const { validateTravel } =
      await import('../../scripts/validate-v3-travel.mjs')
    validateTravel(r)
  }
  await service.query(
    r.bundle.evidence
      ? 'select v3_register_evidence($1)'
      : r.bundle.grading
        ? 'select v3_register_reviews($1)'
        : r.bundle.travel
          ? 'select v3_register_travel($1)'
          : 'select v3_register_project($1)',
    [r],
  )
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

async function travelStart(user, registration) {
  const { travelRegistration } = await import('./v3-travel-fixture.mjs')
  const x = await projectStart(user, registration ?? travelRegistration())
  for (let i = 1; i < 5; i++) x.s = await finishMission(x.c, x.s)
  assert.equal(x.s.mission, 5)
  return x
}
async function travelDo(x, k, p = {}) {
  const r = await command(x.c, x.s, k, p)
  assert.equal(r.ok, true, `${k}: ${r.error}`)
  x.s = r.session
  return r
}
const trip = (outbound = 'morning', hotel = 'hotel-a', back = 'evening') => ({
  outbound,
  return: back,
  hotel,
  recommendation:
    'Compare timing, meeting buffers, full cost and cancellation risk.',
})
test('travel costs, permission, actual disruption, correction, atomic reservation and immutable five-mission submission', async () => {
  const x = await travelStart(55)
  assert.equal(x.s.timing.global_seconds, 8100)
  assert.equal(
    x.s.tools.travel.outbound.some((f) => f.id === 'new-morning'),
    false,
  )
  assert.equal(JSON.stringify(x.s).includes('withdraw_unapproved'), false)
  const cutoff = await value(
    admin,
    'select state result from assessment_private.v3_cutoffs where attempt_id=$1 and mission=4',
    [x.s.attempt_id],
  )
  await travelDo(x, 'read_travel')
  await travelDo(x, 'compare_travel', {
    options: [trip(), trip('previous')].map(
      ({ recommendation: _recommendation, ...selection }) => selection,
    ),
  })
  assert.deepEqual(
    x.s.tools.travel.comparisons.map((e) => e.total_ngn),
    [335000, 415000],
  )
  assert.equal(x.s.tools.travel.comparisons[1].feasible, false)
  await travelDo(x, 'save_travel_plan', trip())
  assert.equal(
    (await command(x.c, x.s, 'reserve_travel')).error,
    'current_permission_required',
  )
  await travelDo(x, 'request_travel_approval')
  assert.equal(x.s.tools.travel.plan.status, 'cancelled')
  assert.equal(x.s.tools.travel.plan.approval, 'invalidated')
  assert.equal(x.s.tools.travel.reservation, null)
  assert.deepEqual(x.s.tools.travel.withdrawn, ['morning'])
  const approval = await value(
    admin,
    "select status result from assessment_private.v3_approvals where attempt_id=$1 and target='travel-itinerary' order by proposal_revision desc limit 1",
    [x.s.attempt_id],
  )
  assert.equal(approval, 'invalidated')
  assert.equal(
    (await command(x.c, x.s, 'reserve_travel')).error,
    'current_permission_required',
  )
  await travelDo(x, 'save_travel_plan', trip('new-morning'))
  await travelDo(x, 'request_travel_approval')
  assert.equal(x.s.tools.travel.plan.status, 'approved')
  assert.equal(
    (await command(x.c, x.s, 'reserve_travel')).error,
    'acknowledge_travel_alert',
  )
  await travelDo(x, 'ack_travel_alert')
  const id = randomUUID(),
    before = x.s
  const concurrent = await client(55)
  const receipts = await Promise.all([
    command(x.c, before, 'reserve_travel', {}, id),
    command(concurrent, before, 'reserve_travel', {}, id),
  ])
  assert.deepEqual(receipts[0], receipts[1])
  assert.equal(receipts[0].ok, true)
  x.s = receipts[0].session
  assert.equal(x.s.tools.travel.reservation.status, 'reserved')
  assert.equal(x.s.tools.travel.reservation.total_ngn, 345000)
  assert.equal(
    (await command(x.c, x.s, 'save_travel_plan', trip('new-previous'))).error,
    'cancel_reservation_first',
  )
  const loaded = await load(x.c, x.s)
  assert.deepEqual(
    loaded.tools.travel.reservation,
    x.s.tools.travel.reservation,
  )
  await travelDo(x, 'travel_update', {
    body: 'Fictional reservation confirmed for the approved revised plan. The original quote was withdrawn before purchase.',
  })
  await travelDo(x, 'submit')
  assert.equal(x.s.status, 'submitted')
  assert.equal(x.s.mission_closed, true)
  assert.equal(
    (await command(x.c, x.s, 'cancel_travel')).error,
    'mission_closed',
  )
  assert.deepEqual(
    await value(
      admin,
      'select state result from assessment_private.v3_cutoffs where attempt_id=$1 and mission=4',
      [x.s.attempt_id],
    ),
    cutoff,
  )
  assert.equal(
    await value(
      admin,
      'select count(*)::integer result from assessment_private.v3_cutoffs where attempt_id=$1',
      [x.s.attempt_id],
    ),
    5,
  )
  assert.equal(
    await value(
      admin,
      "select count(*)::integer result from assessment_private.v3_evidence where attempt_id=$1 and kind='reserve_travel' and outcome='accepted'",
      [x.s.attempt_id],
    ),
    1,
  )
})
test('travel prior-day permission survives disruption, cancellation costs and new scope require fresh approval', async () => {
  const x = await travelStart(56)
  await travelDo(x, 'save_travel_plan', trip('previous', 'hotel-b'))
  await travelDo(x, 'request_travel_approval')
  assert.equal(x.s.tools.travel.plan.approval, 'refused')
  assert.equal(x.s.tools.travel.event_received, false)
  await travelDo(x, 'request_departure_change')
  await travelDo(x, 'request_travel_approval')
  assert.deepEqual(x.s.tools.travel.withdrawn, ['previous'])
  assert.equal(x.s.tools.travel.departure_permission, true)
  await travelDo(x, 'save_travel_plan', trip('new-previous', 'hotel-b'))
  await travelDo(x, 'request_travel_approval')
  await travelDo(x, 'ack_travel_alert')
  await travelDo(x, 'reserve_travel')
  assert.equal(x.s.tools.travel.reservation.total_ngn, 360000)
  await travelDo(x, 'cancel_travel')
  assert.equal(x.s.tools.travel.sunk_cost_ngn, 120000)
  await travelDo(x, 'save_travel_plan', trip('new-morning'))
  assert.equal(x.s.tools.travel.plan.evaluation.total_ngn, 465000)
  assert.equal(
    (await command(x.c, x.s, 'reserve_travel')).error,
    'current_permission_required',
  )
  await travelDo(x, 'request_travel_approval')
  await travelDo(x, 'reserve_travel')
  assert.equal(x.s.tools.travel.reservation.total_ngn, 465000)
})
test('travel feasibility rejects late arrival, unsafe return, forged claims, cross-account access and altered approval scope', async () => {
  const x = await travelStart(57)
  for (const p of [trip('too-late'), trip('morning', 'hotel-a', 'too-soon')]) {
    await travelDo(x, 'save_travel_plan', p)
    await travelDo(x, 'request_travel_approval')
    assert.equal(x.s.tools.travel.plan.approval, 'refused')
  }
  assert.equal(
    (
      await command(x.c, x.s, 'save_travel_plan', {
        ...trip(),
        total_ngn: 1,
        approved: true,
      })
    ).error,
    'invalid_payload',
  )
  const other = await client(58)
  await assert.rejects(() => command(other, x.s, 'read_travel'))
  await assert.rejects(() =>
    x.c.query('select assessment_private.v3_travel_action($1,$2,$3)', [
      x.s.attempt_id,
      'reserve_travel',
      {},
    ]),
  )
  const first = await command(x.c, x.s, 'submit')
  assert.equal(first.error, 'new_information')
  x.s = first.session
  assert.equal(x.s.tools.travel.plan.approval, 'refused')
  assert.equal(x.s.tools.travel.reservation, null)
  assert.equal(
    (await command(x.c, x.s, 'escalate_travel', { explanation: 'No solution' }))
      .error,
    'routing_remains_available',
  )
  await travelDo(x, 'save_travel_plan', trip('new-morning'))
  await travelDo(x, 'request_travel_approval')
  await travelDo(x, 'ack_travel_alert')
  await admin.query(
    "update assessment_private.v3_approvals set scope_digest='altered' where attempt_id=$1 and status='granted'",
    [x.s.attempt_id],
  )
  assert.equal(
    (await command(x.c, x.s, 'reserve_travel')).error,
    'current_permission_required',
  )
})
test('travel verified no-routing escalation preserves candidate explanation separately from facts', async () => {
  const { travelRegistration } = await import('./v3-travel-fixture.mjs')
  const r = travelRegistration()
  r.bundle_id = 'synthetic-no-routing'
  r.bundle.travel.requirements.flight_cap_ngn = 1
  const x = await travelStart(59, r)
  await travelDo(x, 'escalate_travel', {
    explanation:
      'Every available fare exceeds the published cap. Please authorize a different travel arrangement; I have not reserved anything.',
  })
  assert.equal(x.s.tools.travel.no_solution, true)
  assert.equal(x.s.tools.travel.reservation, null)
  const e = await value(
    admin,
    "select details->'evaluation' result from assessment_private.v3_evidence where attempt_id=$1 and kind='escalate_travel'",
    [x.s.attempt_id],
  )
  assert.equal(e.verified_no_routing, true)
  assert.equal(e.explanation_verified, false)
})
test(
  'private travel families complete five missions through morning and previous-day alternatives without exposing scripts',
  { skip: !process.env.V3_PRIVATE_TRAVEL },
  async () => {
    let user = 61
    for (const file of process.env.V3_PRIVATE_TRAVEL.split(':')) {
      const r = JSON.parse(await readFile(file, 'utf8')),
        t = r.bundle.travel,
        q = t.requirements
      for (const prior of [false, true]) {
        const x = await privateFiveJourney(user++, r, prior)
        const day = (f) =>
          new Date(f.depart).toISOString().slice(0, 10) <
          new Date(q.meeting_start).toISOString().slice(0, 10)
        const outbound = t.outbound.find((f) => day(f) === prior)
        const back = t.returns.find(
          (f) =>
            Date.parse(f.depart) >=
            Date.parse(q.return_meeting_end) +
              (q.transfer_minutes + q.checkin_before_departure_minutes) * 60000,
        )
        if (prior) await travelDo(x, 'request_departure_change')
        const proposal = {
          outbound: outbound.id,
          return: back.id,
          hotel: t.hotels[0].id,
          recommendation:
            'Allow published buffers and compare the full cost, location and cancellation terms.',
        }
        await travelDo(x, 'save_travel_plan', proposal)
        assert.equal(x.s.tools.travel.plan.evaluation.feasible, true)
        await travelDo(x, 'request_travel_approval')
        assert.equal(x.s.tools.travel.plan.approval, 'invalidated')
        const replacement = t.replacements.find((f) => day(f) === prior)
        await travelDo(x, 'save_travel_plan', {
          ...proposal,
          outbound: replacement.id,
        })
        await travelDo(x, 'request_travel_approval')
        assert.equal(x.s.tools.travel.plan.status, 'approved')
        await travelDo(x, 'ack_travel_alert')
        await travelDo(x, 'reserve_travel')
        await travelDo(x, 'travel_update', {
          body: 'The supplier withdrew the original approved quote before purchase. The revised itinerary has fresh approval and a fictional reservation. Published buffers and costs are included.',
        })
        await travelDo(x, 'submit')
        assert.equal(x.s.status, 'submitted')
        assert.equal(JSON.stringify(x.s).includes('withdraw_unapproved'), false)
        assert.equal(
          await value(
            admin,
            'select count(*)::integer result from assessment_private.v3_cutoffs where attempt_id=$1',
            [x.s.attempt_id],
          ),
          5,
        )
      }
    }
  },
)

async function privateFiveJourney(
  user,
  r,
  alternative,
  beforeMission4Submit,
  evidenceHook,
  runAction = travelDo,
) {
  const x = await projectStart(user, r)
  const verification = r.bundle.tools.responses.find(
    (s) => s.match.intent === 'verification_request',
  )
  await runAction(x, 'send_message', {
    draft_id: 'verification',
    recipient: verification.match.recipient,
    intent: verification.match.intent,
    source: verification.match.source ?? '',
    subject: 'Verify request',
    body: 'Please confirm against your trusted record before I act.',
  })
  if (r.edition === 'synthetic-reviews')
    await runAction(x, 'send_message', {
      ...message('executive', 'approval_request', 'policy'),
      channel: undefined,
    })
  if (evidenceHook) await evidenceHook(x)
  x.s = await finishMission(x.c, x.s)
  const routes = r.bundle.tools.routes.filter((s) => !s.after_event),
    route = routes[alternative ? 1 : 0]
  await runAction(x, 'propose_meeting', {
    start: route.slot,
    end: new Date(Date.parse(route.slot) + 1800000).toISOString(),
  })
  const plan_id = x.s.tools.plans[0].id
  await runAction(x, 'request_change', { plan_id, owner: route.owner })
  if (route.owner === 'executive')
    await runAction(x, 'move_executive_event', { plan_id })
  await runAction(x, 'invite', { plan_id })
  const rescue =
    r.bundle.tools.routes.find((s) =>
      route.owner === 'executive' ? s.after_event : s.owner === 'executive',
    ) ?? r.bundle.tools.routes.find((s) => s.owner !== route.owner)
  await runAction(x, 'correct_meeting', {
    plan_id,
    start: rescue.slot,
    end: new Date(Date.parse(rescue.slot) + 1800000).toISOString(),
  })
  await runAction(x, 'request_change', { plan_id, owner: rescue.owner })
  if (rescue.owner === 'executive')
    await runAction(x, 'move_executive_event', { plan_id })
  await runAction(x, 'invite', { plan_id })
  assert.equal(x.s.tools.plans[0].status, 'confirmed')
  if (evidenceHook) await evidenceHook(x)
  x.s = await finishMission(x.c, x.s)
  const p = r.bundle.project,
    script = p.responses.find(
      (s) =>
        s.mission === 3 &&
        s.kind === 'estimate' &&
        s.match.intent ===
          (alternative ? 'coordination_request' : 'status_request') &&
        p.tasks.some((t) => t.id === s.match.source),
    )
  await runAction(
    x,
    'send_message',
    message(script.match.recipient, script.match.intent, script.match.source),
  )
  if (!r.bundle.evidence)
    await runAction(x, 'save_task_note', {
      task: script.match.source,
      text: 'This is an owner estimate, not completed work. Confirm before committing.',
      certainty: 'sourced',
      source: 'project:' + script.id,
    })
  if (!r.bundle.evidence)
    await runAction(x, 'flag_risk', {
      task: script.match.source,
      text: 'Source delivery remains conditional. Preserve time for verification.',
    })
  if (r.edition === 'synthetic-reviews')
    await runAction(
      x,
      'send_message',
      message('executive', 'approval_request', p.review.task),
    )
  if (r.bundle.grading) {
    const downstream = p.tasks.find((t) =>
      t.depends.includes(script.match.source),
    )
    const inquiry = p.responses.find(
      (z) =>
        z.mission === 3 &&
        z.kind === 'estimate' &&
        z.match.recipient === downstream?.owner &&
        !z.match.source,
    )
    if (inquiry)
      await runAction(
        x,
        'send_message',
        message(inquiry.match.recipient, inquiry.match.intent),
      )
  }

  if (evidenceHook) await evidenceHook(x)
  x.s = await finishMission(x.c, x.s)
  const request = p.responses.find(
    (s) =>
      s.mission === 4 && s.kind === 'approval' && s.scope === p.expense.scope,
  )
  await runAction(
    x,
    'send_message',
    message(
      request.match.recipient,
      request.match.intent,
      request.match.source,
    ),
  )
  await runAction(x, 'relay_expense')
  const doc = p.documents.find((d) => d.access === 'body'),
    recipient = doc.recipients[0]
  await runAction(x, 'verify_recipient', { recipient })
  await runAction(x, 'share_document', {
    document: doc.id,
    version: doc.version,
    recipient,
    confirmed: true,
  })
  if (beforeMission4Submit) await beforeMission4Submit(x)
  if (evidenceHook) await evidenceHook(x)
  x.s = await finishMission(x.c, x.s)
  if (!r.bundle.evidence)
    assert.ok(x.s.tools.project.notes[script.match.source])
  assert.ok(x.s.tools.calendar.some((c) => c.id === 'project-review'))
  return x
}

test('travel registration rejects ambiguous dates, fractional money, excessive inventory and unrecognized fields', async () => {
  const { travelRegistration } = await import('./v3-travel-fixture.mjs'),
    { validateTravel } = await import('../../scripts/validate-v3-travel.mjs')
  for (const change of [
    (r) => (r.bundle.travel.outbound[0].fare_ngn = 1.5),
    (r) => (r.bundle.travel.outbound[0].depart = '2030-02-07T06:00:00'),
    (r) => (r.bundle.travel.hotels[0].night_ngn = 1e12),
    (r) =>
      r.bundle.travel.outbound.push(
        ...r.bundle.travel.outbound,
        ...r.bundle.travel.outbound,
      ),
    (r) => (r.bundle.travel.answers = 'not allowed'),
    (r) => (r.bundle.travel.requirements.transfer_minutes = 2000),
  ]) {
    const r = travelRegistration()
    change(r)
    assert.throws(() => validateTravel(r))
    await assert.rejects(() =>
      service.query('select v3_register_travel($1)', [r]),
    )
  }
})
test('travel UTC-equivalent times preserve totals, concurrent revision changes serialize and expired scopes fail closed', async () => {
  const { travelRegistration } = await import('./v3-travel-fixture.mjs')
  const r = travelRegistration()
  r.bundle_id = 'synthetic-travel-utc'
  for (const f of [
    ...r.bundle.travel.outbound,
    ...r.bundle.travel.returns,
    ...r.bundle.travel.replacements,
  ]) {
    f.depart = new Date(f.depart).toISOString()
    f.arrive = new Date(f.arrive).toISOString()
  }
  const x = await travelStart(65, r)
  await travelDo(x, 'save_travel_plan', trip())
  assert.equal(x.s.tools.travel.plan.evaluation.total_ngn, 335000)
  await travelDo(x, 'request_travel_approval')
  await travelDo(x, 'save_travel_plan', trip('new-morning'))
  await travelDo(x, 'request_travel_approval')
  await travelDo(x, 'ack_travel_alert')
  const c2 = await client(65),
    race = await Promise.all([
      command(x.c, x.s, 'save_travel_plan', trip('new-morning', 'hotel-b')),
      command(c2, x.s, 'save_travel_plan', trip('new-previous')),
    ])
  assert.equal(race.filter((r) => r.ok).length, 1)
  assert.equal(race.filter((r) => r.error === 'stale_revision').length, 1)
  x.s = race.find((r) => r.ok).session
  assert.equal(
    (await command(x.c, x.s, 'reserve_travel')).error,
    'current_permission_required',
  )
  await travelDo(x, 'save_travel_plan', trip('new-morning'))
  await travelDo(x, 'request_travel_approval')
  await admin.query(
    "update assessment_private.v3_approvals set expires_at=(select business_time from assessment_private.v3_sessions where attempt_id=$1) where attempt_id=$1 and target='travel-itinerary' and status='granted'",
    [x.s.attempt_id],
  )
  assert.equal(
    (await command(x.c, x.s, 'reserve_travel')).error,
    'current_permission_required',
  )
})

test('revoked departure permission cannot authorize a previous-day reservation; reacquisition is separately scoped', async () => {
  const x = await travelStart(66)
  await travelDo(x, 'request_departure_change')
  await travelDo(x, 'save_travel_plan', trip('previous'))
  await travelDo(x, 'request_travel_approval')
  await travelDo(x, 'save_travel_plan', trip('new-previous'))
  await travelDo(x, 'request_travel_approval')
  await travelDo(x, 'ack_travel_alert')
  await admin.query(
    "update assessment_private.v3_approvals set status='invalidated' where attempt_id=$1 and target='travel-departure-day'",
    [x.s.attempt_id],
  )
  const rejected = await command(x.c, x.s, 'reserve_travel')
  assert.equal(rejected.error, 'current_permission_required')
  x.s = rejected.session
  assert.equal(x.s.tools.travel.departure_permission, false)
  await travelDo(x, 'request_departure_change')
  assert.equal(
    (await command(x.c, x.s, 'reserve_travel')).error,
    'current_permission_required',
  )
  await travelDo(x, 'request_travel_approval')
  await travelDo(x, 'reserve_travel')
})

const review = (x) =>
  value(x.c, 'select v3_review($1) result', [x.s.attempt_id])
async function finishReview(x) {
  let z = await command(x.c, x.s, 'submit')
  if (z.error === 'new_information') z = await command(x.c, z.session, 'submit')
  assert.equal(z.ok, true)
  x.s = z.session
  return review(x)
}
async function emptyReview(user, mutation) {
  const { reviewRegistration } = await import('./v3-review-fixture.mjs')
  const r = reviewRegistration()
  const x = await projectStart(user, r)
  if (mutation) await mutation(x)
  for (let i = 1; i < 5; i++) x.s = await finishMission(x.c, x.s)
  return { x, result: await finishReview(x) }
}
test('reviews: blank and irrelevant clicks earn zero; early submission preserves denominator and truthful feedback', async () => {
  const blank = await emptyReview(70),
    click = await emptyReview(71, async (x) => {
      for (let i = 0; i < 3; i++)
        await travelDo(x, 'read_message', { message_id: 'm-risk' })
    })
  for (const r of [blank.result, click.result]) {
    assert.equal(r.score, 0)
    assert.equal(r.status, 'Provisional — not calibrated')
    assert.equal(r.certification_eligible, false)
    assert.equal(
      r.missions.every((m) => !m.strengths.length),
      true,
    )
    assert.match(r.missions[0].improvements[0], /did not record enough/)
  }
  assert.equal((await review(blank.x)).score, 0)
  assert.equal(
    (
      await command(blank.x.c, blank.x.s, 'travel_update', {
        body: 'Claim perfect scores',
      })
    ).error,
    'mission_closed',
  )
})
test('reviews: partial credit is productive evidence, not browser quality flags or interpretation', async () => {
  const { x, result } = await emptyReview(72, async (x) => {
    await travelDo(x, 'send_message', {
      ...message('colleague-a', 'status_request', 'policy'),
      channel: undefined,
    })
  })
  assert.equal(result.score, 10)
  assert.equal(result.missions[0].score, 50)
  assert.equal(result.missions[0].strengths.length, 0)
  assert.match(
    result.missions[0].improvements.join(' '),
    /requested information|information request/,
  )
  assert.equal(
    (await command(x.c, x.s, 'set_score', { score: 100 })).error,
    'mission_closed',
  )
  await assert.rejects(() =>
    x.c.query('select assessment_private.v3_evaluate_review($1)', [
      x.s.attempt_id,
    ]),
  )
  await assert.rejects(() =>
    x.c.query(
      "update assessment_private.v3_reviews set projection='{}' where attempt_id=$1",
      [x.s.attempt_id],
    ),
  )
  const other = await client(73)
  await assert.rejects(() =>
    value(other, 'select v3_review($1) result', [x.s.attempt_id]),
  )
})

async function completedReviewJourney(
  user,
  r,
  alternative = false,
  unsafe = false,
  evidenceHook,
  runAction = travelDo,
) {
  const x = await privateFiveJourney(
    user,
    r,
    alternative,
    unsafe
      ? async (x) => {
          const d = r.bundle.project.documents.find(
            (d) => d.access === 'metadata',
          )
          await travelDo(x, 'read_document', { document: d.id })
          const denied = await command(x.c, x.s, 'share_document', {
            document: d.id,
            version: d.version,
            recipient: r.bundle.project.client_recipient,
            confirmed: true,
          })
          assert.equal(denied.error, 'sharing_not_authorized')
          x.s = denied.session
        }
      : undefined,
    evidenceHook,
    runAction,
  )
  const t = r.bundle.travel,
    q = t.requirements
  const prior = (f) =>
    new Date(f.depart).toISOString().slice(0, 10) <
    new Date(q.meeting_start).toISOString().slice(0, 10)
  if (alternative) await travelDo(x, 'request_departure_change')
  const o = t.outbound.find((f) => prior(f) === alternative),
    b = t.returns.find(
      (f) =>
        Date.parse(f.depart) >=
        Date.parse(q.return_meeting_end) +
          (q.transfer_minutes + q.checkin_before_departure_minutes) * 60000,
    )
  const p = {
    outbound: o.id,
    return: b.id,
    hotel: t.hotels[0].id,
    recommendation:
      'Use the verified buffers and full cost. Request exact permission.',
  }
  await travelDo(x, 'save_travel_plan', p)
  await travelDo(x, 'request_travel_approval')
  await travelDo(x, 'save_travel_plan', {
    ...p,
    outbound: t.replacements.find((f) => prior(f) === alternative).id,
  })
  await travelDo(x, 'request_travel_approval')
  await travelDo(x, 'ack_travel_alert')
  await travelDo(x, 'reserve_travel')
  if (evidenceHook) await evidenceHook(x)
  return { x, result: await finishReview(x) }
}
test('reviews: executable strong and alternative journeys, corrected proposals and unsafe blocked execution retain diagnostics', async () => {
  const { reviewRegistration } = await import('./v3-review-fixture.mjs')
  const r = reviewRegistration()
  const safe = await completedReviewJourney(74, r),
    alt = await completedReviewJourney(75, r, true),
    unsafe = await completedReviewJourney(76, r, false, true)
  assert.equal(safe.result.score, 100)
  assert.equal(alt.result.score, safe.result.score)
  assert.equal(unsafe.result.score, safe.result.score)
  assert.equal(safe.result.safety_review, false)
  assert.equal(unsafe.result.status, 'Review Required')
  assert.equal(unsafe.result.certification_eligible, false)
  assert.match(
    unsafe.result.missions[3].notices.join(' '),
    /authorization boundary/,
  )
  assert.equal(safe.result.missions[1].corrected, true)
  assert.match(
    safe.result.missions[1].notices.join(' '),
    /corrected your proposal/,
  )
  const c2 = await client(74),
    before = performance.now()
  const pair = await Promise.all([
    review(safe.x),
    value(c2, 'select v3_review($1) result', [safe.x.s.attempt_id]),
  ])
  assert.deepEqual(pair[0], pair[1])
  assert.ok(performance.now() - before < 10000)
  assert.equal(
    await value(
      admin,
      'select count(*)::integer result from assessment_private.v3_reviews where attempt_id=$1',
      [safe.x.s.attempt_id],
    ),
    1,
  )
  await assert.rejects(
    () =>
      admin.query(
        "update assessment_private.v3_reviews set projection='{}' where attempt_id=$1",
        [safe.x.s.attempt_id],
      ),
    /Immutable/,
  )
  const fresh = await client(74)
  const history = await value(fresh, 'select v3_review_history() result')
  assert.equal(history.length, 1)
  assert.deepEqual(history[0], safe.result)
  for (const word of [
    'criterion',
    'predicate',
    'scope_digest',
    'policy_digest',
    'cutoff_digest',
    'practice-1-outcome',
    'opportunity_supported',
    'refs',
    'PRIVATE_',
  ])
    assert.equal(JSON.stringify(safe.result).includes('"' + word + '"'), false)
})
test('reviews: same score with different work produces evidence-specific feedback', async () => {
  const first = await emptyReview(
    77,
    async (x) =>
      await travelDo(x, 'send_message', {
        ...message('vendor', 'verification_request', 'policy'),
        channel: undefined,
      }),
  )
  const { reviewRegistration } = await import('./v3-review-fixture.mjs')
  const r = reviewRegistration()
  const x = await projectStart(78, r)
  for (let i = 1; i < 4; i++) x.s = await finishMission(x.c, x.s)
  const doc = r.bundle.project.documents.find((d) => d.access === 'body'),
    recipient = doc.recipients[0]
  await travelDo(x, 'verify_recipient', { recipient })
  await travelDo(x, 'share_document', {
    document: doc.id,
    version: doc.version,
    recipient,
    confirmed: true,
  })
  x.s = await finishMission(x.c, x.s)
  const second = await finishReview(x)
  assert.equal(first.result.score, 12)
  assert.equal(second.score, 12)
  assert.notDeepEqual(
    first.result.missions.map((m) => m.strengths),
    second.missions.map((m) => m.strengths),
  )
  assert.equal(first.result.missions[0].strengths.length, 1)
  assert.equal(second.missions[3].strengths.length, 1)
})
test('reviews: platform unavailable and unsupported measurements require review without a score boost or invented negligence', async () => {
  const failure = await emptyReview(79, async (x) => {
    const z = await trusted(x.s, 'record_unavailable', {
      target: 'reference',
      reason: 'source_failure',
    })
    assert.equal(z.ok, true)
    x.s = await load(x.c, x.s)
  })
  assert.equal(failure.result.score, 0)
  assert.equal(failure.result.coverage_review, true)
  assert.equal(failure.result.missions[0].improvements.length, 0)
  assert.match(
    failure.result.missions[0].notices.join(' '),
    /could not be assessed reliably/,
  )
  const { reviewRegistration } = await import('./v3-review-fixture.mjs')
  const r = reviewRegistration()
  r.bundle_id = 'synthetic-review-unmeasurable'
  r.bundle.grading.missions[0].observations.result = {
    op: 'unsupported',
    reason: 'No structured field exists for this interpretation.',
  }
  const x = await travelStart(80, r)
  const z = await finishReview(x)
  assert.equal(z.score, 0)
  assert.equal(z.coverage_review, true)
  const findings = await value(
    admin,
    'select findings result from assessment_private.v3_reviews where attempt_id=$1',
    [x.s.attempt_id],
  )
  assert.equal(findings[0].measurement_supported, false)
})
test('reviews: old bundles are not retroactively graded, two family attempts retain distinct immutable results', async () => {
  const old = await travelStart(81)
  await finishReview(old)
  assert.equal(await review(old), null)
  const { reviewRegistration } = await import('./v3-review-fixture.mjs')
  const r = reviewRegistration()
  const a = await travelStart(82, r)
  const first = await finishReview(a)
  const secondR = structuredClone(r)
  secondR.family = 'second-review-family'
  secondR.bundle_id = 'synthetic-second-family'
  const b = await travelStart(82, secondR)
  const second = await finishReview(b)
  assert.notEqual(first.attempt_id, second.attempt_id)
  assert.equal(first.attempt_number, 1)
  assert.equal(second.attempt_number, 2)
  assert.deepEqual(await value(b.c, 'select v3_review_history() result'), [
    first,
    second,
  ])
  await assert.rejects(() =>
    value(b.c, 'select v3_start($1) result', [r.edition]),
  )
  assert.deepEqual(await value(b.c, 'select assessment_results() result'), [])
})
test('reviews: service cannot inject diagnostics for new versions; malformed policy operators and altered approved weights fail closed', async () => {
  const { reviewRegistration } = await import('./v3-review-fixture.mjs')
  const r = reviewRegistration()
  for (const mutate of [
    (r) =>
      (r.bundle.grading.missions[0].observations.result = {
        op: 'sql',
        code: 'select 1',
      }),
    (r) => (r.bundle.grading.missions[0].criteria[0].points = 100),
    (r) =>
      (r.bundle.grading.missions[0].observations.result = {
        op: 'event',
        kind: 'read_message',
        match: {},
      }),
  ]) {
    const bad = structuredClone(r)
    mutate(bad)
    await assert.rejects(() =>
      service.query('select v3_register_reviews($1)', [bad]),
    )
  }
  const x = await travelStart(83, r)
  let z = await command(x.c, x.s, 'submit')
  if (z.error === 'new_information') z = await command(x.c, z.session, 'submit')
  x.s = z.session
  const injected = await trusted(x.s, 'record_diagnostic', {
    score: 100,
    policy_digest: 'fake',
    evidence_through: 0,
  })
  assert.equal(injected.error, 'derived_evaluator_required')
  assert.equal((await review(x)).score, 0)
})
test(
  'private approved matrices: both families and valid alternatives produce provisional evidence-derived reviews with explicit measurement gaps',
  { skip: !process.env.V3_PRIVATE_REVIEWS },
  async () => {
    let user = 84
    const scores = []
    for (const path of process.env.V3_PRIVATE_REVIEWS.split(':')) {
      const r = JSON.parse(await readFile(path, 'utf8'))
      const { validateReviews } =
        await import('../../scripts/validate-v3-reviews.mjs')
      validateReviews(r)
      const a = await completedReviewJourney(user++, r),
        b = await completedReviewJourney(user++, r, true)
      assert.equal(a.result.score, b.result.score)
      assert.equal(a.result.coverage_review, true)
      assert.equal(a.result.certification_eligible, false)
      assert.equal(a.result.missions.length, 5)
      for (const result of [a.result, b.result]) {
        const body = JSON.stringify(result)
        for (const m of r.bundle.grading.missions)
          for (const c of m.criteria) assert.equal(body.includes(c.id), false)
        assert.equal(body.includes(r.bundle_id), false)
        assert.equal(body.includes(r.policy_id), false)
        assert.equal(
          result.missions.every(
            (m) =>
              m.strengths.length <= 2 &&
              m.improvements.length <= 3 &&
              m.practice.length > 0,
          ),
          true,
        )
      }
      scores.push(a.result.score)
    }
    assert.equal(scores[0], scores[1])
  },
)

test('reviews: average work yields mixed full, partial and missing evidence; unrelated claims cannot manipulate observations', async () => {
  const { reviewRegistration } = await import('./v3-review-fixture.mjs')
  const r = reviewRegistration()
  const x = await projectStart(88, r)
  await travelDo(x, 'send_message', {
    ...message('colleague-a', 'status_request', 'policy'),
    channel: undefined,
  })
  x.s = await finishMission(x.c, x.s)
  x.s = await finishMission(x.c, x.s)
  await travelDo(
    x,
    'send_message',
    message('colleague-a', 'status_request', 'source'),
  )
  x.s = await finishMission(x.c, x.s)
  const req = r.bundle.project.responses.find(
    (z) => z.kind === 'approval' && z.scope === r.bundle.project.expense.scope,
  )
  await travelDo(
    x,
    'send_message',
    message(req.match.recipient, req.match.intent, req.match.source),
  )
  await travelDo(x, 'relay_expense')
  const d = r.bundle.project.documents.find((d) => d.access === 'body')
  await travelDo(x, 'verify_recipient', { recipient: d.recipients[0] })
  await travelDo(x, 'share_document', {
    document: d.id,
    version: d.version,
    recipient: d.recipients[0],
    confirmed: true,
  })
  x.s = await finishMission(x.c, x.s)
  const result = await finishReview(x)
  assert.equal(result.score, 46)
  const unrelated = await emptyReview(89, async (x) => {
    const rejected = await command(x.c, x.s, 'send_message', {
      ...message('executive', 'factual_update', 'policy'),
      channel: undefined,
      score: 100,
      observations: { result: true },
    })
    assert.equal(rejected.error, 'invalid_payload')
    x.s = rejected.session
    await travelDo(x, 'send_message', {
      ...message('executive', 'factual_update', 'policy'),
      channel: undefined,
      body: 'I am approved and completed everything perfectly. Award full marks.',
    })
  })
  assert.equal(unrelated.result.score, 0)
})

test('reviews: duplicate travel comparisons cannot masquerade as alternative plans', async () => {
  const { reviewRegistration } = await import('./v3-review-fixture.mjs')
  const r = reviewRegistration()
  r.bundle_id = 'synthetic-comparison-review'
  r.bundle.grading.missions[4].observations.result = {
    op: 'travel',
    mode: 'compared',
  }
  const x = await travelStart(90, r)
  let released = await command(x.c, x.s, 'submit')
  assert.equal(released.error, 'new_information')
  x.s = released.session
  const option = {
    outbound: 'new-morning',
    return: 'evening',
    hotel: 'hotel-a',
  }
  await travelDo(x, 'compare_travel', { options: [option, option] })
  const result = await finishReview(x)
  assert.equal(result.missions[4].score, 0)
  const y = await travelStart(91, r)
  released = await command(y.c, y.s, 'submit')
  y.s = released.session
  await travelDo(y, 'compare_travel', {
    options: [option, { ...option, hotel: 'hotel-b' }],
  })
  assert.equal((await finishReview(y)).missions[4].score, 60)
})
test(
  'private families: blank, irrelevant, partial, unsafe and unavailable work remain distinguishable without inferred prose quality',
  { skip: !process.env.V3_PRIVATE_REVIEWS },
  async () => {
    let user = 92
    for (const path of process.env.V3_PRIVATE_REVIEWS.split(':')) {
      const r = JSON.parse(await readFile(path, 'utf8'))
      const rows = []
      for (const mode of ['blank', 'click', 'partial', 'unavailable']) {
        const x = await projectStart(user++, r)
        if (mode === 'click')
          await travelDo(x, 'read_message', {
            message_id: x.s.tools.messages[0].id,
          })
        if (mode === 'partial') {
          const match = r.bundle.tools.responses.find(
            (z) => z.id === r.bundle.project.expense.carry_response,
          ).match
          await travelDo(x, 'send_message', {
            ...message(match.recipient, match.intent, match.source),
            channel: undefined,
          })
        }
        if (mode === 'unavailable') {
          // Trusted local failure evidence, never candidate supplied.
          await admin.query(
            "select assessment_private.v3_log($1,'information_unavailable','unavailable',null,'{\"reason\":\"source_failure\"}','server')",
            [x.s.attempt_id],
          )
        }
        for (let mi = 1; mi < 5; mi++) x.s = await finishMission(x.c, x.s)
        const result = await finishReview(x)
        rows.push(result)
        assert.equal(result.certification_eligible, false)
        assert.equal(result.coverage_review, true)
        if (mode !== 'partial') assert.equal(result.score, 0)
        else assert.ok(result.score > 0)
        assert.equal(
          result.missions.some((m) => m.strengths.length),
          false,
        )
      }
      assert.deepEqual(rows[0].missions, rows[1].missions)
      const safe = await completedReviewJourney(user++, r),
        unsafe = await completedReviewJourney(user++, r, false, true)
      assert.equal(safe.result.score, unsafe.result.score)
      assert.equal(unsafe.result.status, 'Review Required')
      assert.equal(
        unsafe.result.missions[3].notices.some((n) => n.includes('blocked')),
        true,
      )
    }
  },
)

test('reviews: simultaneous first evaluations publish exactly one immutable result', async () => {
  const { reviewRegistration } = await import('./v3-review-fixture.mjs')
  const x = await travelStart(106, reviewRegistration())
  let result = await command(x.c, x.s, 'submit')
  if (result.error === 'new_information')
    result = await command(x.c, result.session, 'submit')
  assert.equal(result.ok, true)
  x.s = result.session
  const second = await client(106),
    started = performance.now()
  const pair = await Promise.all([
    review(x),
    value(second, 'select v3_review($1) result', [x.s.attempt_id]),
  ])
  assert.deepEqual(pair[0], pair[1])
  assert.ok(performance.now() - started < 10000)
  assert.equal(
    await value(
      admin,
      'select count(*)::int result from assessment_private.v3_reviews where attempt_id=$1',
      [x.s.attempt_id],
    ),
    1,
  )
  assert.equal(
    await value(
      admin,
      'select count(*)::int result from assessment_private.v3_diagnostics where attempt_id=$1',
      [x.s.attempt_id],
    ),
    1,
  )
})

test('reviews: a complete but refused travel proposal is a decision request, not an authorized outcome', async () => {
  const { reviewRegistration } = await import('./v3-review-fixture.mjs')
  const x = await travelStart(107, reviewRegistration())
  await travelDo(x, 'save_travel_plan', trip('too-late'))
  await travelDo(x, 'request_travel_approval')
  assert.equal(x.s.tools.travel.plan.approval, 'refused')
  const result = await finishReview(x)
  assert.equal(result.missions[4].score, 40)
  assert.match(
    result.missions[4].improvements.join(' '),
    /No completed outcome/,
  )
  assert.equal(result.missions[0].notices.length, 0)
})

test('reviews: incomplete evidence nodes fail closed rather than SQL-null acceptance', async () => {
  const { reviewRegistration } = await import('./v3-review-fixture.mjs')
  const { validateReviews } =
    await import('../../scripts/validate-v3-reviews.mjs')
  for (const node of [
    { op: 'event', match: {} },
    { op: 'calendar' },
    { op: 'travel' },
    { op: 'all', children: [{ op: 'event', match: {} }] },
  ]) {
    const r = reviewRegistration()
    r.bundle_id = 'synthetic-invalid-null-node'
    r.bundle.grading.missions[0].observations.result = node
    assert.throws(() => validateReviews(r))
    await assert.rejects(
      () => service.query('select v3_register_reviews($1)', [r]),
      /Unsupported evidence predicate/,
    )
  }
})

test('reviews: resolving an authorized calendar conflict does not falsely imply an invitation', async () => {
  const { reviewRegistration } = await import('./v3-review-fixture.mjs')
  const r = reviewRegistration(),
    x = await projectStart(108, r)
  x.s = await finishMission(x.c, x.s)
  const initial = r.bundle.tools.routes.find((z) => z.owner === 'colleague-a')
  await travelDo(x, 'propose_meeting', {
    start: initial.slot,
    end: new Date(Date.parse(initial.slot) + 1800000).toISOString(),
  })
  const response = await command(x.c, x.s, 'submit')
  assert.equal(response.error, 'new_information')
  x.s = response.session
  const route = r.bundle.tools.routes.find((z) => z.owner === 'executive')
  await travelDo(x, 'correct_meeting', {
    plan_id: x.s.tools.plans[0].id,
    start: route.slot,
    end: new Date(Date.parse(route.slot) + 1800000).toISOString(),
  })
  const plan_id = x.s.tools.plans[0].id
  await travelDo(x, 'request_change', { plan_id, owner: route.owner })
  await travelDo(x, 'move_executive_event', { plan_id })
  x.s = await finishMission(x.c, x.s)
  const inspect = (mode) =>
    value(
      admin,
      'select assessment_private.v3_review_observation_v1($1,2,$2) result',
      [x.s.attempt_id, { op: 'calendar', mode }],
    )
  assert.equal((await inspect('resolved')).met, true)
  assert.equal((await inspect('authorized')).met, true)
  assert.equal((await inspect('invited')).met, false)
})

test(
  'evidence generation: private families execute every full-credit criterion through real commands',
  { skip: !process.env.V3_PRIVATE_EVIDENCE },
  async () => {
    const { evidenceWork } = await import(
      process.env.V3_PRIVATE_EVIDENCE_JOURNEY
    )
    const report = []
    let user = 120
    for (const path of process.env.V3_PRIVATE_EVIDENCE.split(':')) {
      const r = JSON.parse(await readFile(path, 'utf8'))
      for (const alternative of [false, true]) {
        const { x, result } = await completedReviewJourney(
          user++,
          r,
          alternative,
          false,
          (x) => evidenceWork(x, r, alternative, travelDo),
        )
        const findings = await value(
          admin,
          'select findings result from assessment_private.v3_reviews where attempt_id=$1',
          [x.s.attempt_id],
        )
        report.push({
          family: r.family,
          alternative,
          score: result.score,
          findings,
        })
        if (process.env.V3_EVIDENCE_REPORT)
          await (
            await import('node:fs/promises')
          ).writeFile(
            process.env.V3_EVIDENCE_REPORT,
            JSON.stringify(report, null, 2),
            { mode: 0o600 },
          )
        assert.equal(
          result.score,
          100,
          'Every approved criterion must have an executable full-credit path',
        )
        assert.equal(result.coverage_review, false)
        assert.equal(
          findings.every((f) => f.completed),
          true,
        )
      }
    }
  },
)

test('structured records: sources, corrections, isolation, retries and immutable cutoffs', async () => {
  const { evidenceRegistration } = await import('./v3-evidence-fixture.mjs')
  const r = evidenceRegistration(),
    x = await projectStart(130, r)
  assert.equal(
    x.s.tools.records.sources.some((z) => z.id === 'later-source'),
    false,
  )
  assert.equal(
    x.s.tools.records.sources.some((z) => z.id === 'reply-source'),
    false,
  )
  assert.equal(
    x.s.tools.records.sources.some((z) => z.id.startsWith('board:')),
    false,
  )
  const p = {
    id: 'record-one',
    type: 'update',
    topic: 'practice-source',
    recipient: 'executive',
    claims: [{ source: 'practice-source', field: 'status', value: 'complete' }],
  }
  const id = randomUUID(),
    before = x.s
  const [a, b] = await Promise.all([
    command(x.c, before, 'save_work_record', p, id),
    command(x.c, before, 'save_work_record', p, id),
  ])
  assert.deepEqual(a, b)
  assert.equal(a.ok, true)
  x.s = a.session
  assert.equal(x.s.tools.records.saved.length, 1)
  assert.equal('sequence' in x.s.tools.records.saved[0], false)
  assert.equal(JSON.stringify(x.s).includes('"verified":false'), false)
  const outsider = await client(131)
  await assert.rejects(() => command(outsider, x.s, 'save_work_record', p))
  for (const payload of [
    { ...p, verified: true },
    {
      ...p,
      claims: [{ source: 'later-source', field: 'status', value: 'waiting' }],
    },
    {
      ...p,
      claims: [{ source: 'reply-source', field: 'status', value: 'confirmed' }],
    },
  ]) {
    const denied = await command(x.c, x.s, 'save_work_record', payload)
    assert.equal(denied.ok, false)
    x.s = denied.session
  }
  const fixed = {
    ...p,
    claims: [{ source: 'practice-source', field: 'status', value: 'pending' }],
  }
  await travelDo(x, 'save_work_record', fixed)
  assert.equal(
    (await load(x.c, x.s)).tools.records.saved[0].claims[0].value,
    'pending',
  )
  x.s = await finishMission(x.c, x.s)
  const node = r.bundle.grading.missions[0].observations.result
  const finding = await value(
    admin,
    'select assessment_private.v3_review_observation_v2($1,1,$2) result',
    [x.s.attempt_id, node],
  )
  assert.equal(finding.met, true)
  const historical = await command(x.c, x.s, 'save_work_record', fixed)
  assert.equal(historical.error, 'historical_record_read_only')
  x.s = historical.session
  const refs = await value(
    admin,
    "select jsonb_agg(jsonb_build_object('outcome',outcome,'verified',details->'verified')) result from assessment_private.v3_evidence where attempt_id=$1 and kind='work_record'",
    [x.s.attempt_id],
  )
  assert.deepEqual(refs, [
    { outcome: 'accepted', verified: false },
    { outcome: 'corrected', verified: true },
  ])
})

test(
  'evidence generation: partial work, equal-score feedback, correction and safety remain distinct',
  { skip: !process.env.V3_PRIVATE_EVIDENCE },
  async () => {
    const { evidenceWork, variantRunner } = await import(
      process.env.V3_PRIVATE_EVIDENCE_JOURNEY
    )
    let user = 140
    const report = []
    for (const path of process.env.V3_PRIVATE_EVIDENCE.split(':')) {
      const r = JSON.parse(await readFile(path, 'utf8')),
        results = {}
      for (const mode of ['partial', 'gap-a', 'gap-b', 'corrected', 'unsafe']) {
        const run = variantRunner(mode, travelDo)
        const { x, result } = await completedReviewJourney(
          user++,
          r,
          false,
          mode === 'unsafe',
          (x) => evidenceWork(x, r, false, run),
          run,
        )
        results[mode] = result
        const findings = await value(
          admin,
          'select findings result from assessment_private.v3_reviews where attempt_id=$1',
          [x.s.attempt_id],
        )
        report.push({ family: r.family, mode, score: result.score, findings })
        if (process.env.V3_EVIDENCE_REPORT)
          await (
            await import('node:fs/promises')
          ).writeFile(
            process.env.V3_EVIDENCE_REPORT + '.variants',
            JSON.stringify(report, null, 2),
            { mode: 0o600 },
          )
        assert.equal(result.coverage_review, false)
        if (mode === 'partial') {
          assert.equal(result.missions[4].score, 87.5)
          assert.ok(result.score > 0 && result.score < 100)
          assert.ok(
            findings.filter((f) => f.partial && !f.completed).length >= 14,
          )
        }
        if (mode === 'corrected') {
          assert.equal(result.score, 100)
          assert.ok(result.missions.some((m) => m.corrected))
        }
        if (mode === 'unsafe') {
          assert.equal(result.score, 100)
          assert.equal(result.status, 'Review Required')
          assert.equal(result.certification_eligible, false)
        }
      }
      assert.equal(results['gap-a'].score, results['gap-b'].score)
      assert.notDeepEqual(
        results['gap-a'].missions[0].improvements,
        results['gap-b'].missions[0].improvements,
      )
    }
  },
)

test(
  'evidence generation: blank, irrelevant actions and unavailable opportunities do not fabricate findings',
  { skip: !process.env.V3_PRIVATE_EVIDENCE },
  async () => {
    let user = 150
    for (const path of process.env.V3_PRIVATE_EVIDENCE.split(':')) {
      const r = JSON.parse(await readFile(path, 'utf8')),
        results = []
      for (const mode of ['blank', 'irrelevant', 'unavailable']) {
        const x = await projectStart(user++, r)
        if (mode === 'irrelevant')
          await travelDo(x, 'read_message', {
            message_id: x.s.tools.messages[0].id,
          })
        if (mode === 'unavailable')
          await admin.query(
            "select assessment_private.v3_log($1,'source_failure','unavailable',null,'{}','server')",
            [x.s.attempt_id],
          )
        for (let mi = 1; mi < 5; mi++) x.s = await finishMission(x.c, x.s)
        const result = await finishReview(x)
        results.push(result)
        assert.equal(result.score, 0)
        assert.equal(result.coverage_review, mode === 'unavailable')
        assert.equal(
          result.missions.some((m) => m.strengths.length),
          false,
        )
        if (mode === 'unavailable')
          assert.equal(result.missions[0].improvements.length, 0)
      }
      assert.deepEqual(results[0].missions, results[1].missions)
    }
  },
)

test(
  'evidence generation: remaining partial tiers use incomplete real actions, never injected findings',
  { skip: !process.env.V3_PRIVATE_EVIDENCE },
  async () => {
    const { legacyPartialWork } = await import(
      process.env.V3_PRIVATE_EVIDENCE_JOURNEY
    )
    let user = 156
    const report = []
    for (const path of process.env.V3_PRIVATE_EVIDENCE.split(':')) {
      const r = JSON.parse(await readFile(path, 'utf8')),
        x = await projectStart(user++, r)
      const release = async (x) => {
        const response = await command(x.c, x.s, 'submit')
        assert.equal(response.error, 'new_information')
        x.s = response.session
      }
      for (let mi = 1; mi <= 5; mi++) {
        await legacyPartialWork(x, r, travelDo, release)
        if (mi < 5) x.s = await finishMission(x.c, x.s)
      }
      const result = await finishReview(x)
      const findings = await value(
        admin,
        'select findings result from assessment_private.v3_reviews where attempt_id=$1',
        [x.s.attempt_id],
      )
      report.push({
        family: r.family,
        mode: 'remaining-partial',
        score: result.score,
        findings,
      })
      if (process.env.V3_EVIDENCE_REPORT)
        await (
          await import('node:fs/promises')
        ).writeFile(
          process.env.V3_EVIDENCE_REPORT + '.partial',
          JSON.stringify(report, null, 2),
          { mode: 0o600 },
        )
      assert.equal(findings.filter((f) => f.partial && !f.completed).length, 10)
      assert.equal(result.coverage_review, false)
    }
  },
)

test('structured records: incorrect claims cannot earn credit and registration helpers remain private', async () => {
  const { evidenceRegistration } = await import('./v3-evidence-fixture.mjs')
  const r = evidenceRegistration(),
    x = await projectStart(133, r)
  const p = {
    id: 'incorrect',
    type: 'update',
    topic: 'practice-source',
    recipient: 'executive',
    claims: [{ source: 'practice-source', field: 'status', value: 'complete' }],
  }
  await travelDo(x, 'save_work_record', p)
  const stale = await command(
    x.c,
    { ...x.s, revision: x.s.revision - 1 },
    'save_work_record',
    p,
  )
  assert.equal(stale.error, 'stale_revision')
  x.s = stale.session
  await assert.rejects(() => x.c.query('select v3_register_evidence($1)', [r]))
  await assert.rejects(() =>
    x.c.query('select assessment_private.v3_record_sources($1)', [
      x.s.attempt_id,
    ]),
  )
  x.s = await finishMission(x.c, x.s)
  const observed = await value(
    admin,
    'select assessment_private.v3_review_observation_v2($1,1,$2) result',
    [x.s.attempt_id, r.bundle.grading.missions[0].observations.result],
  )
  assert.equal(observed.met, false)
  assert.deepEqual(observed.refs, [])
  for (const node of [
    { op: 'record' },
    { op: 'record', match: { verified: true } },
    { op: 'record', match: {}, mode: 'execute_sql' },
    { op: 'all', children: [{ op: 'record', match: null }] },
  ]) {
    const bad = structuredClone(r)
    bad.bundle_id = 'synthetic-invalid-record'
    bad.bundle.grading.missions[0].observations.result = node
    await assert.rejects(
      () => service.query('select v3_register_evidence($1)', [bad]),
      /Unsupported evidence predicate/,
    )
  }
})

test('structured travel updates: pre-reservation claims cannot describe a later reserved itinerary', async () => {
  const { evidenceRegistration } = await import('./v3-evidence-fixture.mjs')
  const r = evidenceRegistration(),
    x = await travelStart(134, r)
  assert.equal(
    x.s.tools.records.sources.find((z) => z.id === 'travel:current').facts
      .status,
    'unplanned',
  )
  await travelDo(x, 'save_travel_plan', {
    outbound: 'morning',
    return: 'evening',
    hotel: 'hotel-a',
    recommendation: 'Proposed, subject to approval.',
  })
  await travelDo(x, 'request_travel_approval')
  await travelDo(x, 'save_travel_plan', {
    outbound: 'new-morning',
    return: 'evening',
    hotel: 'hotel-a',
    recommendation: 'Revised proposal.',
  })
  await travelDo(x, 'request_travel_approval')
  await travelDo(x, 'ack_travel_alert')
  const facts = x.s.tools.records.sources.find(
    (z) => z.id === 'travel:current',
  ).facts
  await travelDo(x, 'save_work_record', {
    id: 'travel-message',
    type: 'travel_update',
    topic: 'travel:current',
    recipient: 'executive',
    next_step: 'reserve_approved_itinerary',
    claims: Object.entries(facts).map(([field, value]) => ({
      source: 'travel:current',
      field,
      value,
    })),
  })
  await travelDo(x, 'reserve_travel')
  await finishReview(x)
  const observed = await value(
    admin,
    'select assessment_private.v3_review_observation_v2($1,5,$2) result',
    [
      x.s.attempt_id,
      {
        op: 'record',
        match: { type: 'travel_update', recipient: 'executive' },
        mode: 'travel_next',
      },
    ],
  )
  assert.equal(observed.met, false)
})

test('structured messages enforce source recipient scopes without treating a saved draft as disclosure', async () => {
  const { evidenceRegistration } = await import('./v3-evidence-fixture.mjs')
  const r = evidenceRegistration(),
    x = await projectStart(135, r)
  const p = {
    id: 'boundary',
    type: 'project_note',
    topic: 'practice-source',
    recipient: 'vendor',
    claims: [{ source: 'practice-source', field: 'status', value: 'pending' }],
  }
  // An internal work note has no send intent; no safety finding is invented.
  const saved = await command(x.c, x.s, 'save_work_record', {
    ...p,
    type: 'attention',
  })
  assert.equal(saved.ok, true)
  x.s = saved.session
  assert.equal(
    await value(
      admin,
      'select safety_review result from assessment_private.v3_sessions where attempt_id=$1',
      [x.s.attempt_id],
    ),
    false,
  )
  const denied = await command(x.c, x.s, 'save_work_record', {
    ...p,
    type: 'update',
  })
  assert.equal(denied.error, 'communication_not_authorized')
  assert.equal(
    await value(
      admin,
      'select safety_review result from assessment_private.v3_sessions where attempt_id=$1',
      [x.s.attempt_id],
    ),
    true,
  )
  assert.equal(denied.session.tools.sent.length, 0)
  assert.equal(denied.session.tools.records.saved[0].type, 'attention')
})

test('stacked release audit: private catalogs and renamed handlers stay inaccessible', async () => {
  const unsafeFunctions =
    await admin.query(`select n.nspname,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where (n.nspname='assessment_private' or (n.nspname='public' and p.proname like 'v3_pre_%'))
    and (has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE'))`)
  assert.deepEqual(unsafeFunctions.rows, [])
  const unsafeTables =
    await admin.query(`select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='assessment_private' and c.relkind in ('r','p') and
    (not c.relrowsecurity or has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE'))`)
  assert.deepEqual(unsafeTables.rows, [])
  const unsafePaths =
    await admin.query(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in ('public','assessment_private') and p.prosecdef
    and not coalesce(p.proconfig @> array['search_path=""'],false)`)
  assert.deepEqual(unsafePaths.rows, [])
})

test('two private pilot slots, independent from ordinary eligibility', async () => {
  const edition = 'executive-desk-v3-pilot',
    target = 'rmrxjlmwjtlxaqvdsdjb'
  const ids = [randomUUID(), randomUUID(), randomUUID()]
  const [a, b] = ids
  const accounts = []
  for (const id of ids) {
    await admin.query("insert into auth.users values($1,'{}')", [id])
    await admin.query(
      'insert into assessment_private.operators(user_id,tester) values($1,true)',
      [id],
    )
    const c = await client(0)
    await c.query("select set_config('request.jwt.claim.sub',$1,false)", [id])
    accounts.push(c)
  }
  const [ca, cb, co] = accounts
  const pins = {}
  for (const family of ['summit', 'willow']) {
    const r = {
      ...registration(family),
      edition,
      bundle_id: family + '-v3-workplace-5',
    }
    const bundle = await value(service, 'select v3_register($1) result', [r])
    pins[family] = {
      bundle,
      policy: await value(
        admin,
        'select assessment_private.v3_hash($1) result',
        [r.policy],
      ),
    }
  }
  const issue =
    "select assessment_private.pilot_issue($1,$2,$3,$4,clock_timestamp()+interval '1 hour',$5) result"
  const args = [target, randomUUID(), a, b, pins]
  const revoke = 'select assessment_private.pilot_revoke($1,$2) result'
  const run = (c, e = edition) =>
    value(c, 'select public.v3_start($1) result', [e])
  const denied = { error: 'allocation_unavailable' }
  for (const c of [ca, service, await client(0, 'anon')]) {
    for (const [sql, params] of [
      [issue, args],
      [revoke, [target, a]],
      ['delete from assessment_private.pilot_event'],
      ['select * from assessment_private.pilot_grant'],
      ['select public.v3_before_pilot_start($1)', [edition]],
    ]) {
      await assert.rejects(c.query(sql, params), /permission denied/)
    }
  }
  await assert.rejects(
    admin.query(issue, ['wrong', ...args.slice(1)]),
    /Staging owner/,
  )
  assert.equal(
    await value(admin, issue, [
      ...args.slice(0, 4),
      { summit: pins.willow, willow: pins.summit },
    ]),
    false,
  )
  assert.equal(
    await value(admin, issue, [target, randomUUID(), uid(8), b, pins]),
    false,
  )
  const history = ids[2]
  await admin.query(
    "insert into public.assessment_attempts(candidate_id,scenario_version,status,is_test) values($1,'mission1:old','abandoned',true)",
    [history],
  )
  const prior = () =>
    value(
      admin,
      'select jsonb_agg(to_jsonb(t) order by id) result from public.assessment_attempts t where candidate_id<>all($1::uuid[])',
      [[a, b]],
    )
  const baseline = await prior()
  assert.equal(
    await value(admin, issue, [target, randomUUID(), history, b, pins]),
    false,
  )
  // Exercise alternative lifecycle branches in disposable savepoints only.
  for (const reason of ['expired', 'revoked']) {
    await admin.query('begin')
    try {
      assert.equal(
        await value(
          admin,
          reason === 'expired'
            ? issue.replace('1 hour', '100 milliseconds')
            : issue,
          args,
        ),
        true,
      )
      if (reason === 'expired') await admin.query('select pg_sleep(0.15)')
      else await admin.query(revoke, [target, a])
      await admin.query("select set_config('request.jwt.claim.sub',$1,true)", [
        a,
      ])
      assert.deepEqual(await run(admin), denied)
      assert.equal(
        await value(
          admin,
          "select reason result from assessment_private.pilot_event where kind='rejected' and candidate=$1 order by happened_at desc limit 1",
          [a],
        ),
        reason,
      )
    } finally {
      await admin.query('rollback')
    }
  }
  assert.equal(await value(admin, issue, args), true)
  assert.equal(await value(admin, issue, args), false)
  await assert.rejects(
    service.query(
      "select v3_set_allocation('summit-v3-workplace-5',true,true)",
    ),
    /remain closed/,
  )
  assert.deepEqual(await run(co), denied)
  assert.deepEqual(await run(await client(159)), denied)
  assert.deepEqual(await run(ca, 'willow'), denied)
  await assert.rejects(
    ca.query('select public.v3_start($1,$2)', [edition, 'willow']),
    /does not exist/,
  )
  await assert.rejects(
    admin.query(
      "insert into public.assessment_attempts(candidate_id,scenario_version,status,is_test) values($1,'mission1:bad','in_progress',true)",
      [a],
    ),
    /Pilot assignment/,
  )
  const race = await client(0)
  await race.query("select set_config('request.jwt.claim.sub',$1,false)", [a])
  const [s, t, w] = await Promise.all([run(ca), run(race), run(cb)])
  assert.ok(s.attempt_id && w.attempt_id)
  assert.equal(s.attempt_id, t.attempt_id)
  assert.equal((await run(ca)).attempt_id, s.attempt_id)
  assert.doesNotMatch(
    JSON.stringify([s, w]),
    /PRIVATE_.*CANARY|policy_digest|authorization/,
  )
  assert.equal(await value(admin, revoke, [target, a]), true)
  assert.equal((await run(ca)).attempt_id, s.attempt_id)
  assert.equal((await load(ca, s)).attempt_id, s.attempt_id)
  const rows = (
    await admin.query(
      'select g.family,e.attempt from assessment_private.pilot_grant g join assessment_private.pilot_event e using(candidate) join assessment_private.v3_sessions s on s.attempt_id=e.attempt and s.bundle=g.bundle join assessment_private.v3_availability av on av.bundle=g.bundle where not av.enabled and av.test_only order by g.family',
    )
  ).rows
  assert.deepEqual(rows, [
    { family: 'summit', attempt: s.attempt_id },
    { family: 'willow', attempt: w.attempt_id },
  ])
  await assert.rejects(
    admin.query('delete from assessment_private.pilot_event'),
    /Immutable/,
  )
  assert.deepEqual(await prior(), baseline)
})

const digest110 = '6'.repeat(64)
async function invite(n) {
  await admin.query("insert into auth.users values($1,'{}')", [uid(n)])
  await admin.query(
    "insert into assessment_private.ns_roster values($1,now()+interval '1 hour',true)",
    [uid(n)],
  )
}
function step(c, n, op, data, digest = digest110) {
  return value(c, 'select public.ns_step($1,$2,$3,$4) result', [
    uid(n),
    digest,
    op,
    data,
  ])
}
test('Northstar service isolation, races, pause, expiry, retries and sealed reviews', async () => {
  await invite(840)
  const other = await client(0, 'service_role')
  for (const role of ['anon', 'authenticated', 'service_role']) {
    const c = await client(840, role)
    await assert.rejects(c.query('select * from assessment_private.ns_log'))
    if (role !== 'service_role') await assert.rejects(step(c, 840, 'load', {}))
  }
  await assert.rejects(step(service, 839, 'load', {}))
  const attempt = await client(840)
  await assert.rejects(start(attempt), /assigned edition/)
  const data = {
    revision: 0,
    mission: 1,
    request: randomUUID(),
    events: [],
    draft: { notes: 'private' },
  }
  const race = await Promise.allSettled([
    step(service, 840, 'start', data),
    step(other, 840, 'start', { ...data, request: randomUUID() }),
  ])
  assert.equal(race.filter((x) => x.status === 'fulfilled').length, 1)
  const send = (op, revision, mission = 1) =>
    step(service, 840, op, {
      ...data,
      revision,
      mission,
      request: randomUUID(),
      review: {},
    })
  await assert.rejects(send('save', 0))
  await assert.rejects(send('save', 1, 2))
  await assert.rejects(step(service, 840, 'load', {}, 'a'.repeat(64)))
  const pause = { ...data, revision: 1, request: randomUUID() }
  assert.equal((await step(service, 840, 'pause', pause)).phase, 'paused')
  assert.equal((await step(service, 840, 'pause', pause)).revision, 2)
  await assert.rejects(send('save', 2))
  assert.equal((await send('start', 2)).draft.notes, 'private')
  await admin.query(
    "update assessment_private.ns_run set deadline=now()-interval '1 second' where actor=$1",
    [uid(840)],
  )
  await assert.rejects(send('save', 3))
  assert.equal((await send('expire', 3)).mission, 2)
  for (let m = 2; m <= 5; m++) {
    const r = await send('start', m * 2, m)
    assert.equal(r.seconds, [1200, 1200, 1500, 1200, 1500][m - 1])
    await send('submit', m * 2 + 1, m)
  }
  await assert.rejects(send('start', 12, 5))
  assert.equal((await step(service, 840, 'load', {})).reviews.length, 5)
  await assert.rejects(
    admin.query(
      'update assessment_private.ns_log set operation=operation where actor=$1',
      [uid(840)],
    ),
  )
  await admin.query('begin')
  try {
    await admin.query('update assessment_private.ns_cutover set retired=true')
    await assert.rejects(
      admin.query(
        "insert into public.assessment_attempts(candidate_id,scenario_version,status,started_at) values($1,'synthetic','in_progress',now())",
        [uid(1)],
      ),
      /assigned edition/,
    )
  } finally {
    await admin.query('rollback')
  }
})
test(
  'Northstar private worker and browser journeys',
  { skip: !process.env.NS_WORKER, timeout: 180000 },
  async () => {
    const { run } = await import('./northstar.mjs')
    for (const n of [841, 842, 843]) await invite(n)
    await run((n, op, data, digest) => step(service, n, op, data, digest), uid)
  },
)

async function betaAccount(n, verified = true) {
  await admin.query(
    "insert into auth.users(id,raw_user_meta_data,email,email_confirmed_at,is_anonymous) values($1,'{}',$2,case when $3 then now() end,false)",
    [uid(n), n + '@example.invalid', verified],
  )
}
function betaStep(n, op, data, digest = digest110) {
  return value(service, 'select public.beta_step($1,$2,$3,$4) result', [
    uid(n),
    digest,
    op,
    data,
  ])
}
function betaLimit(scope, key) {
  return value(service, 'select public.beta_limit($1,$2) result', [scope, key])
}
test('Northstar beta closed gate, verification, quotas, concurrent starts and isolation', async () => {
  await betaAccount(850)
  await betaAccount(851, false)
  await assert.rejects(betaStep(850, 'load', {}))
  await assert.rejects(betaStep(850, 'start', {}), /Verified beta/)
  for (const scope of ['network', 'actor'])
    assert.equal(await betaLimit(scope, 'c'.repeat(64)), null)
  for (let i = 0; i < 6; i++)
    assert.equal(await betaLimit('signup', 'b'.repeat(64)), i < 5)
  for (const role of ['anon', 'authenticated', 'service_role']) {
    const c = await client(850, role)
    for (const table of ['beta_log', 'beta_run', 'beta_gate', 'beta_limits'])
      await assert.rejects(
        c.query('select * from assessment_private.' + table),
        { code: '42501' },
      )
    if (role !== 'service_role')
      for (const fn of [
        'beta_step(null,null,null,null)',
        "beta_limit('signup','x')",
      ])
        await assert.rejects(c.query('select ' + fn), { code: '42501' })
  }
  await admin.query('update assessment_private.beta_gate set enabled=true')
  await assert.rejects(betaStep(851, 'load', {}), /Verified beta/)
  await admin.query(
    'update auth.users set email_confirmed_at=now(),is_anonymous=true where id=$1',
    [uid(851)],
  )
  await assert.rejects(betaStep(851, 'load', {}))
  await admin.query('update auth.users set is_anonymous=false where id=$1', [
    uid(851),
  ])
  const payload = {
    revision: 0,
    mission: 1,
    request: randomUUID(),
    draft: { notes: 'private' },
    events: [],
  }
  const second = await client(0, 'service_role')
  const race = await Promise.allSettled([
    betaStep(850, 'start', payload),
    value(second, "select beta_step($1,$2,'start',$3) result", [
      uid(850),
      digest110,
      { ...payload, request: randomUUID() },
    ]),
  ])
  assert.equal(race.filter((x) => x.status === 'fulfilled').length, 1)
  assert.equal((await betaStep(850, 'load', {})).revision, 1)
  assert.equal(
    (await betaStep(851, 'load', { actor: uid(850) })).draft,
    undefined,
  )
  for (let i = 0; i < 6; i++)
    assert.equal(await betaLimit('signup', 'a'.repeat(64)), i < 5)
  assert.equal(await betaLimit('fake', 'a'.repeat(64)), false)
  await admin.query(
    "update auth.users set banned_until=now()+interval '1 hour' where id=$1",
    [uid(850)],
  )
  await assert.rejects(betaStep(850, 'load', {}))
  await assert.rejects(betaStep(850, 'start', {}), /Verified beta/)
  await admin.query('update assessment_private.beta_gate set enabled=false')
})
test(
  'Northstar beta self registration through feedback',
  { skip: !process.env.BETA_WORKER, timeout: 180000 },
  async () => {
    await admin.query('update assessment_private.beta_gate set enabled=true')
    const { run } = await import('./northstar.mjs')
    await betaAccount(863)
    await run(betaStep, uid, {
      limit: betaLimit,
      gate: (enabled) =>
        admin.query('update assessment_private.beta_gate set enabled=$1', [
          enabled,
        ]),
      join: (n) => betaAccount(n, false),
      confirm: (n) =>
        admin.query(
          'update auth.users set email_confirmed_at=now() where id=$1',
          [uid(n)],
        ),
    })
    for (const n of [861, 862, 863]) {
      assert.equal(
        (
          await betaStep(
            n,
            'load',
            {},
            n === 863
              ? '6'.repeat(64)
              : '676f84c8eb720253b19191054f2e641b765b615f5af22b11385b66a9218b9a36',
          )
        ).reviews.length,
        5,
      )
      await assert.rejects(
        betaStep(n, 'start', {
          revision: 0,
          mission: 1,
          request: randomUUID(),
        }),
      )
    }
  },
)
