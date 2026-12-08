# Phase 3 pilot deployment and acceptance

Historical PR #5 documentation. Those migrations are now deployed: do not rerun or edit them. For current changes use [the forward-only five-mission guide](FIVE_MISSIONS.md).

PR #5 builds on the merged Phase 2 authentication/profile foundation. This is pilot infrastructure, not a calibrated certification system. No certificates are issued.

## Three separate deployments

### 1. Public application and database structure

At the time of PR #5, the initial installation used `supabase/migrations/202612040001_assessment_engine.sql` ONCE after the existing Phase 2 migration. In Supabase SQL Editor, execute the complete file as database owner. It is transactional. Do not rerun Phase 2. An already-applied earlier PR #5 draft needs an explicit database upgrade, not rerunning this CREATE migration; stop and report that situation.

Keep `assessment_private` out of Supabase API exposed schemas. Anonymous/candidate roles have no grants to its tables; all tables have RLS. Authenticated candidates can only call their assessment command and the administrator-gated reset function. Only `service_role` can import content, configure timing, or operate grading jobs. Definer functions fix `search_path` and never accept a candidate identity for normal assessment operations. Existing auth/profile policies are unchanged.

Build Cloudflare Pages with `npm ci`, `npm run build`, output `dist`. Retain `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`; they are the ONLY frontend Supabase configuration. Keep existing auth redirect URLs. No privileged key, private GitHub token, scenario definition or grading rubric belongs in Pages frontend variables or assets.

The migration ships ZERO scenarios and fails closed until private content is imported. Synthetic fixtures in `tests/fixtures/scenarios.sql` are for automated tests only and are never migration seeds or production assets.

### 2. Private scenario import

Private authoring lives in `HeyWunmi/the-executive-desk-private`, branch `feat/phase-3-private-authoring`. Three new test-only pilot drafts are supplied there for review, not approved production content. Previously published scenarios are archived there as compromised references. Removing them from the public branch does not erase public Git history or make those scenarios confidential again.

On a trusted operator machine/private CI runner:

1. Review the private JSON asset. Contract: `{version, test_only, content, rubric}`. `content` contains only `title`, `briefing`, `contacts`, `messages`, `events`. Messages contain `id,sender,to,subject,body,time,read,flagged,priority`. Supply 12–40 base emails and exactly three events, unique IDs, and fictional `.example` contact addresses. Hidden solutions belong only in the rubric, never content.
2. Supply `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` through protected environment secrets. Do not paste the credential in command arguments, log payloads or use a `VITE_` prefix.
3. Run `node scripts/import-scenario.mjs /absolute/private/path/to/scenario.json` from the public checkout. Repeat for each private asset. The RPC validates the candidate content shape, rejects duplicate versions and audits the import. It does not print content or credentials.
4. Test-only imports are assigned only to database-authorized test accounts. Ordinary candidates get a clear unavailable error until an approved non-test version exists.
5. After assessor calibration, create an explicitly approved NEW version with `test_only:false`. Existing attempts keep their scenario, rubric and timing versions. Never update an existing version's contents in place. To stop new assignment, a database owner may run `update assessment_private.scenarios set enabled=false where version='<retired-version>';`. Preserve retired rows for existing evidence.

Private GitHub visibility is only one layer: protect collaborators and CI environments, use least-access operator workflows, retain database privileges, and prevent private paths from entering public builds. Service-role credentials are highly privileged; store them only with the importer/evaluator, rotate and audit them, and never expose them to a browser.

### 3. Automated evaluation worker

`server/worker.ts` is a separate Cloudflare scheduled Worker. The public source defines the protocol and validation; confidential grading instructions, weights, thresholds and permitted context come from the imported private rubric. No model request is made unless explicitly enabled.

Required worker variables:

| Variable                    | Placement            | Purpose                                                              |
| --------------------------- | -------------------- | -------------------------------------------------------------------- |
| `SUPABASE_URL`              | Worker configuration | Project HTTPS URL                                                    |
| `SUPABASE_SERVICE_ROLE_KEY` | Worker secret        | Claim/finish private jobs; never frontend                            |
| `OPENAI_API_KEY`            | Worker secret        | Model API authentication                                             |
| `OPENAI_MODEL`              | Worker configuration | Explicit model ID supporting Chat Completions structured JSON schema |
| `EVALUATION_ENABLED`        | Worker configuration | Default `false`; set `true` only after staging validation            |

