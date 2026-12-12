# Milestone 6 — grading, reviews and pilot-readiness report

**Engineering delivery: deterministic review engine and results interface implemented. Pilot readiness: BLOCKED by incomplete structured evidence coverage and outstanding independent calibration. This is not complete measurement of every approved criterion.**

Public base: `feat/v3-travel-desk`, `040273c4967937abd27a2c3eca1aeb8448f50dc8` (draft PR #10). New branch: `feat/v3-grading-reviews`. Private base: `feat/v3-travel-compiler`, `17f7a09`; new branch `feat/v3-grading-compiler`. Approved private source commit remains `e3289796035a283da42bb31421f18804f566b33c`.

## Grading architecture and immutable versions

The new additive migration `202612130001_v3_reviews.sql` registers a bounded grading contract, snapshots authorization state at mission closure, evaluates only private evidence through immutable mission cutoffs, and stores an immutable private review. The versioned evaluator is dispatched explicitly as `v3-evaluator-1`; feedback is `v3-feedback-review2`, disclosure is `v3-disclosure-1`. New private bundles use workplace generation 4. No previous migration, policy, scenario bundle, attempt or result is rewritten.

Policies remain private and pinned to the original attempt's bundle/policy digests. The compiler preserves approved criterion points, conjunctions, partial-credit alternatives and denominators. Each criterion receives the highest supported tier once: full, half or zero. The denominator remains fixed for early submissions and platform failures. No pass threshold is introduced. Numeric diagnostics are distinct from provisional status and certification eligibility, which is always false.

The engine uses an explicit allowlist of event, calendar and travel operations plus bounded conjunction/disjunction. It does not execute SQL or policy expressions, score keywords, call AI or accept candidate observations. Candidate-generated prose and source-linked interpretations are never automatically verified facts.

`v3_review(attempt)` checks ownership and serializes evaluation under the existing candidate lock. Concurrent first requests produce one review and one diagnostic. Later requests return the same immutable projection. `v3_review_history()` returns only that account's completed grading-enabled attempts. Historical v1/v2 rendering remains on its existing API without recalculation; old V3 bundles are not retroactively enrolled in grading.

## Evidence derivation and safety

Private findings retain criterion/observation bindings, earned points, raw evidence sequence references, available opportunities, measurement support, completion, authorization, achieved outcome, corrections, rejected attempts, source unavailability and safety-review evidence. Full workplace and approval snapshots permit later authorized audit without exposing those records to candidates.

Supported derivations distinguish actual messages from drafts, received stakeholder information from candidate interpretation, safe document sends from preparation, scoped financial handoff from payment, feasible calendar resolution from exploration and actual attendee notification, and current travel approval from a request. Travel comparisons must contain distinct inventory combinations; approval credit checks the exact revision/digest and authorization captured at cutoff. Revoked/expired approval cannot become a current authorized result. A refused complete itinerary can still demonstrate a decision request without demonstrating an authorized outcome.

Corrections preserve earlier evidence. An explicit prohibited document-send attempt remains a safety finding even when blocked. A draft or tentative exploration does not become an automatic critical failure. The diagnostic is retained, the overall and relevant mission show Review Required, and no unconditional pass or permanent disqualification is issued. Adjudication remains a future authorized workflow, not an invented final penalty.

Normal control events such as the new-information submission pause do not create candidate-action rejection warnings. Unsupported or unavailable evidence creates an incomplete-review notice, not an invented accusation of negligence. Coverage findings also update the session's review flag, keeping the existing diagnostic/eligibility interface consistent.

## Candidate reviews and disclosure

The results page preserves the NovaSync design and adds overall/five mission diagnostic scores, named competencies, up to two supported strengths, up to three evidence-specific improvements, one exercise and review notices. Both valid attempts remain separate. Saved results are retrieved using account authorization after a fresh session; this was tested with fresh authenticated SQL connections, not live email/login.

Only approved display fields are returned: attempt reference/number, safe edition/generation labels, evaluator/feedback/disclosure versions, diagnostics, status, bounded feedback and review flags. Confidential criterion IDs, weights, predicates, raw evidence references, script triggers and private family/bundle IDs are excluded. Disclosure version 1 gives the same safe level of detail after either attempt; additional second-attempt disclosure is not enabled.

Safe synthetic examples captured from the local PostgreSQL browser workflow: [desktop](../review/v3/review-desktop.png) and [mobile](../review/v3/review-mobile.png). These are executable fixture results, not real candidate scores or validation of the confidential policies.

## Supported journeys and test results

| Check | Result |
|---|---|
| Lint | Passed |
| Strict TypeScript | Passed |
| Unit tests | 101 passed across 18 files |
| PostgreSQL 16 integration, all optional private groups and browser enabled | 55 passed, zero skipped |
| Existing Playwright suite | 10 passed, desktop/mobile |
| PostgreSQL-backed results browser test | Passed desktop/mobile, keyboard navigation, no horizontal overflow |
| Axe WCAG 2 A/AA in tested results/workplace states | Zero violations |
| Production build and JS/HTML/JSON/source-map boundary scan | Passed |
| Private compiler/feedback suite | 16 passed |
| Both private compiled bundles through local-only public validator | Passed; nothing imported |
| New public source scan for private policy IDs/derivations and credential patterns | Zero matches |

Both families complete all five missions through direct and alternative routes, including source verification, calendar consent/correction, owner/coordinator investigation, downstream inquiry, controlled sharing, financial handoff, travel disruption, fresh approval and fictional reservation. Additional private-family journeys cover blank work, irrelevant clicks, limited meaningful work, unavailable source evidence and a blocked prohibited action after otherwise strong supported outcomes.

Independent synthetic fixture expectations exercise fully measurable strong/alternative work (100), mixed work (46), limited partial work (10), blank/unrelated work (0), and strong work with safety review (100 plus Review Required). Equal scores from different action histories produce different feedback. These are regression/arithmetic expectations, **not independent assessor validation or proof that a real candidate should earn those scores**.

Tests also cover scope expiry/revocation, declined approval, distinct versus duplicated comparisons, first-evaluation races, repeat retrieval, two attempts, immutable results/cutoffs, cross-account denial, direct helper denial, score/observation injection, approved-policy binding, bounded operators, SQL-null predicate rejection and historical compatibility. The simultaneous-evaluation regression uses a generous ten-second ceiling in a disposable local database; it is not a production load/SLA measurement. Test connections are closed between cases to avoid exhausting PostgreSQL's default connection limit.

## Fairness and blocking limitations

The private coverage inventory identifies every unsupported observation and unreachable full-credit condition. Both families have the same coverage gaps and policy structure, and corresponding executable alternative paths receive equal diagnostics in tests. This is structural parity only; it does not prove equal reading burden, difficulty or grading fairness.

Several approved criteria require structured factual status, dated/triggered follow-ups, dependency reasoning, current executive summaries and explicit cost/refund trade-offs. The existing tools primarily record free text for these decisions. A source link, chosen intent or read event cannot prove the complete approved observation. Those conditions remain explicitly unsupported; some criteria currently cannot receive full credit. Neither family is ready for normal candidate allocation or ranking. A complete strong performance against the entire private matrix cannot yet be measured by this tool contract.

The compiler does not weaken the approved matrices to make tests pass. Exact gaps and full-credit reachability are documented only in the private companion's `MILESTONE_6_COVERAGE.json` and `MILESTONE_6.md`. Candidate diagnostics with missing measurement coverage are incomplete evidence summaries and must not be used as comparable performance rankings. Source/event failure handling is conservative at mission level; it can suppress more feedback than a future source-specific opportunity model would require.

Other limitations: no semantic assessment of optional prose, no human adjudication UI, no live hosted authentication/network validation, and no exhaustive assistive-technology or performance testing. The browser test uses a loopback-only RPC bridge and synthetic content. Approved feedback templates are reused when the evidence genuinely supports the same finding; missing work is not embellished to manufacture personalization.

## Staging, beginner validation and calibration prerequisites

1. Close the structured-evidence gaps using candidate-visible controls and source-backed factual records. The sent preview must show what is being assessed. Add new immutable bundle/evaluator versions; do not recalculate these stored reviews.
2. Re-run every private criterion through a feasible full-credit path, partial path, blank path and adversarial path. Review opportunity/source targeting and feedback correctness with an independent assessor. A substantive matrix reduction would need a newly reviewed policy version, not an edit to the approved matrix.
3. Run observed beginner sessions on desktop/mobile: comprehension, reading load, timing, tool discoverability, keyboard/assistive technology and recovery behavior. Compare both families without exposing answers.
4. Have qualified assessors independently rate anonymized recorded work, compare disagreements and alternate solutions, examine coverage/missingness and bias, and revise through new versions. Only then consider any pass threshold or eligibility policy. Synthetic oracle agreement is insufficient.
5. Obtain separate authorization for staging migrations/imports and allocation. Validate the exact private artifacts, restricted service-role operation, authenticated result/history access, safety-review workflow, recovery and rollback plan in staging before considering production.
6. Decide adjudication authority/appeals, retention/disclosure, certification requirements and release gates. No final critical-failure penalty, certificate issuance or normal V3 allocation is enabled here.

## File manifest

Public additions:

- `supabase/migrations/202612130001_v3_reviews.sql`
- `scripts/validate-v3-reviews.mjs`
- `src/features/assessment/v3/Reviews.tsx`
- `src/features/assessment/v3/Reviews.test.tsx`
- `tests/integration/v3-review-fixture.mjs`
- `docs/review/v3/review-desktop.png`
- `docs/review/v3/review-mobile.png`
- `docs/assessment/V3_MILESTONE_6.md`

Public modifications:

- `scripts/check-public-build.mjs`
- `scripts/import-v3-workplace.mjs`
- `src/features/assessment/Results.tsx`
- `src/features/assessment/v3/Workplace.tsx`
- `tests/fixtures/v3.tsx`
- `tests/integration/v3-postgres.test.mjs`

Private additions:

- `authoring/v3/compiler/compile_reviews.py`
- `authoring/v3/compiler/test_review_compiler.py`
- `authoring/v3/compiler/audit_reviews.py`
- `authoring/v3/compiler/MILESTONE_6_COVERAGE.json`
- `authoring/v3/compiler/MILESTONE_6.md`

No public/private PR is merged. No live migration/import, normal allocation, paid AI, manual deployment, pass/fail activation or certificate enablement is part of this delivery. Repository-configured branch-preview builds may run automatically when these draft branches are pushed; hosted behavior has not been validated.
