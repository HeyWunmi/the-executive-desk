# V3 workplace: Milestone 3

This branch is stacked on PR #7 at `b4adeb78e18df0e3fe7b69674a000b878b459937`. PR #6 and PR #7 remain unmerged. It adds executable Inbox and Calendar workflows for Missions 1–2; it does not implement final grading, feedback reviews, certificates or Missions 3–5.

## Architecture and security

`202612100001_v3_workplace.sql` adds private workplace state, immutable tool receipts, bounded script execution, sanitized projections and service-only registration. The existing foundation is retained behind revoked wrappers. Existing bundles without a tool contract continue through the foundation functions. Browser roles cannot invoke those bypass wrappers or access private state, bundles, receipts or evidence tables.

The shared session controller uses server revisions and command UUIDs, persists pending commands for exact retry, retains drafts across navigation/refresh, and uses Web Locks plus the existing server lease. A failed response does not mean a failed write: retry uses the original envelope. Submission saves a complete unsaved draft before locking evidence. Drafts are not sent requests. The server still enforces timing and permission even if a browser bypasses its controls.

The UI selects the assigned runtime before mounting legacy assessment routes. Authentication and profile code are unchanged. V3 uses the existing provisional 135-minute timing snapshot; no historical timing is rewritten.

Calendar requests are distinct from approvals and execution. Executive changes require an exact event, proposal revision, old/new interval and unexpired grant. Colleague changes are performed by the scripted owner, never by candidate commands. Invitations recheck all attendees, duration and window. A new event invalidates outstanding proposals and grants. Equivalent timestamp offsets select the same branch. No-slot escalation requires an actual closed window. Client and other restricted events remain protected.

Events release once and persist. Pre-submit review presents previously unreleased information before accepting submission. Expiry does not fabricate replies: unavailable event coverage is recorded separately. Private workplace state is included in immutable mission cutoffs; candidate projections expose only delivered messages, current references and permitted calendar information. Colleague calendar titles and IDs are redacted.

## Private authoring and import

The private companion compiler pins approved commit `e3289796035a283da42bb31421f18804f566b33c` and emits new immutable bundle identifiers. Public code contains only schemas and invented test fixtures. No private compiled file belongs in this checkout.

The importer validates by default, without writing anything:

```sh
node scripts/import-v3-workplace.mjs /private/path/compiled.json
```

The optional `--import-local` mode requires a loopback `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` supplied privately, and `V3_IMPORT_DISPOSABLE=yes`. It calls service-only `v3_register_workplace`. Registration leaves allocation disabled and test-only. There is no remote import mode in this milestone.

The JSON contract is checked by AJV and by a bounded PostgreSQL schema validator. The latter implements only the schema keywords used by this version. Changes require a new contract and matching database schema; it is not a general-purpose JSON Schema engine.

Do not apply this migration or import private content into staging or production under the Milestone 3 authorization. No such operations were performed during development.

## Verification

- Lint and strict TypeScript checks.
- 96 unit tests, including retained drafts, lost-response idempotent retry and stale revisions.
- 18 retained PostgreSQL foundation/security/concurrency tests plus new workplace tests.
- Optional local private tests exercise both families and both initial scheduling approaches, then correct the plan after the disruption.
- Optional browser journey uses actual PostgreSQL handlers through a loopback-only test bridge, not mocked assessment responses. It checks draft autosave/navigation/refresh, sending, a second-tab guard, executive approval and execution, mobile correction through colleague consent, and submission.
- Axe WCAG A/AA scans on desktop Inbox and mobile Calendar, with no horizontal page overflow.
- Existing 10 desktop/mobile Playwright regressions cover public/auth layouts, brand, legacy Mission 1 and the five-mission flow.
- Production build scans for privileged/test-only markers. No source maps or private authoring artifacts are included.

Run the ordinary checks:

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run test:postgres:docker
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium npm run test:e2e
V3_BROWSER_TESTS=1 PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium npm run test:postgres:docker
```

The Docker runner creates only its own random-name, loopback-bound PostgreSQL 16 database and removes it afterward. The optional `V3_PRIVATE_BUNDLES` variable accepts colon-separated private compiled paths for local validation; omit it in public CI. Those tests are explicitly reported as skipped when paths are absent. Browser tests require Chromium; CI installs Playwright's Chromium.

Screenshots use invented content: [desktop Inbox](../review/v3/inbox-desktop.png), [mobile Calendar](../review/v3/calendar-mobile.png). They show the isolated tool test entry, not a live candidate account.

## Limits and Milestone 4 prerequisites

This is local integration validation, not live Supabase or hosted-browser validation. Supabase Auth token transport, hosted redirect settings, RLS through PostgREST and deployment migrations need a separately authorized staging check. Existing auth/profile tests and code are preserved.

Only the bounded communication purposes and calendar operations in this contract have scripted effects. Arbitrary prose does not execute commands; unrecognized requests receive clarification. M1 decisions are attributed replies/evidence, never payment execution authority. Simulated messages never leave the application.

Tools are accessible at `/workspace/v3` and its `/inbox`, `/calendar`, `/references`, `/followups` and `/sent` children. Later missions are deliberately blocked after Mission 2. No final numeric V3 score or pass decision is produced here.

Before Milestone 4: review the stacked PR and private compiler, approve the next immutable content/runtime version, define the remaining tool mutations and handover behavior against the preserved cutoffs, extend evidence-based grading separately from pass eligibility, and authorize any staging migration/import explicitly. Browser compatibility without Web Locks relies on the server lease and may require waiting for the previous lease after refresh. Free-text drafting remains local to the tab until a successful save; browser storage loss cannot recover text that never reached the server.

## Changed-file manifest

- `.github/workflows/ci.yml`
- `README.md`
- `docs/assessment/V3_WORKPLACE_MILESTONE_3.md`
- `docs/review/v3/calendar-mobile.png`
- `docs/review/v3/inbox-desktop.png`
- `package-lock.json`
- `package.json`
- `schemas/v3-tools.schema.json`
- `scripts/check-public-build.mjs`
- `scripts/import-v3-workplace.mjs`
- `scripts/test-v3-postgres.mjs`
- `scripts/validate-v3-tools.mjs`
- `src/app/App.tsx`
- `src/features/assessment/v3/RuntimeBoundary.tsx`
- `src/features/assessment/v3/Session.test.tsx`
- `src/features/assessment/v3/Session.tsx`
- `src/features/assessment/v3/Workplace.tsx`
- `src/features/assessment/v3/api.ts`
- `src/features/workspace/Workspace.tsx`
- `src/styles.css`
- `supabase/migrations/202612100001_v3_workplace.sql`
- `tests/fixtures/v3.html`
- `tests/fixtures/v3.tsx`
- `tests/integration/v3-postgres.test.mjs`
- `tests/integration/v3-tools-fixture.mjs`