Using an authenticated Cloudflare CLI, run `npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY --config server/wrangler.toml` and `npx wrangler secret put OPENAI_API_KEY --config server/wrangler.toml`. Configure URL/model in the Worker deployment environment, then `npx wrangler deploy --config server/wrangler.toml`. Keep the enable flag false until credentials, imports and fixtures are verified. Do not deploy this entry as a Pages frontend bundle. Its HTTP handler returns 404; grading runs by cron, not public requests.

The cron claims at most one job every two minutes. Jobs are unique per attempt, claims are locked/fenced for five minutes, retries back off and stop after three attempts. Stale workers cannot overwrite a newer claim or a completed result. Provider 429/5xx and malformed/unsupported responses retry within budget; exhausted jobs and low-confidence responses enter an exception queue. Inspect `assessment_private.grading_jobs` as an authorized administrator. Routine valid evaluations complete automatically; exceptions need investigation/review, not fabricated grades. An exception dashboard and production alerting integration are not yet built.

The provider receives trusted rubric instructions separately from untrusted scenario/evidence text. No tools are enabled. Responses must cover the seven competencies exactly once, use bounded ratings/confidence and cite real action IDs with exact evidence excerpts. Unknown or invented references, missing evidence, duplicate competencies, malformed structures and snapshot/action mismatch are rejected. The server recomputes weighted scores and decisions using private policy; it never accepts an AI-provided overall score. Low confidence becomes an exception. Model/rubric/scenario versions and deterministic checks are retained with the result. All results currently have `certification_eligible:false`, including test attempts.

Deterministic checks verify recorded sends, task completion, submission integrity and configured prohibited forwarding of identified messages to unauthorized recipients. They do NOT claim to detect every confidentiality breach in free-form prose. Semantic reasoning and confidentiality discussion remain model evidence requiring calibration. Prompt separation, no tools and citation validation reduce injection risk but cannot guarantee semantic resistance to adversarial writing. A citation proves an action exists, not that a model's interpretation is correct. Benchmark against independently labeled examples and adversarial inputs before treating decisions as consequential.

Usage costs: each job can use up to three model calls. Each request is capped at 4,000 completion tokens and a 200,000-character serialized job budget; actual input tokens depend on content/model. Estimate cost using the selected model's current input/output prices multiplied by job volume and retry rate. Add Cloudflare Worker and Supabase usage. No fixed price or live cost is asserted. Set provider project spend/rate limits before enabling cron; lower evidence/output budgets if required. Evidence contains candidate writing: review provider retention/privacy terms before live use.

## Timing, navigation and autosave

Pilot allocations are 35/30/45/35/35 minutes (180 total). `configure_assessment_timing` is service-only, validates five positive allocations summing to the global budget and audits changes. Each attempt snapshots the policy; later config edits cannot move its goalposts. `mission_sessions.active_seconds` tracks mission time separately from cumulative attempt time. Both bounds cap charging; reaching either freezes saved Mission 1 evidence and queues grading. Mission 1 cannot consume future allocations.

The database issues a 60-second activity lease, capped at both remaining budgets. A visible, recently active assessment page sends a heartbeat every 20 seconds. Keyboard/click inactivity over two minutes or a hidden page pauses on the next check. Reading without interaction can therefore pause; resume is explicit. Closed/disconnected pages can charge only the remaining lease tail. Refresh does not reset clocks. Accounting and expiry are lazy on the next request, with integer-second tolerances; no background database timer is claimed.

The countdown uses server `deadline`, `server_now`, `lease_until` and a monotonic browser clock to interpolate between responses. It cannot count past the last authorized lease while disconnected. Warnings appear at five minutes and one minute. Server limits, not the visual clock, enforce expiry.

On supported browsers, Web Locks allow one same-origin assessment tab to edit. Session storage retains only the per-user lease credential for refresh/navigation; never assessment answers or grades. The server separately checks its lease token and optimistic revision, serializes operations and rejects stale writes. A second tab remains read-only until the first releases its browser lock, then automatically acquires tab access. Browsers without Web Locks fall back to the server lease and may wait up to 60 seconds after refresh. Storage/lock APIs are usability safeguards, not a replacement for server authorization. A malicious client sharing its own bearer credentials cannot be treated as distinguishable humans. No perfect anti-cheating protection is claimed.

