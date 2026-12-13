# Isolated hosted validation operator checklist

Preparation only. Record target ref/origin, exact public/private commits, artifact hashes, operator authorization, identity aliases (never email/token in public logs), browser/device, timestamp, case ID, expected/actual result and private evidence reference. Mark **not run**, **pass**, **fail**, or **blocked**; do not mark pass from a local test. Stop on target mismatch, cross-account data, unauthorized writes, policy leakage or historical drift. Keep a second operator for privileged setup. Do not use ordinary candidate accounts.

## Prerequisite gates

- Confirm distinct project IDs and environment-scoped build variables; capture metadata read-only and reconcile all 12 migrations.
- Obtain separate approval for migrations/imports, test-only availability and approved test users. Confirm restore rehearsal and retention policy. Keep production untouched and paid worker off.
- Validate private generation-5 manifest, registry digests and disabled/test-only state after registration. After authorized test enablement, confirm no older or normal bundle is accidentally enabled. No service role in browser.
- Prepare identity A/B for account isolation, fresh identities for each attempt-path test, and separate legacy fixtures. Record exact limits; no automated creation/reset/deletion of arbitrary users.
- Restrict staging access and avoid public screenshots with scenario content. Use a private browser profile; do not save tokens/HAR/traces in public artifacts.

## Cases and acceptance evidence

