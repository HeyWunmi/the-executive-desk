# Northstar 110 · staging only

Do not install, deploy, invite or retire allocation without separate approval.
Use Node 24, npm ci in the public checkout, and the private companion checkout
outside the public tree. Compare the reviewed commits and SHA256SUMS first.
This directory can also be extracted separately with pg installed.
Never run a bulk migration command. The older bound pilot migration in the
checkout is for clean local databases only.

## Local rehearsal

Set PRIVATE_DIR to the private checkout's absolute workplace110 path.
Install Wrangler 4.177.0 on PATH. Use only disposable data.

    node --test "$PRIVATE_DIR/verification.mjs"
    VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_syntheticfixture node staging/northstar/prepare.mjs "$PRIVATE_DIR"
    npm run preview -- --host 127.0.0.1 --port 3011 --strictPort

In another terminal with Chromium installed for Playwright, run

    NS_WORKER="$PRIVATE_DIR/functions/api/northstar.js" npm run test:postgres:docker

The browser tests intercept requests, emulate Auth and PostgREST, and call
the real Pages handler and PostgreSQL function. No hosted credentials needed.
Never deploy the fixture build.

## Database operator

Review an available staging recovery point. Use a trusted machine with
direct IPv6 access to the staging DB and its verified CA from Supabase.
Set NS_CA to the CA file path and inject NS_DB_PASSWORD privately from a
secret manager. The script fixes the direct TLS hostname, port, user and
database. Stop on TLS failure, a nonmatching dashboard ref, or any failed
check. Do not substitute a pooler, disable TLS or paste raw SQL in the editor.

    cd staging/northstar
    sha256sum -c SHA256SUMS
    node operator.mjs check

Expect PASS check. Only after explicit installation approval run once

    node operator.mjs install-reviewed
    node operator.mjs verify

Expect PASS install-reviewed and PASS verify. These require an empty roster,
run and log, old V3 availability disabled/test-only and retirement still off.
Verification runs both inside the transaction and separately. No migration
ledger inserts. If interrupted before commit PostgreSQL rolls back. If commit
is uncertain run verify only. On any discrepancy freeze invitations, keep
the preview inaccessible and inspect catalog and logs. Never replay partial
DDL or drop tables. Use a separately reviewed corrective migration.

## Private Pages preview

After separate preview approval, use the confirmed staging publishable key
in VITE_SUPABASE_PUBLISHABLE_KEY and rerun prepare.mjs in the public root.
The command creates a restricted private local directory, checks both private
source hashes, builds the SPA and compiles the function. Never upload that
directory as static assets. Keep the generated files outside Git.

Use an isolated preview branch named northstar-internal on the staging Pages
project only. Require Cloudflare Access for approved testers and disable
automatic deploys. Confirm the project production branch is different.
Use preview-only secrets NS_PUBLIC_KEY (staging publishable key) and
NS_SERVICE_KEY (staging service-role JWT). Never prefix them with VITE.
Use a dedicated isolated project instead if unrelated branches can read these
secrets. Do not grant any unreviewed branch staging secrets.
From the private generated directory the separately authorized command is

    wrangler pages deploy dist --project-name the-executive-desk-staging --branch northstar-internal

Confirm that Functions are bundled, the only function route is /api/northstar,
the compiled ref is rmrxjlmwjtlxaqvdsdjb, unauthenticated POST is denied,
and no private file is served. Verify Supabase redirect allowlisting for the
exact Access-protected preview. Stop if any response contains private state.

## Restricted exercise

No identity is invited by installation. After separate roster approval use
only fresh confirmed staging Auth UUIDs with zero prior attempts, pilot
grants and operator roles. An operator must insert one named ns_roster row
per approved UUID, with enabled true and a fixed expiry covering the entire
exercise. Use a parameterized operator transaction and verify row count.
One run per identity. Expiry or setting enabled false blocks all access,
including resume and results. No session or evidence is deleted.
Use /workspace/northstar. Confirm no legacy start, save and reload a draft,
pause and resume, lose a response, open a stale tab, finish all missions,
reopen the review, and check a separate unauthorized identity is denied.
Confirm five sealed reviews and no historical changes. Disable roster access
and remove preview access if any check fails. Do not reset a run.

The global ns_cutover.retired flag defaults false. A separate approved
cutover after validation would set it true to prevent all new legacy inserts.
Roster members are already blocked from legacy starts, even if disabled.
Do not change that global flag during this rehearsal. Prior sessions remain
on their original routes. No public eligibility, certification or pass rule.
