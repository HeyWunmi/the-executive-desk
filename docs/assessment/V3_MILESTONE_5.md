# Milestone 5 — Travel Desk completion report

Public branch: `feat/v3-travel-desk`, stacked on draft PR #9 at the authorized base `662683f778602a7003a59b02b3342b880ccd2e7e`. Private companion: [draft PR #3](https://github.com/HeyWunmi/the-executive-desk-private/pull/3), based on `feat/v3-project-compiler` at `4183297bbb424b9580bc00a0b0c6e712ffa052e9`.

## Implemented scope

Mission 5 now has a Travel Desk at `/workspace/v3/travel`. Candidates inspect published travel requirements and prior commitments; compare fictional outbound/return flights and hotel suitability/terms; obtain authoritative full-trip estimates; save justified proposals; request departure-day permission and exact itinerary approval; respond to a persisted disruption; obtain fresh approval; make or cancel a fictional reservation; and send an executive update or a justified no-routing escalation.

The interface uses the existing NovaSync typography, white surfaces and burgundy actions. Requirements, options, costs, permission, reservation and alerts are separate sections. Saving a proposal explicitly does not reserve anything. Earlier project/document records are read-only during Mission 5; email actions from earlier missions are not silently autosaved into the travel mission. Travel proposals use explicit save; saved proposals, replies, comparisons, permission, reservation and evidence recover after refresh. Unsaved travel form text is not a server record.

The backend uses exact timezone-aware fictional timestamps and integer NGN arithmetic. It checks both flight legs, dates, hotel nights, origin airport travel/check-in, arrival exit/transfer/meeting buffers, return transfer/check-in, saved executive calendar conflicts, category budgets, fees, meals, ground transfers and retained cancellation costs. Previous-day permission is separately scoped to the release and meeting dates and is checked for current validity. No preferred-flight shortcut is used.

An itinerary approval uses the existing private approval lifecycle and correlates revision, selected inventory, exact evaluated dates/costs, permission and expiry. Material revision invalidates prior approval. Reservation re-evaluates feasibility and the approval digest in the same serialized command transaction. Exact command retries return the same receipt; competing revisions cannot both execute. Candidate-supplied totals, approvals and inventory facts are rejected.

The first full approval atomically releases one disruption before purchase: the actual approved outbound quote is withdrawn, its approval invalidated, and replacements revealed. Previous-day permission survives. The unapproved fallback does not invent approval or a reservation. Withdrawn inventory cannot authorize a new reservation. No-routing escalation verifies the available combinations, including routes that could use departure-day permission; it does not treat failure to request permission as proof that no route exists. New inventory clears a previously recorded no-routing state.

Private evidence distinguishes requirement review, comparison, recommendation, approval request, executive decision, invalidation, reservation, cancellation, correction, rejection, alert acknowledgment and verified no-routing escalation. Candidate narrative remains explicitly unverified. Historical cutoffs remain immutable. No V3 grade, personalized review, pass decision or certificate is issued.

## File manifest

Created in the public branch:

- `supabase/migrations/202612120001_v3_travel.sql` — additive configuration, initialization, evaluation, projection, event, reply/action helpers, version-aware gateway/close and service-only registration. No existing migration edited.
- `schemas/v3-travel.schema.json` — strict bounded authoring contract.
- `scripts/validate-v3-travel.mjs` — schema, chronology, inventory and policy-input validation.
- `src/features/assessment/v3/Travel.tsx` — Travel Desk and readable authoritative estimates.
- `src/features/assessment/v3/Travel.test.tsx` — integer NGN/date display regression tests.
- `tests/integration/v3-travel-fixture.mjs` — synthetic public inventory and scripts only.
- `docs/review/v3/travel-desktop.png`, `docs/review/v3/travel-mobile.png` — synthetic local PostgreSQL browser screenshots.
- `docs/assessment/V3_MILESTONE_5.md` — this report.

