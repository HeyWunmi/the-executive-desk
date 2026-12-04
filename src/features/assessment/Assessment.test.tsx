import { act, render, screen, cleanup, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { Assessment } from './Assessment'
import type { Assessment as Snapshot } from './api'
const snapshot: Snapshot = {
  is_test: false,
  mission_active_seconds: 12,
  mission_limit_seconds: 2100,
  global_limit_seconds: 10800,
  server_now: '2026-12-07T08:00:00Z',
  lease_until: '2026-12-07T08:01:00Z',
  deadline: '2026-12-07T08:34:48Z',
  remaining_seconds: 2088,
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

it('keeps unsaved warnings when automatic draft saving fails', async () => {
  vi.useFakeTimers()
  const active = {
    ...snapshot,
    state: {
      ...snapshot.state,
      contacts: ['daniel@northstar.example'],
      messages: [
        {
          id: '1',
          sender: 'daniel@northstar.example',
          to: 'you@northstar.example',
          subject: 'Test brief',
          body: 'Synthetic instructions.',
          time: '2026-12-07T08:00:00Z',
          read: true,
          flagged: false,
          priority: 'normal',
        },
      ],
    },
  }
  const execute = vi.fn(async (action: string) => {
    if (action === 'draft') throw new Error('Offline: draft not saved')
    return active
  })
  await act(async () => {
    render(
      <MemoryRouter>
        <Assessment execute={execute} />
      </MemoryRouter>,
    )
  })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /Test brief/ }))
  })
  fireEvent.change(screen.getByLabelText('Message', { exact: true }), {
    target: { value: 'Unsaved reply' },
  })
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1600)
  })
  expect(screen.getByRole('alert')).toHaveTextContent('draft not saved')
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
  const count = execute.mock.calls.filter(
    ([action]) => action === 'draft',
  ).length
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5000)
  })
  expect(
    execute.mock.calls.filter(([action]) => action === 'draft'),
  ).toHaveLength(count)
})