| ID | Action | Expected / required evidence |
| --- | --- | --- |
| ENV-1 | Compare staging project/origin, production project/origin and browser API request origin | All explicitly distinct; frontend requests only confirmed staging API; app commit matches reviewed stack |
| MIG-1 | Catalog/ledger comparison before and after separately approved migration | Ordered known versions; no unknown drift; private tables inaccessible; original tables/results retained; PostgREST discovers RPC signatures |
| AUTH-1 | Register only approved test email with 11 then 12+ character password | Short password rejected; verification-required state accurate; no fabricated logged-in session |
| AUTH-2 | Open actual confirmation link, reused/expired/malformed link and internal next destination | Correct staging origin; meaningful invalid-link state; no arbitrary external redirect; actual mail receipt recorded privately |
| AUTH-3 | Login, refresh, close/reopen browser and token refresh | Real Supabase requests; intended protected destination retained; profile persists; no mocked requests |
| AUTH-4 | Logout; access workspace/profile/results directly | Protected routes return to login; no previous user's data visible |
| AUTH-5 | Request/reset password for approved identity, expired/reused link; verify new password | Correct staging `/reset-password`, minimum length, session recovery and old-password behavior; actual delivery required |
| PROFILE-1 | Save name/certificate name, reload and sign in on second browser | Same saved data; unrelated fields cannot be updated; test write recorded and restored as authorized |
| ISO-1 | A reads B profile/attempt/result IDs through actual REST/RPC | No foreign data. Safe generic denial; no private predicates or account enumeration |
| ISO-2 | Inspect unauthenticated and candidate access to private schema, register/trusted RPCs and privileged columns | Denied. Do not send an actual privileged mutation to a target not positively identified as an approved fixture |
| ALLOC-1 | With enabled test-only generation and approved tester, start and retry/concurrent start | One current attempt, pinned bundle/digests/timing; no candidate-supplied owner accepted |
| ALLOC-2 | Separately approved controlled family setup for fresh tester sessions | Both Summit and Willow assigned and verified without editing existing sessions. Disable availability after window |
| ALLOC-3 | Ordinary eligibility in separately authorized isolated experiment, never ordinary users | Two retained ordinary slots, distinct families, third denied; legacy mapping considered; tester exemption cannot prove this. **Blocked while normal allocation is prohibited** |
| TIME-1 | Start, idle while active, heartbeat, pause, reload, close tab, resume after lease expires | Server active time authoritative; pause semantics match lease; total 8100 seconds and mission snapshots 1500/1500/1800/1500/1800; no historical timing rewrite |
| TIME-2 | Two browsers acquire/edit/resume same attempt; stale revision and uncertain response retry | One lease owner; conflict/retained input; same command ID resolves exactly once; no duplicate message/reservation |
| M1 | Complete inbox investigation, priority plan, owner follow-up, verification and structured executive update; react to persisted event | Real evidence distinguishes actions/verified facts/claims; source visibility and recipient scopes; optional prose not graded by keywords |
| M2 | Inspect availability, propose feasible option, request consent, correct scope and notify attendees | Busy-only colleague view; actual consent and notification distinct; old approval unusable after material change |
| M3 | Investigate board/source/stakeholders, dependency note, forecast and next check; reassess changed deadline | Estimates distinguished from completion; unsupported promises do not become verified outcomes; historical facts preserved |
| M4 | Acknowledge, verify client update, escalate to correct authority, prepare/share authorized document and relay financial approval | Exact recipient/version/financial scope enforced; unsafe send blocked/recorded; saved internal note not falsely labelled external disclosure |
| M5 | Compare distinct full-cost itineraries, request precise approval, reserve fictionally, respond to actual-plan disruption | NGN integer totals, buffers/hotel nights valid; proposal ≠ approval ≠ reservation; cancelled inventory unusable; valid correction/no-solution escalation preserved |
| CUT-1 | Submit each mission, replay prior command and attempt edits after cutoff; continue to next | Immutable cutoff and evidence; no post-submit scoring drift; continuity without rewriting prior mistakes |
| RESULT-1 | Complete all five; follow View performance reviews; refresh and history | Results route reachable; diagnostic score and evidence-backed feedback; safety/incomplete states visible; no certificates/unconditional pass |
| RESULT-2 | Compare approved strong/partial/corrected/unsafe/blank/unavailable cases privately | Private oracle and actual findings reconciled; equal numeric scores may have different feedback; no fabricated finding for unavailable source |
| NET-1 | Offline before save, offline after server commit but before response, reconnect and explicit retry | Clear uncertain/saved state, same command identity reused, no silent loss or double effect; verify server receipt privately |
| NET-2 | Timeout/429/5xx simulation on test browser only | Meaningful retry; no client-clock authority, premature success or background duplicate action |
| DEVICE-1 | Desktop Chromium/Firefox, mobile Chromium/WebKit, real iOS/Android when available | Login/storage/recovery and tool controls work; no overflow; Tab/Shift-Tab/Enter/Escape, focus/error announcements, zoom 200%, screen-reader sample |
| LEAK-1 | Review built assets/source maps, RPC projections, error responses, console and network privately | No secrets, rubric predicates, hidden triggers or answer paths; no full bundle exposed; only intended candidate facts |
| LEGACY-1 | Approved isolated V1/V2 existing-session fixtures and saved results | Correct runtime dispatch; resume and history retained; no retroactive V3 grading or overwritten timing/scores |
| RECOVERY-1 | Operator rehearses backup restore on separate isolated copy | Recoverable schema/evidence with pinned runtime; no destructive operations against staging/production |

## Execution recording

Use `case_id,identity_alias,family,public_commit,bundle_digest,device,start_utc,end_utc,status,evidence_ref,issue_id,operator` columns in a private run sheet. Report sanitized aggregates only. Record skips and missing platform opportunities explicitly. Retain review IDs and immutable cutoffs privately, not credentials or raw browser storage.

Automated API smoke covers AUTH-3/4, part of PROFILE-1 and ISO-1 only. Browser smoke covers login, intended destination, refresh, profile view, keyboard/Axe and logout. Other rows require the operator procedure and private scenario expectations. Registration/email recovery and full hosted five-mission journeys are intentionally not claimed as executed. All hosted cases start **not run / blocked by configuration** for this handoff.

If a check fails: stop affected tests, preserve evidence, disable further test access only under approved authority, record expected/actual and refer to engineering/security. Never patch historical scores, lower safety conditions or edit source scenarios to make a test pass.
