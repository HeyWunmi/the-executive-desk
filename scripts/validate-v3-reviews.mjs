const allowed = {
  event: [
    'send_message',
    'stakeholder_response',
    'share_document',
    'relay_expense',
  ],
  calendar: [
    'proposed',
    'resolved',
    'consent',
    'authorized',
    'changed',
    'investigated',
    'invited',
  ],
  travel: [
    'viable',
    'leg',
    'base_cost',
    'requested',
    'authorized',
    'replaced',
    'compared',
    'compared_after',
  ],
}
function node(n, d = 0) {
  if (
    d > 5 ||
    !n ||
    typeof n !== 'object' ||
    Array.isArray(n) ||
    Object.keys(n).some(
      (k) => !['op', 'kind', 'match', 'mode', 'children', 'reason'].includes(k),
    )
  )
    throw Error('Invalid evidence predicate')
  if (['all', 'any'].includes(n.op)) {
    if (
      !Array.isArray(n.children) ||
      !n.children.length ||
      n.children.length > 8
    )
      throw Error('Unbounded predicate')
    return 1 + n.children.reduce((s, x) => s + node(x, d + 1), 0)
  }
  if (n.op === 'unsupported') {
    if (typeof n.reason !== 'string') throw Error('Missing coverage reason')
    return 1
  }
  if (n.op === 'event') {
    if (
      !allowed.event.includes(n.kind) ||
      !n.match ||
      Object.keys(n.match).some(
        (k) =>
          ![
            'recipient',
            'intent',
            'source',
            'response_id',
            'id',
            'document',
            'version',
            'channel',
            'certainty',
          ].includes(k),
      )
    )
      throw Error('Untrusted evidence predicate')
    return 1
  }
  if (!allowed[n.op]?.includes(n.mode))
    throw Error('Unknown evaluator operation')
  return 1
}
export function validateReviews(r) {
  const g = r.bundle.grading
  if (!g) return true
  if (
    g.version !== 'v3-evaluator-1' ||
    g.disclosure !== 'v3-disclosure-1' ||
    g.feedback_version !== 'v3-feedback-review2' ||
    g.missions?.length !== 5
  )
    throw Error('Unsupported grading contract')
  if (new Set(g.missions.map((m) => m.mission)).size !== 5)
    throw Error('Duplicate mission')
  for (const m of g.missions) {
    const original = r.policy.missions.find((p) => p.mission === m.mission)
    if (
      !original ||
      m.criteria.length !== original.criteria.length ||
      Object.keys(m.observations).length > 32
    )
      throw Error('Policy binding mismatch')
    for (const n of Object.values(m.observations))
      if (node(n) > 32) throw Error('Unbounded observation')
    if (m.criteria.reduce((s, c) => s + c.points, 0) !== 100)
      throw Error('Invalid denominator')
    for (const c of m.criteria) {
      const p = original.criteria.find((x) => x.id === c.id)
      if (
        !p ||
        c.points !== p.points ||
        c.skill !== p.skill ||
        JSON.stringify(c.full) !== JSON.stringify(p.full.all) ||
        JSON.stringify(c.partial) !== JSON.stringify(p.partial.any) ||
        p.partial_fraction !== 0.5 ||
        !Number.isInteger(c.points) ||
        c.points < 1
      )
        throw Error('Immutable policy changed')
      if ([...c.full, ...c.partial].some((id) => !m.observations[id]))
        throw Error('Observation missing')
      for (const key of ['strength', 'incomplete', 'missing', 'practice'])
        if (
          typeof c.feedback[key] !== 'string' ||
          !c.feedback[key] ||
          c.feedback[key].length > 1000
        )
          throw Error('Invalid feedback text')
    }
  }
  return true
}
