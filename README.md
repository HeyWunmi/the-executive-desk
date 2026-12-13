# The Executive Desk

> **V3 staging preparation:** Follow [Milestone 8](docs/staging/README.md) for current release gates. Historical migration/deploy examples below are not authorization to run them. No live V3 migration, import, allocation or certification is approved by this preparation.

A workplace simulation and competency assessment platform for Virtual Assistants. Phase 2A adds Supabase email authentication, protected candidate routes, editable candidate profiles and a database foundation to the Phase 1 interface. Missions, timers, AI, grading and certificates are not implemented.

## Development

Node 24 LTS and npm are required.

```sh
npm ci
cp .env.example .env.local
npm run dev -- --host 0.0.0.0
```

Set the following in the ignored `.env.local` (never commit credentials):

```dotenv
VITE_SUPABASE_URL=https://swvmiyztuxjfhdhbunts.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<your Supabase publishable key>
```

The existing Supabase client reads these from Vite's environment. In development, restart Vite after changing them. For Cloudflare Pages, configure them in the build environment and rebuild: Vite embeds public configuration at build time, not dynamically at request time. A publishable key is browser-safe; database passwords, secret/service-role keys and OpenAI credentials must never use a `VITE_` name or appear in source control.

Without configuration, authentication submission is disabled with a clear message. Candidate workspace routes always require a Supabase session; there is no anonymous workspace or mock login. An actual configured project and the migration below are required for profiles to load and save.

## Apply the database migration

Migration: [`supabase/migrations/202612020001_auth_foundation.sql`](supabase/migrations/202612020001_auth_foundation.sql).

Apply once to the correct project **before testing registration**. This is a versioned initial migration, not an idempotent setup script. Do not rerun it after successful application.

### Supabase Dashboard (no local database credentials needed)

1. Open project `swvmiyztuxjfhdhbunts` in Supabase Dashboard.
2. Open **SQL Editor → New query**.
3. Copy the entire migration file, including `begin;` and `commit;`, into the editor.
4. Run as the project database administrator. Confirm success; the transaction rolls back on failure.
5. In Table Editor, verify `candidate_profiles`, `assessment_attempts` and `assessment_action_events` exist and RLS is enabled. Existing Auth users should have profiles; new Auth signups create profiles through a trigger.
6. Record this migration as applied in your deployment change log. Dashboard execution does not populate the CLI migration history automatically.

Alternatively, if using Supabase CLI migration management from the start:

```sh
npx supabase login
npx supabase link --project-ref swvmiyztuxjfhdhbunts
npx supabase db push --dry-run
npx supabase db push
```

Use the CLI's secure prompts or supported environment settings; never place secrets in committed files. Review the dry-run against the correct project. Choose one application method. If adopting CLI after Dashboard execution, reconcile the remote migration history first using `supabase migration repair 202612020001 --status applied` only after verifying the exact migration has already succeeded; do not run it a second time. Hosted migration application has not been performed as part of this change.

## Supabase Auth settings

Under **Authentication** in the project Dashboard:

1. Enable email/password provider and public sign-ups. Enable **Confirm email**. Configure password policy (set the Supabase minimum password length to 12 characters to match registration and password reset).
2. Set **Site URL** to the final application origin. During local testing, use the origin you actually open, for example `http://localhost:5173`.
3. Add allowed redirect URLs for that origin:
   - `http://localhost:5173/auth/callback**` (the callback can include a `next` query)
   - `http://localhost:5173/reset-password`
     Add equivalent URLs for the exact production and approved preview origins. If using port 3000, add those exact origins too. Avoid broad production domain wildcards.
4. Keep the confirmation, recovery and signup email templates using Supabase's `{{ .ConfirmationURL }}` link so Auth can verify the token and redirect to the requested page.
5. Configure production SMTP, sender identity and appropriate email rate limits before public use. Default development email delivery restrictions can prevent emails reaching arbitrary candidates.

