import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthPage } from './AuthPage'
const mocks = vi.hoisted(() => ({
  signUp: vi.fn(),
  signInWithPassword: vi.fn(),
}))
vi.mock('../../lib/supabase', () => ({
  authConfigured: true,
  supabase: { auth: mocks },
}))
vi.mock('./AuthProvider', () => ({
  useAuth: () => ({ session: null, loading: false }),
}))
function visit(register = false, initial = '/') {
  render(
    <MemoryRouter initialEntries={[initial]}>
      <Routes>
        <Route path="/" element={<AuthPage register={register} />} />
        <Route path="/workspace" element={<h1>Authenticated workspace</h1>} />
        <Route path="/workspace/inbox" element={<h1>Intended inbox</h1>} />
      </Routes>
    </MemoryRouter>,
  )
}
async function fill(register = false) {
  if (register)
    await userEvent.type(screen.getByLabelText('Full name'), 'Test Candidate')
  await userEvent.type(
    screen.getByLabelText('Email address'),
    'candidate@example.com',
  )
  await userEvent.type(screen.getByLabelText(/Password/), 'long-password')
  await userEvent.click(
    screen.getByRole('button', {
      name: register ? 'Create account' : 'Sign in',
    }),
  )
}
beforeEach(() => vi.resetAllMocks())
describe('configured Supabase auth', () => {
  it('reports confirmation without claiming a session', async () => {
    mocks.signUp.mockResolvedValue({ data: { session: null }, error: null })
    visit(true)
    await fill(true)
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Check your email',
    )
    expect(mocks.signUp).toHaveBeenCalledWith({
      email: 'candidate@example.com',
      password: 'long-password',
      options: {
        data: { full_name: 'Test Candidate' },
        emailRedirectTo: expect.stringContaining('/auth/callback?next='),
      },
    })
    expect(
      screen.queryByText('Authenticated workspace'),
    ).not.toBeInTheDocument()
  })
  it('shows provider errors and permits retry', async () => {
    mocks.signInWithPassword.mockResolvedValue({
      data: {},
      error: new Error('Invalid login credentials'),
    })
    visit()
    await fill()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Invalid login credentials',
    )
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
  })
  it('navigates only when Supabase returns a session', async () => {
    mocks.signInWithPassword.mockResolvedValue({
      data: { session: { user: { id: 'test' } } },
      error: null,
    })
    visit()
    await fill()
    expect(
      await screen.findByRole('heading', { name: 'Authenticated workspace' }),
    ).toBeInTheDocument()
  })
})

it('returns to the intended protected destination after login', async () => {
  mocks.signInWithPassword.mockResolvedValue({
    data: { session: { user: { id: 'test' } } },
    error: null,
  })
  visit(false, '/?next=%2Fworkspace%2Finbox')
  await fill()
  expect(
    await screen.findByRole('heading', { name: 'Intended inbox' }),
  ).toBeInTheDocument()
})

it('rejects an 11-character registration password even on direct form submission', async () => {
  visit(true)
  await userEvent.type(screen.getByLabelText('Full name'), 'Candidate')
  await userEvent.type(
    screen.getByLabelText('Email address'),
    'candidate@example.com',
  )
  const input = screen.getByLabelText(/Password/)
  expect(input).toHaveAttribute('minlength', '12')
  await userEvent.type(input, '12345678901')
  fireEvent.submit(input.closest('form')!)
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'at least 12 characters',
  )
  expect(mocks.signUp).not.toHaveBeenCalled()
})
it('accepts a 12-character registration password and sends the exact confirmation destination', async () => {
  mocks.signUp.mockResolvedValue({ data: { session: null }, error: null })
  visit(true, '/?next=%2Fworkspace%2Finbox')
  await userEvent.type(screen.getByLabelText('Full name'), 'Candidate')
  await userEvent.type(
    screen.getByLabelText('Email address'),
    'candidate@example.com',
  )
  await userEvent.type(screen.getByLabelText(/Password/), '123456789012')
  await userEvent.click(screen.getByRole('button', { name: 'Create account' }))
  expect(mocks.signUp).toHaveBeenCalledWith(
    expect.objectContaining({
      password: '123456789012',
      options: {
        data: { full_name: 'Candidate' },
        emailRedirectTo: `${window.location.origin}/auth/callback?next=%2Fworkspace%2Finbox`,
      },
    }),
  )
})
