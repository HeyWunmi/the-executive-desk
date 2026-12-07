# Five-mission rule-based assessment

This change extends merged main `a6dade9` (PR #5). It preserves authentication, profiles, the Mission 1 inbox interactions, the NovaSync identity, and historical pilot records. No live settings, databases or deployments are changed by the PR.

## Implemented flow

Each new full assessment has five sequential sessions: Inbox & Judgment, Calendar & Coordination, Executive Communication, Operations & Problem-Solving, and Executive Judgment & Integration. The current mission combines the existing inbox with a persistent workplace board for meeting intervals, stakeholder/channel decisions, task dependencies/completion and document references. Directory recipients are fictional; messages never leave the simulation. Executive conversation remains scripted, not AI.

Candidates explicitly save workplace records; message drafts retain the existing automatic save. Unsaved board edits block submission and warn before navigation. Every accepted mutation is recorded server-side with the mission number, revision and time. Three controlled changes are released from the assigned private scenario at distinct work milestones, never randomized on refresh. A change can update a workplace description as well as deliver an email. Progression and results are server-authoritative, not determined by the mission URL.

Two ordinary full-assessment slots are enforced with an identity-scoped advisory transaction lock, a database slot constraint and a unique index. The second set must have a different immutable version. A passing result is retained without another ordinary attempt. Authorized test operators may repeat test attempts, including passed attempts; those attempts are labeled and never certificate eligible. An administrator may abandon an active test attempt through the existing audited reset. Candidates cannot enroll operators or reset attempts.

**Migration boundary:** historical `mission1:` pilot attempts are preserved and do not consume either new `suite:` full-assessment slot. Their evidence/reviews and old RPC remain intact. The new result history shows both full attempts; historical pilot reviews remain in their existing backend tables. This is an explicit product transition, not a reset of ordinary full attempts.

## Timing and progression

Existing versioned timing configuration is reused and snapshotted per attempt: 35/30/45/35/35 minutes, 180 total. Server leases cap unacknowledged disconnected time at 60 seconds. Heartbeats, inactivity/visibility pause, revision guards and single-tab coordination are retained. A disconnected candidate resumes the same attempt. Expiry freezes saved evidence and makes that mission terminal; an expired or submitted mission unlocks the next on explicit Continue. Remaining missions each immediately expire on access if the global allowance is exhausted. Results are calculated only after five terminal sessions. A submitted mission cannot be reopened or edited. No requirement to perform a correct action is imposed before submission.

## Scoring and evidence boundary

The public SQL is a generic deterministic predicate interpreter. Confidential policies, criterion explanations, weights, tiers, thresholds and answers live only in the private repository and `assessment_private.suites`. Supported predicates evaluate saved object state with relevant action evidence, specific authorized action payloads, prohibited-action absence, and first-occurrence action ordering. There is no arbitrary SQL execution, text keyword assessment or external model call.

Each criterion takes the highest supported partial-credit tier. Mission scores and an overall points-weighted score are recorded with the immutable policy version. Objective critical failures override an otherwise passing total. Private grade detail retains criterion points, explanations and evidence IDs. Candidates receive only skill aggregates, generic feedback, recorded-action references and mission/overall scores. Writing quality, empathy, persuasiveness and comprehensive professional judgment are **not** inferred from prose. Absence of a prohibited action is not evidence of communication quality.

The result RPC scopes history to `auth.uid()`. Candidate roles cannot write sessions, events, scores, timing, policies or slot counters, or read private rules. API commands reject identity, mission, score and timestamp injection. Functions fix their search path; private schema tables have RLS and no candidate grants. New suite attempts never enqueue AI grading jobs. The existing evaluator remains disabled; no OpenAI key is required.

Grading runs transactionally after the fifth submission, locks the attempt, and stores exactly one result. A scoring exception retains submitted evidence and produces no fake result. Up to three total evaluations may be attempted, including automatic subsequent loads and the service-only audited `retry_rule_grade` RPC. Retakes wait for resolution. After exhaustion, an administrator investigates and authorizes a narrowly scoped repair; there is no candidate retry/reset bypass.

## Apply to staging first

1. Confirm backups and both deployed migration versions: `202612020001_auth_foundation.sql` and `202612040001_assessment_engine.sql`. Do not edit or rerun them.
2. In the **staging** Supabase SQL Editor as database owner, paste and run the entire new `supabase/migrations/202612070001_five_mission_rules.sql` once. It is transactional. Alternatively use your migration pipeline after reconciling its history with previously manual-applied versions; do not blindly push old migrations.
3. Keep `assessment_private` out of API exposed schemas. Retain existing email/password auth and redirect URLs. No new auth provider or redirect setting is needed.
4. Review the new private content branch `feat/five-mission-rule-content` in `HeyWunmi/the-executive-desk-private`. It supplies two new five-mission pilot sets. Previously exposed content is not suitable for secure launch. Private assets currently have `test_only: true` and `policy.validated: false`; ordinary accounts deliberately cannot start them.
5. On a trusted operator machine, supply **server-only** `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` through protected environment secrets. Import each reviewed private JSON with `node scripts/import-suite.mjs /absolute/private/path/to/suite.json`. No private files belong in the public checkout or Pages assets. The importer validates candidate projections, rejects duplicate versions and logs no content/credentials. Never import `tests/fixtures/suites.json` into shared staging or production.
6. Use existing authorized staging test operators to exercise the flow. A tester flag is assigned by a database administrator in `assessment_private.operators`, never via the browser. No artificial live account is created by this implementation.
7. Only after independent content/assessment approval, create **new immutable versions** for ordinary availability (`test_only: false`). A validated pass/fail policy requires explicit independent calibration; do not flip the flag simply to enable a “pass” label. Policy/content versions are insert-only through the importer. Existing attempts must retain their assigned version.
8. Build Pages with `npm ci` and `npm run build`, output `dist`; retain `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Do not put server keys in `VITE_` variables. Leave `EVALUATION_ENABLED=false` and the paid worker disabled. Production migration/import/deploy require the owner's separate release process; this task does none of them.

## Validation and calibration

Automated tests use local PostgreSQL-compatible PGlite, synthetic users and intentionally public toy scenarios. They cover migration execution, five sessions, persisted records/events, grading, partial credit, critical failures, duplicate starts, two slots, scenario variation, cross-account isolation, direct-write rejection, expiry, retries and operator-only testing. Duplicate start calls exercise the lock/constraint path in one embedded connection; real multi-connection contention remains a staging check.

Synthetic benchmark expectations are authored by the engineer: strong 100/pass, partial 80/pass, weak 20/fail, adversarial 80/fail under the **toy** policy. Tests agree with those labels. This is regression coverage, **not independent calibration** and not evidence of real candidate validity. No independent labeled submissions were supplied. Both private sets remain provisional, test-only and unapproved for secure production assessment. Their equivalent difficulty is an authoring hypothesis requiring comparison with independent candidate examples. A separate private calibration checklist records the remaining work.

Local private import smoke checks validate both drafts and a five-mission provisional result without printing private content. Browser tests exercise the actual React workspace against local SQL RPCs, including refresh, autosave, tab exclusion, work-item saves, five submissions and result recovery. They do not claim live Supabase/PostgREST or email delivery validation.

## Manual staging acceptance

- Confirm migration history, auth/profile regression, absence of private schema exposure and absence of secrets/rules in public assets.
- With two approved staging identities, verify isolation of attempts, action events and result history through real PostgREST calls. Attempt direct score, status, timestamp and slot writes; all must fail.
- Start concurrently from two separate devices/connections for one identity. Exactly one full attempt exists; the losing active session must not mutate it. Refresh/close/reopen preserves its scenario and evidence.
- Test message draft autosave and failed-network retry. Test schedule/reference/decision save, dirty-edit submission protection, keyboard access and mobile navigation.
- Complete five missions in order, trigger all controlled updates, pause and resume, then test reduced timing on a new test attempt and real global expiry. Submitted records remain read-only.
- Compare independent strong/weak/adversarial submissions to per-criterion private evidence and results. Record disagreements before approving thresholds or equivalent difficulty.
- Complete a failed ordinary **approved staging** set, retain its result, start the second different set, retain both histories and reject a third. Retake after a pass must not create an ordinary slot. Confirm repeatable authorized tests remain separate.
- Simulate a scoring exception in isolated staging, preserve evidence, retry with authorized service credentials, verify idempotence and three-try exhaustion. Confirm no AI jobs/provider calls or certificates.
- Verify desktop/mobile screenshots against staging with private content kept out of public attachments. Commit only synthetic screenshots.

## Known limits

The workplace is a structured simulation, not a full calendar suite or document editor. Calendar actions use scenario UTC intervals; communication quality is not graded. Work-item edits use explicit Save; email drafts autosave. Skill feedback intentionally avoids detailed answers, so it offers less coaching than a tutor. Automatic completion of remaining globally expired missions occurs when the candidate continues through them. Independent calibration, live multi-device PostgREST testing, accessibility review beyond automated scans, and production rollout are still required. Certificates and live executive AI remain disabled.
