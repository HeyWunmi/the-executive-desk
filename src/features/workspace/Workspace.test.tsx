import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { expect, it } from 'vitest'
import { Dashboard, Onboarding, Workspace } from './Workspace'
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
  expect(screen.getAllByText('Not yet available')).toHaveLength(4)
  expect(
    screen.getAllByRole('link', { name: 'View mission outline' }),
  ).toHaveLength(4)
  expect(screen.queryByText('Start Assessment')).toBeNull()
  expect(screen.queryByText('WORKSPACE FOUNDATION')).toBeNull()

  await userEvent.click(
    screen.getByRole('link', { name: 'Meet your executive' }),
  )
  expect(
    screen.getByRole('heading', { name: 'Daniel Okafor' }),
  ).toBeInTheDocument()
  expect(
    screen.getByText(/Mission 1 includes a persistent inbox/),
  ).toBeInTheDocument()
})
