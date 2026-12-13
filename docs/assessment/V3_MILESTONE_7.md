# Milestone 7 — evidence coverage and assessment interactions

## Outcome and boundaries

The locally executed measurement gap is closed for both scenario families. This is engineering reachability evidence, not independent validation of professional competence or equivalent difficulty. Normal allocation, pass thresholds and certificates remain disabled. No staging or production migrations, imports, deployments or historical result changes were performed.

Public base: `feat/v3-grading-reviews`, `6da880e247bc6e1fe62b3ffa81cd2f6277145918` (draft PR #11). New branch: `feat/v3-evidence-coverage`.
Private base: `feat/v3-grading-compiler`, `d1e314be97f280ef3c01d57078acc9023097dd03`. Companion branch: `feat/v3-evidence-compiler`.

New immutable workplace generation 5 uses `v3-records-1` and `v3-evaluator-2`. Existing scoring matrices, source scenarios, historical migrations and previous evaluator dispatch remain intact. Feedback wording/disclosure versions remain unchanged because their content is unchanged.

## Candidate experience and trusted derivation

Existing workplace tools now offer source-backed work records, explicit recipients, practical next steps, previews before saving/sending, revision and refresh recovery. New-generation controls replace redundant unstructured follow-up/status forms; older assigned generations retain their controls.

- Mission 1: attention plans, owner follow-ups, factual executive updates and changed-urgency evidence.
- Mission 2: explicit participant availability citations, separated from proposal, consent and actual notification.
- Mission 3: source-backed project notes, estimates, dependencies, check triggers and delivery-risk reassessment.
- Mission 4: recipient-scoped factual communication, document preparation, financial authorization checks and follow-up.
- Mission 5: distinct feasible alternatives, full server-calculated costs, factual trade-offs and current-plan updates.

The server verifies current sources, actor, target, sequence, permission scope, deadlines and actual outcomes. Candidate claims alone never establish external completion. Wrong claims remain recorded without verified credit; corrections append evidence. Source visibility does not grant permission to disclose it. Saved internal notes are distinguished from prohibited send attempts.

The private compiler contains scenario facts and observation bindings. Public fixtures are synthetic. No unrestricted prose, empathy or writing-style keyword grading was added. Candidate projections exclude private predicates, verification internals and raw ledger sequence metadata.

## Coverage and actual execution

| Family | Before supported observations | After runtime-demonstrated observations | Full-credit criteria | Partial-credit criteria |
| --- | ---: | ---: | ---: | ---: |
| Summit | 23/55 | 55/55 | 26/26 | 26/26 |
| Willow | 23/55 | 55/55 | 26/26 | 26/26 |

Private `MILESTONE_7_COVERAGE.json` records observation evidence references, criterion reachability and SHA-256 provenance for runtime reports. Its audit fails on missing proof. Private journeys issue actual commands through PostgreSQL; they do not inject pre-labelled observations. Full-credit paths and partial tiers are exercised separately where necessary. No approved objective observation remains unmeasurable in this local audit.

Both families completed all five missions through direct and alternative paths: investigate the inbox and changing requests; inspect availability and obtain consent before notifying; investigate dependencies and reassess delivery; communicate within document/financial permissions; compare travel, obtain scoped approval, respond to disruption, revise approval and reserve fictionally. Exact answer paths and criterion mappings remain private.

Local regression examples (not real candidate results): strong/alternative/corrected journeys score 100; structured partial journeys score 68.5; two different omissions score 98 but produce different evidence-grounded development feedback; blank/irrelevant activity scores zero. An unsafe journey can retain a diagnostic 100 while explicitly requiring safety review, never unconditional success. Unavailable-source tests produce incomplete coverage/review states rather than invented strengths or negligence.

## Validation

| Check | Result |
| --- | --- |
| Lint and strict TypeScript | Passed |
| Unit tests | 103 passed across 19 files |
| Private compiler tests | 21 passed |
| Real disposable PostgreSQL integration | 63 passed, zero skipped |
| Ordinary desktop/mobile Playwright suite | 10 passed |
| PostgreSQL-backed browser workflow | Passed, included in integration suite |
| Keyboard, Axe WCAG 2 A/AA and overflow checks | Passed on tested desktop/mobile views |
| Production build and public build boundary scan | Passed |
| Both private bundle validations | Passed; nothing imported |
| Public private-policy/credential scan and diff whitespace checks | Passed |

Integration coverage includes current-source validation, wrong recipients, restricted sends, stale claims, availability scope, cost/time arithmetic, concurrent commands, retries, account isolation, immutable mission cutoffs, refresh, corrections, unsafe and unavailable paths, and previous-generation compatibility. Missing next-step values fail closed instead of passing through SQL NULL logic. Actual travel state is compared at cutoff, so an earlier approved update cannot stand in for a later reservation update.

Browser evidence uses a local PostgreSQL RPC bridge and synthetic public content. It does not demonstrate hosted Supabase authentication, real email delivery or production network behavior. Passing tests and compiler agreement are not proof of assessment validity.

## Complete file manifest

Public additions:

- `supabase/migrations/202612140001_v3_evidence.sql`: typed records, source scopes, verified derivation, immutable generation registration and evaluator dispatch.
- `src/features/assessment/v3/WorkRecords.tsx`: source-backed record controls, previews, save/send and correction.
- `src/features/assessment/v3/WorkRecords.test.tsx`: interaction checks.
- `tests/integration/v3-evidence-fixture.mjs`: synthetic evidence-generation fixture.
- `docs/review/v3/evidence-desktop.png`, `docs/review/v3/evidence-mobile.png`: synthetic local browser captures.
- `docs/assessment/V3_MILESTONE_7.md`: this report.

Public modifications:

- `scripts/import-v3-workplace.mjs`, `scripts/validate-v3-reviews.mjs`: generation validation/registration support.
- `src/features/assessment/v3/api.ts`: typed record command.
- `src/features/assessment/v3/Workplace.tsx`, `Project.tsx`, `Travel.tsx`: existing-tool integration and generation-aware controls.
- `src/styles.css`: responsive work-record layout.
- `tests/integration/v3-postgres.test.mjs`: trusted runtime journeys, adversarial/compatibility checks and browser workflow.

Private additions under `authoring/v3/compiler/`:

- `compile_evidence.py`: new immutable authoring generation and trusted bindings.
- `evidence_journeys.mjs`: real full/alternative/partial/corrected/unsafe candidate commands.
- `test_evidence_compiler.py`: compiler contracts and consistency checks.
- `audit_evidence.py`: runtime reachability audit.
- `MILESTONE_7_COVERAGE.json`: machine-readable private evidence manifest.
- `MILESTONE_7.md`: private reproduction and contract notes.

## Review screenshots

These show synthetic local workflow content, not confidential scenarios or hosted validation.

- [Desktop](../review/v3/evidence-desktop.png)
- [Mobile](../review/v3/evidence-mobile.png)

## Remaining limitations and prerequisites

Source picking, forecasting and comparison reading load need observed beginner usability sessions. Keyboard/Axe testing does not substitute for broader assistive-technology testing. Unavailable-source feedback is conservative at mission level. Approved bounded feedback templates may repeat for genuinely similar findings; subjective prose quality remains outside measured scope.

Before independently assessing candidates: obtain independent assessor calibration against recorded evidence, review alternative-path fairness and cross-family difficulty, assess false positive/negative cases, run beginner usability sessions, establish review/appeal processes and explicitly approve any future threshold. Numerical results remain provisional and safety/incomplete-review states remain visible.

Before separately authorized staging validation:

1. Review and approve the stacked public/private draft changes without changing historical versions.
2. Authorize a disposable or isolated staging target and backup/rollback procedure; review migration ordering through the new evidence migration.
3. Verify exact private bundle/compiler/evaluator hashes and immutable registrations. Keep normal allocation, certification and external integrations disabled.
4. Explicitly authorize staging migrations and test-only bundle import; none has occurred in this milestone.
5. Use controlled test entitlements and real authenticated accounts to validate account isolation, token/session recovery, timing, retries, concurrency, projections and results over the hosted network.
6. Reconcile staging evidence against the private audit; complete independent calibration and usability review before any pilot-readiness decision.

No earlier PR was merged, no paid AI or external messaging/booking service was enabled, and no certificate or validated pass/fail decision was introduced.
