import { describe, it, expect } from 'vitest'
import { naira, travelTime } from './Travel'
describe('fictional travel contract', () => {
  it('formats integer NGN without losing a naira', () =>
    expect(naira(345001)).toContain('345,001'))
  it('uses Lagos date across UTC midnight', () =>
    expect(travelTime('2030-02-06T23:30:00Z')).toContain('7 Feb'))
})