Registration sends a confirmation email when confirmation is enabled; an unverified signup does not unlock the workspace. `/verify-email` can resend confirmation. Supabase consumes verification/recovery tokens through its configured redirect flow; `/auth/callback` handles missing/expired links and preserves safe workspace destinations. Recovery email opens `/reset-password`; an active recovery session can update its password. Signed-in users can also update their own password there, subject to Supabase's policy. Session restoration and sign-out are handled by the auth provider.

### Live acceptance checklist (requires project configuration)

- Register two separate candidate accounts; confirm both email links. Verify profile triggers created each account's profile.
- Open a protected deep link while signed out; log in and verify return to that route. Refresh and verify session restoration, then sign out and confirm protected content disappears.
- Update each account's full/certificate name and refresh to verify persistence.
- Use forgot-password; open the received recovery link, save a new password, sign out, then sign in with the new password. Test expired/reused links and provider errors.
- With each candidate's normal authenticated JWT, query the tables: only their records should be returned. Cross-account reads should be empty, while assessment inserts/updates/deletes and profile timestamp/ID changes should fail. Do not use an administrator/service-role credential for this check.

## Database security and future API boundary

All three tables enable RLS. Anonymous users have no table privileges. Authenticated users can read only their own profile and attempts, and action events belonging to their own attempts. Candidates can update only `full_name` and `certificate_name`; column-level grants block ownership/timestamp changes. Profile timestamps are controlled by a trigger. The `update_candidate_profile` RPC is security-invoker and derives identity from `auth.uid()` with no candidate ID argument. Profile creation is a narrowly scoped security-definer Auth trigger with a fixed empty search path. Metadata is treated as untrusted display text, never roles or entitlements.

Candidates have no INSERT/UPDATE/DELETE permission on attempts or events. No assessment mutation endpoint is exposed in this phase. Trusted future Cloudflare API operations must validate the bearer token using Supabase Auth, derive the subject from that verified token, check attempt ownership and permitted transitions, validate scenario/action inputs, and derive authoritative timestamps server-side. Never trust candidate IDs, status, elapsed time or completion claims in request bodies. A service-role key belongs only in server-side secret storage, never browser code; the service role bypasses RLS, so authorization checks are mandatory before its use.

Event payloads currently represent candidate-visible evidence. Do not store private grading rules, model prompts, answers or reviewer notes in these readable rows. Add a separate server-only schema/table for future privileged data. PostgreSQL constraints enforce nonnegative active time and basic timestamp/status consistency, but mission sequencing, entitlement, cumulative-time enforcement, idempotency and grading remain future trusted-server responsibilities.

## Commands and tests

| Command                | Purpose                                         |
| ---------------------- | ----------------------------------------------- |
| `npm run dev`          | Vite development server                         |
| `npm run lint`         | Oxlint source/tests                             |
| `npm run typecheck`    | Strict TypeScript checks                        |
| `npm test`             | Component/auth tests and executed SQL/RLS tests |
| `npm run test:watch`   | Interactive Vitest                              |
| `npm run test:e2e`     | Desktop and mobile Chromium browser checks      |
| `npm run build`        | Production build into `dist/`                   |
| `npm run preview`      | Serve production output                         |
| `npm run format:check` | Prettier verification                           |

For browser tests, run `npx playwright install chromium`, or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium` when using the installed cloud browser. The test server uses port 3000. If the npm cache is not writable, use `npm --cache /tmp/npm-cache ci`.

SQL tests execute the actual migration in PGlite (PostgreSQL compiled to WASM) with minimal Supabase auth schema/roles. They exercise real grants, RLS, cross-account reads, RPCs, triggers, blocked sensitive writes and constraints. They do not validate hosted Supabase infrastructure, PostgREST, email delivery or production credentials. Auth component tests mock the Supabase SDK; browser tests validate public routes and anonymous access rejection. GitHub Actions runs lint, typecheck, tests, build and browser tests.

## Architecture and routes

```text
src/
  app/                    Router and route tests
  components/             Shared UI
  data/                   Profile RPC/read adapters, read-only attempt adapter, SQL policy tests
  features/
    auth/                 Session provider, protected-route guard, login/signup, recovery/verification
    profile/              Candidate profile editor
    workspace/            Existing shell, dashboard, onboarding, future mission outlines
    Landing.tsx           Public landing page
  lib/supabase.ts          Environment-gated client
  test/                   Test setup
