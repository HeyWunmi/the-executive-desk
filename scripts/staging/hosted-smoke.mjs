// Explicit opt-in only. Uses two APPROVED test identities; no allocation/import/admin operations.
import { readFileSync, writeFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { validateTarget } from './contracts.mjs'
export async function verifyIdentity(client, identity) {
  const { data, error } = await client.auth.signInWithPassword({
    email: identity.email,
    password: identity.password,
  })
  if (error || data.user?.id !== identity.id)
    throw new Error('Approved identity mismatch or sign-in failure')
  const refreshed = await client.auth.refreshSession()
  if (refreshed.error || refreshed.data.user?.id !== identity.id)
    throw new Error('Session refresh failed')
  const profile = await client
    .from('candidate_profiles')
    .select('id,full_name,certificate_name')
    .eq('id', identity.id)
    .single()
  if (profile.error || profile.data?.id !== identity.id)
    throw new Error('Profile unavailable')
  return profile.data
}
async function main() {
  const clients = []
  try {
    if (process.env.STAGING_HOSTED_TESTS !== 'separately-authorized')
      throw new Error('Hosted execution not authorized')
    const cfg = JSON.parse(readFileSync(process.argv[2], 'utf8'))
    const target = validateTarget(cfg)
    if (
      !process.argv[3] ||
      !Array.isArray(cfg.test_identities) ||
      cfg.test_identities.length !== 2 ||
      cfg.test_identities[0].id === cfg.test_identities[1].id ||
      !cfg.test_identities.every((x) => x.approved === true)
    )
      throw new Error('Two distinct approved identities required')
    const key = process.env.STAGING_SUPABASE_PUBLISHABLE_KEY
    if (!key || !key.startsWith('sb_publishable_'))
      throw new Error(
        'Staging publishable key required; privileged keys forbidden',
      )
    const allowed = new URL(target.supabase).origin
    const guardedFetch = (input, init) => {
      const url = new URL(
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url,
      )
      if (url.origin !== allowed) throw new Error('Unexpected network target')
      return fetch(input, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      })
    }
    const profiles = []
    for (let i = 0; i < 2; i++) {
      const c = createClient(target.supabase, key, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { fetch: guardedFetch },
      })
      clients.push(c)
      profiles.push(
        await verifyIdentity(c, {
          ...cfg.test_identities[i],
          password: process.env[`STAGING_TEST_PASSWORD_${i + 1}`],
        }),
      )
    }
    for (let i = 0; i < 2; i++) {
      const other = cfg.test_identities[1 - i].id
      const cross = await clients[i]
        .from('candidate_profiles')
        .select('id')
        .eq('id', other)
      if (cross.error || cross.data.length)
        throw new Error('Profile isolation failed')
      const attempts = await clients[i]
        .from('assessment_attempts')
        .select('id,candidate_id')
      if (
        attempts.error ||
        attempts.data.some((x) => x.candidate_id !== cfg.test_identities[i].id)
      )
        throw new Error('Attempt isolation failed')
    }
    // Separate explicit scope; otherwise profile persistence remains a manual case.
    let profileWrite = 'not run'
    if (cfg.allow_test_profile_write === true) {
      const c = clients[0],
        old = profiles[0]
      let restorationFailed = false
      try {
        const changed = await c.rpc('update_candidate_profile', {
          p_full_name: 'Approved staging persistence check',
          p_certificate_name: old.certificate_name,
        })
        if (changed.error) throw new Error('Profile write failed')
        const check = await c
          .from('candidate_profiles')
          .select('full_name')
          .eq('id', old.id)
          .single()
        if (
          check.error ||
          check.data.full_name !== 'Approved staging persistence check'
        )
          throw new Error('Persistence check failed')
        profileWrite = 'passed'
      } finally {
        const restored = await c.rpc('update_candidate_profile', {
          p_full_name: old.full_name,
          p_certificate_name: old.certificate_name,
        })
        restorationFailed = Boolean(restored.error)
      }
      if (restorationFailed)
        throw new Error(
          'Test profile restoration failed; operator recovery required',
        )
    }
    for (const c of clients)
      if ((await c.auth.signOut({ scope: 'local' })).error)
        throw new Error('Sign-out failed')
    writeFileSync(
      process.argv[3],
      JSON.stringify(
        {
          target_ref: target.ref,
          timestamp: new Date().toISOString(),
          login: 'passed',
          token_refresh: 'passed',
          profile_read: 'passed',
          profile_write: profileWrite,
          profile_and_attempt_isolation: 'passed',
          sign_out: 'passed',
          allocation: 'not run',
          email_delivery: 'not tested',
          browser: 'not tested',
        },
        null,
        2,
      ),
      { mode: 0o600, flag: 'wx' },
    )
    console.log(
      'Approved-identity smoke checks passed. Private report written; workflow checklist remains required.',
    )
  } catch {
    console.error(
      'Hosted smoke blocked or failed. Check approved configuration and private operator diagnostics. Do not publish tokens, account data or raw errors. If profile writes were authorized, verify restoration before retry.',
    )
    process.exitCode = 1
  } finally {
    for (const c of clients)
      await c.auth.signOut({ scope: 'local' }).catch(() => {})
  }
}
// CLI only: importing helpers in tests never contacts a service.
if (process.argv[1]?.endsWith('/hosted-smoke.mjs')) await main()
