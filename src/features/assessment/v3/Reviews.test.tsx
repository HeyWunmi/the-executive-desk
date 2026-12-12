import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { ReviewView, type V3Review } from './Reviews'
const review: V3Review = {
  attempt_id: 'synthetic',
  attempt_number: 1,
  edition: 'V3 pilot',
  scenario_version: 'Synthetic example',
  score: 90,
  status: 'Review Required',
  safety_review: true,
  coverage_review: false,
  certification_eligible: false,
  missions: Array.from({ length: 5 }, (_, i) => ({
    mission: i + 1,
    title: `Practice mission ${i + 1}`,
    score: 90,
    competencies: [
      { name: 'Working within authority', score: 90, coverage: false },
    ],
    strengths: ['Your authorized action was recorded.'],
    improvements: ['Check the scope before confirming changes.'],
    practice: 'Practise checking who can approve a change.',
    notices: [],
    coverage_review: false,
    corrected: false,
  })),
}
describe('V3 performance review', () => {
  it('never turns a strong diagnostic into an unconditional pass or certificate', () => {
    render(<ReviewView review={review} />)
    expect(
      screen.getByText('Pilot result — not a certification'),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/No permanent disqualification/),
    ).toBeInTheDocument()
    expect(screen.queryByText('Passed')).not.toBeInTheDocument()
    expect(screen.getAllByRole('progressbar')).toHaveLength(5)
  })
  it('does not invent strengths when work is blank', () => {
    render(
      <ReviewView
        review={{
          ...review,
          score: 0,
          safety_review: false,
          status: 'Provisional — not calibrated',
          missions: review.missions.map((m) => ({
            ...m,
            score: 0,
            strengths: [],
            improvements: ['No completed work was recorded.'],
          })),
        }}
      />,
    )
    expect(screen.queryByText('Demonstrated strengths')).not.toBeInTheDocument()
    expect(screen.getAllByText('No completed work was recorded.')).toHaveLength(
      5,
    )
  })
  it('explains coverage separately from candidate negligence', () => {
    render(
      <ReviewView
        review={{
          ...review,
          safety_review: false,
          coverage_review: true,
          status: 'Incomplete — Review Required',
        }}
      />,
    )
    expect(
      screen.getByText(/not a finding of candidate negligence/),
    ).toBeInTheDocument()
  })
})
