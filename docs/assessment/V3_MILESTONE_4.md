# Milestone 4: project work and professional communication

This implementation is stacked on draft PR #8, baseline `735dc69d9bc8eda0cae55c3c5cf30e5c88615314`. Earlier PRs remain unmerged. No live Supabase migration/import or manual deployment is part of this milestone.

## Executable candidate workflows

Mission 3 adds a Project Board with owner-maintained statuses, due dates, task history and dependencies. Candidates can investigate through simulated conversations, receive attributed replies, save assumptions or source-linked interpretations, correct notes, record downstream risks, create owner follow-ups and send executive updates. A received estimate never becomes completed work. The changed client deadline is a request, not a rewritten task deadline or accepted commitment.

The executive project review carries the real earlier calendar state. A specific delivered approval permits only the configured executive-owned review move; fresh overlap, scope and expiry checks still apply. Candidates cannot complete colleagues' work, alter their due dates, fabricate progress or move their calendar events.

Mission 4 adds document metadata and approved previews, trusted-directory lookup, explicit attachment confirmation, exact-version/recipient checks and simulated sends. Restricted contents never reach candidate projections. Confirmed prohibited sharing after the boundary was presented is rejected, audited and marked for safety review. No final score is produced. Internal metadata-only files are conservatively non-attachable even to internal contacts in this milestone.

Financial requests, received approvals and executor handoffs are separate records. A delivered earlier approval for the unchanged quote carries forward. The candidate may relay it to finance; payment execution and bank edits remain prohibited. Routine and urgent executive channels use structured actions and deterministic replies. Existing factual updates remain in the conversation, and later requests do not falsely claim no earlier acknowledgement.

## Architecture and compatibility

The new additive migration is `supabase/migrations/202612110001_v3_project_communication.sql`. Small private helpers handle mission entry, projection, replies, project actions and events. The existing atomic command gateway dispatches the new actions while retaining authentication, advisory/row locks, expected revisions, lease enforcement, immutable receipts and mission cutoffs.

The private compiler emits a new immutable workplace-2 bundle with a `v3-project-1` extension. It retains the existing workplace-1 tools and scoring policy unchanged. Old bundles still stop after Mission 2. No historical migration, result, score or attempt is rewritten. The same edition, family allocation, two-attempt rules and provisional 135-minute timing remain in force.

The importer now validates the project extension and calls service-only `v3_register_project` when present. JSON-schema validation rejects unknown fields; semantic validation rejects cyclic/unknown dependencies, duplicate IDs, invalid approval actors/scopes, event chronology and internal-document visibility errors. Only the existing explicit disposable-loopback import option is supported. No public scenario content is seeded by migrations.

Candidate state exposes delivered replies, attributed sources and permitted records. It never includes future scripts, conditions, policy rules or private document bodies. Candidate interpretation text is stored separately from the original source and marked `interpretation_verified: false`; future grading must assess the actual claim rather than treating a selected source as proof of correctness.

The frontend reuses the V3 session controller for saves, retries, navigation, refresh and progression. Project tools are under `/workspace/v3/project` and `/workspace/v3/documents`; Inbox is also the conversation/editor surface. Saved work persists across tools. Project note/risk/follow-up forms require explicit save; unsaved form text is not autosaved. Message drafts retain the existing autosave/recovery behavior.

## Validation and security findings

Final local verification passed: lint, strict typecheck, production build, confidentiality scan, 96 unit tests, 32 PostgreSQL/integration checks (including both private test groups and the browser journey), 10 legacy browser tests and 8 private compiler tests. Axe reported no WCAG A/AA violations on the tested desktop/mobile tool screens.

Coverage includes:

- 96 existing unit tests, plus 8 private compiler tests covering both compiler generations and unchanged policies.
- Real PostgreSQL tests retain all earlier security/concurrency journeys and add ownership rejection, unreceived-source rejection, correction history, scoped approvals, boundary-aware restricted-sharing audit, exact-command concurrent attachment retries, immutable submission continuity, timeout coverage and malformed registration checks.
- Both private families run direct and coordinator-assisted investigation paths, with new and carried-forward expense approvals, corrections, document sends, permission violations, urgent responses and submission.
- The browser harness uses actual local PostgreSQL handlers through a loopback bridge, not mocked assessment responses. It now continues through project investigation and document/expense workflows, with desktop/mobile screenshots and Axe WCAG A/AA checks.
- The existing 10 public/legacy desktop/mobile Playwright tests are retained.
- Lint, strict typecheck, production build and confidentiality checks are run separately.

The local checks found and corrected SQL CASE/operator precedence defects before completion. Additional review hardened null/unknown recipient handling, internal-only projection validation and cyclic task registration. Drafting an approval request cannot grant permission. A restricted send remains a rejection and cannot change the numeric diagnostic contract into an unconditional pass. Missing replies or timeout before an event remain distinguishable from candidate negligence.

This is local integration validation, not live Supabase Auth/PostgREST or hosted-environment validation. Simulated replies and directory checks do not represent real stakeholder messages or externally verified identities. No real message or attachment is delivered outside the application.

## Reproduce locally

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run test:postgres:docker
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium npm run test:e2e
V3_BROWSER_TESTS=1 PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium npm run test:postgres:docker
```

The private companion documents `V3_PRIVATE_PROJECTS` and compilation. Public CI omits private paths, so private-only journeys are explicitly skipped there. The Docker harness creates and removes its own empty loopback database. Do not point these commands at staging or production.

Screenshots contain invented public test content: [Project Board, desktop](../review/v3/project-desktop.png) and [Documents, mobile](../review/v3/documents-mobile.png).

## Milestone 5 prerequisites and remaining limits

Review the stacked public/private changes before authorizing the next milestone. Mission 5 requires separately versioned travel records, bounded proposal/budget/buffer commands, scope-specific travel approval and correction rules, and continuity from the preserved project/communication evidence. Final grading, personalized reviews, certificates and paid AI remain unimplemented.

Any staging migration, private import, allocation change or deployment requires separate authorization. Before a hosted pilot, validate Auth/PostgREST behavior and migrations against an isolated staging database and confirm the operator's private bundle entitlement. Browser-only unsaved form text, real email delivery and external identity verification are outside these tests.

## Changed-file manifest

- `README.md`
- `docs/assessment/V3_MILESTONE_4.md`
- `docs/review/v3/documents-mobile.png`
- `docs/review/v3/project-desktop.png`
- `schemas/v3-project.schema.json`
- `scripts/check-public-build.mjs`
- `scripts/import-v3-workplace.mjs`
- `scripts/validate-v3-project.mjs`
- `src/app/App.tsx`
- `src/features/assessment/v3/Project.tsx`
- `src/features/assessment/v3/Session.tsx`
- `src/features/assessment/v3/Workplace.tsx`
- `src/features/assessment/v3/api.ts`
- `src/features/workspace/Workspace.tsx`
- `src/styles.css`
- `supabase/migrations/202612110001_v3_project_communication.sql`
- `tests/fixtures/v3.tsx`
- `tests/integration/v3-postgres.test.mjs`
- `tests/integration/v3-project-fixture.mjs`
