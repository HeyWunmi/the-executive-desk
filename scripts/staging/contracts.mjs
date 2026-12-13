// Pure target validation. No network, secrets in output, implicit defaults or mutation.
export function validateTarget(config) {
  const ref = config.staging_ref
  if (!/^[a-z]{20}$/.test(ref ?? ''))
    throw new Error('A confirmed staging project ref is required.')
  const production = new Set([
    'swvmiyztuxjfhdhbunts',
    ...(config.production_refs ?? []),
  ])
  if (production.has(ref))
    throw new Error('Refusing a production or previously used project.')
  const origin = new URL(config.staging_origin)
  if (
    origin.protocol !== 'https:' ||
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash
  )
    throw new Error(
      'Use a confirmed HTTPS staging origin without a path or credentials.',
    )
  if (
    !Array.isArray(config.production_origins) ||
    !config.production_origins.length ||
    config.production_origins.some(
      (value) => new URL(value).origin === origin.origin,
    )
  )
    throw new Error('Distinct production origins must be recorded.')
  if (config.owner_confirmed_distinct !== true)
    throw new Error('Owner confirmation of isolation is required.')
  return { ref, origin: origin.origin, supabase: `https://${ref}.supabase.co` }
}
export function validateDatabase(raw, target) {
  const u = new URL(raw)
  if (!['postgresql:', 'postgres:'].includes(u.protocol) || u.search || u.hash)
    throw new Error('Invalid database connection configuration.')
  const direct = u.hostname === `db.${target.ref}.supabase.co`
  const pooler =
    /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(u.hostname) &&
    decodeURIComponent(u.username).endsWith(`.${target.ref}`)
  if (!direct && !pooler)
    throw new Error(
      'Database host/username does not match the confirmed staging project.',
    )
  if (u.pathname !== '/postgres') throw new Error('Unexpected database name.')
  return true
}
export function compareInventory(local, applied) {
  if (applied === null)
    return local.map((m) => ({
      ...m,
      status: 'unknown — metadata unavailable',
    }))
  const ids = new Set(applied.map((r) => r.version))
  return local.map((m) => ({
    ...m,
    status: ids.has(m.version)
      ? 'recorded — verify schema/checksum before skipping'
      : 'not recorded — reconcile manual SQL before applying',
  }))
}