Modified in the public branch:

- `scripts/import-v3-workplace.mjs` — validates travel and selects its service importer; remains explicitly loopback/disposable-only.
- `scripts/check-public-build.mjs` — travel-private/test boundary markers.
- `src/app/App.tsx` — protected Travel Desk route.
- `src/features/assessment/v3/api.ts` — typed travel projections and actionable errors.
- `src/features/assessment/v3/Session.tsx` — truthful save/reservation notices; suppresses earlier inbox autosave at Mission 5.
- `src/features/assessment/v3/Workplace.tsx` — Travel Desk navigation, five-mission completion state, Mission 5 executive-update routing.
- `src/features/assessment/v3/Project.tsx` — read-only earlier records during travel.
- `src/styles.css` — responsive travel sections and cost breakdown.
- `tests/fixtures/v3.tsx` — development-only travel route for browser integration.
- `tests/integration/v3-postgres.test.mjs` — travel security/arithmetic/lifecycle/concurrency tests and full private journeys/browser coverage.

Created in the private companion:

- `authoring/v3/compiler/compile_travel.py`
- `authoring/v3/compiler/test_travel_compiler.py`
- `authoring/v3/compiler/MILESTONE_5.md`

The compiler reads approved private commit `e3289796035a283da42bb31421f18804f566b33c`, composes the existing project compiler and emits new immutable workplace-3 bundle IDs. Approved source scenarios, scoring policies, older bundles and historical records are unchanged. Outputs remain private and are not committed to the public repository.

## Validation

| Check | Result |
|---|---|
| Lint | Passed, no warnings |
| Strict TypeScript | Passed |
| Vitest | 98 tests passed across 17 files |
| Production build + public boundary check | Passed |
| PostgreSQL 16, all private optional groups enabled | 40 tests passed, zero skipped |
| PostgreSQL-backed Chromium browser journey | Passed; desktop 1440px and mobile 390px, refresh, Mission 5 submission, retained records |
| Axe WCAG 2 A/AA on tested workplace desktop/mobile states | Zero violations |
| Existing Playwright suite | 10 tests passed, desktop/mobile |
| Private compiler suite | 11 tests passed |
| Both private compiled travel bundles through public validator | Passed; nothing imported |
| Public source scan for private travel scripts/event text and credential patterns | Zero matches |
| Diff whitespace check | Passed |

The PostgreSQL runner creates and destroys its own loopback-only disposable container. Its authenticated SQL connections use test user identities; the local browser uses an isolated test RPC bridge. This proves executable local workflows, not live Supabase authentication/network behavior. No hosted validation is claimed. Earlier authentication tests remain unchanged.

The first ordinary browser run encountered a stale Vite lock from a defunct process; after verifying that process and removing only its stale lock, all ten tests passed. Development-time failures (including empty-plan projection and label targeting) were corrected before the successful final runs.

## Full five-mission candidate journeys

Both Summit and Willow ran each of these complete sequences using their private compiled content. The public test harness selects records dynamically; private answers, triggers and policy text are not copied here.

| Mission | Locally exercised actions |
|---|---|
| 1 — The Busy Inbox | Request trusted verification, receive scripted information, submit immutable evidence. Separate inherited tests cover prioritization, draft autosave, changes and earlier approval carry-forward. |
| 2 — Everyone Is Busy | Propose a real available route, obtain the relevant actor’s permission, handle a changed commitment, correct the proposal, obtain renewed permission and confirm the invitation. Both executive and colleague paths exercised. |
| 3 — The Project Deadline | Direct owner or coordinator inquiry, received estimate, sourced note, recorded risk, changed deadline information, immutable submission. Task ownership and unresolved work retained. |
| 4 — Handle It Professionally | Scoped executive expense approval, relay to finance without payment, directory verification, permitted document/version send, event and submission. Inherited tests cover restricted-disclosure rejection and correction. |
| 5 — Plans Have Changed | Morning and permitted previous-day proposals, authoritative cost/feasibility, first approval, selected-quote withdrawal, corrected itinerary, fresh approval, acknowledged alert, fictional reservation, executive update and final submission. |

