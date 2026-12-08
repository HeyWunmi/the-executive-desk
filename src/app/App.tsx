import { Orientation } from '../features/assessment/Orientation'
import { Results } from '../features/assessment/Results'
import { Assessment } from '../features/assessment/Assessment'
import { useEffect } from 'react'
import { Link, Route, Routes, useLocation } from 'react-router-dom'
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
          <Route path="/workspace" element={<Workspace />}>
            <Route index element={<Dashboard />} />
            <Route path="onboarding" element={<Onboarding />} />
            <Route path="orientation" element={<Orientation />} />
            {['calendar', 'chat', 'documents'].map((tool) => (
              <Route key={tool} path={tool} element={<Assessment />} />
            ))}
            <Route path="results" element={<Results />} />
            <Route path="inbox" element={<Assessment />} />
            <Route path="tasks" element={<Assessment tasksOnly />} />
            <Route path="missions/1" element={<Assessment />} />
            <Route path="profile" element={<Profile />} />
            <Route path="missions/:missionId" element={<Assessment />} />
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
