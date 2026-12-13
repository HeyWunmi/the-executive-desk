import { reviewRegistration } from './v3-review-fixture.mjs'
export function evidenceRegistration() {
  const r = reviewRegistration()
  r.edition = 'synthetic-evidence'
  r.policy_id = 'synthetic-evidence-policy'
  r.bundle_id = 'synthetic-evidence-1'
  r.bundle.grading.version = 'v3-evaluator-2'
  r.bundle.evidence = {
    version: 'v3-records-1',
    sources: [
      {
        id: 'practice-source',
        title: 'Practice source record',
        mission: 1,
        facts: { status: 'pending', due: '2030-02-08T12:00:00+01:00' },
      },
      {
        id: 'later-source',
        title: 'Later record',
        mission: 3,
        facts: { status: 'waiting' },
      },
      {
        id: 'reply-source',
        title: 'Verified reply',
        mission: 1,
        gate: { kind: 'response', key: r.bundle.tools.responses[0].id },
        facts: { status: 'confirmed' },
      },
    ],
  }
  r.bundle.grading.missions[0].observations.result = {
    op: 'record',
    match: {
      type: 'update',
      topic: 'practice-source',
      recipient: 'executive',
      claims: [
        { source: 'practice-source', field: 'status', value: 'pending' },
      ],
    },
  }
  return r
}
