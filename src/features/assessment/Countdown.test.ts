import { it, expect } from 'vitest'
import { remaining } from './Countdown'
import type { Assessment } from './api'
const snapshot = {
  remaining_seconds: 120,
  server_now: '2026-12-04T08:00:00Z',
  deadline: '2026-12-04T08:02:00Z',
  lease_until: '2026-12-04T08:01:00Z',
  running: true,
} as Assessment
it('counts down continuously but never invents time beyond the server lease', () => {
  expect(remaining(snapshot, 10)).toBe(110)
  expect(remaining(snapshot, 1000)).toBe(60)
  expect(remaining({ ...snapshot, running: false, deadline: null }, 30)).toBe(
    120,
  )
})
