import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { supabase } from '../../../lib/supabase'
import { transport } from './api'
// Resolve the assigned runtime before mounting a legacy component that may load
// or mutate legacy state. The server remains the authority for allocation.
export function RuntimeBoundary({ children }: { children: ReactNode }) {
  const [runtime, setRuntime] = useState<string | null>(
    supabase ? null : 'legacy',
  )
  const [error, setError] = useState(false)
  const location = useLocation()
  useEffect(() => {
    if (!supabase) return
    let active = true
    transport
      .runtime()
      .then((r) => {
        if (active) setRuntime(r?.runtime ?? 'legacy')
      })
      .catch(() => {
        if (active) setError(true)
      })
    return () => {
      active = false
    }
  }, [])
  if (error)
    return (
      <p role="alert">
        Could not check your assigned workplace. Refresh to retry, or{' '}
        <Link to="/workspace/v3">open the V3 workplace</Link>.
      </p>
    )
  if (runtime === null)
    return <p role="status">Checking your assigned workplace…</p>
  if (runtime === 'v3-foundation-1') {
    const tool = location.pathname.split('/').at(-1)
    const target =
      tool === 'calendar'
        ? 'calendar'
        : tool === 'tasks'
          ? 'followups'
          : tool === 'documents'
            ? 'references'
            : 'inbox'
    return <Navigate replace to={`/workspace/v3/${target}`} />
  }
  return children
}
