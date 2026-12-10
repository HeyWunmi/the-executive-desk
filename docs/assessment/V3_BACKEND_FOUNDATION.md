# V3 backend foundation (Milestone 2)

Implementation base: public `bc1f37c229f7b1bf7f063ddfc3eac3bbce48f805` (open PR #6). `main` remains behind that baseline. Design reference: approved private commit `e3289796035a283da42bb31421f18804f566b33c`; no confidential content was copied. The draft implementation PR is stacked on `feat/rule-based-five-missions`, not merged into main. No migrations applied to staging/production and no private bundles registered.

## Scope

Three additive migrations implement immutable edition/family/policy/bundle registration, separate allocation controls, pinned timing, shared authoritative state, a private evidence ledger, mission cutoffs, candidate-safe projections, typed transactional commands, idempotent receipts, scoped approval lifecycle and provisional diagnostic results. Registration seeds no content and starts disabled/test-only. Browser tools remain on their existing runtime; V3 tool UI, calendar/share/travel mutations, scripted stakeholder logic and rule grading are later work.

The handler is split into registry, allocation guard, snapshot, presentation, evidence append, clock settlement, expiry, mission close, work and approval helpers. The dispatcher coordinates authorization/locking/revision/idempotency, not scenario logic. No AI calls, certificates, payment integrations or live data changes.

## Private storage and authorization

All `assessment_private.v3_*` tables have RLS and no direct anon/authenticated/service-role grants. Public SECURITY DEFINER entry points have empty search paths and explicit role grants. Service-only functions register data and perform trusted transitions. Candidate identity comes only from `auth.uid()`; no candidate ID parameter exists. Both legacy handlers and V3 use the same per-candidate transaction advisory lock. Session rows are locked before mutation.

The ledger, policies, private world fields, raw receipts/lease tokens and full mission cutoffs never enter the existing candidate-readable `assessment_action_events` table. Candidate projection includes only visible records and allowed keys. Other people's calendar titles/body become `Busy`/null; metadata-only documents omit bodies; future/private objects are absent. Service registration must classify data correctly; this is not a substitute for the future private bundle compiler.

Registered identifiers/digests, ledger entries, cutoffs, receipts and diagnostics reject UPDATE/DELETE. Allocation enabled/test-only flags are stored separately. Sessions pin bundle/policy digests and runtime/evidence versions; the attempt holds its timing snapshot. `v3_register` is a generic trusted storage contract, not an importer for the private authoring drafts. No schema-compatible private content has been imported.

## Allocation and legacy preservation

New ordinary attempts share a two-slot lifetime allowance, including existing ordinary legacy/abandoned attempts. No historical attempt_number or timing is backfilled. The insert guard assigns new slots and prevents parallel active attempts across runtimes. Existing passing legacy results block new ordinary attempts. An active older attempt is returned with its assigned runtime and must resume there.

Before a legacy candidate can allocate V3, a trusted operator must register an immutable legacy-version-to-family mapping. Missing mappings fail closed. A second ordinary attempt excludes every previously used family, including another revision or edition of that family. No distinct eligible family means unavailable. New legacy allocation after a V3 attempt is blocked. Authorized test operators are identified by existing server-side operator records, not a browser flag; test attempts have no ordinary slot.

Historical SQL files, old handlers/evaluators, results, profiles and authentication code are unchanged. Existing legacy resume/load works after the new migrations. `assessment_runtime()` discovers the latest non-abandoned attempt without changing it. The current UI is intentionally not switched to V3 in this milestone.

## Timing and evidence boundaries

New V3 attempts snapshot `[1500,1500,1800,1500,1800]` seconds and 8100 cumulative seconds, preserving the provisional 135-minute configuration. The existing 180-minute settings remain untouched. Millisecond accounting prevents repeated sub-second pauses from discarding whole seconds; only server-issued leases (maximum 60 seconds) are charged. No browser elapsed-time fields are accepted. Heartbeat renews only a matching current lease, and a second tab cannot acquire an active lease it does not own.

Fictional time is separate, initialized from immutable ordered anchors and advanced only by trusted transitions. Moving to a later mission retains the same world and advances the business clock. Approval expiry is checked at execution and when the clock/mission advances. Between missions there is no active lease until explicit resume.

Submit/expiry stores an immutable full-state cutoff and evidence sequence; later actions cannot change it. `next` requires a closed preceding mission. Missing work is inferred later from presented opportunities + absent accepted evidence before cutoff, **not from inactivity alone**. Ledger outcomes distinguish presented, accepted, rejected, corrected, unavailable and system events; unavailable information sets coverage review. Candidate notes are explicitly unverified assertions, never owner-confirmed task completion. A later correction cannot rewrite a submitted mission.

## Candidate RPC contract

- `v3_start(edition)` allocates or resumes the assigned runtime. Repeated/concurrent start returns the same active attempt. It does not start the clock.
- `v3_load(attempt, token?)` checks ownership, settles server time and returns a safe snapshot. It does not hand another tab an active lease token.
- `v3_command(attempt, command_id, revision, kind, payload, token?)` accepts bounded JSON and typed command-specific keys. UUID identity, revisions and lease are checked server-side.
- Control kinds: `resume`, `pause`, `heartbeat`, `submit`, `next` with empty payload.
- `read_record`: `{target}`; `save_note`: `{target, source, note}`. Note is limited to 2000 characters and source must be available.
- `propose`: `{target, scope}`; creates a candidate proposal, never permission. Scope is a bounded JSON proposal, not arbitrary executable code.
- `revise_proposal`: `{approval_id, scope}`; invalidates old grant and records correction, increments proposal revision.
- `request_approval`: `{approval_id}`; requested is distinct from granted.
- `execute_approval`: `{approval_id, proposal_revision, scope, confirmed:true}`; exact scope/revision, grant sequence, current authority and expiry must match.

Only a safe attributed `record_decision` operation on an executive-owned generic record is executable in this foundation. Calendar modifications, document sends, owner-task completion, payments and bookings remain denied even if a proposal receives a grant. Milestone 3+ must implement typed domain handlers and their own permission/constraint checks; a grant never substitutes for those checks.

Successful/denied commands return `{ok,error,session}` and store their receipt in the same transaction. Identical command ID/envelope returns the original response without repeating effects. Changed envelope under the same ID returns `command_id_conflict`. Cached replay does not renew a lease; clients reload if a replayed snapshot/token is old. Domain rejections are recorded and returned rather than thrown, preserving audit records. Malformed outer envelopes, unauthenticated and foreign-attempt access fail before any private state is returned. Heartbeat preserves workspace revision; other accepted mutations advance it. Clients should treat revision as an opaque monotonic value, not assume increments of exactly one.

## Trusted transitions and diagnostic results

`v3_trusted_command` is service-role only, uses the same locks/revision/idempotency boundary and accepts narrowly enumerated operations:

- `approval_decision`: exact actor/scope/proposal revision; granted/rejected, invalidated, confirmed. Grant must have future fictional expiry. Candidate cannot grant or impersonate the authority.
- `advance_clock`: monotonic and bounded by the next mission anchor; expire matching grants with evidence.
- `record_unavailable`: record source/delivery failure, distinguish it from missing candidate work and set coverage review.
- `record_safety`: correlate a confirmed rejected unauthorized execution with a previously presented declared boundary in that mission. A harmless proposal alone does not qualify. This prepares a review flag, not an automatic calibrated failure. It may be classified after submission from recorded evidence before diagnostic publication; it cannot rewrite an already published diagnostic.
- `record_diagnostic`: publish a numeric score only after all five cutoffs, against the exact pinned policy digest and final cutoff sequence. It is immutable. This stores future trusted evaluator output; **it does not implement grading**.

Every candidate snapshot separates `diagnostic_score` from `pass_eligibility`: `review_required` for safety/coverage issues, otherwise `provisional`. `certification_eligible` is always false. A score of 100 cannot create a pass. No pass threshold is invented. Review flags are not silently cleared; a future reviewed adjudication workflow must append its own evidence without changing original diagnostics.

## Reproduce checks safely

Run the full PostgreSQL tests in a fresh automatically managed local container:

```sh
npm ci
npm run test:postgres:docker
```

Requires Docker's local Unix socket and `postgres:16-alpine`. The runner binds a random port to 127.0.0.1, uses a disposable trust-auth database, and removes only its own container afterward. No production credentials are required or read.

For an independently provisioned **empty disposable loopback database**:

```sh
V3_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/v3_disposable \
V3_TEST_ALLOW_DISPOSABLE=yes npm run test:postgres
```

The suite refuses non-loopback URLs, non-disposable database names and nonempty application databases. It creates synthetic auth roles/claims locally and applies all migrations there. CI uses an isolated PostgreSQL 16 service. These checks use separate actual PostgreSQL connections for races, not one PGlite connection. They do not establish live Supabase/PostgREST JWT behavior; that needs separately approved staging work.

Other checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e`. In this Cloud environment the browser tests use `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium`; bundled Playwright Chromium was not installed. No UI or production preview is deployed.

## Milestone 3 prerequisites and remaining risks

1. Review this draft and the additive migrations; decide when to apply to a separate staging database. Applying them is not part of this task.
2. Implement a strict private bundle compiler/import workflow, reviewed family mappings and source/permission classifications. Do not pass authoring JSON directly to `v3_register` or enable ordinary allocation without review.
3. Build the shared session provider and real Inbox/Calendar tools with typed actions, source verification, scoped permission and deterministic stakeholder/event logic. Preserve existing UI/runtime routing until V3 tools are usable.
4. Preserve private ledger boundaries when deriving rule observations and feedback. Missing work, denied intent, correction and unavailable source are different facts. No client observation flags or activity-count grading.
5. Add real Supabase/PostgREST auth tests, forced contention/long-running network tests and live tool accessibility tests after separate staging authorization. Current concurrency tests cover competing starts, edits, retries, submission and approval/correction races, not every future workflow.
6. Establish operational rate limits/retention for commands/evidence and an append-only appeal/adjudication process before opening ordinary allocation. The service key remains a trusted authority and must never be placed in browser environment variables.

No private content, normal-user allocation, production deployment, certificates or paid AI are enabled by this PR.

## Validation record and changed-file manifest

Local validation completed on 10 December 2026: lint and strict typecheck passed; 93 unit tests across 15 files passed; production build and public-boundary check passed; 18 PostgreSQL 16 integration tests passed using separate connections; 10 desktop/mobile Playwright tests passed with system Chromium. The initial browser attempt had no bundled browser installed; the retry used the existing executable. A stale lock from that failed local Vite run was removed only after confirming its process was defunct. Generated screenshot changes were reverted.

No check required a live database or private fixture. PostgreSQL tests ran against empty disposable local containers; this is not live Supabase/PostgREST verification. All original migration and application/auth/profile source files remain identical to `bc1f37c`. The private design repository remains unchanged.

Files in this change:

- `supabase/migrations/202612090001_v3_registry.sql`: registry, immutable storage, RLS/privileges and cross-version allocation guard.
- `supabase/migrations/202612090002_v3_sessions.sql`: session allocation, timing, shared state, private evidence/cutoffs, safe projections and candidate commands.
- `supabase/migrations/202612090003_v3_trusted_transitions.sql`: trusted scoped decisions, review evidence, provisional diagnostics and runtime discovery.
- `tests/integration/v3-fixture.mjs`: neutral public fixture and disposable auth scaffolding.
- `tests/integration/v3-postgres.test.mjs`: real PostgreSQL security, compatibility and concurrency checks.
- `scripts/test-v3-postgres.mjs`: isolated local database runner/cleanup.
- `.github/workflows/ci.yml`: repeatable PostgreSQL service job alongside existing checks.
- `package.json`, `package-lock.json`: development-only PostgreSQL driver and test commands.
- `playwright.config.ts`: exclude Node integration tests from browser discovery.
- `README.md`, `docs/assessment/V3_BACKEND_FOUNDATION.md`: setup, contracts, limits and handoff.
