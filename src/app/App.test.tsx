import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { App } from './App'
import { AuthProvider } from '../features/auth/AuthProvider'
vi.mock('../lib/supabase', () => ({ supabase: null, authConfigured: false }))
function visit(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  )
}
describe('public and protected routes', () => {
  it('links registration from landing', async () => {
    visit('/')
    await userEvent.click(
      screen.getByRole('link', { name: /start your journey/i }),
    )
    expect(
      screen.getByRole('heading', { name: 'Take your seat.' }),
    ).toBeInTheDocument()
  })
  it.each([
    '/workspace',
    '/workspace/profile',
    '/workspace/results',
    '/workspace/missions/1',
    '/workspace/inbox',
  ])('blocks anonymous access to %s', (path) => {
    visit(path)
    expect(
      screen.getByRole('heading', { name: 'Welcome back.' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('navigation', { name: 'Workspace' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Create an account' }),
    ).toHaveAttribute('href', `/register?next=${encodeURIComponent(path)}`)
  })
  it.each(['/login', '/register'])(
    'disables unconfigured auth at %s',
    (path) => {
      visit(path)
      expect(screen.getByRole('status')).toHaveTextContent(
        'Authentication is not configured',
      )
      expect(
        screen.getByRole('button', {
          name: path === '/login' ? 'Sign in' : 'Create account',
        }),
      ).toBeDisabled()
    },
  )
  it('requires a session for password updates', () => {
    visit('/reset-password')
    expect(screen.getByRole('alert')).toHaveTextContent('valid recovery link')
    expect(
      screen.queryByRole('button', { name: 'Save password' }),
    ).not.toBeInTheDocument()
  })
})