Four private full journeys passed: Summit morning and previous-day; Willow morning and previous-day. They retain earlier calendar commitments, notes and unresolved project dependencies. Their travel alternatives are distinct private content. Independent private compiler tests also compare all authored ordinary/replacement itinerary totals for two suitable hotels against hand-calculated expectations.

Additional synthetic tests exercise unapproved fallback, unavailable inventory, unsafe arrival/return, forged totals/approval, cross-account and direct-function denial, cancellation with hotel losses, concurrent identical reservation retries, competing revisions, approval expiry/revocation, timezone-equivalent timestamps, restored saved state, five immutable cutoffs and a genuine no-routing escalation. Approved private families have viable alternatives, so the no-routing condition uses a separate synthetic registration instead of modifying their source content.

## Security and compatibility findings

- Public RPC owner checks, candidate advisory locks, row locks, leases, revisions, idempotency receipts and append-only private evidence remain in force.
- New helpers are revoked from public, anonymous, authenticated and service roles; only the public registration entry is service-only. Existing RLS/table privileges are retained.
- Candidate projections expose published inventory and received information. Future response scripts, event branches, replacement inventory before release, policy bodies and source provenance remain private.
- Scoped itinerary authorization cannot substitute for departure permission or vice versa. A revoked departure permission cannot authorize a previous-day reservation. Invalidated approval cannot survive a new plan revision.
- Inventory is bounded to six items per authored array, preventing unbounded no-routing enumeration. Registration rejects fractional/out-of-bound money, duplicate inventory, unexpected fields and ambiguous timezones.
- v1/v2 authentication, allocation and runtime compatibility tests pass. Old V3 tool-only bundles stop at Mission 2; project bundles stop at Mission 4; only travel-enabled bundles unlock Mission 5. Existing timing snapshots remain unchanged at the approved provisional 135 minutes.
- Final submission locks evidence; it does not publish a successful assessment outcome. Diagnostic scoring and pass eligibility remain outside this milestone.

## Limitations and Milestone 6 prerequisites

1. The compiled operational interpretation treats the flight category cap as both legs combined and hotel cap as nightly. It is explicitly displayed; all authored valid alternatives fit it. No new total-trip cap or grading rule is invented. Review this interpretation before live authoring/release.
2. Voluntary simulated cancellation/replanning retains the authored airline change fee and applicable hotel loss; the next estimate includes replacement fares and retained costs. No actual payment/refund is represented. Supplier disruption currently occurs at the approved pre-purchase checkpoint, not as an additional post-purchase event.
3. Travel uses explicit save, not autosave of unfinished proposal/update fields. Refresh restores saved server state; unsaved travel text can be lost. The UI identifies the save boundary.
4. Scripted executive decisions are bounded backend rules. Free-text recommendations/updates are retained as candidate claims, not automatically verified facts or graded work.
5. Browser/a11y coverage is automated Chromium on synthetic content, not a claim of exhaustive assistive-technology or hosted-device validation.
6. Milestone 6 needs approved evidence-to-competency mappings, correction/safety/coverage handling, equivalent-family fairness review and candidate feedback contracts. Numeric diagnostics must remain distinct from pass eligibility; unsafe/coverage-limited submissions cannot receive unconditional success. No certificate enablement is included.
7. Any staging migration/import, production release or private scenario allocation needs separate authorization and environment-specific operational review. PRs #6–#9 remain unmerged. No manual deployment, live bundle import or live data mutation was performed. Repository-configured branch-preview integrations may run automatically on push; those do not constitute verified hosted workflows.

Review screenshots: [desktop](../review/v3/travel-desktop.png) · [mobile](../review/v3/travel-mobile.png).
