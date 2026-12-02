import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { EmailActionPage } from './RecoveryPages'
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
    { redirectTo: expect.stringContaining('/reset-password') },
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
