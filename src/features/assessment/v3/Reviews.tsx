import { useEffect, useState } from 'react'
import { supabase } from '../../../lib/supabase'
export interface V3Review {
  attempt_id: string
  attempt_number: number
  edition: string
  scenario_version: string
  score: number
  status: string
  safety_review: boolean
  coverage_review: boolean
  certification_eligible: false
  missions: {
    mission: number
    title: string
    score: number
    competencies: { name: string; score: number; coverage: boolean }[]
    strengths: string[]
    improvements: string[]
    practice: string
    notices: string[]
    coverage_review: boolean
    safety_review?: boolean
    corrected: boolean
  }[]
}
export function ReviewView({ review: r }: { review: V3Review }) {
  return (
    <article
      className="result-dashboard"
      aria-label={`V3 attempt ${r.attempt_number} performance review`}
    >
      <div className="result-overview">
        <div>
          <p className="eyebrow">
            Attempt {r.attempt_number} · {r.edition} · {r.scenario_version}
          </p>
          <h2>Pilot result — not a certification</h2>
          <p>
            <strong>{r.status}</strong>
          </p>
          <p>
            This diagnostic score describes recorded work. It is not a
            calibrated pass or fail and does not confer certification
            eligibility.
          </p>
        </div>
        <p className="overall-score">
          <strong>{r.score}%</strong>
          <span>Overall diagnostic score</span>
        </p>
      </div>
      {r.safety_review && (
        <p className="notice">
          Review Required: a recorded action raises an authorization concern.
          The numeric score is preserved; it does not override this review. No
          permanent disqualification has been decided.
        </p>
      )}
      {r.coverage_review && (
        <p className="notice">
          Some required evidence could not be assessed reliably. The denominator
          has not been reduced. This is a platform coverage limitation, not a
          finding of candidate negligence.
        </p>
      )}
      <div className="mission-results">
        {r.missions.map((m) => (
          <div key={m.mission}>
            <span>Mission {m.mission}</span>
            <strong>{m.score}%</strong>
            <progress
              aria-label={`Mission ${m.mission} diagnostic score`}
              max={100}
              value={m.score}
            />
          </div>
        ))}
      </div>
      {r.missions.map((m) => (
        <section key={m.mission} className="skill-result">
          <h3>
            {m.title} · {m.score}%
          </h3>
          <p>
            {m.safety_review
              ? 'Review Required'
              : m.coverage_review
                ? 'Incomplete — review needed'
                : 'Provisional diagnostic'}
          </p>
          <ul aria-label={`Mission ${m.mission} competencies`}>
            {m.competencies.map((c, i) => (
              <li key={i}>
                {c.name}: {c.score}%
                {c.coverage ? ' — limited evidence coverage' : ''}
              </li>
            ))}
          </ul>
          {m.strengths.length > 0 && (
            <>
              <h4>Demonstrated strengths</h4>
              <ul>
                {m.strengths.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </>
          )}
          {m.improvements.length > 0 && (
            <>
              <h4>What to practise</h4>
              <ul>
                {m.improvements.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </>
          )}
          {m.notices.map((n) => (
            <p key={n}>{n}</p>
          ))}
          <h4>Next exercise</h4>
          <p>{m.practice}</p>
        </section>
      ))}
    </article>
  )
}
export async function loadReviews(): Promise<V3Review[]> {
  if (!supabase) return []
  const { data, error } = await supabase.rpc('v3_review_history')
  if (error)
    throw new Error('V3 reviews could not be loaded. Refresh to retry.')
  return data ?? []
}
export function V3Reviews({
  load = loadReviews,
}: {
  load?: () => Promise<V3Review[]>
}) {
  const [rows, setRows] = useState<V3Review[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('')
  useEffect(() => {
    let active = true
    load()
      .then((data) => {
        if (active) setRows(data)
      })
      .catch(() => {
        if (active)
          setError('V3 reviews could not be loaded. Refresh to retry.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [load])
  return (
    <>
      {loading && <p role="status">Loading V3 performance reviews…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && !rows.length && (
        <p>No completed V3 reviews are available yet.</p>
      )}
      {rows.map((r) => (
        <ReviewView key={r.attempt_id} review={r} />
      ))}
    </>
  )
}
