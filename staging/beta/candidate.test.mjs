import assert from 'node:assert/strict'
import test from 'node:test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const root = resolve(process.env.CANDIDATE_ROOT, 'candidate')
const { onRequest } = await import(
  pathToFileURL(resolve(root, '_middleware.js'))
)
const { respond } = await import(
  pathToFileURL(resolve(root, 'api/northstar.js'))
)
const site = 'https://the-executive-desk-beta.pages.dev'
const env = {
  NS_ORIGIN: site,
  NS_SERVICE_KEY: 'fixture',
  NS_PUBLIC_KEY: 'fixture',
  NS_RATE_SALT: 'fixture',
}
const route = (path, host = site) =>
  onRequest({
    env,
    request: new Request(host + path),
    next: () => Promise.resolve(new Response('ok')),
  })
test('candidate routes and aliases', async () => {
  for (const p of [
    '/',
    '/workspace/northstar',
    '/register',
    '/auth/callback',
    '/reset-password',
  ])
    assert.equal((await route(p)).status, 200)
  for (const p of [
    '/admin',
    '/policy.mjs',
    '/functions/api/northstar.js',
    '/api/grade',
    '/api/northstar',
    '/assets/index.js.map',
    '/workspace/v3',
  ])
    assert.equal((await route(p)).status, 404)
  assert.equal(
    (await route('/', 'https://hash.the-executive-desk-beta.pages.dev')).status,
    404,
  )
})
const call = (headers, responses) => {
  const request = new Request(site + '/api/northstar', {
    method: 'POST',
    headers: {
      origin: site,
      'CF-Connecting-IP': '192.0.2.2',
      'Content-Type': 'application/json',
      ...headers,
    },
    body: JSON.stringify({
      actor: 'forged',
      name: 'Fixture',
      email: 'example@example.invalid',
      password: 'fixture-example',
      captcha: 'fixture',
    }),
  })
  return onRequest({
    env,
    request,
    next: () => respond({ request, env }, async () => responses.shift()),
  })
}
const bearer = { Authorization: 'Bearer fixture' }
const setup = () => [
  Response.json(true),
  Response.json({ mailer_autoconfirm: false }),
]
test('require same origin, verified user and open gate', async () => {
  assert.equal((await call({}, [])).status, 403)
  assert.equal(
    (await call({ ...bearer, origin: 'https://other.invalid' }, [])).status,
    404,
  )
  assert.equal((await call(bearer, [Response.json(null)])).status, 423)
  assert.equal((await call(bearer, [Response.json(false)])).status, 429)
  assert.equal(
    (await call(bearer, [...setup(), Response.json({}, { status: 401 })]))
      .status,
    401,
  )
  assert.equal(
    (
      await call(bearer, [
        ...setup(),
        Response.json({ id: 'x', email: 'a', is_anonymous: false }),
      ])
    ).status,
    403,
  )
})
test('confirmation required, CAPTCHA rejection surfaced and repeated signup masked', async () => {
  const h = { 'X-Northstar': 'signup' }
  assert.equal(
    (
      await call(h, [
        Response.json(true),
        Response.json({ mailer_autoconfirm: true }),
      ])
    ).status,
    403,
  )
  for (const code of [
    'captcha_failed',
    'user_already_exists',
    'email_exists',
    'new',
  ]) {
    const r = await call(h, [
      ...setup(),
      Response.json({ code }, { status: code === 'new' ? 200 : 400 }),
    ])
    assert.deepEqual(
      await r.json(),
      code === 'captcha_failed'
        ? { code: 'security_check' }
        : { confirm: true },
    )
  }
})
