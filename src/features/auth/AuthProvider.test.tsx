import { render, screen, act } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { AuthProvider, useAuth } from './AuthProvider'
const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  unsubscribe: vi.fn(),
}))
vi.mock('../../lib/supabase', () => ({ supabase: { auth: mocks } }))
function Consumer() {
  const { session, loading, error } = useAuth()
  return (
    <p>{loading ? 'Loading' : error || session?.user.email || 'Signed out'}</p>
  )
}
beforeEach(() => {
  vi.resetAllMocks()
  mocks.onAuthStateChange.mockReturnValue({
    data: { subscription: { unsubscribe: mocks.unsubscribe } },
  })
})
it('restores session after mount and unsubscribes on unmount', async () => {
  mocks.getSession.mockResolvedValue({
    data: { session: { user: { email: 'restored@example.com' } } },
    error: null,
  })
  const view = render(
    <AuthProvider>
      <Consumer />
    </AuthProvider>,
  )
  expect(await screen.findByText('restored@example.com')).toBeInTheDocument()
  view.unmount()
  expect(mocks.unsubscribe).toHaveBeenCalledOnce()
})
it('does not overwrite a sign-out event with a stale initial session read', async () => {
  let resolve!: (value: unknown) => void
  mocks.getSession.mockReturnValue(
    new Promise((r) => {
      resolve = r
    }),
  )
  render(
    <AuthProvider>
      <Consumer />
    </AuthProvider>,
  )
  await act(async () => {
    mocks.onAuthStateChange.mock.calls[0][0]('SIGNED_OUT', null)
    resolve({
      data: { session: { user: { email: 'stale@example.com' } } },
      error: null,
    })
  })
  expect(screen.getByText('Signed out')).toBeInTheDocument()
})
