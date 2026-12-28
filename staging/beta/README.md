# Northstar beta staging only

No live changes authorized. Use the public beta branch and private companion 8789b6520d171a634d7a99cf22870879b4134a91. Keep private files outside the public checkout.

1. After separate approval, confirm the SQL Editor dashboard URL contains project rmrxjlmwjtlxaqvdsdjb and the active role is postgres. Check SHA256SUMS. Run the complete 01-Beta-Install.sql once, then 02-Beta-Verify.sql in a new query. Require PASS beta installed closed and PASS beta verified closed. These check the earlier empty Northstar installation and staging pilot markers. Do not replay earlier SQL. Stop on errors. If the editor reports an open failed transaction, roll it back. If commit status is uncertain, use only 02 and inspect the catalog. Leave closed and fix forward. Never delete runs.
2. Use a new isolated Pages Direct Upload project with no Git builds, only trusted deployment administrators, preview branch beta-preview and no production deployment. Configure Cloudflare Access on all preview aliases before uploading. Allow only the staging validation group at the edge. No application roster. Use fail-closed Functions settings. Set preview-only NS_ORIGIN to the exact https branch alias without trailing slash, ACCESS_TEAM to the team slug, ACCESS_AUD to the application audience and NS_PUBLIC_KEY to the staging publishable key. Encrypt NS_SERVICE_KEY (staging service_role JWT) and NS_RATE_SALT (random 32 bytes encoded as hex) as preview secrets. Never use VITE for either. Never log requests or tokens.
3. Require Supabase email confirmation, SMTP, email signup, provider-side Turnstile and Auth rate limits including direct API calls. Disable anonymous sign-in. Restrict Turnstile to the preview host. Allow the exact preview origin callbacks /auth/callback, /auth/callback?next=%2Fworkspace and /reset-password. Check email links stay on staging. Provider settings affect other clients on this staging project. Resolve compatibility with older sign-in flows before changing settings. Access protects Pages only. Check direct Auth signup and existing legacy RPC exposure separately.
4. On a trusted Linux build host with Node 24 set PRIVATE_DIR to the private workplace110 directory. Export only the staging VITE_SUPABASE_PUBLISHABLE_KEY and VITE_TURNSTILE_SITE_KEY for the build. Run from the public checkout.

```sh
npm ci
npm install --prefix /tmp/ns-beta-tools wrangler@4.177.0
export PATH="/tmp/ns-beta-tools/node_modules/.bin:$PATH"
BETA_ACCESS="$PRIVATE_DIR/functions/_middleware.js" node --test staging/beta/access.test.mjs
node staging/beta/prepare.mjs "$PRIVATE_DIR"
```

5. Only after deployment approval, change into the printed private working directory. Confirm the isolated project and Cloudflare account. Run `wrangler pages deploy dist --project-name "$ISOLATED_PROJECT" --branch beta-preview`. Serve only dist. Keep functions and policy outside dist. Check anonymous requests to HTML, assets and API are blocked, alternative aliases fail closed, Access identity works and the API denies starts while closed.
6. Only after explicit test activation approval on the same verified staging project run `update assessment_private.beta_gate set enabled=true where singleton and not enabled returning enabled;` expecting one true row. Check email verification, signup throttles, sign-in, simultaneous starts, all five submissions, pause/reload, immutable feedback, second-account isolation and refusal of another attempt. Close with `update assessment_private.beta_gate set enabled=false where singleton returning enabled;`. Closure blocks reads and saves too. Active clocks continue, so finish or pause before planned closure. Preserve evidence.

No public release from this directory. Require separate approval, isolated release bindings, a reviewed replacement for staging Access, abuse tests, grading calibration and hosted journey evidence.
