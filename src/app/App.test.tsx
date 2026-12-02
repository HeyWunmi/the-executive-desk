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
describe('Phase 1 routes', () => {
  it('links registration from the public landing page', async () => {
    visit('/')
    await userEvent.click(
      screen.getByRole('link', { name: /start your journey/i }),
    )
    expect(
      screen.getByRole('heading', { name: 'Take your seat.' }),
    ).toBeInTheDocument()
  })
  it.each(['/login', '/register'])(
    'does not pretend authentication works at %s',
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
  it('shows five outlines and empty progress, and opens onboarding', async () => {
    visit('/workspace')
    expect(
      screen.getAllByRole('link', { name: /view mission outline/i }),
    ).toHaveLength(5)
    expect(screen.getByRole('progressbar')).toHaveAttribute('value', '0')
    await userEvent.click(
      screen.getByRole('link', { name: /start assessment/i }),
    )
    expect(
      screen.getByRole('heading', { name: 'Meet your executive.' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Missions, timers, unexpected events/),
    ).toBeInTheDocument()
  })
  it('rejects unknown mission IDs without showing a mission', () => {
    visit('/workspace/missions/99')
    expect(
      screen.getByRole('heading', { name: 'Mission not found' }),
    ).toBeInTheDocument()
  })
  it('makes anonymous profile status explicit', () => {
    visit('/workspace/profile')
    expect(
      screen.getByText('You’re exploring a public preview.'),
    ).toBeInTheDocument()
  })
  it('has a useful unknown-route fallback', () => {
    visit('/missing')
    expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute(
      'href',
      '/',
    )
  })
})
