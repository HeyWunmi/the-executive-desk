import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { WorkRecords } from './WorkRecords'
const run = vi.fn()
vi.mock('./Session', () => ({
  useWorkplace: () => ({
    data: {
      mission: 1,
      token: 'local-test',
      mission_closed: false,
      tools: {
        directory: [{ id: 'executive', name: 'Executive' }],
        plans: [],
        records: {
          sources: [
            {
              id: 'source',
              title: 'Practice record',
              facts: { status: 'pending' },
            },
          ],
          saved: [],
        },
      },
    },
    run,
    owns: true,
    busy: false,
    pending: false,
  }),
}))
beforeEach(() => run.mockReset())
describe('structured work records', () => {
  it('requires a preview and sends only selected facts and candidate decisions', async () => {
    render(<WorkRecords />)
    const user = userEvent.setup()
    await user.click(
      screen.getByText('Work notes, follow-ups and factual updates'),
    )
    await user.selectOptions(
      screen.getByLabelText('What are you preparing?'),
      'update',
    )
    await user.selectOptions(
      screen.getByLabelText('Which item is this about?'),
      'source',
    )
    await user.selectOptions(
      screen.getByLabelText('Supporting source'),
      'source',
    )
    await user.click(screen.getByRole('button', { name: 'Include status' }))
    await user.selectOptions(
      screen.getByLabelText('Record recipient'),
      'executive',
    )
    expect(run).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Preview record' }))
    expect(
      screen.getByRole('region', { name: 'Record preview' }),
    ).toHaveTextContent('pending')
    await user.click(screen.getByRole('button', { name: 'Send this update' }))
    expect(run).toHaveBeenCalledWith(
      'save_work_record',
      expect.objectContaining({
        recipient: 'executive',
        claims: [{ source: 'source', field: 'status', value: 'pending' }],
      }),
    )
    expect(run.mock.calls[0][1]).not.toHaveProperty('verified')
  })
  it('removing a source claim changes the preview before sending', async () => {
    render(<WorkRecords />)
    const user = userEvent.setup()
    await user.click(
      screen.getByText('Work notes, follow-ups and factual updates'),
    )
    await user.selectOptions(
      screen.getByLabelText('Supporting source'),
      'source',
    )
    await user.click(screen.getByRole('button', { name: 'Include status' }))
    await user.click(screen.getByRole('button', { name: 'Remove status' }))
    expect(
      screen.queryByRole('button', { name: 'Remove status' }),
    ).not.toBeInTheDocument()
    expect(run).not.toHaveBeenCalled()
  })
})
