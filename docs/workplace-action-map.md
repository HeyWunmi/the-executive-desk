# Northstar 110 · evidence boundary

The new local edition has one workplace, with no family selector. The earlier V3 evaluator reads registered observations, private evidence and five frozen workplace snapshots. Its historical policies, allocations and timing cannot be reused for this edition. The local adapter preserves ordered commands, separate outcomes, submission cuts, full/partial/missing diagnostics and a separate safety review. It never calls an existing allocation RPC.

| Interaction | Existing concept | Local evidence or gap |
|---|---|---|
| Brief, start, pause, resume, submit, next | session clock and mission cut | Local elapsed clock is illustrative. Ordered submissions freeze each mission. Hosted identity, active-time authority, retries and attempt limits need a reviewed new edition adapter. |
| Search, filters, read, flag, reply, forward, attachments, diary | inbox and source records | Send target, message, disposition and flag intent. Browsing is context only. No inference of verification from opening a file. |
| Day/week and participant inspection, location, request, response, withdrawal, confirm, notify | shared free/busy, scoped consent and change | Recompute conflicts and attendee response from the proposed slot. Notification is a separate command. Views alone have no value. |
| Board, owner contact, tracking status, dependency, notes, deadline | project state and work records | Record task target, status, note, follow-up recipient and report. Recompute authority. No proof of external completion from changing status. |
| Requests, documents, sharing, reminders, approvals, handoff, payment | controlled disclosure and finance | Validate document and recipient, decision amount and prior authorization. Preserve blocked operations. No real disbursement. |
| Flights, accommodation, transfer, compare, recommendation, changed inventory, approval | itinerary revision and pre-purchase withdrawal | Resolve IDs against synthetic inventory. Recompute budget, allowances and scope. No booking state. |
| Team messages and executive updates | recipient, source, sequence and structured claim | Drafts and personal notes stay in tab. Save actual sends. Unrestricted prose needs independent review. No keyword grading. |
| Review, cancellation, reset, jump | immutable boundaries | Local preview can jump/reset. Never use browser storage or preview summaries as trusted hosted history. A scored run requires its own fresh ordered session. |

## Staging gate

1. Review the private policy version, neutral prompts and source parity independently. Inspect alternate, corrected and unsafe runs. Keep certification disabled.
2. Approve a new append-only persistence adapter and server clock, authenticated session ownership, locked revision checks and idempotent retries. Test isolation and replay with disposable data. Preserve resume and historical results for prior editions.
3. Review the staging-only migration and recovery diff separately. Use a fresh isolated preview with a restricted test roster and verify its compiled project binding. Do not point this local harness at Supabase.
4. Only after replacement validation and explicit approval, stop new allocations at all previous entry points, including outstanding unconsumed pilot entitlements. Verify no new starts and continued existing-session access before opening a replacement path. Never delete or rewrite old sessions.

## Reproduce locally

Use Node 24, npm ci and Playwright Chromium. From the public project root run
`node scripts/build-practice.mjs /tmp/Executive-Desk.html`. Open the resulting
file in Chrome for ungraded practice. Refresh in the same tab to resume.
Closing the tab or blocking session storage may lose practice work.

For a supervised synthetic run on a trusted local machine, set PRIVATE_DIR
to the absolute path of the reviewed private workplace110 directory. Run
`node --test "$PRIVATE_DIR/verification.mjs"`, then
`node scripts/workplace-local.mjs /tmp/Executive-Desk.html "$PRIVATE_DIR/policy.mjs" "$(mktemp -d)/run.sqlite"`.
Keep the terminal and local database private. Use all five missions in order
without owner resets. The terminal shows a provisional review after the last
submission. Closing early interrupts collection. The observer cannot restore
a closed browser or enforce real candidate identity. Do not use personal data.
