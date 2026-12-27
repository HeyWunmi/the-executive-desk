import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { Desk } from './Desk'
it('keeps briefing untimed and lets a paused demo resume', async () => {
  sessionStorage.clear()
  const user = userEvent.setup()
  render(<Desk />)
  await user.click(screen.getByText('Read the briefing'))
  expect(screen.queryByLabelText('Pause')).toBeNull()
  await user.click(screen.getByText('Start practice'))
  await user.click(screen.getByLabelText('Pause'))
  expect(screen.queryByText('Inbox')).toBeNull()
  await user.click(screen.getByText('Resume practice'))
  expect(screen.getByLabelText('Search mail')).toBeVisible()
})
