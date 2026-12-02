# The Executive Desk

An AI-powered Virtual Assistant workplace simulation and competency assessment platform. **Phase 1 implements the product foundation only**: a public site, Supabase-ready account interfaces, and a clearly labelled workspace preview. No real assessment, AI integration, scoring, certificates, or candidate activity is generated.

## Local development

Use Node.js 24 LTS and npm (validated with Node 24.22.3 and npm 11.19.1).

```sh
npm ci
cp .env.example .env.local
npm run dev -- --host 0.0.0.0
```

Keep the variables empty to explore the explicit unconfigured authentication state. The workspace is intentionally a **public UI preview**, not a protected candidate portal. It contains no sensitive data. Authenticated sessions come only from Supabase; there is no mock login or local account database.

| Command              | Purpose                                      |
| -------------------- | -------------------------------------------- |
| `npm run dev`        | Vite development server                      |
| `npm run lint`       | Oxlint source and test checks                |
| `npm run typecheck`  | TypeScript project checks                    |
| `npm test`           | Vitest unit/component tests                  |
| `npm run test:watch` | Interactive unit tests                       |
| `npm run test:e2e`   | Playwright desktop and mobile Chromium tests |
| `npm run build`      | Typecheck and production build into `dist/`  |
| `npm run preview`    | Serve the production build locally           |

Before browser tests, run `npx playwright install chromium`, or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to a compatible installed Chromium executable. In the cloud workspace, `/usr/bin/chromium` is available. If npm's default cache is not writable, use `npm --cache /tmp/npm-cache ci`. Tests use port 3000; keep it free. Unit tests mock both configured and unconfigured authentication independently of local credentials.

## Environment variables and authentication

Set these **public browser configuration** variables in `.env.local` or the Cloudflare build environment:

```dotenv
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-public-publishable-key
```

A Supabase project with email/password sign-up enabled is required for real registration and login. Configure the Supabase Auth Site URL and allowed redirect URLs for the development and production origins. With email confirmation enabled, registration asks the candidate to confirm their email; it does not claim they are signed in until Supabase returns a session. Session restoration and sign-out are supported. Missing configuration disables submission and explains the limitation. Never put service-role credentials, database passwords, or OpenAI keys in `VITE_` variables: Vite embeds these into public assets.

No database schema is needed in Phase 1: only Supabase Auth is used. Before adding candidate data, introduce versioned PostgreSQL migrations, RLS ownership policies, server-side authorisation, and protected routes. Browser route guards alone are not a security boundary. Hidden assessment rules and scoring must remain server-side. Real Supabase connectivity requires credentials and has not been validated by the mock tests.

## Architecture

```text
src/
  app/                   Router, route focus/title handling, route tests
  components/            Shared branding (extend with reusable UI primitives)
  features/
    Landing.tsx          Public product experience
    auth/                Auth provider, registration/login and auth tests
    workspace/           Shell, dashboard, onboarding, tool/mission placeholders
      missions.ts        Public mission outlines only; no scoring rules
  lib/supabase.ts         Environment-gated Supabase client
  test/setup.ts          DOM test setup
  main.tsx               Application providers and entry point
  styles.css             Tailwind v4, design tokens, responsive component styles
public/
  _redirects             Cloudflare Pages SPA route fallback
  _headers               Basic static security headers
tests/                  Playwright browser journeys
```

React + Vite + TypeScript; React Router for navigation; Tailwind CSS v4 through the Vite plugin; Lucide icons; Supabase Auth client; Vitest/Testing Library and Playwright. The design uses deep navy `#172338`, warm ivory `#FAF8F3`, and muted gold `#C8AE7E`. Fonts use system sans-serif and Georgia without third-party font requests. Keyboard focus, labelled fields, mobile navigation, route focus, reduced-motion support, and clear empty states are included.

## Routes

| Route                                                   | Screen                                                                           |
| ------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `/`                                                     | Public landing page                                                              |
| `/register`, `/login`                                   | Registration and sign-in                                                         |
| `/workspace`                                            | Candidate dashboard preview; five mission outlines; empty progress               |
| `/workspace/onboarding`                                 | Introduction to Daniel Okafor, Managing Director of fictional Northstar Advisory |
| `/workspace/inbox`                                      | Email placeholder                                                                |
| `/workspace/calendar`                                   | Scheduling placeholder                                                           |
| `/workspace/chat`                                       | Executive conversation placeholder                                               |
| `/workspace/tasks`                                      | Task management placeholder                                                      |
| `/workspace/documents`                                  | Document placeholder                                                             |
| `/workspace/profile`                                    | Current session or anonymous preview state; real sign-out when authenticated     |
| `/workspace/missions/1` through `/workspace/missions/5` | Future mission outlines; no mission implementation                               |
| Any unknown route / mission ID                          | Clear not-found state and return link                                            |

“Start Assessment” opens onboarding only, with that limitation stated next to the action. No attempt is created, no timer runs, and no progress persists. The proposed 180-minute cumulative active-time limit is informational until a later backend phase. Mission outlines can be inspected in any order in the preview; real sequential unlocking will require authoritative backend state.

## Cloudflare hosting

Deploy as a Cloudflare Pages project with build command `npm run build` and output directory `dist`. Use Node 24 and set the public Supabase variables before building. `public/_redirects` provides deep-link SPA fallback. No deployment is performed by this repository. No server-side functions are needed for Phase 1. Add Cloudflare server-side API functions for future assessment control and OpenAI requests, with secrets held on the server. Do not implement scoring or trusted entitlement checks in the client.

## Scope and next phases

First assessment free is the intended product policy; entitlement enforcement, sequential mission execution, active-time tracking, controlled events, evidence capture, administrator review, AI voice/conversation, and verifiable certificates remain unimplemented. Certificates must only be issued after passing. No fake scores, progress, candidate messages, or activity are seeded. The landing illustration is decorative and explicitly labelled as a preview.
