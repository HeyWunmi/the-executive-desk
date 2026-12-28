import { generateKeyPairSync, sign } from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
test(
  'staging Access signature and preview scope',
  { skip: !process.env.BETA_ACCESS },
  async () => {
    const { permitted, onRequest } = await import(process.env.BETA_ACCESS)
    const { publicKey, privateKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
    })
    const get = async () =>
      Response.json({
        keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'a' }],
      })
    const env = {
      NS_ORIGIN: 'https://preview.example',
      ACCESS_TEAM: 'fixture',
      ACCESS_AUD: 'stage',
    }
    const encode = (x) => Buffer.from(JSON.stringify(x)).toString('base64url')
    function token(extra = {}) {
      const data =
        encode({ alg: 'RS256', kid: 'a' }) +
        '.' +
        encode({
          iss: 'https://fixture.cloudflareaccess.com',
          aud: ['stage'],
          email: 'a@example.invalid',
          exp: Date.now() / 1000 + 60,
          ...extra,
        })
      return (
        data +
        '.' +
        sign('RSA-SHA256', Buffer.from(data), privateKey).toString('base64url')
      )
    }
    const req = (jwt, url = env.NS_ORIGIN) =>
      new Request(url, { headers: { 'Cf-Access-Jwt-Assertion': jwt } })
    assert.equal(await permitted(req(token()), env, get), true)
    for (const request of [
      new Request(env.NS_ORIGIN),
      req(token({ aud: ['b'] })),
      req(token({ iss: 'other' })),
      req(token({ exp: 1 })),
      req(token() + 'xx'),
      req(token(), 'https://other.example'),
    ]) {
      assert.equal(
        (await onRequest({ request, env, next: () => new Response('allowed') }))
          .status,
        403,
      )
    }
  },
)
