import { render, screen } from '@testing-library/react'
import { MemoryRouter, Outlet } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { App } from './App'
const rpc = vi.hoisted(() =>
  vi.fn(async (name: string) => ({
    data: name === 'assessment_runtime' ? { runtime: 'v3-foundation-1' } : [],
    error: null,
  })),
)
vi.mock('../lib/supabase', () => ({ supabase: { rpc }, authConfigured: true }))
vi.mock('../features/auth/AuthProvider', () => ({
  useAuth: () => ({
    session: { user: { id: 'synthetic' } },
    loading: false,
    error: null,
  }),
}))
vi.mock('../features/workspace/Workspace', () => ({
  Workspace: () => (
    <main id="main-content">
      <Outlet />
    </main>
  ),
  Dashboard: () => null,
  Onboarding: () => null,
}))
vi.mock('../features/assessment/api', () => ({ results: async () => [] }))
it('keeps V3 results/history reachable without redirecting to the inbox', async () => {
  render(
    <MemoryRouter initialEntries={['/workspace/results']}>
      <App />
    </MemoryRouter>,
  )
  expect(
    await screen.findByRole('heading', { name: 'Your assessment results' }),
  ).toBeInTheDocument()
  expect(
    await screen.findByText('No earlier-version full-assessment results.'),
  ).toBeInTheDocument()
  expect(rpc).toHaveBeenCalledWith('v3_review_history')
  expect(rpc).not.toHaveBeenCalledWith('assessment_runtime', expect.anything())
})
