// Server-only protocol and validation. Confidential instructions come from the private rubric.
export const competencies = [
  'critical_thinking',
  'judgment',
  'prioritization',
  'proactiveness',
  'communication',
  'problem_solving',
  'attention_to_detail',
] as const
export interface Rubric {
  version: string
  instructions: string
  weights: Record<string, number>
  threshold: number
  minimum_confidence: number
  blocked_forwards: { message_id: string; allowed_recipients: string[] }[]
}
export interface Action {
  id: string
  type: string
  payload: Record<string, unknown>
  created_at: string
}
export interface GradeJob {
  job_id: string
  claim_token: string
  try: number
  attempt_id: string
  is_test: boolean
  scenario_version: string
  context: unknown
  rubric: Rubric
  evidence: {
    snapshot: { sent: unknown[]; tasks: { done: boolean }[] }
    reason: string
    active_seconds: number
  }
  actions: Action[]
}
function object(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}
export function validateJob(value: unknown): GradeJob {
  if (
    !object(value) ||
    !object(value.rubric) ||
    !Array.isArray(value.actions) ||
    !object(value.evidence)
  )
    throw new Error('Invalid grading input')
  const j = value as unknown as GradeJob,
    r = j.rubric
  if (
    !j.job_id ||
    !j.claim_token ||
    !j.attempt_id ||
    typeof j.is_test !== 'boolean' ||
    !r.version ||
    typeof r.instructions !== 'string' ||
    !r.instructions.trim() ||
    !object(r.weights) ||
    Object.keys(r.weights).length !== 7 ||
    !competencies.every(
      (c) => Number.isFinite(r.weights[c]) && r.weights[c] > 0,
    ) ||
    Math.abs(Object.values(r.weights).reduce((a, b) => a + b, 0) - 100) >
      0.001 ||
    !Number.isFinite(r.threshold) ||
    r.threshold < 0 ||
    r.threshold > 100 ||
    !Number.isFinite(r.minimum_confidence) ||
    r.minimum_confidence < 0 ||
    r.minimum_confidence > 1 ||
    !Array.isArray(r.blocked_forwards)
  )
    throw new Error('Invalid rubric policy')
  if (
    !j.evidence.snapshot ||
    !Array.isArray(j.evidence.snapshot.sent) ||
    !Array.isArray(j.evidence.snapshot.tasks) ||
    !Number.isFinite(j.evidence.active_seconds) ||
    j.evidence.active_seconds < 0 ||
    !['candidate_submission', 'time_limit'].includes(j.evidence.reason)
  )
    throw new Error('Invalid evidence snapshot')
  if (
    new Set(j.actions.map((a) => a.id)).size !== j.actions.length ||
    j.actions.some(
      (a) =>
        !a.id ||
        typeof a.type !== 'string' ||
        !object(a.payload) ||
        !a.created_at,
    )
  )
    throw new Error('Invalid action history')
  if (
    r.blocked_forwards.some(
      (b) =>
        typeof b.message_id !== 'string' ||
        !Array.isArray(b.allowed_recipients) ||
        b.allowed_recipients.some((x) => typeof x !== 'string'),
    )
  )
    throw new Error('Invalid deterministic policy')
  if (JSON.stringify(j).length > 200000)
    throw new Error('Evidence exceeds evaluation budget')
  return j
}
export function deterministic(j: GradeJob) {
  const sends = j.actions.filter((a) => a.type === 'send')
  if (sends.length !== j.evidence.snapshot.sent.length)
    throw new Error('Snapshot/action integrity mismatch')
  const breaches = sends
    .filter(
      (a) =>
        a.payload.mode === 'forward' &&
        j.rubric.blocked_forwards.some(
          (rule) =>
            rule.message_id === a.payload.message_id &&
            !rule.allowed_recipients.includes(String(a.payload.recipient)),
        ),
    )
    .map((a) => a.id)
  return {
    sent_count: sends.length,
    completed_tasks: j.evidence.snapshot.tasks.filter((t) => t.done).length,
    confidentiality_breach_action_ids: breaches,
    submission_reason: j.evidence.reason,
    active_seconds: j.evidence.active_seconds,
  }
}
export const outputSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    evaluations: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          competency: { type: 'string', enum: competencies },
          rating: { type: 'integer', minimum: 0, maximum: 4 },
          confidence: { type: 'number', minimum: 0, maximum: 1 },
          rationale: { type: 'string' },
          evidence: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                action_id: { type: 'string' },
                quote: { type: 'string' },
              },
              required: ['action_id', 'quote'],
            },
          },
        },
        required: [
          'competency',
          'rating',
          'confidence',
          'rationale',
          'evidence',
        ],
      },
    },
  },
  required: ['evaluations'],
}
export function validateEvaluation(
  j: GradeJob,
  raw: unknown,
  modelVersion: string,
) {
  if (
    !object(raw) ||
    Object.keys(raw).length !== 1 ||
    !Array.isArray(raw.evaluations) ||
    raw.evaluations.length !== 7
  )
    throw new Error('Malformed evaluation')
  const seen = new Set<string>()
  let weighted = 0,
    ambiguous = false
  for (const entry of raw.evaluations) {
    if (
      !object(entry) ||
      Object.keys(entry).sort().join(',') !==
        'competency,confidence,evidence,rating,rationale' ||
      typeof entry.competency !== 'string' ||
      !competencies.includes(
        entry.competency as (typeof competencies)[number],
      ) ||
      seen.has(entry.competency) ||
      !Number.isInteger(entry.rating) ||
      Number(entry.rating) < 0 ||
      Number(entry.rating) > 4 ||
      typeof entry.confidence !== 'number' ||
      !Number.isFinite(entry.confidence) ||
      entry.confidence < 0 ||
      entry.confidence > 1 ||
      typeof entry.rationale !== 'string' ||
      !entry.rationale.trim() ||
      entry.rationale.length > 3000 ||
      !Array.isArray(entry.evidence) ||
      entry.evidence.length === 0 ||
      entry.evidence.length > 20
    )
      throw new Error('Unsupported competency evaluation')
    seen.add(entry.competency)
    for (const ref of entry.evidence) {
      if (
        !object(ref) ||
        Object.keys(ref).sort().join(',') !== 'action_id,quote' ||
        typeof ref.quote !== 'string' ||
        ref.quote.trim().length < 4
      )
        throw new Error('Invalid evidence reference')
      const a = j.actions.find((a) => a.id === ref.action_id)
      const source = a
        ? Object.values(a.payload)
            .filter((v) => typeof v === 'string')
            .join('\n')
        : ''
      if (!a || !source.includes(ref.quote))
        throw new Error(
          'Evidence reference is not supported by a recorded action',
        )
    }
    weighted += (Number(entry.rating) / 4) * j.rubric.weights[entry.competency]
    if (entry.confidence < j.rubric.minimum_confidence) ambiguous = true
  }
  const checks = deterministic(j)
  if (ambiguous)
    return {
      status: 'exception',
      error: 'Low-confidence evaluation requires exception review',
      model_version: modelVersion,
      rubric_version: j.rubric.version,
    }
  return {
    status: 'graded',
    decision: checks.confidentiality_breach_action_ids.length
      ? 'not_yet_competent'
      : weighted >= j.rubric.threshold
        ? 'meets_pilot_threshold'
        : 'not_yet_competent',
    score: Math.round(weighted * 100) / 100,
    evaluations: raw.evaluations,
    deterministic: checks,
    model_version: modelVersion,
    rubric_version: j.rubric.version,
    scenario_version: j.scenario_version,
    is_test: j.is_test,
    certification_eligible: false,
    policy: 'pilot-validated-evidence-v1',
  }
}