Draft text/recipient/mode autosave after 1.5 seconds of quiet while the session is active. Empty draft text removes the saved draft. Priority/read/flag/task mutations save immediately through RPC. A failed autosave keeps the dirty flag and pauses automated retry until another edit or explicit Save draft; refresh and in-app link navigation warn about unsaved work. Closing before the debounce finishes may lose those unsaved edits if the warning is ignored. Paused sessions do not autosave. Other workspace navigation retains the lease credential so returning need not wait for expiry; while away, no renewal occurs and only the lease tail can be charged.

## Authorized test mode

Using database-owner SQL only, enroll an existing authorized account:

```sql
insert into assessment_private.operators(user_id,tester,administrator)
values ('<authorized-test-user-uuid>',true,false);
-- Separately enroll a trusted admin (do not make public candidates admins):
insert into assessment_private.operators(user_id,tester,administrator)
values ('<trusted-admin-uuid>',false,true);
```

Tester status is never taken from user-editable auth metadata or request parameters. Test attempts are visibly marked, excluded from the ordinary free-attempt index, remain isolated by candidate RLS and cannot receive certification. An authenticated administrator may call `reset_test_assessment` with the enrolled test candidate UUID. It abandons only test attempts, releases leases and writes an audit row; it does not delete historical evidence or reset ordinary candidates. The next start creates a new test attempt. There is no public toggle or reset button. Revoke enrollment through database-owner SQL when testing ends.

## Acceptance checklist

- Apply the revised migration to a fresh staging Phase 2 database. Existing registration/login/profile saving must remain functional. Confirm zero scenarios and denied candidate reads of every private table.
- Import reviewed private test-only drafts with the privileged script. Verify ordinary candidates cannot start from test-only content and cannot invoke importer, timing config or grading RPCs.
- Enroll test/admin accounts. Start as tester: visible test label, 35-minute countdown, one scenario across refresh. Reset as admin, confirm new ID and audit row; non-admin reset and ordinary-candidate reset must fail.
- Open a second tab: editing blocked. Navigate inbox → tasks → inbox and refresh in the original tab: no unnecessary lease wait on supported browsers. Verify stale revision/token requests cannot mutate work.
- Type a draft and wait for save confirmation without clicking Save. Refresh and reopen: text/recipient/mode persist. Clear a draft and verify deletion. Disconnect during autosave: error, dirty warning, no false save; reconnect and explicitly retry.
- Check priority/flag/read/task persistence. Complete controlled progress to release all updates, respond, submit and confirm saved work becomes immutable.
- In administrator-created staging fixtures, approach five minutes/one minute/zero remaining; verify warnings, local countdown and server freeze at 35 minutes. Confirm global time cannot exceed 180 minutes and later allocations remain reserved. Change policy: existing attempt unchanged, new attempt uses new values.
- Test idle/hidden pages, close/reopen and offline lease expiry. Verify no browser duration or forged timing config is accepted.
- Enable a staging evaluator with real secrets/model only after privacy/cost review. Confirm one queue claim, valid result and recorded versions. Test unsupported citations, prompt injection, provider throttling/refusal/timeouts and stale worker completion. These must not silently produce grades.
- Verify public build contains no private scenario/rubric strings or secrets. Check desktop/mobile keyboard navigation and accessibility. Confirm no certificates and no executable Missions 2–5.

## Readiness boundaries

Implemented/tested locally: migration, RLS/privileged operations, timing and test-account controls, candidate actions/autosave, queue fencing/retries, provider adapter and structured validation. Public browser tests use a synthetic fixture and real SQL in PGlite, not hosted Supabase or real AI.

Pilot-only: all timing allocations, new private authoring drafts, rubric weights/thresholds, model-supported competency decisions and deterministic breach coverage. These require assessor calibration, adversarial testing and cohort validation.

Unverified/incomplete: hosted migration/imports, actual model responses/cost, Cloudflare cron deployment, production alerting/exception UI, validated consequential grading, certification and Missions 2–5. The private branch is supplied without merging or a new PR. No production configuration was modified.
