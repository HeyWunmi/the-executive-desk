import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { Orientation } from './Orientation'
import { ResultView } from './Results'
it('practices controls without a network request or assessment attempt', async () => {
  const network = vi.spyOn(globalThis, 'fetch')
  render(
    <MemoryRouter>
      <Orientation />
    </MemoryRouter>,
  )
  await userEvent.click(
    screen.getByRole('button', { name: 'Open practice email' }),
  )
  await userEvent.click(
    screen.getByRole('button', { name: /Create practice task/ }),
  )
  await userEvent.click(
    screen.getByRole('button', { name: 'Save practice meeting' }),
  )
  await userEvent.click(
    screen.getByLabelText('I have reviewed my practice work.'),
  )
  await userEvent.click(screen.getByRole('button', { name: 'Finish practice' }))
  expect(
    screen.getByText(/Practice finished. No attempt was used/),
  ).toBeInTheDocument()
  expect(network).not.toHaveBeenCalled()
  network.mockRestore()
})
it('never labels a test-only passing score as a certification or validated pass', () => {
  render(
    <ResultView
      result={{
        score: 100,
        decision: 'pass',
        test_only: true,
        missions: [],
        competencies: [],
        feedback: [],
        policy_version: 'test',
        certification_eligible: false,
      }}
    />,
  )
  expect(
    screen.getByRole('heading', { name: 'Pilot result — not a certification' }),
  ).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Passed' })).toBeNull()
})
