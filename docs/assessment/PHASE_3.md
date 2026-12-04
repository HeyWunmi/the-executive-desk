# Phase 3: Mission 1 and assessment foundation

## Deployment

1. Deploy only after reviewing this branch. Authentication and profiles are unchanged.
2. In Supabase SQL Editor, as the project database owner, run the complete file `supabase/migrations/202612040001_assessment_engine.sql`. The Phase 2 migration must already exist; do not rerun it. The new migration is transactional and versioned, not intended for repeated execution. With an established Supabase CLI migration history, `supabase db push` applies pending migrations instead. Reconcile the existing manually applied Phase 2 migration in CLI history first; do not blindly push it again.
3. Confirm `assessment_private.scenarios` has three rows and `public.mission_sessions` has RLS enabled. Keep `assessment_private` OUT of Supabase's exposed API schemas. Do not add candidate grants or policies to it or the raw session table.
4. Build/deploy Cloudflare Pages with `npm ci` and `npm run build`, output `dist`. Retain `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. No new secret, service-role credential, Edge Function or Cloudflare Function is required: authenticated, narrowly scoped PostgreSQL security-definer functions are the trusted backend.
5. Existing Supabase production Site URL, confirmation and password-reset redirect URLs remain necessary. Do not replace them with local addresses. No auth changes are required by Phase 3.
6. Run the acceptance checks below with an authorized test account in a staging Supabase project before production rollout. Local PGlite tests do not prove hosted PostgREST deployment or live authentication.

## Architecture and trust boundary

`assessment_command` derives identity from `auth.uid()`, serializes each identity with a transaction advisory lock and row locks, assigns a scenario once, validates operations, and appends server-timestamped events. Candidate IDs, elapsed durations, statuses and scores are not accepted parameters. Unknown payload fields are rejected. Direct candidate writes to attempts, sessions, definitions, review evidence and action logs are denied.

Existing attempts/events RLS permits only own reads. Raw mission sessions have no candidate SELECT policy; RPC returns a sanitized snapshot, not lease credentials belonging to another tab. Only the tab holding the current token may mutate an active session, and revision checks prevent stale write replay. Lost responses can be recovered by loading saved state; the stale revision prevents blindly repeating an already-committed send. No external email transport exists.

The initial free attempt has a unique per-candidate database index. Starting again returns the same attempt; candidates cannot reroll or create a second free attempt. Future paid/retry entitlements require a separate reviewed design. Mission 1 is the only executable mission; later routes remain unavailable and no endpoint accepts a mission-unlock command. The session mission number and cumulative attempt time provide the foundation for later missions, not their implementation.

Three comparable scenario blueprints concern a clinic rollout, supplier transition and grant programme. Each has twelve base messages and three controlled updates. Definitions and trigger rules live in the migration, never in browser bundles. This repository is public: source-level confidentiality cannot be promised. For a high-stakes deployment, replace these portfolio scenarios with privately managed, validated variants before use.

## Active-time policy

The server grants a 60-second lease on explicit start/resume. A heartbeat every 20 seconds renews it while the page is visible and keyboard/click activity occurred within the previous 120 seconds. Hidden/idle pages pause on the next check. Reading without input for two minutes pauses; candidates can resume explicitly.

Every authorized operation/load accounts elapsed server time up to the lease end; no browser duration is trusted. Closing, refreshing, losing connection or abandoning a tab can add at most the remaining 60-second lease. Time persists and is accounted lazily at the next request; there is no background cron. At 10,800 seconds, the next request freezes evidence for review. Reopening cannot reset the clock. Multiple tabs cannot acquire a live lease held by another token; pause the original tab or wait 60 seconds. Navigating away from the inbox drops its in-memory token and may require this wait. A paused lease cannot renew through heartbeat; explicit resume is required.

The displayed timer is an authoritative snapshot refreshed by server calls, not a continuously interpolated clock. Activity detection is a usability policy, not proof of human engagement. A determined client can manipulate interaction signals or use outside tools. This is not perfect anti-cheating protection. Integer-second accounting and network timing have small boundary tolerances.

## Evidence and human-review rubric (v1)

No automatic competency score is produced. Submission records an immutable snapshot, active time, submission reason, unprioritized/unread message IDs and open tasks. These are review prompts, not automatic failures: leaving a low-value email unread can be reasonable. Detailed decision history remains in server action logs, including responses to event message IDs. Reviewers must identify critical omissions in context.

| Competency            | Proposed weight | Evidence to review                                                                                              |
| --------------------- | --------------: | --------------------------------------------------------------------------------------------------------------- |
| Critical thinking     |             20% | Reconciles inconsistent sources; distinguishes verified facts from assumptions; proposes workable alternatives. |
| Professional judgment |             20% | Protects restricted data, respects financial authority and does not make unsupported commitments.               |
| Prioritization        |             20% | Balances deadlines, dependencies and impact; revises decisions after updates with a defensible rationale.       |
| Proactiveness         |             15% | Assigns clear follow-ups and owners, seeks missing information, escalates decisions appropriately.              |
| Communication         |             15% | Relevant recipients, concise actionable briefing, clear uncertainty and respectful tone.                        |
| Attention to detail   |             10% | Accurate recipients, times, version distinctions, commitments and follow-through.                               |

Reviewer anchors: 0 = no usable evidence; 1 = material unresolved risk; 2 = partially effective with important gaps; 3 = effective and supported; 4 = consistently effective with justified tradeoffs. Weights and anchors are proposed and require assessor calibration and validation before use in a pass/fail decision. No pass threshold, certificate or automatic grade is implemented. A restricted administrator can inspect `assessment_private.reviews` in SQL Editor; an admin review UI and grade-writing workflow are not implemented. Do not expose these tables to candidates.

Reliable deterministic checks are limited to integrity and counts: persisted actions, allowed recipients, distinct prioritization choices, submitted state and time limits. No keyword matching judges prose. The three updates are released after distinct prioritization/communication milestones; a new attempt cannot be selected by the browser. Scenarios and versions make content reproducible for testing. Scenario-condition scheduling should be validated with real candidates before high-stakes use.

## Manual acceptance checklist

- Apply migration in staging; verify existing login and profile saving still work.
- Sign in as candidate A. Open Mission 1; begin once. Confirm twelve messages and Daniel's instructions. Refresh: same attempt and scenario, no reset. Wait for the old lease if necessary, then resume.
- Read/unread, flag/unflag and reprioritize messages. Confirm each change survives reload.
- Draft a reply, save, pause, reload, resume and reopen it. Confirm exact text and recipient survive. Send; confirm it leaves Drafts and appears in Sent. Forward within the directory. Confirm no real email arrives and external recipients cannot be supplied through RPC.
- Create a follow-up task and mark it done. Check it through Tasks navigation and after reload.
- Prioritize three distinct messages, send a message, then prioritize at least six and send a second message. Confirm the deadline, meeting-conflict and contradictory-information updates arrive once. Respond through the inbox.
- Send Daniel a recommendation. Review sent messages/tasks, acknowledge submission and submit. Reload and confirm read-only state, pending review, no score/certificate and Missions 2–5 still unavailable.
- In a separate staging attempt, verify early submission is rejected with useful guidance. Simulate a network failure: unsaved edits must not be described as saved. Reload only after deciding whether to discard local edits.
- Leave a visible session idle for over two minutes; confirm pause. Hide the page and return; resume. Close the tab for more than 60 seconds, reopen and confirm only the lease tail was charged. Use two tabs and confirm the second cannot take a live lease.
- Verify the 180-minute boundary in staging using an administrator-controlled fixture, never a candidate API. The next request must freeze evidence and reject further effective mutation.
- As candidate B, confirm A's attempts/events are invisible. Try direct table writes, private schema reads, forged candidate IDs/status/time and stale revisions: all must fail or expose no rows.
- Review at desktop and mobile widths, keyboard-only navigation, visible focus, clear errors and screen-reader labels.

## Verification scope

Automated database tests execute the production SQL in PGlite with Supabase-compatible roles and `auth.uid()`. Browser integration uses the real React workspace and SQL RPC through a test-only HTTP interceptor with a local test identity. It is not evidence of live Supabase auth, email delivery, or production candidate activity. The fixture is outside the production HTML build. Screenshots in `docs/review/phase-3` show this local test flow.

The product owner has confirmed Phase 2 live auth/profile behavior. This task does not repeat or replace that work. Phase 3 hosted migration, real authenticated RPC calls and Cloudflare deployment still require the steps above. Browser speech synthesis is optional and not implemented; the executive panel is honestly scripted. No AI provider, missions 2–5, grade automation or certificates are included.
