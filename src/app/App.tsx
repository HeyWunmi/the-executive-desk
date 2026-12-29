import { beta } from '../lib/beta'
import { TravelDesk } from '../features/assessment/v3/Travel'
import { ProjectBoard, Documents } from '../features/assessment/v3/Project'
import { RuntimeBoundary } from '../features/assessment/v3/RuntimeBoundary'
import { SessionProvider } from '../features/assessment/v3/Session'
import {
  WorkplaceShell,
  Inbox as V3Inbox,
  Calendar as V3Calendar,
  References,
  Followups,
  Sent,
} from '../features/assessment/v3/Workplace'
import { Orientation } from '../features/assessment/Orientation'
import { Results } from '../features/assessment/Results'
import { Assessment } from '../features/assessment/Assessment'
import { useEffect } from 'react'
import { Navigate, Link, Route, Routes, useLocation } from 'react-router-dom'
import { Landing } from '../features/Landing'
import { ProtectedRoute } from '../features/auth/ProtectedRoute'
import { AuthCallback, EmailActionPage } from '../features/auth/RecoveryPages'
import { Profile } from '../features/profile/Profile'
import { AuthPage } from '../features/auth/AuthPage'
import {
  Dashboard,
  Onboarding,
  Workspace,
} from '../features/workspace/Workspace'
function RouteEffects() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
    const title =
      document.querySelector('h1')?.textContent ?? 'The Executive Desk'
    document.title = `${title} | The Executive Desk`
    const main = document.querySelector<HTMLElement>('#main-content')
    if (main) {
      main.tabIndex = -1
      main.focus({ preventScroll: true })
    }
  }, [pathname])
  return null
}
function OpenAssessment() {
  useEffect(() => {
    window.location.reload()
  }, [])
  return <p role="status">Opening your saved assessment…</p>
}
export function App() {
  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route
          path="/register"
          element={<AuthPage key="register" register />}
        />
        <Route path="/login" element={<AuthPage key="login" />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route
          path="/forgot-password"
          element={<EmailActionPage key="forgot" kind="forgot" />}
        />
        <Route
          path="/verify-email"
          element={<EmailActionPage key="verify" kind="verify" />}
        />
        <Route
          path="/reset-password"
          element={<EmailActionPage key="reset" kind="reset" />}
        />
        <Route element={<ProtectedRoute />}>
          <Route path="/workspace/northstar" element={<OpenAssessment />} />
          <Route path="/workspace" element={<Workspace />}>
            <Route
              index
              element={
                beta ? (
                  <Dashboard />
                ) : (
                  <RuntimeBoundary>
                    <Dashboard />
                  </RuntimeBoundary>
                )
              }
            />
            <Route path="profile" element={<Profile />} />
            {beta ? (
              <Route path="*" element={<Navigate replace to="/workspace" />} />
            ) : (
              <>
                <Route
                  path="v3"
                  element={
                    <SessionProvider>
                      <WorkplaceShell />
                    </SessionProvider>
                  }
                >
                  <Route index element={<V3Inbox />} />
                  <Route path="inbox" element={<V3Inbox />} />
                  <Route path="calendar" element={<V3Calendar />} />
                  <Route path="references" element={<References />} />
                  <Route path="followups" element={<Followups />} />
                  <Route path="sent" element={<Sent />} />
                  <Route path="project" element={<ProjectBoard />} />
                  <Route path="documents" element={<Documents />} />
                  <Route path="travel" element={<TravelDesk />} />
                </Route>
                <Route path="onboarding" element={<Onboarding />} />
                <Route path="orientation" element={<Orientation />} />
                {['calendar', 'chat', 'documents'].map((tool) => (
                  <Route
                    key={tool}
                    path={tool}
                    element={
                      <RuntimeBoundary>
                        <Assessment />
                      </RuntimeBoundary>
                    }
                  />
                ))}
                {/* Results aggregates retained legacy and V3 histories; it must not
                redirect to the latest attempt's workplace runtime. */}
                <Route path="results" element={<Results />} />
                <Route
                  path="inbox"
                  element={
                    <RuntimeBoundary>
                      <Assessment />
                    </RuntimeBoundary>
                  }
                />
                <Route
                  path="tasks"
                  element={
                    <RuntimeBoundary>
                      <Assessment tasksOnly />
                    </RuntimeBoundary>
                  }
                />
                <Route
                  path="missions/1"
                  element={
                    <RuntimeBoundary>
                      <Assessment />
                    </RuntimeBoundary>
                  }
                />
                <Route
                  path="missions/:missionId"
                  element={
                    <RuntimeBoundary>
                      <Assessment />
                    </RuntimeBoundary>
                  }
                />
              </>
            )}
          </Route>
        </Route>
        <Route
          path="*"
          element={
            <main id="main-content" className="standalone">
              <p className="eyebrow">404 · PAGE NOT FOUND</p>
              <h1>This desk is unoccupied.</h1>
              <p>The page you’re looking for doesn’t exist.</p>
              <Link className="button primary" to="/">
                Back to home
              </Link>
            </main>
          }
        />
      </Routes>
      <RouteEffects />
    </>
  )
}
