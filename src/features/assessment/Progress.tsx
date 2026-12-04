import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { command, type Assessment } from './api'
export function AssessmentProgress() {
  const [data, setData] = useState<Assessment | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('')
  useEffect(() => {
    let active = true
    command('load')
      .then((d) => {
        if (active) setData(d)
      })
      .catch(() => {
        if (active)
          setError(
            'Assessment status could not be loaded. Open Mission 1 to retry.',
          )
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])
  if (loading) return <p role="status">Loading assessment status…</p>
  return (
    <section className="panel">
      <h2>Assessment progress</h2>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <>
          <p>
            {!data
              ? 'Not started'
              : data.status === 'submitted'
                ? 'Mission 1 submitted · evaluation pending'
                : 'Mission 1 in progress'}
          </p>
          <progress
            max={5}
            value={data?.status === 'submitted' ? 1 : 0}
            aria-label="Missions submitted"
          />
          <p>
            {data ? Math.floor(data.active_seconds / 60) : 0} active minutes
            used of {data ? Math.floor(data.global_limit_seconds / 60) : 180}.
            Missions 2–5 are not yet available.
          </p>
        </>
      )}
      <Link className="button primary" to="/workspace/inbox">
        {data ? 'Open saved assessment' : 'Open Mission 1'}
      </Link>
    </section>
  )
}
