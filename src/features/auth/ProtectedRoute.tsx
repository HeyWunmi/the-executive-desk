import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './AuthProvider'
export function ProtectedRoute() {
  const { session, loading, error } = useAuth()
  const location = useLocation()
  if (loading)
    return (
      <main id="main-content" className="standalone" role="status">
        Restoring your session…
      </main>
    )
  if (error)
    return (
      <main id="main-content" className="standalone">
        <h1>Unable to restore your session</h1>
        <p role="alert">{error}</p>
        <button
          className="button primary"
          onClick={() => window.location.reload()}
        >
          Retry
        </button>
      </main>
    )
  if (!session)
    return (
      <Navigate
        replace
        to={`/login?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`}
      />
    )
  return <Outlet />
}
