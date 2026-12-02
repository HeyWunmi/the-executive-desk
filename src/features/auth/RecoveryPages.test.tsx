import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AuthCallback, EmailActionPage } from './RecoveryPages'
const mocks = vi.hoisted(() => ({
  resetPasswordForEmail: vi.fn(),
  updateUser: vi.fn(),
  resend: vi.fn(),
}))
vi.mock('../../lib/supabase', () => ({
  supabase: { auth: mocks },
  authConfigured: true,
}))
vi.mock('./AuthProvider', () => ({
  useAuth: () => ({ session: { user: { id: 'candidate' } }, loading: false }),
}))
beforeEach(() => vi.resetAllMocks())
it('requests recovery with the application reset URL and generic response', async () => {
  mocks.resetPasswordForEmail.mockResolvedValue({ error: null })
  render(
    <MemoryRouter>
      <EmailActionPage kind="forgot" />
    </MemoryRouter>,
  )
  await userEvent.type(
    screen.getByLabelText('Email address'),
    'candidate@example.com',
  )
  await userEvent.click(screen.getByRole('button', { name: 'Send email' }))
  expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith(
    'candidate@example.com',
    { redirectTo: `${window.location.origin}/reset-password` },
  )
  expect(await screen.findByRole('status')).toHaveTextContent(
    'If this address is eligible',
  )
})
it('checks password confirmation and submits a matching password', async () => {
  mocks.updateUser.mockResolvedValue({ error: null })
  render(
    <MemoryRouter>
      <EmailActionPage kind="reset" />
    </MemoryRouter>,
  )
  await userEvent.type(screen.getByLabelText('New password'), 'new-password')
  await userEvent.type(
    screen.getByLabelText('Confirm new password'),
    'wrong-password',
  )
  await userEvent.click(screen.getByRole('button', { name: 'Save password' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Passwords must match')
  expect(mocks.updateUser).not.toHaveBeenCalled()
  await userEvent.clear(screen.getByLabelText('Confirm new password'))
  await userEvent.type(
    screen.getByLabelText('Confirm new password'),
    'new-password',
  )
  await userEvent.click(screen.getByRole('button', { name: 'Save password' }))
  expect(mocks.updateUser).toHaveBeenCalledWith({ password: 'new-password' })
  expect(await screen.findByRole('status')).toHaveTextContent(
    'password has been updated',
  )
})

afterEach(() => window.history.replaceState(null, '', '/'))
it('rejects an 11-character password before sending a reset update', async () => {
  render(
    <MemoryRouter>
      <EmailActionPage kind="reset" />
    </MemoryRouter>,
  )
  const input = screen.getByLabelText('New password')
  expect(input).toHaveAttribute('minlength', '12')
  expect(screen.getByLabelText('Confirm new password')).toHaveAttribute(
    'minlength',
    '12',
  )
  await userEvent.type(input, '12345678901')
  await userEvent.type(
    screen.getByLabelText('Confirm new password'),
    '12345678901',
  )
  fireEvent.submit(input.closest('form')!)
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'at least 12 characters',
  )
  expect(mocks.updateUser).not.toHaveBeenCalled()
})
it.each([
  '?error=access_denied&error_code=otp_expired',
  '#error=access_denied&error_code=otp_expired',
])(
  'rejects a failed recovery redirect despite an existing session: %s',
  (suffix) => {
    window.history.replaceState(null, '', `/reset-password${suffix}`)
    render(
      <MemoryRouter initialEntries={[`/reset-password${suffix}`]}>
        <EmailActionPage kind="reset" />
      </MemoryRouter>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('valid recovery link')
    expect(screen.queryByRole('button', { name: 'Save password' })).toBeNull()
  },
)
it.each(['?error=access_denied', '#error=access_denied'])(
  'shows confirmation failures instead of redirecting an existing session: %s',
  (suffix) => {
    window.history.replaceState(null, '', `/auth/callback${suffix}`)
    render(
      <MemoryRouter initialEntries={[`/auth/callback${suffix}`]}>
        <AuthCallback />
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading')).toHaveTextContent(
      'could not be verified',
    )
  },
)
it.each([
  ['/workspace/inbox', 'Inbox'],
  ['https://evil.example', 'Workspace'],
])('allows only safe confirmation destination %s', (next, expected) => {
  render(
    <MemoryRouter
      initialEntries={[`/auth/callback?next=${encodeURIComponent(next)}`]}
    >
      <Routes>
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route path="/workspace/inbox" element={<h1>Inbox</h1>} />
        <Route path="/workspace" element={<h1>Workspace</h1>} />
      </Routes>
    </MemoryRouter>,
  )
  expect(screen.getByRole('heading')).toHaveTextContent(expected)
})
it('resends confirmation to the application callback', async () => {
  mocks.resend.mockResolvedValue({ error: null })
  render(
    <MemoryRouter>
      <EmailActionPage kind="verify" />
    </MemoryRouter>,
  )
  await userEvent.type(
    screen.getByLabelText('Email address'),
    'candidate@example.com',
  )
  await userEvent.click(screen.getByRole('button', { name: 'Send email' }))
  expect(mocks.resend).toHaveBeenCalledWith({
    type: 'signup',
    email: 'candidate@example.com',
    options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
  })
})
