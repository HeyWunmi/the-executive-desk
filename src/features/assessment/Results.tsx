import { V3Reviews } from './v3/Reviews'
import { useEffect, useState } from 'react'
import { results, type Result } from './api'
const skillNames: Record<string, string> = {
  prioritization: 'Choosing priorities',
  coordination: 'Coordinating people and meetings',
  authorization: 'Working within your authority',
  execution: 'Following through in the right order',
  record_accuracy: 'Keeping records accurate',
}
export function ResultView({ result }: { result: Result }) {
  const pilot =
    result.is_test || result.test_only || result.decision === 'provisional'
  return (
    <section className="result-dashboard" aria-label="Assessment result">
      <div className="result-overview">
        <div>
          <p className="eyebrow">ASSESSMENT RESULT</p>
          <h2>
            {pilot
              ? 'Pilot result — not a certification'
              : result.decision === 'pass'
                ? 'Passed'
                : 'Not yet passed'}
          </h2>
          <p>
            {pilot
              ? 'Use this result to review your work. It is not an independently validated pass or fail.'
              : 'This result covers the objective actions measured in this assessment. No certificate is issued.'}
          </p>
        </div>
        <p className="overall-score">
          <strong>{result.score}%</strong>
          <span>Overall score</span>
        </p>
      </div>
      {result.safety_review_required && (
        <p className="notice">
          A required safety condition was not met in mission(s){' '}
          {result.safety_review_missions?.join(', ') || 'shown below'}. Review
          your recorded decisions against the instructions before another
          attempt. A high score does not override a safety failure.
        </p>
      )}
      <h3>Your five missions</h3>
      <div className="mission-results">
        {result.missions.map((m) => (
          <div key={m.mission}>
            <span>Mission {m.mission}</span>
            <strong>{m.score}%</strong>
            <progress
              aria-label={`Mission ${m.mission} score`}
              max={100}
              value={m.score}
            />
          </div>
        ))}
      </div>
      <h3>What your saved work shows</h3>
      {result.feedback.some((f) => !f.review_missions) && (
        <p>
          This older result has limited feedback. Review the original mission
          instructions alongside your saved work; no new diagnosis has been
          inferred.
        </p>
      )}
      <p>
        These skills are measured from saved actions, not from how many times
        you clicked. Writing style, empathy and broader professional competence
        are not scored.
      </p>
      {result.competencies.map((c) => {
        const f = result.feedback.find((x) => x.skill === c.skill)
        return (
          <section className="skill-result" key={c.skill}>
            <h4>
              {skillNames[c.skill] ?? c.skill.replaceAll('_', ' ')}{' '}
              <span>{c.score}%</span>
            </h4>
            {f && (
              <>
                {f.review_missions && (
                  <p>
                    {c.score > 0 && f.evidence_ids.length === 0
                      ? 'This score includes checks without supporting action references. It is limited evidence, not a demonstrated strength.'
                      : f.summary}
                  </p>
                )}
                {!!f.review_missions?.length && (
                  <p>
                    <strong>Review missions:</strong>{' '}
                    {f.review_missions.join(', ')}.
                  </p>
                )}
                <p className="small">
                  {f.evidence_ids.length
                    ? `${f.evidence_ids.length} saved action references support credited work in this skill.`
                    : 'No action references support credited work in this skill. This does not necessarily mean you did no work.'}
                </p>
              </>
            )}
          </section>
        )
      })}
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
      <V3Reviews />
      {loading && <p role="status">Loading results…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && !data.length && (
        <p>No earlier-version full-assessment results.</p>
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
