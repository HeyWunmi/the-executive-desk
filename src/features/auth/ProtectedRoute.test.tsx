import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { ProtectedRoute } from './ProtectedRoute'
import { safeDestination } from './redirects'
const auth = vi.hoisted(() => ({
  session: null as object | null,
  loading: false,
  error: null as string | null,
}))
vi.mock('./AuthProvider', () => ({ useAuth: () => auth }))
function visit() {
  render(
    <MemoryRouter>
      <Routes>
        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<h1>Private content</h1>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}
it('waits for restoration before rendering private content', () => {
  auth.loading = true
  visit()
  expect(screen.getByRole('status')).toHaveTextContent('Restoring')
  expect(screen.queryByText('Private content')).toBeNull()
  auth.loading = false
})
it('renders an authenticated workspace', () => {
  auth.session = {}
  visit()
  expect(screen.getByText('Private content')).toBeInTheDocument()
  auth.session = null
})
it('fails closed on restoration error', () => {
  auth.error = 'Connection failed'
  visit()
  expect(screen.getByRole('alert')).toHaveTextContent('Connection failed')
  auth.error = null
})
it.each([
  'https://evil.test',
  '//evil.test',
  '/workspace/../../login',
  '/workspace\\evil',
  '/login',
])('rejects unsafe destination %s', (value) => {
  expect(safeDestination(value)).toBe('/workspace')
})
it('preserves workspace destinations', () => {
  expect(safeDestination('/workspace/inbox?tab=all')).toBe(
    '/workspace/inbox?tab=all',
  )
})
