import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { Profile } from './Profile'
const mocks = vi.hoisted(() => ({
  getProfile: vi.fn(),
  saveProfile: vi.fn(),
  signOut: vi.fn(),
}))
vi.mock('../../data/candidates', () => mocks)
vi.mock('../../lib/supabase', () => ({
  supabase: { auth: { signOut: mocks.signOut } },
}))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    session: { user: { id: 'candidate', email: 'candidate@example.com' } },
  }),
}))
beforeEach(() => {
  vi.resetAllMocks()
  mocks.getProfile.mockResolvedValue({
    full_name: 'Candidate',
    certificate_name: 'Candidate',
  })
})
it('loads and saves only editable names, with no caller identity parameter', async () => {
  mocks.saveProfile.mockResolvedValue({
    full_name: 'Updated',
    certificate_name: 'Candidate',
  })
  render(<Profile />)
  const name = await screen.findByLabelText('Full name')
  await userEvent.clear(name)
  await userEvent.type(name, 'Updated')
  await userEvent.click(screen.getByRole('button', { name: 'Save profile' }))
  expect(mocks.saveProfile).toHaveBeenCalledWith('Updated', 'Candidate')
  expect(await screen.findByRole('status')).toHaveTextContent('saved')
  expect(screen.getByText('candidate@example.com')).toBeInTheDocument()
})
it('does not report success on failed saves', async () => {
  mocks.saveProfile.mockRejectedValue(new Error('Connection failed'))
  render(<Profile />)
  await screen.findByLabelText('Full name')
  await userEvent.click(screen.getByRole('button', { name: 'Save profile' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Connection failed',
  )
  expect(screen.queryByText('Your profile has been saved.')).toBeNull()
})
it('provides retry after load failure', async () => {
  mocks.getProfile.mockRejectedValueOnce(new Error('Load failed'))
  render(<Profile />)
  await userEvent.click(
    await screen.findByRole('button', { name: 'Retry loading profile' }),
  )
  expect(await screen.findByLabelText('Full name')).toHaveValue('Candidate')
})
it('calls real sign-out adapter', async () => {
  mocks.signOut.mockResolvedValue({ error: null })
  render(<Profile />)
  await screen.findByLabelText('Full name')
  await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))
  expect(mocks.signOut).toHaveBeenCalledOnce()
})
