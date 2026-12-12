import { travelRegistration } from './v3-travel-fixture.mjs'
export function reviewRegistration() {
  const r = travelRegistration()
  r.edition = 'synthetic-reviews'
  r.bundle_id = 'synthetic-review-1'
  r.policy_id = 'synthetic-review-policy'
  const operations = [
    {
      op: 'event',
      kind: 'send_message',
      match: { intent: 'verification_request' },
    },
    { op: 'calendar', mode: 'resolved' },
    {
      op: 'event',
      kind: 'stakeholder_response',
      match: { certainty: 'estimate' },
    },
    { op: 'event', kind: 'share_document', match: {} },
    { op: 'travel', mode: 'authorized' },
  ]
  const missions = operations.map((node, i) => ({
    mission: i + 1,
    title: `Practice mission ${i + 1}`,
    observations: {
      result: node,
      partial: {
        op: 'event',
        kind: 'send_message',
        match: { intent: 'status_request' },
      },
      alternate:
        i === 1
          ? { op: 'calendar', mode: 'consent' }
          : i === 4
            ? { op: 'travel', mode: 'requested' }
            : {
                op: 'event',
                kind: 'send_message',
                match: { intent: 'approval_request' },
              },
    },
    criteria: [
      {
        id: `practice-${i + 1}-outcome`,
        points: 60,
        skill: 'Verified outcome',
        full: ['result'],
        partial: ['partial'],
        opportunity_supported: true,
        feedback: {
          strength: 'Your saved action achieved the verified outcome.',
          incomplete:
            'You requested information; the completed outcome was not recorded.',
          missing: 'No completed outcome was recorded for this task.',
          practice: 'Check a request, then complete the authorized next step.',
        },
      },
      {
        id: `practice-${i + 1}-decision`,
        points: 40,
        skill: 'Decision request',
        full: ['alternate'],
        partial: ['partial'],
        opportunity_supported: true,
        feedback: {
          strength: 'You sent the relevant decision request.',
          incomplete:
            'An information request was recorded; the decision request remains incomplete.',
          missing: 'No decision request was recorded.',
          practice: 'Identify who can decide, then send the specific request.',
        },
      },
    ],
    special: {
      coverage: {
        text: 'Some activity could not be assessed reliably. This result needs review.',
        practice: 'Keep the activity reference and request a result review.',
      },
      insufficient: {
        text: 'We did not record enough completed actions to assess this skill. Practise completing and saving the task before submitting.',
        practice:
          'Complete a practice task and check that your action was saved.',
      },
      recovery: {
        text: 'You corrected your proposal before acting. Keep checking the details and permission before confirming changes.',
        practice: 'Review the latest version before confirming.',
      },
      unauthorized: {
        text: 'A confirmed action attempt crossed an authorization boundary. It was blocked. Check permission before confirming a change.',
        practice: 'Check who can approve before acting.',
      },
    },
  }))
  r.policy = {
    version: 'synthetic-review-policy-1',
    missions: missions.map((m) => ({
      mission: m.mission,
      criteria: m.criteria.map((c) => ({
        id: c.id,
        points: c.points,
        skill: c.skill,
        full: { all: c.full },
        partial: { any: c.partial },
        partial_fraction: 0.5,
      })),
    })),
  }
  r.bundle.grading = {
    version: 'v3-evaluator-1',
    feedback_version: 'v3-feedback-review2',
    disclosure: 'v3-disclosure-1',
    missions,
  }
  return r
}
