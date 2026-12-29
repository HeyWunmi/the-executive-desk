# Isolated candidate release

Pending hosted validation. Do not run migrations. The signup limiter fix in this branch is already installed according to the operator. Keep the authenticated preview, existing projects and historical results untouched.

1. In the staging Cloudflare account create a **new** Direct Upload Pages project named `the-executive-desk-beta`, default branch main. Stop on any collision or hostname substitution. Set Pages Functions to fail closed. No Git auto-deploys, preview secrets, wildcard routes, admin functions or Access login on this candidate site. Only trusted operators may upload Functions. Use the new project's default environment only. Set NS_ORIGIN to https://the-executive-desk-beta.pages.dev and NS_PUBLIC_KEY to the staging publishable key. Encrypt NS_SERVICE_KEY (staging service role only) and NS_RATE_SALT (fresh random secret). Never put either in build inputs.
2. In staging Supabase rmrxjlmwjtlxaqvdsdjb verify email confirmation, signup availability, Turnstile enforcement, Auth limits and custom SMTP with verified sender, SPF/DKIM and adequate delivery limits. Preserve existing redirects and widget hosts. Add the new host to the existing Turnstile widget and allow only the required new HTTPS redirects at /auth/callback, /auth/callback?next=%2Fworkspace and /reset-password. Verify templates use ConfirmationURL. Check direct Supabase access with a fresh account for unintended legacy eligibility before inviting users.
3. From this reviewed public branch in a trusted Linux workspace with Node 24, GitHub and Wrangler authentication, run the following with the two public values exported as VITE_SUPABASE_PUBLISHABLE_KEY and VITE_TURNSTILE_SITE_KEY. Never publish the private working directory or Worker build. Confirm account 43db0ce536166f0fb2a9aa6241be3f90 and the new project's identity before upload.

```sh
set -eu
gh repo clone HeyWunmi/the-executive-desk-private ../ns-private -- --single-branch --branch feat/northstar-public-candidate
git -C ../ns-private checkout --detach f7ed874277158ac70c913b8671c924423a81d821
npm ci
tools=$(mktemp -d)
npm install --prefix "$tools" wrangler@4.177.0
export PATH="$tools/node_modules/.bin:$PATH"
export CLOUDFLARE_ACCOUNT_ID=43db0ce536166f0fb2a9aa6241be3f90
wrangler whoami
wrangler pages project list
CANDIDATE_ROOT=../ns-private/workplace110 node --test staging/beta/candidate.test.mjs
node staging/beta/prepare.mjs ../ns-private/workplace110 candidate
```

From the printed temporary directory containing functions and dist, run only for the new project

```sh
wrangler pages deploy dist --project-name the-executive-desk-beta --branch main
```

4. With the gate closed check anonymous landing, denied deployment aliases, denied /policy.mjs, /api/grade, source maps, missing and forged bearer, wrong origin, CAPTCHA failures, throttling and closed assessment. Check real new mailbox signup, delivery, resend, verification, repeated signup privacy, reset and session recovery. Record only status codes, timestamps and test aliases. Stop on any failure. Require separate owner approval before opening the gate. Then verify five submissions on desktop and mobile with separate new identities, pause, refresh, timeout, duplicate start, private feedback and cross-account denial. Do not distribute until these pass.
5. Emergency close in staging SQL Editor only after confirming project rmrxjlmwjtlxaqvdsdjb. Run `update assessment_private.beta_gate set enabled=false where singleton returning enabled;` and expect one false. Check denied starts. This preserves attempts and does not guarantee timers stop. Restrict the new site with Access to close the candidate UI. Registration is independent and direct Supabase Auth remains subject to shared settings.