supabase/migrations/      Versioned database schema and RLS
public/                   Cloudflare Pages SPA redirects and security headers
tests/                    Playwright checks
.github/workflows/        CI
```

Public routes: `/`, `/register`, `/login`, `/forgot-password`, `/verify-email`, `/reset-password`, `/auth/callback` (password changes still require a valid session).

Protected routes: `/workspace`, `/workspace/onboarding`, `/workspace/inbox`, `/workspace/calendar`, `/workspace/chat`, `/workspace/tasks`, `/workspace/documents`, `/workspace/profile`, `/workspace/missions/:missionId`.

The NovaSync brand, responsive navigation and labelled empty states remain. Meet your executive opens onboarding only; no attempt or timer is created. Dashboard progress is an explicit unimplemented assessment state, not fabricated activity.

## Cloudflare

Cloudflare Pages build command: `npm run build`; output: `dist`; Node: 24. Set the public Supabase environment variables before building. `_redirects` supports client-side deep links. No deployment or hosted database changes are performed by this repository. OpenAI, server-side assessment functions, five mission implementations and certificates remain out of scope.

## NovaSync visual identity

The Executive Desk is a NovaSync Solutions product. Shared brand tokens live in `src/styles.css`: white surfaces, midnight plum text/navigation, burgundy actions, rose mauve accents, lavender highlights and minimal champagne decoration. Plus Jakarta Sans is self-hosted through `@fontsource-variable/plus-jakarta-sans`; no Google Fonts request is required.

`src/components/Brand.tsx` uses the approved `public/novasync-official-logo-cropped.png` exactly as supplied on main (705 × 520), preserving its light background, proportions and colours. The brief's `public/novasync-logo.png` filename was not present; no replacement artwork or favicon was generated. The shared component provides the product/parent-company hierarchy across the header, footer and workspace. Authentication screens retain the parent attribution on mobile.

Playwright includes axe WCAG A/AA checks on public/auth screens, logo loading, self-hosted font and white-background assertions, keyboard focus and mobile overflow checks. Protected routes and Supabase/RLS logic remain unchanged. Dashboard visual review uses the existing empty-state components in a temporary local harness, not fabricated candidate data or a public authentication bypass.

## Phase 3 assessment engine

The five-mission assessment now uses deterministic server-side rules with two free full-assessment attempts. Authentication, profiles and historical Mission 1 records are preserved. See [migration, private import, architecture, calibration limits and staging acceptance](docs/assessment/FIVE_MISSIONS.md). Apply only the new forward-only `202612070001_five_mission_rules.sql` after the two already-deployed migrations. Private scenarios are required; the supplied drafts remain test-only and provisional pending independent calibration. The AI worker stays disabled, no OpenAI key is needed, and no certificates are issued.

### V3 backend foundation (draft, not deployed)

See [V3 backend foundation](docs/assessment/V3_BACKEND_FOUNDATION.md) for the versioned RPCs, private evidence boundary, compatibility rules and Milestone 3 prerequisites. The additive migrations contain no private scenarios and enable no allocations. Existing authentication/profile and v1/v2 UI remain unchanged.

Run `npm run test:postgres:docker` for isolated PostgreSQL 16 security/concurrency tests (Docker required). `npm run test:postgres` accepts only an explicitly authorized empty loopback disposable database; never point it at staging or production. No additional frontend credentials are needed.

V3 Milestone 3 development is documented in [V3 workplace integration](docs/assessment/V3_WORKPLACE_MILESTONE_3.md). It is stacked on the unmerged foundation and uses disabled, private versioned content; no live import or deployment is part of this change.

[Milestone 4 project and communication workflows](docs/assessment/V3_MILESTONE_4.md) extend versioned V3 bundles through Mission 4. Existing bundle versions and policies remain unchanged.
