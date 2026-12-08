# Beginner comprehension pass — PR #6

## Review findings and changes

| Area                     | Problem                                                                                                      | Change                                                                                                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mission 1: inbox         | “Triage” and “route” assume workplace experience; candidates cannot tell which control records an action.    | Plain-language situation/job/location/finish sections, with reminders for inbox priority, reply/forward and follow-up tasks.                                                                            |
| Mission 2: calendar      | Scheduling and communication are mixed together; changing a meeting is easily mistaken for notifying people. | Separate Save meeting from recording a next step. Explain that messages must be sent from the inbox. Preserve the original scheduling facts.                                                            |
| Mission 3: communication | Disposition, stakeholder and channel are unfamiliar terms.                                                   | “What happens next?”, “Who is responsible?” and “How will you contact them?”; human-readable labels preserve the exact stored enum values.                                                              |
| Mission 4: operations    | Long briefs obscure dependencies, document edits and the difference between planning and completion.         | Plain-language briefs, task-order reminders and explicit save/completion controls. No new correct sequence or answer is revealed.                                                                       |
| Mission 5: integration   | Candidates see a large wall of forms without a clear finish path.                                            | Short checklist, expandable next-step forms, consistent brief and submission instructions. Checklist ticks are explicitly personal reminders, not evidence of correctness.                              |
| Results                  | Scores repeat generic advice and look like validated certification results.                                  | Overall score, five mission results, clearly named objective skills, skill-specific evidence-grounded advice and missions to review. Test/provisional results say “Pilot result — not a certification”. |

The practice desk at `/workspace/orientation` is local-only: no assessment RPC, timer, evidence write, score or attempt allocation. Candidates try reading an example email, creating a follow-up task, saving a practice meeting and reviewing/submitting practice. It provides interaction knowledge, not confidential assessment answers. Auth protection remains in place.

The technical promotional banner has been removed. Attempts, simulation and pilot limitations appear in orientation and assessment information. During work, timing details are available under “Taking a break or losing connection.” Submitted briefs collapse so the result is easy to find. The layout retains white surfaces, plum text and restrained burgundy highlights.

## Repeated 14.29% investigation

The private v1 policies can award the same baseline to every mission even without meaningful work: absence of prohibited actions earns points. This explains the reported value and is reproduced by a local regression test. It is not generic click-count grading or a rendering/rounding error. Without a supplied live attempt ID, this review does not claim to diagnose a particular candidate's stored record.

New immutable v2 policies make those checks zero-point critical safety gates. They can prevent passing but cannot award points for inactivity. Positive-action rules and partial-credit conditions are unchanged. Unrelated reads/flags do not earn points. Existing v1 policies, stored scores and submitted evidence are not rewritten or regraded. New feedback derives from criterion outcomes and associated action evidence, exposes only skill summaries and mission references, and does not reveal predicates, correct choices, private thresholds or model answers. Older results are clearly identified as having limited feedback instead of inventing a retrospective diagnosis.

## Apply only through the approved staging release process

1. Keep the deployed migrations and `202612070001_five_mission_rules.sql` unchanged. Apply the new transactional `202612080001_beginner_feedback.sql` once, after the prior three migrations, using the staging SQL Editor/migration owner.
2. Review and import the private Summit/Willow **v2** files using the existing `scripts/import-suite.mjs` with server-only environment credentials. The private branch contains both old and new versions; never overwrite or delete v1. The importer now accepts zero-point criteria only for critical absence gates and still requires positive scored work in every mission.
3. After review, the database owner can disable v1 **for new allocations** through `assessment_private.suites.enabled`; existing attempts still resolve their assigned version. Record the release decision and retain all old content/policies. No availability setting was changed in this task.
4. v2 remains test-only and unvalidated. The changed denominator needs independent calibration before any ordinary launch or pass/fail claim. Test-only results are always labeled as pilot results, even when a test policy technically returns “pass”.
5. Keep existing frontend environment variables. No paid AI service, new authentication setting or service credential in the browser is needed. No production migration, merge or deploy command was performed.

## Verification and remaining acceptance

Local automated checks cover practice without an attempt/network call, five-mission progression, both attempt slots, autosave, timing/expiry, submission, rule scores, critical failures, cross-account isolation, immutable historical results and meaningful-action versus inactivity scoring. Browser checks exercise practice, the redesigned decision form, five submissions, refresh, mobile/desktop layouts and axe WCAG 2 A/AA scans. Both private v2 sets were imported into an ephemeral local database and completed with blank work: five zero scores and provisional/test-only results. Automated consistency checks compare unchanged scenario IDs, contacts, meeting facts, document references, options, dependencies and positive-action rules against v1.

These are engineering and accessibility checks, not a moderated beginner usability study or independent psychometric calibration. Before release, ask newly trained VAs to explain each mission in their own words and complete practice without assistance; record confusion, save errors and unintended submissions. Then repeat staging PostgREST, real multi-device contention and the acceptance checklist in `FIVE_MISSIONS.md`. Do not use public synthetic screenshots as evidence that real candidates passed.

[Before/after screenshots](../review/beginner/README.md).

## Changed files

The [complete file manifest](BEGINNER_CHANGED_FILES.md) lists every source, migration, test, document, screenshot and private-content file changed in this pass.

## Executed checks

- Lint and strict TypeScript: passed.
- Vitest: 93 tests passed across 15 files.
- Playwright: 10 desktop/mobile tests passed, including practice with zero attempts, two full attempts, redesigned decision controls, autosave, refresh and result recovery. Included axe WCAG 2 A/AA scans reported no violations; browser console/page-error assertions passed.
- Production build and public/server boundary scan: passed.
- Local private v2 import, blank-work scoring and positive-rule/scenario-fact consistency: passed for both sets.

No live Supabase migration/import, production deploy command, AI call or merge was performed. Independent usability observation and grading calibration remain outstanding.
