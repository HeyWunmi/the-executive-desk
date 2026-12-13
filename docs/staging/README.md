# Milestone 8 — staging readiness handoff

## Decision

**Prepared, not approved for hosted assessment.** Public base `211163c8a78b4525feeacdcc80f9acb6a96f4b2e` (PR #12), private base `3c9ea74b7aa270aabec97aabf90ae17e0ef43b99` (private PR #5). No existing PR is merged. No live migrations, bundle imports, allocation changes, production changes or candidate-record mutations are authorized by this package.

The full public #6–#12 and private #1–#5 heads are ancestors of their respective reviewed bases. Exact public heads and bases are in [public-stack.json](public-stack.json); private heads remain in the private handoff. Review changes bottom-up, preserve stack dependencies and do not cherry-pick only the last migration onto main.

## Audit findings

| Finding | Disposition |
| --- | --- |
| V3 results route was wrapped by the runtime redirect, sending review links back to the inbox | Fixed in this branch: results aggregates legacy/V3 histories without workplace redirection. Auth protection remains. Regression test added. |
| Staging Supabase identity, deployed migration history and Cloudflare environment-variable binding are not available | **Blocking.** No inference from a project name or successful preview build. Owner must confirm isolation and provide read-only metadata. |
| Only a previously used project URL is present in local `.env.local`; publishable key absent; no database link or staging/server credentials supplied | Hosted checks not executed. Scripts never borrow production configuration. |
| Older README/phase documents contain historical migration and AI-worker deployment instructions | This handoff supersedes them for V3 staging. Do not follow historical deploy/import/worker-enable instructions under Milestone 8. |
| Tester entitlement bypasses ordinary attempt counts and distinct-family restrictions | Tester journeys do not prove ordinary two-attempt eligibility. Keep this gate blocked until separately authorized isolated eligibility testing; normal allocation is not enabled here. |
| Importer supports validation and disposable loopback import only | Preserved deliberately. Import-ready private artifacts are prepared; no remote import mode added. Future hosted import needs explicit authorization and a target-bound reviewed operator procedure. |
| Runtime uses versioned wrapper/renamed helpers and repeated command dispatchers | All migrations required in order; rename-once migrations are not rerunnable. Duplication is maintenance risk, not grounds to rewrite historical migrations. Catalog privilege regression added. |
| Function-level local tests do not establish PostgREST schema-cache, JWT, Auth mail or browser-network behavior | Hosted operator suite and checks below are required. |
| Structured generation-5 actions and legacy controls differ | Existing generation dispatch retained. New result-route regression fills a previously untested cross-component integration. No other unreachable control established by local audit; beginner usability remains unvalidated. |
| Measurement complete does not imply calibrated competence | Both families have 55/55 supported observations and 26/26 full/partial criterion paths locally. Private audit remains authoritative; independent review/fairness gates remain blocked. |

## Security, versions and historical preservation

The stack keeps candidate writes behind authenticated RPCs, derives identity from Auth, uses candidate advisory locks/revision checks/leases and immutable evidence cutoffs, and separates private ledgers/policies from candidate projections. Private tables use RLS plus revoked grants; renamed handlers must remain inaccessible to browser roles. The added catalog test checks private table access, renamed-handler execution and security-definer search paths after the entire migration chain.

Registration is immutable and leaves bundles disabled/test-only. Policy/evaluator/feedback versions are pinned; old evaluators remain available for assigned older bundles. Wrong claims, rejected actions, corrections, unavailable opportunities and safety-review findings remain distinct. Diagnostic scores never establish certification eligibility.

No historical migration was edited. The route fix does not update scores/evidence. Migrations are transactional, but schema changes and locks still need an isolated rehearsal. Existing result publication is immutable/idempotent. History RPCs can evaluate previously submitted work: they are **not** read-only metadata endpoints and must not be called on ordinary users during an audit. The supplied metadata reader reads catalogs only.

## Environment evidence and required configuration

Observed Cloudflare checks identify project names `the-executive-desk` and `the-executive-desk-staging`; dashboard environment bindings, aliases and production branches have not been verified. These are distinct names, **not proof of distinct Supabase backends**. `swvmiyztuxjfhdhbunts` is the previously used app project; treat it as protected, not a staging target. No confirmed staging ref/origin exists in the available configuration. Runtime bindings provide no staging secrets; no Supabase/Cloudflare management connector is available.

Owner/operator must privately record:

1. Dedicated staging Supabase project ref, HTTPS project URL, database host/pooler identity, project owner and proof it differs from production. Read-only catalog credential with verified TLS; do not supply service-role secrets to browser builds.
2. Cloudflare staging project, exact stable HTTPS origin/custom domain, branch/commit, production branch, separate preview/production build variables and access restrictions. Ensure both project names do not publish V3 to an unintended production alias on branch pushes.
3. Frontend `VITE_SUPABASE_URL=https://<confirmed-staging-ref>.supabase.co` and matching `VITE_SUPABASE_PUBLISHABLE_KEY` in staging build scope only. Build `npm ci && npm run build`, output `dist`; verify SPA route fallback. Never include private bundles or privileged keys in assets.
4. Supabase Site URL = exact confirmed staging origin. Allow that origin's `/auth/callback` (including approved internal `next` destinations) and `/reset-password`; configure only necessary staging patterns. Verify actual confirmation and recovery links, expiry/reuse, 12-character minimum and password policy. Do not substitute localhost or a guessed Pages origin.
5. Keep `EVALUATION_ENABLED=false`; do not deploy/enable paid worker, certificates, external messages or bookings. Keep all V3 availability disabled/test-only until separately authorized limited test enablement.
6. Test identities, consent, private evidence storage/retention, authorized operators and backup/recovery ownership. No ordinary accounts are test subjects by default.

Network access to the confirmed Supabase API/database and any required management API must be provided by the environment owner. Current runtime network metadata does not list these endpoints. Do not improvise alternate hosts or disable TLS.

## Migration inventory and order

[Migration inventory](migration-inventory.json) contains exact local SHA-256 values, versions and conservative sequential dependencies. **Every applied/outstanding status is unknown**: no hosted migration ledger was securely available. A previous report that two migrations were deployed is historical context, not current staging proof.

| Order | Version | Purpose |
| --- | --- | --- |
| 1 | 202612020001 | Auth/profile foundation, RLS |
| 2 | 202612040001 | Original assessment runtime/private schema |
| 3 | 202612070001 | Five-mission rule runtime |
| 4 | 202612080001 | Beginner feedback/result projection |
| 5 | 202612090001 | Immutable V3 registry and allocation guard |
| 6 | 202612090002 | V3 sessions/timing/evidence |
| 7 | 202612090003 | Trusted transitions/runtime compatibility |
| 8 | 202612100001 | Inbox/calendar workplace |
| 9 | 202612110001 | Project/communication tools |
| 10 | 202612120001 | Travel/approval/disruption |
| 11 | 202612130001 | Versioned reviews |
| 12 | 202612140001 | Structured evidence/evaluator 2 |

Do not blindly run `supabase db push`, replay manually applied SQL, or execute these migrations now. First obtain a catalog snapshot and ledger; identify each version as absent, recorded-and-equivalent, manually applied, partially applied or conflicting. Ledger entries alone do not prove SQL equality, and missing ledger entries do not prove absence. Reconcile function signatures/ACLs, tables/triggers and deployment artifacts privately; owner must approve any ledger repair. Unknown or conflicting entries stop the run.

After separate approval only: backup and prove restore into an isolated clone; establish maintenance window; pin hashes; apply only reconciled outstanding files in order, each as a whole transaction; verify grants/RLS/functions and PostgREST schema cache before importing. Do not edit migration bytes or historical results to fix drift: use a separately reviewed forward migration.

Recovery: before commit, a failed transaction must be rolled back by the migration operator. After committed schema changes, do not drop tables/triggers or reverse historical migrations. Disable staging access/test allocation under separate authority, preserve evidence and logs, restore the approved backup into a new isolated target or use a reviewed forward fix. Reverting only frontend code may strand new-generation attempts; retain compatible assets/runtime until resolved. This package runs no destructive recovery operation.

## Private import plan

Private `authoring/v3/staging/STAGING_MANIFEST.json` pins the approved source, compiler base/file hashes, exact generation-5 export hashes, PostgreSQL registration/policy digests, observation-binding digests and unchanged evaluator/feedback/disclosure identifiers. `prepare.py` deterministically compiles both families, validates locally and emits protected artifacts. Exports are byte-identical to Milestone 7. No scenario content or predicates are copied here.

After separate import authorization only: verify manifest and reviewed code hashes; verify all schema prerequisites; confirm target isolation; invoke service-only `v3_register_evidence` with exact approved payloads using a reviewed protected operator channel. Register both without enabling allocation. Verify returned registry digest equals manifest, policy/body identity and disabled/test-only availability. A version conflict is a stop, not permission to replace content. Never relabel or modify assigned bundles. Keep service keys out of shell history, browser, reports and source.

For test-only family assignment, explicit later authorization is needed to enable only the intended generation as test-only and entitle approved identities. Random tester allocation does not guarantee one family each; a target-bound operator session must control test availability before each approved fresh start, verify assigned family, and restore disabled availability afterward. Do not mutate an existing assigned bundle/session to force a family. Ordinary two-attempt testing requires a distinct approved procedure; tester bypass is not acceptable evidence.

## Prepared commands (not hosted execution authorization)

Use an operator-owned private directory outside the public checkout, permissions 0700. Copy `target.example.json` there, fill verified values, record owner approval, and retain private outputs at mode 0600. Never commit identity/password/config exports. Shell variables below name protected environment inputs; values must be provisioned privately.

```sh
# Offline: migration hashes, no network.
node scripts/staging/inventory.mjs /private/operator/local-migrations.json

# Read-only catalog capture, only once target and access are confirmed.
# Required protected env: STAGING_DATABASE_URL, STAGING_METADATA_READ=approved
node scripts/staging/read-metadata.mjs /private/operator/target.json /private/operator/metadata.json

# Separate hosted-test authorization required. No allocation or imports.
# STAGING_HOSTED_TESTS=separately-authorized
# STAGING_SUPABASE_PUBLISHABLE_KEY, STAGING_TEST_PASSWORD_1, STAGING_TEST_PASSWORD_2
node scripts/staging/hosted-smoke.mjs /private/operator/target.json /private/operator/smoke.json

# Separate authorization, browser dependencies and approved identity required.
# STAGING_TARGET_FILE=/private/operator/target.json
# STAGING_PRIVATE_OUTPUT=/private/operator/browser-output
npx playwright test --config scripts/staging/playwright.config.mjs
```

Target identity entries: `{ "id": "approved-auth-user-uuid", "email": "approved-test-email", "approved": true }`. Exactly two distinct identities required for the API smoke. It tests actual login, token refresh, own profile, cross-account profile/attempt reads and local-session logout. Optional `allow_test_profile_write=true` permits one approved identity's temporary profile-name update/restoration; it does not touch ordinary users. Even restored values update `updated_at`; keep that evidence. Registration/recovery email delivery remains a manual case, not a smoke-test claim.

The browser suite uses real login/refresh/profile/logout and keyboard/Axe checks on desktop Chromium/Firefox and mobile Chromium/WebKit. It aborts requests outside the confirmed app/Supabase origins, has no service key, disables traces/screenshots/video and redacts raw test errors. It does not create accounts, start attempts or run private answer paths. Private observer evidence must be captured deliberately under the retention policy. See [hosted validation cases](VALIDATION.md) for the complete manual/adversarial suite; scripted smoke success alone is insufficient.

The disposable `npm run test:postgres:docker` harness remains **local only** and must never target staging. Test registration SQL/bootstrap roles and private full-credit journey fixtures are not hosted import instructions.

## Release-readiness matrix

| Area | Status | Evidence / blocker | Decision owner |
| --- | --- | --- | --- |
| Technical functionality | Locally verified; hosted pending | Five-mission runtime, route defect fixed, regression suites; PostgREST integration pending | Engineering |
| Security/data isolation | Local safeguards verified; hosted blocked | RLS/grants/typed authority tests; real JWT/account/host isolation unverified | Security + owner |
| Complete criterion measurement | Locally complete | 55/55 observations, 26/26 full/partial paths each family; no independently observed candidates | Assessment lead |
| Hosted validation | Blocked | Unconfirmed distinct staging, absent migration metadata/access | Owner + operator |
| Beginner usability | Not established | Kit prepared; no participant sessions | UX lead |
| Assessment fairness | Not established | Independent blinded calibration and family comparison pending | Independent assessors |
| Appeals/human review | Process proposed, not operational | Named reviewers, SLA, access/retention and adjudication approval needed | Assessment governance |
| Pass threshold | Intentionally unset | Must not derive from synthetic scores | Qualified assessment panel |
| Certification eligibility | Disabled / not authorized | Requires all preceding validation and separate decision | Product owner |

## Required owner actions

Confirm isolated staging identity and Cloudflare/Supabase bindings; provide narrowly scoped read-only metadata access/network access; reconcile migration drift; review this preparation and approve backup/recovery plan. Then separately authorize specific migrations, exact private imports and limited test entitlement/allocation, with allowed identities and maintenance window. Authorize hosted test writes and email tests explicitly. Name independent reviewers and approve consent/retention/appeals procedures. No authorization for normal allocation, thresholds, certificates or production is implied.

See [pilot kit](PILOT_KIT.md), [calibration process](CALIBRATION.md), and the private assessor pack for the remaining work.

## Local validation and complete change manifest

Milestone 8 validation: lint and strict typecheck passed; 108 unit tests across 21 files passed; 64 real PostgreSQL tests passed with all private groups enabled and zero skips; 21 private compiler tests and 3 private manifest/rubric tests passed; 10 desktop/mobile Playwright tests passed; production build/public boundary scan passed. The local PostgreSQL suite includes synthetic browser, keyboard/Axe checks and both families' full/partial journeys. Re-audited coverage remains 55 observations and 26 full/partial criteria each. Hosted browser discovery found four prepared device/browser cases with **zero hosted executions**. Missing authorization/placeholder targets correctly block smoke/metadata tools before network access. Confidentiality and whitespace checks passed.

A stale Vite lock from a verified defunct process initially blocked browser startup; removing that stale lock allowed the suite to run. A preparation-test declaration issue was corrected before the final successful strict typecheck/build. These are recorded rather than silently counted as successful first runs.

Public modified files:

- `README.md`: current V3 release-gate notice above historical commands.
- `src/app/App.tsx`: results route remains authenticated but bypasses workplace redirect.
- `src/app/App.test.tsx`: anonymous results access remains blocked.
- `tests/integration/v3-postgres.test.mjs`: catalog-level stacked security audit.

Public added files:

- `src/app/App.results.test.tsx`: V3 result/history route regression.
- `src/test/stagingSafety.test.ts`: confirmed target, production rejection, TLS/DB binding and unknown-ledger tests.
- `scripts/staging/contracts.mjs`, `contracts.d.mts`: pure target/inventory safety contracts.
- `scripts/staging/inventory.mjs`: offline ordered migration hash manifest.
- `scripts/staging/read-metadata.mjs`: read-only, target-bound catalog capture.
- `scripts/staging/registry-digests.mjs`: offline PostgreSQL JSONB registration/policy hashes.
- `scripts/staging/hosted-smoke.mjs`: opt-in approved-identity Auth/profile/isolation smoke.
- `scripts/staging/playwright.config.mjs`, `browser.spec.mjs`, `safe-reporter.mjs`: opt-in actual-login browser preparation with restricted network targets and redacted output.
- `docs/staging/README.md`: audit/handoff, migration/import plan, release matrix and owner gates.
- `docs/staging/migration-inventory.json`, `public-stack.json`: exact migration hashes/order and public ancestry evidence.
- `docs/staging/target.example.json`: intentionally unconfigured fail-closed operator template.
- `docs/staging/VALIDATION.md`: full hosted workflow/adversarial operator suite.
- `docs/staging/PILOT_KIT.md`, `pilot-log-templates.json`: neutral beginner testing and timing/issue logs.
- `docs/staging/CALIBRATION.md`: independent assessment, disagreement and appeals process.

Private added files, all under `authoring/v3/staging/`:

- `prepare.py`: deterministic protected export; rejects public-checkout destinations and manifest drift.
- `STAGING_MANIFEST.json`: exact private artifact/compiler/policy/binding hashes.
- `PRIVATE_STACK.json`: private PR ancestry evidence.
- `ASSESSOR_PACK.md`, `assessor-rubric-template.json`: confidential approved rubric and blinded review procedure/templates.
- `test_manifest.py`: exact compiler/export/binding and approved-rubric preservation checks.
- `.gitignore`: excludes generated Python bytecode.

No migration files, approved scenarios, policies or historical results are modified. No hosted validation, mail delivery, normal allocation or operational appeals capability is claimed.
