import { act, render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { Assessment } from './Assessment'
import type { Assessment as Snapshot } from './api'
const snapshot: Snapshot = {
  id: 'test',
  status: 'in_progress',
  active_seconds: 12,
  revision: 1,
  token: 'test-lease',
  running: true,
  submitted_at: null,
  state: {
    title: 'Test workspace',
    briefing: 'Prepare a briefing.',
    contacts: [],
    messages: [],
    drafts: [],
    sent: [],
    tasks: [],
    events_released: 0,
  },
}
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})
it('pauses after legitimate inactivity rather than trusting a browser duration', async () => {
  vi.useFakeTimers()
  const execute = vi.fn().mockResolvedValue(snapshot)
  await act(async () => {
    render(
      <MemoryRouter>
        <Assessment execute={execute} />
      </MemoryRouter>,
    )
  })
  await act(async () => {
    await vi.advanceTimersByTimeAsync(140000)
  })
  expect(execute).toHaveBeenCalledWith(
    'pause',
    expect.objectContaining({ token: 'test-lease' }),
  )
  for (const [, payload] of execute.mock.calls)
    expect(payload).not.toHaveProperty('active_seconds')
})
it('reports failed loading honestly with a retry control', async () => {
  const execute = vi.fn().mockRejectedValue(new Error('Connection unavailable'))
  render(
    <MemoryRouter>
      <Assessment execute={execute} />
    </MemoryRouter>,
  )
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Connection unavailable',
  )
  expect(
    screen.getByRole('button', { name: 'Reload saved state' }),
  ).toBeEnabled()
  expect(screen.queryByText('Saved to your assessment.')).toBeNull()
})
