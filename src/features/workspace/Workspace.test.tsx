import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { Dashboard, Onboarding, Workspace } from './Workspace'
vi.mock('../assessment/api', () => ({
  command: vi.fn().mockResolvedValue(null),
}))
it('opens orientation without implying an assessment has started', async () => {
  render(
    <MemoryRouter initialEntries={['/workspace']}>
      <Routes>
        <Route path="/workspace" element={<Workspace />}>
          <Route index element={<Dashboard />} />
          <Route path="onboarding" element={<Onboarding />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
  expect(await screen.findByText('Assessment progress')).toBeInTheDocument()
  expect(
    screen.getAllByText(/Locked until previous mission finishes/),
  ).toHaveLength(4)
  expect(screen.queryByText('Start Assessment')).toBeNull()
  expect(screen.queryByText('WORKSPACE FOUNDATION')).toBeNull()

  await userEvent.click(
    screen.getByRole('link', { name: 'Meet your executive' }),
  )
  expect(
    screen.getByRole('heading', { name: 'Daniel Okafor' }),
  ).toBeInTheDocument()
  expect(screen.getByText(/Five missions combine inbox/)).toBeInTheDocument()
})
