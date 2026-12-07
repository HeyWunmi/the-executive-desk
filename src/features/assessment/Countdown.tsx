import { useEffect, useRef, useState } from 'react'
import type { Assessment } from './api'
export function remaining(snapshot: Assessment, elapsed: number) {
  const base = snapshot.deadline
    ? Math.max(
        0,
        (Date.parse(snapshot.deadline) - Date.parse(snapshot.server_now)) /
          1000,
      )
    : snapshot.remaining_seconds
  const leased = snapshot.lease_until
    ? Math.max(
        0,
        (Date.parse(snapshot.lease_until) - Date.parse(snapshot.server_now)) /
          1000,
      )
    : 0
  return Math.max(
    0,
    Math.ceil(base - (snapshot.running ? Math.min(elapsed, leased) : 0)),
  )
}
export function Countdown({
  snapshot,
  onExpired,
}: {
  snapshot: Assessment
  onExpired: () => void
}) {
  const [elapsed, setElapsed] = useState(0),
    called = useRef(false)
  useEffect(() => {
    const start = performance.now()
    setElapsed(0)
    called.current = false
    const t = setInterval(
      () => setElapsed((performance.now() - start) / 1000),
      250,
    )
    return () => clearInterval(t)
  }, [snapshot.server_now])
  const seconds = remaining(snapshot, elapsed)
  useEffect(() => {
    if (seconds === 0 && snapshot.status === 'in_progress' && !called.current) {
      called.current = true
      onExpired()
    }
  }, [seconds, snapshot.status, onExpired])
  return (
    <div>
      <strong>
        Mission {snapshot.mission ?? 1} remaining: {Math.floor(seconds / 60)}:
        {String(seconds % 60).padStart(2, '0')}
      </strong>
      <span className="small">
        {' '}
        · {Math.floor(snapshot.mission_limit_seconds / 60)} minute pilot
        allocation ·{' '}
        {Math.floor(
          (snapshot.global_limit_seconds - snapshot.active_seconds) / 60,
        )}{' '}
        total minutes remaining
      </span>
      {snapshot.status === 'in_progress' && seconds <= 300 && (
        <p role="status">
          {seconds <= 60
            ? 'One minute or less remaining.'
            : 'Five minutes or less remaining.'}{' '}
          Save your work; saved evidence freezes at the limit.
        </p>
      )}
    </div>
  )
}
