import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SessionProvider, useWorkplace } from './Session'
import type { V3Session, V3Transport } from './api'
const session = {
  runtime: 'v3-foundation-1',
  attempt_id: 'attempt',
  revision: 1,
  mission: 1,
  mission_closed: false,
  token: 'lease',
  tools: { drafts: {} },
} as V3Session
function Probe() {
  const c = useWorkplace()
  return (
    <>
      <span>{c.loading ? 'loading' : 'ready'}</span>
      <span>{c.notice}</span>
      <span role="alert">{c.error}</span>
      <input
        aria-label="Draft subject"
        value={c.draft.subject}
        onChange={(e) => c.setDraft({ ...c.draft, subject: e.target.value })}
      />
      <button
        onClick={() =>
          void c.run('prioritize', { message_id: 'one', priority: 'high' })
        }
      >
        Save
      </button>
      <button onClick={() => void c.retry()}>Retry</button>
      <span>{c.pending ? 'pending' : 'settled'}</span>
    </>
  )
}
function api(): V3Transport {
  return {
    runtime: vi
      .fn()
      .mockResolvedValue({
        runtime: session.runtime,
        attempt_id: session.attempt_id,
      }),
    load: vi.fn().mockResolvedValue(session),
    start: vi.fn().mockResolvedValue(session),
    command: vi.fn().mockResolvedValue({ ok: true, session }),
  }
}
beforeEach(() => sessionStorage.clear())
afterEach(() => cleanup())
describe('V3 shared controller', () => {
  it('retries exactly the persisted command after a lost response', async () => {
    const transport = api()
    vi.mocked(transport.command).mockRejectedValueOnce(
      new Error('Connection lost'),
    )
    render(
      <SessionProvider api={transport} identity="test">
        <Probe />
      </SessionProvider>,
    )
    await screen.findByText('ready')
    fireEvent.click(screen.getByText('Save'))
    await screen.findByText('pending')
    await screen.findByText('Connection lost')
    fireEvent.click(screen.getByText('Retry'))
    await waitFor(() => expect(transport.command).toHaveBeenCalledTimes(2))
    expect(vi.mocked(transport.command).mock.calls[0][0]).toEqual(
      vi.mocked(transport.command).mock.calls[1][0],
    )
    await screen.findByText('settled')
  })
  it('retains unsaved input across provider refresh without inventing a send', async () => {
    const transport = api()
    const first = render(
      <SessionProvider api={transport} identity="test">
        <Probe />
      </SessionProvider>,
    )
    await screen.findByText('ready')
    fireEvent.change(screen.getByLabelText('Draft subject'), {
      target: { value: 'Still composing' },
    })
    first.unmount()
    render(
      <SessionProvider api={transport} identity="test">
        <Probe />
      </SessionProvider>,
    )
    await screen.findByText('ready')
    expect(screen.getByLabelText('Draft subject')).toHaveValue(
      'Still composing',
    )
    expect(transport.command).not.toHaveBeenCalled()
  })
  it('reloads stale revisions while keeping candidate input', async () => {
    const transport = api()
    vi.mocked(transport.command).mockResolvedValueOnce({
      ok: false,
      error: 'stale_revision',
      session: { ...session, revision: 2 },
    })
    render(
      <SessionProvider api={transport} identity="test">
        <Probe />
      </SessionProvider>,
    )
    await screen.findByText('ready')
    fireEvent.change(screen.getByLabelText('Draft subject'), {
      target: { value: 'Keep this' },
    })
    fireEvent.click(screen.getByText('Save'))
    await screen.findByText(/workplace changed/)
    expect(screen.getByLabelText('Draft subject')).toHaveValue('Keep this')
    await waitFor(() => expect(transport.load).toHaveBeenCalledTimes(2))
  })
})
