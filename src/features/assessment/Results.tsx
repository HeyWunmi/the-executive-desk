import { useEffect, useState } from 'react'
import { results, type Result } from './api'
export function ResultView({ result }: { result: Result }) {
  return (
    <section className="panel">
      <h2>
        {result.decision === 'provisional'
          ? 'Provisional pilot result'
          : result.decision === 'pass'
            ? 'Passed'
            : 'Not yet passed'}
      </h2>
      <p>Overall score: {result.score}%</p>
      {result.decision === 'provisional' && (
        <p>
          These rules have not been independently calibrated. This is not a
          validated pass/fail decision.
        </p>
      )}
      <p>
        Scores cover objective workplace actions only. Writing quality, empathy
        and broader professional competence are not numerically assessed. No
        certificate is issued.
      </p>
      <ul>
        {result.missions.map((m) => (
          <li key={m.mission}>
            Mission {m.mission}: {m.score}%
          </li>
        ))}
      </ul>
      <h3>Objective skills</h3>
      <ul>
        {result.competencies.map((c) => (
          <li key={c.skill}>
            {c.skill.replaceAll('_', ' ')}: {c.score}%
          </li>
        ))}
      </ul>
      {result.feedback.map((f) => (
        <p key={f.skill}>
          <strong>{f.skill.replaceAll('_', ' ')}</strong>: {f.summary}{' '}
          {f.evidence_ids.length > 0 && (
            <small>
              Supported by {f.evidence_ids.length} recorded actions.
            </small>
          )}
        </p>
      ))}
    </section>
  )
}
export function Results() {
  const [data, setData] = useState<Awaited<ReturnType<typeof results>>>([]),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true)
  useEffect(() => {
    results()
      .then(setData)
      .catch(() => setError('Results could not be loaded. Refresh to retry.'))
      .finally(() => setLoading(false))
  }, [])
  return (
    <section>
      <h1>Your assessment results</h1>
      {loading && <p role="status">Loading results…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && !data.length && (
        <p>No full-assessment attempts yet.</p>
      )}
      {data.map((a) => (
        <article key={a.id}>
          <h2>Attempt {a.is_test ? 'TEST' : a.attempt_number}</h2>
          <p>{a.status}</p>
          {a.result ? (
            <ResultView result={a.result} />
          ) : (
            <p>Your assessment is not yet fully scored.</p>
          )}
        </article>
      ))}
    </section>
  )
}
