import { describe, expect, it } from 'vitest'
import {
  validateTarget,
  validateDatabase,
  compareInventory,
} from '../../scripts/staging/contracts.mjs'
const config = {
  staging_ref: 'abcdefghijklmnopqrst',
  staging_origin: 'https://stage.example.test',
  production_refs: ['swvmiyztuxjfhdhbunts'],
  production_origins: ['https://prod.example.test'],
  owner_confirmed_distinct: true,
}
describe('staging safety gates', () => {
  it('requires confirmed distinct targets and rejects production', () => {
    expect(() =>
      validateTarget({ ...config, owner_confirmed_distinct: false }),
    ).toThrow()
    expect(() =>
      validateTarget({ ...config, staging_ref: 'swvmiyztuxjfhdhbunts' }),
    ).toThrow()
    expect(() =>
      validateTarget({
        ...config,
        staging_origin: 'https://prod.example.test',
      }),
    ).toThrow()
    expect(() =>
      validateTarget({
        ...config,
        staging_origin: 'http://stage.example.test',
      }),
    ).toThrow()
  })
  it('binds the database to the confirmed ref and refuses TLS overrides', () => {
    const t = validateTarget(config)
    expect(
      validateDatabase(
        'postgresql://reader:fake@db.abcdefghijklmnopqrst.supabase.co/postgres',
        t,
      ),
    ).toBe(true)
    expect(
      validateDatabase(
        'postgresql://reader.abcdefghijklmnopqrst:fake@aws-0-eu-west-2.pooler.supabase.com/postgres',
        t,
      ),
    ).toBe(true)
    expect(() =>
      validateDatabase(
        'postgresql://reader:fake@db.swvmiyztuxjfhdhbunts.supabase.co/postgres',
        t,
      ),
    ).toThrow()
    expect(() =>
      validateDatabase(
        'postgresql://reader:fake@db.abcdefghijklmnopqrst.supabase.co/postgres?sslmode=disable',
        t,
      ),
    ).toThrow()
  })
  it('never presents an absent migration ledger as an empty database', () => {
    const local = [{ version: '123', sha256: 'fake' }]
    expect(compareInventory(local, null)[0].status).toMatch(/unknown/)
    expect(compareInventory(local, [])[0].status).toMatch(
      /reconcile manual SQL/,
    )
    expect(compareInventory(local, [{ version: '123' }])[0].status).toMatch(
      /verify schema/,
    )
  })
})
