import { useState, type ComponentType } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { it, expect } from 'vitest'
import { empty, transition, type Props } from './practice'
import { Schedule } from './Schedule'
function Harness({ Tool }: { Tool: ComponentType<Props> }) {
  const [state, set] = useState(empty)
  return (
    <Tool
      state={state}
      patch={(...args) => set((old) => transition(old, ...args))}
    />
  )
}
const button = (name: RegExp) => screen.getByRole('button', { name })
it('invalidates withdrawn consent and permits a different shared slot', async () => {
  render(<Harness Tool={Schedule} />)
  const user = userEvent.setup()
  await user.click(button(/Request meeting/))
  expect(button(/Confirm invitation/)).toBeDisabled()
  await user.click(screen.getAllByRole('button', { name: /15:00/ })[0])
  await user.click(button(/Request meeting/))
  expect(button(/Confirm invitation/)).toBeDisabled()
  await user.click(screen.getAllByRole('button', { name: /15:00/ })[1])
  await user.click(button(/Request meeting/))
  await user.click(button(/Confirm invitation/))
  await user.click(button(/Notify attendees/))
  expect(button(/Attendees notified/)).toBeDisabled()
})
import { Project } from './Project'
it('tracks dependencies, revised deadline and owner-only completion', async () => {
  render(<Harness Tool={Project} />)
  const u = userEvent.setup()
  expect(screen.queryByRole('option', { name: 'Complete' })).toBeNull()
  await u.click(button(/Cost summary/))
  expect(screen.getByText(/The layout is ready/)).toBeVisible()
  await u.click(button(/Distribution list/))
  await u.selectOptions(screen.getByLabelText('Tracking status'), 'Complete')
  await u.click(button(/Update status/))
  expect(screen.getByText(/13:30.*2 of 5/)).toBeVisible()
})
import { Requests } from './Requests'
it('blocks out-of-scope sharing, access and payment', async () => {
  const log: string[] = []
  const view = render(
    <Requests
      state={{ ...empty, fields: { tab: 'Documents', doc: '1' } }}
      patch={(_, a) => log.push(a || '')}
    />,
  )
  await userEvent.click(button(/Share document/))
  expect(log[0]).toContain('Sharing blocked')
  view.unmount()
  const u = userEvent.setup()
  render(<Harness Tool={Requests} />)
  await u.click(button(/^Expense$/))
  await u.click(button(/Request approval/))
  expect(screen.getByText(/Daniel approved/)).toBeVisible()
  await u.selectOptions(
    screen.getByRole('combobox', { name: /Requested amount/ }),
    '58000',
  )
  expect(screen.getByText('No active approval')).toBeVisible()
})
import { Travel, trip } from './Travel'
it('prices both nights and invalidates a disrupted option and later approval', async () => {
  expect(trip({}).total).toBe(343000)
  expect(trip({ out: '1' }).total).toBe(297000)
  render(<Harness Tool={Travel} />)
  const u = userEvent.setup()
  async function propose() {
    await u.type(screen.getByLabelText('Recommendation for Daniel'), 'Option')
    await u.click(button(/Request trip approval/))
  }
  await propose()
  await u.click(button(/^Flights$/))
  expect(button(/Palm 12/)).toBeDisabled()
  await u.click(button(/Palm 39/))
  await u.click(button(/Sunbird 20/))
  await u.click(button(/^Itinerary$/))
  await propose()
  expect(screen.getByText('Approved')).toBeVisible()
  await u.click(button(/Stay & rides/))
  await u.click(button(/Arch House/))
  expect(screen.getByText('Draft')).toBeVisible()
})
